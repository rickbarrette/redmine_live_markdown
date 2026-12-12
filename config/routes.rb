RedmineApp::Application.routes.draw do
  # Issue titles and closed state for the editor's #123 / ##123 links
  get 'live_markdown/issues', to: 'live_markdown#issues', as: 'live_markdown_issues'
  # Tick checklist items in an issue's description from the issue page
  patch 'issues/:id/live_markdown/tasks', to: 'live_markdown_tasks#update', as: 'live_markdown_issue_tasks'
end
