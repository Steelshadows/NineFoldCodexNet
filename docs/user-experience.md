# User experience

The same links, forms, and permissions work across screen sizes. Small screens use a single column and keep the next action near the content. Wide screens make room for persistent navigation, tables, and side-by-side details.

## Screens

The first milestone uses the owner activation and sign-in flow, Home, Hello World, and Account security. Invitation and administration screens describe the member onboarding and later management milestones.

| Screen | Phone | Desktop |
| --- | --- | --- |
| Sign in and recovery | Full-width form with email and password, password visibility toggle, and a recovery link. MFA, when required, is a focused second step. | Centered form at a readable width, with full keyboard and password manager support. |
| Accept invitation | Single form with the invited email and a clear Create account button. Success leads to sign-in. | Same form and state in the account layout. |
| Home and modules | A compact header and menu link to Home, available modules, Account, and Administration when permitted. Modules appear in a vertical list. | A persistent sidebar lists the same destinations. Available modules can use a grid in the main content area. |
| Hello World | A page in the shared layout displays “Hello, world!” from the Home module list. | The same greeting appears in the main content area with persistent navigation. |
| Administration | Invitations and Users are separate destinations within Administration. Search and filters appear above stacked records. Open a record for details and actions. | Sidebar navigation and searchable tables with the same details and actions. |
| Account security | Password, authenticator setup, and sign-out in a single-column page. | Same actions and form order in a constrained content column. |

## Main paths

- **Activate the owner account.** Follow the setup link, choose a password, enroll an authenticator, and save recovery codes. After signing in, use Home to open **Hello World**.

- **Accept an invite.** The email link opens directly to account creation. Show the invited email before the password field. If the browser already has an active session, ask the person to sign out and reopen the invite. If the link is unavailable, explain how to request a new invitation.
- **Invite someone.** In Administration → Invitations, use **New invitation**, enter the recipient's email, and submit. The result identifies the recipient and email send status. The details page offers **Revoke** and **Send replacement** when applicable. Explain before replacement that the previous link will stop working.
- **Manage a member.** Find the account under Administration → Users. Show status and role before actions. Confirm suspension and role changes with the affected account visible. Explain any rejected action beside its controls and keep the list filters when returning.
- **Find a module.** Home and navigation show available modules. Direct module links route signed-out visitors through sign-in and return authorized users to their intended page. When no modules are available, Home states that plainly and keeps Account and any permitted admin tools reachable.

## Accessibility and responsive checks

- Target WCAG 2.2 AA. Provide visible labels, focus indicators, meaningful headings, accessible error messages, and status text alongside color.
- Use a 44 CSS pixel target size for primary touch controls. Make every action available by keyboard and touch, including menu opening and row actions.
- Support reflow at 320 CSS pixels and at enlarged text sizes. Keep forms usable with the mobile keyboard open. Pair field errors with a summary that receives focus after a failed submission.
- Check the main paths with phone touch input and desktop keyboard input. Verify the layouts on iOS Safari, Android Chrome, and current desktop browsers.
