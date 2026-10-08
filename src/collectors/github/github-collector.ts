import { BaseCollector } from '../base/base-collector'
import { EventSource } from '../../types'
import type { Event } from '../../types'
import {
  DEFAULT_GITHUB_BASE_URL,
  DEFAULT_GITHUB_PER_PAGE,
  DEFAULT_GITHUB_SEARCH_QUERY,
  type GitHubCollectorConfig,
} from '../../config/github-config'
import type { GitHubRepositoryItem, GitHubSearchResponse } from './github-types'

function escapeRegExp(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export class GitHubCollector extends BaseCollector {
  constructor(private readonly config?: GitHubCollectorConfig) {
    super()
  }

  async collect(): Promise<Event[]> {
    // If instantiated without configuration, remain an unwired placeholder (preserves default app behavior)
    if (!this.config) {
      return []
    }

    const token = this.config.token?.trim()
    if (!token) {
      throw new Error('GitHub token is required for live collection')
    }

    const query = this.config.query?.trim() || DEFAULT_GITHUB_SEARCH_QUERY
    const perPage = Math.max(1, Math.min(this.config.perPage ?? DEFAULT_GITHUB_PER_PAGE, 100))
    const baseUrl = (this.config.baseUrl || DEFAULT_GITHUB_BASE_URL).replace(/\/+$/, '')
    const url = `${baseUrl}/search/repositories?q=${encodeURIComponent(query)}&per_page=${perPage}&sort=stars&order=desc`

    const fetchFn = this.config.fetchFn || fetch

    let response: Response
    try {
      response = await fetchFn(url, {
        method: 'GET',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'User-Agent': 'startup-radar-engine/0.4.0',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      })
    } catch (networkError) {
      const rawMessage = networkError instanceof Error ? networkError.message : String(networkError)
      const sanitized = token ? rawMessage.replace(new RegExp(escapeRegExp(token), 'g'), '[REDACTED]') : rawMessage
      throw new Error(`GitHub API network request failed: ${sanitized}`)
    }

    if (!response.ok) {
      if (response.status === 401) {
        throw new Error('GitHub API request failed: Unauthorized (invalid token)')
      }

      if (response.status === 403) {
        const remaining = response.headers?.get ? response.headers.get('x-ratelimit-remaining') : null
        let errorBody = ''
        try {
          errorBody = await response.text()
        } catch {
          // ignore body read failure
        }

        if (remaining === '0' || errorBody.toLowerCase().includes('rate limit')) {
          throw new Error('GitHub API request failed: Rate limit exceeded')
        }
        throw new Error('GitHub API request failed: Forbidden (status 403)')
      }

      throw new Error(`GitHub API request failed with status ${response.status}: ${response.statusText}`)
    }

    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      throw new Error('GitHub API returned invalid JSON response')
    }

    const data = payload as GitHubSearchResponse
    if (!data || typeof data !== 'object' || !Array.isArray(data.items)) {
      throw new Error('GitHub API returned unexpected response format: missing items array')
    }

    return this.mapRepositoriesToEvents(data.items)
  }

  private mapRepositoriesToEvents(items: GitHubRepositoryItem[]): Event[] {
    const events: Event[] = []

    for (const repo of items) {
      if (!repo || typeof repo !== 'object' || repo.id === undefined || repo.id === null) {
        continue
      }

      const contentParts: string[] = []
      if (repo.description && repo.description.trim().length > 0) {
        contentParts.push(repo.description.trim())
      }
      if (repo.language && repo.language.trim().length > 0) {
        contentParts.push(repo.language.trim())
      }
      if (Array.isArray(repo.topics) && repo.topics.length > 0) {
        contentParts.push(repo.topics.filter(Boolean).join(' '))
      }

      const parsedDate = repo.created_at ? new Date(repo.created_at) : new Date()
      const createdAt = isNaN(parsedDate.getTime()) ? new Date() : parsedDate

      events.push({
        id: `github-${repo.id}`,
        source: EventSource.GITHUB,
        externalId: String(repo.id),
        title: (repo.full_name || repo.name || '').trim(),
        content: contentParts.join(' ').trim(),
        metadata: {
          repoId: repo.id,
          fullName: repo.full_name,
          name: repo.name,
          owner: repo.owner?.login,
          url: repo.html_url,
          stars: repo.stargazers_count ?? 0,
          forks: repo.forks_count ?? 0,
          language: repo.language ?? null,
          topics: Array.isArray(repo.topics) ? repo.topics : [],
          createdAt: repo.created_at,
          updatedAt: repo.updated_at,
          pushedAt: repo.pushed_at,
        },
        createdAt,
      })
    }

    return events
  }
}
