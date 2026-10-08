import { GitHubCollector } from '../collectors/github/github-collector'
import { CollectorPipeline } from '../collectors/collector-pipeline'
import { MemoryEventRepository } from '../storage/memory-event-repository'
import { ProcessingPipeline } from '../processing/processing-pipeline'
import { CleaningProcessor } from '../processing/cleaning-processor'
import { ClassificationProcessor } from '../processing/classification-processor'
import { AggregationProcessor } from '../processing/aggregation-processor'
import { ScoringProcessor } from '../processing/scoring/scoring-processor'
import { TopicBuilderProcessor } from '../processing/topic-builder-processor'
import { TrendProcessor } from '../processing/trend-processor'
import { RankingProcessor } from '../processing/ranking-processor'
import { createProcessingStatistics } from '../processing/processing-statistics'
import { createClassificationResult } from '../processing/classification/classification-result'
import { createAggregationResult } from '../processing/aggregation/aggregation-result'
import { createScoreResult } from '../processing/scoring/score-result'
import { createTopicResult } from '../processing/topics/topic-result'
import { createTrendResult } from '../processing/trends/trend-result'
import { createRankingResult } from '../processing/ranking/ranking-result'
import { EventSource } from '../types'
import type { ProcessingContext } from '../processing/processing-context'

export async function runManualGitHub(): Promise<ProcessingContext> {
  const token = process.env.GITHUB_TOKEN?.trim()
  if (!token) {
    console.error('Error: GITHUB_TOKEN environment variable is not set.')
    console.error('Set the token before running: export GITHUB_TOKEN="ghp_xxx" or $env:GITHUB_TOKEN="ghp_xxx"')
    process.exit(1)
  }

  console.log('--- Startup Radar Engine: Manual GitHub Run ---')
  console.log('1. Connecting to GitHub API (repository search)...')

  const repository = new MemoryEventRepository()
  const collector = new GitHubCollector({ token })
  const collectorPipeline = new CollectorPipeline(repository)

  const events = await collectorPipeline.run(collector)
  console.log(`2. Collected and normalized ${events.length} repositories into Events.`)

  const context: ProcessingContext = {
    events,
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

  const pipeline = new ProcessingPipeline()
  pipeline.register(new CleaningProcessor())
  pipeline.register(new ClassificationProcessor())
  pipeline.register(new AggregationProcessor())
  pipeline.register(new ScoringProcessor())
  pipeline.register(new TopicBuilderProcessor())
  pipeline.register(new TrendProcessor())
  pipeline.register(new RankingProcessor())

  console.log('3. Running deterministic processing pipeline...')
  const processedContext = await pipeline.run(context)

  console.log('--- Run Results ---')
  console.log(`Events Processed: ${processedContext.events.length}`)
  console.log(`Event Classifications: ${processedContext.classifications?.length ?? 0}`)
  console.log(`Derived Global Categories: ${processedContext.classification.categories.length}`)
  console.log(`Derived Global Technologies: ${processedContext.classification.technologies.length}`)
  console.log(`Topics Built: ${processedContext.topics.topics.length}`)
  console.log(`Ranked Topics: ${processedContext.ranking.rankedTopics.length}`)

  console.log('\nTop Topics:')
  for (const topic of processedContext.ranking.rankedTopics.slice(0, 5)) {
    const meta = processedContext.topics.topics.find((t) => t.id === topic.topicId)
    console.log(`- #${topic.rank} [${topic.topicId}] ${meta?.name ?? 'Unknown'} (Score: ${topic.score.toFixed(2)}, Evidence: ${meta?.evidence.length ?? 0})`)
  }

  return processedContext
}

if (require.main === module) {
  runManualGitHub().catch((err) => {
    console.error('Manual GitHub run failed:', err instanceof Error ? err.message : String(err))
    process.exit(1)
  })
}
