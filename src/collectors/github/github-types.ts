export interface GitHubSearchResponse {
  total_count: number
  incomplete_results: boolean
  items: GitHubRepositoryItem[]
}

export interface GitHubRepositoryItem {
  id: number
  node_id?: string
  name: string
  full_name: string
  owner?: {
    login: string
    id?: number
    html_url?: string
  }
  html_url: string
  description: string | null
  fork?: boolean
  url?: string
  created_at: string
  updated_at: string
  pushed_at?: string
  homepage?: string | null
  size?: number
  stargazers_count: number
  watchers_count?: number
  language?: string | null
  forks_count: number
  open_issues_count?: number
  topics?: string[]
}
