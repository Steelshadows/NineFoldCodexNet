# Identity and administration

## Owner access first

Generate a one-time owner setup code with the deployment operator's Wrangler access. The code expires after 15 minutes. D1 stores its digest. The owner enters the code at `/setup` on the final site hostname and creates a user-verified passkey. Owner creation, passkey creation, and setup-code consumption commit in one D1 batch. Subsequent owner setup is closed.

## Sign-in and sessions

Use SimpleWebAuthn to check the challenge, canonical HTTPS origin, RP ID, and authenticator user verification. Passkey sign-in requires the device's PIN, biometric, or other authenticator-supported user verification. A one-use D1 challenge is bound to the browser and expires after five minutes. Rate limits apply to the authentication endpoints.

Sessions last up to 24 hours. D1 stores opaque session-token digests. HTTPS sessions use secure, HTTP-only host cookies with `SameSite=Lax`. State-changing requests require a matching Origin. The Worker reads the active account and its role from D1 when authorizing each request. Signing out deletes the current session on the server.

Add a backup passkey after a recent sign-in, ideally on a separate device or hardware security key. Retain deployment access in case every owner passkey is lost. Member account recovery belongs to a later milestone.

## Member invitations

1. **Issue.** A signed-in administrator creates a link in Administration and shares it privately. It expires after 72 hours and can be used once by whoever holds it.
2. **Open.** The token is in the URL fragment. The browser removes it from the address bar and sends it in the enrollment request body when the recipient chooses **Create passkey**. Opening the link leaves the invitation pending.
3. **Accept.** The Worker validates the invitation and creates a short-lived passkey challenge. After passkey verification it rechecks the invitation and commits the new member, passkey, and redemption together in D1. A successful registration leads to sign-in. If the recipient cancels the passkey prompt, they can try again while the link is valid.

D1 stores a digest of the random token, the issuer, and creation, expiry, and redemption information. The issuer sees the full link when it is created. Invitation routes use the same origin checks, no-store responses, and rate limits as the other account routes. Used, expired, and invalid links receive the same message.

## App access

Administrators select an account under **Administration → Manage app access** and grant or revoke each app separately. Members can share the ID on their Account page to identify the right account. D1 records who issued each grant. The Worker checks current grants on every app launch and App store request. Revocation hides the app and its Home shortcut on the next request while preserving the account's data.

Issuing a new grant creates a Dashboard notification for that account in the same D1 batch. Repeated grants for already allowed apps produce one notification for the original grant. Notification delivery begins with grants made after migration.

## Display names

Members and administrators edit their display name in **Settings → Profile**. An administrator can also edit a member's name under **Administration → Manage app access**. The account ID continues to identify the account in passkeys, app grants, and notifications. Accounts without a display name show their role as the default label.

## Notifications

Administrators can send a title and message from **Administration → Send notifications**. They can select one account, multiple accounts, or all accounts that exist when the message is sent. D1 stores the message and its recipient records in one transaction. Retrying a submitted form preserves the original delivery.

Recipients see their messages on the Dashboard. **Mark as read** clears the unread state and keeps the message visible. **Dismiss** hides it. The Worker limits both the inbox and these actions to the signed-in recipient. Shared messages have independent read and dismissed timestamps for each account.

## Administrative actions as usage grows

| Action | Behavior |
| --- | --- |
| Manage invitations | List and revoke issued links. Add verified email binding and delivery if member onboarding needs them. |
| Manage users | Find accounts, inspect status and role, and suspend or restore access. Restoration lets the person sign in again. |
| Manage roles | Grant Administrator to an active member who has enrolled a user-verified passkey, or return an administrator to Member. Require a recent passkey sign-in for role changes. |
| Review activity | Show a timestamped history of invitation actions and access changes with the actor and affected account or invitation. |

When role and account management ship, require user-verified passkeys for administrators and serialize role and status changes that affect the administrator count. Reject changes that would leave zero active administrators with a passkey.

## Records and consistency

- **Account.** Stable user ID, display name, active status, role, and related passkey and session records.
- **Invitation.** Token digest, issuing administrator ID, creation and expiry timestamps, and redeemed member ID and timestamp. The account insert is conditional on the invitation still being available. The passkey's foreign key makes a concurrent duplicate fail without leaving a partial account.
- **Notification.** Sender, title, message, and sent timestamp, with a related record for each recipient's read and dismiss state.
- **Future audit event.** UTC timestamp, actor ID, action, target ID, and outcome. Limit audit access to administrators and keep credentials, raw tokens, and session IDs out of events.
