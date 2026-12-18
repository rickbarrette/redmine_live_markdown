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
  class Hooks < Redmine::Hook::ViewListener
    # The stylesheet, and a small loader that fetches the editor only on pages that have a wiki toolbar (and when a
    # form with one is loaded later), so other pages don't download it
    def view_layouts_base_html_head(_context = {})
      return ''.html_safe unless RedmineLiveMarkdown.enabled_for?(User.current)

      src = javascript_path('plugin_assets/redmine_live_markdown/live_markdown')
      loader = <<~JS
        (function () {
          var src = #{src.to_json}, loaded = false;
          function load() {
            if (loaded) return;
            loaded = true;
            var s = document.createElement('script');
            s.src = src;
            document.head.appendChild(s);
          }
          function check() {
            if (document.querySelector('.jstEditor')) { load(); return true; }
            return false;
          }
          document.addEventListener('DOMContentLoaded', function () {
            if (check()) return;
            var observer = new MutationObserver(function () { if (check()) observer.disconnect(); });
            observer.observe(document.body, { childList: true, subtree: true });
          });
        })();
      JS
      # Alert titles in the user's language, as Redmine renders them (AlertsIconsScrubber)
      alert_titles = %w[note tip important warning caution].index_with { |kind| ::I18n.t("label_alert_#{kind}") }
      config = { issuesUrl: live_markdown_issues_path, alertTitles: alert_titles }
      safe_join([
        stylesheet_link_tag('live_markdown', plugin: :redmine_live_markdown),
        javascript_tag("window.RedmineLiveMarkdownConfig = #{config.to_json};"),
        javascript_tag(loader)
      ])
    end

    # Issue page: lets people who can change the description tick its checklist boxes. The script checks that it
    # finds as many boxes as the description has items, so a box from elsewhere (e.g. an included page) is left alone.
    def view_issues_show_description_bottom(context = {})
      issue = context[:issue]
      return ''.html_safe unless issue&.description? && RedmineLiveMarkdown.tasks_editable?(issue, User.current)

      count = RedmineLiveMarkdown::TaskList.items(issue.description).size
      return ''.html_safe if count.zero?

      safe_join([
        content_tag(:div, '', id: 'live-markdown-tasks', hidden: true, data: {
          url: live_markdown_issue_tasks_path(issue),
          digest: RedmineLiveMarkdown::TaskList.digest(issue.description),
          count: count,
          text: {
            changes: ::I18n.t(:label_live_markdown_tasks_changes),
            note: l(:label_live_markdown_tasks_note),
            save: l(:button_save),
            cancel: l(:button_cancel),
            failed: l(:error_live_markdown_tasks_failed)
          }.to_json
        }),
        stylesheet_link_tag('live_markdown_tasks', plugin: :redmine_live_markdown),
        javascript_include_tag('live_markdown_tasks', plugin: :redmine_live_markdown, defer: true)
      ])
    end

    # My account › Preferences: the editor can be turned off, which brings back Redmine's plain text box
    def view_my_account_preferences(context = {})
      return ''.html_safe unless RedmineLiveMarkdown.supported_formatting?

      pref = context[:user].pref
      content_tag(:p) do
        label_tag('pref_live_markdown', l(:label_live_markdown)) +
          hidden_field_tag('pref[live_markdown]', '0', id: nil) +
          check_box_tag('pref[live_markdown]', '1', pref.live_markdown?, id: 'pref_live_markdown') +
          content_tag(:em, l(:text_live_markdown_hint), class: 'info')
      end
    end
  end
end
