# Agent access

Use **Settings → Agent access** to opt in and choose datasets. Create a bearer key for clients that can send an Authorization header. Create a browsing link for a single request and copy it to a client that can open URLs. Each link expires after 15 minutes and is restricted to the exact dataset and date range selected. Revoke a key or link from the same settings page.

Open `/agents` for the public manual. Valid credentials and requests return JSON. Missing or invalid credentials, arguments, or permissions return the manual. Credentials are scoped to one account and requests also require any corresponding module grant. The gateway applies a separate IP rate limit and disables caching and referrers.

Calendar and Dagrapport accept inclusive date ranges of up to 31 days. Calendar returns up to 500 appointments. Tasks returns up to 100 owned lists. These two responses include a truncation flag. Calendar responses contain title and timing. Dagrapport responses contain daily spoon totals and balances. Friction datasets can be registered when the app exists.

Keep links and keys private. A browsing client may store a link or the returned data. Confirm your client can open a private link before sharing personal data. [Privacy policy](legal/privacy-policy.md)

Apply migration 0015 with `npm run db:local` for development or `npx wrangler d1 migrations apply DB --remote` before production deployment. Run `npm run build` to validate the Worker and rebuild the legal pages.
