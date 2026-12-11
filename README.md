# NineFoldCodexNet

A phone-first web app platform on TypeScript, Cloudflare Workers, and D1. It includes owner setup, passkey sign-in, member invitations, and the Hello World module. See the [platform design](docs/README.md).

## Use the launcher

Sign in to open Home. Use **Edit home** or press and hold a tile to add apps and widgets, rearrange them, resize widgets, or remove shortcuts. Choose **Save** to keep the layout. **All apps** opens the Dashboard. The folding **Menu** also leads to the App store, Account, Settings, and Administration for administrators.

In **Edit home → New group**, name a group and choose its apps. Tap a group on Home to open its apps. Select a group while editing to rename it, change its contents, or ungroup it and return its shortcuts to Home.

Open **App store** to browse the apps available to your account. Choose an app to read its summary, launch it, or add or remove its Home shortcut.

Administrators can grant and revoke individual apps under **Administration → Manage app access**. Use the account ID shown under **Account** to identify a member. New accounts start without app grants. Existing accounts keep their Hello World access when the migration runs.

Choose **System**, **Light**, or **Dark** in **Settings** and select a Home wallpaper. The app saves the layout and appearance to your account, so they follow you between devices.

## Run locally

Use Node.js 22 or newer and a browser with passkey support.

```sh
npm ci
npm run db:local
npm run owner:setup
npm run dev
```

Open `http://localhost:8787/setup` and enter the one-time setup code printed by Wrangler's local setup command. Create a passkey, then sign in and open **Hello World**. Use **Account** to add a backup passkey after signing in. The setup command can replace an unused code, and codes expire after 15 minutes. Keep the code private.

To invite someone, open **Administration** and choose **Create invitation**. Copy and share the link privately. Anyone who receives the link can use it once within 72 hours to create a member account. Recipients open the link while signed out, create a passkey, then sign in.

`npm run build` type-checks the code, builds the browser asset, and bundles the Worker for a dry run. Wrangler uses local D1 for development.

## Deploy to Cloudflare

1. In Workers & Pages, open `ninefoldcodexnet`. Wrangler binds `DB` to the existing `ninefoldcodex` D1 database. Use the Cloudflare account that owns both resources.
2. Verify that **Domains & Routes** lists the custom domain `ninefoldcodex.nl`. The production `APP_ORIGIN` in `wrangler.jsonc` is `https://ninefoldcodex.nl`. Use that address to enroll passkeys and sign in. Owner setup and passkey sign-in require no runtime authentication secrets.
3. From an authenticated Wrangler terminal, apply the D1 migrations before deploying. The App store needs `0004_account_app_access.sql`, which grants Hello World to accounts that already exist. For Workers Builds, use `npm run build` as the build command and `npx wrangler deploy` as the deploy command. For a manual deploy, run `npm run assets` before `npx wrangler deploy`.

   ```sh
   npx wrangler d1 migrations apply DB --remote
   ```

4. For a new installation, generate the production setup code with `npm run owner:setup -- --remote`. On the final hostname, open `/setup`, enroll the owner's passkey, and sign in. Add a backup passkey on a separate device or hardware security key before relying on the account.
5. Verify the complete sign-in and Hello World flows and check CPU usage on the Workers Free plan.

Email delivery, recovery, and a user management UI are later milestones. The owner setup command closes after successful enrollment. Keep access to the Cloudflare deployment account and both passkeys for recovery.
