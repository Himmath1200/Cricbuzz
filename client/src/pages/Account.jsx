import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, clearSession, errorText, saveSession } from '../api';
import { Page } from '../components';

// Shared form state: one request at a time, with its error shown under the form.
function useSubmit() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async task => {
    setBusy(true);
    setError('');
    try { await task(); }
    catch (failure) { setError(errorText(failure, 'The server could not be reached. Please try again.')); }
    finally { setBusy(false); }
  };
  return { error, setError, busy, run };
}
const fields = event => { event.preventDefault(); return Object.fromEntries(new FormData(event.currentTarget)); };

function AuthShell({ title, subtitle, children }) {
  return (
    <Page className="auth-page">
      <div className="auth-art">
        <span className="eyebrow">FAN ACCOUNT</span>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {children}
    </Page>
  );
}

// Google's own button. It only appears when the server has a client ID.
function GoogleButton({ clientId, signup, onCredential }) {
  const holder = useRef(null);
  const handler = useRef(onCredential);
  handler.current = onCredential;
  useEffect(() => {
    const render = () => {
      if (!holder.current || !window.google) return;
      window.google.accounts.id.initialize({ client_id: clientId, callback: response => handler.current(response.credential) });
      window.google.accounts.id.renderButton(holder.current, { theme: 'outline', size: 'large', text: signup ? 'signup_with' : 'signin_with', width: Math.min(400, holder.current.offsetWidth) });
    };
    if (window.google) { render(); return undefined; }
    let script = document.getElementById('google-identity');
    if (!script) {
      script = Object.assign(document.createElement('script'), { id: 'google-identity', src: 'https://accounts.google.com/gsi/client', async: true });
      document.head.appendChild(script);
    }
    script.addEventListener('load', render);
    return () => script.removeEventListener('load', render);
  }, [clientId, signup]);
  return <div className="google-button" ref={holder} />;
}

export function AuthPage({ signup = false }) {
  const { error, setError, busy, run } = useSubmit();
  const [config, setConfig] = useState(null);
  const [pending, setPending] = useState(null);
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();
  useEffect(() => { api.get('/auth/config').then(response => setConfig(response.data)).catch(() => {}); }, []);
  useEffect(() => { setPending(null); setError(''); setNotice(''); }, [signup, setError]);

  const signIn = data => { saveSession(data); navigate('/match/demo'); };
  const submit = event => {
    const body = fields(event);
    run(async () => {
      const { data } = await api.post(`/auth/${signup ? 'signup' : 'login'}`, body);
      if (data.verify) setPending(data); else signIn(data);
    });
  };
  const verify = event => {
    const { code } = fields(event);
    run(async () => signIn((await api.post('/auth/signup/verify', { ticket: pending.ticket, code })).data));
  };
  const resend = () => run(async () => setNotice((await api.post('/auth/signup/resend', { ticket: pending.ticket })).data.message));

  if (pending) {
    return (
      <AuthShell title="Check your email" subtitle={`We sent a 6-digit code to ${pending.email}. Look in spam if it is not in your inbox.`}>
        <form className="auth-form" onSubmit={verify} key="verify">
          <label>Verification code<input className="code-input" name="code" required inputMode="numeric" pattern="[0-9]{6}" maxLength="6" autoComplete="one-time-code" autoFocus /></label>
          {notice && <p className="form-success" role="status">{notice}</p>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button disabled={busy}>{busy ? 'Please wait…' : 'Verify and continue'}</button>
          <p><button type="button" className="link-button" disabled={busy} onClick={resend}>Send a new code</button> · <button type="button" className="link-button" onClick={() => { setPending(null); setError(''); setNotice(''); }}>Change email</button></p>
        </form>
      </AuthShell>
    );
  }
  return (
    <AuthShell title={signup ? 'Join the stands' : 'Welcome back'} subtitle="Predict overs, climb the leaderboard and chat with other fans.">
      <form className="auth-form" onSubmit={submit} key={signup ? 'signup' : 'login'}>
        {config?.googleClientId && (
          <>
            <GoogleButton clientId={config.googleClientId} signup={signup} onCredential={credential => run(async () => signIn((await api.post('/auth/google', { credential })).data))} />
            <div className="divider">or use email</div>
          </>
        )}
        {signup && <label>Name<input name="name" required maxLength="60" autoComplete="name" /></label>}
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>Password<input name="password" type="password" required minLength={signup ? 8 : 1} maxLength="128" autoComplete={signup ? 'new-password' : 'current-password'} /></label>
        {signup && <small className="muted-copy">At least 8 characters.</small>}
        {!signup && <Link className="forgot-link" to="/forgot-password">Forgot password?</Link>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account' : 'Log in'}</button>
        <p>{signup ? 'Already registered? ' : 'New fan? '}<Link to={signup ? '/login' : '/signup'}>{signup ? 'Log in' : 'Create an account'}</Link></p>
      </form>
    </AuthShell>
  );
}

export function ForgotPage() {
  const { error, busy, run } = useSubmit();
  const [message, setMessage] = useState('');
  const submit = event => {
    const body = fields(event);
    run(async () => setMessage((await api.post('/auth/forgot', body)).data.message));
  };
  return (
    <AuthShell title="Forgot password" subtitle="We will email you a link to set a new one.">
      <form className="auth-form" onSubmit={submit}>
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        {message && <p className="form-success" role="status">{message}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
        <p><Link to="/login">Back to log in</Link></p>
      </form>
    </AuthShell>
  );
}

export function ResetPage() {
  const { error, setError, busy, run } = useSubmit();
  const { hash } = useLocation();
  const [done, setDone] = useState('');
  const token = hash.slice(1);
  const submit = event => {
    const { password, confirm } = fields(event);
    if (password !== confirm) { setError('The two passwords do not match.'); return; }
    run(async () => {
      setDone((await api.post('/auth/reset', { token, password })).data.message);
      clearSession();
    });
  };
  return (
    <AuthShell title="Set a new password" subtitle="Choose a password you do not use elsewhere.">
      <form className="auth-form" onSubmit={submit}>
        {done ? <p className="form-success" role="status">{done}</p> : !token ? <p className="form-error">Open this page from the link in your email.</p> : (
          <>
            <label>New password<input name="password" type="password" required minLength="8" maxLength="128" autoComplete="new-password" /></label>
            <label>Repeat password<input name="confirm" type="password" required minLength="8" maxLength="128" autoComplete="new-password" /></label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
          </>
        )}
        <p><Link to="/login">Go to log in</Link> · <Link to="/forgot-password">Request a new link</Link></p>
      </form>
    </AuthShell>
  );
}

export function AdminPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api.get('/admin')
    .then(response => { setData(response.data); setError(''); })
    .catch(failure => setError(errorText(failure, 'Administrator login required'))), []);
  useEffect(() => { load(); }, [load]);
  return (
    <Page>
      <h1>Operations</h1>
      {error && <div role="alert" className="notice">{error}</div>}
      {data && (
        <>
          <div className="stat-grid">{Object.entries(data).map(([key, value]) => <div key={key}><span>{key}</span><b>{String(value)}</b></div>)}</div>
          <button type="button" className="show-more" onClick={() => api.post('/matches/demo/simulate').then(load).catch(failure => setError(errorText(failure, 'Could not bowl a ball.')))}>Bowl one ball now</button>
        </>
      )}
    </Page>
  );
}
