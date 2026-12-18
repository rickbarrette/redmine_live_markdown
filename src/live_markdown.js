// The MIT License (MIT) - Copyright (c) 2026 rick barrette
//
// Live Markdown editor for Redmine's wiki fields (issue description, notes, wiki pages, ...).
//
// Every textarea that gets Redmine's wiki toolbar is swapped for a CodeMirror 6 editor that shows the formatting
// as you type: Markdown symbols (**, #, [](), ...) are hidden unless the cursor is on them, as in SilverBullet.
//
// The textarea stays in the form and stays the source of truth. The editor copies every change into it, and the
// textarea's value, selection and focus are redirected to the editor, so Redmine's toolbar, image paste and drop,
// quote reply, and other plugins that read or write the textarea keep working without knowing the editor is there.

import { EditorView, keymap, drawSelection, dropCursor, placeholder, ViewPlugin, Decoration, WidgetType } from '@codemirror/view'
import { EditorState, Prec, Annotation, EditorSelection, StateField, StateEffect } from '@codemirror/state'
import { history, defaultKeymap, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { syntaxTree, syntaxHighlighting, HighlightStyle } from '@codemirror/language'
import { autocompletion, completionKeymap } from '@codemirror/autocomplete'
import { tags as t } from '@lezer/highlight'

const textareaValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')
const nativeValue = (ta) => textareaValue.get.call(ta)
const setNativeValue = (ta, v) => textareaValue.set.call(ta, v)

// Changes that came from the textarea (someone set its value), so they aren't copied back
const fromTextarea = Annotation.define()

// ---------------------------------------------------------------------------------------------------------------
// Live preview: hide the Markdown symbols of anything the cursor isn't in
// ---------------------------------------------------------------------------------------------------------------

const hidden = Decoration.replace({})

class BulletWidget extends WidgetType {
  eq() { return true }
  toDOM() {
    const span = document.createElement('span')
    span.className = 'lm-bullet'
    span.textContent = '•'
    return span
  }
}

class CheckboxWidget extends WidgetType {
  constructor(checked) { super(); this.checked = checked }
  eq(other) { return other.checked === this.checked }
  toDOM(view) {
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.className = 'lm-task'
    box.checked = this.checked
    box.addEventListener('mousedown', (e) => {
      e.preventDefault()
      const pos = view.posAtDOM(box)
      const text = view.state.doc.sliceString(pos, pos + 3)
      if (!/^\[[ xX]\]$/.test(text)) return
      view.dispatch({ changes: { from: pos + 1, to: pos + 2, insert: this.checked ? ' ' : 'x' } })
    })
    return box
  }
  ignoreEvent() { return true }
}

class RuleWidget extends WidgetType {
  eq() { return true }
  toDOM() {
    const span = document.createElement('span')
    span.className = 'lm-hr'
    return span
  }
}

// An attachment already on the page with this file name: its download link, so its picture can be shown
function attachmentUrl(name) {
  for (const a of document.querySelectorAll('a[href*="/attachments/"]')) {
    if (a.textContent.trim() === name) {
      const m = a.getAttribute('href').match(/\/attachments\/(?:download\/)?(\d+)/)
      if (m) return a.getAttribute('href').replace(/\/attachments\/.*$/, `/attachments/download/${m[1]}/${encodeURIComponent(name)}`)
    }
  }
  return null
}

class ImageWidget extends WidgetType {
  constructor(url, alt) { super(); this.url = url; this.alt = alt }
  eq(other) { return other.url === this.url && other.alt === this.alt }
  toDOM() {
    const src = /^(https?:)?\/|^data:image\//.test(this.url) ? this.url : attachmentUrl(this.url)
    if (src) {
      const img = document.createElement('img')
      img.className = 'lm-image'
      img.src = src
      img.alt = this.alt
      img.title = this.url
      return img
    }
    // Not uploaded yet, or not on this page: a chip with its name
    const span = document.createElement('span')
    span.className = 'lm-image-chip'
    span.textContent = '🖼 ' + (this.alt || this.url)
    span.title = this.url
    return span
  }
}

// Alerts (> [!NOTE] ...), as Redmine draws them
// "> [!WARNING] Custom title" puts the title on the marker's line; Redmine shows its own label when that
// title is just an alert type's name.
const ALERT_RE = /^\s*>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:[ \t]+(.*?))?\s*$/i
const ALERT_ICONS = { note: 'ⓘ', tip: '💡', important: '❗', warning: '⚠', caution: '⛔' }
// The icons Redmine draws in alert titles, from its own SVG sprite (alerts_icons_scrubber.rb)
const ALERT_SPRITE_ICONS = { note: 'help', tip: 'bulb', important: 'message-report', warning: 'warning', caution: 'alert-circle' }
let spriteUrl
function iconSprite() {
  // Taken from an icon Redmine has drawn on the page, so asset digests and themes are followed
  if (spriteUrl === undefined) {
    const use = document.querySelector('svg.icon-svg use[href*="#icon--"]')
    spriteUrl = use ? use.getAttribute('href').split('#')[0] : null
  }
  return spriteUrl
}

