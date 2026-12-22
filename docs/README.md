# NineFoldCodexNet platform design

NineFoldCodexNet is a phone-first web app platform with a TypeScript backend on Cloudflare Workers and D1. The initial deployment targets Cloudflare's free tiers. The same site gives phone and desktop users access to the same features. The first milestone gives the owner a secure administrator sign-in and a working Hello World module.

## Release priorities

| Milestone | Scope |
| --- | --- |
| Owner access and Hello World | Provision the owner's administrator account, create a user-verified passkey, and sign in from phone or desktop. Open Hello World from Home and see the greeting. Establish the account and authorization boundaries for later admin tools. |
| Invite other members | Administrators create private links that can be used once within 72 hours. Invited users enroll a passkey, sign in as members, and can access eligible modules. |
| Broader administration | Add invitation management, user suspension and restoration, role changes, and an activity view once the first few apps and actual usage justify them. |

Each member's module data is private to their account by default. The architecture leaves room for specific future modules to share datasets under their own access rules. Hello World displays a greeting and has no data to store.

Administrators share invitation links directly. Verified email addresses and automated delivery can be added when onboarding needs them.

## Design drafts

- [Architecture](architecture.md) covers the Cloudflare stack, module boundaries, data ownership, and deployment.
- [Identity and administration](identity-and-administration.md) covers sign-in, invitation redemption, roles, and administrative actions.
- [User experience](user-experience.md) covers screens, navigation, and how the layouts adapt across devices.
- [Calendar and Google import](calendar.md) describes the Calendar app and how the discovery plan can inform future apps.
- [Monument Square](monument-square.md) covers the playable shared building game, skill progression, construction rules and session scoring.
- [Spoon Planner](spoon-planner.md) covers the agenda and private plans linked to appointments.
- [Dagrapport](dagrapport.md) covers daily actuals and optional links to Calendar appointments.
- [Lists](lists.md) covers editable sharing, checklist and priority modes, and text import.
- [Shared apps](sharing.md) covers access requests, read-only views, and sharing controls.

The [archived discovery plan](<Project discovery plan.docx.old>) records an earlier direction.

## Legal pages

The [Terms of Service](legal/terms-of-service.md) and [Privacy Policy](legal/privacy-policy.md) are the sources for the public `/terms` and `/privacy` pages. Wrangler converts the Markdown to HTML when it builds the Worker. The app links to these pages from the sign-in and Settings footers.

Enter the public operator information in Cloudflare under **Workers & Pages → ninefoldcodexnet → Settings → Variables and Secrets**. Use text variables. Until those details are supplied, the pages show placeholders.

| Variable | Value |
| --- | --- |
| `LEGAL_OPERATOR_NAME` | Public name of the person or organization operating NineFold |
| `LEGAL_OPERATOR_COUNTRY` | Country where the operator is based |
| `LEGAL_CONTACT_EMAIL` | Public support and privacy contact email |
| `LEGAL_OPERATOR_ADDRESS` | Public mailing address, if supplied |
| `LEGAL_EFFECTIVE_DATE` | Effective date as it should appear on the pages, if supplied |

## What to verify first

- The owner can activate the administrator account, enroll a passkey, and complete sign-in on phone and desktop. Keyboard users can complete the desktop flow.
- Hello World appears in the module navigation and opens at its own authenticated route. A signed-out visitor following the direct link is asked to sign in and returns to Hello World afterward.
- The server distinguishes owner and member access. A member test account is denied at an administrator-only endpoint.
- An administrator can issue an invitation, and one recipient can redeem it for a member account. Reuse and expired links are rejected.
- When a module first adds personal records, verify isolation with two member accounts. Each can read and change their own records, and requests for the other member's records are denied.
