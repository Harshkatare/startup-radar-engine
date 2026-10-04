import type { Event } from '../types'
import type { StartupQuery, QueryResult, QueryService, SortBy, SortOrder } from '../interfaces/query-service'
import { SQLiteClient } from '../storage/sqlite/sqlite-client'

const SORT_COLUMNS: Record<string, string> = {
  createdAt: 'e.created_at',
  publishedAt: 'e.created_at',
}

const VALID_SORT_FIELDS = new Set(['createdAt', 'publishedAt'])

interface EventRow {
  id: string
  source: string
  external_id: string
  title: string
  content: string
  metadata: string
  created_at: string
}

export class SQLiteQueryService implements QueryService {
  constructor(private readonly client: SQLiteClient) {}

  async findById(id: string): Promise<Event | null> {
    const row = this.client.queryOne<EventRow>('SELECT * FROM events WHERE id = ?', [id])
    return row ? mapEventRow(row) : null
  }

  async findEvents(query: StartupQuery): Promise<QueryResult<Event>> {
    const limit = query.limit ?? 50
    const offset = query.offset ?? 0

    const { clauses, params } = buildWhereClauses(query)
    const joins = buildJoins(query)
    const ordering = buildOrderBy(query.sortBy, query.sortOrder)

    const countSql = `SELECT COUNT(DISTINCT e.id) AS total FROM events e${joins}${clauses}`
    const countRow = this.client.queryOne<{ total: number }>(countSql, params)

    const dataSql = `SELECT DISTINCT e.id, e.source, e.external_id, e.title, e.content, e.metadata, e.created_at FROM events e${joins}${clauses}${ordering} LIMIT ? OFFSET ?`
    const rows = this.client.query<EventRow>(dataSql, [...params, limit, offset])

    return {
      items: rows.map(mapEventRow),
      total: countRow?.total ?? 0,
      limit,
      offset,
      hasNext: countRow !== undefined && countRow.total > offset + limit,
      hasPrevious: offset > 0,
    }
  }
}

function buildJoins(query: StartupQuery): string {
  const parts: string[] = []

  if (query.categories && query.categories.length > 0) {
    parts.push("INNER JOIN categories c ON c.event_id = e.id AND c.event_id != '__global__'")
  }
  if (query.technologies && query.technologies.length > 0) {
    parts.push("INNER JOIN technologies t ON t.event_id = e.id AND t.event_id != '__global__'")
  }
  if (query.keywords && query.keywords.length > 0) {
    parts.push("INNER JOIN keywords k ON k.event_id = e.id AND k.event_id != '__global__'")
  }

  return parts.length > 0 ? ' ' + parts.join(' ') : ''
}

function buildWhereClauses(query: StartupQuery): { clauses: string; params: unknown[] } {
  const conditions: string[] = []
  const params: unknown[] = []

  if (query.source) {
    conditions.push('e.source = ?')
    params.push(query.source)
  }

  if (query.categories && query.categories.length > 0) {
    const placeholders = query.categories.map(() => '?').join(', ')
    conditions.push(`c.category IN (${placeholders})`)
    params.push(...query.categories)
  }

  if (query.technologies && query.technologies.length > 0) {
    const placeholders = query.technologies.map(() => '?').join(', ')
    conditions.push(`t.technology IN (${placeholders})`)
    params.push(...query.technologies)
  }

  if (query.keywords && query.keywords.length > 0) {
    const placeholders = query.keywords.map(() => '?').join(', ')
    conditions.push(`k.keyword IN (${placeholders})`)
    params.push(...query.keywords)
  }

  if (query.fromDate) {
    conditions.push('e.created_at >= ?')
    params.push(query.fromDate.toISOString())
  }

  if (query.toDate) {
    conditions.push('e.created_at <= ?')
    params.push(query.toDate.toISOString())
  }

  return {
    clauses: conditions.length > 0 ? ' WHERE ' + conditions.join(' AND ') : '',
    params,
  }
}

function buildOrderBy(sortBy?: SortBy, sortOrder?: SortOrder): string {
  if (!sortBy || !VALID_SORT_FIELDS.has(sortBy)) {
    return ' ORDER BY e.created_at DESC'
  }

  const column = SORT_COLUMNS[sortBy]
  const order = sortOrder === 'asc' ? 'ASC' : 'DESC'

  return ` ORDER BY ${column} ${order}`
}

function mapEventRow(row: EventRow): Event {
  return {
    id: row.id,
    source: row.source,
    externalId: row.external_id,
    title: row.title,
    content: row.content,
    metadata: JSON.parse(row.metadata),
    createdAt: new Date(row.created_at),
  }
}