class AlertTitleWidget extends WidgetType {
  constructor(kind, title) { super(); this.kind = kind; this.title = title }
  eq(other) { return other.kind === this.kind && other.title === this.title }
  toDOM() {
    const span = document.createElement('span')
    span.className = 'lm-alert-title'
    const titles = (window.RedmineLiveMarkdownConfig && window.RedmineLiveMarkdownConfig.alertTitles) || {}
    const title = this.title && !(this.title.toLowerCase() in ALERT_ICONS) ? this.title
      : titles[this.kind] || `${this.kind[0].toUpperCase()}${this.kind.slice(1)}`
    const sprite = iconSprite()
    if (sprite) {
      const NS = 'http://www.w3.org/2000/svg'
      const svg = document.createElementNS(NS, 'svg')
      svg.setAttribute('class', 's18 icon-svg')
      svg.setAttribute('aria-hidden', 'true')
      const use = document.createElementNS(NS, 'use')
      use.setAttribute('href', `${sprite}#icon--${ALERT_SPRITE_ICONS[this.kind]}`)
      svg.appendChild(use)
      const label = document.createElement('span')
      label.className = 'icon-label'
      label.textContent = title
      span.append(svg, label)
    } else {
      span.textContent = `${ALERT_ICONS[this.kind]} ${title}`
    }
    return span
  }
}

// Issue links, as Redmine shows them: ##123 with the tracker and subject, #123 struck through when closed.
// Looked up in batches from the plugin's /live_markdown/issues (only issues the user can see).
const issueInfo = new Map()
let pendingIds = []
function lookupIssue(id) {
  if (!issueInfo.has(id)) {
    let resolve
    issueInfo.set(id, new Promise((r) => { resolve = r }))
    pendingIds.push([id, resolve])
    if (pendingIds.length === 1) setTimeout(flushIssueLookups, 30)
  }
  return issueInfo.get(id)
}
function flushIssueLookups() {
  const batch = pendingIds
  pendingIds = []
  const url = (window.RedmineLiveMarkdownConfig && window.RedmineLiveMarkdownConfig.issuesUrl) || '/live_markdown/issues'
  fetch(`${url}?ids=${batch.map(([id]) => id).join(',')}`, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => [])
    .then((list) => {
      const byId = new Map(list.map((i) => [String(i.id), i]))
      for (const [id, resolve] of batch) resolve(byId.get(String(id)) || null)
    })
}

// #123, ##123, ###123, with an optional note (#123#note-4 or #123-4); #note-4 is a note on this issue
// Issue details already looked up (null: no such issue, or not visible), so widgets are drawn complete
const issueResolved = new Map()
// Redraw the editor once titles arrive: drawn with the title from the start, the cursor and line widths stay right
const issuesLoaded = StateEffect.define()

function issueDetails(view, id) {
  if (issueResolved.has(id)) return issueResolved.get(id)
  lookupIssue(id).then((issue) => {
    issueResolved.set(id, issue)
    try { view.dispatch({ effects: issuesLoaded.of(null), selection: view.state.selection }) } catch (_) { /* editor removed */ }
  })
  return undefined
}

class IssueWidget extends WidgetType {
  // issue: undefined while loading, null when not found
  constructor(text, issue) { super(); this.text = text; this.issue = issue }
  eq(other) { return other.text === this.text && other.issue === this.issue }
  toDOM() {
    const span = document.createElement('span')
    span.className = 'lm-issue'
    span.textContent = this.text
    const m = this.text.match(/^(#{1,3})(\d+)(?:#note-(\d+)|-(\d+))?$/)
    if (!m) { // #note-4
      span.title = `Note ${this.text.replace(/\D/g, '')} on this issue`
      return span
    }
    const [, hashes, , noteA, noteB] = m
    const note = noteA || noteB
    const issue = this.issue
    // No such issue (or not visible to you): plain text, as Redmine shows it
    if (issue === null) span.className = 'lm-issue-missing'
    else if (issue) {
      if (hashes.length > 1) span.textContent = issue.label + (note ? ` (note ${note})` : '')
      span.title = issue.label + (note ? `, note ${note}` : '') + (issue.closed ? ' (closed)' : '')
      if (issue.closed) span.classList.add('lm-issue-closed')
    }
    return span
  }
}

// Tables: drawn as a table while the cursor is outside; clicking one opens its row for editing
function splitRow(line) {
  let text = line.trim()
  if (text.startsWith('|')) text = text.slice(1)
  if (text.endsWith('|') && !text.endsWith('\\|')) text = text.slice(0, -1)
  const cells = []
  let cell = ''
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\' && text[i + 1] === '|') { cell += '|'; i++ }
    else if (text[i] === '|') { cells.push(cell.trim()); cell = '' }
    else cell += text[i]
  }
  cells.push(cell.trim())
  return cells
}

const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

// A little Markdown for table cells: code, bold, italic, strikethrough, links and <br>
function renderInline(text) {
  const codes = []
  let html = escapeHtml(text).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000` })
  html = html
    .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
    .replace(/\*\*(.+?)\*\*|__(.+?)__/g, (_, a, b) => `<strong>${a || b}</strong>`)
    .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
    .replace(/~~(.+?)~~/g, '<del>$1</del>')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '<span class="lm-link">$1</span>')
  return html.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code class="lm-code">${codes[i]}</code>`)
}

