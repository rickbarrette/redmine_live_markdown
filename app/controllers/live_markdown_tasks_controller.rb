#The MIT License (MIT)
#
#Copyright (c) 2026 rick barrette
#
#Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
#
#The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
#
#THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
# Ticks checklist items ("- [ ] text") in an issue's description from the issue page. All the boxes changed at once
# are saved as one update, which shows in the issue's history like any change to the description.
class LiveMarkdownTasksController < ApplicationController
  before_action :find_issue, :authorize_description

  def update
    unless params[:digest] == RedmineLiveMarkdown::TaskList.digest(@issue.description)
      return render json: { error: l(:error_live_markdown_tasks_changed) }, status: :conflict
    end

    changes = params.require(:changes).to_unsafe_h.to_h { |i, v| [Integer(i), ActiveModel::Type::Boolean.new.cast(v)] }
    @issue.init_journal(User.current, journal_notes(changes, params[:notes].to_s.strip))
    @issue.description = RedmineLiveMarkdown::TaskList.apply(@issue.description, changes)
    if @issue.save
      render json: { digest: RedmineLiveMarkdown::TaskList.digest(@issue.description) }
    else
      render json: { error: @issue.errors.full_messages.join(', ') }, status: :unprocessable_content
    end
  rescue ArgumentError, ActionController::ParameterMissing
    render json: { error: l(:error_live_markdown_tasks_changed) }, status: :conflict
  rescue ActiveRecord::StaleObjectError
    render json: { error: l(:error_live_markdown_tasks_changed) }, status: :conflict
  end

  private

  # The note lists the items ticked and unticked, so the history says what was done without opening the diff.
  # Boxes clicked back to where they were aren't sent, so they aren't listed.
  def journal_notes(changes, note)
    items = RedmineLiveMarkdown::TaskList.items(@issue.description)
    done, undone = changes.select { |i, checked| items[i] && items[i].checked != checked }
                          .partition { |_, checked| checked }
                          .map { |list| list.map { |i, _| items[i].text.presence || "##{i + 1}" } }
    parts = []
    parts << section(l(:label_live_markdown_tasks_done), done) if done.any?
    parts << section(l(:label_live_markdown_tasks_undone), undone) if undone.any?
    parts << note if note.present?
    parts.join("\n\n").presence
  end

  def section(title, texts)
    (["**#{title}**", ''] + texts.map { |t| "* #{t}" }).join("\n")
  end

  def find_issue
    @issue = Issue.find(params[:id])
    raise ActiveRecord::RecordNotFound unless @issue.visible?

    @project = @issue.project
  rescue ActiveRecord::RecordNotFound
    render_404
  end

  def authorize_description
    render_403 unless RedmineLiveMarkdown.tasks_editable?(@issue, User.current)
  end
end
