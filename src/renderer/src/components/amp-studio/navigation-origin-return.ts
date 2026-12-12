import { requestNativeChatComposerFocus } from '@/components/native-chat/composer/focus/native-chat-composer-focus-intent'
import { activateAiVaultStructuredSession } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import { targetBotLinkItemWithTopFallback } from '@/lib/agent-session/open/bot-link-item-target'
import {
  activateStructuredAgentSessionById,
  activateStructuredAgentSessionTab,
  findStructuredAgentSessionTab
} from '@/lib/agent-session/structured-agent-session-tab-activation'
import { openBotHome, openBotHomeTab, readBots } from '@/lib/bot-catalog'
import { activateAndRevealWorktree } from '@/lib/workspace/activation/worktree-activation'
import { ipcOrRuntimeTargetForHostId } from '@/runtime/rpc/targets/runtime-client-target'
import { useAppStore } from '@/store'
import type { Bot } from '../../../../shared/bot-types'
import {
  canonicalExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { resolveActiveWorkspaceAgent } from './amp-workspace-identity'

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

function openOriginWorkspace(origin: AmpNavigationOrigin, bot: Bot | undefined): boolean {
  const state = useAppStore.getState()
  if (!origin.isOwnWorkspace) {
    if (state.activeView !== 'terminal') {
      state.setActiveView('terminal')
    }
    return state.setActiveWorktree(origin.originWorktreeId, origin.originHostId, {
      skipActivationSpawn: true
    })
  }
  return bot
    ? openBotHome(bot)
    : Boolean(
        activateAndRevealWorktree(origin.originWorktreeId, { executionHostId: origin.originHostId })
      )
}

function deliverOriginFocus(origin: AmpNavigationOrigin, tabId: string | null): void {
  if (origin.originSessionId) {
    targetBotLinkItemWithTopFallback(origin.originSessionId, origin.originMessageItemId)
  }
  if (tabId) {
    requestNativeChatComposerFocus(tabId, { revealDraft: true })
  }
}

function findLandedSessionTab(sessionId: string): { tab: Tab; isActiveTab: boolean } | null {
  const state = useAppStore.getState()
  const activeWorktreeId = state.activeWorktreeId
  if (!activeWorktreeId) {
    return null
  }
  const tabs = state.unifiedTabsByWorktree[activeWorktreeId] ?? []
  const activeGroupId = state.activeGroupIdByWorktree[activeWorktreeId]
  const activeGroup = (state.groupsByWorktree[activeWorktreeId] ?? []).find(
    (group) => group.id === activeGroupId
  )
  const activeTab = activeGroup?.activeTabId
    ? tabs.find(
        (tab) =>
          tab.id === activeGroup.activeTabId &&
          tab.contentType === 'agent-session' &&
          tab.entityId === sessionId
      )
    : null
  if (activeTab) {
    return { tab: activeTab, isActiveTab: true }
  }
  const matchingTab = tabs.find(
    (tab) => tab.contentType === 'agent-session' && tab.entityId === sessionId
  )
  return matchingTab ? { tab: matchingTab, isActiveTab: false } : null
}

export function executeReturnToAmpNavigationOrigin(origin: AmpNavigationOrigin): boolean {
  const originBotHostId = canonicalExecutionHostId(origin.botHostId)
  const bot = readBots().find(
    (candidate) =>
      candidate.id === origin.botId &&
      canonicalExecutionHostId(candidate.hostId) === originBotHostId
  )
  const sessionId = origin.originSessionId
  if (sessionId) {
    const ownerTarget = ipcOrRuntimeTargetForHostId(origin.originHostId) ?? undefined
    const openTab = findStructuredAgentSessionTab(useAppStore.getState().unifiedTabsByWorktree, {
      workspaceId: origin.originWorktreeId,
      sessionId,
      target: ownerTarget
    })
    if (!openTab) {
      const reopen = (): Promise<boolean> =>
        activateAiVaultStructuredSession(
          {
            structuredSession: { workspaceId: origin.originWorktreeId, sessionId },
            executionHostId: origin.originHostId
          },
          { retry: reopen },
          ownerTarget
        ).then((opened) => {
          if (!opened) {
            return false
          }
          // Preserve twin-row or reopened landing instead of forcing the closed origin workspace.
          const landed = findLandedSessionTab(sessionId)
          if (landed) {
            const currentState = useAppStore.getState()
            if (currentState.activeView !== 'terminal') {
              currentState.setActiveView('terminal')
            }
            if (!landed.isActiveTab) {
              activateStructuredAgentSessionTab({
                worktreeId: landed.tab.worktreeId,
                tabId: landed.tab.id,
                target: landed.tab.worktreeId === origin.originWorktreeId ? ownerTarget : undefined
              })
            }
            deliverOriginFocus(origin, landed.tab.id)
            return true
          }
          const restoredTab = findStructuredAgentSessionTab(
            useAppStore.getState().unifiedTabsByWorktree,
            {
              workspaceId: origin.originWorktreeId,
              sessionId,
              target: ownerTarget
            }
          )
          if (
            !restoredTab ||
            !openOriginWorkspace(origin, bot) ||
            !activateStructuredAgentSessionTab({
              worktreeId: origin.originWorktreeId,
              tabId: restoredTab.id,
              target: ownerTarget
            })
          ) {
            return false
          }
          deliverOriginFocus(origin, restoredTab.id)
          return true
        })
      void reopen()
      return false
    }
    if (
      !openOriginWorkspace(origin, bot) ||
      !activateStructuredAgentSessionTab({
        worktreeId: origin.originWorktreeId,
        tabId: openTab.id,
        target: ownerTarget
      })
    ) {
      return false
    }
    deliverOriginFocus(origin, openTab.id)
    return true
  }

  if (!openOriginWorkspace(origin, bot)) {
    return false
  }
  if (!origin.isOwnWorkspace) {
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
  deliverOriginFocus(origin, origin.originTabId)
  return true
}
