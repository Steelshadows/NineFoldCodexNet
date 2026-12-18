export const sharedAppsKey = "shared-apps";
export const sharedAppsPath = `/modules/${sharedAppsKey}`;
export const sharedAppViewPath = `${sharedAppsPath}/view`;
export const manageSharingPath = "/account/sharing";

export interface SharedAppView {
  shareId: string;
  ownerId: string;
  ownerName: string;
}

export function sharedAppUrl(shareId: string, query = new URLSearchParams()) {
  query.set("share", shareId);
  return `${sharedAppViewPath}?${query}`;
}
