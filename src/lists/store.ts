import { accountName, type Account } from "../accounts";
import type { Session } from "../auth";
import { listsKey, type ListContent, type ListSettings } from "./model";

type ListRow = {
  id: string;
  ownerId: string;
  ownerName: string | null;
  ownerRole: Account["role"];
  title: string;
  checklist: number;
  priority: number;
  randomise: number;
  revision: number;
};

export type ListSummary = ListSettings & Pick<ListRow, "id" | "ownerId" | "revision"> & { owner: string };
export type SavedList = ListSummary & Pick<ListContent, "items">;

const fields = `
  list.id, list.owner_id AS ownerId, list.title, list.checklist, list.priority, list.randomise, list.revision,
  owner.display_name AS ownerName, owner.role AS ownerRole
`;
const availableOwner = `
  JOIN users owner ON owner.id = list.owner_id AND owner.active = 1
  JOIN account_app_access owning ON owning.account_id = owner.id AND owning.app_key = '${listsKey}'
`;
const activeActor = `
  SELECT actor.id FROM sessions s
  JOIN users actor ON actor.id = s.user_id AND actor.active = 1
  JOIN account_app_access allowed ON allowed.account_id = actor.id AND allowed.app_key = '${listsKey}'
  WHERE s.token_hash = ? AND s.user_id = ? AND s.expires_at > unixepoch()
`;

function summary(row: ListRow): ListSummary {
  return {
    id: row.id, ownerId: row.ownerId, revision: row.revision, title: row.title,
    checklist: row.checklist === 1, priority: row.priority === 1, randomise: row.randomise === 1,
    owner: accountName({ displayName: row.ownerName, role: row.ownerRole }),
  };
}

export async function visibleLists(db: D1Database, user: string) {
  const rows = await db.prepare(`
    WITH accessible AS (
      SELECT id FROM lists WHERE owner_id = ?
      UNION ALL SELECT list_id FROM list_editors WHERE account_id = ?
    )
    SELECT ${fields} FROM accessible
    JOIN lists list ON list.id = accessible.id
    ${availableOwner}
    ORDER BY list.updated_at DESC, list.title COLLATE NOCASE, list.id
  `).bind(user, user).all<ListRow>();
  return rows.results.map(summary);
}

export async function getList(db: D1Database, user: string, id: string): Promise<SavedList | null> {
  const row = await db.prepare(`
    SELECT ${fields}, list.items FROM lists list
    ${availableOwner}
    WHERE list.id = ? AND (list.owner_id = ? OR EXISTS (
      SELECT 1 FROM list_editors WHERE list_id = list.id AND account_id = ?
    ))
  `).bind(id, user, user).first<ListRow & { items: string }>();
  return row ? { ...summary(row), items: JSON.parse(row.items) as ListContent["items"] } : null;
}

function contentValues(content: ListContent) {
  return [content.title, Number(content.checklist), Number(content.priority), Number(content.randomise), JSON.stringify(content.items)];
}

export async function createList(db: D1Database, session: Session, id: string, content: ListContent) {
  const result = await db.prepare(`
    INSERT INTO lists (id, owner_id, title, checklist, priority, randomise, items, updated_at)
    SELECT ?, actor.id, ?, ?, ?, ?, ?, unixepoch() FROM (${activeActor}) actor WHERE 1
    ON CONFLICT(id) DO NOTHING
  `).bind(id, ...contentValues(content), session.sessionHash, session.userId).run();
  return result.meta.changes === 1;
}

export async function saveList(db: D1Database, session: Session, list: SavedList, content: ListContent) {
  const result = await db.prepare(`
    UPDATE lists AS list SET title = ?, checklist = ?, priority = ?, randomise = ?, items = ?,
      revision = revision + 1, updated_at = unixepoch()
    WHERE list.id = ? AND list.revision = ?
      AND EXISTS (
        SELECT 1 FROM (${activeActor}) actor
        WHERE list.owner_id = actor.id OR EXISTS (
          SELECT 1 FROM list_editors WHERE list_id = list.id AND account_id = actor.id
        )
      )
      AND EXISTS (
        SELECT 1 FROM users owner
        JOIN account_app_access owning ON owning.account_id = owner.id AND owning.app_key = '${listsKey}'
        WHERE owner.id = list.owner_id AND owner.active = 1
      )
  `).bind(...contentValues(content), list.id, list.revision, session.sessionHash, session.userId).run();
  return result.meta.changes === 1;
}

export async function deleteList(db: D1Database, session: Session, list: SavedList) {
  const result = await db.prepare(`
    DELETE FROM lists WHERE id = ? AND revision = ? AND owner_id IN (${activeActor})
  `).bind(list.id, list.revision, session.sessionHash, session.userId).run();
  return result.meta.changes === 1;
}

export async function listEditors(db: D1Database, owner: string, list: string) {
  const rows = await db.prepare(`
    SELECT editor.id, editor.role, editor.display_name AS displayName
    FROM list_editors
    JOIN lists ON lists.id = list_editors.list_id
    JOIN users editor ON editor.id = list_editors.account_id
    WHERE lists.id = ? AND lists.owner_id = ?
    ORDER BY editor.display_name COLLATE NOCASE, editor.id
  `).bind(list, owner).all<Pick<Account, "id" | "role" | "displayName">>();
  return rows.results;
}

export async function shareList(db: D1Database, session: Session, list: string, editor: string) {
  const notification = crypto.randomUUID();
  const result = await db.batch([
    db.prepare(`
      INSERT INTO notifications (id, title, message, sent_at, sent_by)
      SELECT ?, 'List shared with you', ?, unixepoch(), list.owner_id
      FROM lists list JOIN (${activeActor}) actor ON actor.id = list.owner_id
      JOIN users editor ON editor.id = ? AND editor.active = 1 AND editor.id <> actor.id
      JOIN account_app_access allowed ON allowed.account_id = editor.id AND allowed.app_key = '${listsKey}'
      WHERE list.id = ? AND NOT EXISTS (
        SELECT 1 FROM list_editors WHERE list_id = list.id AND account_id = editor.id
      )
    `).bind(notification, `${accountName(session)} shared a list with you. Open Lists to edit it.`,
      session.sessionHash, session.userId, editor, list),
    db.prepare(`
      INSERT INTO list_editors (list_id, account_id) SELECT ?, ? FROM notifications WHERE id = ?
    `).bind(list, editor, notification),
    db.prepare(`
      INSERT INTO notification_recipients (account_id, notification_id)
      SELECT ?, id FROM notifications WHERE id = ?
    `).bind(editor, notification),
  ]);
  if (result[0].meta.changes === 1) return "shared";
  const member = await db.prepare(`
    SELECT 1 FROM list_editors JOIN lists ON lists.id = list_editors.list_id
    WHERE list_id = ? AND account_id = ? AND lists.owner_id = ?
  `).bind(list, editor, session.userId).first();
  return member ? "already" : "unavailable";
}

export async function removeEditor(db: D1Database, session: Session, list: string, editor: string) {
  const result = await db.prepare(`
    DELETE FROM list_editors WHERE list_id = ? AND account_id = ?
    AND list_id IN (SELECT id FROM lists WHERE owner_id IN (${activeActor}))
  `).bind(list, editor, session.sessionHash, session.userId).run();
  return result.meta.changes === 1;
}
