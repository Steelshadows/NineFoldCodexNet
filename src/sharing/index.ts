import { accountName } from "../accounts";
import { isUuid } from "../ids";
import { shareableModules, type ModuleRequest } from "../modules";
import { page, redirect } from "../pages";
import { manageSharing, sharedApps, sharingNotice } from "./pages";
import { manageSharingPath, sharedAppsPath, sharedAppViewPath } from "./paths";
import {
  decideAppShare, getAllowedShare, isShareDecision, listManagedShares, listOutgoingShares, requestAppShare,
  revokeAppShare, unblockAppRequests,
} from "./store";

export async function handleSharedApps(context: ModuleRequest) {
  const { request, env: { DB: db }, session, appearance } = context;
  const url = new URL(request.url);
  const apps = shareableModules();
  if (url.pathname === sharedAppViewPath) {
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
    const id = url.searchParams.get("share");
    const share = isUuid(id) ? await getAllowedShare(db, session.userId, id) : null;
    const app = apps.find((module) => module.key === share?.appKey);
    if (!share || !app || (app.role && app.role !== share.role)) {
      return page("Shared app unavailable", `
        <a class="back-link" href="${sharedAppsPath}">← Shared apps</a>
        <h1>Shared app unavailable</h1>
        <p>This link requires current read-only permission from the account owner.</p>
      `, { session, appearance, status: 403 });
    }
    return app.readOnly.open(context, {
      shareId: share.id, ownerId: share.accountId, ownerName: accountName(share),
    });
  }

  if (request.method === "POST") {
    const form = await request.formData();
    const field = form.get("owner");
    const account = typeof field === "string" ? field.trim().toLowerCase() : "";
    const submission = form.get("submission");
    const app = apps.find(({ key }) => key === form.get("app"));
    let error = "Enter another person’s account ID and choose an app.";
    if (isUuid(account) && account !== session.userId && isUuid(submission) && app) {
      const result = await requestAppShare(db, session, account, app, submission);
      if (result !== "unavailable") return redirect(`${sharedAppsPath}?result=${result}`);
      error = "That account can’t receive this access request.";
    }
    return sharedApps(context, apps, await listOutgoingShares(db, session.userId), { account, appKey: app?.key, error });
  }
  return sharedApps(context, apps, await listOutgoingShares(db, session.userId), {
    notice: sharingNotice(url.searchParams.get("result")),
  });
}

export async function handleManageSharing(context: ModuleRequest) {
  const { request, env: { DB: db }, session } = context;
  if (request.method === "POST") {
    const form = await request.formData();
    const id = form.get("request");
    const action = form.get("action");
    if (!isUuid(id)) return new Response("Choose a request or account.", { status: 400 });
    if (isShareDecision(action)) {
      const result = await decideAppShare(db, session, id, action);
      return redirect(`${manageSharingPath}?result=${result}`);
    }
    if (action === "revoke") {
      await revokeAppShare(db, session.userId, id);
      return redirect(`${manageSharingPath}?result=revoked`);
    }
    if (action === "unblock") {
      await unblockAppRequests(db, session.userId, id);
      return redirect(`${manageSharingPath}?result=unblocked`);
    }
    return new Response("Choose a sharing action.", { status: 400 });
  }
  const { shares, blocks } = await listManagedShares(db, session.userId);
  return manageSharing(context, shares, blocks, sharingNotice(new URL(request.url).searchParams.get("result")));
}
