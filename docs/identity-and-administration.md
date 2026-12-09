# Identity and administration

## Owner access first

Generate a one-time owner setup code with the deployment operator's Wrangler access. The code expires after 15 minutes. D1 stores its digest. The owner enters the code at `/setup` on the final site hostname and creates a user-verified passkey. Owner creation, passkey creation, and setup-code consumption commit in one D1 batch. Subsequent owner setup is closed.

## Sign-in and sessions

Use SimpleWebAuthn to check the challenge, canonical HTTPS origin, RP ID, and authenticator user verification. Passkey sign-in requires the device's PIN, biometric, or other authenticator-supported user verification. A one-use D1 challenge is bound to the browser and expires after five minutes. Rate limits apply to the authentication endpoints.

Sessions last up to 24 hours. D1 stores opaque session-token digests. HTTPS sessions use secure, HTTP-only host cookies with `SameSite=Lax`. State-changing requests require a matching Origin. The Worker reads the active account and its role from D1 when authorizing each request. Signing out deletes the current session on the server.

Add a backup passkey after a recent sign-in, ideally on a separate device or hardware security key. Retain deployment access in case every passkey is lost. Member invitations and a recovery flow for non-operator accounts belong to a later milestone.

## Invitations before member onboarding

Reuse the account activation foundation to issue invitations for members. The proposed flow uses administrator-issued links tied to an email address. Basic issuance and redemption support the first invited users. Replacement, revocation, and searchable history belong to the later management tools.

1. **Issue.** An administrator enters the recipient's email. If an account or pending invitation already exists, show it to the administrator. Otherwise, create a single-use invitation and send the private link to that address. The proposed lifetime is 72 hours. The admin screen shows the email, expiry, and send status. Use the configured base URL to build invitation links.
2. **Open.** The server checks the token and shows the account creation form with the invited email fixed. Opening the link leaves the invitation pending, so email clients can scan it. Transfer a valid link to a short-lived, protected registration context and redirect to a clean URL.
3. **Accept.** On form submission, conditionally claim the pending, unexpired invite in D1. Provision the verified recipient and register their passkey. Standard invitations grant Member. Keep an account awaiting activation ineligible for sign-in until redemption is finalized. Use the claim and unique email to make retries safe if provisioning and finalization span multiple writes. Finalize app-level activation, redemption, and the audit record together in a D1 batch. A successful registration leads to sign-in.
4. **Replace or revoke.** Replacing an invitation invalidates the previous link and sends a new one. Revoking closes it without issuing a new link. A stale landing page still has to pass the final acceptance check. Invalid links show one clear message and direct recipients to the person who invited them.

Store a digest of a cryptographically random token. Send the original token only in the recipient's email. Apply `Cache-Control: no-store` and a restrictive referrer policy to the token pages. Omit token values from application and proxy logs. After committing an invite, attempt delivery and show whether the mail service accepted it, the send failed, or its outcome is unknown. A failed or uncertain send can be retried by issuing a replacement. Recovery links receive the same URL handling and logging protection.

## Administrative actions as usage grows

| Action | Behavior |
| --- | --- |
| Manage invitations | Issue, search, revoke, and replace invites. Display pending, accepted, expired, revoked, or replaced status separately from mail delivery status. |
| Manage users | Search by email, inspect status and role, and suspend or restore access. Restoration lets the person sign in again. |
| Manage roles | Grant Administrator to an active member who has enrolled a user-verified passkey, or return an administrator to Member. Require a recent passkey sign-in for role changes. |
| Review activity | Show a timestamped history of invitation actions and access changes with the actor and affected account or invitation. |

When role and account management ship, require user-verified passkeys for administrators and serialize role and status changes that affect the administrator count. Reject changes that would leave zero active administrators with a passkey.

## Records and consistency

- **Account.** Authentication library user ID, unique normalized email, verification and suspension status, role, and credential and session records. Invitation acceptance derives the email and role from server-side records.
- **Invitation.** ID, normalized recipient email, token digest, issuing admin or bootstrap actor, timestamps, state, delivery status, and redeemed user ID. Enforce at most one pending record per email. Replacement closes the previous record and creates the next in one transaction. A conditional redemption update and the unique account email constraint prevent two submissions from creating two accounts. Expiry is checked against the server clock.
- **Audit event.** UTC timestamp, actor ID, action, target ID, and outcome. Append administrative events through the application and commit successful events with the changes they describe. Limit audit access to administrators and keep credentials, raw tokens, and session IDs out of events.
