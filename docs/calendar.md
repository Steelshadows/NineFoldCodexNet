# Calendar and Google Calendar import

The Calendar app gives each account a private agenda. It builds on the discovery plan’s Lepel planner, which starts with an ordinary agenda and lets people plan the energy a day might take. Calendar provides the events that future planning and tracking apps can refer to. [Archived discovery plan](<Project discovery plan.docx.old>)

## First release

- Open Calendar from the App Store or a Home shortcut after an administrator grants access. On phones, start with a day agenda and a compact date picker. On desktops, offer a month overview with the selected day beside it.
- Create, edit, and remove personal events with a title, start and end, optional location, and notes. Support timed and all-day events.

The month picker and day agenda show events that overlap the selected dates. Timed events use the current device time zone in the agenda and retain their original time zone in the editor. Calendar uses UTC when the device time zone is unavailable. At the end of daylight saving time, a repeated local time means the first occurrence. Times that the clock skips must be changed before saving.

An all-day event's **Last day** is inclusive in the editor. D1 stores the range as date-only day numbers with an exclusive end. This keeps dates stable across time zone changes. Native events have stable IDs and an edit revision to protect changes made on another device. Calendar edits require the signed-in account's ownership and app grant. An owner-approved share gives another account a read-only view. [Shared apps](sharing.md)

## View monthly spoon totals

When Calendar and Dagrapport are available in your account, choose **Spoons** in Calendar. The number under each date is the sum of that day's recorded actual spoon values, including recovery. Each day starts with 12 spoons. Calendar subtracts the actual total and uses the resulting balance for the color.

| Spoons left | Color |
| --- | --- |
| 6 or more | Green |
| 4–5 | Yellow |
| 2–3 | Orange |
| 0–1 | Red |
| Below 0 | Red with a double border |

Days with no recorded value appear without a color. A recorded zero shows a balance of 12. Choose a day to see its actual total and balance, then open its entries in Dagrapport. The same view is available in Shared apps when the owner of the Calendar approves sharing both Calendar and Dagrapport with you. [Dagrapport](dagrapport.md) · [Shared apps](sharing.md)

## Filter and remove events

Choose **Source calendar** and select **Filter**. The month markers and day agenda can show all events, NineFold events, all imported Google events, or a specific imported calendar. The selection follows month and day navigation. Google sources use the stored calendar ID so two calendars with the same name can be filtered independently.

Open **Remove events**, choose a source and type, and enter either or both dates. Both date endpoints are inclusive. Calendar matches events that overlap the range in the displayed time zone and removes each matching event in full. Leave both dates blank to apply your filters across all dates. Select **All calendars** and **All appointments** with both dates blank to empty the calendar. Review the filters before confirming. The confirmation applies once to the signed-in account.

Choose **Type → Exclude appointments with a spoon value** to protect appointments with a saved Spoon Planner value, including zero. The filter applies to each occurrence of a repeating series individually and works with the source and date filters.

Removing events also removes linked Spoon Planner entries. Date-based removal skips matching occurrences while the rest of the series continues. Clearing a source across all dates with **All appointments** removes its matching series. Google keeps the original events. Importing again can create new local copies.

## Repeat an event

In **Add event → Repeat**, choose daily, weekly, monthly, or yearly. Set the interval, choose weekdays for weekly events, or select a date or weekday pattern for monthly events. The series can run indefinitely, through an inclusive date, or for a set number of occurrences including the first. Available intervals and counts are 1 to 999.

Repeating timed appointments use the original local start time and elapsed duration. The start moves forward by the clock change when the local time falls in a daylight saving gap. Dates absent from a month or year are skipped. All-day repeats keep their original number of days.

Open an occurrence to edit the series, remove that occurrence, or remove the whole series. Spoon Planner stores a separate plan for each occurrence date. Editing the series keeps plans and removal exceptions attached to their original occurrence dates.

## Import from Google

Open **Calendar → Import from Google**, authorize read-only access, choose one or more calendars and the first and last day, then select **Import events**. Both dates are inclusive. Calendar advances one page at a time and shows imported, updated, skipped, and cancelled counts. If a Google request fails temporarily, use **Continue import** to retry the same page. Open **Import from Google** in the same NineFold session to resume an interrupted run.

Imported events show their Google calendar name. Open one to read its source details or edit personal notes. Update the source title, times, or location in Google, then import those dates again. A repeat import updates records with newer source versions and preserves the NineFold IDs and personal notes. Explicit Google cancellations hide the affected imported events from the agenda. A removed local copy can return if you import it again.

Each import reads a snapshot of the selected date range. Reconnect for a later import to pick up Google changes. Events that move beyond your chosen dates can be picked up by importing a range that includes their new dates. **Stop import** disconnects Google and keeps the pages already saved.

### Enable Google import

