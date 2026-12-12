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
  def self.setup
    UserPreference.prepend(RedmineLiveMarkdown::UserPreferencePatch)
    UserPreference.safe_attributes 'live_markdown'
    Redmine::WikiFormatting::CommonMark::MarkdownFilter.prepend(RedmineLiveMarkdown::MarkdownFilterPatch)

    # Hooks
    RedmineLiveMarkdown::Hooks
    RedmineLiveMarkdown::DocsHookListener
  end

  # The editor only knows Markdown (CommonMark). With Textile or no formatting, Redmine keeps its plain textarea.
  def self.supported_formatting?
    Setting.text_formatting == 'common_mark'
  end

  # On for everyone (anonymous users too, e.g. on public forums) unless they turned it off in My account
  def self.enabled_for?(user)
    return false unless supported_formatting?

    user&.logged? ? user.pref.live_markdown? : true
  end

  # Checklist boxes in the description can be ticked on the issue page by anyone allowed to change the description,
  # whether or not they use the editor
  def self.tasks_editable?(issue, user)
    supported_formatting? && user.logged? && issue.attributes_editable?(user) &&
      issue.safe_attribute?('description', user)
  end
end
