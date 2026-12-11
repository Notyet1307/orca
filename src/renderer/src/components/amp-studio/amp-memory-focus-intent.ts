import { useAppStore } from '@/store'

export type AmpMemoryFocusTarget = {
  section: 'memory' | 'soul' | 'topics'
  topicFile?: string | null
  revision: number
}

let latestTarget: AmpMemoryFocusTarget | null = null
let nextRevision = 1
const listeners = new Set<(target: AmpMemoryFocusTarget) => void>()

export function readLatestAmpMemoryFocusTarget(): AmpMemoryFocusTarget | null {
  return latestTarget
}

export function subscribeAmpMemoryFocusIntent(
  listener: (target: AmpMemoryFocusTarget) => void
): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function requestOpenAmpBotMemorySection(
  section: 'memory' | 'soul' | 'topics',
  topicFile?: string | null
): void {
  const state = useAppStore.getState()
  if (!state.rightSidebarOpen) {
    state.toggleRightSidebar()
  }
  state.setRightSidebarTab('bot-memory')
  const target: AmpMemoryFocusTarget = {
    section,
    topicFile: topicFile ?? null,
    revision: nextRevision++
  }
  latestTarget = target
  for (const listener of listeners) {
    listener(target)
  }
}
