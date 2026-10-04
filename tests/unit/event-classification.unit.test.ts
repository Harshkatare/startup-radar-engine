import { describe, it, expect } from 'vitest'
import { CategoryClassifier } from '../../src/processing/classification/category-classifier'
import { TechnologyClassifier } from '../../src/processing/classification/technology-classifier'
import { KeywordExtractor } from '../../src/processing/classification/keyword-extractor'
import { ClassificationProcessor } from '../../src/processing/classification-processor'
import { CategoryAggregator } from '../../src/processing/aggregation/category-aggregator'
import { TechnologyAggregator } from '../../src/processing/aggregation/technology-aggregator'
import { KeywordAggregator } from '../../src/processing/aggregation/keyword-aggregator'
import { DeterministicTopicBuilder } from '../../src/processing/topics/deterministic-topic-builder'
import { deriveGlobalClassification } from '../../src/processing/classification/classification-result'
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

function makeEvent(id: string, title: string, content: string = ''): Event {
  return {
    id,
    source: EventSource.GITHUB,
    externalId: `ext-${id}`,
    title,
    content,
    metadata: {},
    createdAt: new Date('2026-06-01T00:00:00.000Z'),
  }
}

function makeContext(events: Event[]): ProcessingContext {
  return {
    events,
    source: EventSource.GITHUB,
    startedAt: new Date('2026-06-01T00:00:00.000Z'),
    statistics: createProcessingStatistics(),
    classifications: [],
    classification: createClassificationResult(),
    aggregation: createAggregationResult(),
    score: createScoreResult(),
    topics: createTopicResult(),
    trends: createTrendResult(),
    ranking: createRankingResult(),
  }
}

