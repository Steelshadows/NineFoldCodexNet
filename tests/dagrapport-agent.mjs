import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { readAgentData } from "../src/agents";

const db = new DatabaseSync(":memory:");
db.exec(`
  CREATE TABLE users(id, active);
  INSERT INTO users VALUES ('owner',1);
  CREATE TABLE account_app_access(account_id, app_key);
  INSERT INTO account_app_access VALUES ('owner','dagrapport');
  CREATE TABLE agent_keys(owner_id, token_hash, scopes, expires_at, url_query);
  CREATE TABLE daily_reports(owner_id, report_day, id, title, mood, spoons, note, event_id, revision, timing, created_at);
  INSERT INTO daily_reports VALUES
    ('owner',0,'a','Walk','excited',0,'private','hidden',1,'{"startTime":"23:30","endTime":"00:30","endDay":1}',1),
    ('owner',1,'b','Outside',NULL,NULL,'',NULL,1,NULL,1),
    ('other',0,'c','Other',NULL,NULL,'',NULL,1,NULL,1);
`);
const token = "nfk_" + "a".repeat(64);
db.prepare("INSERT INTO agent_keys VALUES ('owner',?, ?,NULL,NULL)").run(
  createHash("sha256").update(token).digest("hex"), '["spoon-balance"]');
const env = {
  AGENT_LIMIT: { limit: async () => ({ success: true }) },
  DB: { prepare(sql) {
    const statement = db.prepare(sql);
    return { bind: (...args) => ({
      first: () => statement.get(...args),
      all: () => ({ results: statement.all(...args) }),
    }) };
  } },
};
function read(last = "1970-01-01") {
  return readAgentData(new Request("https://example.org/agents", {
    headers: { Authorization: "Bearer " + token },
  }), env, new URLSearchParams({ datarequest: "dagrapport", addinf1: "1970-01-01", addinf2: last }));
}
async function denied(response) {
  assert.match(response.headers.get("content-type"), /html/);
  assert.doesNotMatch(await response.text(), />Walk</);
}
await denied(await read());
db.exec(`UPDATE agent_keys SET scopes='["dagrapport"]'`);
await denied(await read("1970-02-01"));
assert.deepEqual((await (await read()).json()).data, [{
  day: "1970-01-01", title: "Walk", mood: "Excited", spoons: 0, note: "private",
  start: "1970-01-01T23:30", end: "1970-01-02T00:30", timeSource: "local",
  appointmentTitle: null, plannedSpoons: null,
}]);
db.exec("DELETE FROM account_app_access");
await denied(await read());