1. Enable the Google Calendar API in your Google Cloud project. Under **Google Auth Platform**, configure the consent screen and audience. For an external app in testing, add the Google accounts that should be able to connect as test users. Google may require consent verification before wider access. [Enable Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com) · [Google web server OAuth flow](https://developers.google.com/identity/protocols/oauth2/web-server)
2. In **Data Access**, add `https://www.googleapis.com/auth/calendar.calendarlist.readonly` and `https://www.googleapis.com/auth/calendar.events.readonly`. Under **Clients**, create a **Web application** client with the authorized redirect URI `https://ninefoldcodex.nl/modules/calendar/import/google/callback`. For local Google testing, also authorize `http://localhost:8787/modules/calendar/import/google/callback` and visit the site on that exact hostname and port. [Calendar API scopes](https://developers.google.com/workspace/calendar/api/auth)
3. In the Cloudflare Worker’s **Settings → Variables and Secrets**, add `GOOGLE_CALENDAR_CLIENT_ID` as a variable or secret and `GOOGLE_CALENDAR_CLIENT_SECRET` as a secret. Add `GOOGLE_CALENDAR_TOKEN_KEY` as a separate secret containing 32 random bytes encoded as 64 hex characters. From an authenticated terminal, these commands set the same values.

   ```sh
   npx wrangler secret put GOOGLE_CALENDAR_CLIENT_ID
   npx wrangler secret put GOOGLE_CALENDAR_CLIENT_SECRET
   openssl rand -hex 32 | npx wrangler secret put GOOGLE_CALENDAR_TOKEN_KEY
   ```

4. For local Google testing, put the same three values in a local `.dev.vars` file and run the usual `npm run db:local` and `npm run dev` commands. Open Calendar with an authorized NineFold account and complete a test import.

## Data and behavior

| Record | Purpose |
| --- | --- |
| Calendar event | Stable NineFold ID, owner account, title, time or date range, time zone for timed events, optional location and notes, and edit revision. |
| NineFold series | Event template and recurrence rule. Calendar and Spoon Planner generate occurrences for the dates being viewed and apply stored exclusions. Occurrence plans are stored by series and date. |
| Google event reference | Owner, Google calendar ID, Google event ID, source update time, cancellation state, and recurring series ID and original start when supplied. |
| Import run | Owner, initiating NineFold session, selected calendars and date window, page cursor, counts, and status. The cursor and event writes commit in the same D1 batch. |

OAuth state is single use and bound to the initiating NineFold session. The PKCE verifier and short-lived Google access token are encrypted with AES-GCM. Access credentials are erased after completion, disconnect, or sign-out. The Worker rejects expired credentials and runs a cleanup every 15 minutes. A new connection from the same account replaces its current import. [Google web server OAuth flow](https://developers.google.com/identity/protocols/oauth2/web-server)

Import requests read Google calendar lists page by page and up to 20 events at a time. Google expands recurring events into instances. The Worker scopes event lookups to the signed-in owner and checks the Calendar grant again before committing each page. Timed events retain their instants and source time zone. All-day events retain their calendar dates across time zones. [Calendar list](https://developers.google.com/workspace/calendar/api/v3/reference/calendarList/list) · [Event list](https://developers.google.com/workspace/calendar/api/v3/reference/events/list)

## How the archived ideas can become apps

| Earlier idea | Proposed NineFold app |
| --- | --- |
| Lepel planner | **Spoon Planner** gives each account a read-only appointment agenda with a saved mood, spoon value, and note per appointment. [Spoon Planner](spoon-planner.md) |
| Lepel tracker | **Dagrapport** records actual costs or gains and unplanned activities. An entry can link to a Calendar appointment for a planned-versus-actual comparison. [Dagrapport](dagrapport.md) |
| Lepel-la dashboard | **Energy Reports** shows day, week, month, and three-month comparisons. Export and opt-in pattern insights can follow. |
| Heimdall | **Questionnaire Builder** creates question types, defines scoring, and manages invitations and results. |
| Hermes | **Questionnaire Runner** lets a person complete a questionnaire one question at a time on phone or desktop. |
| Hepheastus | **Personal Plans** guides people through templates for signal plans, wellness recovery action plans, and crisis cards. Each document belongs to its owner. |
| VR AI buddy | A future VR interface can guide a person through an allowed questionnaire or plan using the app's validated question and answer flow. |

Positive spoon values represent expenditure and negative values represent recovery. Future actuals will link to stable event IDs through an account-scoped interface. Treat a skipped event as zero actual and an unrecorded actual as pending. Report the difference as actual minus planned.

## Verification

- Verify native events and imports on a phone and desktop. Include multi-day all-day events, timed events across daylight saving, recurring instances, and cancellations.
- Import the same range twice, then change one event in Google and re-import. Confirm each event keeps one local record and keeps its personal notes.
- Filter two Google calendars with the same display name, clear one source within a date range, and confirm the other source and dates are preserved.
- Create repeats with each frequency, then verify the date and count limits, linked Spoon Planner entries, and a date-range removal that keeps occurrences outside the range.
- Interrupt a paged import and resume it. Check expired authorization and rejected callbacks, and verify that another account cannot read the imported data.
- Measure a representative import on Workers Free and adjust batch size before inviting more users.
