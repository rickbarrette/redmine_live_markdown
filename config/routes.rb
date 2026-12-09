RedmineApp::Application.routes.draw do
  # Issue titles and closed state for the editor's #123 / ##123 links
  get 'live_markdown/issues', to: 'live_markdown#issues', as: 'live_markdown_issues'
end
