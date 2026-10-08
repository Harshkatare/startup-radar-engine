import { describe, it, expect } from 'vitest'
import { GitHubCollector } from '../../src/collectors/github/github-collector'
import { CollectorPipeline } from '../../src/collectors/collector-pipeline'
import { MemoryEventRepository } from '../../src/storage/memory-event-repository'
import { ProcessingPipeline } from '../../src/processing/processing-pipeline'
import { CleaningProcessor } from '../../src/processing/cleaning-processor'
import { ClassificationProcessor } from '../../src/processing/classification-processor'
import { AggregationProcessor } from '../../src/processing/aggregation-processor'
import { ScoringProcessor } from '../../src/processing/scoring/scoring-processor'
import { TopicBuilderProcessor } from '../../src/processing/topic-builder-processor'
import { TrendProcessor } from '../../src/processing/trend-processor'
import { RankingProcessor } from '../../src/processing/ranking-processor'
import { createProcessingStatistics } from '../../src/processing/processing-statistics'
import { createClassificationResult } from '../../src/processing/classification/classification-result'
import { createAggregationResult } from '../../src/processing/aggregation/aggregation-result'
import { createScoreResult } from '../../src/processing/scoring/score-result'
import { createTopicResult } from '../../src/processing/topics/topic-result'
import { createTrendResult } from '../../src/processing/trends/trend-result'
import { createRankingResult } from '../../src/processing/ranking/ranking-result'
import { EventSource } from '../../src/types'
import type { ProcessingContext } from '../../src/processing/processing-context'
import mockSearchResponse from '../fixtures/github-search-response.json'

describe('GitHub Pipeline Integration (In-Memory Proof)', () => {
  it('processes live-format GitHub repositories through end-to-end intelligence pipeline', async () => {
    // 1. Ingest repositories through CollectorPipeline
    const repository = new MemoryEventRepository()
    const mockFetch = async () =>
      new Response(JSON.stringify(mockSearchResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })

    const collector = new GitHubCollector({
      token: 'mock-github-token',
      fetchFn: mockFetch as unknown as typeof fetch,
    })

    const collectorPipeline = new CollectorPipeline(repository)
    const rawEvents = await collectorPipeline.run(collector)

    expect(rawEvents).toHaveLength(25)
    for (const ev of rawEvents) {
      expect(ev.id).toMatch(/^github-\d+$/)
      expect(ev.source).toBe('github')
      expect(ev.externalId).toBeTruthy()
      expect(ev.title).toBeTruthy()
      expect(ev.content).toBeTruthy()
      expect(ev.metadata.stars).toBeTypeOf('number')
    }

    // 2. Prepare ProcessingContext
    const context: ProcessingContext = {
      events: rawEvents,
      source: EventSource.GITHUB,
      startedAt: new Date(),
      statistics: createProcessingStatistics(),
      classifications: [],
      classification: createClassificationResult(),
      aggregation: createAggregationResult(),
      score: createScoreResult(),
      topics: createTopicResult(),
      trends: createTrendResult(),
      ranking: createRankingResult(),
    }

    // 3. Register full processing pipeline
    const pipeline = new ProcessingPipeline()
    pipeline.register(new CleaningProcessor())
    pipeline.register(new ClassificationProcessor())
    pipeline.register(new AggregationProcessor())
    pipeline.register(new ScoringProcessor())
    pipeline.register(new TopicBuilderProcessor())
    pipeline.register(new TrendProcessor())
    pipeline.register(new RankingProcessor())

    const result = await pipeline.run(context)

    // 4. Verify Event-Level Classification
    expect(result.classifications).toHaveLength(25)
    for (const ec of result.classifications) {
      expect(ec.eventId).toMatch(/^github-\d+$/)
      expect(Array.isArray(ec.categories)).toBe(true)
      expect(Array.isArray(ec.technologies)).toBe(true)
      expect(Array.isArray(ec.keywords)).toBe(true)
    }

    // Check specific classification for known AI repo (vLLM)
    const vllmClassification = result.classifications.find((c) => c.eventId === 'github-100001')
    expect(vllmClassification).toBeDefined()
    expect(vllmClassification!.categories).toContain('AI')
    expect(vllmClassification!.technologies).toContain('Python')

    // Check specific classification for Supabase
    const supabaseClassification = result.classifications.find((c) => c.eventId === 'github-100012')
    expect(supabaseClassification).toBeDefined()
    expect(supabaseClassification!.categories).toContain('Data')
    expect(supabaseClassification!.technologies).toContain('TypeScript')
    expect(supabaseClassification!.technologies).toContain('PostgreSQL')

    // 5. Verify Aggregation
    expect(result.aggregation.categoryCounts['AI']).toBeGreaterThan(0)
    expect(result.aggregation.categoryCounts['Data']).toBeGreaterThan(0)
    expect(result.aggregation.technologyCounts['Python']).toBeGreaterThan(0)
    expect(result.aggregation.technologyCounts['TypeScript']).toBeGreaterThan(0)

    // Derived global classification contains aggregated categories and technologies
    expect(result.classification.categories).toContain('AI')
    expect(result.classification.categories).toContain('Data')
    expect(result.classification.technologies).toContain('Python')
    expect(result.classification.technologies).toContain('TypeScript')

    // 6. Verify Deterministic Topic Building & Evidence Linkage
    expect(result.topics.topics.length).toBeGreaterThan(0)
    for (const topic of result.topics.topics) {
      expect(topic.id).toBeTruthy()
      expect(topic.name).toBeTruthy()
      expect(topic.evidence.length).toBeGreaterThan(0)
      for (const ev of topic.evidence) {
        expect(ev.eventId).toMatch(/^github-\d+$/)
        expect(ev.source).toBe(EventSource.GITHUB)
      }
    }

    // 7. Verify Trends & Ranking
    expect(Object.keys(result.trends.trends).length).toBe(result.topics.topics.length)
    expect(result.ranking.rankedTopics.length).toBe(result.topics.topics.length)

    // Verify ranked topics are ordered descending by score
    const ranked = result.ranking.rankedTopics
    for (let i = 0; i < ranked.length - 1; i++) {
      expect(ranked[i].score).toBeGreaterThanOrEqual(ranked[i + 1].score)
    }
  })
})
