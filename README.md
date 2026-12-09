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

1. Authenticate Wrangler in the intended Cloudflare account. Create a D1 database named `ninefold-codex-net` and replace the placeholder `database_id` in `wrangler.jsonc`.
2. Set `APP_ORIGIN` to the final HTTPS origin, for example `https://app.example.com`, in the chosen deployment configuration. Set up that hostname as a Worker custom domain. Passkeys are tied to the hostname where they are created.
3. Build the public assets, apply the migrations, and deploy.

   ```sh
   npm run assets
   npx wrangler d1 migrations apply DB --remote
   npx wrangler deploy
   ```

4. Generate the production setup code with `npm run owner:setup -- --remote`. On the final hostname, open `/setup`, enroll the owner's passkey, and sign in. Add a backup passkey on a separate device or hardware security key before relying on the account.
5. Verify the complete sign-in and Hello World flows and check CPU usage on the Workers Free plan.

Member invitations, email recovery, and a user management UI are later milestones. The owner setup command closes after successful enrollment. Keep access to the Cloudflare deployment account and both passkeys for recovery.
