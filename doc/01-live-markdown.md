# Writing notes and descriptions

{{>toc}}

The boxes for notes, descriptions and wiki pages show your formatting as you type. Bold text looks bold, headings look like headings, and lists get bullets.

## How it works

You still type Markdown, the same as before. As soon as the cursor moves off a word or line, its symbols disappear and you see the result. Move the cursor back onto it and the symbols come back, so you can change them.

| Type this | You see |
|---|---|
| `**brake pads**` | **brake pads** |
| `*rush*` | *rush* |
| `__torque spec__` | <u>torque spec</u> |
| `# Heading` | a large heading |
| `- item` | • item |
| `- [ ] order filter` | a checkbox; click it to tick it off |
| `[parts list](https://example.com)` | a link called "parts list" |
| `> quoted text` | a quote with a bar beside it |
| `> [!WARNING]` on the first line of a quote | a coloured warning box (also `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!CAUTION]`); text after it on the same line is the box's title |
| `##1234` | the issue's tracker and subject, e.g. "Maintenance #1234: Oil change" |

The toolbar buttons work as before: select some text and click **B** to make it bold. So do the shortcuts, such as Ctrl+B for bold and Ctrl+I for italic. **Preview** still shows exactly how the note will look once it's saved.

## Tables

Tables show as tables. To change one, click it: you'll see its text, with the cursor in the row you clicked. Cells are separated by `|`. Click outside the table and it's drawn again.

To add a table, click the **Table** button and pick its size. The first heading is selected, so just type it. **Tab** moves to the next cell and **Shift+Tab** to the one before. Tab in the last cell adds a row.

> [!TIP]
> Leave a blank line after a table: a line written straight under it becomes another row.

## Lists

Press Enter at the end of a list item to start the next one. Press Enter on an empty item to end the list. Tab indents an item and Shift+Tab moves it back out.

Two lists that use the same marker (`*` or `-`) with only a blank line between them count as one list. When that happens, the box spaces every item apart, the same way the saved note will look. To keep two lists separate, start the second one with the other marker. The list and checklist buttons do this for you when you add a list next to another one.

## Ticking off a checklist

You don't have to edit an issue to tick its checklist. On the issue page, click a box in the description, or the text beside it. A yellow bar under the description shows how many items you've changed. Add a note if you like, then click **Save**. All the boxes you changed are saved together, as one update in the issue's history. The update lists the items you completed and the ones you unchecked, followed by your note. **Cancel** puts them back.

You can only tick boxes on issues whose description you're allowed to change. If someone else changed the description after you opened the issue, you'll be asked to reload the page and tick the boxes again.

## Linking issues and people

* Type `#` and part of an issue's number or subject, then pick it from the list. It's added as `#1234`.
* Type `@` and part of a name to mention someone. They're notified, as before.
* On wiki pages, type `[[` to link to another page.

These links are highlighted in the box. A link to a closed issue is struck through, and pointing at an issue link shows its subject. Type `##` before the number (`##1234`) to show the issue's subject in the text itself. To link to one note in an issue, add its number: `#1234-6` is note 6 of issue 1234, and `#note-6` is note 6 of the issue you're on.

## Pictures

Paste a screenshot or drag a photo into the box. It's attached to the issue and shown in the note, as before. Pictures already attached to the issue show in the box. New ones show their file name until you save.

## Turning it off

If you'd rather have the plain text box, go to **My account** and untick **Live formatting editor** under Preferences, then click **Save**. Tick it again to turn it back on.
