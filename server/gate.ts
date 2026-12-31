// Visitors enter a shared access code once and are remembered for 30 days.
import { take, type Env } from './env.ts';

const COOKIE = 'beast_access';
const MIN_CODE_LENGTH = 8;
const MAX_TRIES = 10;
const WINDOW_MS = 15 * 60_000;

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

async function sign(code: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('inventory-beast-access-v1')));
}
// Comparing hashes keeps the time taken from hinting at how close a guess was.
const same = async (a: string, b: string) => (await sha(`cmp${a}`)) === (await sha(`cmp${b}`));

function accessPage(status: number, message = ''): Response {
  return new Response(`<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Inventory BEAST</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#1c1a19;color:#f5f0eb;font:18px/1.5 system-ui,sans-serif}
form{width:min(360px,calc(100vw - 48px))}h1{font-size:28px;margin:0 0 8px}label{display:block;margin:0 0 12px}
input,button{box-sizing:border-box;width:100%;padding:14px;font-size:18px;border-radius:8px;border:1px solid #6b625c}
button{margin-top:12px;background:#b45309;color:#fff;border:0;font-weight:700}p{color:#fca5a5}
</style></head><body><form method="post" action="/api/access">
<h1>Inventory BEAST</h1><label for="code">Enter the access code you were given.</label>
${message ? `<p role="alert">${message}</p>` : ''}
<input id="code" name="code" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" required autofocus>
<button>Open the app</button></form></body></html>`, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

/** Returns an answer for visitors who may not go further, or null when the request may continue. */
export async function gate(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  const code = env.ACCESS_CODE?.trim() ?? '';
  if (code.length < MIN_CODE_LENGTH) return new Response('Inventory BEAST is not open yet.', { status: 503 });

  if (url.pathname === '/api/access' && request.method === 'POST') {
    const bucket = `code:${await sha(request.headers.get('cf-connecting-ip') ?? 'local')}:${Math.floor(Date.now() / WINDOW_MS)}`;
    if (!(await take(env, bucket, 1, MAX_TRIES, WINDOW_MS))) return accessPage(429, 'Too many tries. Please wait 15 minutes.');
    const typed = String((await request.formData()).get('code') ?? '').trim();
    if (!(await same(typed.toLowerCase(), code.toLowerCase()))) return accessPage(401, 'That code did not work. Please try again.');
    return new Response(null, {
      status: 303,
      headers: { location: '/', 'set-cookie': `${COOKIE}=${await sign(code)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * 86400}` },
    });
  }

  const cookie = new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})`).exec(request.headers.get('cookie') ?? '')?.[1] ?? '';
  if (await same(cookie, await sign(code))) return null;
  return url.pathname.startsWith('/api/')
    ? Response.json({ error: 'Please reload the page and enter your access code.' }, { status: 401 })
    : accessPage(401);
}
