import { accountName, type Account } from "../accounts";
import type { ModuleRequest } from "../modules";
import { escape, page } from "../pages";
import { limits, listsPath, listUrl, type ListIssue, type ListItem, type ListSettings } from "./model";
import type { ListSummary, SavedList } from "./store";

export type ListFeedback = ListIssue & { draft?: FormData };
type Editor = Pick<Account, "id" | "role" | "displayName">;

const notices = new Map([
  ["created", "List created."], ["saved", "List saved."], ["imported", "Items imported."], ["deleted", "List deleted."],
  ["shared", "Editor added."], ["already", "This account already has edit access."], ["revoked", "Editor removed."],
]);

const initialSettings: ListSettings = { title: "", checklist: true, priority: false, randomise: false };

function frame({ session, appearance, request }: ModuleRequest, title: string, content: string, issue?: ListFeedback) {
  const notice = notices.get(new URL(request.url).searchParams.get("result") ?? "");
  const feedback = issue ? `<p class="form-error" role="alert">${escape(issue.message)}</p>`
    : notice ? `<p class="saved-status" role="status">${escape(notice)}</p>` : "";
  return page(title, `<div class="lists-shell">${feedback}${content}</div>`, { session, appearance, status: issue?.status, path: listsPath });
}

function value(form: FormData | undefined, field: string, limit: number, fallback = "") {
  const entry = form?.get(field);
  return escape((typeof entry === "string" ? entry : fallback).slice(0, limit));
}

function hidden(name: string, value: string | number) {
  return `<input type="hidden" name="${name}" value="${escape(String(value))}">`;
}

function listKind(list: ListSettings) {
  return list.checklist && list.priority ? "Checklist and priority list" : list.priority ? "Priority list" : "Checklist";
}

function toList(list: SavedList) {
  return `<a class="back-link" href="${escape(listUrl(list.id))}">← ${escape(list.title)}</a>`;
}

export function listsHome(context: ModuleRequest, lists: ListSummary[]) {
  const cards = lists.map((list) => `<li>
    <a class="module-card" href="${escape(listUrl(list.id))}">
      <span><strong>${escape(list.title)}</strong><small>${listKind(list)}
        ${context.session.userId !== list.ownerId ? ` · Shared by ${escape(list.owner)}` : ""}</small></span>
      <span class="card-arrow" aria-hidden="true">→</span>
    </a>
  </li>`).join("");
  return frame(context, "Lists", `
    <header class="lists-heading">
      <h1>Lists</h1><a class="action" href="${listsPath}?new=1">New list</a>
    </header>
    ${cards ? `<ul class="module-list lists-cards">${cards}</ul>` : '<p class="panel">Your lists and lists shared with you will appear here.</p>'}
  `);
}

function settingsFields(settings: ListSettings) {
  return `
    <label for="list-title">List title</label>
    <input id="list-title" name="title" type="text" maxlength="${limits.title}" value="${escape(settings.title.slice(0, limits.title))}" required>
    <fieldset class="lists-options">
      <legend>List type</legend>
      <label><input type="checkbox" name="checklist" value="yes"${settings.checklist ? " checked" : ""}> Checklist</label>
      <label><input type="checkbox" name="priority" value="yes"${settings.priority ? " checked" : ""}> Priority list</label>
    </fieldset>
    <fieldset class="lists-options">
      <legend>Fun settings</legend>
      <label><input type="checkbox" name="randomise" value="yes"${settings.randomise ? " checked" : ""}> Enable Randomise</label>
    </fieldset>`;
}

function importField(draft?: FormData) {
  return `
    <label for="list-lines">Items, one per line</label>
    <textarea id="list-lines" name="lines" rows="5" maxlength="${limits.import}">${value(draft, "lines", limits.import)}</textarea>`;
}

export function newListPage(context: ModuleRequest, id: string, settings = initialSettings, issue?: ListFeedback) {
  return frame(context, "New list", `
    <a class="back-link" href="${listsPath}">← Lists</a>
    <h1>New list</h1>
    <form class="panel" method="post" action="${listsPath}?new=1">
      ${hidden("id", id)}${hidden("action", "create")}
      ${settingsFields(settings)}
      ${importField(issue?.draft)}
      <button type="submit">Create list</button>
    </form>`, issue);
}

