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

class LiveMarkdownUserPreferenceTest < ActiveSupport::TestCase
  fixtures :users, :user_preferences

  def setup
    @pref = User.find(2).pref
  end

  test 'is on until the user turns it off' do
    @pref.others.delete(:live_markdown)
    assert @pref.live_markdown?
  end

  test 'saves the choice' do
    @pref.safe_attributes = { 'live_markdown' => '0' }
    @pref.save!
    assert_not @pref.reload.live_markdown?

    @pref.safe_attributes = { 'live_markdown' => '1' }
    @pref.save!
    assert @pref.reload.live_markdown?
  end

  test 'only Markdown gets the editor' do
    with_settings text_formatting: 'textile' do
      assert_not RedmineLiveMarkdown.enabled_for?(User.find(2))
    end
    with_settings text_formatting: 'common_mark' do
      assert RedmineLiveMarkdown.enabled_for?(User.find(2))
      assert RedmineLiveMarkdown.enabled_for?(User.anonymous)
    end
  end
end
