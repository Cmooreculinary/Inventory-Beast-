# Deploying Inventory BEAST (Fly.io + Cloudflare)

This app uses one simple architecture:
- **Backend + Full-Stack Container (Fly.io)**: `server.ts` serves `/api/*` and the built `dist/` SPA on port `3000`.
- **Edge Frontend + API Proxy (Cloudflare Pages, optional)**: serves static assets from `dist/` and forwards `/api/*` to your Fly.io URL via `functions/api/[[path]].ts`.

## 1. Deploy to Fly.io
From GitHub: add the repository secrets `FLY_API_TOKEN`, `GEMINI_API_KEY` and `ACCESS_CODE`, then run
Actions -> "Publish Inventory Beast". To change the key or the code, change the secret and run it again.

By hand:
```bash
fly launch --no-deploy
fly secrets set GEMINI_API_KEY=your_key_here ACCESS_CODE=a_code_of_8_or_more_characters
fly deploy
```
Health check: `https://<your-app>.fly.dev/api/health`

Friends open the Fly.io address and enter `ACCESS_CODE` once. Changing the code signs everyone out.
AI features stay off in production until `ACCESS_CODE` is set.

`DAILY_AI_LIMIT` (default 200, shared by everyone) caps AI requests per UTC day; deep research and video count as 100 each, and an image as 10.
The count is kept in memory, so it starts over when the server restarts or wakes from sleep. Also set a spending limit on the Gemini key's Google project.

## 2. Deploy Frontend to Cloudflare Pages (Optional)
1. Build command: `npm run build`
2. Output directory: `dist`
3. Set environment variable in Cloudflare Pages:
   - `API_ORIGIN=https://<your-app>.fly.dev`
4. Or deploy via Wrangler:
```bash
npx wrangler pages deploy dist
```
All browser `/api/*` requests stay same-origin and stream straight through to Fly.io.
