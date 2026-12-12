import { requestNativeChatComposerFocus } from '@/components/native-chat/composer/focus/native-chat-composer-focus-intent'
import { activateAiVaultStructuredSession } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import { targetBotLinkItemWithTopFallback } from '@/lib/agent-session/open/bot-link-item-target'
import {
  activateStructuredAgentSessionById,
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

function deliverOriginFocus(origin: AmpNavigationOrigin): void {
  if (origin.originSessionId) {
    targetBotLinkItemWithTopFallback(origin.originSessionId, origin.originMessageItemId)
  }
  if (origin.originTabId) {
    requestNativeChatComposerFocus(origin.originTabId, { revealDraft: true })
  }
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
    const hasOpenTab = Boolean(
      findStructuredAgentSessionTab(useAppStore.getState().unifiedTabsByWorktree, {
        workspaceId: origin.originWorktreeId,
        sessionId,
        target: ownerTarget
      })
    )
    if (!hasOpenTab) {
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
          if (useAppStore.getState().activeWorktreeId !== origin.originWorktreeId) {
            openOriginWorkspace(origin, bot)
          }
          deliverOriginFocus(origin)
          return true
        })
      void reopen()
      return false
    }
    if (!openOriginWorkspace(origin, bot)) {
      return false
    }
    if (
      !activateStructuredAgentSessionById({
        worktreeId: origin.originWorktreeId,
        sessionId,
        target: ownerTarget
      })
    ) {
      return false
    }
    deliverOriginFocus(origin)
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
  deliverOriginFocus(origin)
  return true
}
