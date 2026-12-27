import crypto from 'node:crypto';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { OAuth2Client } from 'google-auth-library';
import { mailConfigured, sendMail } from '../services/mail.js';

const MINUTE = 60_000;
const CODE_TTL = 10 * MINUTE;
const RESET_TTL = 30 * MINUTE;
const MAX_ATTEMPTS = 5;

const email = z.string().trim().email().max(254).transform(value => value.toLowerCase());
const password = z.string().min(8).max(128);
const fail = (res, status, error) => res.status(status).json({ error });
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
const randomToken = () => crypto.randomBytes(32).toString('hex');
const unusablePassword = () => bcrypt.hash(randomToken(), 12);

export const safeUser = ({ id, email: address, name, role }) => ({ id, email: address, name, role });
export const signupUserData = ({ email: address, name }, passwordHash) => ({ email: address.toLowerCase(), name, passwordHash, role: 'fan' });

// One message a minute and five an hour per address, so nobody can flood an inbox or burn the daily quota.
const sent = new Map();
export function mayEmail(address, now = Date.now()) {
  const recent = (sent.get(address) || []).filter(time => now - time < 60 * MINUTE);
  if (recent.length >= 5 || (recent.length && now - recent.at(-1) < MINUTE)) return false;
  if (sent.size >= 5000) sent.delete(sent.keys().next().value);
  sent.set(address, [...recent, now]);
  return true;
}

// Google has proved ownership of the address. If a password account was created for it without that
// proof, its password and sessions are discarded so whoever created it cannot get back in.
export async function googleSignIn(prisma, profile) {
  const address = profile.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email: address } });
  if (!existing) {
    const data = signupUserData({ email: address, name: String(profile.name || address.split('@')[0]).slice(0, 60) }, await unusablePassword());
    return prisma.user.create({ data: { ...data, emailVerified: true } });
  }
  if (existing.emailVerified) return existing;
  return prisma.user.update({ where: { id: existing.id }, data: { emailVerified: true, passwordHash: await unusablePassword(), sessionVersion: { increment: 1 } } });
}

