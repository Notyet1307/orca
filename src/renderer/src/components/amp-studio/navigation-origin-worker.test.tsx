// @vitest-environment happy-dom
import { cleanup, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { stubBots } from '@/component-fixtures/fixture-bots'
import { fixtureCos } from '@/component-fixtures/fixture-bot-panel'
import { subscribeThroughCall } from '@/component-fixtures/fixture-runtime-subscribe'
import { structuredSessionOpenFeedback } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import { useBotLinkItemTarget } from '@/lib/agent-session/open/bot-link-item-target'
import { publishBots, setBotHostListing } from '@/lib/bot-catalog-snapshot'
import { openOrchestrationWorker, revealWorkerPane } from '@/lib/open-orchestration-worker'
import { clearRuntimeCompatibilityCache } from '@/runtime/rpc/compatibility/runtime-compatibility-cache'
import { useAppStore } from '@/store'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { makeWorktree } from '@/store/slices/worktrees/worktree.test-fixture'
import { structuredAgentSessionTabId } from '../../../../shared/agent-session/view/structured-agent-session-projection'
import { RUNTIME_PROTOCOL_VERSION } from '../../../../shared/remote-runtime/protocol/protocol-version'
import { toRemoteRuntimePtyId } from '../../../../shared/remote-runtime/remote-runtime-pty-id'
import type { Repo } from '../../../../shared/repository/repo-types'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import {
  openRepoWorkspaceFromBotChat,
  readAmpNavigationOrigin,
  recordAmpNavigationOrigin,
  resetAllAmpNavigationOrigins,
  returnToAmpNavigationOrigin
} from './navigation-origin'

const bot = { ...fixtureCos, name: '工程小管家' }
const botWorktreeId = folderWorkspaceKey(bot.folderWorkspaceId)
const topicASessionId = 'sess-topic-a'
const topicATabId = structuredAgentSessionTabId(topicASessionId)
const topicBSessionId = 'sess-topic-b'

const makeRepo = (overrides: Partial<Repo> & Pick<Repo, 'id' | 'path' | 'displayName'>): Repo => ({
  badgeColor: '#247a4d',
  addedAt: 1,
  kind: 'git',
  ...overrides
})

const makeMainWt = (
  repo: Pick<Repo, 'id' | 'path'>,
  overrides: Partial<Parameters<typeof makeWorktree>[0]> = {}
) =>
  makeWorktree({
    id: `${repo.id}::${repo.path}`,
    repoId: repo.id,
    path: repo.path,
    branch: 'refs/heads/main',
    isMainWorktree: true,
    displayName: 'main',
    ...overrides
  })

const sampleRepo = makeRepo({
  id: 'repo-scroll-lab',
  path: '/Users/test/Developer/scroll-video-lab',
  displayName: 'scroll-video-lab'
})
const sampleWorktree = makeMainWt(sampleRepo, { branch: 'main' })
const featureWorktree = makeMainWt(
  { id: sampleRepo.id, path: '/Users/test/orca/workspaces/scroll-video-lab/feat-polish' },
  { branch: 'refs/heads/feat/polish', isMainWorktree: false, displayName: 'feat-polish' }
)

function setWorktreeChatTabs(
  worktreeId: string,
  groupId: string,
  entries: readonly [sessionId: string, label: string][]
): void {
  const tabs = entries.map(([entityId, label], sortOrder) => ({
    id: structuredAgentSessionTabId(entityId),
    entityId,
    groupId,
    worktreeId,
    contentType: 'agent-session' as const,
    label,
    customLabel: null,
    color: null,
    sortOrder,
    createdAt: sortOrder + 1,
    agentSessionAgent: 'claude' as const
  }))
  const s = useAppStore.getState()
  useAppStore.setState({
    groupsByWorktree: {
      ...s.groupsByWorktree,
      [worktreeId]: [
        {
          id: groupId,
          worktreeId,
          activeTabId: tabs[0]?.id ?? null,
          tabOrder: tabs.map((t) => t.id)
        }
      ]
    },
    activeGroupIdByWorktree: { ...s.activeGroupIdByWorktree, [worktreeId]: groupId },
    unifiedTabsByWorktree: { ...s.unifiedTabsByWorktree, [worktreeId]: tabs }
  })
}

function stubRuntimeCall(
  handler: (req: { method: string; params?: unknown }) => Promise<unknown>
): void {
  const existing: unknown = Reflect.get(window.api, 'runtime')
  Reflect.set(window.api, 'runtime', {
    ...(typeof existing === 'object' && existing !== null ? existing : {}),
    call: handler
  })
}

function setupBotHarness(): void {
  const existingApi: unknown = Reflect.get(window, 'api')
  Reflect.set(window, 'api', {
    ...(typeof existingApi === 'object' && existingApi !== null ? existingApi : {}),
    ui: { set: async () => {} },
    gh: { enqueuePRRefresh: async () => {} },
    runtime: { subscribe: subscribeThroughCall }
  })
  stubBots([bot])
  useAppStore.setState({
    activeView: 'terminal',
    activeWorktreeId: botWorktreeId,
    activeWorkspaceKey: botWorktreeId,
    activeWorkspaceExecutionHostId: 'local',
    activeRepoId: null,
    repos: [sampleRepo],
    worktreesByRepo: { [sampleRepo.id]: [sampleWorktree, featureWorktree] },
    folderWorkspaces: [
      makeFolderWorkspace({
        id: bot.folderWorkspaceId,
        projectGroupId: 'bots',
        name: bot.name,
        folderPath: `/Users/test/.orca/bots/${bot.folder}`
      })
    ]
  })
  setWorktreeChatTabs(botWorktreeId, 'g-bot', [
    [topicASessionId, '建仓与流水线方案'],
    [topicBSessionId, '协议重构讨论']
  ])
}

afterEach(() => {
  cleanup()
  resetAllAmpNavigationOrigins()
  useBotLinkItemTarget.setState({ target: null, prompt: null })
  publishBots([], undefined, 'runtime:mini')
  setBotHostListing({ hosts: [{ hostId: 'local', state: 'live' }], updateNeeded: [] })
  clearRuntimeCompatibilityCache()
})

describe('AMP Studio worker open and closed-tab origin return invariants', () => {
  it('aligns paired-host worker dispatch, handed-over reveal, gone-terminal fallback, retry, non-navigated RPC, and closed-tab return', async () => {
    clearRuntimeCompatibilityCache()
    setupBotHarness()
    setBotHostListing({
      hosts: [
        { hostId: 'local', state: 'live' },
        { hostId: 'runtime:mini', state: 'live' }
      ],
      updateNeeded: []
    })
    publishBots([], undefined, 'local')
    publishBots([bot], undefined, 'runtime:mini')
    const miniRepo = makeRepo({
      id: 'api',
      path: '/mini/api',
      displayName: 'Mini API',
      executionHostId: 'runtime:mini'
    })
    const miniWt = makeMainWt(miniRepo, {
      hostId: 'runtime:mini',
      runtimeOwnerEnvironmentId: 'mini'
    })
    const workerTabId = 'tab-mini-worker'
    const remotePtyId = toRemoteRuntimePtyId('term_worker_1', 'mini')
    Reflect.set(window.api, 'runtimeEnvironments', {
      call: async ({ method }: { method: string }) => ({
        ok: true,
        result:
          method === 'status.get'
            ? {
                runtimeProtocolVersion: RUNTIME_PROTOCOL_VERSION,
                minCompatibleRuntimeClientVersion: 1,
                capabilities: []
              }
            : method === 'orchestration.partyOpen' || method === 'orchestration.partyLocation'
              ? { location: { kind: 'terminal', handle: 'term_worker_1' } }
              : {}
      })
    })
    useAppStore.setState({
      activeView: 'terminal',
      activeWorktreeId: botWorktreeId,
      activeWorkspaceKey: botWorktreeId,
      activeWorkspaceExecutionHostId: 'runtime:mini',
      repos: [miniRepo],
      worktreesByRepo: { api: [miniWt] },
      folderWorkspaces: [
        makeFolderWorkspace({
          id: bot.folderWorkspaceId,
          projectGroupId: 'bots',
          name: bot.name,
          folderPath: `/mini/.orca/bots/${bot.folder}`,
          executionHostId: 'runtime:mini'
        })
      ],
      tabsByWorktree: {
        [miniWt.id]: [
          {
            id: workerTabId,
            ptyId: remotePtyId,
            worktreeId: miniWt.id,
            title: 'Worker',
            customTitle: null,
            color: null,
            sortOrder: 0,
            createdAt: 1
          }
        ]
      },
      ptyIdsByTabId: { [workerTabId]: [remotePtyId] },
      terminalLayoutsByTabId: {}
    })

    const flush = async (): Promise<void> => {
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    }
    const open = (
      dispatchId: string,
      worktreeId: string | null,
      chatSessionId: string | null,
      target: { kind: 'local' } | { kind: 'environment'; environmentId: string }
    ) =>
      openOrchestrationWorker(
        { dispatchId, title: dispatchId, worktreeId, chatSessionId, host: 'local' },
        target
      )
    const expectLandedOnMini = async (): Promise<void> => {
      await waitFor(() => {
        expect(useAppStore.getState().activeWorktreeId).toBe(miniWt.id)
        expect(useAppStore.getState().activeWorkspaceExecutionHostId).toBe('runtime:mini')
      })
    }

    open('disp-mini-1', miniWt.id, null, { kind: 'environment', environmentId: 'mini' })
    await expectLandedOnMini()
    expect(
      readAmpNavigationOrigin(miniWt.id, useAppStore.getState().activeWorkspaceExecutionHostId)
    ).toMatchObject({
      botId: bot.id,
      originWorktreeId: botWorktreeId,
      originHostId: 'runtime:mini',
      originSessionId: topicASessionId
    })
    expect(readAmpNavigationOrigin(miniWt.id, null)?.originHostId).toBe('runtime:mini')
    expect(readAmpNavigationOrigin(miniWt.id, 'local')).toBeNull()
    expect(
      returnToAmpNavigationOrigin(miniWt.id, useAppStore.getState().activeWorkspaceExecutionHostId)
    ).toBe(true)
    expect(useAppStore.getState().activeWorktreeId).toBe(botWorktreeId)

    resetAllAmpNavigationOrigins()
    open('disp-mini-null-wt', null, null, { kind: 'environment', environmentId: 'mini' })
    await expectLandedOnMini()
    expect(readAmpNavigationOrigin(miniWt.id, 'runtime:mini')?.originSessionId).toBe(
      topicASessionId
    )
    expect(returnToAmpNavigationOrigin(miniWt.id, 'runtime:mini')).toBe(true)

    resetAllAmpNavigationOrigins()
    revealWorkerPane(botWorktreeId, null, 'runtime:mini')
    expect(readAmpNavigationOrigin(botWorktreeId, 'runtime:mini')).toBeNull()

    revealWorkerPane(miniWt.id, `${workerTabId}:leaf-1`, undefined)
    expect(useAppStore.getState().activeWorktreeId).toBe(miniWt.id)
    expect(useAppStore.getState().activeWorkspaceExecutionHostId).toBe('runtime:mini')
    expect(readAmpNavigationOrigin(miniWt.id, 'runtime:mini')?.originHostId).toBe('runtime:mini')
    expect(readAmpNavigationOrigin(miniWt.id, 'local')).toBeNull()
    expect(returnToAmpNavigationOrigin(miniWt.id, 'runtime:mini')).toBe(true)
    expect(useAppStore.getState().activeWorktreeId).toBe(botWorktreeId)

    publishBots([], undefined, 'runtime:mini')
    setBotHostListing({ hosts: [{ hostId: 'local', state: 'live' }], updateNeeded: [] })
    clearRuntimeCompatibilityCache()

    setupBotHarness()
    let resolveTranscript!: (value: unknown) => void
    const transcriptReply = new Promise((resolve) => (resolveTranscript = resolve))
    stubRuntimeCall(async ({ method }) =>
      method === 'orchestration.partyOpen' || method === 'orchestration.partyLocation'
        ? { ok: true, result: { location: null, lost: 'terminal' } }
        : method === 'orchestration.workerTranscript'
          ? transcriptReply
          : { ok: true, result: {} }
    )
    open('disp-local-gone', sampleWorktree.id, null, { kind: 'local' })
    await flush()
    resolveTranscript({ ok: true, result: { transcript: null } })
    await waitFor(() => expect(useAppStore.getState().activeWorktreeId).toBe(sampleWorktree.id))
    expect(readAmpNavigationOrigin(sampleWorktree.id, 'local')?.originSessionId).toBe(
      topicASessionId
    )
    expect(returnToAmpNavigationOrigin(sampleWorktree.id, 'local')).toBe(true)
    expect(useAppStore.getState().activeWorktreeId).toBe(botWorktreeId)

    resetAllAmpNavigationOrigins()
    let retryOpen: (() => void) | undefined
    const unavailableSpy = vi
      .spyOn(structuredSessionOpenFeedback, 'unavailable')
      .mockImplementation((_agent, context) => {
        retryOpen = context?.retry
      })
    const workerChatId = 'sess-worker-chat'
    stubRuntimeCall(async () => ({ ok: false, error: { code: 'unreachable', message: 'offline' } }))
    try {
      open('disp-chat-retry', sampleWorktree.id, workerChatId, { kind: 'local' })
      await waitFor(() => expect(retryOpen).toBeTypeOf('function'))
      expect(readAmpNavigationOrigin(sampleWorktree.id, 'local')).toBeNull()
      setWorktreeChatTabs(sampleWorktree.id, 'g-wt', [[workerChatId, 'Worker chat']])
      retryOpen?.()
      await waitFor(() => expect(useAppStore.getState().activeWorktreeId).toBe(sampleWorktree.id))
      expect(readAmpNavigationOrigin(sampleWorktree.id, 'local')?.originSessionId).toBe(
        topicASessionId
      )
      expect(returnToAmpNavigationOrigin(sampleWorktree.id, 'local')).toBe(true)
      expect(useAppStore.getState().activeWorktreeId).toBe(botWorktreeId)

      resetAllAmpNavigationOrigins()
      const notNavigatedFocus = {
        handle: 'term_unloaded',
        tabId: 't-unloaded',
        worktreeId: sampleWorktree.id,
        navigated: false
      }
      stubRuntimeCall(async ({ method }) => ({
        ok: true,
        result:
          method === 'orchestration.partyOpen' || method === 'orchestration.partyLocation'
            ? { location: { kind: 'terminal', handle: 'term_unloaded' } }
            : method === 'terminal.focus'
              ? { focus: notNavigatedFocus }
              : {}
      }))
      open('disp-not-navigated', null, null, { kind: 'local' })
      useAppStore
        .getState()
        .setActiveWorktree(featureWorktree.id, 'local', { skipActivationSpawn: true })
      await flush()
      expect(useAppStore.getState().activeWorktreeId).toBe(featureWorktree.id)
      expect(readAmpNavigationOrigin(featureWorktree.id, 'local')).toBeNull()
      expect(readAmpNavigationOrigin(sampleWorktree.id, 'local')).toBeNull()

      setupBotHarness()
      useBotLinkItemTarget.setState({ target: null, prompt: null })
      expect(openRepoWorkspaceFromBotChat(sampleRepo, { messageItemId: 'msg-closed' })).toBe(true)
      setWorktreeChatTabs(botWorktreeId, 'g-bot', [[topicBSessionId, '协议重构讨论']])
      let resolveReveal!: (value: unknown) => void
      const revealReply = new Promise((resolve) => (resolveReveal = resolve))
      stubRuntimeCall(async ({ method }) =>
        method === 'orchestration.partyLocation'
          ? {
              ok: true,
              result: {
                location: { kind: 'chat', sessionId: topicASessionId, worktreeId: botWorktreeId }
              }
            }
          : method === 'agentSession.reveal'
            ? revealReply
            : { ok: true, result: {} }
      )
      expect(returnToAmpNavigationOrigin(sampleWorktree.id, 'local')).toBe(false)
      expect(useAppStore.getState().activeWorktreeId).toBe(sampleWorktree.id)
      expect(useBotLinkItemTarget.getState().target).toBeNull()
      setWorktreeChatTabs(botWorktreeId, 'g-bot', [
        [topicBSessionId, '协议重构讨论'],
        [topicASessionId, '建仓与流水线方案']
      ])
      resolveReveal({
        ok: true,
        result: {
          ok: true,
          sessionId: topicASessionId,
          workspaceId: botWorktreeId,
          agent: 'claude'
        }
      })
      await waitFor(() => expect(useAppStore.getState().activeWorktreeId).toBe(botWorktreeId))
      expect(useAppStore.getState().groupsByWorktree[botWorktreeId]?.[0]?.activeTabId).toBe(
        topicATabId
      )
      expect(useBotLinkItemTarget.getState().target).toEqual({
        sessionId: topicASessionId,
        itemId: 'msg-closed',
        fallback: 'top'
      })

      setupBotHarness()
      useBotLinkItemTarget.setState({ target: null, prompt: null })
      const sharedFolderId = `shared~share1~${bot.folderWorkspaceId}`
      const sharedBotWorktreeId = folderWorkspaceKey(sharedFolderId)
      useAppStore.setState({
        folderWorkspaces: [
          makeFolderWorkspace({
            id: bot.folderWorkspaceId,
            projectGroupId: 'bots',
            name: bot.name,
            folderPath: `/Users/test/.orca/bots/${bot.folder}`
          }),
          makeFolderWorkspace({
            id: sharedFolderId,
            projectGroupId: 'bots',
            name: bot.name,
            folderPath: '/Users/test/.orca/bots/shared-bot'
          })
        ],
        activeWorktreeId: sampleWorktree.id,
        activeWorkspaceExecutionHostId: 'local'
      })
      setWorktreeChatTabs(sharedBotWorktreeId, 'g-shared', [['sess-home', 'Home']])
      setWorktreeChatTabs(botWorktreeId, 'g-bot', [[topicASessionId, '建仓与流水线方案']])
      recordAmpNavigationOrigin(sampleWorktree.id, 'local', {
        botId: bot.id,
        botName: bot.name,
        botHostId: 'local',
        isOwnWorkspace: false,
        originWorktreeId: sharedBotWorktreeId,
        originHostId: 'local',
        originTabId: 'stale-shared-tab',
        originSessionId: topicASessionId,
        originMessageItemId: 'msg-42',
        topicLabel: '建仓与流水线方案',
        recordedAt: 1
      })
      expect(returnToAmpNavigationOrigin(sampleWorktree.id, 'local')).toBe(false)
      await waitFor(() =>
        expect(useBotLinkItemTarget.getState().target).toEqual({
          sessionId: topicASessionId,
          itemId: 'msg-42',
          fallback: 'top'
        })
      )
      expect(useAppStore.getState().activeWorktreeId).toBe(botWorktreeId)
      expect(useAppStore.getState().groupsByWorktree[botWorktreeId]?.[0]?.activeTabId).toBe(
        topicATabId
      )
    } finally {
      unavailableSpy.mockRestore()
    }
  })
})
