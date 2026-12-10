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
  const action = form.dataset.passkey;
  const inviteCode = action === "invite" ? location.hash.slice(1) : "";
  if (action === "invite") {
    history.replaceState(null, "", location.pathname);
    if (!inviteCode) {
      submit.disabled = true;
      feedback.textContent = "Open the complete invitation link you received.";
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    submit.disabled = true;
    feedback.textContent = "";
    try {
      if (action === "sign-in") {
        const optionsJSON = await post<Parameters<typeof startAuthentication>[0]["optionsJSON"]>(
          "/auth/sign-in/options",
        );
        const response = await startAuthentication({ optionsJSON });
        await post("/auth/sign-in/verify", { response });
        location.assign(form.dataset.next ?? "/");
      } else {
        const route = `/auth/${action}`;
        const code = action === "invite" ? inviteCode : new FormData(form).get("code");
        const optionsJSON = await post<Parameters<typeof startRegistration>[0]["optionsJSON"]>(
          `${route}/options`, typeof code === "string" ? { code: code.trim() } : {},
        );
        const response = await startRegistration({ optionsJSON });
        await post(`${route}/verify`, { response });
        if (action === "setup") location.assign("/sign-in?setup=complete");
        else if (action === "invite") location.assign("/sign-in?invite=complete");
        else feedback.textContent = "Backup passkey added.";
      }
    } catch (error) {
      feedback.textContent = error instanceof Error ? error.message : "The passkey request failed.";
    } finally {
      submit.disabled = false;
    }
  });
}

const createForm = document.querySelector<HTMLFormElement>("#create-invitation");
const createButton = createForm?.querySelector<HTMLButtonElement>("button");
const issued = document.querySelector<HTMLElement>("#issued-invitation");
const link = document.querySelector<HTMLInputElement>("#invitation-link");
const copy = document.querySelector<HTMLButtonElement>("#copy-invitation");

if (createForm && createButton && issued && link && copy && feedback) {
  createForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    createButton.disabled = true;
    feedback.textContent = "";
    try {
      const result = await post<{ url: string }>(createForm.action);
      link.value = result.url;
      issued.hidden = false;
      feedback.textContent = "Invitation created.";
    } catch (error) {
      feedback.textContent = error instanceof Error ? error.message : "The invitation could not be created.";
    } finally {
      createButton.disabled = false;
    }
  });

  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(link.value);
      feedback.textContent = "Invitation link copied.";
    } catch {
      link.focus();
      link.select();
      feedback.textContent = "Copy the selected invitation link.";
    }
  });
}
