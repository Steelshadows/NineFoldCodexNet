# NineFoldCodexNet

A phone-first web app platform on TypeScript, Cloudflare Workers, and D1. It includes owner setup, passkey sign-in, member invitations, private planning apps and a shared building game. See the [platform design](docs/README.md).

## Use the launcher

Sign in to open Home. Use **Edit home** or press and hold a tile to add apps and widgets, rearrange them, resize widgets, or remove shortcuts. Choose **Save** to keep the layout. The **Dashboard** button opens your notifications. The folding **Menu** also leads to the App store, Account, Settings, and Administration for administrators.

In **Edit home → New group**, name a group and choose its apps. Tap a group on Home to open its apps. Select a group while editing to rename it, change its contents, or ungroup it and return its shortcuts to Home.

Open **App store** to browse the apps available to your account. Choose an app to read its summary, launch it, or add or remove its Home shortcut.

Administrators can grant and revoke individual apps under **Administration → Manage app access**. Use the account ID shown under **Account** to identify a member. New accounts start without app grants. Existing accounts keep their Hello World access when the migration runs.

New app grants appear under **Dashboard → Notifications**. **Mark as read** keeps the message visible. **Dismiss** hides it. Unread messages put a red dot on the **Menu** and on the **Dashboard** links in the menu and on Home. Administrators can use **Administration → Send notifications** to notify one account, a selection of accounts, or every existing account.

Change your display name in **Settings → Profile**. Administrators can select a member under **Administration → Manage app access** to rename them. Use **Settings** to choose a theme and Home wallpaper. Your display name, layout, and appearance follow your account between devices.

## Use Calendar

Grant **Calendar** to your account under **Administration → Manage app access**, then launch it from the **App store** or add a Home shortcut. Pick a date and choose **Add event**. Open an event to edit or remove it. Select **All day** to schedule one or more full days. The agenda shows timed events in your device's time zone.

