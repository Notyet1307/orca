import { useMemo, useState, useSyncExternalStore } from 'react'
import {
  isChildWorkerEntry,
  isLiveAccessRequest,
  paneAttention,
  readActivityInboxBots
} from '@/components/activity/inbox/activity-inbox'
import { useLiveAccessRequests } from '@/components/activity/inbox/use-live-access-requests'
import { navigateFromRail, returnToTerminalView } from '@/components/app-rail/app-rail-navigation'
import { getAgentStatusEpochNow } from '@/lib/agent-status/evidence/agent-status-epoch-clock'
import { createAgentStatusEpochSelector } from '@/lib/agent-status/evidence/agent-status-epoch-selector'
import type { HostAccessRequest } from '@/lib/bot-access-requests'
import {
  readBotHostIds,
  readBotHostListFailed,
  readBotHostListed,
  readBotHostState,
  subscribeToBotChanges
} from '@/lib/bot-catalog-snapshot'
import { selectBotsEnabled } from '@/lib/bots-enabled'
import { runtimeHostConnectionStateForEntry } from '@/runtime/hosts/connections/runtime-host-connection-state'
import { useAppStore } from '@/store'
import { useRuntimeStatusByEnvironmentId } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import type { AppState } from '@/store/types'
import { migrationUnsupportedToAgentStatusEntry } from '../../../../shared/agent-status/presentation/migration-unsupported-agent-entry'
import { BOTS_MOBILE_RUNTIME_CAPABILITY } from '../../../../shared/bot-runtime-capabilities'
import {
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import type { PublicKnownRuntimeEnvironment } from '../../../../shared/remote-runtime/host-catalog/runtime-environments'
import {
  lastVerifiedRuntimeStatus,
  type RuntimeEnvironmentStatus
} from '../../../../shared/remote-runtime/host-status/runtime-host-status'

export type AmpNeedYouSyncState = 'synced' | 'pending-sync' | 'offline'

export type AmpNeedYouSnapshot = {
  count: number
  syncState: AmpNeedYouSyncState
  unsyncedHosts: readonly string[]
}

export type UnresolvedAgentSource = Pick<
  AppState,
  | 'agentStatusByPaneKey'
  | 'migrationUnsupportedByPtyId'
  | 'acknowledgedAgentsByPaneKey'
  | 'activityClearedAtByPaneKey'
> &
  Partial<Pick<AppState, 'ptyIdsByTabId' | 'runtimeAgentOrchestrationByPaneKey'>>

/** Agent panes the Activity Inbox lists as asks or failures (reusing its `paneAttention`); finished turns are news, not to-dos. */
export function countActivityInboxUnresolvedAgents(
  source: UnresolvedAgentSource,
  now: number
): number {
  const { projection } = source.agentStatusByPaneKey
  const runtimeOrchestration = source.runtimeAgentOrchestrationByPaneKey
  const countedPanes = new Set<string>()

  for (const unsupported of Object.values(source.migrationUnsupportedByPtyId)) {
    const paneKey = migrationUnsupportedToAgentStatusEntry(unsupported)?.paneKey
    if (
      paneKey &&
      projection.rowWorktree(paneKey) &&
      !isChildWorkerEntry(source.agentStatusByPaneKey.get(paneKey)) &&
      runtimeOrchestration?.[paneKey] === undefined
    ) {
      countedPanes.add(paneKey)
    }
  }

  for (const [paneKey, entry] of source.agentStatusByPaneKey.entries()) {
    if (
      countedPanes.has(paneKey) ||
      !projection.rowWorktree(paneKey) ||
      isChildWorkerEntry(entry) ||
      runtimeOrchestration?.[paneKey] !== undefined
    ) {
      continue
    }

    const mutedAt = Math.max(
      source.acknowledgedAgentsByPaneKey[paneKey] ?? 0,
      source.activityClearedAtByPaneKey?.[paneKey] ?? 0
    )
    const kind = paneAttention(entry, mutedAt, now)
    if (kind === 'ask' || kind === 'failed') {
      countedPanes.add(paneKey)
    }
  }

  return countedPanes.size
}

export type ResolveAmpNeedYouInput = {
  agentCount: number
  botsEnabled: boolean
  accessRequests: readonly HostAccessRequest[]
  runtimeEnvironmentCatalogHydrated: boolean
  runtimeEnvironments: readonly Pick<PublicKnownRuntimeEnvironment, 'id' | 'name'>[]
  runtimeStatusByEnvironmentId: ReadonlyMap<string, RuntimeEnvironmentStatus>
  now?: number
}

/**
 * Combines deduplicated Activity Inbox unresolved counts with honest remote/bot host sync status,
 * ensuring offline or unhydrated remote runtimes never falsely report 0.
 */
export function resolveAmpNeedYouSnapshot(input: ResolveAmpNeedYouInput): AmpNeedYouSnapshot {
  const {
    agentCount,
    botsEnabled,
    accessRequests,
    runtimeEnvironmentCatalogHydrated,
    runtimeEnvironments,
    runtimeStatusByEnvironmentId,
    now = Date.now()
  } = input

  let botItemsCount = 0
  if (botsEnabled) {
    for (const { count } of readActivityInboxBots(true)) {
      botItemsCount += count
    }
  }

  const countedRequests = new Set<string>()
  if (botsEnabled) {
    for (const request of accessRequests) {
      if (isLiveAccessRequest(request, now)) {
        countedRequests.add(`${request.hostId}:${request.requestId}`)
      }
    }
  }

  let hasOffline = false
  let hasPendingSync = !runtimeEnvironmentCatalogHydrated
  const unsyncedHosts: string[] = []
  const pushHost = (name: string): void => {
    if (name && !unsyncedHosts.includes(name)) {
      unsyncedHosts.push(name)
    }
  }

  const checkedHostIds = new Set<ExecutionHostId>()
  for (const env of runtimeEnvironments) {
    const hostLabel = env.name.trim() || env.id
    const hostId = toRuntimeExecutionHostId(env.id)
    checkedHostIds.add(hostId)
    const statusEntry = runtimeStatusByEnvironmentId.get(env.id)
    const connection = runtimeHostConnectionStateForEntry(statusEntry)

    if (connection === 'disconnected' || connection === 'runtime-unavailable') {
      hasOffline = true
      pushHost(hostLabel)
      continue
    }

    if (connection === 'checking' || connection === 'reconnecting') {
      hasPendingSync = true
      pushHost(hostLabel)
      continue
    }

    if (botsEnabled) {
      const verifiedStatus = lastVerifiedRuntimeStatus(statusEntry)
      const supportsBots = Boolean(
        verifiedStatus?.capabilities?.includes(BOTS_MOBILE_RUNTIME_CAPABILITY)
      )
      const listedState = readBotHostState(hostId)
      if ((supportsBots || listedState !== null) && !readBotHostListed(hostId)) {
        if (readBotHostListFailed(hostId)) {
          hasOffline = true
        } else {
          hasPendingSync = true
        }
        pushHost(hostLabel)
      }
    }
  }

  if (botsEnabled) {
    for (const hostId of readBotHostIds()) {
      if (checkedHostIds.has(hostId)) {
        continue
      }
      const state = readBotHostState(hostId)
      const label = hostId === LOCAL_EXECUTION_HOST_ID ? '' : hostId
      if (state === 'offline') {
        hasOffline = true
        pushHost(label)
      } else if (state === 'connecting') {
        hasPendingSync = true
        pushHost(label)
      } else if (state === 'live' && !readBotHostListed(hostId)) {
        if (readBotHostListFailed(hostId)) {
          hasOffline = true
        } else {
          hasPendingSync = true
        }
        pushHost(label)
      }
    }
  }

  const syncState: AmpNeedYouSyncState = hasOffline
    ? 'offline'
    : hasPendingSync
      ? 'pending-sync'
      : 'synced'

  return {
    count: agentCount + botItemsCount + countedRequests.size,
    syncState,
    unsyncedHosts
  }
}

const createUnresolvedAgentCountSelector = () =>
  createAgentStatusEpochSelector(
    (
      state: AppState,
      migrationUnsupportedByPtyId: AppState['migrationUnsupportedByPtyId'],
      acknowledgedAgentsByPaneKey: AppState['acknowledgedAgentsByPaneKey'],
      activityClearedAtByPaneKey: AppState['activityClearedAtByPaneKey'],
      runtimeAgentOrchestrationByPaneKey: AppState['runtimeAgentOrchestrationByPaneKey'],
      _rowOwnersRevision: number,
      ptyIdsByTabId: AppState['ptyIdsByTabId']
    ) =>
      countActivityInboxUnresolvedAgents(
        {
          agentStatusByPaneKey: state.agentStatusByPaneKey,
          migrationUnsupportedByPtyId,
          acknowledgedAgentsByPaneKey,
          activityClearedAtByPaneKey,
          runtimeAgentOrchestrationByPaneKey,
          ptyIdsByTabId
        },
        getAgentStatusEpochNow(state.agentStatusEpoch)
      )
  )

function readBotCatalogNeedYouSignature(botsEnabled: boolean): string {
  if (!botsEnabled) {
    return 'off'
  }
  const hostSig = readBotHostIds()
    .map(
      (id) =>
        `${id}:${readBotHostState(id) ?? 'none'}:${readBotHostListed(id) ? '1' : readBotHostListFailed(id) ? 'f' : '0'}`
    )
    .join('|')
  const countSig = readActivityInboxBots(true)
    .map(({ bot, count }) => `${bot.hostId}/${bot.id}=${count}`)
    .join(',')
  return `${hostSig}#${countSig}`
}

export function useAmpNeedYouSnapshot(): AmpNeedYouSnapshot {
  const [selectAgentCount] = useState(createUnresolvedAgentCountSelector)
  const botsEnabled = useAppStore(selectBotsEnabled)
  const runtimeEnvironmentCatalogHydrated = useAppStore((s) => s.runtimeEnvironmentCatalogHydrated)
  const runtimeEnvironments = useAppStore((s) => s.runtimeEnvironments)
  const runtimeStatusByEnvironmentId = useRuntimeStatusByEnvironmentId()
  const accessRequests = useLiveAccessRequests()

  const agentCount = useAppStore((state) =>
    selectAgentCount(
      state,
      state.migrationUnsupportedByPtyId,
      state.acknowledgedAgentsByPaneKey,
      state.activityClearedAtByPaneKey,
      state.runtimeAgentOrchestrationByPaneKey,
      state.agentStatusByPaneKey.projection.rowOwnersRevision(),
      state.ptyIdsByTabId
    )
  )

  const botSignature = useSyncExternalStore(
    subscribeToBotChanges,
    () => readBotCatalogNeedYouSignature(botsEnabled),
    () => 'off'
  )

  return useMemo(
    () =>
      resolveAmpNeedYouSnapshot({
        agentCount,
        botsEnabled,
        accessRequests,
        runtimeEnvironmentCatalogHydrated,
        runtimeEnvironments,
        runtimeStatusByEnvironmentId
      }),
    // botSignature invalidates memoized reads of external bot-catalog-snapshot state.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [
      agentCount,
      botsEnabled,
      accessRequests,
      runtimeEnvironmentCatalogHydrated,
      runtimeEnvironments,
      runtimeStatusByEnvironmentId,
      botSignature
    ]
  )
}

/** Toggles the Activity Inbox / Needs You list in the left sidebar while respecting Settings leave guards. */
export function toggleAmpNeedYouActivity(): void {
  navigateFromRail(() => {
    const state = useAppStore.getState()
    const activityOpen =
      state.activeView === 'terminal' &&
      (state.sidebarBody ?? 'workspaces') === 'agents' &&
      state.sidebarOpen
    if (activityOpen) {
      state.setSidebarBody('workspaces')
      return
    }
    returnToTerminalView(useAppStore)
    const next = useAppStore.getState()
    next.setSidebarBody('agents')
    if (!next.sidebarOpen) {
      next.setSidebarOpen(true)
    }
  })
}
