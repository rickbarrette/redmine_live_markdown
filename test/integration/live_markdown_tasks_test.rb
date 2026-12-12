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

class LiveMarkdownTasksTest < Redmine::IntegrationTest
  fixtures(*LIVE_MARKDOWN_FIXTURES)

  DESC = "Checklist\r\n\r\n- [ ] Greased\r\n- [ ] Torqued\r\n"

  def setup
    @issue = Issue.find(1)
    @issue.update_columns(description: DESC)
  end

  def digest
    RedmineLiveMarkdown::TaskList.digest(@issue.reload.description)
  end

  test 'issue page offers the checklist to people who can edit the description' do
    with_settings text_formatting: 'common_mark' do
      log_user 'jsmith', 'jsmith'
      get '/issues/1'
      assert_select '#live-markdown-tasks[data-count="2"][data-url="/issues/1/live_markdown/tasks"]'
      assert_includes response.body, 'live_markdown_tasks'
    end
  end

  test 'not offered to anonymous users or without edit rights' do
    with_settings text_formatting: 'common_mark', login_required: '0' do
      get '/issues/1'
      assert_response :success
      assert_select '#live-markdown-tasks', 0

      Role.find(1).remove_permission!(:edit_issues)
      log_user 'jsmith', 'jsmith'
      get '/issues/1'
      assert_select '#live-markdown-tasks', 0
    end
  end

  test 'saves ticked boxes as one update with an optional note' do
    with_settings text_formatting: 'common_mark' do
      log_user 'jsmith', 'jsmith'
      assert_difference -> { Journal.count }, 1 do
        patch '/issues/1/live_markdown/tasks',
              params: { digest: digest, changes: { '0' => '1', '1' => '1' }, notes: 'Done' }, as: :json
      end
      assert_response :success
      assert_equal "Checklist\r\n\r\n- [x] Greased\r\n- [x] Torqued\r\n", @issue.reload.description
      journal = @issue.journals.last
      assert_equal "**Completed**\n\n* Greased\n* Torqued\n\nDone", journal.notes
      assert_equal 'description', journal.details.first.prop_key
      assert_equal digest, response.parsed_body['digest']
    end
  end

  test 'the note lists unticked items too, without a tech note' do
    with_settings text_formatting: 'common_mark' do
      @issue.update_columns(description: "- [x] Greased\n- [ ] Torqued\n")
      log_user 'jsmith', 'jsmith'
      patch '/issues/1/live_markdown/tasks', params: { digest: digest, changes: { '0' => '0', '1' => '1' } }, as: :json
      assert_response :success
      assert_equal "**Completed**\n\n* Torqued\n\n**Unchecked**\n\n* Greased", @issue.journals.last.notes
    end
  end

  test 'refuses when the description changed since the page loaded' do
    with_settings text_formatting: 'common_mark' do
      log_user 'jsmith', 'jsmith'
      old = digest
      @issue.update_columns(description: "#{DESC}- [ ] New\r\n")
      patch '/issues/1/live_markdown/tasks', params: { digest: old, changes: { '0' => '1' } }, as: :json
      assert_response :conflict
      assert_includes @issue.reload.description, '- [ ] Greased'
    end
  end

  test 'forbidden without edit rights' do
    with_settings text_formatting: 'common_mark' do
      Role.find(1).remove_permission!(:edit_issues)
      log_user 'jsmith', 'jsmith'
      patch '/issues/1/live_markdown/tasks', params: { digest: digest, changes: { '0' => '1' } }, as: :json
      assert_response :forbidden
      assert_includes @issue.reload.description, '- [ ] Greased'
    end
  end
end
