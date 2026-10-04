import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { SQLiteClient } from '../../src/storage/sqlite/sqlite-client'
import { SQLiteStorage } from '../../src/storage/sqlite/sqlite-storage'
import { SQLiteQueryService } from '../../src/query/query-service'
import { ProcessingPipeline } from '../../src/processing/processing-pipeline'
import { CleaningProcessor } from '../../src/processing/cleaning-processor'
import { ClassificationProcessor } from '../../src/processing/classification-processor'
import { AggregationProcessor } from '../../src/processing/aggregation-processor'
import { ScoringProcessor } from '../../src/processing/scoring/scoring-processor'
import { createProcessingStatistics } from '../../src/processing/processing-statistics'
import { createClassificationResult } from '../../src/processing/classification/classification-result'
import { createAggregationResult } from '../../src/processing/aggregation/aggregation-result'
import { createScoreResult } from '../../src/processing/scoring/score-result'
import { createTopicResult } from '../../src/processing/topics/topic-result'
import { createTrendResult } from '../../src/processing/trends/trend-result'
import { createRankingResult } from '../../src/processing/ranking/ranking-result'
import { EventSource } from '../../src/types'
import type { Event } from '../../src/types'
import type { ProcessingContext } from '../../src/processing/processing-context'

function createTestEvent(id: string, title: string, content: string): Event {
  return {
    id,
    source: EventSource.GITHUB,
    externalId: `ext-${id}`,
    title,
    content,
    metadata: {},
    createdAt: new Date('2026-06-01T12:00:00.000Z'),
  }
}

