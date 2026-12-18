# Architecture

## Proposed stack

| Layer | Choice | Purpose |
| --- | --- | --- |
| Web host | TypeScript and Cloudflare Workers | One deployable application for pages, account flows, and module endpoints. |
| Interface | Server-rendered HTML, responsive CSS, and Workers Static Assets | Shared phone and desktop layouts with normal links and forms. The browser bundle handles passkey prompts. |
| Identity | SimpleWebAuthn and D1-backed sessions | User-verified passkeys, one-time owner setup, and backup passkeys. |
| Persistence | Cloudflare D1 with checked-in SQLite migrations | A D1 binding supplies database access directly to the Worker. |

Deploy the first release as a **modular monolith**, with one Worker that serves the site and composes the platform and feature modules.

```mermaid
flowchart LR
    Browser["Phone or desktop browser"] --> Web["Cloudflare Worker"]
    Web --> Accounts["Accounts and authentication"]
    Web --> Admin["Administration and invitations"]
    Web --> Modules["Feature modules"]
    Admin --> Accounts
    Accounts --> DB[("Cloudflare D1")]
    Admin --> DB
    Modules --> DB
```

## Module boundaries

- The **web host** owns startup, the shared page layout, and navigation. Routes require an active account by default. Public account entry points allow anonymous access as they are introduced. The host builds navigation from registered modules and the current user's permissions.
- **Accounts** owns users, sessions, passkey enrollment, and account security. It exposes the authenticated user ID and relevant access checks to the rest of the app.
- **Administration and invitations** builds on the account roles and administrator authorization policy. It coordinates invite issuance, redemption, and later user administration through the Accounts service.
- Each **feature module** owns its pages, application logic, routes, and related data. It shares the platform layout and uses platform identity. Modules refer to users by stable ID and use explicit service interfaces to access another module's capabilities.

Register feature modules in TypeScript at Worker startup. A module contributes a stable key, display name, summary, and entry route under `/modules/{key}`. An account needs an administrator's app grant and must satisfy any module role requirement. Apply the same policy to launch routes, the App store, and Home shortcuts. Check SQLite migration SQL into the repository and apply it through Wrangler. Runtime plugin installation and a public API can be revisited when a feature requires them.

**Hello World** uses the same registration as future modules. It contributes the `hello-world` key, an authenticated page at `/modules/hello-world`, and the greeting “Hello, world!” It exercises navigation, sign-in redirects, and the shared layout with zero module tables.

**Calendar** registers an interactive handler at `/modules/calendar`. The Worker checks the session, app grant, and form origin before dispatch. Calendar stores its private event records in D1 and applies owner checks and revision checks when saving edits. [Calendar design](calendar.md)

## Personal data and future sharing

For modules that store personal records, use the account's stable ID as the owner. Derive the owner from the signed-in account on writes and constrain every read, update, and delete by owner on the server. Use the same ownership checks for administrators when they use feature modules.

Keep data access inside each module. Shared apps grants a viewer read-only access to a specific owner's app after that owner approves a request. Modules register a read-only view and describe which data the approval covers. The owner's consent and app grant are checked at the shared route before it reads the owner's records. Future shared datasets can introduce explicit dataset IDs and membership rules. [Shared apps](sharing.md)

## Development and deployment

Use Wrangler and a local D1 database for development. Serve only the assets in `public/` so archived `*.old` files stay out of the deployment. The owner setup tool writes a short-lived code digest to D1. On the final hostname, the owner submits the code to create the account and its first passkey.

Before going live, create a production D1 database, apply the reviewed migrations, and set the site's canonical HTTPS origin. Enroll the owner on the final hostname. Verify owner setup, passkey sign-in, backup passkey enrollment, and Hello World on the deployed Free-plan Worker. Track Worker CPU time and D1 usage against the free allowances. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)

Use D1 prepared statements and atomic batches for related application writes. Invitation redemption checks expiry and prior use again in the batch that creates the account and passkey. [D1 batch semantics](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)
