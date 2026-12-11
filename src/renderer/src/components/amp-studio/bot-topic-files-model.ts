import { BOT_MEMORY_ARCHIVE } from '../../../../shared/bots/bot-memory-archive'
import { getDiskBaselineSignature } from '../../../../shared/file-write/disk-baseline-signature'
import { type BotHome, writeBotHomeFile } from '../settings/bots/bot-home-files'
import type { BotMemoryTopics } from '../settings/bots/use-bot-memory-topics'

export const toMemoryPath = (name: string): string => `memory/${name}`

export function normalizeTopicFileName(raw: string): string | null {
  const trimmed = raw.trim().replace(/^memory\//i, '')
  if (!trimmed || trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('..')) {
    return null
  }
  const fileName = trimmed.endsWith('.md') ? trimmed : `${trimmed}.md`
  const stem = fileName.slice(0, -3)
  if (!stem || stem.startsWith('.') || !/^[A-Za-z0-9._-]+$/.test(stem)) {
    return null
  }
  if (fileName.toLowerCase() === BOT_MEMORY_ARCHIVE.toLowerCase()) {
    return null
  }
  return fileName
}

export function listBotTopicFileNames(
  listing: BotMemoryTopics | null,
  extraTopic: string | null = null
): string[] {
  if (!listing) {
    return []
  }
  const topicSet = new Set(listing.topics)
  if (extraTopic && extraTopic !== BOT_MEMORY_ARCHIVE) {
    topicSet.add(extraTopic)
  }
  const topics = Array.from(topicSet).sort()
  return listing.archive ? [...topics, BOT_MEMORY_ARCHIVE] : topics
}

export function resolveActiveTopicSelection(
  names: readonly string[],
  requestedTopic: string | null
): string | null {
  return requestedTopic && names.includes(requestedTopic) ? requestedTopic : (names[0] ?? null)
}

export function countNonArchiveTopics(
  listing: BotMemoryTopics | null,
  extraTopic: string | null = null
): number {
  if (!listing) {
    return 0
  }
  const set = new Set(listing.topics)
  if (extraTopic && extraTopic !== BOT_MEMORY_ARCHIVE) {
    set.add(extraTopic)
  }
  return set.size
}

export async function createTopicFileOnHost(
  home: BotHome,
  fileName: string
): Promise<{ status: 'created' } | { status: 'exists' } | { status: 'error'; message?: string }> {
  try {
    const stem = fileName.slice(0, -3)
    const result = await writeBotHomeFile(home, toMemoryPath(fileName), `# ${stem}\n\n`, {
      expectedSignature: getDiskBaselineSignature(''),
      allowMissing: true
    })
    return result.ok ? { status: 'created' } : { status: 'exists' }
  } catch (err) {
    return { status: 'error', message: err instanceof Error ? err.message : undefined }
  }
}
