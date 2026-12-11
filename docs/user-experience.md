# User experience

The same links, forms, and permissions work across screen sizes. A folding header menu gives phone and desktop users access to Home, Dashboard, App store, Account, and Settings. The menu shows Administration to administrators.

## Screens

| Screen | Phone | Desktop |
| --- | --- | --- |
| Sign in | A single passkey button opens the device’s verification prompt. | The same prompt follows a keyboard-accessible button in a centered panel. |
| Accept invitation | Create a passkey from the invite page, then sign in. | Same form and state in the account layout. |
| Home | A launcher grid opens after sign-in. Press and hold a tile or choose Edit home to place apps and widgets. All apps opens the Dashboard. | The same layout uses more space for widgets. Drag with a mouse or use the keyboard-friendly move controls. |
| Dashboard | Notifications appear above the app grid with Mark as read and Dismiss actions. The grid shows every module available to the signed-in user. | The notifications follow the same order and the grid uses more columns when space permits. |
| App store | Browse icons and names for apps granted to the account. Open an app to read its summary, launch it, or change its Home shortcut. | The same catalog and detail pages are available from the menu. |
| Settings | Edit your display name, choose a theme, and select a Home wallpaper. | The same choices apply to the signed-in account. |
| Administration | Create and copy invitations, manage member names and app grants, and send notifications. | The same controls are reachable from the folding menu. |
| Account security | Backup passkey enrollment and sign-out in a single-column page. | Same actions and form order in a constrained content column. |

## Main paths

- **Activate the owner account.** Open the setup page, enter the one-time code, and create a passkey. Add a second passkey from Account after signing in. After signing in, use Home to open **Hello World**.

- **Accept an invite.** Open the link and choose **Create passkey**. If the browser already has an active session, sign out and reopen the invite or use a private window. If the link is unavailable, ask the administrator for a new one.
- **Invite someone.** In Administration, choose **Create invitation**, then **Copy link** and share it privately with the recipient.
- **Manage a member later.** A future Users page shows account status and role. Confirm suspension and role changes with the affected account visible.
- **Edit Home.** Add feature apps, a clock, or a calendar. The folding menu provides navigation to platform pages. Drag tiles or move them using the buttons, resize widgets, and save the layout. The account stores the layout, theme, and wallpaper for use on other devices.
- **Group apps.** In Edit home, choose **New group**, enter a name, and choose apps. Tap the group to launch its apps. Edit the group to move apps in or out, or ungroup it to return its shortcuts to Home.
- **Find a module.** Use All apps on Home or Dashboard in the menu. Direct module links route signed-out visitors through sign-in and return authorized users to their intended page.
- **Manage app access.** Open Administration → Manage app access and choose an account. Match the ID in the list to the member's Account page, then grant or revoke a specific app. Access changes take effect on the member's next request.
- **Read notifications.** A red dot appears on Menu, Dashboard, and All apps when an unread notification exists. Mark a message as read to keep it on the Dashboard. Dismiss it to remove it from view.
- **Send a notification.** Open Administration → Send notifications, choose the recipients, and enter a title and message. Choose All accounts to send the same message to everyone.
- **Rename an account.** Use Settings → Profile to change your own display name. Administrators can open Manage app access, select a member, and update that member's display name.

## Accessibility and responsive checks

- Target WCAG 2.2 AA. Provide visible labels, focus indicators, meaningful headings, accessible error messages, and status text alongside color.
- Use a 44 CSS pixel target size for primary touch controls. Make every action available by keyboard and touch, including menu opening and row actions.
- Support reflow at 320 CSS pixels and at enlarged text sizes. Keep forms usable with the mobile keyboard open. Pair field errors with a summary that receives focus after a failed submission.
- Check the main paths with phone touch input and desktop keyboard input. Verify the layouts on iOS Safari, Android Chrome, and current desktop browsers.
