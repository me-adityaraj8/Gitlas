/** Shapes of the JSON the API returns. They mirror backend/app/schemas.py. */

export type Health = {
  status: 'ok' | 'degraded'
  database: 'up' | 'down'
  semantic_search: boolean
  assistant: boolean
}
