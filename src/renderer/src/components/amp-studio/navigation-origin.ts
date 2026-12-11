import { useSyncExternalStore } from 'react'
import { requestNativeChatComposerFocus } from '@/components/native-chat/composer/focus/native-chat-composer-focus-intent'
import { activateStructuredAgentSessionById } from '@/lib/agent-session/structured-agent-session-tab-activation'
import { openBotHome, openBotHomeTab, readBots } from '@/lib/bot-catalog'
import { selectFocusedChatTab } from '@/lib/focused-chat-workers'
import { activateAndRevealWorktree } from '@/lib/workspace/activation/worktree-activation'
import { hostlessChatsAreLocal } from '@/lib/workspace/ownership/recorded-workspace-owner'
import { useAppStore } from '@/store'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { isBotSideChatTab } from '../../../../shared/bots/bot-home-tab'
import {
  getWorktreeExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { isFolderRepo } from '../../../../shared/repository/repo-kind'
import type { Repo } from '../../../../shared/repository/repo-types'
import { physicalWorkspaceOf } from '../../../../shared/workspace/identity/person-workspace-key'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'

export type AmpNavigationOrigin = {
  botId: string
  botName: string
  botHostId: ExecutionHostId
  originWorktreeId: string
  originTabId: string | null
  originSessionId: string | null
  topicLabel: string | null
  recordedAt: number
}

const originsByTargetWorkspace = new Map<string, AmpNavigationOrigin>()
const listeners = new Set<() => void>()

function notifyListeners(): void {
  for (const listener of listeners) {
    listener()
  }
}

export function subscribeAmpNavigationOrigins(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function readAmpNavigationOrigin(
  targetWorktreeId: string | null | undefined
): AmpNavigationOrigin | null {
  if (!targetWorktreeId) {
    return null
  }
  return originsByTargetWorkspace.get(physicalWorkspaceOf(targetWorktreeId)) ?? null
}

export function clearAmpNavigationOrigin(targetWorktreeId: string): void {
  const key = physicalWorkspaceOf(targetWorktreeId)
  if (originsByTargetWorkspace.delete(key)) {
    notifyListeners()
  }
}

export function resetAllAmpNavigationOrigins(): void {
  if (originsByTargetWorkspace.size > 0) {
    originsByTargetWorkspace.clear()
    notifyListeners()
  }
}

/** Captures the active Bot conversation/topic before jumping into a project or worker workspace. */
export function captureCurrentBotOriginForTargetWorkspace(
  targetWorktreeId: string | null | undefined
): AmpNavigationOrigin | null {
  if (!targetWorktreeId) {
    return null
  }
  const state = useAppStore.getState()
  const currentActive = state.activeWorktreeId ? physicalWorkspaceOf(state.activeWorktreeId) : null
  const targetKey = physicalWorkspaceOf(targetWorktreeId)
  if (!currentActive || currentActive === targetKey) {
    return null
  }

  const activeHostId = state.activeWorkspaceExecutionHostId
  const bot =
    readBots().find(
      (candidate) =>
        folderWorkspaceKey(candidate.folderWorkspaceId) === currentActive &&
        (activeHostId === null || candidate.hostId === activeHostId)
    ) ??
    readBots().find(
      (candidate) => folderWorkspaceKey(candidate.folderWorkspaceId) === currentActive
    )
  if (!bot) {
    return null
  }

  const focusedChat = selectFocusedChatTab(state, currentActive)
  const isSideTopic = focusedChat
    ? isBotSideChatTab(focusedChat, bot, hostlessChatsAreLocal(state, currentActive))
    : false
  const rawLabel = focusedChat ? (focusedChat.customLabel ?? focusedChat.label).trim() : ''

  const origin: AmpNavigationOrigin = {
    botId: bot.id,
    botName: bot.name,
    botHostId: bot.hostId,
    originWorktreeId: currentActive,
    originTabId: focusedChat?.id ?? null,
    originSessionId: focusedChat?.entityId ?? null,
    topicLabel: isSideTopic && rawLabel ? rawLabel : null,
    recordedAt: Date.now()
  }
  originsByTargetWorkspace.set(targetKey, origin)
  notifyListeners()
  return origin
}

/** Returns from a project workspace back to the exact originating Bot topic and restores composer focus/draft. */
export function returnToAmpNavigationOrigin(targetWorktreeId: string): boolean {
  const origin = readAmpNavigationOrigin(targetWorktreeId)
  if (!origin) {
    return false
  }
  const bot = readBots().find(
    (candidate) => candidate.id === origin.botId && candidate.hostId === origin.botHostId
  )

  if (bot) {
    openBotHome(bot)
  } else {
    activateAndRevealWorktree(origin.originWorktreeId, { executionHostId: origin.botHostId })
  }

  if (origin.originSessionId) {
    activateStructuredAgentSessionById({
      worktreeId: origin.originWorktreeId,
      sessionId: origin.originSessionId
    })
  } else if (bot) {
    void openBotHomeTab(bot)
  }

  if (origin.originTabId) {
    requestNativeChatComposerFocus(origin.originTabId, { revealDraft: true })
  }
  return true
}

/** Opens a registered project's primary workspace from a Bot chat, recording return origin and switching inspector to Changes. */
export function openRepoWorkspaceFromBotChat(repo: Repo): boolean {
  const state = useAppStore.getState()
  const worktrees = selectWorktreesByRepo(state)[repo.id] ?? []
  const target = worktrees.find((wt) => wt.isMainWorktree) ?? worktrees[0]
  if (!target) {
    return false
  }
  const currentActive = state.activeWorktreeId ? physicalWorkspaceOf(state.activeWorktreeId) : null
  if (currentActive === physicalWorkspaceOf(target.id)) {
    return false
  }

  captureCurrentBotOriginForTargetWorkspace(target.id)
  const hostId = getWorktreeExecutionHostId(target, repo)
  activateAndRevealWorktree(target.id, { executionHostId: hostId })

  const nextState = useAppStore.getState()
  if (nextState.rightSidebarOpen) {
    nextState.setRightSidebarTab(isFolderRepo(repo) ? 'explorer' : 'source-control')
  }
  return true
}

export function useAmpNavigationOrigin(worktreeId: string): AmpNavigationOrigin | null {
  return useSyncExternalStore(
    subscribeAmpNavigationOrigins,
    () => readAmpNavigationOrigin(worktreeId),
    () => null
  )
}
