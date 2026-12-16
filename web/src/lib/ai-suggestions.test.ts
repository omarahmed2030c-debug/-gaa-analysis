import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatSuggestionTime, parseAISuggestions, readAIResponse } from './ai-suggestions'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('AI suggestion response validation', () => {
  it('accepts valid suggestions and formats their timestamps', () => {
    const suggestions = parseAISuggestions({
      events: [{ type: 'Shot', timeSeconds: 28.7, confidence: 0.63, outcome: 'Possible point' }],
    }, 45.8)

    expect(suggestions).toEqual([{ type: 'Shot', timeSeconds: 28.7, confidence: 0.63, outcome: 'Possible point' }])
    expect(formatSuggestionTime(suggestions[0].timeSeconds)).toBe('00:28')
  })

  it('rejects invented-looking invalid confidence values and out-of-video timestamps', () => {
    expect(() => parseAISuggestions({
      events: [{ type: 'Kickout', timeSeconds: 8, confidence: 1.2, outcome: 'Won' }],
    }, 45.8)).toThrow('invalid confidence')
    expect(() => parseAISuggestions({
      events: [{ type: 'Shot', timeSeconds: 46, confidence: 0.5, outcome: 'Point' }],
    }, 45.8)).toThrow('outside the video')
  })

  it('shows Vercel failure status and request ID for non-JSON responses', async () => {
    const response = new Response('A server error has occurred', {
      status: 500,
      headers: {
        'x-vercel-error': 'FUNCTION_INVOCATION_FAILED',
        'x-vercel-id': 'cdg1::example',
      },
    })

    await expect(readAIResponse(response)).rejects.toThrow(
      'AI service failed with HTTP 500 (FUNCTION_INVOCATION_FAILED). Reference: cdg1::example.',
    )
  })
})
