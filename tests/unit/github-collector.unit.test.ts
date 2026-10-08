import { describe, it, expect } from 'vitest'
import { GitHubCollector } from '../../src/collectors/github/github-collector'
import { EventSource } from '../../src/types'
import mockSearchResponse from '../fixtures/github-search-response.json'

describe('GitHubCollector (Unit)', () => {
  it('returns empty array when instantiated without configuration (unwired default)', async () => {
    const collector = new GitHubCollector()
    const events = await collector.collect()
    expect(events).toEqual([])
  })

  it('throws an error when configured with empty or missing token', async () => {
    const collectorWithEmpty = new GitHubCollector({ token: '' })
    await expect(collectorWithEmpty.collect()).rejects.toThrow('GitHub token is required for live collection')

    const collectorWithWhitespace = new GitHubCollector({ token: '   ' })
    await expect(collectorWithWhitespace.collect()).rejects.toThrow('GitHub token is required for live collection')
  })

  it('maps repository items from search API response to Event domain objects with stable IDs', async () => {
    const mockFetch = async () =>
      new Response(JSON.stringify(mockSearchResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })

    const collector = new GitHubCollector({
      token: 'fake-test-token',
      fetchFn: mockFetch as unknown as typeof fetch,
    })

    const events = await collector.collect()
    expect(events).toHaveLength(25)

    const first = events[0]
    expect(first.id).toBe('github-100001')
    expect(first.source).toBe(EventSource.GITHUB)
    expect(first.externalId).toBe('100001')
    expect(first.title).toBe('vllm-project/vllm')
    expect(first.content).toContain('High-throughput and memory-efficient inference and serving engine for LLMs')
    expect(first.content).toContain('ai llm inference deep-learning transformer')
    expect(first.metadata.stars).toBe(32000)
    expect(first.metadata.language).toBe('Python')
    expect(first.metadata.topics).toEqual(['ai', 'llm', 'inference', 'deep-learning', 'transformer'])
    expect(first.createdAt).toBeInstanceOf(Date)
  })

  it('passes through BaseCollector validate and normalize methods correctly', async () => {
    const mockFetch = async () =>
      new Response(JSON.stringify(mockSearchResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })

    const collector = new GitHubCollector({
      token: 'fake-test-token',
      fetchFn: mockFetch as unknown as typeof fetch,
    })

    const raw = await collector.collect()
    const validated = await collector.validate(raw)
    expect(validated.length).toBe(raw.length)

    const normalized = await collector.normalize(validated)
    expect(normalized.length).toBe(raw.length)
    for (const ev of normalized) {
      expect(ev.source).toBe('github')
      expect(ev.title).toBe(ev.title.trim())
      expect(ev.content).toBe(ev.content.trim())
    }
  })

  it('filters out invalid events during BaseCollector validation', async () => {
    const collector = new GitHubCollector()
    const invalidEvents = [
      { id: '', source: EventSource.GITHUB, externalId: '1', title: 'Valid', content: '', metadata: {}, createdAt: new Date() },
      { id: 'github-2', source: '' as EventSource, externalId: '2', title: 'Valid', content: '', metadata: {}, createdAt: new Date() },
      { id: 'github-3', source: EventSource.GITHUB, externalId: '3', title: '   ', content: '', metadata: {}, createdAt: new Date() },
      { id: 'github-4', source: EventSource.GITHUB, externalId: '4', title: 'Valid title', content: '', metadata: {}, createdAt: new Date() },
    ]

    const validated = await collector.validate(invalidEvents)
    expect(validated).toHaveLength(1)
    expect(validated[0].id).toBe('github-4')
  })

  it('sends correct request headers and query parameters', async () => {
    let capturedUrl = ''
    let capturedHeaders: Record<string, string> = {}

    const mockFetch = async (url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(url)
      capturedHeaders = (init?.headers || {}) as Record<string, string>
      return new Response(JSON.stringify({ total_count: 0, items: [] }), { status: 200 })
    }

    const collector = new GitHubCollector({
      token: 'my-secret-token',
      query: 'stars:>500 topic:rag',
      perPage: 30,
      fetchFn: mockFetch as unknown as typeof fetch,
    })

    await collector.collect()

    expect(capturedUrl).toContain('q=stars%3A%3E500%20topic%3Arag')
    expect(capturedUrl).toContain('per_page=30')
    expect(capturedUrl).toContain('sort=stars&order=desc')
    expect(capturedHeaders['Authorization']).toBe('Bearer my-secret-token')
    expect(capturedHeaders['Accept']).toBe('application/vnd.github+json')
    expect(capturedHeaders['User-Agent']).toBe('startup-radar-engine/0.4.0')
    expect(capturedHeaders['X-GitHub-Api-Version']).toBe('2022-11-28')
  })

  it('throws unauthorized error on 401 response without exposing token', async () => {
    const mockFetch = async () =>
      new Response(JSON.stringify({ message: 'Bad credentials' }), { status: 401 })

    const collector = new GitHubCollector({
      token: 'secret-token-xyz',
      fetchFn: mockFetch as unknown as typeof fetch,
    })

    await expect(collector.collect()).rejects.toThrow('GitHub API request failed: Unauthorized (invalid token)')
  })

  it('detects rate limit on 403 when x-ratelimit-remaining is 0', async () => {
    const headers = new Headers({ 'x-ratelimit-remaining': '0' })
    const mockFetch = async () =>
      new Response('API rate limit exceeded', { status: 403, headers })

    const collector = new GitHubCollector({
      token: 'secret-token-xyz',
      fetchFn: mockFetch as unknown as typeof fetch,
    })

    await expect(collector.collect()).rejects.toThrow('GitHub API request failed: Rate limit exceeded')
  })

  it('redacts token if network fetch rejects with an error containing the token', async () => {
    const secret = 'ghp_super_secret_key_12345'
    const mockFetch = async () => {
      throw new Error(`Connection to https://${secret}@api.github.com failed`)
    }

    const collector = new GitHubCollector({
      token: secret,
      fetchFn: mockFetch as unknown as typeof fetch,
    })

    try {
      await collector.collect()
      expect.fail('Should have thrown')
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      expect(msg).not.toContain(secret)
      expect(msg).toContain('[REDACTED]')
    }
  })

  it('throws on non-200 non-401/403 status code', async () => {
    const mockFetch = async () =>
      new Response('Internal Server Error', { status: 500, statusText: 'Internal Server Error' })

    const collector = new GitHubCollector({
      token: 'token',
      fetchFn: mockFetch as unknown as typeof fetch,
    })

    await expect(collector.collect()).rejects.toThrow('GitHub API request failed with status 500: Internal Server Error')
  })

  it('throws on invalid response format when items array is missing', async () => {
    const mockFetch = async () =>
      new Response(JSON.stringify({ not_items: 123 }), { status: 200 })

    const collector = new GitHubCollector({
      token: 'token',
      fetchFn: mockFetch as unknown as typeof fetch,
    })

    await expect(collector.collect()).rejects.toThrow('GitHub API returned unexpected response format: missing items array')
  })
})
