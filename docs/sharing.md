# Shared apps

Grant **Shared apps** under **Administration → Manage app access**. From the app, enter the other person's Account ID and choose Calendar, Spoon Planner, or Dagrapport. The request appears on their Dashboard. Their decision is visible in Shared apps and sent as a notification.

Open an access request on the Dashboard to choose **Allow**, **Disallow**, or **Disallow and block**. Each approval grants read-only access to one app for that requester. Calendar shares appointment details, Calendar notes, and imported event descriptions. Spoon Planner shares appointment summaries, anticipated moods, spoon estimates, and plan notes. Dagrapport shares logged activities, saved times, actual moods and spoon values, and report notes.

Open a shared Calendar and choose **Spoons** when that owner has approved both Calendar and Dagrapport for your account. The totals and report links belong to that owner. Revoking either approval or app grant removes access to the combined view. Each account can export its own Dagrapport activities.

Use **Account → Manage sharing** to answer pending requests, remove access, or unblock an account. Disallowing a request lets the requester ask again. Blocking ends that person's existing access to the owner's apps and prevents new requests to that owner. After an unblock, the requester needs a fresh approval.

The viewer needs the Shared apps grant. The owner needs a current grant for the app being shared. The Worker checks both grants, the owner's approval, and the block list when opening a shared view. The viewer stays signed in to their own account. Shared views load the approved owner's app data through read-only routes.

The application stores requests, decisions, and blocks in D1. A request and its Dashboard notification are created together. Approvals and blocks update access and notification state in the same transaction.

Apply the migrations with `npm run db:local` for development or `npx wrangler d1 migrations apply DB --remote` before deployment. See the [application commands](../README.md#run-locally).
