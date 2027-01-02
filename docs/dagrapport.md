# Dagrapport

Grant **Dagrapport** in **Administration → Manage app access**, then launch it from the App Store or Home. Choose a day and use **Log activity** to save an activity with any mood, actual spoon value, or notes you want to record. Positive values are expenditure and negative values are recovery. The day shows totals for saved values.

The optional spoon slider runs from −12 for recovery through +12 for expenditure and starts at zero on new entries. Moving the slider selects **Record spoon value**. You can also select it to save zero. You can save a start time, an end time, or both for the report day. Dagrapport sorts by start time or by end time when only the end is recorded. Entries with no time follow the timed entries. When times match, the newest entry appears first. Older entries with a timed Calendar link show the available appointment time.

- Use **Calendar appointment** to link to an appointment on the report date. Existing native, imported, and recurring appointments are available with Calendar or Spoon Planner access. A link identifies the individual occurrence of a recurring event.
- With both Spoon Planner and Dagrapport access, open an appointment in Spoon Planner and choose **Log in Dagrapport**. For a new entry, Dagrapport fills in the appointment, title, times on the report day and any saved planned mood, spoons and note, including recurring presets. Review and edit the values before saving. Opening an existing entry or linking an appointment directly in Dagrapport leaves actual values alone. A saved Spoon Planner estimate appears beside the actual value while that appointment remains available.
- With Calendar access, choose **Create a past Calendar appointment** for an unplanned activity. Enter both times for a timed appointment or leave them blank for an all-day appointment. The report date supplies the start date. Calendar saves the title and timing. The activity’s mood, spoon value, and note belong to Dagrapport.

Dagrapport stores each entry in its own D1 record. You can edit or remove the entry and change its appointment link. When you remove the linked appointment from Calendar, the report entry stays available with its saved title and details. A report can also stand on its own without a link.

Choose **Export reports**, set the first and last day, and download a single CSV for that inclusive range. It contains one row per logged activity, with the report date, saved timing, actual mood and spoon value, note, and linked appointment ID when present. Blank values and saved zeroes appear distinctly in the CSV.

With Calendar access, choose **Spoons** in Calendar to see monthly totals calculated from Dagrapport. You can also approve read-only Dagrapport access for another account in Shared apps. The same account can see the monthly spoon view when it has your approval for Calendar as well. [Calendar](calendar.md#view-monthly-spoon-totals) · [Shared apps](sharing.md)

Apply the Dagrapport migration with `npm run db:local` for development or `npx wrangler d1 migrations apply DB --remote` before deployment. [Application commands](../README.md#run-locally)
