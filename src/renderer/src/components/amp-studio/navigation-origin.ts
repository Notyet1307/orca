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
  getWorktreeExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { isFolderRepo } from '../../../../shared/repository/repo-kind'
import type { Repo } from '../../../../shared/repository/repo-types'
import {
  resolveActiveWorkspaceAgent,
  resolveRepoRegistrationForHost,
  selectWorktreesForRepoRegistration
} from './amp-workspace-identity'

export {
  resolveActiveWorkspaceAgent,
  resolveRepoRegistrationForHost,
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

export function resolveMessageItemIdFromElement(
  element: Element | null | undefined
): string | null {
  const el = element?.closest<HTMLElement>(
    '[data-native-chat-find-entry], [data-native-chat-message-id]'
  )
  if (!el) {
    return null
  }
  return el.dataset.nativeChatFindEntry || el.dataset.nativeChatMessageId || null
}

function originTargetKey(targetWorktreeId: string, targetHostId?: string | null): string {
  const canonicalHost = canonicalExecutionHostId(targetHostId) ?? LOCAL_EXECUTION_HOST_ID
  return `${canonicalHost}\0${targetWorktreeId}`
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
  if (!targetWorktreeId) {
    return null
  }
  return originsByTargetWorkspace.get(originTargetKey(targetWorktreeId, targetHostId)) ?? null
}

export function clearAmpNavigationOrigin(
  targetWorktreeId: string,
  targetHostId?: string | null
): void {
  const key = originTargetKey(targetWorktreeId, targetHostId)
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

function buildCurrentBotOriginForTargetWorkspace(
  targetWorktreeId: string | null | undefined,
  options?: { messageItemId?: string | null; targetHostId?: string | null }
): AmpNavigationOrigin | null {
  if (!targetWorktreeId) {
    return null
  }
  const state = useAppStore.getState()
  const currentWorkspaceId = state.activeWorktreeId
  const activeHostId = canonicalExecutionHostId(state.activeWorkspaceExecutionHostId)
  const targetHostId = canonicalExecutionHostId(options?.targetHostId) ?? LOCAL_EXECUTION_HOST_ID
  if (
    !currentWorkspaceId ||
    (currentWorkspaceId === targetWorktreeId &&
      (activeHostId === null || activeHostId === targetHostId))
  ) {
    return null
  }

  const resolved = resolveActiveWorkspaceAgent(
    readBots(),
    currentWorkspaceId,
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

/** Captures the active Bot conversation/topic before jumping into a project or worker workspace. */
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
  originsByTargetWorkspace.set(originTargetKey(targetWorktreeId, options?.targetHostId), origin)
  notifyListeners()
  return origin
}

/** Returns from a project workspace back to the exact originating Bot topic and restores composer focus/draft. */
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
  const hostId: ExecutionHostId = runtimeOwner
    ? toRuntimeExecutionHostId(runtimeOwner)
    : getWorktreeExecutionHostId(target, repo)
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
  const activeHostId = useAppStore((s) => s.activeWorkspaceExecutionHostId)
  const resolvedHostId = targetHostId === undefined ? activeHostId : targetHostId
  return useSyncExternalStore(
    subscribeAmpNavigationOrigins,
    () => readAmpNavigationOrigin(worktreeId, resolvedHostId),
    () => null
  )
}
