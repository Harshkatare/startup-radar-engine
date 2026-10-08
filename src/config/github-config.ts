export interface GitHubCollectorConfig {
  token?: string
  query?: string
  perPage?: number
  baseUrl?: string
  fetchFn?: typeof fetch
}

export const DEFAULT_GITHUB_SEARCH_QUERY = 'topic:ai stars:>500'
export const DEFAULT_GITHUB_PER_PAGE = 25
export const DEFAULT_GITHUB_BASE_URL = 'https://api.github.com'
