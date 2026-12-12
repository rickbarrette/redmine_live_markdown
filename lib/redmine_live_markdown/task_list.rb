#The MIT License (MIT)
#
#Copyright (c) 2026 rick barrette
#
#Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
#
#The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
#
#THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
module RedmineLiveMarkdown
  # Finds the task list items ("- [ ] text") in Markdown source, in the order Redmine renders their checkboxes, and
  # ticks or unticks them. Commonmarker parses the text, the same way Redmine renders it, so a "- [ ]" in a code block
  # or a quote's text doesn't count.
  module TaskList
    BOX = /\A(\s*(?:[-+*]|\d{1,9}[.)])[ \t]+)\[([ xX])\]/

    Item = Struct.new(:line, :column, :checked, :text)

    module_function

    def items(text)
      return [] if text.blank?

      lines = text.delete("\r").split("\n", -1)
      found = []
      Commonmarker.parse(text.delete("\r"), options: { extension: { tasklist: true } }).walk do |node|
        next unless node.type == :taskitem

        line = node.source_position[:start_line] - 1
        start = node.source_position[:start_column] - 1
        src = lines[line].to_s
        # The item starts at its list marker; in a quote, ">" and spaces come before it
        match = BOX.match(src[start..].to_s)
        next unless match

        column = start + match[1].length + 1
        found << Item.new(line, column, match[2] != ' ', src[(column + 2)..].to_s.strip)
      end
      found
    end

    def digest(text)
      Digest::SHA256.hexdigest(text.to_s.delete("\r"))
    end

    # changes: { index => true/false }. Returns the new text, keeping the text's line endings.
    def apply(text, changes)
      list = items(text)
      eol = text.include?("\r\n") ? "\r\n" : "\n"
      lines = text.delete("\r").split("\n", -1)
      changes.each do |index, checked|
        item = list[index]
        raise ArgumentError, "no task #{index}" unless item

        lines[item.line] = lines[item.line].dup.tap { |l| l[item.column] = checked ? 'x' : ' ' }
      end
      lines.join(eol)
    end
  end
end
