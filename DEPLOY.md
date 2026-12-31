# How Inventory BEAST is published

One Cloudflare Pages project, `inventory-beast`, at https://inventory-beast.pages.dev. No Google, no Fly.io.

- **Publishing:** merging to `main` publishes. Cloudflare runs `npm run build` and serves `dist/` plus `functions/`.
- **Tests:** GitHub runs `npm test`, the type check and the build on every pull request and on `main` (`.github/workflows/tests.yml`).
  That only shows a pass or fail mark. Cloudflare publishes `main` whether or not it passes, so read the mark before merging.
- **AI:** Cloudflare Workers AI (`server/ai.ts`). The account is on the Workers Free plan, which stops at 10,000 neurons a day
  and cannot be billed for more. Fusebox shares that allowance, so this app stops itself at `DAILY_NEURONS`.
- **Access:** visitors enter the `ACCESS_CODE` secret once. Changing it signs everyone out, but only after the next publish:
  Cloudflare's documentation says a new or changed secret takes effect on the next deployment. Without it the app stays closed.
- **Database:** D1 `inventory-beast`, one table of counters (`server/schema.sql`). Inventory itself stays in each person's browser.

Local use: copy `.env.example` to `.dev.vars`, run `npx wrangler d1 execute inventory-beast --local --file server/schema.sql`,
then `npm run dev`. AI answers need a Cloudflare sign-in (`npx wrangler login`).