class TableWidget extends WidgetType {
  constructor(text) { super(); this.text = text }
  eq(other) { return other.text === this.text }
  toDOM(view) {
    const lines = this.text.split('\n')
    const aligns = (lines[1] ? splitRow(lines[1]) : []).map((c) =>
      /^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : /^:-/.test(c) ? 'left' : '')
    const wrap = document.createElement('div')
    wrap.className = 'lm-table-widget'
    const table = document.createElement('table')
    lines.forEach((line, i) => {
      if (i === 1) return
      const tr = document.createElement('tr')
      tr.dataset.line = i
      splitRow(line).forEach((cell, c) => {
        const td = document.createElement(i === 0 ? 'th' : 'td')
        if (aligns[c]) td.style.textAlign = aligns[c]
        td.innerHTML = renderInline(cell)
        tr.appendChild(td)
      })
      table.appendChild(tr)
    })
    wrap.appendChild(table)
    wrap.title = 'Click to edit the table'
    wrap.addEventListener('mousedown', (e) => {
      e.preventDefault()
      const tr = e.target.closest('tr')
      const first = view.state.doc.lineAt(view.posAtDOM(wrap)).number
      const line = view.state.doc.line(Math.min(first + Number(tr ? tr.dataset.line : 0), view.state.doc.lines))
      view.focus()
      view.dispatch({ selection: { anchor: line.to }, scrollIntoView: true })
    })
    return wrap
  }
  ignoreEvent() { return true }
}

// Whether the editor has focus, in its state, so the table field can see it
const setFocused = StateEffect.define()
const focusedField = StateField.define({
  create: () => false,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setFocused)) value = e.value
    return value
  }
})

function syncFocus(view) {
  if (view.state.field(focusedField, false) !== view.hasFocus) {
    try { view.dispatch({ effects: setFocused.of(view.hasFocus) }) } catch (_) { /* editor removed */ }
  }
}

// Tables span lines, so their widgets come from a state field rather than the view plugin
function tableDecorations(state) {
  const focused = state.field(focusedField)
  const ranges = state.selection.ranges
  const decos = []
  syntaxTree(state).iterate({
    enter: (node) => {
      if (node.name !== 'Table') return
      const first = state.doc.lineAt(node.from)
      const last = state.doc.lineAt(node.to)
      const from = first.from
      const to = last.to
      // Stay as text while the cursor is in the table or on the line just above or below it: typing the next
      // row, or arrowing into the table, then never swaps the drawn table in beside the cursor
      const near = (r) => r.from <= (last.number < state.doc.lines ? state.doc.line(last.number + 1).to : to) &&
        r.to >= (first.number > 1 ? state.doc.line(first.number - 1).from : from)
      if (focused && ranges.some(near)) return false
      decos.push(Decoration.replace({ widget: new TableWidget(state.doc.sliceString(from, to)), block: true }).range(from, to))
      return false
    }
  })
  return Decoration.set(decos, true)
}

const tables = StateField.define({
  create: (state) => tableDecorations(state),
  update(value, tr) {
    if (tr.docChanged || tr.selection || tr.effects.some((e) => e.is(setFocused)) ||
        syntaxTree(tr.startState) !== syntaxTree(tr.state)) return tableDecorations(tr.state)
    return value
  },
  provide: (f) => EditorView.decorations.from(f)
})

