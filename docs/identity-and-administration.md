# Identity and administration

## Owner access first

Use an operator-only setup command to send a short-lived activation link to the owner's email address. The owner sets their password and enrolls MFA before using administrator privileges. Start with the Administrator and Member roles and a server-side administrator policy. This provides the access boundary for invite issuance and user management as those tools are added. Document operator recovery before deployment in case the owner loses access to both their authenticator and recovery codes.

## Sign-in and sessions

Sign in with email and password using ASP.NET Core Identity. Use a unique normalized email, require confirmation and an active account, and support long passwords, autofill, and pasting. Give a generic response to failed sign-ins and recovery requests. Rate-limit sign-in, password recovery, and invite acceptance. Use Identity's password hashing and purpose-bound recovery tokens. A password reset invalidates existing sessions and preserves the account's multi-factor settings.

Use HTTPS, secure HTTP-only authentication cookies with `SameSite=Lax`, and antiforgery protection on state-changing browser submissions. Restrict post-sign-in redirects to local destinations. Check the account's active status and Identity security stamp on every authenticated request. Rotate the stamp on suspension, password reset, and role changes so existing cookies lose access on their next request.

Administrators complete a second factor with an authenticator app or one-time recovery code before using administrative functions in each session. Members can enroll an authenticator from account security. Changing an enrolled authenticator requires proof of the existing factor or a recovery code. Check active status, role, and completed MFA on the server for every administrative action. Recheck access for sensitive writes.

## Invitations before member onboarding

Reuse the account activation foundation to issue invitations for members. The proposed flow uses administrator-issued links tied to an email address. Basic issuance and redemption support the first invited users. Replacement, revocation, and searchable history belong to the later management tools.

1. **Issue.** An administrator enters the recipient's email. If an account or pending invitation already exists, show it to the administrator. Otherwise, create a single-use invitation and send the private link to that address. The proposed lifetime is 72 hours. The admin screen shows the email, expiry, and send status. Use the configured base URL to build invitation links.
2. **Open.** The server checks the token and shows the account creation form with the invited email fixed. Opening the link leaves the invitation pending, so email clients can scan it. Transfer a valid link to a short-lived, protected registration context and redirect to a clean URL.
3. **Accept.** On form submission, check the invitation again. In one database transaction, claim the pending, unexpired invite, create the confirmed account through Identity, assign its role, and record redemption. Standard invitations grant Member. The email link serves as proof of mailbox access. A successful registration leads to sign-in. If the registration fails, the transaction releases the claim so a valid invite can be retried.
4. **Replace or revoke.** Replacing an invitation invalidates the previous link and sends a new one. Revoking closes it without issuing a new link. A stale landing page still has to pass the final acceptance check. Invalid links show one clear message and direct recipients to the person who invited them.

Store a digest of a cryptographically random token. Send the original token only in the recipient's email. Apply `Cache-Control: no-store` and a restrictive referrer policy to the token pages. Omit token values from application and proxy logs. After committing an invite, attempt delivery and show whether the mail service accepted it, the send failed, or its outcome is unknown. A failed or uncertain send can be retried by issuing a replacement. Recovery links receive the same URL handling and logging protection.

## Administrative actions as usage grows

| Action | Behavior |
| --- | --- |
| Manage invitations | Issue, search, revoke, and replace invites. Display pending, accepted, expired, revoked, or replaced status separately from mail delivery status. |
| Manage users | Search by email, inspect status and role, and suspend or restore access. Restoration lets the person sign in again. |
| Manage roles | Grant Administrator to an active member who has enrolled MFA, or return an administrator to Member. Require recent MFA for role changes. |
| Review activity | Show a timestamped history of invitation actions and access changes with the actor and affected account or invitation. |

When role and account management ship, keep MFA enabled for administrators and serialize role and status changes that affect the administrator count. Reject changes that would leave zero active, MFA-enrolled administrators.

## Records and consistency

- **Account.** Identity user ID, unique normalized email, verification and suspension status, role, and Identity-managed credential and MFA records. Invitation acceptance derives the email and role from server-side records.
- **Invitation.** ID, normalized recipient email, token digest, issuing admin or bootstrap actor, timestamps, state, delivery status, and redeemed user ID. Enforce at most one pending record per email. Replacement closes the previous record and creates the next in one transaction. A conditional redemption update and the unique account email constraint prevent two submissions from creating two accounts. Expiry is checked against the server clock.
- **Audit event.** UTC timestamp, actor ID, action, target ID, and outcome. Append administrative events through the application and commit successful events with the changes they describe. Limit audit access to administrators and keep credentials, raw tokens, and session IDs out of events.
