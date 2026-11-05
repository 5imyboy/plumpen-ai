/**
 * Receives content reports from the app and saves them to D1.
 *
 * Saves only the fields below. It never reads or logs the sender's IP address,
 * which web/src/PrivacyPage.tsx promises. Keep the two in step.
 */

interface Env {
  DB: D1Database
  LIMITER: RateLimit
}

const CATEGORIES = ['hate', 'sexual', 'self-harm', 'violence', 'dangerous', 'other']

// Mirrors the limits in app/src/lib/report.ts.
const MAX_DESCRIPTION = 2000
const MAX_REPLY = 4000
const MAX_LABEL = 200
const MAX_BODY_BYTES = 32 * 1024

// CORS: the app's web view counts as another website, so the browser engine asks
// permission first. "*" is safe here because no cookies or logins are involved.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
}

const reply = (status: number, error?: string) =>
  new Response(error ? JSON.stringify({ error }) : null, {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })

const isText = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.length <= max

interface Report {
  category: string
  description: string
  reply: string | null
  model: string
  appVersion: string
  platform: string
}

function parse(body: unknown): Report | null {
  if (typeof body !== 'object' || body === null) return null
  const r = body as Record<string, unknown>
  const replyText = r.reply ?? null
  const valid =
    typeof r.category === 'string' &&
    CATEGORIES.includes(r.category) &&
    isText(r.description, MAX_DESCRIPTION) &&
    (replyText === null || isText(replyText, MAX_REPLY)) &&
    isText(r.model, MAX_LABEL) &&
    isText(r.appVersion, MAX_LABEL) &&
    isText(r.platform, MAX_LABEL) &&
    // A report with neither says nothing beyond the category.
    (r.description.trim() !== '' || (replyText ?? '').trim() !== '')
  if (!valid) return null
  return {
    category: r.category as string,
    description: r.description as string,
    reply: replyText as string | null,
    model: r.model as string,
    appVersion: r.appVersion as string,
    platform: r.platform as string,
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
    if (request.method !== 'POST' || new URL(request.url).pathname !== '/') {
      return reply(404, 'Not found')
    }

    const { success } = await env.LIMITER.limit({ key: 'reports' })
    if (!success) return reply(429, 'Too many reports')

    const text = await request.text()
    if (text.length > MAX_BODY_BYTES) return reply(413, 'Report too long')

    let body: unknown
    try {
      body = JSON.parse(text)
    } catch {
      return reply(400, 'Invalid report')
    }
    const report = parse(body)
    if (!report) return reply(400, 'Invalid report')

    try {
      await env.DB.prepare(
        `INSERT INTO reports (category, description, reply, model, app_version, platform)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          report.category,
          report.description,
          report.reply,
          report.model,
          report.appVersion,
          report.platform,
        )
        .run()
    } catch {
      return reply(503, 'Could not save the report')
    }
    return reply(204)
  },
} satisfies ExportedHandler<Env>
