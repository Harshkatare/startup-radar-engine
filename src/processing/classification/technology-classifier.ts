import type { Classifier } from '../../interfaces'
import type { ProcessingContext } from '../processing-context'
import type { EventClassification } from './classification-result'
import { createClassificationResult } from './classification-result'

const TECHNOLOGY_KEYWORDS: Record<string, string[]> = {
  React: ['react', 'reactjs', 'react.js'],
  'Next.js': ['nextjs', 'next.js', 'next js'],
  'Node.js': ['nodejs', 'node.js', 'node js'],
  TypeScript: ['typescript', 'ts'],
  Python: ['python'],
  Go: ['golang', 'go '],
  Rust: ['rust'],
  Docker: ['docker'],
  Kubernetes: ['kubernetes', 'k8s'],
  PostgreSQL: ['postgresql', 'postgres'],
  Redis: ['redis'],
  MongoDB: ['mongodb', 'mongo'],
}

function textContainsTechnology(text: string, keywords: string[]): boolean {
  const lower = text.toLowerCase()
  return keywords.some((kw) => lower.includes(kw))
}

export class TechnologyClassifier implements Classifier {
  async classify(context: ProcessingContext): Promise<ProcessingContext> {
    const existingMap = new Map<string, EventClassification>(
      (context.classifications ?? []).map((c) => [c.eventId, c]),
    )

    const updatedClassifications: EventClassification[] = context.events.map((event) => {
      const existing = existingMap.get(event.id) ?? {
        eventId: event.id,
        categories: [],
        technologies: [],
        keywords: [],
      }

      const matched = new Set<string>()
      const haystack = `${event.title} ${event.content}`.toLowerCase()

      for (const [tech, keywords] of Object.entries(TECHNOLOGY_KEYWORDS)) {
        if (textContainsTechnology(haystack, keywords)) {
          matched.add(tech)
        }
      }

      const technologies = Array.from(matched).sort()

      return {
        ...existing,
        technologies,
      }
    })

    const existingGlobal = context.classification ?? createClassificationResult()
    const globalTechnologies = Array.from(
      new Set(updatedClassifications.flatMap((c) => c.technologies)),
    ).sort()

    return {
      ...context,
      classifications: updatedClassifications,
      classification: {
        ...existingGlobal,
        technologies: globalTechnologies,
      },
    }
  }
}
