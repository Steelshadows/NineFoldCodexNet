export function groupApps(tile: HTMLElement): string[] {
  return JSON.parse(tile.dataset.apps ?? "[]") as string[];
}

export function configureHomeGroups(
  grid: HTMLUListElement, cloneTile: (id: string) => HTMLElement | null, selectTile: (tile: HTMLElement) => void,
) {
  const editor = document.querySelector<HTMLDialogElement>("#group-editor")!;
  const editorTitle = document.querySelector<HTMLElement>("#group-editor-title")!;
  const form = document.querySelector<HTMLFormElement>("#group-editor-form")!;
  const nameInput = document.querySelector<HTMLInputElement>("#group-name")!;
  const save = document.querySelector<HTMLButtonElement>("#keep-group")!;
  const template = document.querySelector<HTMLTemplateElement>("#home-group-template")!;
  const viewer = document.querySelector<HTMLDialogElement>("#open-group")!;
  const viewerTitle = document.querySelector<HTMLElement>("#open-group-title")!;
  const appList = document.querySelector<HTMLUListElement>("#group-app-list")!;
  const empty = document.querySelector<HTMLElement>("#empty-group")!;
  let editing: HTMLElement | null = null;

  function renderGroup(tile: HTMLElement, name: string, apps: string[]) {
    tile.dataset.title = name;
    tile.dataset.apps = JSON.stringify(apps);
    tile.querySelector(".group-name")!.textContent = name;
    tile.querySelector(".tile-picker-target")!.setAttribute("aria-label", `Select ${name}`);
    const marks = apps.slice(0, 4).flatMap((id) => {
      const mark = cloneTile(id)?.querySelector(".app-icon")?.textContent;
      if (!mark) return [];
      const cell = document.createElement("span");
      cell.textContent = mark;
      return [cell];
    });
    tile.querySelector(".group-icon")!.replaceChildren(...marks);
  }

  function restoreShortcuts(ids: string[], reference: Node | null) {
    for (const id of ids) {
      const shortcut = cloneTile(id);
      if (shortcut) grid.insertBefore(shortcut, reference);
    }
  }

  function edit(group: HTMLElement | null) {
    editing = group;
    editorTitle.textContent = group ? "Edit group" : "New group";
    save.textContent = group ? "Update group" : "Create group";
    nameInput.value = group?.dataset.title ?? "";
    nameInput.setCustomValidity("");
    const apps = new Set(group ? groupApps(group) : []);
    for (const option of form.querySelectorAll<HTMLInputElement>('input[name="apps"]')) {
      option.checked = apps.has(option.value);
    }
    editor.showModal();
    nameInput.focus();
  }

  nameInput.addEventListener("input", () => nameInput.setCustomValidity(""));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = nameInput.value.trim();
    if (!name) {
      nameInput.setCustomValidity("Enter a group name.");
      nameInput.reportValidity();
      return;
    }
    const chosen = new Set(new FormData(form).getAll("apps").filter((id): id is string => typeof id === "string"));
    const previousApps = editing ? groupApps(editing) : [];
    const apps = previousApps.filter((id) => chosen.has(id));
    for (const app of chosen) if (!previousApps.includes(app)) apps.push(app);

    for (const tile of grid.querySelectorAll<HTMLElement>("[data-tile-id]")) {
      if (tile === editing) continue;
      if (tile.dataset.kind === "group") {
        const members = groupApps(tile);
        const remaining = members.filter((id) => !chosen.has(id));
        if (members.length !== remaining.length) renderGroup(tile, tile.dataset.title ?? "", remaining);
      } else if (chosen.has(tile.dataset.tileId ?? "")) {
        tile.remove();
      }
    }

    const group = editing ?? template.content.firstElementChild!.cloneNode(true) as HTMLElement;
    if (!editing) {
      group.dataset.tileId = `group:${crypto.randomUUID()}`;
      grid.appendChild(group);
    }
    renderGroup(group, name, apps);
    restoreShortcuts(previousApps.filter((id) => !chosen.has(id)), group.nextSibling);
    editor.close();
    selectTile(group);
  });

  function open(group: HTMLElement) {
    viewerTitle.textContent = group.dataset.title ?? "";
    const links = groupApps(group).flatMap((id) => {
      const shortcut = cloneTile(id)?.querySelector(".shortcut");
      if (!shortcut) return [];
      const item = document.createElement("li");
      item.appendChild(shortcut);
      return [item];
    });
    appList.replaceChildren(...links);
    empty.hidden = links.length > 0;
    viewer.showModal();
  }

  function ungroup(group: HTMLElement) {
    restoreShortcuts(groupApps(group), group);
    group.remove();
  }

  return { edit, open, ungroup };
}