Each account has a private calendar. Use **Import from Google** to connect Google and choose calendars and dates to copy after an administrator sets up OAuth. [Google Calendar setup](docs/calendar.md#enable-google-import)

Use **Source calendar** to filter the month and day views. Choose **Remove events** to review and clear events by source, date range, or both. Add a repeating appointment with **Add event → Repeat**. [Calendar filters and repeats](docs/calendar.md#filter-and-remove-events)

## Use Spoon Planner

Grant **Spoon Planner** under **Administration → Manage app access**. Open it from the **App store** or a Home shortcut. Scroll through appointment days, then open an appointment to save your anticipatory mood, planned spoon value, and optional note. Positive spoon values are expenditure and negative values are recovery. [Spoon Planner](docs/spoon-planner.md)

## Use Dagrapport

Grant **Dagrapport** under **Administration → Manage app access**. Log actual mood, spoon values, and notes by day. Entries can link to existing appointments or create a past event in Calendar. Spoon Planner estimates are stored in their own records. [Dagrapport](docs/dagrapport.md)

## Use Lists

Grant **Lists** under **Administration → Manage app access**. Create a checklist, a priority list, or both, and share it with another account by its Account ID. Editors can import one item per line, check off items, and use the priority and shuffle controls enabled for the list. [Lists](docs/lists.md)

## Play Monument Square

Grant **Monument Square** under **Administration → Manage app access**. Open it from the **App store** or a Home shortcut and choose **Enter square**. All granted members build in the same world. Tap a road to walk, or choose a site, automation mode and material and tap **Start job**. A new square has empty foundations and depots. **Make & place → Auto** works from scratch.

Open **Skills** to track work and walking. Empty trips increase walking speed. Loaded trips build strength and unlock up to 61 carry slots. Every skill caps at level 99, with top speeds of 33 m/s on foot and 16 times the starting work rate. Each map tile covers one square metre. For a quick first level, choose **Pyramid → Single step → Gather clay** and let your builder finish five gathers. Use **Session → End session & post score** to return your load and publish your points. [Game rules and implementation notes](docs/monument-square.md)

Choose **Logistics → Single step** to gather clay, ore, sand or wood into the outer depot. Switch to **Haul to center** to drive a kei truck between that depot and the workshops. The truck uses twice your walking speed and four times your carrying capacity. The map picker shows each storage site.

## Use Shared apps

Grant **Shared apps** in Administration. Enter another person's Account ID and select an app to request read-only access. The owner responds from their Dashboard and can manage requests, access, and blocks under **Account → Manage sharing**. Approved views appear in **Shared apps**. [Shared apps](docs/sharing.md)

## Run locally

Use Node.js 22 or newer and a browser with passkey support.

```sh
npm ci
npm run db:local
npm run owner:setup
npm run dev
```

Open `http://localhost:8787/setup` and enter the one-time setup code printed by Wrangler's local setup command. Create a passkey, then sign in and grant yourself apps under **Administration → Manage app access**. Use **Account** to add a backup passkey after signing in. The setup command can replace an unused code, and codes expire after 15 minutes. Keep the code private.

To invite someone, open **Administration** and choose **Create invitation**. Copy and share the link privately. Anyone who receives the link can use it once within 72 hours to create a member account. Recipients open the link while signed out, create a passkey, then sign in.

`npm run build` type-checks the code, builds the browser assets, and bundles the Worker for a dry run. Wrangler uses local D1 for development. Run `npm run assets` after changing client TypeScript while the local Worker is running. Run `npm run test:square` to test Monument Square's simulation with a controlled clock.

## Deploy to Cloudflare

1. In Workers & Pages, open `ninefoldcodexnet`. Wrangler binds `DB` to the existing `ninefoldcodex` D1 database. Use the Cloudflare account that owns both resources.
2. Verify that **Domains & Routes** lists the custom domain `ninefoldcodex.nl`. The production `APP_ORIGIN` in `wrangler.jsonc` is `https://ninefoldcodex.nl`. Use that address to enroll passkeys and sign in. Owner setup and passkey sign-in require no runtime authentication secrets.
3. From an authenticated Wrangler terminal, apply the D1 migrations before deploying. Migration `0004_account_app_access.sql` grants Hello World to accounts that already exist. Migration `0005_account_profiles_and_notifications.sql` adds display names and notification delivery. Migration `0006_calendar_events.sql` adds private Calendar storage. Migration `0007_google_calendar_import.sql` adds Google event references and import progress. Migration `0008_spoon_planner.sql` adds private plans linked to appointments. Migration `0009_app_sharing.sql` adds read-only access requests and blocks. Migration `0010_calendar_series_and_clear.sql` adds repeat schedules, occurrence plans, and bulk removal confirmations. For Workers Builds, use `npm run build` as the build command and `npx wrangler deploy` as the deploy command. For a manual deploy, run `npm run assets` before `npx wrangler deploy`.

   ```sh
   npx wrangler d1 migrations apply DB --remote
   ```

4. For a new installation, generate the production setup code with `npm run owner:setup -- --remote`. On the final hostname, open `/setup`, enroll the owner's passkey, and sign in. Add a backup passkey on a separate device or hardware security key before relying on the account.
5. Verify sign-in, Hello World, and Calendar, and check CPU usage on the Workers Free plan. Migration `0011_monument_square.sql` adds Monument Square storage. Migration `0012_lists.sql` adds Lists storage and editor access. Migrations `0013_daily_reports.sql` and `0014_daily_report_timing.sql` add Dagrapport storage and optional activity times. Grant the apps to the accounts that should use them.

Email delivery, recovery, and account suspension controls are later milestones. The owner setup command closes after successful enrollment. Keep access to the Cloudflare deployment account and both passkeys for recovery.

### Dagrapport agent records

Select Dagrapport records in Agent access to share individual entries, including notes, linked appointment titles and planned spoons. Existing spoon-balance keys have no records access. The owner must retain Dagrapport access. Linked details follow the owner's Calendar or Spoon Planner permissions, and planned spoons require Spoon Planner. Only appointments linked to a returned record and occurring on that day in UTC are included. Stored report times use local wall time. Fallback appointment times use UTC.

Request `/agents?datarequest=dagrapport&addinf1=2027-01-01&addinf2=2027-01-31` with a scoped Bearer key. Both dates are inclusive, up to 31 days. Missing values are null and a blank note is an empty string.

Run the access and response tests with Node 24 after `npm run build`.

```sh
npx esbuild tests/dagrapport-agent.mjs --bundle --platform=node --format=esm --loader:.html=text --outfile=.wrangler/tests/agent.mjs
node .wrangler/tests/agent.mjs
```

### Background tasks and recurring plans

In Calendar, select **Background task** to omit an appointment from the monthly markers. Other appointments on that day still count. Daily views, Spoon Planner and Dagrapport keep the appointment. NineFold series support a default and individual background choices. Imported appointments store the choice locally.

In Spoon Planner, open a repeating NineFold appointment and choose this occurrence, this and future occurrences, or the entire series. Save updates the selected appointment and fills gaps in the chosen range with its mood, spoons and note. A zero-spoon plan counts as planned. Presets use ordered start days so open-ended series need no advance expansion. Individual plans take precedence. Calendar clearing with planned appointments excluded protects both kinds of plan.

Under **Series settings**, the account owner can enable **Force proliferate**. This defaults to off. After enabling it, choose a series range and expand **Overwrite existing plans** to replace presets and individual plans in that range. The server checks the account preference when saving.

Apply migration 0016 before deploying. Run `npm run build` and `npm run test:series` on Node 24 to check the build and exercise the migrations and recurring plans in memory.
