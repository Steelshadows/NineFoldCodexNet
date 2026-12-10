# User experience

The same links, forms, and permissions work across screen sizes. Small screens use a single column and keep the next action near the content. Wide screens make room for persistent navigation, tables, and side-by-side details.

## Screens

The app includes owner setup, passkey sign-in, Home, Hello World, Account security, and member invitations.

| Screen | Phone | Desktop |
| --- | --- | --- |
| Sign in | A single passkey button opens the device’s verification prompt. | The same prompt follows a keyboard-accessible button in a centered panel. |
| Accept invitation | Create a passkey from the invite page, then sign in. | Same form and state in the account layout. |
| Home and modules | A compact header and menu link to Home, available modules, Account, and Administration when permitted. Modules appear in a vertical list. | A persistent sidebar lists the same destinations. Available modules can use a grid in the main content area. |
| Hello World | A page in the shared layout displays “Hello, world!” from the Home module list. | The same greeting appears in the main content area with persistent navigation. |
| Administration | Create an invitation and copy the link from the same panel. | The same panel is reachable from the desktop sidebar. |
| Account security | Backup passkey enrollment and sign-out in a single-column page. | Same actions and form order in a constrained content column. |

## Main paths

- **Activate the owner account.** Open the setup page, enter the one-time code, and create a passkey. Add a second passkey from Account after signing in. After signing in, use Home to open **Hello World**.

- **Accept an invite.** Open the link and choose **Create passkey**. If the browser already has an active session, sign out and reopen the invite or use a private window. If the link is unavailable, ask the administrator for a new one.
- **Invite someone.** In Administration, choose **Create invitation**, then **Copy link** and share it privately with the recipient.
- **Manage a member later.** A future Users page shows account status and role. Confirm suspension and role changes with the affected account visible.
- **Find a module.** Home and navigation show available modules. Direct module links route signed-out visitors through sign-in and return authorized users to their intended page. When no modules are available, Home states that plainly and keeps Account and any permitted admin tools reachable.

## Accessibility and responsive checks

- Target WCAG 2.2 AA. Provide visible labels, focus indicators, meaningful headings, accessible error messages, and status text alongside color.
- Use a 44 CSS pixel target size for primary touch controls. Make every action available by keyboard and touch, including menu opening and row actions.
- Support reflow at 320 CSS pixels and at enlarged text sizes. Keep forms usable with the mobile keyboard open. Pair field errors with a summary that receives focus after a failed submission.
- Check the main paths with phone touch input and desktop keyboard input. Verify the layouts on iOS Safari, Android Chrome, and current desktop browsers.
