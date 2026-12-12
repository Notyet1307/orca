import { openBotHome } from '@/lib/bot-catalog'
import { useAppStore } from '@/store'
import type { Bot } from '../../../../shared/bot-types'
import {
  canonicalExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'

export type AmpMemoryFocusTarget = {
  botId?: string | null
  botHostId?: ExecutionHostId | null
  section: 'memory' | 'soul' | 'topics'
  topicFile?: string | null
  memorySubTab?: 'facts' | 'history'
  revision: number
}

export type AmpMemoryFocusOptions = {
  topicFile?: string | null
  botId?: string | null
  botHostId?: ExecutionHostId | null
  memorySubTab?: 'facts' | 'history'
}

let latestTarget: AmpMemoryFocusTarget | null = null
let nextRevision = 1
const listeners = new Set<(target: AmpMemoryFocusTarget) => void>()

export function matchesAmpMemoryFocusTarget(
  target: AmpMemoryFocusTarget | null,
  botId: string,
  botHostId: ExecutionHostId | null | undefined
): target is AmpMemoryFocusTarget {
  return (
    target !== null &&
    (!target.botId || target.botId === botId) &&
    (!target.botHostId ||
      canonicalExecutionHostId(target.botHostId) === canonicalExecutionHostId(botHostId))
  )
}

export function readLatestAmpMemoryFocusTarget(): AmpMemoryFocusTarget | null {
  return latestTarget
}

export function resetAmpMemoryFocusTarget(): void {
  latestTarget = null
}

export function subscribeAmpMemoryFocusIntent(
  listener: (target: AmpMemoryFocusTarget) => void
): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function syncAmpMemoryActiveSection(
  botId: string | null,
  section: 'memory' | 'soul' | 'topics',
  topicFile?: string | null,
  botHostId?: ExecutionHostId | null
): void {
  const canonicalHost = canonicalExecutionHostId(botHostId)
  const sameHost =
    !canonicalHost ||
    !latestTarget?.botHostId ||
    canonicalExecutionHostId(latestTarget.botHostId) === canonicalHost
  const preserveSubTab =
    latestTarget &&
    latestTarget.botId === botId &&
    sameHost &&
    latestTarget.section === section &&
    section === 'memory'
      ? latestTarget.memorySubTab
      : undefined
  latestTarget = {
    botId,
    ...(canonicalHost ? { botHostId: canonicalHost } : {}),
    section,
    topicFile: topicFile ?? null,
    ...(preserveSubTab ? { memorySubTab: preserveSubTab } : {}),
    revision: latestTarget?.revision ?? 0
  }
}

export function requestOpenAmpBotMemorySection(
  section: 'memory' | 'soul' | 'topics',
  topicOrOptions?: string | null | AmpMemoryFocusOptions
): void {
  const state = useAppStore.getState()
  if (!state.rightSidebarOpen) {
    state.toggleRightSidebar()
  }
  state.setRightSidebarTab('bot-memory')
  const options: AmpMemoryFocusOptions =
    typeof topicOrOptions === 'string' || topicOrOptions === null || topicOrOptions === undefined
      ? { topicFile: topicOrOptions ?? null }
      : topicOrOptions
  const canonicalHost = canonicalExecutionHostId(options.botHostId)
  const target: AmpMemoryFocusTarget = {
    botId: options.botId ?? null,
    ...(canonicalHost ? { botHostId: canonicalHost } : {}),
    section,
    topicFile: options.topicFile ?? null,
    ...(options.memorySubTab ? { memorySubTab: options.memorySubTab } : {}),
    revision: nextRevision++
  }
  latestTarget = target
  for (const listener of listeners) {
    listener(target)
  }
}

export function openAmpBotMemoryFromSettingsLink(
  bot: Bot,
  place: 'memory' | 'memory-history' | 'soul'
): boolean {
  if (!openBotHome(bot)) {
    return false
  }
  requestOpenAmpBotMemorySection(place === 'soul' ? 'soul' : 'memory', {
    botId: bot.id,
    botHostId: bot.hostId,
    ...(place === 'soul' ? {} : { memorySubTab: place === 'memory-history' ? 'history' : 'facts' })
  })
  return true
}
