import type { Aggregator } from '../../interfaces'
import type { ProcessingContext } from '../processing-context'

export class CategoryAggregator implements Aggregator {
  async aggregate(context: ProcessingContext): Promise<ProcessingContext> {
    const counts: Record<string, number> = {}

    if (context.classifications && context.classifications.length > 0) {
      for (const ec of context.classifications) {
        for (const cat of ec.categories) {
          if (cat.trim() === '') continue
          counts[cat] = (counts[cat] ?? 0) + 1
        }
      }
    } else if (context.classification?.categories) {
      for (const cat of context.classification.categories) {
        if (cat.trim() === '') continue
        counts[cat] = (counts[cat] ?? 0) + 1
      }
    }

    return {
      ...context,
      aggregation: {
        ...context.aggregation,
        categoryCounts: counts,
      },
    }
  }
}
