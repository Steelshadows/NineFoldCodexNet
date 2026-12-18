import { escape } from "../pages";
import { earliestDay, latestDay } from "./dates";
import { repeatLimit, weekdays, type RepeatFields } from "./repeat";

function option(value: string, label: string, selected: string) {
  return `<option value="${value}"${value === selected ? " selected" : ""}>${label}</option>`;
}

export function repeatControls(fields: RepeatFields, editingSeries: boolean) {
  return `<fieldset class="calendar-repeat">
    <legend>Repeat</legend>
    <label for="repeat-frequency">Frequency</label>
    <select id="repeat-frequency" name="repeat-frequency">
      ${editingSeries ? "" : option("none", "Does not repeat", fields.frequency)}
      ${option("daily", "Daily", fields.frequency)}
      ${option("weekly", "Weekly", fields.frequency)}
      ${option("monthly", "Monthly", fields.frequency)}
      ${option("yearly", "Yearly", fields.frequency)}
    </select>
    <div class="calendar-repeat-options">
      <label for="repeat-interval">Repeat every</label>
      <div class="calendar-repeat-interval">
        <input id="repeat-interval" name="repeat-interval" type="text" inputmode="numeric" maxlength="${String(repeatLimit).length}"
          value="${escape(fields.interval.slice(0, 3))}">
        <span class="repeat-unit repeat-unit-daily" aria-hidden="true">day(s)</span>
        <span class="repeat-unit repeat-unit-weekly" aria-hidden="true">week(s)</span>
        <span class="repeat-unit repeat-unit-monthly" aria-hidden="true">month(s)</span>
        <span class="repeat-unit repeat-unit-yearly" aria-hidden="true">year(s)</span>
      </div>
      <fieldset class="calendar-repeat-weekly">
        <legend>Repeat on</legend>
        <div class="calendar-repeat-weekdays">
          ${weekdays.map((name, index) => `<label class="calendar-repeat-day">
            <input type="checkbox" name="repeat-day" value="${index + 1}"${fields.days.includes(index + 1) ? " checked" : ""}
              aria-label="${name}">
            ${name.slice(0, 3)}
          </label>`).join("")}
        </div>
        <p class="calendar-zone">Leave the days unselected to use the start date’s weekday.</p>
      </fieldset>
      <div class="calendar-repeat-monthly">
        <label for="repeat-monthly">Monthly pattern</label>
        <select id="repeat-monthly" name="repeat-monthly">
          ${option("date", "Same day of the month", fields.monthly)}
          ${option("weekday", "Same weekday and position", fields.monthly)}
          ${option("last-weekday", "Last matching weekday of the month", fields.monthly)}
        </select>
      </div>
      <label for="repeat-ending">Ends</label>
      <select id="repeat-ending" name="repeat-ending">
        ${option("never", "Never", fields.ending)}
        ${option("date", "On a date", fields.ending)}
        ${option("count", "After a number of occurrences", fields.ending)}
      </select>
      <div class="calendar-repeat-until">
        <label for="repeat-until">Last repeat date</label>
        <input id="repeat-until" name="repeat-until" type="date" min="${earliestDay}" max="${latestDay}"
          value="${escape(fields.until.slice(0, 10))}">
      </div>
      <div class="calendar-repeat-count">
        <label for="repeat-count">Occurrences including the first</label>
        <input id="repeat-count" name="repeat-count" type="text" inputmode="numeric" maxlength="${String(repeatLimit).length}"
          value="${escape(fields.count.slice(0, 3))}">
      </div>
    </div>
  </fieldset>`;
}
