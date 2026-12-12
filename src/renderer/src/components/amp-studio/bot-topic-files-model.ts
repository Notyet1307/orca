import type { useTranslate } from '@/i18n/use-translate'
import { BOT_MEMORY_ARCHIVE } from '../../../../shared/bots/bot-memory-archive'
import { getDiskBaselineSignature } from '../../../../shared/file-write/disk-baseline-signature'
import { type BotHome, createBotHomeFile, writeBotHomeFile } from '../settings/bots/bot-home-files'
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

const ALREADY_EXISTS_PATTERN = /\bEEXIST\b|already exists/i

function isAlreadyExistsError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false
  }
  const code = 'code' in error ? error.code : undefined
  return code === 'EEXIST' || ALREADY_EXISTS_PATTERN.test(error.message)
}

export type MemorySectionTab = 'memory' | 'soul' | 'topics'

export function buildDistillDraft(
  section: MemorySectionTab,
  selectedTopic: string | null,
  t: ReturnType<typeof useTranslate>
): string {
  if (section === 'soul') {
    return t(
      'ampStudio.memory.distillSoulDraft',
      'Distill the standing role rules or workflow boundaries agreed in this topic into SOUL.md, and briefly summarize what changed.'
    )
  }
  if (section === 'topics' && selectedTopic) {
    return t(
      'ampStudio.memory.distillTopicFileDraft',
      'Distill the conclusions from this topic into memory/{{file}}, and briefly summarize what changed.',
      { file: selectedTopic }
    )
  }
  return t(
    'ampStudio.memory.distillMemoryDraft',
    'Distill the key decisions and reusable facts from this topic into MEMORY.md (or a dedicated memory/<topic>.md file), and briefly summarize what changed.'
  )
}

export async function createTopicFileOnHost(
  home: BotHome,
  fileName: string
): Promise<{ status: 'created' } | { status: 'exists' } | { status: 'error'; message?: string }> {
  const relativePath = toMemoryPath(fileName)
  try {
    await createBotHomeFile(home, relativePath)
  } catch (err) {
    if (isAlreadyExistsError(err)) {
      return { status: 'exists' }
    }
    return { status: 'error', message: err instanceof Error ? err.message : undefined }
  }
  try {
    const stem = fileName.slice(0, -3)
    const result = await writeBotHomeFile(home, relativePath, `# ${stem}\n\n`, {
      expectedSignature: getDiskBaselineSignature('')
    })
    return result.ok || result.diskConflict === 'changed'
      ? { status: 'created' }
      : { status: 'error' }
  } catch (err) {
    return { status: 'error', message: err instanceof Error ? err.message : undefined }
  }
}
