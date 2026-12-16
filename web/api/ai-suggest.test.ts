import { afterEach, describe, expect, it, vi } from 'vitest'
import handler from './ai-suggest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('AI suggestion endpoint', () => {
  it('returns only validated model output and keeps the key on the server', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'server-only-key')
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.example')
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'redis-token')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json([{ result: [1, 900] }]))
      .mockResolvedValueOnce(Response.json({
        candidates: [{ content: { parts: [{ text: JSON.stringify({
          events: [{ type: 'Shot', timeSeconds: 28.5, confidence: 0.62, outcome: 'Possible point' }],
        }) }] } }],
        usageMetadata: { promptTokenCount: 12050, candidatesTokenCount: 84 },
      }))
    vi.stubGlobal('fetch', fetchMock)

    const response = await handler.fetch(new Request('https://demo.example/api/ai-suggest', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://demo.example',
        'x-forwarded-for': '203.0.113.5',
      },
      body: JSON.stringify({ videoBase64: btoa('video bytes'), mimeType: 'video/mp4', durationSeconds: 45.8 }),
    }))

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      events: [{ type: 'Shot', timeSeconds: 28.5, time: '00:28', confidence: 0.62, outcome: 'Possible point' }],
      usage: { inputTokens: 12050, outputTokens: 84 },
    })
    const modelRequest = fetchMock.mock.calls[1]?.[1] as RequestInit
    expect(new Headers(modelRequest.headers).get('x-goog-api-key')).toBe('server-only-key')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('blocks a request after the configured per-IP limit', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'server-only-key')
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.example')
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'redis-token')
    const fetchMock = vi.fn().mockResolvedValueOnce(Response.json([{ result: [4, 420] }]))
    vi.stubGlobal('fetch', fetchMock)

    const response = await handler.fetch(new Request('https://demo.example/api/ai-suggest', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.5' },
      body: '{}',
    }))

    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('420')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('fails closed if the shared rate limiter is not configured', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'server-only-key')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const response = await handler.fetch(new Request('https://demo.example/api/ai-suggest', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.5' },
      body: '{}',
    }))

    expect(response.status).toBe(503)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects invalid model output without returning suggested events', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'server-only-key')
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.example')
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'redis-token')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json([{ result: [1, 900] }]))
      .mockResolvedValueOnce(Response.json({
        candidates: [{ content: { parts: [{ text: JSON.stringify({
          events: [{ type: 'Shot', timeSeconds: 12, confidence: 1.5, outcome: 'Point' }],
        }) }] } }],
      }))
    vi.stubGlobal('fetch', fetchMock)

    const response = await handler.fetch(new Request('https://demo.example/api/ai-suggest', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.5' },
      body: JSON.stringify({ videoBase64: btoa('video bytes'), mimeType: 'video/mp4', durationSeconds: 45.8 }),
    }))

    expect(response.status).toBe(502)
    expect(await response.json()).toMatchObject({ error: 'Gemini returned invalid event data. No suggestions were added.' })
  })
})