describe('Event-Level Classification Unit Tests', () => {
  describe('A & B: Event Classification Isolation & Multiple Signals', () => {
    it('assigns specific classifications to each event without cross-event leakage', async () => {
      const eventA = makeEvent(
        'evt-a',
        'New AI coding assistant launched with Python',
        'Large language model chatbot CLI for developers',
      )
      const eventB = makeEvent(
        'evt-b',
        'Postgres database backup tool in Rust',
        'High performance SQL disk engine',
      )

      const processor = new ClassificationProcessor()
      const result = await processor.process(makeContext([eventA, eventB]))

      expect(result.classifications).toBeDefined()
      expect(result.classifications).toHaveLength(2)

      const classA = result.classifications!.find((c) => c.eventId === 'evt-a')!
      const classB = result.classifications!.find((c) => c.eventId === 'evt-b')!

      // Event A should have AI & Developer Tools, Python, and AI-related keywords
      expect(classA.categories).toContain('AI')
      expect(classA.categories).toContain('Developer Tools')
      expect(classA.categories).not.toContain('Data')
      expect(classA.technologies).toContain('Python')
      expect(classA.technologies).not.toContain('Rust')
      expect(classA.technologies).not.toContain('PostgreSQL')

      // Event B should have Data, Rust, PostgreSQL
      expect(classB.categories).toContain('Data')
      expect(classB.categories).not.toContain('AI')
      expect(classB.technologies).toContain('Rust')
      expect(classB.technologies).toContain('PostgreSQL')
      expect(classB.technologies).not.toContain('Python')
    })

    it('captures multiple categories, technologies, and keywords for a single event', async () => {
      const event = makeEvent(
        'evt-multi',
        'Deploying AI fintech models on AWS with Docker and Kubernetes',
        'Container orchestration for payment processing and machine learning pipelines in Go and TypeScript',
      )

      const processor = new ClassificationProcessor()
      const result = await processor.process(makeContext([event]))

      const ec = result.classifications![0]
      expect(ec.categories).toContain('AI')
      expect(ec.categories).toContain('FinTech')
      expect(ec.categories).toContain('Cloud')
      expect(ec.categories).toContain('DevOps')

      expect(ec.technologies).toContain('Docker')
      expect(ec.technologies).toContain('Kubernetes')
      expect(ec.technologies).toContain('Go')
      expect(ec.technologies).toContain('TypeScript')

      expect(ec.keywords.length).toBeGreaterThan(5)
    })
  })

  describe('C: Empty Classification', () => {
    it('leaves classifications empty when an event contains no matching signals', async () => {
      const silentEvent = makeEvent(
        'evt-silent',
        'A quick brown fox jumps over the lazy dog',
        'Nothing related to tech signals here at all',
      )
      const aiEvent = makeEvent('evt-ai', 'AI agents in Python', 'Large language models')

      const processor = new ClassificationProcessor()
      const result = await processor.process(makeContext([silentEvent, aiEvent]))

      const silentClass = result.classifications!.find((c) => c.eventId === 'evt-silent')!
      expect(silentClass.categories).toEqual([])
      expect(silentClass.technologies).toEqual([])
      // Keywords may still extract non-stop words >= 3 chars
      expect(silentClass.technologies).not.toContain('Python')

      // Silent event must NOT inherit signals from aiEvent
      expect(silentClass.categories).not.toContain('AI')
    })
  })

  describe('D: Derived Global Classification', () => {
    it('derives global classification as exact union of event classifications', async () => {
      const eventA = makeEvent('evt-1', 'AI platform with Python', 'Machine learning')
      const eventB = makeEvent('evt-2', 'Docker container in Go', 'Cloud deployment')

      const processor = new ClassificationProcessor()
      const result = await processor.process(makeContext([eventA, eventB]))

      const expected = deriveGlobalClassification(result.classifications!)
      expect(result.classification).toEqual(expected)

      expect(result.classification.categories).toContain('AI')
      expect(result.classification.categories).toContain('Cloud')
      expect(result.classification.technologies).toContain('Python')
      expect(result.classification.technologies).toContain('Docker')
      expect(result.classification.technologies).toContain('Go')
      expect(result.classification.technologies).not.toContain('Rust')
    })
  })

  describe('E: Aggregation from Event-Level Classifications', () => {
    it('aggregates counts based on event frequency rather than vocabulary presence', async () => {
      const event1 = makeEvent('e1', 'AI system with Python', 'AI agents')
      const event2 = makeEvent('e2', 'Another AI tool with Python', 'AI development')
      const event3 = makeEvent('e3', 'Third AI project with Rust', 'AI pipelines')
      const event4 = makeEvent('e4', 'Pure Rust utility', 'Systems programming')

      const processor = new ClassificationProcessor()
      let context = await processor.process(makeContext([event1, event2, event3, event4]))

      context = await new CategoryAggregator().aggregate(context)
      context = await new TechnologyAggregator().aggregate(context)
      context = await new KeywordAggregator().aggregate(context)

      // AI appears in 3 events
      expect(context.aggregation.categoryCounts['AI']).toBe(3)

      // Python appears in 2 events, Rust in 2 events
      expect(context.aggregation.technologyCounts['Python']).toBe(2)
      expect(context.aggregation.technologyCounts['Rust']).toBe(2)
    })
  })

  describe('F: Topic Generation with Event-Level Classifications', () => {
    it('attaches evidence only from events that carry the topic signals', async () => {
      const eventA = makeEvent('evt-ai-py', 'AI coding agent with Python', 'Agents')
      const eventB = makeEvent('evt-rust', 'Rust compiler update', 'Performance improvements')

      const processor = new ClassificationProcessor()
      let context = await processor.process(makeContext([eventA, eventB]))

      context = await new DeterministicTopicBuilder().build(context)

      for (const topic of context.topics.topics) {
        if (topic.technologies.includes('Python')) {
          const evidenceIds = topic.evidence.map((e) => e.eventId)
          expect(evidenceIds).toContain('evt-ai-py')
          expect(evidenceIds).not.toContain('evt-rust')
        }
      }
    })
  })
})
