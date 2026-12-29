import { isUuid } from "../ids";
import type { ModuleRequest } from "../modules";
import { redirect } from "../pages";
import {
  applyListChange, invalidSettings, listChanged, listsPath, listUrl, newItems, readImport, readListChange,
  readListSettings, readRevision, validListSettings,
} from "./model";
import {
  listDeletePage, listItemPage, listPage, listSettingsPage, listSharingPage, listsHome, listUnavailable, newListPage,
  type ListFeedback,
} from "./pages";
import { createList, deleteList, getList, listEditors, removeEditor, saveList, shareList, visibleLists, type SavedList } from "./store";

async function openList(context: ModuleRequest, query: URLSearchParams, list: SavedList, issue?: ListFeedback) {
  const view = query.get("view");
  if (view === "settings") {
    const settings = issue?.draft?.get("action") === "settings" ? readListSettings(issue.draft) : list;
    return listSettingsPage(context, list, settings, issue);
  }
  if (view === "sharing" || view === "delete") {
    const owner = context.session.userId;
    if (owner !== list.ownerId) return listUnavailable(context);
    if (view === "delete") return listDeletePage(context, list, issue);
    return listSharingPage(context, list, await listEditors(context.env.DB, owner, list.id), issue);
  }
  const itemId = query.get("item");
  if (itemId) {
    const item = list.items.find(({ id }) => id === itemId);
    if (item) return listItemPage(context, list, item, issue);
    return listPage(context, list, issue ?? { message: "This item is unavailable.", status: 404 });
  }
  return listPage(context, list, issue);
}

async function handleCreate(context: ModuleRequest, form?: FormData) {
  if (!form) return newListPage(context, crypto.randomUUID());
  const { env: { DB: db }, session } = context;
  const id = form.get("id");
  const settings = readListSettings(form);
  if (form.get("action") !== "create" || !isUuid(id) || !validListSettings(settings)) {
    return newListPage(context, isUuid(id) ? id : crypto.randomUUID(), settings, { ...invalidSettings, draft: form });
  }
  const lines = readImport(form.get("lines"));
  if (!Array.isArray(lines)) return newListPage(context, id, settings, { ...lines, draft: form });
  if (await createList(db, session, id, { ...settings, items: newItems(lines) })) {
    return redirect(`${listUrl(id)}&result=created`);
  }
  const current = await getList(db, session.userId, id);
  return current?.ownerId === session.userId ? redirect(listUrl(id))
    : newListPage(context, crypto.randomUUID(), settings, { ...listChanged, draft: form });
}

async function manageList(context: ModuleRequest, list: SavedList, form: FormData) {
  const { env: { DB: db }, session } = context;
  if (list.ownerId !== session.userId) return listUnavailable(context);
  const action = form.get("action");
  if (action === "delete-list") {
    if (readRevision(form.get("revision")) === list.revision && await deleteList(db, session, list)) {
      return redirect(`${listsPath}?result=deleted`);
    }
    const current = await getList(db, session.userId, list.id);
    return current ? listDeletePage(context, current, listChanged) : listUnavailable(context);
  }

  const input = form.get("account");
  const editor = typeof input === "string" ? input.trim().toLowerCase() : "";
  const base = listUrl(list.id, "sharing");
  if (isUuid(editor) && list.ownerId !== editor) {
    if (action === "revoke") {
      await removeEditor(db, session, list.id, editor);
      return redirect(`${base}&result=revoked`);
    }
    const result = await shareList(db, session, list.id, editor);
    if (result !== "unavailable") return redirect(`${base}&result=${result}`);
  }
  return listSharingPage(context, list, await listEditors(db, session.userId, list.id), {
    message: "Enter the ID of another active account with access to Lists.", status: 400, draft: form,
  });
}

async function changeList(context: ModuleRequest, query: URLSearchParams, list: SavedList, form: FormData) {
  const { env: { DB: db }, session } = context;
  const change = readListChange(form);
  if ("message" in change) return openList(context, query, list, { ...change, draft: form });

  let latest = list;
  for (let attempt = 0; attempt < 3; attempt++) {
    const content = applyListChange(latest, change);
    if ("message" in content) return openList(context, query, latest, { ...content, draft: form });
    if (await saveList(db, session, latest, content)) {
      if (change.action === "check-item" && context.request.headers.get("Accept") === "application/json") {
        const saved = await getList(db, session.userId, list.id);
        const item = saved?.items.find(({ id }) => id === change.item);
        if (!saved?.checklist || !item) return Response.json({ error: "Item unavailable" }, { status: 409 });
        return Response.json({ revision: saved.revision, item });
      }
      const base = listUrl(list.id);
      if (change.action === "check-item" || change.action === "move" || change.action === "edit-item") {
        return redirect(`${base}#item-${change.item}`);
      }
      return redirect(`${base}&result=${form.get("action") === "import" ? "imported" : "saved"}`);
    }
    const current = await getList(db, session.userId, list.id);
    if (!current) return listUnavailable(context);
    latest = current;
  }
  return openList(context, query, latest, { ...listChanged, draft: form });
}

export async function handleLists(context: ModuleRequest) {
  const { request, env: { DB: db }, session } = context;
  const query = new URL(request.url).searchParams;
  const saving = request.method === "POST";
  if (query.get("new") === "1") return handleCreate(context, saving ? await request.formData() : undefined);
  const id = query.get("list");
  if (id === null && !saving) return listsHome(context, await visibleLists(db, session.userId));

  const list = isUuid(id) ? await getList(db, session.userId, id) : null;
  if (!list) return listUnavailable(context);
  if (!saving) return openList(context, query, list);

  const form = await request.formData();
  const action = form.get("action");
  return action === "share" || action === "revoke" || action === "delete-list"
    ? manageList(context, list, form) : changeList(context, query, list, form);
}
