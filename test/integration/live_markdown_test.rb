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

class LiveMarkdownTest < Redmine::IntegrationTest
  fixtures(*LIVE_MARKDOWN_FIXTURES)

  test 'pages load the editor for Markdown' do
    with_settings text_formatting: 'common_mark' do
      log_user 'jsmith', 'jsmith'
      get '/issues/1'
      assert_response :success
      assert_select 'link[href*="live_markdown"]'
      assert_includes response.body, 'plugin_assets/redmine_live_markdown/live_markdown'
    end
  end

  test 'no editor with Textile' do
    with_settings text_formatting: 'textile' do
      log_user 'jsmith', 'jsmith'
      get '/issues/1'
      assert_response :success
      assert_not_includes response.body, 'live_markdown'
    end
  end

  test 'users can turn it off in My account' do
    with_settings text_formatting: 'common_mark' do
      log_user 'jsmith', 'jsmith'
      get '/my/account'
      assert_select 'input[type=checkbox][name=?][checked]', 'pref[live_markdown]'

      put '/my/account', params: { user: { firstname: 'John' }, pref: { live_markdown: '0' } }
      assert_redirected_to '/my/account'
      assert_not User.find(2).pref.live_markdown?

      get '/issues/1'
      assert_not_includes response.body, 'live_markdown'
      get '/my/account'
      assert_select 'input[type=checkbox][name=?]:not([checked])', 'pref[live_markdown]'
    end
  end
end
