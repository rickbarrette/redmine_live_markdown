#The MIT License (MIT)
#
#Copyright (c) 2026 rick barrette
#
#Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
#
#The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
#
#THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
require File.expand_path('../test_helper', __dir__)

class TaskListTest < ActiveSupport::TestCase
  TaskList = RedmineLiveMarkdown::TaskList

  TEXT = <<~MD
    # Checklist

    - [ ] Ball joints greased
    * [x] Snap rings seated

    ```
    - [ ] not a task
    ```

    1. [X] Cotter pins
       - [ ] nested
    > - [ ] quoted
  MD

  test 'finds task items in rendering order, skipping code blocks' do
    items = TaskList.items(TEXT)
    assert_equal [false, true, true, false, false], items.map(&:checked)
    assert_equal ['Ball joints greased', 'Snap rings seated', 'Cotter pins', 'nested', 'quoted'], items.map(&:text)
    rendered = Redmine::WikiFormatting::CommonMark::Formatter.new(TEXT).to_html
    assert_equal items.size, rendered.scan('task-list-item-checkbox').size
  end

  test 'ticks and unticks by index, leaving the rest alone' do
    out = TaskList.apply(TEXT, { 0 => true, 1 => false, 3 => true, 4 => true })
    assert_includes out, '- [x] Ball joints greased'
    assert_includes out, '* [ ] Snap rings seated'
    assert_includes out, '   - [x] nested'
    assert_includes out, '> - [x] quoted'
    assert_includes out, "```\n- [ ] not a task"
    assert_includes out, '1. [X] Cotter pins'
  end

  test 'keeps CRLF line endings' do
    out = TaskList.apply("- [ ] a\r\n- [ ] b\r\n", { 1 => true })
    assert_equal "- [ ] a\r\n- [x] b\r\n", out
  end

  test 'unknown index raises' do
    assert_raises(ArgumentError) { TaskList.apply('- [ ] a', { 3 => true }) }
  end

  test 'no tasks' do
    assert_empty TaskList.items('plain [ ] text')
    assert_empty TaskList.items(nil)
  end
end
