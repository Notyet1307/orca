import { findIndexedWorktrees } from '@/lib/workspace/ownership/worktree-runtime-owner-index'
import type { AppState } from '@/store/types'
import {
  worktreeHostMatchOptions,
  worktreeMatchesHost
} from '@/store/slices/worktrees/listing/worktree-host-ownership'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import type { Bot } from '../../../../shared/bot-types'
import {
  resolveWorkspaceAgent,
  type WorkspaceAgentContext
} from '../../../../shared/bots/workspace-agent-resolution'
import {
  canonicalExecutionHostId,
  getRepoExecutionHostId,
  getWorktreeExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import type { Repo } from '../../../../shared/repository/repo-types'
import { parseWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import type { Worktree } from '../../../../shared/worktree/types'

export function resolveMessageItemIdFromElement(
  element: Element | null | undefined
): string | null {
  const el = element?.closest<HTMLElement>(
    '[data-native-chat-find-entry], [data-native-chat-message-id]'
  )
  return el ? el.dataset.nativeChatFindEntry || el.dataset.nativeChatMessageId || null : null
}

export function resolveActiveWorkspaceAgent(
  bots: readonly Bot[],
  workspaceId: string | null,
  executionHostId?: ExecutionHostId | null
): WorkspaceAgentContext | null {
  if (!workspaceId) {
    return null
  }
  const direct = resolveWorkspaceAgent(bots, workspaceId, executionHostId ?? undefined)
  if (direct) {
    return direct
  }
  const canonical = canonicalExecutionHostId(executionHostId)
  if (canonical && canonical !== executionHostId) {
    return resolveWorkspaceAgent(bots, workspaceId, canonical)
  }
  return null
}

export function selectWorktreesForRepoRegistration(
  worktreesByRepo: Readonly<Record<string, readonly Worktree[]>>,
  repos: readonly Repo[],
  repo: Repo
): Worktree[] {
  const repoHostId =
    canonicalExecutionHostId(getRepoExecutionHostId(repo)) ?? LOCAL_EXECUTION_HOST_ID
  const options = worktreeHostMatchOptions({ repos: [...repos] }, repo.id, repoHostId)
  return (worktreesByRepo[repo.id] ?? []).filter((wt) => {
    const normalizedWt = wt.hostId
      ? { ...wt, hostId: canonicalExecutionHostId(wt.hostId) ?? wt.hostId }
      : wt
    return worktreeMatchesHost(normalizedWt, repoHostId, options)
  })
}

export function resolveRepoRegistrationForHost(
  repos: readonly Repo[],
  repoId: string | null | undefined,
  preferredHostIds?: ExecutionHostId | null | readonly (ExecutionHostId | null | undefined)[]
): Repo | null {
  if (!repoId) {
    return null
  }
  const candidates = repos.filter((entry) => entry.id === repoId)
  if (candidates.length === 0) {
    return null
  }
  const prioritized = Array.isArray(preferredHostIds)
    ? preferredHostIds
    : preferredHostIds
      ? [preferredHostIds]
      : []
  for (const rawHostId of prioritized) {
    const hostId = canonicalExecutionHostId(rawHostId)
    if (!hostId) {
      continue
    }
    const exactHost = candidates.find(
      (entry) => canonicalExecutionHostId(getRepoExecutionHostId(entry)) === hostId
    )
    if (exactHost) {
      return exactHost
    }
  }
  return candidates.length === 1 ? candidates[0] : null
}

export function resolveWorktreeLogicalHostId(
  worktree: Pick<Worktree, 'hostId' | 'runtimeOwnerEnvironmentId'>,
  repo?: Pick<Repo, 'connectionId' | 'executionHostId'>
): ExecutionHostId {
  const runtimeOwner = worktree.runtimeOwnerEnvironmentId?.trim() || null
  if (runtimeOwner) {
    return toRuntimeExecutionHostId(runtimeOwner)
  }
  return (
    canonicalExecutionHostId(getWorktreeExecutionHostId(worktree, repo)) ?? LOCAL_EXECUTION_HOST_ID
  )
}

export function resolveUniqueWorkspaceLogicalHostId(
  state: Pick<AppState, 'repos' | 'worktreesByRepo' | 'folderWorkspaces'>,
  workspaceId: string | null | undefined
): ExecutionHostId | null {
  if (!workspaceId) {
    return null
  }
  const scope = parseWorkspaceKey(workspaceId)
  if (scope?.type === 'folder') {
    let uniqueHost: ExecutionHostId | null = null
    for (const fw of selectFolderWorkspaces(state)) {
      if (fw.id !== scope.folderWorkspaceId) {
        continue
      }
      const host = canonicalExecutionHostId(getRepoExecutionHostId(fw)) ?? LOCAL_EXECUTION_HOST_ID
      if (uniqueHost === null) {
        uniqueHost = host
      } else if (uniqueHost !== host) {
        return null
      }
    }
    return uniqueHost
  }

  const matches = findIndexedWorktrees(selectWorktreesByRepo(state), workspaceId)
  if (matches.length === 0) {
    return null
  }
  let uniqueHost: ExecutionHostId | null = null
  for (const wt of matches) {
    let host: ExecutionHostId | null = null
    const runtimeOwner = wt.runtimeOwnerEnvironmentId?.trim() || null
    if (runtimeOwner) {
      host = toRuntimeExecutionHostId(runtimeOwner)
    } else if (wt.hostId) {
      host = canonicalExecutionHostId(wt.hostId)
    } else {
      const repoCandidates = state.repos.filter((repo) => repo.id === wt.repoId)
      host =
        repoCandidates.length === 1
          ? (canonicalExecutionHostId(getRepoExecutionHostId(repoCandidates[0])) ??
            LOCAL_EXECUTION_HOST_ID)
          : LOCAL_EXECUTION_HOST_ID
    }
    if (!host) {
      return null
    }
    if (uniqueHost === null) {
      uniqueHost = host
    } else if (uniqueHost !== host) {
      return null
    }
  }
  return uniqueHost
}