describe('Event-Level Classification Persistence & Query Integration', () => {
  let client: SQLiteClient
  let storage: SQLiteStorage
  let queryService: SQLiteQueryService

  beforeAll(async () => {
    client = new SQLiteClient(':memory:')
    client.open()

    storage = new SQLiteStorage(client)
    storage.runMigrations()

    const pipeline = new ProcessingPipeline(storage)
    pipeline.register(new CleaningProcessor())
    pipeline.register(new ClassificationProcessor())
    pipeline.register(new AggregationProcessor())
    pipeline.register(new ScoringProcessor())

    const event1 = createTestEvent(
      'evt-ai-1',
      'Autonomous AI code generator in Python',
      'Large language model neural network for software development',
    )
    const event2 = createTestEvent(
      'evt-rust-1',
      'High throughput SQL engine in Rust',
      'Relational database write path with memory safety',
    )
    const event3 = createTestEvent(
      'evt-devops-1',
      'Docker pod scheduler in Go',
      'Service deployment pipeline and cluster manager',
    )

    const context: ProcessingContext = {
      events: [event1, event2, event3],
      source: EventSource.GITHUB,
      startedAt: new Date('2026-06-01T12:00:00.000Z'),
      statistics: createProcessingStatistics(),
      classifications: [],
      classification: createClassificationResult(),
      aggregation: createAggregationResult(),
      score: createScoreResult(),
      topics: createTopicResult(),
      trends: createTrendResult(),
      ranking: createRankingResult(),
    }

    await pipeline.run(context)
    queryService = new SQLiteQueryService(client)
  })

  afterAll(() => {
    client.close()
  })

  describe('Database Schema & Event-Level Rows', () => {
    it('persists classifications with specific event_id foreign keys', () => {
      const aiCats = client.query<{ category: string }>(
        'SELECT category FROM categories WHERE event_id = ? ORDER BY category',
        ['evt-ai-1'],
      )
      expect(aiCats.map((r) => r.category)).toContain('AI')
      expect(aiCats.map((r) => r.category)).not.toContain('Data')

      const rustCats = client.query<{ category: string }>(
        'SELECT category FROM categories WHERE event_id = ? ORDER BY category',
        ['evt-rust-1'],
      )
      expect(rustCats.map((r) => r.category)).toContain('Data')
      expect(rustCats.map((r) => r.category)).not.toContain('AI')

      const devopsCats = client.query<{ category: string }>(
        'SELECT category FROM categories WHERE event_id = ? ORDER BY category',
        ['evt-devops-1'],
      )
      expect(devopsCats.map((r) => r.category)).toContain('DevOps')
      expect(devopsCats.map((r) => r.category)).not.toContain('AI')
    })

    it('persists event-level technologies accurately', () => {
      const aiTechs = client.query<{ technology: string }>(
        'SELECT technology FROM technologies WHERE event_id = ?',
        ['evt-ai-1'],
      )
      expect(aiTechs.map((r) => r.technology)).toContain('Python')
      expect(aiTechs.map((r) => r.technology)).not.toContain('Rust')

      const rustTechs = client.query<{ technology: string }>(
        'SELECT technology FROM technologies WHERE event_id = ?',
        ['evt-rust-1'],
      )
      expect(rustTechs.map((r) => r.technology)).toContain('Rust')
      expect(rustTechs.map((r) => r.technology)).not.toContain('Python')

      const devopsTechs = client.query<{ technology: string }>(
        'SELECT technology FROM technologies WHERE event_id = ?',
        ['evt-devops-1'],
      )
      expect(devopsTechs.map((r) => r.technology)).toContain('Docker')
      expect(devopsTechs.map((r) => r.technology)).toContain('Go')
      expect(devopsTechs.map((r) => r.technology)).not.toContain('Rust')
    })

    it('maintains derived __global__ row for backwards compatibility', () => {
      const globalCats = client.query<{ category: string }>(
        'SELECT category FROM categories WHERE event_id = ?',
        ['__global__'],
      )
      const catNames = globalCats.map((r) => r.category)
      expect(catNames).toContain('AI')
      expect(catNames).toContain('Data')
      expect(catNames).toContain('DevOps')

      const globalTechs = client.query<{ technology: string }>(
        'SELECT technology FROM technologies WHERE event_id = ?',
        ['__global__'],
      )
      const techNames = globalTechs.map((r) => r.technology)
      expect(techNames).toContain('Python')
      expect(techNames).toContain('Rust')
      expect(techNames).toContain('Docker')
      expect(techNames).toContain('Go')
    })
  })

  describe('QueryService Event-Level Filtering', () => {
    it('filters events by category matching event-level classifications only', async () => {
      const aiResult = await queryService.findEvents({ categories: ['AI'] })
      expect(aiResult.items).toHaveLength(1)
      expect(aiResult.items[0].id).toBe('evt-ai-1')

      const dataResult = await queryService.findEvents({ categories: ['Data'] })
      expect(dataResult.items).toHaveLength(1)
      expect(dataResult.items[0].id).toBe('evt-rust-1')

      const devopsResult = await queryService.findEvents({ categories: ['DevOps'] })
      expect(devopsResult.items).toHaveLength(1)
      expect(devopsResult.items[0].id).toBe('evt-devops-1')
    })

    it('filters events by technology matching event-level classifications', async () => {
      const rustResult = await queryService.findEvents({ technologies: ['Rust'] })
      expect(rustResult.items).toHaveLength(1)
      expect(rustResult.items[0].id).toBe('evt-rust-1')

      const pyResult = await queryService.findEvents({ technologies: ['Python'] })
      expect(pyResult.items).toHaveLength(1)
      expect(pyResult.items[0].id).toBe('evt-ai-1')

      const dockerResult = await queryService.findEvents({ technologies: ['Docker'] })
      expect(dockerResult.items).toHaveLength(1)
      expect(dockerResult.items[0].id).toBe('evt-devops-1')
    })

    it('excludes __global__ from category and technology filter joins', async () => {
      const result = await queryService.findEvents({ categories: ['AI'] })
      expect(result.items.some((e) => e.id === '__global__')).toBe(false)
    })
  })

  describe('Reprocessing Idempotency & Clean Stale Replacement', () => {
    it('cleanly replaces classifications when an event is reprocessed with updated content', async () => {
      const reprocessPipeline = new ProcessingPipeline(storage)
      reprocessPipeline.register(new CleaningProcessor())
      reprocessPipeline.register(new ClassificationProcessor())
      reprocessPipeline.register(new AggregationProcessor())
      reprocessPipeline.register(new ScoringProcessor())

      // Reprocess evt-rust-1 into a Web development event using TypeScript
      const updatedEvent = createTestEvent(
        'evt-rust-1',
        'TypeScript web application framework',
        'Frontend UI library and compiler for building reactive web applications',
      )

      const reprocessContext: ProcessingContext = {
        events: [updatedEvent],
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

      await reprocessPipeline.run(reprocessContext)

      // Query technologies for evt-rust-1: should now have TypeScript and NOT Rust
      const techs = client.query<{ technology: string }>(
        'SELECT technology FROM technologies WHERE event_id = ?',
        ['evt-rust-1'],
      )
      const techNames = techs.map((t) => t.technology)

      expect(techNames).toContain('TypeScript')
      expect(techNames).not.toContain('Rust')

      // Querying Rust should no longer return evt-rust-1
      const rustQuery = await queryService.findEvents({ technologies: ['Rust'] })
      expect(rustQuery.items.map((e) => e.id)).not.toContain('evt-rust-1')

      // Querying TypeScript should return evt-rust-1
      const tsQuery = await queryService.findEvents({ technologies: ['TypeScript'] })
      expect(tsQuery.items.map((e) => e.id)).toContain('evt-rust-1')
    })
  })
})