// Redmine's own links: #123 issues, @user mentions, [[wiki pages]] and {{macros}}
const REDMINE_REFS = [
  { re: /(^|[\s(\[,])(#{1,3}\d+(?:#note-\d+|-\d+)?|#note-\d+)(?=$|[^\w])/g, cls: 'lm-issue' },
  { re: /(^|[\s(\[,])(@[A-Za-z0-9_\-.@]*[A-Za-z0-9_])/g, cls: 'lm-mention' },
  { re: /()(\[\[[^\]\n]+\]\])/g, cls: 'lm-wikilink' },
  { re: /()(\{\{[^\n]*?\}\})/g, cls: 'lm-macro' }
]
const CODE_NODES = new Set(['InlineCode', 'FencedCode', 'CodeBlock', 'URL', 'HTMLBlock', 'CommentBlock', 'Autolink'])

function inCode(tree, pos) {
  for (let node = tree.resolveInner(pos, 1); node; node = node.parent) {
    if (CODE_NODES.has(node.name)) return true
  }
  return false
}

// CommonMark: a list is loose if any of its items are separated by a blank line, or if an item holds two blocks
// with a blank line between them
function isLooseList(doc, list) {
  const gap = (a, b) => doc.lineAt(b.from).number - doc.lineAt(a.to).number > 1
  let prevItem = null
  for (let item = list.firstChild; item; item = item.nextSibling) {
    if (item.name !== 'ListItem') continue
    if (prevItem && gap(prevItem, item)) return true
    prevItem = item
    let prevBlock = null
    for (let block = item.firstChild; block; block = block.nextSibling) {
      if (block.name === 'ListMark') continue
      if (prevBlock && gap(prevBlock, block)) return true
      prevBlock = block
    }
  }
  return false
}

function buildDecorations(view) {
  const { state } = view
  const doc = state.doc
  const focused = view.hasFocus
  const ranges = state.selection.ranges
  const decos = []

  // Is the cursor in [from, to]? Nothing is "touched" while the editor isn't focused: it all shows formatted.
  const touches = (from, to) => focused && ranges.some((r) => r.from <= to && r.to >= from)
  const lineTouched = (pos) => { const l = doc.lineAt(pos); return touches(l.from, l.to) }
  const hide = (from, to) => { if (to > from) decos.push(hidden.range(from, to)) }
  const lineClass = (pos, cls) => decos.push(Decoration.line({ class: cls }).range(doc.lineAt(pos).from))
  const mark = (from, to, cls, attrs) => { if (to > from) decos.push(Decoration.mark({ class: cls, attributes: attrs }).range(from, to)) }

  const tree = syntaxTree(state)
  const listsSeen = new Set()
  for (const { from, to } of view.visibleRanges) {
    tree.iterate({
      from, to,
      enter: (node) => {
        const name = node.name

        // Headings: bigger lines; the # marks are hidden away from the cursor
        let m = name.match(/^(ATX|Setext)Heading(\d)$/)
        if (m) {
          for (let pos = node.from; pos <= node.to;) {
            const line = doc.lineAt(pos)
            lineClass(line.from, `lm-h lm-h${m[2]}`)
            pos = line.to + 1
          }
          if (m[1] === 'ATX' && !lineTouched(node.from)) {
            const c = node.node.cursor()
            if (c.firstChild()) do {
              if (c.name !== 'HeaderMark') continue
              // The opening marks and their space, or closing marks and the space before them
              if (c.from === node.from) hide(c.from, Math.min(c.to + 1, doc.lineAt(c.from).to))
              else hide(Math.max(c.from - 1, node.from), c.to)
            } while (c.nextSibling())
          }
          return
        }

        switch (name) {
          case 'BulletList': case 'OrderedList': {
            // A blank line between items (or between the blocks of an item) makes the whole list "loose": Redmine
            // puts each item in a paragraph, spaced apart. Two lists with the same marker and only a blank line
            // between them are one such list. Space the items the same way, so the editor shows what's saved.
            if (listsSeen.has(node.from)) return
            listsSeen.add(node.from)
            if (isLooseList(doc, node.node)) {
              let first = true
              for (let item = node.node.firstChild; item; item = item.nextSibling) {
                if (item.name !== 'ListItem') continue
                if (!first) lineClass(item.from, 'lm-li-loose')
                first = false
              }
            }
            return
          }
          case 'Emphasis': case 'StrongEmphasis': case 'Strikethrough': case 'InlineCode': {
            // **bold**; __underline__ (Redmine renders it as <u> with this plugin)
            if (name === 'StrongEmphasis') mark(node.from, node.to, doc.sliceString(node.from, node.from + 2) === '__' ? 'lm-underline' : 'lm-strong')
            if (touches(node.from, node.to)) return
            const c = node.node.cursor()
            if (c.firstChild()) do {
              if (/Mark$/.test(c.name) && c.name !== 'LinkMark') hide(c.from, c.to)
            } while (c.nextSibling())
            return
          }
          case 'Link': {
            if (/^\[!\w+\]$/.test(doc.sliceString(node.from, node.to))) return false // an alert's [!NOTE]
            const c = node.node.cursor()
            let textFrom = -1, textTo = -1, url = ''
            if (c.firstChild()) do {
              if (c.name === 'LinkMark' && textFrom < 0) textFrom = c.to
              else if (c.name === 'LinkMark' && textTo < 0) textTo = c.from
              else if (c.name === 'URL') url = doc.sliceString(c.from, c.to)
            } while (c.nextSibling())
            if (textFrom < 0 || textTo < 0) return
            mark(textFrom, textTo, 'lm-link', url ? { title: url } : undefined)
            if (!touches(node.from, node.to)) { hide(node.from, textFrom); hide(textTo, node.to) }
            return
          }
          case 'Image': {
            if (touches(node.from, node.to)) return
            const src = doc.sliceString(node.from, node.to)
            const im = src.match(/^!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?/)
            if (im) decos.push(Decoration.replace({ widget: new ImageWidget(im[2], im[1]) }).range(node.from, node.to))
            return false
          }
          case 'Blockquote': {
            const first = doc.lineAt(node.from)
            const alert = first.text.match(ALERT_RE)
            const kind = alert && alert[1].toLowerCase()
            for (let pos = node.from; pos <= node.to;) {
              const line = doc.lineAt(pos)
              lineClass(line.from, alert ? `lm-alert lm-alert-${kind}` : 'lm-quote')
              pos = line.to + 1
            }
            if (alert && !touches(first.from, first.to)) {
              const at = first.from + first.text.indexOf('[!')
              decos.push(Decoration.replace({ widget: new AlertTitleWidget(kind, alert[2]) }).range(at, first.to))
            }
            return
          }
          case 'QuoteMark': {
            if (!lineTouched(node.from)) hide(node.from, doc.sliceString(node.to, node.to + 1) === ' ' ? node.to + 1 : node.to)
            return
          }
          case 'ListMark': {
            if (lineTouched(node.from)) return
            const text = doc.sliceString(node.from, node.to)
            const after = doc.sliceString(node.to, node.to + 4)
            if (/^ \[[ xX]\]/.test(after)) hide(node.from, node.to + 1) // the task's checkbox stands in for the bullet
            else if (/^[-*+]$/.test(text)) decos.push(Decoration.replace({ widget: new BulletWidget() }).range(node.from, node.to))
            return
          }
          case 'TaskMarker': {
            if (lineTouched(node.from)) return
            const checked = /x/i.test(doc.sliceString(node.from, node.to))
            decos.push(Decoration.replace({ widget: new CheckboxWidget(checked) }).range(node.from, node.to))
            if (checked) {
              const line = doc.lineAt(node.from)
              mark(Math.min(node.to + 1, line.to), line.to, 'lm-task-done')
            }
            return
          }
          case 'HorizontalRule': {
            if (!lineTouched(node.from)) decos.push(Decoration.replace({ widget: new RuleWidget() }).range(node.from, node.to))
            return
          }
          case 'FencedCode': case 'CodeBlock': {
            for (let pos = node.from; pos <= node.to;) {
              const line = doc.lineAt(pos)
              lineClass(line.from, 'lm-codeblock')
              pos = line.to + 1
            }
            return false
          }
          case 'Table': {
            for (let pos = node.from; pos <= node.to;) {
              const line = doc.lineAt(pos)
              lineClass(line.from, 'lm-table')
              pos = line.to + 1
            }
            return false
          }
        }
      }
    })

    const text = doc.sliceString(from, to)

    // <u>underlined</u>, which the toolbar used to write
    const uTag = /<u>([^<\n]*?)<\/u>/gi
    let u
    while ((u = uTag.exec(text))) {
      const start = from + u.index, end = start + u[0].length
      if (inCode(tree, start)) continue
      mark(start + 3, end - 4, 'lm-underline')
      if (!touches(start, end)) { hide(start, start + 3); hide(end - 4, end) }
    }

    // Redmine's links, outside code
    for (const { re, cls } of REDMINE_REFS) {
      re.lastIndex = 0
      let m
      while ((m = re.exec(text))) {
        const start = from + m.index + m[1].length
        const end = start + m[2].length
        if (inCode(tree, start)) continue
        if (cls === 'lm-issue' && !touches(start, end)) {
          const id = (m[2].match(/^#{1,3}(\d+)/) || [])[1]
          decos.push(Decoration.replace({ widget: new IssueWidget(m[2], id ? issueDetails(view, id) : undefined) }).range(start, end))
        } else mark(start, end, cls)
        if (m[0].length === 0) re.lastIndex++
      }
    }
  }
  return Decoration.set(decos, true)
}

const livePreview = ViewPlugin.fromClass(class {
  constructor(view) { this.decorations = buildDecorations(view) }
  update(u) {
    if (u.docChanged || u.selectionSet || u.viewportChanged || u.focusChanged ||
        u.transactions.some((tr) => tr.effects.some((e) => e.is(issuesLoaded))) ||
        syntaxTree(u.startState) !== syntaxTree(u.state)) {
      this.decorations = buildDecorations(u.view)
    }
  }
}, { decorations: (v) => v.decorations })

const highlight = HighlightStyle.define([
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.monospace, class: 'lm-code' },
  { tag: t.url, class: 'lm-url' },
  { tag: [t.processingInstruction, t.contentSeparator], class: 'lm-meta' },
  { tag: t.quote, class: 'lm-quote-text' }
])

// Enter on an empty bullet ends the list (CodeMirror's default would add a blank line and another bullet)
function endEmptyListItem(view) {
  const { state } = view
  const sel = state.selection.main
  if (!sel.empty) return false
  const line = state.doc.lineAt(sel.head)
  if (sel.head !== line.to || !/^\s*(?:>\s*)*(?:[-*+]|\d+[.)])(?: \[[ xX]\])?\s*$/.test(line.text)) return false
  // A blank line after the list, so what's written next isn't read as part of the last item
  view.dispatch({ changes: { from: line.from, to: line.to, insert: '\n' }, selection: { anchor: line.from + 1 }, userEvent: 'delete' })
  return true
}

// Tab and Shift+Tab move between table cells, selecting the cell's text; Tab in the last cell adds a row
function tableAt(state, pos) {
  for (let node = syntaxTree(state).resolveInner(pos, -1); node; node = node.parent) {
    if (node.name === 'Table') return node
  }
  return null
}

// The cells of a row line: [from, to] of each cell's text (trimmed), between its pipes
function rowCells(line) {
  const cells = []
  const text = line.text
  let start = text.trimStart().startsWith('|') ? text.indexOf('|') + 1 : 0
  for (let i = start; i <= text.length; i++) {
    if (i === text.length || (text[i] === '|' && text[i - 1] !== '\\')) {
      if (i === text.length && i === start) break // nothing after the last pipe
      let a = start, b = i
      while (a < b && text[a] === ' ') a++
      while (b > a && text[b - 1] === ' ') b--
      // An empty cell: put the cursor one space in, so typing lands inside the pipes
      if (a === b && i - start > 0) { a = b = Math.min(start + 1, i) }
      cells.push([line.from + a, line.from + b])
      start = i + 1
    }
  }
  return cells
}

function moveCell(dir) {
  return (view) => {
    const { state } = view
    const head = state.selection.main.head
    const table = tableAt(state, head)
    if (!table) return false
    const doc = state.doc
    const firstLine = doc.lineAt(table.from).number
    const lastLine = doc.lineAt(table.to).number
    const isDelimiter = (n) => n === firstLine + 1
    const here = doc.lineAt(head)
    const cells = rowCells(here)
    let idx = cells.findIndex(([a, b]) => head >= a - 1 && head <= b + 1)
    if (idx < 0) idx = dir > 0 ? -1 : cells.length
    const select = ([a, b]) => { view.dispatch({ selection: { anchor: a, head: b }, scrollIntoView: true }); return true }

    if (cells[idx + dir] && !isDelimiter(here.number)) return select(cells[idx + dir])
    // Next or previous row, skipping the |---| line
    let n = here.number + dir
    if (isDelimiter(n)) n += dir
    if (n >= firstLine && n <= lastLine) {
      const row = rowCells(doc.line(n))
      if (row.length) return select(dir > 0 ? row[0] : row[row.length - 1])
    }
    if (dir < 0) return true
    // Past the last cell: a new empty row with as many cells as the heading
    const cols = Math.max(1, rowCells(doc.line(firstLine)).length)
    const end = doc.line(lastLine).to
    const row = '\n' + Array(cols + 1).join('|  ') + '|'
    view.dispatch({ changes: { from: end, insert: row }, selection: { anchor: end + 3 }, scrollIntoView: true })
    return true
  }
}

// ---------------------------------------------------------------------------------------------------------------
// #, [[ and @ autocomplete, from the same lists Redmine's own autocomplete uses
// ---------------------------------------------------------------------------------------------------------------

function dataSource(entity) {
  const sources = window.rm && window.rm.AutoComplete && window.rm.AutoComplete.dataSources
  return sources && sources[entity]
}

const cache = new Map()
async function fetchList(url) {
  if (cache.has(url)) return cache.get(url)
  const res = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
  const list = res.ok ? await res.json() : []
  cache.set(url, list)
  return list
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function startsWord(ctx, match) {
  return match.from === 0 || /\s|\(/.test(ctx.state.sliceDoc(match.from - 1, match.from))
}

async function redmineCompletions(ctx) {
  let m = ctx.matchBefore(/\[\[[^\]\n]*/)
  if (m && dataSource('wiki_pages')) {
    await wait(150); if (ctx.aborted) return null
    const pages = await fetchList(dataSource('wiki_pages') + encodeURIComponent(m.text.slice(2)))
    return { from: m.from, filter: false, options: pages.map((p) => ({ label: p.label, apply: `[[${p.value}]]`, type: 'text' })) }
  }

  m = ctx.matchBefore(/##?[^\s#]*/)
  if (m && startsWord(ctx, m) && dataSource('issues')) {
    if (m.text.replace(/^#+/, '') === '' && !ctx.explicit) return null
    await wait(150); if (ctx.aborted) return null
    const hashes = m.text.startsWith('##') ? '##' : '#'
    const issues = await fetchList(dataSource('issues') + encodeURIComponent(m.text.slice(hashes.length)))
    return { from: m.from, filter: false, options: issues.map((i) => ({ label: i.label, apply: hashes + i.id, type: 'text' })) }
  }

  m = ctx.matchBefore(/@[\w.\-@]*/)
  if (m && startsWord(ctx, m) && dataSource('users')) {
    await wait(150); if (ctx.aborted) return null
    const users = await fetchList(dataSource('users') + encodeURIComponent(m.text.slice(1)))
    return { from: m.from, filter: false, options: users.map((u) => ({ label: u.name, detail: '@' + u.login, apply: '@' + u.login, type: 'text' })) }
  }
  return null
}

// ---------------------------------------------------------------------------------------------------------------
// The textarea stand-in
// ---------------------------------------------------------------------------------------------------------------

// Make the textarea's value, selection, focus and size act on the editor
function redirectTextarea(ta, view, wrap) {
  const sync = () => {
    const next = nativeValue(ta)
    const current = view.state.doc.toString()
    if (next === current) return
    let start = 0
    while (start < next.length && start < current.length && next[start] === current[start]) start++
    let endNext = next.length, endCur = current.length
    while (endNext > start && endCur > start && next[endNext - 1] === current[endCur - 1]) { endNext--; endCur-- }
    // As with a real textarea, setting the value puts the cursor at the end
    view.dispatch({
      changes: { from: start, to: endCur, insert: next.slice(start, endNext) },
      selection: EditorSelection.cursor(next.length),
      annotations: fromTextarea.of(true),
      scrollIntoView: view.hasFocus
    })
  }
  const select = (start, end) => {
    const len = view.state.doc.length
    const clamp = (n) => Math.max(0, Math.min(len, Number(n) || 0))
    view.dispatch({ selection: EditorSelection.range(clamp(start), clamp(end === undefined ? start : end)), scrollIntoView: true })
  }
  const props = {
    value: { get() { return nativeValue(ta) }, set(v) { setNativeValue(ta, v); sync() } },
    selectionStart: {
      get() { return view.state.selection.main.from },
      set(v) { select(v, Math.max(v, view.state.selection.main.to)) }
    },
    selectionEnd: {
      get() { return view.state.selection.main.to },
      set(v) { select(Math.min(v, view.state.selection.main.from), v) }
    },
    clientHeight: { get() { return wrap.clientHeight } },
    offsetHeight: { get() { return wrap.offsetHeight } }
  }
  for (const [name, desc] of Object.entries(props)) Object.defineProperty(ta, name, { configurable: true, ...desc })

  ta.setSelectionRange = (start, end) => select(start, end)
  ta.select = () => select(0, view.state.doc.length)
  // The Edit tab shows the textarea and focuses it straight away, before the class observer has run
  ta.focus = () => { wrap.hidden = ta.classList.contains('hidden'); view.focus() }
  ta.blur = () => view.contentDOM.blur()
  ta.scrollIntoView = (...args) => wrap.scrollIntoView(...args)
  ta.setRangeText = (text, start, end, mode) => {
    const sel = view.state.selection.main
    if (start === undefined) { start = sel.from; end = sel.to }
    const from = Math.min(start, end), to = Math.max(start, end)
    let anchor = from, head = from + text.length
    if (mode === 'end') anchor = head
    else if (mode === 'start') head = anchor
    else if (mode !== 'select') { anchor = sel.from; head = sel.to } // 'preserve' (rough)
    view.dispatch({ changes: { from, to, insert: text } })
    select(Math.min(anchor, view.state.doc.length), Math.min(head, view.state.doc.length))
  }
  return sync
}

function attach(ta) {
  if (ta.liveMarkdown || ta.readOnly || ta.disabled) return
  if (!ta.closest('.jstEditor')) return

  const wrap = document.createElement('div')
  wrap.className = 'lm-editor'
  // Start as tall as the textarea was, and grow with what's written
  const rows = Number(ta.getAttribute('rows')) || 10
  wrap.style.setProperty('--lm-min-height', Math.max(ta.offsetHeight || 0, rows * 1.4 * 13) + 'px')
  ta.insertAdjacentElement('afterend', wrap)

  let dirty = false
  let sync = () => {}

  const view = new EditorView({
    parent: wrap,
    state: EditorState.create({
      doc: nativeValue(ta),
      extensions: [
        // Redmine's toolbar shortcuts (Ctrl+B, Ctrl+I, Ctrl+Shift+P preview, ...) are on the textarea's onkeydown
        Prec.highest(EditorView.domEventHandlers({
          keydown(e) {
            if (typeof ta.onkeydown === 'function') ta.onkeydown(e)
            if (e.defaultPrevented) return true
            // Ctrl+Enter / Cmd+Return: Redmine submits the form from keydowns on its textareas
            if (e.key === 'Enter' && (e.ctrlKey !== e.metaKey)) {
              ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, which: 13, ctrlKey: e.ctrlKey, metaKey: e.metaKey, bubbles: true, cancelable: true }))
              e.preventDefault()
              return true
            }
            return false
          },
          // Images pasted or dropped go through Redmine's own upload (attachments.js), which only listens to
          // events from the textarea itself; tables pasted from a spreadsheet go through its table-paste
          paste(e) {
            let forwarded
            try { forwarded = new ClipboardEvent('paste', { clipboardData: e.clipboardData, bubbles: true, cancelable: true }) } catch (_) { return false }
            if (!forwarded.clipboardData) return false
            const hasText = Array.from(e.clipboardData.types).includes('text/plain')
            const hasFiles = e.clipboardData.files && e.clipboardData.files.length > 0
            ta.dispatchEvent(forwarded)
            if (forwarded.defaultPrevented || (hasFiles && !hasText)) { e.preventDefault(); e.stopPropagation(); return true }
            return false
          },
          drop(e, v) {
            if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes('Files')) return false
            const pos = v.posAtCoords({ x: e.clientX, y: e.clientY })
            if (pos !== null) v.dispatch({ selection: { anchor: pos } })
            e.preventDefault(); e.stopPropagation()
            let forwarded
            try { forwarded = new DragEvent('drop', { dataTransfer: e.dataTransfer, bubbles: true, cancelable: true }) } catch (_) { return true }
            ta.dispatchEvent(forwarded)
            return true
          },
          blur() {
            if (dirty) { dirty = false; ta.dispatchEvent(new Event('change', { bubbles: true })) }
            return false
          }
        })),
        Prec.highest(keymap.of([
          { key: 'Enter', run: endEmptyListItem },
          { key: 'Tab', run: moveCell(1), shift: moveCell(-1) }
        ])),
        history(),
        drawSelection(),
        dropCursor(),
        EditorView.lineWrapping,
        markdown({ base: markdownLanguage, addKeymap: true, completeHTMLTags: false }),
        syntaxHighlighting(highlight),
        focusedField,
        // Tell the table field when focus changes. CodeMirror's own focus effect can miss focus coming straight back
        // (a toolbar button takes it, then the toolbar gives it back), which left tables drawn under the cursor.
        EditorView.domEventHandlers({
          focus(_e, v) { setTimeout(() => syncFocus(v)); return false },
          blur(_e, v) { setTimeout(() => syncFocus(v)); return false }
        }),
        tables,
        livePreview,
        ta.dataset.autoComplete === 'true' ? autocompletion({ override: [redmineCompletions], icons: false }) : [],
        keymap.of([...completionKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
        ta.placeholder ? placeholder(ta.placeholder) : [],
        EditorView.contentAttributes.of({
          spellcheck: 'true', autocorrect: 'on', autocapitalize: 'sentences',
          'aria-label': (ta.labels && ta.labels[0] && ta.labels[0].textContent.trim()) || ta.getAttribute('aria-label') || 'Text'
        }),
        EditorView.updateListener.of((u) => {
          if (!u.docChanged || u.transactions.some((tr) => tr.annotation(fromTextarea))) return
          setNativeValue(ta, u.state.doc.toString())
          dirty = true
          ta.dispatchEvent(new Event('input', { bubbles: true }))
        })
      ]
    })
  })

  sync = redirectTextarea(ta, view, wrap)

  // The toolbar's Underline button (and Ctrl+U) writes __text__ instead of <u>text</u>
  const block = ta.closest('.jstBlock')
  // The list buttons: keep a new list apart from a neighbouring one (see separateNewList)
  for (const cls of ['.jstb_ul', '.jstb_tl']) {
    const button = block && block.querySelector(cls)
    if (!button || typeof button.onclick !== 'function') continue
    const original = button.onclick
    button.onclick = function (...args) {
      const doc = view.state.doc
      const sel = view.state.selection.main
      const firstLine = doc.lineAt(sel.from).number
      const lastLine = doc.lineAt(sel.to).number
      const result = original.apply(this, args)
      separateNewList(view, firstLine, lastLine) // these buttons only prefix lines, so the line numbers still hold
      return result
    }
  }
  const underline = block && block.querySelector('.jstb_ins')
  if (underline) {
    underline.onclick = () => {
      const { from, to } = view.state.selection.main
      view.dispatch({ changes: [{ from, insert: '__' }, { from: to, insert: '__' }],
        selection: from === to ? { anchor: from + 2 } : { anchor: from + 2, head: to + 2 } })
      view.focus()
      return false
    }
  }
  ta.liveMarkdown = view
  ta.classList.add('lm-replaced')

  // The toolbar's Preview tab hides the textarea; hide the editor with it
  const showWithTextarea = () => { wrap.hidden = ta.classList.contains('hidden') }
  new MutationObserver(showWithTextarea).observe(ta, { attributes: true, attributeFilter: ['class'] })
  showWithTextarea()

  if (document.activeElement === ta) view.focus()
}

// The toolbar's Table button leaves the cursor below the new table, where typing adds a row to it. In the editor,
// select the first heading ("A") instead, ready to type over.
function patchTableButton() {
  const proto = window.jsToolBar && window.jsToolBar.prototype
  if (!proto || typeof proto.tableMenu !== 'function' || proto.tableMenu.liveMarkdown) return
  const original = proto.tableMenu
  proto.tableMenu = function (fn) {
    const toolbar = this
    return original.call(this, function (...args) {
      fn.apply(this, args)
      const view = toolbar.textarea && toolbar.textarea.liveMarkdown
      if (!view) return
      const doc = view.state.doc
      for (let n = doc.lineAt(view.state.selection.main.head).number; n >= 1; n--) {
        const line = doc.line(n)
        if (/^\|A +\|/.test(line.text)) { view.dispatch({ selection: { anchor: line.from + 1, head: line.from + 2 } }); break }
      }
    })
  }
  proto.tableMenu.liveMarkdown = true
}

// The toolbar's bulleted-list and task-list buttons always write "* ". A new list right after (or before) another
// "*" list with only blank lines between would merge with it into one loose list, which isn't what was meant. Use
// another marker for the new list then, so it stays a list of its own.
const BULLETS = ['*', '-', '+']

function neighbourListMarker(state, lineNo, step) {
  const doc = state.doc
  let n = lineNo + step, blanks = 0
  while (n >= 1 && n <= doc.lines && /^\s*$/.test(doc.line(n).text)) { n += step; blanks++ }
  if (!blanks || n < 1 || n > doc.lines) return null // right next to it, it was meant to be part of that list
  const line = doc.line(n)
  for (let node = syntaxTree(state).resolveInner(line.from + line.text.search(/\S|$/), 1); node; node = node.parent) {
    if (node.name !== 'BulletList') continue
    if (node.parent && node.parent.name !== 'Document') continue
    const mark = node.firstChild && node.firstChild.getChild('ListMark')
    return mark ? state.doc.sliceString(mark.from, mark.to) : null
  }
  return null
}

function separateNewList(view, firstLine, lastLine) {
  const { state } = view
  const doc = state.doc
  if (lastLine > doc.lines) return
  const m = doc.line(firstLine).text.match(/^([*+-]) /)
  if (!m) return
  const before = neighbourListMarker(state, firstLine, -1)
  const after = neighbourListMarker(state, lastLine, 1)
  if (before !== m[1] && after !== m[1]) return
  const marker = BULLETS.find((b) => b !== before && b !== after)
  const changes = []
  for (let n = firstLine; n <= lastLine; n++) {
    const line = doc.line(n)
    if (line.text.startsWith(m[1] + ' ')) changes.push({ from: line.from, to: line.from + 1, insert: marker })
  }
  if (changes.length) view.dispatch({ changes })
}

function scan(root) {
  patchTableButton()
  if (!root.querySelectorAll) return
  root.querySelectorAll('.jstEditor > textarea').forEach(attach)
}

function start() {
  scan(document)
  // Forms loaded later (editing a note, changing an issue's tracker, ...) draw their toolbar after they're inserted
  new MutationObserver((mutations) => {
    for (const m of mutations) for (const node of m.addedNodes) {
      if (node.nodeType !== 1 || node.closest('.lm-editor')) continue
      if (node.matches && node.matches('.jstEditor, .jstBlock')) scan(node.parentNode || node)
      else scan(node)
    }
  }).observe(document.body, { childList: true, subtree: true })
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start)
else start()

window.RedmineLiveMarkdown = { attach }
