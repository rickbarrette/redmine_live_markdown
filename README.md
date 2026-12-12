# Redmine Live Markdown

A Markdown editor for Redmine's text fields that shows the formatting as you type. Bold looks bold, headings look like headings and lists get bullets. The Markdown symbols (`**`, `#`, `[]()`) stay hidden until the cursor is on them, as in SilverBullet and Obsidian.

## Features

- **Live formatting** in every field that has Redmine's wiki toolbar: issue descriptions and notes, wiki pages, forums, news, and text custom fields with formatting.
  - Headings, bold, italic, underline, strikethrough, inline code, links, quotes, bullets, horizontal rules and code blocks.
  - `__text__` is underlined. The plugin turns on Commonmarker's `underline` extension, so Redmine renders it as `<u>` everywhere, including for users who turned the editor off (in plain CommonMark it's bold). `**text**` stays bold. The toolbar's Underline button (Ctrl+U) writes `__text__` in the editor, and `<u>text</u>` written before shows underlined too.
  - Pictures: shown when the image is on the web or already attached; otherwise a chip with the file name.
  - Task checkboxes (`- [ ]`): clicking one ticks it.
  - Alerts (`> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`) get Redmine's coloured bar and title.
  - Tables are drawn as tables while the cursor is outside them (and not on the line just above or below). Clicking one puts the cursor in the row clicked, showing the table's text to edit. In a table, Tab and Shift+Tab move between cells (selecting the cell's text), and Tab in the last cell adds a row. The toolbar's Table button selects the new table's first heading.
  - Redmine's own links are highlighted: issues, `@user` mentions, `[[Wiki page]]` and `{{macros}}`. Issue links follow Redmine:
    - `#123` is struck through when the issue is closed, with its subject as a tooltip.
    - `##123` and `###123` show the tracker and subject ("Bug #123: Login button unresponsive").
    - Note links `#123#note-6` and `#123-6`, and `#note-6` for a note on the current issue, are recognised too.
    - Issues that don't exist, or that the user can't see, stay plain text, as Redmine shows them.
- **Redmine's toolbar** still works, along with its shortcuts (Ctrl+B, Ctrl+I, Ctrl+Shift+P for Preview) and the Edit/Preview tabs. Ctrl+Enter still submits the form.
- **Autocomplete** for `#` issues, `@` mentions and `[[` wiki pages, from the same lists Redmine's own autocomplete uses.
- **Pasted and dropped pictures** are uploaded by Redmine as attachments and linked inline, as before. Tables pasted from a spreadsheet become Markdown tables.
- **Lists:** Enter continues a list, and Enter on an empty bullet ends it. Tab and Shift+Tab indent (outside tables). A loose list (blank lines between items, e.g. two `*` lists one blank line apart, which CommonMark reads as one list) is drawn spaced apart, as Redmine renders it. The bulleted-list and task-list buttons switch to another marker when the new list would otherwise merge with a neighbouring one.
- **Opt out:** on for everyone. *My account › Preferences › Live formatting editor* brings back the plain text box.
- Follows redmine_dark_mode, and uses a 16 px font on phones so they don't zoom in.

Only for Markdown (*Administration › Settings › General › Text formatting: CommonMark Markdown*). With Textile, Redmine keeps its plain text box.

Stands alone: needs no other plugin. With redmine_qbo installed, the staff guide in `doc/` shows in its wiki guide (the `:qbo_docs` hook).

## How it works

The textarea stays in the form and holds the text. The editor (CodeMirror 6) sits in its place and copies every change into it, firing `input` events, and a `change` event when the editor loses focus. The textarea's `value`, `selectionStart`/`selectionEnd`, `setSelectionRange`, `setRangeText`, `focus` and `blur` are redirected to the editor. That's why Redmine's toolbar, quote reply, image paste and drop, the unsaved-changes warning, and other plugins that read or write the textarea keep working without changes. Pastes and file drops are passed on to the textarea, so Redmine's handlers on it still see them.

- `view_layouts_base_html_head`: the stylesheet, and a small loader. The loader fetches the editor only once a page has a wiki toolbar (`.jstEditor`), including forms loaded later.
- `GET /live_markdown/issues?ids=1,2,3`: titles and closed state for the issue links in view, in one request (up to 100 issues, only those the user can see).
- `Redmine::WikiFormatting::CommonMark::MarkdownFilter#extensions` (prepended): adds `underline: true`.
- `view_my_account_preferences`: the on/off choice, stored as `live_markdown` in the user's preferences (unset means on).

## Building the editor

The editor's JavaScript is built from `src/` into `assets/javascripts/live_markdown.js`, and the built file is committed. Redmine serves it as is, so no Node is needed at runtime. After changing `src/`, run:

    bin/build

It builds in a throwaway `node:22-alpine` Docker container (esbuild). `src/html_stub.js` replaces CodeMirror's HTML language, which would triple the size. The bundle is about 380 KB, or 125 KB gzipped.

## Installation

Copy to `plugins/redmine_live_markdown` and restart Redmine. No migrations.

## Staff guide

`doc/01-live-markdown.md`.

## License

MIT. CodeMirror is MIT-licensed too.
