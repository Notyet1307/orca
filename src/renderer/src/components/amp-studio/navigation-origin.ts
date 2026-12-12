import { useSyncExternalStore } from 'react'
import { requestNativeChatComposerFocus } from '@/components/native-chat/composer/focus/native-chat-composer-focus-intent'
import { targetBotLinkItemWithTopFallback } from '@/lib/agent-session/open/bot-link-item-target'
import { activateStructuredAgentSessionById } from '@/lib/agent-session/structured-agent-session-tab-activation'
import { openBotHome, openBotHomeTab, readBots } from '@/lib/bot-catalog'
import { selectFocusedChatTab } from '@/lib/focused-chat-workers'
import { activateAndRevealWorktree } from '@/lib/workspace/activation/worktree-activation'
import { hostlessChatsAreLocal } from '@/lib/workspace/ownership/recorded-workspace-owner'
import { useAppStore } from '@/store'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { isBotSideChatTab } from '../../../../shared/bots/bot-home-tab'
import {
  canonicalExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { isFolderRepo } from '../../../../shared/repository/repo-kind'
import type { Repo } from '../../../../shared/repository/repo-types'
import {
  resolveActiveWorkspaceAgent,
  resolveMessageItemIdFromElement,
  resolveRepoRegistrationForHost,
  resolveUniqueWorkspaceLogicalHostId,
  resolveWorktreeLogicalHostId,
  selectWorktreesForRepoRegistration
} from './amp-workspace-identity'

export {
  resolveActiveWorkspaceAgent,
  resolveMessageItemIdFromElement,
  resolveRepoRegistrationForHost,
  resolveUniqueWorkspaceLogicalHostId,
  selectWorktreesForRepoRegistration
}

export type AmpNavigationOrigin = {
  botId: string
  botName: string
  botHostId: ExecutionHostId
  isOwnWorkspace: boolean
  originWorktreeId: string
  originHostId: ExecutionHostId
  originTabId: string | null
  originSessionId: string | null
  originMessageItemId: string | null
  topicLabel: string | null
  recordedAt: number
}

function resolveOriginTargetHostId(
  targetWorktreeId: string,
  targetHostId?: string | null
): ExecutionHostId {
  return (
    canonicalExecutionHostId(targetHostId) ??
    resolveUniqueWorkspaceLogicalHostId(useAppStore.getState(), targetWorktreeId) ??
    LOCAL_EXECUTION_HOST_ID
  )
}

function originTargetKey(targetWorktreeId: string, targetHostId?: string | null): string {
  return `${resolveOriginTargetHostId(targetWorktreeId, targetHostId)}\0${targetWorktreeId}`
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
  targetWorktreeId: string | null | undefined,
  targetHostId?: string | null
): AmpNavigationOrigin | null {
  return targetWorktreeId
    ? (originsByTargetWorkspace.get(originTargetKey(targetWorktreeId, targetHostId)) ?? null)
    : null
}

export function clearAmpNavigationOrigin(
  targetWorktreeId: string,
  targetHostId?: string | null
): void {
  if (originsByTargetWorkspace.delete(originTargetKey(targetWorktreeId, targetHostId))) {
    notifyListeners()
  }
}

export function resetAllAmpNavigationOrigins(): void {
  if (originsByTargetWorkspace.size > 0) {
    originsByTargetWorkspace.clear()
    notifyListeners()
  }
}

export function buildCurrentBotOriginSnapshot(options?: {
  messageItemId?: string | null
}): AmpNavigationOrigin | null {
  const state = useAppStore.getState()
  const activeHostId = canonicalExecutionHostId(state.activeWorkspaceExecutionHostId)
  const resolved = resolveActiveWorkspaceAgent(
    readBots(),
    state.activeWorktreeId,
    state.activeWorkspaceExecutionHostId
  )
  if (!resolved) {
    return null
  }
  const { agent: bot, workspaceId: originWorktreeId, catalogHostId, isOwnWorkspace } = resolved
  const canonicalCatalogHost = canonicalExecutionHostId(catalogHostId) ?? catalogHostId
  const originHostId: ExecutionHostId = isOwnWorkspace
    ? canonicalCatalogHost
    : (activeHostId ?? canonicalCatalogHost)

  const focusedChat = selectFocusedChatTab(state, originWorktreeId)
  const isSideTopic = focusedChat
    ? isBotSideChatTab(focusedChat, bot, hostlessChatsAreLocal(state, originWorktreeId))
    : false
  const rawLabel = focusedChat ? (focusedChat.customLabel ?? focusedChat.label).trim() : ''
  const originMessageItemId =
    options?.messageItemId ??
    (typeof document !== 'undefined'
      ? resolveMessageItemIdFromElement(document.activeElement)
      : null)

  return {
    botId: bot.id,
    botName: bot.name,
    botHostId: catalogHostId,
    isOwnWorkspace,
    originWorktreeId,
    originHostId,
    originTabId: focusedChat?.id ?? null,
    originSessionId: focusedChat?.entityId ?? null,
    originMessageItemId,
    topicLabel: isSideTopic && rawLabel ? rawLabel : null,
    recordedAt: Date.now()
  }
}

export function buildCurrentBotOriginForTargetWorkspace(
  targetWorktreeId: string | null | undefined,
  options?: { messageItemId?: string | null; targetHostId?: string | null }
): AmpNavigationOrigin | null {
  const origin = targetWorktreeId ? buildCurrentBotOriginSnapshot(options) : null
  if (!origin || !targetWorktreeId) {
    return null
  }
  const targetHostId = resolveOriginTargetHostId(targetWorktreeId, options?.targetHostId)
  return origin.originWorktreeId === targetWorktreeId && origin.originHostId === targetHostId
    ? null
    : origin
}

export function recordAmpNavigationOrigin(
  targetWorktreeId: string,
  targetHostId: string | null | undefined,
  origin: AmpNavigationOrigin
): void {
  originsByTargetWorkspace.set(originTargetKey(targetWorktreeId, targetHostId), origin)
  notifyListeners()
}

export function captureCurrentBotOriginForTargetWorkspace(
  targetWorktreeId: string | null | undefined,
  options?: { messageItemId?: string | null; targetHostId?: string | null }
): AmpNavigationOrigin | null {
  if (!targetWorktreeId) {
    return null
  }
  const origin = buildCurrentBotOriginForTargetWorkspace(targetWorktreeId, options)
  if (!origin) {
    return null
  }
  recordAmpNavigationOrigin(targetWorktreeId, options?.targetHostId, origin)
  return origin
}

export function returnToAmpNavigationOrigin(
  targetWorktreeId: string,
  targetHostId?: string | null
): boolean {
  const origin = readAmpNavigationOrigin(targetWorktreeId, targetHostId)
  if (!origin) {
    return false
  }
  const state = useAppStore.getState()
  const originBotHostId = canonicalExecutionHostId(origin.botHostId)
  const bot = readBots().find(
    (candidate) =>
      candidate.id === origin.botId &&
      canonicalExecutionHostId(candidate.hostId) === originBotHostId
  )

  if (!origin.isOwnWorkspace) {
    if (state.activeView !== 'terminal') {
      state.setActiveView('terminal')
    }
    state.setActiveWorktree(origin.originWorktreeId, origin.originHostId, {
      skipActivationSpawn: true
    })
  } else if (bot) {
    openBotHome(bot)
  } else {
    activateAndRevealWorktree(origin.originWorktreeId, { executionHostId: origin.originHostId })
  }

  if (origin.originSessionId) {
    activateStructuredAgentSessionById({
      worktreeId: origin.originWorktreeId,
      sessionId: origin.originSessionId
    })
    targetBotLinkItemWithTopFallback(origin.originSessionId, origin.originMessageItemId)
  } else if (!origin.isOwnWorkspace) {
    const resolved = resolveActiveWorkspaceAgent(
      readBots(),
      origin.originWorktreeId,
      origin.originHostId
    )
    if (resolved?.homeSessionId) {
      activateStructuredAgentSessionById({
        worktreeId: origin.originWorktreeId,
        sessionId: resolved.homeSessionId
      })
    }
  } else if (bot) {
    void openBotHomeTab(bot)
  }

  if (origin.originTabId) {
    requestNativeChatComposerFocus(origin.originTabId, { revealDraft: true })
  }
  return true
}

export function openRepoWorkspaceFromBotChat(
  repo: Repo,
  options?: { worktreeId?: string | null; messageItemId?: string | null }
): boolean {
  const state = useAppStore.getState()
  const worktrees = selectWorktreesForRepoRegistration(
    selectWorktreesByRepo(state),
    state.repos,
    repo
  )
  const target =
    (options?.worktreeId ? worktrees.find((wt) => wt.id === options.worktreeId) : undefined) ??
    worktrees.find((wt) => wt.isMainWorktree) ??
    worktrees[0]
  if (!target) {
    return false
  }
  const runtimeOwner = target.runtimeOwnerEnvironmentId?.trim() || null
  const hostId = resolveWorktreeLogicalHostId(target, repo)
  const targetHostCanonical = canonicalExecutionHostId(hostId) ?? LOCAL_EXECUTION_HOST_ID
  const currentActive = state.activeWorktreeId
  const activeHostId = canonicalExecutionHostId(state.activeWorkspaceExecutionHostId)
  if (
    currentActive === target.id &&
    (activeHostId === null || activeHostId === targetHostCanonical)
  ) {
    return false
  }

  const origin = buildCurrentBotOriginForTargetWorkspace(target.id, {
    messageItemId: options?.messageItemId ?? null,
    targetHostId: hostId
  })
  const opened = activateAndRevealWorktree(target.id, {
    executionHostId: hostId,
    ...(runtimeOwner ? { runtimeEnvironmentId: runtimeOwner } : {})
  })
  if (!opened) {
    return false
  }
  if (origin) {
    originsByTargetWorkspace.set(originTargetKey(target.id, hostId), origin)
    notifyListeners()
  }

  const nextState = useAppStore.getState()
  if (nextState.rightSidebarOpen) {
    nextState.setRightSidebarTab(isFolderRepo(repo) ? 'explorer' : 'source-control')
  }
  return true
}

export function openRepoRegistrationFromBotChat(
  repo: Repo | null | undefined,
  onOpened?: () => void
): boolean {
  if (!repo || !openRepoWorkspaceFromBotChat(repo)) {
    return false
  }
  onOpened?.()
  return true
}

export function useAmpNavigationOrigin(
  worktreeId: string,
  targetHostId?: string | null
): AmpNavigationOrigin | null {
  const inferredHostId = useAppStore((s) => {
    const explicit = canonicalExecutionHostId(
      targetHostId === undefined ? s.activeWorkspaceExecutionHostId : targetHostId
    )
    return explicit ?? resolveUniqueWorkspaceLogicalHostId(s, worktreeId)
  })
  return useSyncExternalStore(
    subscribeAmpNavigationOrigins,
    () => readAmpNavigationOrigin(worktreeId, inferredHostId),
    () => null
  )
}
