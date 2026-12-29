import type { ListItem } from "./model";

export function configureLists() {
  let pending = Promise.resolve();
  for (const form of document.querySelectorAll<HTMLFormElement>("form[data-list-check]")) {
    const checkbox = form.querySelector<HTMLInputElement>('[name="checked"]')!;
    const itemRevision = form.querySelector<HTMLInputElement>('[name="item-revision"]')!;
    const error = form.querySelector<HTMLElement>('[role="alert"]')!;
    checkbox.addEventListener("change", () => {
      const body = new FormData(form);
      checkbox.disabled = true;
      error.textContent = "";
      // Apply our list revisions in order without accepting unseen edits from other users.
      pending = pending.then(async () => {
        try {
          const response = await fetch(form.getAttribute("action")!, {
            method: "POST", body, headers: { Accept: "application/json" }, redirect: "error",
          });
          if (!response.ok) throw new Error("Check failed");
          const saved = await response.json() as { revision: number; item: ListItem };
          checkbox.checked = saved.item.checked;
          checkbox.defaultChecked = saved.item.checked;
          itemRevision.value = String(saved.item.revision);
          form.querySelector(".lists-item-text")!.textContent = saved.item.text;
          for (const field of document.querySelectorAll<HTMLInputElement>('input[name="revision"]')) {
            if (Number(field.value) === saved.revision - 1) field.value = String(saved.revision);
          }
        } catch {
          checkbox.checked = checkbox.defaultChecked;
          error.textContent = "Could not confirm this change. Reload to see the latest list.";
        } finally {
          checkbox.disabled = false;
        }
      });
    });
  }
  const items = document.querySelector<HTMLElement>("[data-list-items]");
  const order = document.querySelector<HTMLFormElement>("form[data-list-reorder]");
  if (!items || !order || items.childElementCount < 2) return;

  const handles = items.querySelectorAll<HTMLButtonElement>("[data-list-handle]");
  const hint = document.getElementById("lists-reorder-hint");
  if (hint) hint.hidden = false;
  for (const handle of handles) handle.hidden = false;

  const itemField = order.querySelector<HTMLInputElement>('[name="item"]')!;
  const targetField = order.querySelector<HTMLInputElement>('[name="target"]')!;
  const positionField = order.querySelector<HTMLInputElement>('[name="position"]')!;
  type Position = "before" | "after";
  type Drop = { item: HTMLElement; position: Position };
  let saving = false;
  let drag: {
    item: HTMLElement; pointer: number; startX: number; startY: number; x: number; y: number;
    active: boolean; drop: Drop | null;
  } | null = null;
  let frame = 0;

  function move(item: HTMLElement, target: HTMLElement, position: Position) {
    if (saving || target === item || (position === "before" ? item.nextElementSibling === target : item.previousElementSibling === target)) return;
    saving = true;
    itemField.value = item.dataset.listItem!;
    targetField.value = target.dataset.listItem!;
    positionField.value = position;
    order!.requestSubmit();
  }

  function handleAt(event: Event) {
    return event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-list-handle]") : null;
  }

  function setDrop(drop: Drop | null) {
    if (!drag) return;
    drag.drop?.item.classList.remove("lists-drop-before", "lists-drop-after");
    drag.drop = drop;
    if (drop) drop.item.classList.add(`lists-drop-${drop.position}`);
  }

  function findDrop() {
    if (!drag) return;
    const target = document.elementFromPoint(drag.x, drag.y)?.closest<HTMLElement>("[data-list-item]");
    if (!target || target === drag.item || !items!.contains(target)) {
      setDrop(null);
      return;
    }
    const { top, height } = target.getBoundingClientRect();
    setDrop({ item: target, position: drag.y < top + height / 2 ? "before" : "after" });
  }

  function autoScroll() {
    if (!drag?.active) return;
    const edge = drag.y < 104 ? drag.y - 104 : Math.max(0, drag.y - (window.innerHeight - 64));
    if (edge) {
      window.scrollBy(0, Math.max(-22, Math.min(22, edge / 4)));
      findDrop();
    }
    frame = window.requestAnimationFrame(autoScroll);
  }

  items.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0 || drag || saving) return;
    const handle = handleAt(event);
    const item = handle?.closest<HTMLElement>("[data-list-item]");
    if (!handle || !item) return;
    handle.setPointerCapture(event.pointerId);
    const { clientX: x, clientY: y, pointerId: pointer } = event;
    drag = { item, pointer, startX: x, startY: y, x, y, active: false, drop: null };
  });

  items.addEventListener("pointermove", (event) => {
    if (!drag || drag.pointer !== event.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!drag.active) {
      if (Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < 8) return;
      drag.active = true;
      drag.item.classList.add("lists-dragging");
      frame = window.requestAnimationFrame(autoScroll);
    }
    findDrop();
  });

  function finish(event: PointerEvent, drop = false) {
    if (!drag || drag.pointer !== event.pointerId) return;
    const { item, drop: target } = drag;
    item.classList.remove("lists-dragging");
    setDrop(null);
    drag = null;
    window.cancelAnimationFrame(frame);
    if (drop && target) move(item, target.item, target.position);
  }

  items.addEventListener("pointerup", (event) => finish(event, true));
  items.addEventListener("pointercancel", (event) => finish(event));
  items.addEventListener("lostpointercapture", (event) => finish(event));
  items.addEventListener("keydown", (event) => {
    const item = handleAt(event)?.closest<HTMLElement>("[data-list-item]");
    if (!item || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
    event.preventDefault();
    const before = event.key === "ArrowUp";
    const target = before ? item.previousElementSibling : item.nextElementSibling;
    if (target instanceof HTMLElement) move(item, target, before ? "before" : "after");
  });
  window.addEventListener("pageshow", () => { saving = false; });
}
