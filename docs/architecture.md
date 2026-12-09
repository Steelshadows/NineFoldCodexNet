# Architecture

## Proposed stack

| Layer | Choice | Purpose |
| --- | --- | --- |
| Web host | C# with ASP.NET Core on .NET 10 LTS | One deployable application for pages, account flows, and module endpoints. |
| Interface | Razor Pages, responsive CSS, and small amounts of JavaScript | Server-rendered pages, links, and forms shared across phones and desktops. JavaScript enhances interactions such as menu toggles. |
| Identity | ASP.NET Core Identity and cookie authentication | Framework-managed credentials, authentication, and account lifecycles. |
| Persistence | PostgreSQL with EF Core | One relational database for the first release. Account creation, invite redemption, and their audit records can share a transaction. |
| Email | Transactional mail behind a C# interface | Invitation and recovery messages. The hosting configuration supplies the mail provider. |

Deploy the first release as a **modular monolith**, with one C# web host that serves the site and composes the platform and feature modules.

```mermaid
flowchart LR
    Browser["Phone or desktop browser"] --> Web["ASP.NET Core web host"]
    Web --> Accounts["Accounts and Identity"]
    Web --> Admin["Administration and invitations"]
    Web --> Modules["Feature modules"]
    Admin --> Accounts
    Accounts --> DB[("PostgreSQL")]
    Admin --> DB
    Modules --> DB
    Accounts --> Mail["Transactional mail"]
    Admin --> Mail
```

## Module boundaries

- The **web host** owns startup, the shared page layout, and navigation. Routes require an active account by default. Public account entry points allow anonymous access as they are introduced. The host builds navigation from registered modules and the current user's permissions.
- **Accounts** owns users, sessions, password recovery, and account security. It exposes the authenticated user ID and relevant access checks to the rest of the app.
- **Administration and invitations** builds on the account roles and administrator authorization policy. It coordinates invite issuance, redemption, and later user administration through the Accounts service.
- Each **feature module** owns its pages, application logic, routes, and related data. It shares the platform layout and uses platform identity. Modules refer to users by stable ID and use explicit service interfaces to access another module's capabilities.

Register feature modules in C# at application startup. A module contributes a stable key, display name, entry route under `/modules/{key}`, and any additional access policy. Apply the same policy at the endpoint and when showing navigation. Ship each module's schema changes through coordinated EF Core migrations. Runtime plugin installation and a public API can be revisited when a feature requires them.

**Hello World** uses the same registration as future modules. It contributes the `hello-world` key, an authenticated page at `/modules/hello-world`, and the greeting “Hello, world!” It exercises navigation, sign-in redirects, and the shared layout with zero module tables.

## Personal data and future sharing

For modules that store personal records, use the account's stable ID as the owner. Derive the owner from the signed-in account on writes and constrain every read, update, and delete by owner on the server. Use the same ownership checks for administrators when they use feature modules.

Keep data access inside each module. This leaves an extension point for a future module to introduce an explicit dataset ID, membership records, and read or write permissions. A module that adds sharing supplies and tests those rules. The initial storage model covers personal records, with shared tables, membership UI, and collaboration deferred until a module needs them.

## Hosting and verification

Run the app over HTTPS with a configured public base URL for email links. Keep database and mail credentials in deployment secret storage. Persist ASP.NET Core Data Protection keys across restarts and protect them at rest. Apply schema migrations as a deployment step and back up the database.

Use a local mail capture service for development. Run integration tests against PostgreSQL for owner activation and, as they land, invitation redemption, member data isolation, and administrative changes. Keep the archived `*.old` files in Git and exclude them from build and publish outputs.
