import type { Aggregator } from '../../interfaces'
import type { ProcessingContext } from '../processing-context'

export class TechnologyAggregator implements Aggregator {
  async aggregate(context: ProcessingContext): Promise<ProcessingContext> {
    const counts: Record<string, number> = {}

    if (context.classifications && context.classifications.length > 0) {
      for (const ec of context.classifications) {
        for (const tech of ec.technologies) {
          if (tech.trim() === '') continue
          counts[tech] = (counts[tech] ?? 0) + 1
        }
      }
    } else if (context.classification?.technologies) {
      for (const tech of context.classification.technologies) {
        if (tech.trim() === '') continue
        counts[tech] = (counts[tech] ?? 0) + 1
      }
    }

    return {
      ...context,
      aggregation: {
        ...context.aggregation,
        technologyCounts: counts,
      },
    }
  }
}
