import { spoonLabel } from "./fields";

export function configureSpoonPlanner() {
  const slider = document.querySelector<HTMLInputElement>("[data-spoon-slider]");
  const label = document.querySelector<HTMLOutputElement>("#spoon-value-label");
  if (slider && label) {
    const record = slider.form?.querySelector<HTMLInputElement>("[data-record-spoons]");
    const showSpoons = () => {
      const value = slider.valueAsNumber;
      const text = spoonLabel(value);
      label.value = text;
      const meaning = value > 0 ? " expenditure" : value < 0 ? " recovery" : "";
      slider.setAttribute("aria-valuetext", text + meaning);
    };
    slider.addEventListener("input", () => {
      if (record) record.checked = true;
      showSpoons();
    });
    showSpoons();
  }

  const list = document.querySelector("[data-spoon-days]");
  const pagination = document.querySelector("[data-spoon-pagination]");
  const status = document.querySelector("[data-spoon-load-status]");
  if (!list || !pagination || !status || !("IntersectionObserver" in window)) return;
  const more = pagination.querySelector<HTMLAnchorElement>("[data-spoon-more]");
  if (!more) return;

  const load = async (link: HTMLAnchorElement) => {
    if (!link.isConnected) return;
    observer.unobserve(link);
    status.textContent = "Loading appointments…";
    try {
      const url = new URL(link.href);
      if (url.origin !== location.origin) throw new Error();
      const response = await fetch(url, { headers: { Accept: "text/html" } });
      if (!response.ok || response.redirected) throw new Error();
      const page = new DOMParser().parseFromString(await response.text(), "text/html");
      const days = page.querySelector("[data-spoon-days]");
      const next = page.querySelector("[data-spoon-pagination]");
      if (!days || !next) throw new Error();
      const nextLink = next.querySelector<HTMLAnchorElement>("[data-spoon-more]");
      if (nextLink?.getAttribute("href") === link.getAttribute("href")) throw new Error();
      const firstHeading = days.querySelector("h2");
      const focused = document.activeElement === link;
      for (const child of Array.from(days.children)) list.appendChild(child);
      pagination.replaceChildren(...next.children);
      status.textContent = "";
      if (nextLink) observer.observe(nextLink);
      if (focused && firstHeading) {
        firstHeading.tabIndex = -1;
        firstHeading.focus();
      }
    } catch {
      status.textContent = "Could not load more appointments. Use the link to try again.";
    }
  };

  const observer = new IntersectionObserver(([entry]) => {
    if (entry?.isIntersecting && entry.target instanceof HTMLAnchorElement) void load(entry.target);
  }, { rootMargin: "0px 0px 96px" });
  observer.observe(more);
}
