import crypto from 'node:crypto';
import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';

// Keeps strangers from spending the Gemini key:
//  1. visitors enter a shared access code once (remembered for 30 days)
//  2. all visitors together share a daily allowance of AI requests
const COOKIE = 'beast_access';
const MIN_CODE_LENGTH = 8;
const DEFAULT_DAILY_LIMIT = 200;
const MAX_WRONG_CODES = 10;
const WRONG_CODE_WINDOW_MS = 15 * 60_000;

// Requests that cost far more than a normal one use up more of the allowance.
const HEAVY_ROUTES: Record<string, number> = {
  '/api/research/start': 100,
  '/api/creative/video': 100,
  '/api/creative/image': 10,
};

function sign(code: string): string {
  return crypto.createHmac('sha256', code).update('inventory-beast-access-v1').digest('hex');
}

function same(a: string, b: string): boolean {
  const hash = (s: string) => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(hash(a), hash(b));
}

function readCookie(req: Request): string {
  const pair = (req.headers.cookie ?? '').split(';').map((p) => p.trim()).find((p) => p.startsWith(`${COOKIE}=`));
  return pair ? pair.slice(COOKIE.length + 1) : '';
}

function accessPage(message = ''): string {
  return `<!DOCTYPE html>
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
<input id="code" name="code" type="password" autocomplete="current-password" required autofocus>
<button>Open the app</button></form></body></html>`;
}

export function installGuard(app: Express, isProd: boolean) {
  const code = process.env.ACCESS_CODE?.trim() ?? '';
  const codeReady = code.length >= MIN_CODE_LENGTH;
  const configuredLimit = Number(process.env.DAILY_AI_LIMIT?.trim() || DEFAULT_DAILY_LIMIT);
  const dailyLimit = Number.isFinite(configuredLimit) && configuredLimit >= 0 ? configuredLimit : DEFAULT_DAILY_LIMIT;

  const wrongCodes = new Map<string, { count: number; resetAt: number }>();
  let day = '';
  let used = 0;

  if (codeReady) {
    app.post('/api/access', express.urlencoded({ extended: false, limit: '2kb' }), (req: Request, res: Response) => {
      const now = Date.now();
      for (const [ip, entry] of wrongCodes) if (entry.resetAt <= now) wrongCodes.delete(ip);

      const ip = String(req.headers['fly-client-ip'] ?? req.ip);
      const entry = wrongCodes.get(ip) ?? { count: 0, resetAt: now + WRONG_CODE_WINDOW_MS };
      if (entry.count >= MAX_WRONG_CODES) {
        res.status(429).send(accessPage('Too many tries. Please wait 15 minutes.'));
        return;
      }
      if (!same(String(req.body?.code ?? '').trim(), code)) {
        entry.count += 1;
        wrongCodes.set(ip, entry);
        res.status(401).send(accessPage('That code did not work. Please try again.'));
        return;
      }
      wrongCodes.delete(ip);
      res.cookie(COOKIE, sign(code), {
        httpOnly: true,
        secure: isProd,
        sameSite: 'lax',
        maxAge: 30 * 24 * 60 * 60_000,
      });
      res.redirect(303, '/');
    });
  }

  app.use((req: Request, res: Response, next: NextFunction) => {
    const route = req.path.toLowerCase().replace(/\/+$/, '');
    const isApi = route.startsWith('/api/');
    if (route === '/api/health') return next();

    if (codeReady) {
      if (!same(readCookie(req), sign(code))) {
        res.setHeader('Cache-Control', 'no-store');
        if (isApi) res.status(401).json({ error: 'Please reload the page and enter your access code.' });
        else res.status(401).send(accessPage());
        return;
      }
    } else if (isProd && isApi) {
      // Never run the paid key on a public address without a code.
      res.status(503).json({ error: `AI features are off until ACCESS_CODE (at least ${MIN_CODE_LENGTH} characters) is set on the server.` });
      return;
    }

    if (isApi && req.method === 'POST') {
      const today = new Date().toISOString().slice(0, 10);
      if (day !== today) {
        day = today;
        used = 0;
      }
      const cost = HEAVY_ROUTES[route] ?? 1;
      if (used + cost > dailyLimit) {
        res.status(429).json({ error: "Today's shared AI limit has been reached. Your inventory is safe. Please try again tomorrow." });
        return;
      }
      used += cost;
    }
    next();
  });
}
