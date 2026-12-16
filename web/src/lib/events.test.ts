import { afterEach, describe, expect, it, vi } from 'vitest'
import { eventsToCsv, formatEventTime, getInitialEvents, getStoredEvents } from './events'

const storage = new Map<string, string>()

function installLocalStorage() {
  storage.clear()
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  storage.clear()
})

describe('event exports and timestamps', () => {
  it('formats valid minute-second values and rejects invalid timestamps', () => {
    expect(formatEventTime('02:18')).toBe(138)
    expect(formatEventTime('102:59')).toBe(6179)
    expect(formatEventTime('2:60')).toBeNull()
    expect(formatEventTime('no time')).toBeNull()
  })

  it('exports source labels and quotes values safely in CSV', () => {
    const event = getInitialEvents()[0]
    event.player = 'Player "01"'
    const csv = eventsToCsv([event])
    expect(csv).toContain('"source"')
    expect(csv).toContain('"manual"')
    expect(csv).toContain('"Player ""01"""')
    expect(csv).toContain('"confidence"')
    expect(csv).toContain(',"",')
    expect(csv.split('\r\n')).toHaveLength(2)
  })

  it('starts with manually tagged clip events and no invented confidence values', () => {
    const events = getInitialEvents()
    expect(events).toHaveLength(3)
    expect(events.every((event) => event.source === 'manual' && event.confidence === null)).toBe(true)
    expect(events.map((event) => event.time)).toEqual(['00:13', '00:18', '00:28'])
  })

  it('exports unknown AI pitch coordinates as blank rather than inventing locations', () => {
    const event = {
      ...getInitialEvents()[0],
      x: null,
      y: null,
      source: 'ai_experimental' as const,
      confidence: 0.4,
    }

    expect(eventsToCsv([event])).toContain('"ai_experimental","0.4","",""')
  })

  it('replaces untouched legacy seeds while preserving edited and user-created events', () => {
    installLocalStorage()
    const initial = getInitialEvents()[0]
    const legacy = [
      { id: 'sample-1', type: 'Kickout', time: '02:18', timeSeconds: 138, player: 'Player 01', team: 'Home', outcome: 'Won by Home', status: 'needs_review', source: 'sample', confidence: null, x: 54, y: 29 },
      { ...initial, id: 'sample-2', source: 'sample' as const, type: 'Turnover' as const, outcome: 'Edited by analyst' },
      { ...initial, id: 'analyst-added', outcome: 'Manually entered by analyst' },
    ]
    storage.set('gaa-demo-events', JSON.stringify(legacy))

    const migrated = getStoredEvents()

    expect(migrated.map((event) => event.id)).toEqual([
      'manual-clip-break-13',
      'manual-clip-break-18',
      'manual-clip-shot-28',
      'sample-2',
      'analyst-added',
    ])
    expect(storage.has('gaa-demo-events-v2')).toBe(true)
  })
})
