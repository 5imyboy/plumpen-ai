import { getVersion } from '@tauri-apps/api/app'
import { isTauri } from '@tauri-apps/api/core'
import type { Message, Report } from './types'

export const REPORT_CATEGORIES = [
  { id: 'hate', label: 'Hate or harassment' },
  { id: 'sexual', label: 'Sexual content' },
  { id: 'self-harm', label: 'Self-harm' },
  { id: 'violence', label: 'Violence' },
  { id: 'dangerous', label: 'Dangerous or illegal advice' },
  { id: 'other', label: 'Something else' },
]

// Mirrors the limits in worker/src/index.ts.
export const MAX_DESCRIPTION = 2000
const MAX_REPLY = 4000

/** The text of a reply: the visible answer, or the thinking if there is no answer. */
export const replyText = (message: Message): string =>
  message.content.trim() || message.reasoning?.trim() || ''

/** Everything a report sends. The form tells the user what this contains. */
export function buildReport(
  message: Message,
  form: { category: string; description: string; includeReply: boolean },
  env: { appVersion: string; platform: string },
): Report {
  return {
    category: form.category,
    description: form.description.trim(),
    reply: form.includeReply ? replyText(message).slice(0, MAX_REPLY) : null,
    model: message.model ?? 'unknown',
    appVersion: env.appVersion,
    platform: env.platform,
  }
}

export async function appInfo(): Promise<{ appVersion: string; platform: string }> {
  return {
    appVersion: isTauri() ? await getVersion() : 'browser',
    platform: import.meta.env.TAURI_ENV_PLATFORM ?? 'browser',
  }
}
