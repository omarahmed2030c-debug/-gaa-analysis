export type EventType = 'Kickout' | 'Shot' | 'Turnover' | 'Free' | 'Break'
export type EventSource = 'manual' | 'ai_experimental' | 'sample'
export type EventStatus = 'needs_review' | 'confirmed'

export interface MatchEvent {
  id: string
  type: EventType
  time: string
  timeSeconds: number
  player: string
  team: 'Home' | 'Away'
  outcome: string
  status: EventStatus
  source: EventSource
  confidence: number | null
  x: number
  y: number
}

const sampleEvents: MatchEvent[] = [
  { id: 'sample-1', type: 'Kickout', time: '02:18', timeSeconds: 138, player: 'Player 01', team: 'Home', outcome: 'Won by Home', status: 'needs_review', source: 'sample', confidence: null, x: 54, y: 29 },
  { id: 'sample-2', type: 'Turnover', time: '04:42', timeSeconds: 282, player: 'Player 07', team: 'Away', outcome: 'Away possession', status: 'needs_review', source: 'sample', confidence: null, x: 63, y: 57 },
  { id: 'sample-3', type: 'Shot', time: '06:09', timeSeconds: 369, player: 'Player 11', team: 'Home', outcome: 'Point', status: 'confirmed', source: 'sample', confidence: null, x: 78, y: 40 },
  { id: 'sample-4', type: 'Free', time: '08:31', timeSeconds: 511, player: 'Player 09', team: 'Home', outcome: 'Free awarded', status: 'needs_review', source: 'sample', confidence: null, x: 68, y: 49 },
  { id: 'sample-5', type: 'Break', time: '12:05', timeSeconds: 725, player: 'Player 03', team: 'Away', outcome: 'Away possession', status: 'confirmed', source: 'sample', confidence: null, x: 42, y: 61 },
  { id: 'sample-6', type: 'Kickout', time: '15:22', timeSeconds: 922, player: 'Player 01', team: 'Home', outcome: 'Lost possession', status: 'needs_review', source: 'sample', confidence: null, x: 48, y: 34 },
  { id: 'sample-7', type: 'Shot', time: '18:46', timeSeconds: 1126, player: 'Player 14', team: 'Away', outcome: 'Wide', status: 'confirmed', source: 'sample', confidence: null, x: 72, y: 72 },
  { id: 'sample-8', type: 'Kickout', time: '21:10', timeSeconds: 1270, player: 'Player 01', team: 'Home', outcome: 'Won by Home', status: 'needs_review', source: 'sample', confidence: null, x: 57, y: 66 },
]

const validTypes = new Set<EventType>(['Kickout', 'Shot', 'Turnover', 'Free', 'Break'])
const validSources = new Set<EventSource>(['manual', 'ai_experimental', 'sample'])
const validStatuses = new Set<EventStatus>(['needs_review', 'confirmed'])

export function getInitialEvents(): MatchEvent[] {
  return sampleEvents.map((event) => ({ ...event }))
}

export function getStoredEvents(): MatchEvent[] {
  try {
    const stored = window.localStorage.getItem('gaa-demo-events')
    if (!stored) return getInitialEvents()
    const parsed: unknown = JSON.parse(stored)
    if (!Array.isArray(parsed) || !parsed.every(isMatchEvent)) {
      window.localStorage.removeItem('gaa-demo-events')
      return getInitialEvents()
    }
    return parsed
  } catch {
    return getInitialEvents()
  }
}

export function isMatchEvent(value: unknown): value is MatchEvent {
  if (!value || typeof value !== 'object') return false
  const event = value as Record<string, unknown>
  return typeof event.id === 'string'
    && typeof event.type === 'string' && validTypes.has(event.type as EventType)
    && typeof event.time === 'string'
    && typeof event.timeSeconds === 'number' && Number.isFinite(event.timeSeconds)
    && typeof event.player === 'string'
    && (event.team === 'Home' || event.team === 'Away')
    && typeof event.outcome === 'string'
    && typeof event.status === 'string' && validStatuses.has(event.status as EventStatus)
    && typeof event.source === 'string' && validSources.has(event.source as EventSource)
    && (event.confidence === null || (typeof event.confidence === 'number' && Number.isFinite(event.confidence) && event.confidence >= 0 && event.confidence <= 1))
    && typeof event.x === 'number' && Number.isFinite(event.x) && event.x >= 0 && event.x <= 100
    && typeof event.y === 'number' && Number.isFinite(event.y) && event.y >= 0 && event.y <= 100
}

export function formatEventTime(value: string): number | null {
  const match = /^(\d{1,3}):([0-5]\d)$/.exec(value.trim())
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

function escapeCsv(value: string): string {
  return `"${value.replaceAll('"', '""')}"`
}

export function eventsToCsv(events: MatchEvent[]): string {
  const header = ['id', 'type', 'time', 'player', 'team', 'outcome', 'status', 'source', 'confidence', 'pitch_x', 'pitch_y']
  const rows = events.map((event) => [
    event.id,
    event.type,
    event.time,
    event.player,
    event.team,
    event.outcome,
    event.status,
    event.source,
    event.confidence === null ? '' : String(event.confidence),
    String(event.x),
    String(event.y),
  ])
  return [header, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n')
}

function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function downloadCsv(events: MatchEvent[]) {
  downloadFile('gaa-demo-events.csv', eventsToCsv(events), 'text/csv;charset=utf-8')
}

export function downloadJson(events: MatchEvent[]) {
  downloadFile('gaa-demo-events.json', `${JSON.stringify(events, null, 2)}\n`, 'application/json')
}