function revisionForm(list: SavedList, action: string, label: string) {
  return `<form method="post" action="${escape(listUrl(list.id))}">
    ${hidden("revision", list.revision)}
    <button class="secondary" type="submit" name="action" value="${action}"${list.items.length < 2 ? " disabled" : ""}>${label}</button>
  </form>`;
}

function itemRow(list: SavedList, item: ListItem) {
  const text = escape(item.text);
  const url = escape(listUrl(list.id));
  const check = `check-${item.id}`;
  return `<li id="item-${item.id}" class="lists-item" data-list-item="${item.id}">
    <div class="lists-row">
      ${list.priority ? `<button type="button" class="secondary lists-handle" data-list-handle
        aria-label="Reorder ${text}" aria-describedby="lists-reorder-hint" hidden><span aria-hidden="true">⠿</span></button>` : ""}
      ${list.checklist ? `
        <form class="lists-check-form" method="post" action="${url}" data-list-check>
          ${hidden("action", "check-item")}${hidden("item", item.id)}${hidden("item-revision", item.revision)}
          <label class="lists-check" for="${check}">
            <input id="${check}" type="checkbox" name="checked" value="yes"${item.checked ? " checked" : ""}>
            <span class="lists-item-text">${text}</span>
          </label>
          <span role="alert"></span>
          <noscript><button type="submit" class="secondary">Save check</button></noscript>
        </form>` : `<span class="lists-item-text">${text}</span>`}
      <a class="secondary-link lists-edit" href="${url}&amp;item=${item.id}" aria-label="Edit ${text}">Edit</a>
    </div>
  </li>`;
}

export function listPage(context: ModuleRequest, list: SavedList, issue?: ListFeedback) {
  const own = context.session.userId === list.ownerId;
  const url = escape(listUrl(list.id));
  const tag = list.priority ? "ol" : "ul";
  const addDraft = issue?.draft?.get("action") === "add-item" ? issue.draft : undefined;
  const importDraft = issue?.draft?.get("action") === "import" ? issue.draft : undefined;
  return frame(context, list.title, `
    <a class="back-link" href="${listsPath}">← Lists</a>
    <header class="lists-heading">
      <div>
        <h1>${escape(list.title)}</h1>
        <p>${listKind(list)}${own ? "" : ` · Shared by ${escape(list.owner)}`}</p>
      </div>
      <div class="app-actions">
        <a class="secondary-link" href="${escape(listUrl(list.id, "settings"))}">List settings</a>
        ${own ? `<a class="secondary-link" href="${escape(listUrl(list.id, "sharing"))}">Share</a>` : ""}
      </div>
    </header>
    <section class="panel lists-board" aria-label="List items">
      <form class="lists-add" method="post" action="${url}">
        ${hidden("revision", list.revision)}
        <label for="list-add">New item</label>
        <div class="lists-add-row">
          <input id="list-add" name="text" type="text" maxlength="${limits.item}" value="${value(addDraft, "text", limits.item)}" required>
          <button type="submit" name="action" value="add-item">Add item</button>
        </div>
      </form>
      ${list.priority || list.randomise ? `<div class="app-actions lists-order-actions">
        ${list.priority ? revisionForm(list, "upcycle", "Upcycle") : ""}
        ${list.randomise ? revisionForm(list, "randomise", "Randomise") : ""}
      </div>` : ""}
      ${list.priority && list.items.length > 1 ? `<p class="lists-hint" id="lists-reorder-hint" hidden>
        Drag the handle or use its arrow keys to move an item. Upcycle moves the first item to the bottom.
      </p>` : ""}
      ${list.items.length ? `<${tag} class="lists-items${list.priority ? " lists-ranked" : ""}" data-list-items>
        ${list.items.map((item) => itemRow(list, item)).join("")}
      </${tag}>` : "<p>There are no items yet.</p>"}
      ${list.priority ? `<form method="post" action="${url}" data-list-reorder hidden>
        ${hidden("action", "move")}${hidden("revision", list.revision)}
        ${hidden("item", "")}${hidden("target", "")}${hidden("position", "")}
      </form>` : ""}
    </section>
    <details class="panel lists-import"${importDraft ? " open" : ""}>
      <summary>Import from text</summary>
      <form method="post" action="${url}">
        ${hidden("revision", list.revision)}
        ${importField(importDraft)}
        <button type="submit" name="action" value="import">Import items</button>
      </form>
    </details>`, issue);
}

