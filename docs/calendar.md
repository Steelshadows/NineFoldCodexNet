# Calendar and Google Calendar import

The Calendar app gives each account a private agenda. It builds on the discovery plan’s Lepel planner, which starts with an ordinary agenda and lets people plan the energy a day might take. Calendar provides the events that future planning and tracking apps can refer to. Google Calendar import is planned below. [Archived discovery plan](<Project discovery plan.docx.old>)

## First release

- Open Calendar from the App Store or a Home shortcut after an administrator grants access. On phones, start with a day agenda and a compact date picker. On desktops, offer a month overview with the selected day beside it.
- Create, edit, and remove personal events with a title, start and end, optional location, and notes. Support timed and all-day events.

The month picker and day agenda show events that overlap the selected dates. Timed events use the current device time zone in the agenda and retain their original time zone in the editor. Calendar uses UTC when the device time zone is unavailable. At the end of daylight saving time, a repeated local time means the first occurrence. Times that the clock skips must be changed before saving.

An all-day event's **Last day** is inclusive in the editor. D1 stores the range as date-only day numbers with an exclusive end. This keeps dates stable across time zone changes. Native events have stable IDs and an edit revision to protect changes made on another device. All Calendar reads and writes require an app grant and the signed-in account's ownership.

## Planned Google import

Under **Import from Google**, let the user connect Google, pick calendars and a date range, and confirm the import. Show progress and a result with imported, updated, and skipped counts. Show the Google calendar name on imported events.

1. Register a Google Cloud OAuth web client and enable the Calendar API. Configure the consent screen and the exact callback `https://ninefoldcodex.nl/modules/calendar/import/google/callback`. Keep the client secret in a Worker secret. Use test users during development and complete any Google consent verification required for public access. [Google web server OAuth flow](https://developers.google.com/identity/protocols/oauth2/web-server)
2. Start the connection from a signed-in NineFold session with Calendar access. Bind a one-use OAuth state and PKCE verifier to that account and session, give both a short expiry, and validate them on callback before exchanging the authorization code. Use `calendar.calendarlist.readonly` to list calendars and `calendar.events.readonly` to read events. [Calendar API scopes](https://developers.google.com/workspace/calendar/api/auth)
3. Use the calendar list to show the user's calendars and persist the ones they select for this import. Fetch their events in the selected window with `events.list`, `singleEvents=true`, and page tokens. Expand recurring series within that window and handle explicit cancellations. Process and commit one bounded batch at a time so progress can resume after a failed request. [Calendar list](https://developers.google.com/workspace/calendar/api/v3/reference/calendarList/list) · [Event list](https://developers.google.com/workspace/calendar/api/v3/reference/events/list)
4. Make it an on-demand import. Keep the short-lived access token encrypted in D1 with a separate Worker key while the import runs. Clear it on completion, cancellation, or expiry. A later import can reconnect to Google and update the same records. Continuous sync can follow if usage calls for it.

## Data and behavior

| Record | Purpose |
| --- | --- |
| Calendar event | Stable NineFold ID, owner account, title, time or date range, time zone for timed events, optional location and notes, and edit revision. |
| Google event reference, planned | Owner, Google calendar ID, Google event ID, and source update time. Retain the recurring series ID and original start when supplied. |
| Import run, planned | Owner, selected calendars and date window, page cursor, counts, and status. Update the cursor and events in the same D1 batch. |

Use the owner and Google event reference as the import key so a retry updates the same event. Compare source update times so an older batch leaves the latest imported version in place. Keep the NineFold ID stable for links from other apps. Apply explicit Google cancellations to the imported record. Keep personal notes and any future spoon entries in fields or records that a re-import will preserve.

Store timed events as instants with their source timezone. Store all-day start and exclusive end as calendar dates so they stay on the correct days when the user travels or daylight saving time changes. Query events by the signed-in account and the displayed date window. Check Calendar access and account ownership on reads, writes, imports, and callbacks.

## How the archived ideas can become apps

| Earlier idea | Proposed NineFold app |
| --- | --- |
| Lepel planner | **Spoon Planner** adds planned energy costs or gains to Calendar events and totals the plan for the day. |
| Lepel tracker | **Spoon Tracker** records actual costs or gains and unplanned events. A tracker entry can link to a Calendar event for a planned-versus-actual comparison. |
| Lepel-la dashboard | **Energy Reports** shows day, week, month, and three-month comparisons. Export and opt-in pattern insights can follow. |
| Heimdall | **Questionnaire Builder** creates question types, defines scoring, and manages invitations and results. |
| Hermes | **Questionnaire Runner** lets a person complete a questionnaire one question at a time on phone or desktop. |
| Hepheastus | **Personal Plans** guides people through templates for signal plans, wellness recovery action plans, and crisis cards. Each document belongs to its owner. |
| VR AI buddy | A future VR interface can guide a person through an allowed questionnaire or plan using the app's validated question and answer flow. |

For the spoon apps, positive values add energy and negative values spend it. Keep planned and actual entries separate. Treat a skipped event as zero actual and an unrecorded actual as pending. Report the difference as actual minus planned. Use stable event IDs and an explicit account-scoped interface between apps.

## Verification

- Verify native events and imports on a phone and desktop. Include multi-day all-day events, timed events across daylight saving, recurring instances, and cancellations.
- Import the same range twice, then change one event in Google and re-import. Confirm each event keeps one local record and keeps its personal notes.
- Interrupt a paged import and resume it. Check expired authorization and rejected callbacks, and verify that another account cannot read the imported data.
- Measure a representative import on Workers Free and adjust batch size before inviting more users.
