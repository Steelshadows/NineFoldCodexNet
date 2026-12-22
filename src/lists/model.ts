import { isUuid } from "../ids";

export const listsKey = "lists";
export const listsPath = `/modules/${listsKey}`;
export const limits = { title: 100, item: 240, items: 250, import: 65_000 };

export interface ListSettings {
  title: string;
  checklist: boolean;
  priority: boolean;
  randomise: boolean;
}

export interface ListItem {
  id: string;
  text: string;
  checked: boolean;
  revision: number;
}

export interface ListContent extends ListSettings {
  items: ListItem[];
}

export interface ListIssue {
  message: string;
  status: number;
}

export const listChanged: ListIssue = { message: "The list changed. Review the latest version and try again.", status: 409 };

export function listUrl(id: string, view?: string) {
  const query = new URLSearchParams({ list: id });
  if (view) query.set("view", view);
  return `${listsPath}?${query}`;
}

function cleanLine(value: string) {
  return value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").trim().normalize("NFC");
}

export function readListSettings(form: FormData) {
  const title = form.get("title");
  return {
    title: typeof title === "string" ? cleanLine(title) : "",
    checklist: form.get("checklist") === "yes",
    priority: form.get("priority") === "yes",
    randomise: form.get("randomise") === "yes",
  };
}

export function validListSettings(settings: ListSettings) {
  return settings.title.length > 0 && settings.title.length <= limits.title && (settings.checklist || settings.priority);
}

export function readItemText(value: FormDataEntryValue | null) {
  const text = typeof value === "string" ? cleanLine(value) : "";
  return text.length && text.length <= limits.item ? text : null;
}

export function readImport(value: FormDataEntryValue | null): string[] | ListIssue {
  if (typeof value !== "string" || value.length > limits.import) {
    return { message: "Paste a smaller block of text.", status: 400 };
  }
  const items = value.split(/\r\n|[\r\n\u2028\u2029]/).map(cleanLine).filter(Boolean);
  const longLine = items.findIndex((line) => line.length > limits.item);
  if (longLine !== -1) return {
    message: `Item ${longLine + 1} exceeds ${limits.item} characters. Shorten it and try again.`, status: 400,
  };
  if (items.length > limits.items) return { message: `Use up to ${limits.items} items per list.`, status: 400 };
  return items;
}

export function newItems(lines: string[]) {
  return lines.map((text): ListItem => ({ id: crypto.randomUUID(), text, checked: false, revision: 0 }));
}

export function readRevision(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const revision = Number(value);
  return Number.isSafeInteger(revision) ? revision : null;
}

type OrderChange = {
  action: "move";
  revision: number;
  item: string;
  target: string;
  position: "before" | "after";
} | { action: "upcycle" | "randomise"; revision: number };

type ItemChange = { item: string; itemRevision: number } & (
  { action: "edit-item"; text: string } | { action: "check-item"; checked: boolean } | { action: "remove-item" }
);

type ListChange = OrderChange | ItemChange
  | { action: "settings"; revision: number; settings: ListSettings }
  | { action: "append"; revision: number; items: ListItem[] };

const invalidAction: ListIssue = { message: "Choose an available action and try again.", status: 400 };
export const invalidSettings: ListIssue = {
  message: `Enter a title up to ${limits.title} characters and select Checklist, Priority list, or both.`, status: 400,
};
export const invalidItem: ListIssue = { message: `Enter an item up to ${limits.item} characters.`, status: 400 };

export function readListChange(form: FormData): ListChange | ListIssue {
  const action = form.get("action");
  const item = form.get("item");
  if (action === "edit-item" || action === "check-item" || action === "remove-item") {
    const itemRevision = readRevision(form.get("item-revision"));
    if (!isUuid(item) || itemRevision === null) return invalidAction;
    if (action === "remove-item") return { action, item, itemRevision };
    if (action === "check-item") return { action, item, itemRevision, checked: form.get("checked") === "yes" };
    const text = readItemText(form.get("text"));
    return text ? { action, item, itemRevision, text } : invalidItem;
  }

  const revision = readRevision(form.get("revision"));
  if (revision === null) return invalidAction;
  if (action === "upcycle" || action === "randomise") return { action, revision };
  if (action === "move") {
    const target = form.get("target");
    const position = form.get("position");
    return isUuid(item) && isUuid(target) && item !== target && (position === "before" || position === "after")
      ? { action, revision, item, target, position } : invalidAction;
  }
  if (action === "settings") {
    const settings = readListSettings(form);
    return validListSettings(settings) ? { action, revision, settings } : invalidSettings;
  }
  if (action === "add-item") {
    const text = readItemText(form.get("text"));
    return text ? { action: "append", revision, items: newItems([text]) } : invalidItem;
  }
  if (action === "import") {
    const lines = readImport(form.get("lines"));
    if (!Array.isArray(lines)) return lines;
    return lines.length ? { action: "append", revision, items: newItems(lines) }
      : { message: "Paste at least one item, with one item per line.", status: 400 };
  }
  return invalidAction;
}

function randomOrder(items: ListItem[]) {
  const reordered = items.slice();
  for (let index = reordered.length - 1; index > 0; index--) {
    const choice = Math.floor(Math.random() * (index + 1));
    [reordered[index], reordered[choice]] = [reordered[choice], reordered[index]];
  }
  if (reordered.every((item, index) => item === items[index])) {
    [reordered[0], reordered[1]] = [reordered[1], reordered[0]];
  }
  return reordered;
}

export function applyListChange(list: ListContent & { revision: number }, change: ListChange): ListContent | ListIssue {
  if ("itemRevision" in change) {
    const current = list.items.find(({ id }) => id === change.item);
    if (!current || current.revision !== change.itemRevision) return listChanged;
    if (change.action === "remove-item") return { ...list, items: list.items.filter((item) => item !== current) };
    if (change.action === "check-item" && !list.checklist) return invalidAction;
    const updated = change.action === "check-item" ? { ...current, checked: change.checked } : { ...current, text: change.text };
    return { ...list, items: list.items.map((item) => item === current ? { ...updated, revision: current.revision + 1 } : item) };
  }
  if (change.revision !== list.revision) return listChanged;
  if (change.action === "settings") return { ...list, ...change.settings };
  if (change.action === "append") {
    if (list.items.length + change.items.length > limits.items) {
      return { message: `This list can hold up to ${limits.items} items. Remove some items or import fewer lines.`, status: 400 };
    }
    return { ...list, items: [...list.items, ...change.items] };
  }
  if (change.action === "randomise") {
    return list.randomise && list.items.length > 1 ? { ...list, items: randomOrder(list.items) } : invalidAction;
  }
  if (!list.priority || list.items.length < 2) return invalidAction;
  if (change.action === "upcycle") return { ...list, items: [...list.items.slice(1), list.items[0]] };
  if (change.action === "move") {
    const moving = list.items.find((item) => item.id === change.item);
    const ordered = list.items.filter((item) => item.id !== change.item);
    const target = ordered.findIndex((item) => item.id === change.target);
    if (!moving || target === -1) return listChanged;
    ordered.splice(target + Number(change.position === "after"), 0, moving);
    return { ...list, items: ordered };
  }
  return invalidAction;
}
