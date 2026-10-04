import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { SQLiteClient } from '../../src/storage/sqlite/sqlite-client'
import { SQLiteStorage } from '../../src/storage/sqlite/sqlite-storage'
import { SQLiteQueryService } from '../../src/query/query-service'
import { DashboardService } from '../../src/services/dashboard-service'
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

describe('Event-Level Classification Persistence & SQLite Validation', () => {
  let client: SQLiteClient
  let storage: SQLiteStorage
  let queryService: SQLiteQueryService
  let dashboardService: DashboardService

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
    dashboardService = new DashboardService(client)
  })

  afterAll(() => {
    client.close()
  })

  describe('A: Event -> Categories Persistence', () => {
    it('persists distinct categories to their respective event IDs in SQLite', () => {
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
  })

  describe('B: Event -> Technologies Persistence', () => {
    it('persists distinct technologies referencing the correct event IDs', () => {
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
  })

  describe('C: Event -> Keywords Persistence', () => {
    it('persists keyword rows referencing correct event IDs', () => {
      const aiKws = client.query<{ keyword: string }>(
        'SELECT keyword FROM keywords WHERE event_id = ?',
        ['evt-ai-1'],
      )
      const aiKwList = aiKws.map((r) => r.keyword)
      expect(aiKwList.length).toBeGreaterThan(0)
      expect(aiKwList).toContain('neural')
      expect(aiKwList).not.toContain('throughput')

      const rustKws = client.query<{ keyword: string }>(
        'SELECT keyword FROM keywords WHERE event_id = ?',
        ['evt-rust-1'],
      )
      const rustKwList = rustKws.map((r) => r.keyword)
      expect(rustKwList.length).toBeGreaterThan(0)
      expect(rustKwList).toContain('throughput')
      expect(rustKwList).not.toContain('neural')
    })
  })

  describe('D: No A -> B Signal Leakage', () => {
    it('guarantees zero cross-event signal leakage between distinct events', () => {
      const aiCats = client.query<{ category: string }>('SELECT category FROM categories WHERE event_id = ?', ['evt-ai-1']).map((r) => r.category)
      const rustCats = client.query<{ category: string }>('SELECT category FROM categories WHERE event_id = ?', ['evt-rust-1']).map((r) => r.category)

      const aiTechs = client.query<{ technology: string }>('SELECT technology FROM technologies WHERE event_id = ?', ['evt-ai-1']).map((r) => r.technology)
      const rustTechs = client.query<{ technology: string }>('SELECT technology FROM technologies WHERE event_id = ?', ['evt-rust-1']).map((r) => r.technology)

      const aiKws = client.query<{ keyword: string }>('SELECT keyword FROM keywords WHERE event_id = ?', ['evt-ai-1']).map((r) => r.keyword)
      const rustKws = client.query<{ keyword: string }>('SELECT keyword FROM keywords WHERE event_id = ?', ['evt-rust-1']).map((r) => r.keyword)

      // No category overlap between AI and Data events
      expect(aiCats.some((c) => rustCats.includes(c))).toBe(false)
      // No technology overlap between Python and Rust events
      expect(aiTechs.some((t) => rustTechs.includes(t))).toBe(false)
      // Specific keywords isolated
      expect(aiKws).not.toContain('throughput')
      expect(rustKws).not.toContain('neural')
    })
  })

  describe('E: Idempotent Reprocessing', () => {
    it('cleans up stale classifications and avoids duplicate rows on reprocessing', async () => {
      const reprocessPipeline = new ProcessingPipeline(storage)
      reprocessPipeline.register(new CleaningProcessor())
      reprocessPipeline.register(new ClassificationProcessor())
      reprocessPipeline.register(new AggregationProcessor())
      reprocessPipeline.register(new ScoringProcessor())

      // Reprocess evt-rust-1 into a TypeScript web application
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

      // Check technologies for evt-rust-1: must now have TypeScript and NOT Rust
      const techs = client.query<{ technology: string }>(
        'SELECT technology FROM technologies WHERE event_id = ?',
        ['evt-rust-1'],
      )
      const techNames = techs.map((t) => t.technology)

      expect(techNames).toContain('TypeScript')
      expect(techNames).not.toContain('Rust')

      // Querying Rust via QueryService must not return evt-rust-1
      const rustQuery = await queryService.findEvents({ technologies: ['Rust'] })
      expect(rustQuery.items.map((e) => e.id)).not.toContain('evt-rust-1')

      // Querying TypeScript must return evt-rust-1
      const tsQuery = await queryService.findEvents({ technologies: ['TypeScript'] })
      expect(tsQuery.items.map((e) => e.id)).toContain('evt-rust-1')

      // Reprocess the EXACT same event again to verify strict row idempotency
      await reprocessPipeline.run(reprocessContext)
      const techsAfterSecondRun = client.query<{ technology: string }>(
        'SELECT technology FROM technologies WHERE event_id = ?',
        ['evt-rust-1'],
      )
      expect(techsAfterSecondRun).toHaveLength(techs.length)
    })
  })

  describe('F: __global__ Compatibility & Non-Leakage', () => {
    it('maintains derived __global__ row without leaking into event queries', async () => {
      const globalCats = client.query<{ category: string }>(
        'SELECT category FROM categories WHERE event_id = ?',
        ['__global__'],
      )
      const catNames = globalCats.map((r) => r.category)
      expect(catNames.length).toBeGreaterThan(0)

      // QueryService must exclude __global__ from filtered queries
      const aiEvents = await queryService.findEvents({ categories: ['AI'] })
      expect(aiEvents.items.some((e) => e.id === '__global__')).toBe(false)
      expect(aiEvents.items.map((e) => e.id)).toContain('evt-ai-1')

      const techEvents = await queryService.findEvents({ technologies: ['Python'] })
      expect(techEvents.items.some((e) => e.id === '__global__')).toBe(false)
      expect(techEvents.items.map((e) => e.id)).toContain('evt-ai-1')
    })

    it('excludes __global__ from dashboard distributions avoiding double-counting', () => {
      const catDist = dashboardService.getCategoryDistribution()
      const techDist = dashboardService.getTechnologyDistribution()

      // Verify no item in distributions is named __global__
      expect(catDist.some((d) => d.name === '__global__')).toBe(false)
      expect(techDist.some((d) => d.name === '__global__')).toBe(false)

      // Verify each distribution count equals only real event occurrences
      const realCatTotal = client.queryOne<{ count: number }>(
        "SELECT COUNT(*) AS count FROM categories WHERE event_id != '__global__'",
      )!.count
      const totalCatDistCount = catDist.reduce((acc, d) => acc + d.count, 0)
      expect(totalCatDistCount).toBe(realCatTotal)

      const realTechTotal = client.queryOne<{ count: number }>(
        "SELECT COUNT(*) AS count FROM technologies WHERE event_id != '__global__'",
      )!.count
      const totalTechDistCount = techDist.reduce((acc, d) => acc + d.count, 0)
      expect(totalTechDistCount).toBe(realTechTotal)
    })
  })

  describe('G: Foreign-Key Integrity', () => {
    it('ensures all persisted classification relationships reference valid events', () => {
      const orphanCats = client.query<{ event_id: string }>(
        'SELECT c.event_id FROM categories c LEFT JOIN events e ON c.event_id = e.id WHERE e.id IS NULL',
      )
      expect(orphanCats).toHaveLength(0)

      const orphanTechs = client.query<{ event_id: string }>(
        'SELECT t.event_id FROM technologies t LEFT JOIN events e ON t.event_id = e.id WHERE e.id IS NULL',
      )
      expect(orphanTechs).toHaveLength(0)

      const orphanKws = client.query<{ event_id: string }>(
        'SELECT k.event_id FROM keywords k LEFT JOIN events e ON k.event_id = e.id WHERE e.id IS NULL',
      )
      expect(orphanKws).toHaveLength(0)
    })
  })
})
