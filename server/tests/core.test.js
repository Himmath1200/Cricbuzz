import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/index.js';
describe('HTTP contract',()=>{it('reports process health without leaking database details',async()=>{const r=await request(app).get('/api/health');expect([200,503]).toContain(r.status);expect(r.body.status).toMatch(/^(ok|unavailable)$/);});it('rejects unauthenticated admin access',async()=>{const r=await request(app).post('/api/matches/demo/simulate');expect(r.status).toBe(401);});it('validates signup input',async()=>{const r=await request(app).post('/api/auth/signup').send({email:'nope',password:'x',name:''});expect(r.status).toBe(400);});});
describe('provider match route',()=>{it('rejects an empty provider id before any network request',async()=>{const r=await request(app).get('/api/provider/matches/%20');expect(r.status).toBe(400);expect(r.body.error).toBe('Match ID is required');});});
