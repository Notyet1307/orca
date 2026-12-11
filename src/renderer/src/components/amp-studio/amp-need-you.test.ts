import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { HostAccessRequest } from '@/lib/bot-access-requests'
import type { BotHostState } from '@/lib/bot-catalog-snapshot'
import type { AppState } from '@/store/types'
import type { AgentStatusEntry } from '../../../../shared/agent-status/contracts/agent-status-types'
import { BOTS_MOBILE_RUNTIME_CAPABILITY } from '../../../../shared/bot-runtime-capabilities'
import type { Bot } from '../../../../shared/bot-types'
import {
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import type { RuntimeEnvironmentStatus } from '../../../../shared/remote-runtime/host-status/runtime-host-status'
import type { RuntimeStatus } from '../../../../shared/remote-runtime/session-graph/runtime-session-contracts'

type BotCatalogTestState = {
  bots: Bot[]
  hostState: Map<ExecutionHostId, BotHostState>
  hostListed: Record<string, boolean>
  hostListFailed: Record<string, boolean>
  needsYou: Record<string, number>
}

const catalogState = vi.hoisted((): BotCatalogTestState => ({
  bots: [],
  hostState: new Map(),
  hostListed: {},
  hostListFailed: {},
  needsYou: {}
}))

vi.mock('@/lib/bot-catalog-snapshot', () => ({
  readBots: () => catalogState.bots,
  readHostBots: (hostId: ExecutionHostId) =>
    catalogState.bots.filter((bot) => bot.hostId === hostId),
  readBotHostIds: () => Array.from(catalogState.hostState.keys()),
  readLiveBotHostIds: () =>
    Array.from(catalogState.hostState.entries())
      .filter(([, state]) => state === 'live')
      .map(([id]) => id),
  readBotHostState: (hostId: ExecutionHostId) => catalogState.hostState.get(hostId) ?? null,
  readBotHostListed: (hostId: ExecutionHostId) => catalogState.hostListed[hostId] ?? false,
  readBotHostListFailed: (hostId: ExecutionHostId) => catalogState.hostListFailed[hostId] ?? false,
  readBotItemsNeedingOwner: (bot: Pick<Bot, 'id' | 'hostId'>) =>
    catalogState.needsYou[`${bot.hostId}/${bot.id}`] ?? 0,
  readBotNeedsYouOthersLast: () => null,
  subscribeToBotChanges: () => () => {}
}))

const { countActivityInboxUnresolvedAgents, resolveAmpNeedYouSnapshot } =
  await import('./amp-need-you')

const NOW = 1_000_000

function makeBot(id: string, hostId: ExecutionHostId, paused = false): Bot {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: tests read only id, hostId, paused.
  return { id, hostId, paused } as unknown as Bot
}

function makeAccessRequest(
  requestId: string,
  botId: string,
  hostId: ExecutionHostId,
  expiresAt = NOW + 60_000
): HostAccessRequest {
  return {
    requestId,
    botId,
    hostId,
    source: 'slack',
    workspaceId: 'ws-1',
    workspaceName: 'Workspace',
    requester: { id: 'u1', name: 'User', handle: 'user', detail: 'u@example.com' },
    createdAt: NOW - 1000,
    expiresAt
  }
}

function makeRuntimeStatus(
  environmentId: string,
  verification: 'checking' | 'verified' | 'unavailable' | 'blocked',
  transport: 'unknown' | 'connecting' | 'ready' | 'disconnected',
  capabilities: RuntimeStatus['capabilities'] = [BOTS_MOBILE_RUNTIME_CAPABILITY]
): RuntimeEnvironmentStatus {
  const status: RuntimeStatus | null =
    verification === 'verified'
      ? {
          runtimeId: `rt-${environmentId}`,
          rendererGraphEpoch: 1,
          graphStatus: 'ready',
          authoritativeWindowId: 1,
          liveTabCount: 1,
          liveLeafCount: 1,
          capabilities
        }
      : null
  return {
    status,
    checkedAt: NOW,
    snapshot: {
      environmentId,
      pairingRevision: 1,
      sequence: 1,
      checkedAt: NOW,
      status,
      verification,
      transport
    }
  }
}

function makeAgentEntry(overrides: Partial<AgentStatusEntry> = {}): AgentStatusEntry {
  return {
    state: 'done',
    prompt: '',
    updatedAt: NOW,
    stateStartedAt: NOW - 1000,
    agentType: 'claude',
    paneKey: 'tab-1:leaf-1',
    terminalTitle: 'claude',
    stateHistory: [],
    ...overrides
  }
}

function makeUnresolvedSource(
  entries: Record<string, AgentStatusEntry>,
  {
    acked = {},
    runtimeOrchestration
  }: {
    acked?: Record<string, number>
    runtimeOrchestration?: AppState['runtimeAgentOrchestrationByPaneKey']
  } = {}
) {
  const rows = Object.keys(entries)
  const map = new Map(Object.entries(entries))
  const statuses = Object.assign(map, {
    projection: { rowWorktree: (paneKey: string) => (rows.includes(paneKey) ? 'wt-1' : null) }
  })
  return {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: selector reads only entries(), get() and projection.rowWorktree.
    agentStatusByPaneKey: statuses as unknown as AppState['agentStatusByPaneKey'],
    migrationUnsupportedByPtyId: {},
    acknowledgedAgentsByPaneKey: acked,
    activityClearedAtByPaneKey: {},
    ...(runtimeOrchestration ? { runtimeAgentOrchestrationByPaneKey: runtimeOrchestration } : {})
  }
}

beforeEach(() => {
  catalogState.bots = []
  catalogState.hostState = new Map()
  catalogState.hostListed = {}
  catalogState.hostListFailed = {}
  catalogState.needsYou = {}
})

describe('resolveAmpNeedYouSnapshot', () => {
  it('marks unhydrated catalogs, reconnecting runtimes, or unlisted live bot hosts as pending-sync', () => {
    const remoteHost = toRuntimeExecutionHostId('env-1')
    const baseInput = {
      agentCount: 0,
      botsEnabled: true,
      accessRequests: [],
      runtimeEnvironmentCatalogHydrated: false,
      runtimeEnvironments: [],
      runtimeStatusByEnvironmentId: new Map<string, RuntimeEnvironmentStatus>(),
      now: NOW
    }
    expect(resolveAmpNeedYouSnapshot(baseInput)).toEqual({
      count: 0,
      syncState: 'pending-sync',
      unsyncedHosts: []
    })

    const checking = resolveAmpNeedYouSnapshot({
      ...baseInput,
      runtimeEnvironmentCatalogHydrated: true,
      runtimeEnvironments: [{ id: 'env-1', name: 'Mac mini' }],
      runtimeStatusByEnvironmentId: new Map([
        ['env-1', makeRuntimeStatus('env-1', 'checking', 'connecting')]
      ])
    })
    expect(checking).toEqual({
      count: 0,
      syncState: 'pending-sync',
      unsyncedHosts: ['Mac mini']
    })

    catalogState.hostState.set(remoteHost, 'live')
    catalogState.hostListed[remoteHost] = false
    const unlisted = resolveAmpNeedYouSnapshot({
      ...baseInput,
      runtimeEnvironmentCatalogHydrated: true,
      runtimeEnvironments: [{ id: 'env-1', name: 'Mac mini' }],
      runtimeStatusByEnvironmentId: new Map([
        ['env-1', makeRuntimeStatus('env-1', 'verified', 'ready')]
      ])
    })
    expect(unlisted).toEqual({
      count: 0,
      syncState: 'pending-sync',
      unsyncedHosts: ['Mac mini']
    })
  })

  it('gives offline precedence over pending-sync and deduplicates unsynced host names', () => {
    const snapshot = resolveAmpNeedYouSnapshot({
      agentCount: 1,
      botsEnabled: true,
      accessRequests: [],
      runtimeEnvironmentCatalogHydrated: false,
      runtimeEnvironments: [
        { id: 'env-mini', name: 'Mac mini' },
        { id: 'env-mbp', name: 'Build Box' }
      ],
      runtimeStatusByEnvironmentId: new Map([
        ['env-mini', makeRuntimeStatus('env-mini', 'unavailable', 'ready')],
        ['env-mbp', makeRuntimeStatus('env-mbp', 'checking', 'connecting')]
      ]),
      now: NOW
    })

    expect(snapshot).toEqual({
      count: 1,
      syncState: 'offline',
      unsyncedHosts: ['Mac mini', 'Build Box']
    })
  })

  it('sums agent asks, live bot items, and deduplicated live access requests when synced', () => {
    const remoteHost = toRuntimeExecutionHostId('env-1')
    catalogState.bots = [
      makeBot('bot-a', LOCAL_EXECUTION_HOST_ID),
      makeBot('bot-b', remoteHost),
      makeBot('bot-paused', remoteHost, true)
    ]
    catalogState.hostState.set(LOCAL_EXECUTION_HOST_ID, 'live')
    catalogState.hostListed[LOCAL_EXECUTION_HOST_ID] = true
    catalogState.hostState.set(remoteHost, 'live')
    catalogState.hostListed[remoteHost] = true
    catalogState.needsYou[`${LOCAL_EXECUTION_HOST_ID}/bot-a`] = 2
    catalogState.needsYou[`${remoteHost}/bot-b`] = 3
    catalogState.needsYou[`${remoteHost}/bot-paused`] = 5

    const snapshot = resolveAmpNeedYouSnapshot({
      agentCount: 1,
      botsEnabled: true,
      accessRequests: [
        makeAccessRequest('req-1', 'bot-b', remoteHost, NOW + 5_000),
        makeAccessRequest('req-1', 'bot-b', remoteHost, NOW + 5_000),
        makeAccessRequest('req-expired', 'bot-b', remoteHost, NOW - 10)
      ],
      runtimeEnvironmentCatalogHydrated: true,
      runtimeEnvironments: [{ id: 'env-1', name: 'Mac mini' }],
      runtimeStatusByEnvironmentId: new Map([
        ['env-1', makeRuntimeStatus('env-1', 'verified', 'ready')]
      ]),
      now: NOW
    })

    expect(snapshot).toEqual({
      count: 7,
      syncState: 'synced',
      unsyncedHosts: []
    })
  })
})

describe('countActivityInboxUnresolvedAgents', () => {
  it('excludes child workers and completed turns while keeping live asks even when acknowledged', () => {
    const source = makeUnresolvedSource(
      {
        waitingAcked: makeAgentEntry({ state: 'waiting', stateStartedAt: NOW - 100 }),
        blockedLive: makeAgentEntry({ state: 'blocked', stateStartedAt: NOW - 100 }),
        doneUnread: makeAgentEntry({ state: 'done', stateStartedAt: NOW - 100 }),
        childWorker: makeAgentEntry({
          state: 'waiting',
          orchestration: { taskId: 't1', dispatchId: 'd1' }
        }),
        runtimeChild: makeAgentEntry({ state: 'waiting' }),
        failedUnread: makeAgentEntry({
          state: 'done',
          mainAgent: { state: 'done', outcome: 'failure', stateStartedAt: NOW - 100 },
          stateStartedAt: NOW - 100
        }),
        failedAcked: makeAgentEntry({
          state: 'done',
          mainAgent: { state: 'done', outcome: 'failure', stateStartedAt: NOW - 100 },
          stateStartedAt: NOW - 100
        })
      },
      {
        acked: { waitingAcked: NOW, failedAcked: NOW },
        runtimeOrchestration: {
          runtimeChild: { taskId: 't2', dispatchId: 'd2', displayName: 'worker' }
        }
      }
    )

    expect(countActivityInboxUnresolvedAgents(source, NOW)).toBe(3)
  })
})
