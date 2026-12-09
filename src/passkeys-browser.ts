import { startAuthentication, startRegistration } from "@simplewebauthn/browser";

async function post<Result>(path: string, data = {}): Promise<Result> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) {
    const failure = result as { error?: string };
    throw new Error(failure.error ?? "The request failed. Try again.");
  }
  return result as Result;
}

const form = document.querySelector<HTMLFormElement>("form[data-passkey]");
const feedback = document.querySelector<HTMLElement>("#feedback");
const submit = form?.querySelector<HTMLButtonElement>("button");

if (form && feedback && submit) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    submit.disabled = true;
    feedback.textContent = "";
    const action = form.dataset.passkey;
    try {
      if (action === "sign-in") {
        const optionsJSON = await post<Parameters<typeof startAuthentication>[0]["optionsJSON"]>(
          "/auth/sign-in/options",
        );
        const response = await startAuthentication({ optionsJSON });
        await post("/auth/sign-in/verify", { response });
        location.assign(form.dataset.next ?? "/");
      } else {
        const setup = action === "setup";
        const route = setup ? "/auth/setup" : "/auth/backup";
        const code = new FormData(form).get("code");
        const optionsJSON = await post<Parameters<typeof startRegistration>[0]["optionsJSON"]>(
          `${route}/options`, setup && typeof code === "string" ? { code: code.trim() } : {},
        );
        const response = await startRegistration({ optionsJSON });
        await post(`${route}/verify`, { response });
        if (setup) location.assign("/sign-in?setup=complete");
        else feedback.textContent = "Backup passkey added.";
      }
    } catch (error) {
      feedback.textContent = error instanceof Error ? error.message : "The passkey request failed.";
    } finally {
      submit.disabled = false;
    }
  });
}
