export interface EventClassification {
  eventId: string
  categories: string[]
  technologies: string[]
  keywords: string[]
}

export function createEventClassification(eventId: string): EventClassification {
  return {
    eventId,
    categories: [],
    technologies: [],
    keywords: [],
  }
}

export interface ClassificationResult {
  categories: string[]
  keywords: string[]
  technologies: string[]
}

export function createClassificationResult(): ClassificationResult {
  return {
    categories: [],
    keywords: [],
    technologies: [],
  }
}

export function deriveGlobalClassification(
  classifications: EventClassification[],
): ClassificationResult {
  const categories = new Set<string>()
  const technologies = new Set<string>()
  const keywords = new Set<string>()

  for (const c of classifications) {
    for (const cat of c.categories) categories.add(cat)
    for (const tech of c.technologies) technologies.add(tech)
    for (const kw of c.keywords) keywords.add(kw)
  }

  return {
    categories: Array.from(categories).sort(),
    technologies: Array.from(technologies).sort(),
    keywords: Array.from(keywords).sort(),
  }
}