export function authRouter({ prisma, jwtSecret, appUrl }) {
  const router = express.Router();
  const limiter = rateLimit({ windowMs: MINUTE, limit: 12, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Try again in a minute.' } });
  const mailLimiter = rateLimit({ windowMs: 60 * MINUTE, limit: 15, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many emails requested. Try again later.' } });
  const googleClient = new OAuth2Client();

  const session = user => ({ token: jwt.sign({ id: user.id, role: user.role, v: user.sessionVersion || 0 }, jwtSecret, { expiresIn: '7d' }), user: safeUser(user) });
  const hashCode = (ticket, code) => crypto.createHmac('sha256', jwtSecret).update(`${ticket}:${code}`).digest('hex');

  async function sendSignupCode(ticket, address, data) {
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    const fields = { purpose: 'signup', email: address, hash: hashCode(ticket, code), data, attempts: 0, expiresAt: new Date(Date.now() + CODE_TTL) };
    await prisma.emailCode.upsert({ where: { id: sha256(ticket) }, update: fields, create: { id: sha256(ticket), ...fields } });
    await sendMail({ to: address, subject: `${code} is your Krikbuzz code`, text: `Your Krikbuzz Live sign-up code is ${code}.\n\nIt expires in 10 minutes. If you did not ask for it, ignore this email.` });
  }
  const mailFailed = (res, error) => { console.error('mail:', error.message.slice(0, 120)); return fail(res, 503, 'We could not send the email. Please try again shortly.'); };

  router.get('/config', (_req, res) => res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || null, emailCodes: mailConfigured() }));

  router.post('/signup', limiter, mailLimiter, async (req, res) => {
    const parsed = z.object({ email, password, name: z.string().trim().min(1).max(60) }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, 'Enter a valid email, a name, and a password of at least 8 characters.');
    const { email: address, name } = parsed.data;
    if (await prisma.user.findUnique({ where: { email: address } })) return fail(res, 409, 'Email already registered');
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    // Until the mail relay is set up, sign-up keeps working without a code.
    if (!mailConfigured()) {
      try { return res.status(201).json(session(await prisma.user.create({ data: signupUserData(parsed.data, passwordHash) }))); }
      catch (error) { if (error.code === 'P2002') return fail(res, 409, 'Email already registered'); throw error; }
    }
    if (!mayEmail(address)) return fail(res, 429, 'A code was sent recently. Wait a minute and try again.');
    await prisma.emailCode.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    const ticket = randomToken();
    try { await sendSignupCode(ticket, address, { name, passwordHash }); }
    catch (error) { return mailFailed(res, error); }
    res.status(202).json({ verify: true, ticket, email: address });
  });

  router.post('/signup/resend', limiter, mailLimiter, async (req, res) => {
    const parsed = z.object({ ticket: z.string().length(64) }).safeParse(req.body);
    const row = parsed.success && await prisma.emailCode.findUnique({ where: { id: sha256(parsed.data.ticket) } });
    if (!row || row.purpose !== 'signup') return fail(res, 410, 'This sign-up expired. Please start again.');
    if (!mayEmail(row.email)) return fail(res, 429, 'Wait a minute before asking for another code.');
    try { await sendSignupCode(parsed.data.ticket, row.email, row.data); }
    catch (error) { return mailFailed(res, error); }
    res.json({ message: 'A new code was sent.' });
  });

  router.post('/signup/verify', limiter, async (req, res) => {
    const parsed = z.object({ ticket: z.string().length(64), code: z.string().trim().regex(/^\d{6}$/) }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, 'Enter the 6-digit code from the email.');
    const { ticket, code } = parsed.data;
    const id = sha256(ticket);
    // Counting the attempt first, in one statement, stops parallel guessing.
    const { count } = await prisma.emailCode.updateMany({ where: { id, purpose: 'signup', attempts: { lt: MAX_ATTEMPTS }, expiresAt: { gt: new Date() } }, data: { attempts: { increment: 1 } } });
    if (!count) return fail(res, 410, 'This code expired or had too many wrong tries. Request a new one.');
    const row = await prisma.emailCode.findUnique({ where: { id } });
    if (!row || !crypto.timingSafeEqual(Buffer.from(row.hash, 'hex'), Buffer.from(hashCode(ticket, code), 'hex'))) return fail(res, 400, 'That code is not correct.');
    try {
      const user = await prisma.user.create({ data: { ...signupUserData({ email: row.email, name: row.data.name }, row.data.passwordHash), emailVerified: true } });
      await prisma.emailCode.deleteMany({ where: { email: row.email, purpose: 'signup' } });
      res.status(201).json(session(user));
    } catch (error) {
      if (error.code === 'P2002') return fail(res, 409, 'Email already registered');
      throw error;
    }
  });

  router.post('/login', limiter, async (req, res) => {
    const parsed = z.object({ email, password: z.string().min(1).max(128) }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, 'Invalid login details');
    const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    if (!user || !await bcrypt.compare(parsed.data.password, user.passwordHash)) return fail(res, 401, 'Invalid email or password');
    res.json(session(user));
  });

  router.post('/google', limiter, async (req, res) => {
    if (!process.env.GOOGLE_CLIENT_ID) return fail(res, 503, 'Google sign-in is not set up yet.');
    const parsed = z.object({ credential: z.string().min(20).max(4096) }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, 'Google sign-in failed');
    let profile;
    try { profile = (await googleClient.verifyIdToken({ idToken: parsed.data.credential, audience: process.env.GOOGLE_CLIENT_ID })).getPayload(); }
    catch { return fail(res, 401, 'Google sign-in could not be verified'); }
    if (!profile?.email || !profile.email_verified) return fail(res, 401, 'Your Google email is not verified');
    res.json(session(await googleSignIn(prisma, profile)));
  });

  router.post('/forgot', limiter, mailLimiter, async (req, res) => {
    const parsed = z.object({ email }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, 'Enter a valid email address');
    if (!mailConfigured() || !appUrl) return fail(res, 503, 'Password reset email is not set up yet.');
    const address = parsed.data.email;
    // The same answer for every address, sent before any lookup, so it cannot reveal who has an account.
    res.json({ message: 'If that email has an account, a reset link is on its way.' });
    try {
      const user = await prisma.user.findUnique({ where: { email: address } });
      if (!user || !mayEmail(address)) return;
      const token = randomToken();
      await prisma.emailCode.deleteMany({ where: { email: address, purpose: 'reset' } });
      await prisma.emailCode.create({ data: { id: sha256(token), purpose: 'reset', email: address, hash: '', data: { userId: user.id }, expiresAt: new Date(Date.now() + RESET_TTL) } });
      // The token sits after "#" so it is never written to server or proxy logs.
      await sendMail({ to: address, subject: 'Reset your Krikbuzz password', text: `Set a new password using this link:\n\n${appUrl}/reset-password#${token}\n\nIt works once and expires in 30 minutes. If you did not ask for it, ignore this email.` });
    } catch (error) { console.error('password reset:', error.message.slice(0, 120)); }
  });

  router.post('/reset', limiter, async (req, res) => {
    const parsed = z.object({ token: z.string().length(64), password }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, 'Use the link from your email and a password of at least 8 characters.');
    const id = sha256(parsed.data.token);
    const row = await prisma.emailCode.findUnique({ where: { id } });
    const usable = row && row.purpose === 'reset' && row.expiresAt > new Date();
    // Deleting before updating means a link can only ever be used once.
    if (!usable || !(await prisma.emailCode.deleteMany({ where: { id } })).count) return fail(res, 410, 'This reset link has expired or was already used.');
    await prisma.user.update({ where: { id: row.data.userId }, data: { passwordHash: await bcrypt.hash(parsed.data.password, 12), emailVerified: true, sessionVersion: { increment: 1 } } });
    res.json({ message: 'Password changed. You can log in now.' });
  });

  return router;
}
