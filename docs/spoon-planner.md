# Spoon Planner

Grant **Spoon Planner** to an account in **Administration → Manage app access**, then launch it from the **App store** or a Home shortcut. The agenda opens on today in the device's time zone. Scroll for upcoming dates with appointments, or use **Earlier appointments** for past dates. Calendar appointments appear with their title, time, and location when provided.

Open an appointment to pick an **Anticipatory mood**, set the planned spoon value, and optionally write a brief mood or energy note. A new plan starts at **0** with the mood unset. Values from **+1 to +12** represent expenditure. Values from **−1 to −12** represent recovery. Choose **Save plan** to see the saved mood and spoon value in the agenda.

Spoon Planner grants read-only access to the account's own Calendar appointments inside the planner. A Calendar grant governs editing appointments in Calendar. Spoon Planner stores one private plan per account and event ID in D1. A rescheduled or re-imported appointment keeps its plan when its event ID stays the same. Each date in a repeating series has its own plan. Cancelled Google events disappear from the agenda. Removing an appointment or occurrence removes its linked plan.

The planner saves the mood, spoon value, optional 400-character note, and edit revision. A stale save receives a conflict response so an earlier edit cannot overwrite a newer one. Native and imported appointments use the same local-day rules as Calendar, including all-day ranges.

With Dagrapport access, choose **Log in Dagrapport** on an appointment to record its actual mood, spoon value, and notes in a separate report entry. [Dagrapport](dagrapport.md)

Apply the migrations with `npm run db:local` for development or `npx wrangler d1 migrations apply DB --remote` before deployment. See the [application commands](../README.md#run-locally).
