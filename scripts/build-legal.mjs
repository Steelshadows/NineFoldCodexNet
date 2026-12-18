import { mkdir, readFile, writeFile } from "node:fs/promises";
import { marked } from "marked";

const source = new URL("../docs/legal/", import.meta.url);
const output = new URL("../.wrangler/legal/", import.meta.url);
await mkdir(output, { recursive: true });

for (const name of ["terms-of-service", "privacy-policy"]) {
  const markdown = await readFile(new URL(`${name}.md`, source), "utf8");
  const html = marked.parse(markdown, { gfm: false });
  await writeFile(new URL(`${name}.html`, output), html);
}
