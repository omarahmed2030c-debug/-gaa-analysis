import type { EventType } from './events'

export interface AISuggestion {
  type: EventType
  timeSeconds: number
  confidence: number
  outcome: string
}

const eventTypes = new Set<EventType>(['Kickout', 'Shot', 'Turnover', 'Free', 'Break'])

export async function readAIResponse(response: Response): Promise<unknown> {
  const body = await response.text()
  try {
    return JSON.parse(body)
  } catch {
    if (response.ok) throw new Error('The AI service returned an unreadable response.')

    const errorCode = response.headers.get('x-vercel-error')
    const requestId = response.headers.get('x-vercel-id')
    const details = errorCode ? ` (${errorCode})` : ''
    const reference = requestId ? ` Reference: ${requestId}.` : ''
    throw new Error(`AI service failed with HTTP ${response.status}${details}.${reference}`)
  }
}

export function parseAISuggestions(value: unknown, durationSeconds: number): AISuggestion[] {
  if (!value || typeof value !== 'object' || !Array.isArray((value as Record<string, unknown>).events)) {
    throw new Error('The model response did not contain an events list.')
  }

  const events = (value as { events: unknown[] }).events
  if (events.length > 30) throw new Error('The model returned too many event suggestions.')

  return events.map((item) => {
    if (!item || typeof item !== 'object') throw new Error('The model returned an invalid event.')
    const event = item as Record<string, unknown>
    if (typeof event.type !== 'string' || !eventTypes.has(event.type as EventType)) {
      throw new Error('The model returned an unsupported event type.')
    }
    if (typeof event.timeSeconds !== 'number' || !Number.isFinite(event.timeSeconds)
      || event.timeSeconds < 0 || event.timeSeconds > durationSeconds) {
      throw new Error('The model returned a timestamp outside the video.')
    }
    if (typeof event.confidence !== 'number' || !Number.isFinite(event.confidence)
      || event.confidence < 0 || event.confidence > 1) {
      throw new Error('The model returned an invalid confidence score.')
    }
    if (typeof event.outcome !== 'string' || !event.outcome.trim() || event.outcome.length > 160) {
      throw new Error('The model returned an invalid event description.')
    }

    return {
      type: event.type as EventType,
      timeSeconds: event.timeSeconds,
      confidence: event.confidence,
      outcome: event.outcome.trim(),
    }
  })
}

export function formatSuggestionTime(seconds: number): string {
  const wholeSeconds = Math.floor(seconds)
  return `${String(Math.floor(wholeSeconds / 60)).padStart(2, '0')}:${String(wholeSeconds % 60).padStart(2, '0')}`
}
