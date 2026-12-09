// Stands in for @codemirror/lang-html, which @codemirror/lang-markdown imports to highlight HTML inside Markdown.
// Redmine notes rarely hold HTML, and the real one (with its CSS and JavaScript parsers) would triple the bundle.
export function html() { return { support: [], language: { parser: undefined } } }
export function htmlCompletionSource() { return null }
