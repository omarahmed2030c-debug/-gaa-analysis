import { describe, expect, it } from 'vitest'
import { eventsToCsv, formatEventTime, getInitialEvents } from './events'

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
    expect(csv).toContain('"sample"')
    expect(csv).toContain('"Player ""01"""')
    expect(csv).toContain('"confidence"')
    expect(csv).toContain(',"",')
    expect(csv.split('\r\n')).toHaveLength(2)
  })
})
