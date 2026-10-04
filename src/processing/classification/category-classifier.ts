import type { Classifier } from '../../interfaces'
import type { ProcessingContext } from '../processing-context'
import type { EventClassification } from './classification-result'
import { createClassificationResult } from './classification-result'

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  AI: ['ai', 'artificial intelligence', 'machine learning', 'deep learning', 'nlp', 'llm', 'chatbot', 'gpt', 'neural', 'computer vision', 'transformer', 'language model', 'rag'],
  'Developer Tools': ['developer tools', 'ide', 'compiler', 'sdk', 'api', 'framework', 'library', 'cli', 'devtools', 'debugger', 'linter', 'package manager'],
  DevOps: ['devops', 'ci/cd', 'pipeline', 'deployment', 'container', 'orchestration', 'monitoring', 'kubernetes', 'docker', 'terraform', 'ansible', 'jenkins', 'github actions'],
  Security: ['security', 'cybersecurity', 'encryption', 'authentication', 'vulnerability', 'firewall', 'malware', 'zero trust', 'penetration', 'compliance'],
  Data: ['data', 'database', 'analytics', 'big data', 'etl', 'data pipeline', 'data warehouse', 'data lake', 'sql', 'nosql', 'visualization'],
  Cloud: ['cloud', 'aws', 'azure', 'gcp', 'serverless', 'lambda', 'cloud native', 'multi-cloud', 'edge computing'],
  FinTech: ['fintech', 'payment', 'banking', 'blockchain', 'crypto', 'finance', 'trading', 'insurtech', 'defi', 'digital wallet'],
  HealthTech: ['healthtech', 'healthcare', 'medical', 'biotech', 'health', 'clinical', 'telemedicine', 'digital health', 'medtech', 'patient'],
}

function textContainsKeyword(text: string, keyword: string): boolean {
  return text.toLowerCase().includes(keyword)
}

export class CategoryClassifier implements Classifier {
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

      const matched: string[] = []
      const haystack = `${event.title} ${event.content}`.toLowerCase()

      for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
        if (keywords.some((kw) => textContainsKeyword(haystack, kw))) {
          matched.push(category)
        }
      }

      matched.sort()

      return {
        ...existing,
        categories: matched,
      }
    })

    const existingGlobal = context.classification ?? createClassificationResult()
    const globalCategories = Array.from(
      new Set(updatedClassifications.flatMap((c) => c.categories)),
    ).sort()

    return {
      ...context,
      classifications: updatedClassifications,
      classification: {
        ...existingGlobal,
        categories: globalCategories,
      },
    }
  }
}
