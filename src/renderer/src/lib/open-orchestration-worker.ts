import {
  activateAiVaultStructuredSession,
  structuredSessionOpenFeedback
} from './agent-session/open/activate-ai-vault-structured-session'
import { openOrchestrationDispatch } from './agent-session/open/open-agent-message-sender'
import {
  showLookupFailure,
  type LookupFailure
} from './agent-session/open/open-located-agent-message-sender'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { showAgentPaneUnavailable } from '@/components/terminal-pane/agent-status/stale-agent-row'
import { openAiVaultSessionLogInOrca } from '@/components/right-sidebar/ai-vault/session-actions/ai-vault-session-log-open'
import { canOpenAiVaultSessionLogInOrca } from '@/components/right-sidebar/ai-vault/session-actions/ai-vault-session-path-actions'
import {
  isAiVaultAgent,
  type AiVaultSession
} from '../../../shared/ai-vault/contracts/ai-vault-types'
import {
  canonicalExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '../../../shared/execution-host/execution-host'
import {
  ORCHESTRATION_WORKER_TRANSCRIPT_METHOD,
  type OrchestrationWorkerTranscriptResult
} from '../../../shared/orchestration/workers/orchestration-worker-transcript'
import { useAppStore } from '@/store'
import { revealTerminalPane } from './workspace/activation/reveal-terminal-pane'
import {
  activateAndRevealWorkspaceWithOutcome,
  activateAndRevealWorktree
} from './workspace/activation/worktree-activation'
import { parsePaneKey } from '../../../shared/workspace-layout/stable-pane-id'
import type { RuntimeClientTarget } from '../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { OrchestrationSessionWorker } from '../../../shared/orchestration-session-workers'
import {
  buildCurrentBotOriginSnapshot,
  recordAmpNavigationOrigin,
  resolveUniqueWorkspaceLogicalHostId,
  type AmpNavigationOrigin
} from '@/components/amp-studio/navigation-origin'

/** Opens a worker's workspace on its own pane; `hostId` names a paired computer's workspace. */
export function revealWorkerPane(
  workspaceId: string,
  paneKey: string | null,
  hostId?: `runtime:${string}`
): void {
  const explicitHostId = canonicalExecutionHostId(hostId) ?? undefined
  const origin = buildCurrentBotOriginSnapshot()
  const pane = paneKey ? parsePaneKey(paneKey) : null
  const opened = pane
    ? revealTerminalPane({
        worktreeId: workspaceId,
        tabId: pane.tabId,
        leafId: pane.leafId,
        executionHostId: explicitHostId ?? null
      })
    : Boolean(
        activateAndRevealWorktree(
          workspaceId,
          explicitHostId ? { executionHostId: explicitHostId } : undefined
        )
      )
  if (opened) {
    alignOpenedWorkerWorkspaceHostAndOrigin({
      expectedWorktreeId: workspaceId,
      targetHostId: explicitHostId ?? null,
      origin
    })
  }
}

type OpenableWorker = Pick<
  OrchestrationSessionWorker,
  'dispatchId' | 'title' | 'worktreeId' | 'chatSessionId'
> &
  Partial<Pick<OrchestrationSessionWorker, 'host'>> & { hostId?: string }

function resolveWorkerTargetHostId(
  worker: Pick<OpenableWorker, 'worktreeId' | 'host' | 'hostId'>,
  target: RuntimeClientTarget
): ExecutionHostId {
  const explicit = canonicalExecutionHostId(worker.hostId)
  if (explicit) {
    return explicit
  }
  if (target.kind === 'environment') {
    return toRuntimeExecutionHostId(target.environmentId)
  }
  if (worker.host !== 'local' && worker.worktreeId) {
    const inferred = resolveUniqueWorkspaceLogicalHostId(useAppStore.getState(), worker.worktreeId)
    if (inferred) {
      return inferred
    }
  }
  return LOCAL_EXECUTION_HOST_ID
}

function alignOpenedWorkerWorkspaceHostAndOrigin({
  expectedWorktreeId,
  targetHostId,
  origin
}: {
  expectedWorktreeId: string | null | undefined
  targetHostId: ExecutionHostId | null
  origin: AmpNavigationOrigin | null
}): void {
  const after = useAppStore.getState()
  const landedWorktreeId = after.activeWorktreeId
  if (!landedWorktreeId) {
    return
  }
  if (expectedWorktreeId && landedWorktreeId !== expectedWorktreeId) {
    return
  }
  let effectiveHostId =
    canonicalExecutionHostId(after.activeWorkspaceExecutionHostId) ??
    resolveUniqueWorkspaceLogicalHostId(after, landedWorktreeId) ??
    targetHostId ??
    LOCAL_EXECUTION_HOST_ID
  if (
    origin &&
    landedWorktreeId === origin.originWorktreeId &&
    effectiveHostId === origin.originHostId
  ) {
    return
  }
  if (
    after.activeWorkspaceExecutionHostId === null &&
    effectiveHostId !== LOCAL_EXECUTION_HOST_ID
  ) {
    after.setActiveWorktree(landedWorktreeId, effectiveHostId, { skipActivationSpawn: true })
    effectiveHostId =
      canonicalExecutionHostId(useAppStore.getState().activeWorkspaceExecutionHostId) ??
      effectiveHostId
  }
  if (origin) {
    recordAmpNavigationOrigin(landedWorktreeId, effectiveHostId, origin)
  }
}

/** A worker whose terminal is gone and has no log to show opens its workspace, where its work is. Only a workspace its
 *  record places on the host that answered: a federated worker's is on another computer, and a row without a record
 *  gets the notice. */
function revealWorkspaceOfGoneTerminal(
  worker: OpenableWorker,
  target: RuntimeClientTarget
): boolean {
  const outcome =
    worker.host === 'local' && worker.worktreeId
      ? activateAndRevealWorkspaceWithOutcome(worker.worktreeId, {
          // Named even for this computer, so a paired copy with the same id never stands in for it.
          executionHostId:
            target.kind === 'environment'
              ? toRuntimeExecutionHostId(target.environmentId)
              : LOCAL_EXECUTION_HOST_ID
        })
      : null
  if (outcome && 'opened' in outcome) {
    return true
  }
  // Activation that refused has said why itself.
  if (!outcome?.refused.failureNotified) {
    showAgentPaneUnavailable()
  }
  return false
}

/** Opens the worker's chat tab, else the worker through its Dispatch, so a terminal Orca closed reopens;
 *  a terminal that is gone for good (its workspace removed, say) shows the conversation's log instead,
 *  and with no log to show, the worker's workspace. */
export function openOrchestrationWorker(worker: OpenableWorker, target: RuntimeClientTarget): void {
  const targetHostId = resolveWorkerTargetHostId(worker, target)
  const origin = buildCurrentBotOriginSnapshot()
  if (worker.chatSessionId && worker.worktreeId) {
    const { chatSessionId, worktreeId } = worker
    const openChat = (): Promise<boolean> =>
      activateAiVaultStructuredSession(
        { structuredSession: { workspaceId: worktreeId, sessionId: chatSessionId } },
        { retry: openChat },
        target
      ).then((opened) => {
        if (opened) {
          alignOpenedWorkerWorkspaceHostAndOrigin({
            expectedWorktreeId: worktreeId,
            targetHostId,
            origin
          })
        }
        return opened
      })
    void openChat()
    return
  }
  // The host finds the terminal gone at lookup (no pane for its handle), or focus finds it gone.
  const terminalGone = (): void =>
    void openWorkerTranscript(worker.dispatchId, target, () => {
      if (revealWorkspaceOfGoneTerminal(worker, target)) {
        alignOpenedWorkerWorkspaceHostAndOrigin({
          expectedWorktreeId: worker.worktreeId,
          targetHostId,
          origin
        })
      }
    })
  const openDispatch = (): Promise<void> =>
    openOrchestrationDispatch(`dispatch:${worker.dispatchId}`, worker.title, target, {
      open: {
        ...structuredSessionOpenFeedback,
        unavailable: (agent, context) =>
          structuredSessionOpenFeedback.unavailable(
            agent,
            context?.retry ? { ...context, retry: () => void openDispatch() } : context
          ),
        terminalGone
      },
      terminal: {
        gone: terminalGone,
        lookupFailure: (failure: LookupFailure) => showLookupFailure(failure, worker.title)
      }
    }).then((outcome) => {
      if (outcome.opened) {
        alignOpenedWorkerWorkspaceHostAndOrigin({
          expectedWorktreeId: outcome.worktreeId ?? worker.worktreeId,
          targetHostId: outcome.targetHostId,
          origin
        })
      }
    })
  void openDispatch()
}

/** The worker's conversation log, read only; `noLog` when there is none to show (the dead-pane notice by default). */
export async function openWorkerTranscript(
  dispatchId: string,
  target: RuntimeClientTarget,
  noLog: () => void = showAgentPaneUnavailable
): Promise<void> {
  // The host answers with its own paths, which only this computer's host shares with us.
  if (target.kind === 'local') {
    let result: OrchestrationWorkerTranscriptResult | null = null
    try {
      result = await callRuntimeRpc<OrchestrationWorkerTranscriptResult>(
        target,
        ORCHESTRATION_WORKER_TRANSCRIPT_METHOD,
        { dispatch: dispatchId }
      )
    } catch {
      // An older host has no transcript method; it falls through to noLog.
    }
    const transcript = result?.transcript
    const log: Pick<AiVaultSession, 'agent' | 'filePath' | 'executionHostId'> | null =
      transcript && isAiVaultAgent(transcript.agent)
        ? {
            agent: transcript.agent,
            filePath: transcript.path,
            executionHostId: LOCAL_EXECUTION_HOST_ID
          }
        : null
    if (log && canOpenAiVaultSessionLogInOrca(log)) {
      if (await openAiVaultSessionLogInOrca(log, { notifyMissingWorkspace: false })) {
        return
      }
    }
  }
  noLog()
}
