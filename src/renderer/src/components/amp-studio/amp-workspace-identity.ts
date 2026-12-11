import {
  worktreeHostMatchOptions,
  worktreeMatchesHost
} from '@/store/slices/worktrees/listing/worktree-host-ownership'
import type { Bot } from '../../../../shared/bot-types'
import {
  resolveWorkspaceAgent,
  type WorkspaceAgentContext
} from '../../../../shared/bots/workspace-agent-resolution'
import {
  canonicalExecutionHostId,
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../shared/worktree/types'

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
