# Lists

Grant **Lists** under **Administration → Manage app access**, then launch it from the App Store or a Home shortcut. Choose **New list** and select **Checklist**, **Priority list**, or both. **Fun settings → Enable Randomise** adds a shuffle button.

- Check off an item to mute it and strike through its text. Uncheck it to restore the normal appearance. With JavaScript, checks save in the background and display the item read back from storage without losing your scroll position or drafts. Without JavaScript, use **Save check**.
- Use a priority list’s drag handles to move items with touch, mouse, or arrow keys. You can also use **Move up** and **Move down** when editing an item. **Upcycle** moves the first item to the bottom.
- Paste one item per line while creating a list or use **Import from text** to append to an existing one. NineFold trims the lines, skips blank ones, and displays the content as plain text. A list can hold up to 250 items of up to 240 characters each.

Open **Share** and enter the Account ID of someone with Lists access. They receive a Dashboard notification and can open the same list in Lists. Editors can change settings and add, edit, remove, check, import, and reorder items together. The owner manages sharing and can delete the list.

List changes use revisions. Edits to different items can both save when they arrive together. A change to an older item, order, or list form shows the latest list and lets the editor try again. Membership and app access are checked when saving. Revoking a share removes access to the list.

Apply the Lists migration with `npm run db:local` for development or `npx wrangler d1 migrations apply DB --remote` before deployment. [Application commands](../README.md#run-locally)
