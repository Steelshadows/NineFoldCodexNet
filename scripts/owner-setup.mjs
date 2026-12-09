import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

const mode = process.argv[2] ?? "--local";
if (process.argv.length > 3 || !["--local", "--remote"].includes(mode)) {
  console.error("Usage: npm run owner:setup -- [--local|--remote]");
  process.exit(1);
}

const code = randomBytes(32).toString("hex");
const digest = createHash("sha256").update(code).digest("hex");
const expiresAt = Math.floor(Date.now() / 1000) + 15 * 60;
const sql = `
  INSERT INTO owner_setup (singleton, token_hash, expires_at)
  SELECT 1, '${digest}', ${expiresAt} WHERE NOT EXISTS (SELECT 1 FROM users)
  ON CONFLICT(singleton) DO UPDATE SET token_hash = excluded.token_hash, expires_at = excluded.expires_at
  RETURNING singleton;
`;
const wrangler = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
const result = spawnSync(process.execPath, [wrangler, "d1", "execute", "DB", mode, "--json",
  "--command", sql], { encoding: "utf8" });

if (result.status !== 0) {
  console.error("Could not save an owner setup code. Apply the D1 migrations and check Wrangler access.");
  process.exit(1);
}

const statements = JSON.parse(result.stdout);
if (!statements.some((statement) => statement.results?.some((row) => row.singleton === 1))) {
  console.error("Owner setup is already complete.");
  process.exit(1);
}
console.log("Open /setup on your site's final origin. Enter this one-time code within 15 minutes.");
console.log(code);