export function listSettingsPage(context: ModuleRequest, list: SavedList, settings: ListSettings = list, issue?: ListFeedback) {
  return frame(context, "List settings", `
    ${toList(list)}
    <h1>List settings</h1>
    <form class="panel" method="post" action="${escape(listUrl(list.id, "settings"))}">
      ${hidden("revision", list.revision)}
      ${settingsFields(settings)}
      <button type="submit" name="action" value="settings">Save settings</button>
    </form>
    ${context.session.userId === list.ownerId
      ? `<a class="secondary-link lists-remove" href="${escape(listUrl(list.id, "delete"))}">Delete list</a>` : ""}`, issue);
}

export function listItemPage(context: ModuleRequest, list: SavedList, item: ListItem, issue?: ListFeedback) {
  const url = escape(listUrl(list.id));
  const index = list.items.findIndex(({ id }) => id === item.id);
  const adjacent = (target: ListItem | undefined, position: "before" | "after", label: string) => target ? `
    <form method="post" action="${url}">
      ${hidden("revision", list.revision)}${hidden("item", item.id)}${hidden("target", target.id)}${hidden("position", position)}
      <button type="submit" class="secondary" name="action" value="move">${label}</button>
    </form>` : "";
  return frame(context, "Edit item", `
    ${toList(list)}
    <h1>Edit item</h1>
    <form class="panel" method="post" action="${url}&amp;item=${item.id}">
      ${hidden("item", item.id)}${hidden("item-revision", item.revision)}
      ${issue?.status === 409 ? `<p>The saved text is “${escape(item.text)}”.</p>` : ""}
      <label for="list-item-text">Item text</label>
      <input id="list-item-text" name="text" type="text" maxlength="${limits.item}" value="${value(issue?.draft, "text", limits.item, item.text)}" required>
      <div class="app-actions">
        <button type="submit" name="action" value="edit-item">Save item</button>
        <button type="submit" name="action" value="remove-item" class="secondary lists-remove" formnovalidate>Remove item</button>
      </div>
    </form>
    ${list.priority && list.items.length > 1 ? `<div class="app-actions">
      ${adjacent(list.items[index - 1], "before", "Move up")}
      ${adjacent(list.items[index + 1], "after", "Move down")}
    </div>` : ""}`, issue);
}

export function listSharingPage(context: ModuleRequest, list: SavedList, editors: Editor[], issue?: ListFeedback) {
  const url = escape(listUrl(list.id, "sharing"));
  const rows = editors.map((editor) => `<li>
    <div><strong>${escape(accountName(editor))}</strong><small>${escape(editor.id)}</small></div>
    <form method="post" action="${url}">
      ${hidden("account", editor.id)}
      <button type="submit" class="secondary" name="action" value="revoke" aria-label="Remove access for ${escape(accountName(editor))}">Remove access</button>
    </form>
  </li>`).join("");
  return frame(context, "Share list", `
    ${toList(list)}
    <h1>Share list</h1>
    <form class="panel" method="post" action="${url}">
      <p>Add someone using the ID on their Account page. They can open and edit the list in Lists.</p>
      <label for="list-account">Account ID</label>
      <input id="list-account" name="account" type="text" maxlength="36" autocomplete="off" spellcheck="false"
        value="${value(issue?.draft, "account", 36)}" required>
      <button type="submit" name="action" value="share">Add editor</button>
    </form>
    <section class="panel">
      <h2>Editors</h2>
      ${rows ? `<ul class="lists-editors">${rows}</ul>` : "<p>You’re the only editor.</p>"}
    </section>`, issue);
}

export function listDeletePage(context: ModuleRequest, list: SavedList, issue?: ListFeedback) {
  return frame(context, "Delete list", `
    ${toList(list)}
    <h1>Delete list</h1>
    <form class="panel" method="post" action="${escape(listUrl(list.id, "delete"))}">
      <p>Delete <strong>${escape(list.title)}</strong> and its items for everyone with access?</p>
      ${hidden("revision", list.revision)}
      <div class="app-actions">
        <button type="submit" class="secondary lists-remove" name="action" value="delete-list">Delete list</button>
        <a class="secondary-link" href="${escape(listUrl(list.id, "settings"))}">Cancel</a>
      </div>
    </form>`, issue);
}

export function listUnavailable(context: ModuleRequest) {
  return frame(context, "List unavailable", `
    <a class="back-link" href="${listsPath}">← Lists</a>
    <h1>List unavailable</h1>
    <p>Open a list you own or one shared with your account.</p>`, { message: "This list is unavailable.", status: 404 });
}
