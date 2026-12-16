import { createHash } from 'node:crypto'
import { formatSuggestionTime, parseAISuggestions } from '../src/lib/ai-suggestions.js'

const maxVideoBytes = 2_900_000
const maxRequestBytes = 4_000_000
const maxVideoSeconds = 60
const requestLimit = 3
const rateWindowSeconds = 15 * 60
const model = 'gemini-3.5-flash-lite'

const rateLimitScript = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then redis.call("EXPIRE", KEYS[1], ARGV[1]) end
return {count, redis.call("TTL", KEYS[1])}
`

export const config = { maxDuration: 120 }

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') return json({ error: 'Use POST for AI suggestions.' }, 405)

    const origin = request.headers.get('origin')
    if (origin && origin !== new URL(request.url).origin) {
      return json({ error: 'Cross-origin requests are not allowed.' }, 403)
    }

    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) return json({ error: 'AI suggestions are not configured: GEMINI_API_KEY is missing.' }, 503)

    let rateLimit
    try {
      rateLimit = await checkRateLimit(request.headers)
    } catch (error) {
      console.error('AI suggestion rate limiter failed:', error instanceof Error ? error.message : 'unknown error')
      return json({ error: 'AI suggestions are temporarily unavailable because rate limiting is not configured.' }, 503)
    }
    if (!rateLimit.allowed) {
      return json(
        { error: 'AI suggestion limit reached. Try again after the rate limit window resets.' },
        429,
        { 'Retry-After': String(rateLimit.retryAfterSeconds) },
      )
    }

    const contentLength = Number(request.headers.get('content-length'))
    if (Number.isFinite(contentLength) && contentLength > maxRequestBytes) {
      return json({ error: 'Video request is too large. Use an MP4 under 2.9 MB.' }, 413)
    }
    if (!request.headers.get('content-type')?.includes('application/json')) {
      return json({ error: 'Send the video as a JSON request.' }, 415)
    }

    let payload: unknown
    try {
      const body = await request.arrayBuffer()
      if (body.byteLength > maxRequestBytes) {
        return json({ error: 'Video request is too large. Use an MP4 under 2.9 MB.' }, 413)
      }
      payload = JSON.parse(new TextDecoder().decode(body))
    } catch {
      return json({ error: 'Request body must be valid JSON.' }, 400)
    }

    if (!payload || typeof payload !== 'object') return json({ error: 'Video request is missing.' }, 400)
    const input = payload as Record<string, unknown>
    if (input.mimeType !== 'video/mp4' && input.mimeType !== 'video/webm') {
      return json({ error: 'AI suggestions currently support MP4 and WebM videos only.' }, 415)
    }
    if (typeof input.videoBase64 !== 'string' || input.videoBase64.length === 0
      || input.videoBase64.length > Math.ceil(maxVideoBytes / 3) * 4) {
      return json({ error: 'Video must be no larger than 2.9 MB.' }, 413)
    }
    if (typeof input.durationSeconds !== 'number' || !Number.isFinite(input.durationSeconds)
      || input.durationSeconds <= 0 || input.durationSeconds > maxVideoSeconds) {
      return json({ error: 'AI suggestions currently support videos up to 60 seconds long.' }, 400)
    }

    const video = Buffer.from(input.videoBase64, 'base64')
    if (video.byteLength === 0 || video.byteLength > maxVideoBytes
      || video.toString('base64') !== input.videoBase64) {
      return json({ error: 'Video data is invalid or exceeds the 2.9 MB limit.' }, 400)
    }

    let modelResponse: Response
    try {
      modelResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{
            role: 'user',
            parts: [
              { text: buildPrompt(input.durationSeconds) },
              { inlineData: { mimeType: input.mimeType, data: input.videoBase64 } },
            ],
          }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 4096,
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                events: {
                  type: 'ARRAY',
                  items: {
                    type: 'OBJECT',
                    properties: {
                      type: { type: 'STRING', enum: ['Kickout', 'Shot', 'Turnover', 'Free', 'Break'] },
                      timeSeconds: { type: 'NUMBER' },
                      confidence: { type: 'NUMBER' },
                      outcome: { type: 'STRING' },
                    },
                    required: ['type', 'timeSeconds', 'confidence', 'outcome'],
                  },
                },
              },
              required: ['events'],
            },
          },
        }),
        signal: AbortSignal.timeout(105_000),
      })
    } catch (error) {
      console.error('Gemini request failed:', error instanceof Error ? error.message : 'unknown error')
      return json({ error: 'Gemini could not process this video. Please try again later.' }, 502)
    }

    if (!modelResponse.ok) {
      console.error(`Gemini returned HTTP ${modelResponse.status}.`)
      return json(
        { error: modelResponse.status === 429 ? 'Gemini is rate-limiting requests. Try again shortly.' : `Gemini returned HTTP ${modelResponse.status}.` },
        modelResponse.status === 429 ? 503 : 502,
      )
    }

    let result: unknown
    try {
      result = await modelResponse.json()
    } catch {
      return json({ error: 'Gemini returned an unreadable response.' }, 502)
    }

    try {
      const response = result as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number }
      }
      const text = response.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('')
      if (!text) return json({ error: 'Gemini returned no event analysis.' }, 502)

      const suggestions = parseAISuggestions(JSON.parse(text), input.durationSeconds)
      return Response.json({
        events: suggestions.map((event) => ({ ...event, time: formatSuggestionTime(event.timeSeconds) })),
        usage: {
          inputTokens: validTokenCount(response.usageMetadata?.promptTokenCount),
          outputTokens: validTokenCount(response.usageMetadata?.candidatesTokenCount),
        },
      })
    } catch (error) {
      console.error('Gemini response validation failed:', error instanceof Error ? error.message : 'unknown error')
      return json({ error: 'Gemini returned invalid event data. No suggestions were added.' }, 502)
    }
  },
}

function buildPrompt(durationSeconds: number) {
  return `Review this Gaelic football video, which is ${durationSeconds.toFixed(1)} seconds long. Return only clearly visible candidate events from these categories: Kickout, Shot, Turnover, Free, Break. For every candidate, provide its approximate timestamp in seconds from the start, a subjective confidence between 0 and 1, and a short outcome description. Include only events you can actually see; omit uncertain events rather than inventing them. Do not infer player identities, jersey numbers, or pitch coordinates. Use "unclear" for outcomes that cannot be observed. Timestamps must be within the video duration. Confidence is an uncalibrated model estimate, not a measured probability.`
}

async function checkRateLimit(headers: Headers): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!redisUrl || !redisToken) throw new Error('Upstash Redis environment variables are missing.')

  const forwardedFor = headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unknown'
  const addressHash = createHash('sha256').update(forwardedFor).digest('hex')
  const response = await fetch(`${redisUrl.replace(/\/+$/, '')}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${redisToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify([['EVAL', rateLimitScript, '1', `ai-suggest:${addressHash}`, String(rateWindowSeconds)]]),
  })
  if (!response.ok) throw new Error(`Upstash returned HTTP ${response.status}.`)

  const results: unknown = await response.json()
  if (!Array.isArray(results) || !results[0] || typeof results[0] !== 'object') {
    throw new Error('Upstash returned an invalid rate-limit response.')
  }
  const result = (results[0] as { result?: unknown; error?: string })
  if (result.error || !Array.isArray(result.result)) throw new Error(result.error || 'Upstash rate-limit response is malformed.')
  const [count, ttl] = result.result
  if (typeof count !== 'number' || typeof ttl !== 'number') throw new Error('Upstash rate-limit values are invalid.')

  return { allowed: count <= requestLimit, retryAfterSeconds: Math.max(1, ttl) }
}

function validTokenCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
}

function json(body: unknown, status: number, headers: HeadersInit = {}): Response {
  return Response.json(body, { status, headers })
}
