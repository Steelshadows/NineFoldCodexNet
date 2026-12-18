import privacy from "../.wrangler/legal/privacy-policy.html";
import terms from "../.wrangler/legal/terms-of-service.html";
import type { Env } from "./auth";
import { escape, page } from "./pages";

export function legalPage(method: string, path: "/terms" | "/privacy", env: Env) {
  if (method !== "GET" && method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const title = path === "/terms" ? "Terms of Service" : "Privacy Policy";
  if (method === "HEAD") {
    return new Response(null, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }

  const email = env.LEGAL_CONTACT_EMAIL?.trim();
  const contact = email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? `<a href="mailto:${escape(encodeURIComponent(email).replace("%40", "@"))}">${escape(email)}</a>`
    : "[Contact email]";
  const details: Record<string, string> = {
    "[Operator name]": escape(env.LEGAL_OPERATOR_NAME?.trim() || "[Operator name]"),
    "[Operator country]": escape(env.LEGAL_OPERATOR_COUNTRY?.trim() || "[Operator country]"),
    "[Contact email]": contact,
  };
  const address = env.LEGAL_OPERATOR_ADDRESS?.trim();
  const date = env.LEGAL_EFFECTIVE_DATE?.trim();
  const document = (path === "/terms" ? terms : privacy)
    .replace(/\[(?:Operator name|Operator country|Contact email)\]/g, (placeholder) => details[placeholder]);
  return page(title, `<article class="panel legal-document">
    ${date ? `<p class="legal-meta">Effective ${escape(date)}</p>` : ""}
    ${address ? `<p class="legal-meta">Operator mailing address<br>${escape(address)}</p>` : ""}
    ${document}
  </article>`);
}
