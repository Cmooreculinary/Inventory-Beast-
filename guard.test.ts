import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { installGuard } from './guard.ts';

async function start(t: any, env: Record<string, string>, isProd = true) {
  delete process.env.ACCESS_CODE;
  delete process.env.DAILY_AI_LIMIT;
  Object.assign(process.env, env);
  const app = express();
  installGuard(app, isProd);
  app.all('/{*splat}', (_req, res) => { res.json({ reached: true }); });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = (path: string, init: RequestInit = {}) => fetch(base + path, { redirect: 'manual', ...init });
  const enter = (code: string) => call('/api/access', { method: 'POST', body: new URLSearchParams({ code }) });
  return { call, enter };
}
const CODE = 'test-code-123';

test('without the code, the page and the AI are closed but health is open', async (t) => {
  const { call } = await start(t, { ACCESS_CODE: CODE });
  const page = await call('/');
  assert.equal(page.status, 401);
  assert.match(await page.text(), /access code/);
  for (const path of ['/api/chat', '/API/chat', '/api/chat/']) {
    assert.equal((await call(path, { method: 'POST' })).status, 401, path);
  }
  assert.equal((await call('/api/research/abc')).status, 401);
  assert.equal((await call('/api/health')).status, 200);
});

test('the right code opens the app; a wrong code or made-up cookie does not', async (t) => {
  const { call, enter } = await start(t, { ACCESS_CODE: CODE });
  assert.equal((await enter('nope')).status, 401);
  assert.equal((await call('/', { headers: { cookie: 'beast_access=made-up' } })).status, 401);
  const ok = await enter(CODE);
  assert.equal(ok.status, 303);
  const setCookie = ok.headers.get('set-cookie')!;
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Secure/);
  assert.ok(!setCookie.includes(CODE));
  const cookie = setCookie.split(';')[0];
  assert.equal((await call('/', { headers: { cookie } })).status, 200);
  assert.equal((await call('/api/chat', { method: 'POST', headers: { cookie } })).status, 200);
});

test('guessing is stopped after 10 wrong codes', async (t) => {
  const { enter } = await start(t, { ACCESS_CODE: CODE });
  for (let i = 0; i < 10; i++) assert.equal((await enter('wrong')).status, 401);
  assert.equal((await enter(CODE)).status, 429);
});

test('the daily AI limit holds, and research and video use more of it', async (t) => {
  const { call, enter } = await start(t, { ACCESS_CODE: CODE, DAILY_AI_LIMIT: '102' });
  const cookie = (await enter(CODE)).headers.get('set-cookie')!.split(';')[0];
  const post = async (path: string) => (await call(path, { method: 'POST', headers: { cookie } })).status;
  assert.equal(await post('/api/research/start'), 200);
  assert.equal(await post('/API/creative/video/'), 429);
  assert.equal(await post('/api/chat'), 200);
  assert.equal(await post('/api/chat'), 200);
  assert.equal(await post('/api/chat'), 429);
  assert.equal((await call('/', { headers: { cookie } })).status, 200);
});

test('a public server with no code, or a short one, keeps AI off', async (t) => {
  for (const env of [{}, { ACCESS_CODE: 'short' }] as Record<string, string>[]) {
    const { call } = await start(t, env);
    assert.equal((await call('/api/chat', { method: 'POST' })).status, 503);
    assert.equal((await call('/')).status, 200);
  }
});

test('local development works without a code', async (t) => {
  const { call } = await start(t, {}, false);
  assert.equal((await call('/api/chat', { method: 'POST' })).status, 200);
});
