import { handleDagrapport } from "../src/dagrapport/index";
import { handleSpoonPlanner } from "../src/spoon-planner/index";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { getSpoonPlan, listSpoonPlans, saveSpoonPlan } from "../src/spoon-planner/plans";
import { getCalendarEvent, createCalendarEvent } from "../src/calendar/events";
import { getCalendarSeries, createCalendarSeries } from "../src/calendar/series-store";
import { exclusionsForWindow } from "../src/calendar/series";
import { fromDayNumber, calendarDateWindow } from "../src/calendar/dates";
import { eventDays } from "../src/calendar/pages";

const sql = new DatabaseSync(":memory:");
for (const file of readdirSync("migrations").filter(f => f.endsWith(".sql")).sort()) {
  sql.exec(readFileSync("migrations/" + file, "utf8"));
}
sql.exec(`
  INSERT INTO users(id,role) VALUES ('me','member');
  INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES ('token','me',0,unixepoch()+3600);
  INSERT INTO account_app_access(account_id,app_key,granted_at) VALUES ('me','spoon-planner',0);
`);
const db = {
  prepare(query) {
    const statement = sql.prepare(query);
    return { bind: (...args) => ({
      first: key => (key ? statement.get(...args)?.[key] : statement.get(...args)) ?? null,
      run: () => ({ meta: statement.run(...args) }),
      all: () => ({ results: statement.all(...args) }),
    }) };
  },
  batch(queries) { return queries.map(q => q.run()); },
};
const session = { userId: "me", sessionHash: "token" };
const series = crypto.randomUUID();
const id = day => series + "." + day;
const event = day => getCalendarEvent(db, "me", id(day));
const read = day => getSpoonPlan(db, "me", id(day));
const template = { title: "Daily", location: "", notes: "", startDay: 0, endDay: 1,
  startAt: null, endAt: null, timeZone: null, background: 1 };
const single = crypto.randomUUID();
await createCalendarEvent(db, "me", single, template);
assert.equal((await getCalendarEvent(db, "me", single)).background, 1);
await createCalendarSeries(db, "me", series, { ...template, backgroundDays: { 2: 0 } },
  { frequency: "daily", interval: 1, ending: "never", lastDay: 100000, count: 0, days: [] });
const hidden = await event(1);
assert.equal(hidden.background, 1);
assert.equal((await event(2)).background, 0);
const month = fromDayNumber(0);
assert.equal(eventDays(month, [hidden], "UTC").size, 0);
assert.deepEqual([...eventDays(month, [hidden, { ...hidden, background: 0 }], "UTC")], [1]);
async function save(day, spoons, scope, force = false) {
  return saveSpoonPlan(db, session, await event(day), {
    revision: (await read(day))?.revision ?? 0, mood: "excited", note: String(spoons), spoons,
  }, scope, force);
}
assert(await save(5, 0, "one"));
assert(await save(3, 2, "future"));
assert.equal(await read(2), null);
assert.equal((await read(5)).spoons, 0);
assert.equal((await read(3000)).note, "2");
const window = calendarDateWindow(month, fromDayNumber(10), "UTC");
const stored = await getCalendarSeries(db, "me", series);
assert.deepEqual(exclusionsForWindow(stored, window, []), [{first: 0, end: 3}]);
assert(await save(2, 4, "all"));
assert.equal((await read(1)).spoons, 4);
assert.equal((await read(4)).spoons, 2);
assert.equal(await save(4, 8, "all", true), false);
assert.equal((await read(4)).spoons, 2);
assert.equal((await read(5)).spoons, 0);
async function open(body) {
  const request = new Request("https://example.org/modules/spoon-planner?day=1970-01-05&event=" + id(4),
    body ? { method: "POST", body: new URLSearchParams(body) } : {});
  return handleSpoonPlanner({ request, session, env: { DB: db }, appearance: { theme: "light" } });
}
assert.doesNotMatch(await (await open()).text(), /value="force"/);
assert.equal((await open({ action: "force-setting", enable: "yes" })).status, 303);
assert.match(await (await open()).text(), /value="force"/);
assert(await save(4, 8, "future", true));
assert.equal((await read(3)).spoons, 2);
assert.equal((await read(5)).note, "8");
const plans = await listSpoonPlans(db, "me", [id(1), id(5), id(500)]);
assert.deepEqual([...plans.values()].map(p => p.spoons).sort(), [4,8,8]);
assert(await save(4, 1, "all", true));
assert.equal((await read(1)).spoons, 1);
assert.equal((await read(5)).spoons, 1);

// Follow the actual planner link and compare with a direct Dagrapport request.
sql.exec("INSERT INTO account_app_access(account_id,app_key,granted_at) VALUES ('me','dagrapport',0)");
const link = (await (await open()).text()).match(/href="([^"]+)">Log in Dagrapport/)[1].replaceAll("&amp;", "&");
const url = new URL(link, "https://example.org");
function report(target) {
  return handleDagrapport({ request: new Request(target), session, env: { DB: db }, appearance: { theme: "light" } });
}
assert(await save(4, 0, "one"));
const draft = await (await report(url)).text();
assert.match(draft, /value="excited" selected/);
assert.match(draft, /data-record-spoons checked/);
assert.match(draft, />0<\/textarea>/);
const direct = new URL(url);
direct.searchParams.delete("from");
assert.doesNotMatch(await (await report(direct)).text(), /data-record-spoons checked|value="excited" selected|>0<\/textarea>/);
const inherited = new URL(url);
inherited.searchParams.set("event", id(6));
inherited.searchParams.set("day", "1970-01-07");
assert.match(await (await report(inherited)).text(), />1<\/textarea>/);
const existing = crypto.randomUUID();
sql.prepare("INSERT INTO daily_reports(owner_id,id,report_day,title,event_id,created_at) VALUES ('me',?,4,'Actual',?,0)")
  .run(existing, id(4));
assert.ok((await report(url)).headers.get("location").includes(existing));
