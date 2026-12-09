# NineFoldCodexNet

A phone-first web app platform on TypeScript, Cloudflare Workers, and D1. The first milestone includes owner setup, passkey sign-in, and the Hello World module. See the [platform design](docs/README.md).

## Run locally

Use Node.js 22 or newer and a browser with passkey support.

```sh
npm ci
npm run db:local
npm run owner:setup
npm run dev
```

Open `http://localhost:8787/setup` and enter the one-time setup code printed by Wrangler's local setup command. Create a passkey, then sign in and open **Hello World**. Use **Account** to add a backup passkey after signing in. The setup command can replace an unused code, and codes expire after 15 minutes. Keep the code private.

`npm run build` type-checks the code, builds the browser asset, and bundles the Worker for a dry run. Wrangler uses local D1 for development.

## Deploy to Cloudflare

1. In Workers & Pages, open `ninefoldcodexnet`. Wrangler binds `DB` to the existing `ninefoldcodex` D1 database. Use the Cloudflare account that owns both resources.
2. Under **Settings → Domains & Routes**, select the final hostname. Under **Settings → Variables and Secrets**, add the runtime text variable `APP_ORIGIN` with that exact HTTPS origin, without a path or trailing slash. Wrangler preserves dashboard variables on deploy. Enroll passkeys on this hostname. Owner setup and passkey sign-in require no runtime authentication secrets.
3. From an authenticated Wrangler terminal, apply the D1 migrations before first use. For Workers Builds, use `npm run build` as the build command and `npx wrangler deploy` as the deploy command. For a manual deploy, run `npm run assets` before `npx wrangler deploy`.

   ```sh
   npx wrangler d1 migrations apply DB --remote
   ```

4. Generate the production setup code with `npm run owner:setup -- --remote`. On the final hostname, open `/setup`, enroll the owner's passkey, and sign in. Add a backup passkey on a separate device or hardware security key before relying on the account.
5. Verify the complete sign-in and Hello World flows and check CPU usage on the Workers Free plan.

Member invitations, email recovery, and a user management UI are later milestones. The owner setup command closes after successful enrollment. Keep access to the Cloudflare deployment account and both passkeys for recovery.
