// @vitest-environment happy-dom
import { useRef, useState } from 'react'
import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { stubBots } from '@/component-fixtures/fixture-bots'
import { fixtureCos } from '@/component-fixtures/fixture-bot-panel'
import { subscribeThroughCall } from '@/component-fixtures/fixture-runtime-subscribe'
import { structuredAgentSessionDraftScopeKey } from '@/components/native-chat/drafts/native-chat-draft-scope'
import {
  readNativeChatDraftCache,
  writeNativeChatDraftCache
} from '@/components/native-chat/drafts/native-chat-draft-views'
import type { NativeChatMessageSlot } from '@/components/native-chat/conversation/slots/native-chat-transcript-slots'
import {
  useNativeChatNavigation,
  useNativeChatNavigationRequest
} from '@/components/native-chat/viewport/navigation/use-native-chat-transcript-navigation'
import { structuredSessionOpenFeedback } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import {
  targetBotLinkItem,
  useBotLinkItemTarget
} from '@/lib/agent-session/open/bot-link-item-target'
import { openOrchestrationWorker, revealWorkerPane } from '@/lib/open-orchestration-worker'
import { publishBots, setBotHostListing } from '@/lib/bot-catalog-snapshot'
import { clearRuntimeCompatibilityCache } from '@/runtime/rpc/compatibility/runtime-compatibility-cache'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { makeWorktree } from '@/store/slices/worktrees/worktree.test-fixture'
import { useAppStore } from '@/store'
import { structuredAgentSessionTabId } from '../../../../shared/agent-session/view/structured-agent-session-projection'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'
import { resolveWorkspaceAgent } from '../../../../shared/bots/workspace-agent-resolution'
import { RUNTIME_PROTOCOL_VERSION } from '../../../../shared/remote-runtime/protocol/protocol-version'
import { toRemoteRuntimePtyId } from '../../../../shared/remote-runtime/remote-runtime-pty-id'
import type { Repo } from '../../../../shared/repository/repo-types'
import {
  OWNER_VIEW_ACCOUNT,
  personWorkspaceKey
} from '../../../../shared/workspace/identity/person-workspace-key'
import { teammateViewHostId } from '../../../../shared/workspace/identity/teammate-view-owner-name'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import {
  activeTopicOwnerAccountId,
  buildRepoLookup,
  buildTopicLookup,
  findWorktreeByExactBranch,
  resolveInlineEntity
} from './NativeChatInlineEntityChip'
import { resetAmpMemoryFocusTarget } from './amp-memory-focus-intent'
import {
  captureCurrentBotOriginForTargetWorkspace,
  clearAmpNavigationOrigin,
  openRepoRegistrationFromBotChat,
  openRepoWorkspaceFromBotChat,
  readAmpNavigationOrigin,
  resetAllAmpNavigationOrigins,
  resolveMessageItemIdFromElement,
  resolveRepoRegistrationForHost,
  returnToAmpNavigationOrigin,
  selectWorktreesForRepoRegistration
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

const sampleRepo: Repo = makeRepo({
  id: 'repo-scroll-lab',
  path: '/Users/test/Developer/scroll-video-lab',
  displayName: 'scroll-video-lab'
})

const sampleWorktree = makeMainWt(sampleRepo, { branch: 'main' })
const makePersonKey = (accountId: string) =>
  personWorkspaceKey({ folderWorkspaceId: bot.folderWorkspaceId, botId: bot.id, accountId })

const featureWorktree = makeMainWt(
  { id: sampleRepo.id, path: '/Users/test/orca/workspaces/scroll-video-lab/feat-polish' },
  { branch: 'refs/heads/feat/polish', isMainWorktree: false, displayName: 'feat-polish' }
)

const makeTopicChat = (overrides: Partial<BotChatTreeChat> = {}): BotChatTreeChat => ({
  chatId: topicBSessionId,
  title: '协议重构讨论',
  origin: 'side',
  live: 'idle',
  lastActiveAt: 100,
  unread: false,
  closed: false,
  running: [],
  runningTotal: 0,
  finished: [],
  finishedTotal: 0,
  failedTotal: 0,
  ...overrides
})
const sideTopicChat = makeTopicChat()

function setWorktreeChatTabs(
  worktreeId: string,
  groupId: string,
  entries: readonly [sessionId: string, label: string][],
  executionHostId?: `runtime:${string}`
): void {
  const tabs = entries.map(([entityId, label], sortOrder) => ({
    id: structuredAgentSessionTabId(entityId),
    entityId,
    groupId,
    worktreeId,
    ...(executionHostId ? { executionHostId } : {}),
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

function setupBotNavigationHarness(): void {
  const existingApi: unknown = Reflect.get(window, 'api')
  Reflect.set(window, 'api', {
    ...(typeof existingApi === 'object' && existingApi !== null ? existingApi : {}),
    ui: { set: async () => {} },
    gh: { enqueuePRRefresh: async () => {} },
    runtime: { subscribe: subscribeThroughCall }
  })
  stubBots([bot], undefined, {
    results: {
      'bots.chatTree': { chats: [sideTopicChat], workspaceChats: {} },
      'bots.chats.seen': {}
    }
  })
  writeNativeChatDraftCache(
    structuredAgentSessionDraftScopeKey(topicASessionId),
    '待补充的验收备注草稿'
  )
  useAppStore.setState({
    activeView: 'terminal',
    activeWorktreeId: botWorktreeId,
    activeWorkspaceKey: botWorktreeId,
    activeWorkspaceExecutionHostId: 'local',
    activeRepoId: null,
    rightSidebarOpen: true,
    rightSidebarTab: 'bot-activity',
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
  resetAmpMemoryFocusTarget()
  useBotLinkItemTarget.setState({ target: null, prompt: null })
  writeNativeChatDraftCache(structuredAgentSessionDraftScopeKey(topicASessionId), '')
})

describe('AMP Studio navigation origin and identity invariants', () => {
  it('captures and restores owner and teammate logical workspace, host, session, message anchor, and draft', () => {
    setupBotNavigationHarness()

    const anchorParent = document.createElement('div')
    anchorParent.dataset.nativeChatFindEntry = 'msg-42'
    const anchorLeaf = document.createElement('span')
    anchorParent.appendChild(anchorLeaf)
    expect(resolveMessageItemIdFromElement(anchorLeaf)).toBe('msg-42')

    expect(openRepoWorkspaceFromBotChat(sampleRepo, { messageItemId: 'msg-42' })).toBe(true)
    expect(useAppStore.getState().activeWorktreeId).toBe(sampleWorktree.id)
    expect(readAmpNavigationOrigin(sampleWorktree.id, 'local')).toMatchObject({
      originWorktreeId: botWorktreeId,
      originHostId: 'local',
      originSessionId: topicASessionId,
      originTabId: topicATabId,
      originMessageItemId: 'msg-42',
      topicLabel: '建仓与流水线方案'
    })

    expect(returnToAmpNavigationOrigin(sampleWorktree.id, 'local')).toBe(true)
    expect(useAppStore.getState().activeWorktreeId).toBe(botWorktreeId)
    expect(useBotLinkItemTarget.getState().target).toEqual({
      sessionId: topicASessionId,
      itemId: 'msg-42',
      fallback: 'top'
    })
    expect(readNativeChatDraftCache(structuredAgentSessionDraftScopeKey(topicASessionId))).toBe(
      '待补充的验收备注草稿'
    )

    const teammateKey = makePersonKey('teammate')
    const teammateHost = teammateViewHostId(teammateKey)
    const teammateSideSession = 'sess-teammate-side'
    const teammateSideTab = structuredAgentSessionTabId(teammateSideSession)
    writeNativeChatDraftCache(
      structuredAgentSessionDraftScopeKey(teammateSideSession),
      'teammate unsent draft'
    )
    stubBots([
      {
        ...bot,
        shares: [
          {
            kind: 'account',
            shareId: 'share-1',
            accountId: 'teammate',
            name: 'Teammate',
            email: 'teammate@example.com',
            addedAt: 1,
            homeSessionId: 'sess-teammate-home'
          }
        ]
      }
    ])
    useAppStore.setState({
      activeView: 'terminal',
      activeWorktreeId: teammateKey,
      activeWorkspaceKey: teammateKey,
      activeWorkspaceExecutionHostId: teammateHost
    })
    setWorktreeChatTabs(
      teammateKey,
      'g-teammate',
      [[teammateSideSession, 'Teammate topic']],
      teammateHost
    )

    expect(openRepoWorkspaceFromBotChat(sampleRepo, { messageItemId: 'msg-99' })).toBe(true)
    expect(readAmpNavigationOrigin(sampleWorktree.id, 'local')).toMatchObject({
      originWorktreeId: teammateKey,
      originHostId: teammateHost,
      originSessionId: teammateSideSession,
      originTabId: teammateSideTab,
      originMessageItemId: 'msg-99',
      topicLabel: 'Teammate topic'
    })

    expect(returnToAmpNavigationOrigin(sampleWorktree.id, 'local')).toBe(true)
    expect(useAppStore.getState().activeWorktreeId).toBe(teammateKey)
    expect(useAppStore.getState().activeWorkspaceExecutionHostId).toBe(teammateHost)
    expect(useBotLinkItemTarget.getState().target).toEqual({
      sessionId: teammateSideSession,
      itemId: 'msg-99',
      fallback: 'top'
    })
    expect(readNativeChatDraftCache(structuredAgentSessionDraftScopeKey(teammateSideSession))).toBe(
      'teammate unsent draft'
    )
    writeNativeChatDraftCache(structuredAgentSessionDraftScopeKey(teammateSideSession), '')
  })

  it('pages all older history and lands on row 1 for AMP top-fallback returns while preserving bottom fallback for default bot links', async () => {
    const makeSlot = (id: string): NativeChatMessageSlot => ({
      kind: 'message',
      message: { id, role: 'user', source: 'transcript', timestamp: null, blocks: [] },
      turnKey: undefined,
      activeTurnIsWorking: false,
      trailingRun: false,
      receipt: undefined,
      status: undefined,
      folded: false,
      drawsMessage: true,
      turnFolds: false,
      turnDiff: undefined,
      estimatedHeight: 24
    })

    const initialSlots = [makeSlot('row-201'), makeSlot('row-275')]
    const olderSlots = [makeSlot('row-1'), makeSlot('row-200')]
    const scrollToBottom = vi.fn()
    const holdHistory = vi.fn()
    const releaseHistory = vi.fn()
    const readerLeavesEnd = vi.fn()

    function PaginatedProbe(): React.JSX.Element {
      const [slots, setSlots] = useState<NativeChatMessageSlot[]>(initialSlots)
      const loadedRef = useRef(false)
      const scrollRef = useRef<HTMLDivElement | null>(null)
      const request = useNativeChatNavigationRequest(slots, topicASessionId, true)

      useNativeChatNavigation({
        request,
        rail: { items: [], onActivate: vi.fn() },
        slots,
        waitingSlots: [],
        conversation: slots.map((entry) => entry.message),
        subagentRows: new Map(),
        roster: undefined,
        journalItems: undefined,
        subagentId: null,
        transcriptKey: topicASessionId,
        session: { sessionId: topicASessionId, readPhase: 'ready', returnToLive: undefined },
        isVisible: true,
        loadEarlier: async () => {
          if (loadedRef.current) {
            return 'exhausted'
          }
          loadedRef.current = true
          setSlots((prev) => [...olderSlots, ...prev])
          return 'applied'
        },
        holdHistory,
        releaseHistory,
        scrollRef,
        scrollMessageToTop: vi.fn(),
        readerLeavesEnd,
        readerAtEnd: () => false,
        scrollToBottom
      })
      return <div data-landed-rail={request.railJump?.messageId ?? ''} />
    }

    useBotLinkItemTarget.setState({
      target: { sessionId: topicASessionId, fallback: 'top' },
      prompt: null
    })
    const first = render(<PaginatedProbe />)
    await waitFor(() =>
      expect(first.container.querySelector('[data-landed-rail="row-1"]')).toBeTruthy()
    )
    expect(holdHistory).toHaveBeenCalled()
    expect(releaseHistory).not.toHaveBeenCalled()
    expect(scrollToBottom).not.toHaveBeenCalled()
    first.unmount()

    holdHistory.mockClear()
    releaseHistory.mockClear()
    useBotLinkItemTarget.setState({
      target: { sessionId: topicASessionId, itemId: 'deleted-msg', fallback: 'top' },
      prompt: null
    })
    const second = render(<PaginatedProbe />)
    await waitFor(() =>
      expect(second.container.querySelector('[data-landed-rail="row-1"]')).toBeTruthy()
    )
    expect(scrollToBottom).not.toHaveBeenCalled()
    second.unmount()

    targetBotLinkItem(topicASessionId, 'missing-default')
    render(<PaginatedProbe />)
    await waitFor(() => expect(scrollToBottom).toHaveBeenCalledTimes(1))
    expect(releaseHistory).toHaveBeenCalled()
  })

  it('preserves remote host identity for same-id twin repos regardless of catalog order', () => {
    const localTwin = makeRepo({
      id: 'api',
      path: '/Users/test/local/api',
      displayName: 'Local API',
      executionHostId: 'local'
    })
    const remoteTwin = makeRepo({
      id: 'api',
      path: '/mini/api',
      displayName: 'Mini API',
      addedAt: 2,
      executionHostId: 'runtime:mini'
    })
    const localWt = makeMainWt(localTwin, { hostId: 'local' })
    const remoteWt = makeMainWt(remoteTwin, { hostId: 'runtime:mini' })

    for (const [reposOrder, wtOrder] of [
      [
        [localTwin, remoteTwin],
        [localWt, remoteWt]
      ],
      [
        [remoteTwin, localTwin],
        [remoteWt, localWt]
      ]
    ] as const) {
      setupBotNavigationHarness()
      useAppStore.setState({
        repos: [...reposOrder],
        worktreesByRepo: { api: [...wtOrder] }
      })

      const resolvedEntity = resolveInlineEntity(
        'Mini API:main',
        true,
        null,
        'local',
        reposOrder,
        buildRepoLookup(reposOrder, 'local'),
        { api: [...wtOrder] },
        new Map()
      )
      expect(resolvedEntity).toMatchObject({
        kind: 'project',
        repo: remoteTwin,
        worktreeId: remoteWt.id
      })
      if (resolvedEntity?.kind === 'project') {
        expect(
          openRepoWorkspaceFromBotChat(resolvedEntity.repo, {
            worktreeId: resolvedEntity.worktreeId
          })
        ).toBe(true)
      }
      expect(useAppStore.getState().activeWorktreeId).toBe(remoteWt.id)
      expect(useAppStore.getState().activeWorkspaceExecutionHostId).toBe('runtime:mini')

      useAppStore.setState({
        activeWorktreeId: botWorktreeId,
        activeWorkspaceKey: botWorktreeId,
        activeWorkspaceExecutionHostId: 'local'
      })
      const resolved = resolveRepoRegistrationForHost(reposOrder, 'api', ['runtime:mini', 'local'])
      expect(resolved).toBe(remoteTwin)
      expect(openRepoRegistrationFromBotChat(resolved)).toBe(true)
      expect(useAppStore.getState().activeWorktreeId).toBe(remoteWt.id)
      expect(useAppStore.getState().activeWorkspaceExecutionHostId).toBe('runtime:mini')
    }
  })

  it('activates paired SSH worktrees via logical runtime owner even when sharing id and ssh host with direct SSH, and fails closed on refused activation', () => {
    const pairedSshRepo = makeRepo({
      id: 'api',
      path: '/srv/api',
      displayName: 'Hub SSH API',
      executionHostId: 'runtime:hub',
      connectionId: 'dev'
    })
    const directSshRepo = makeRepo({
      id: 'api',
      path: '/srv/api',
      displayName: 'Direct SSH API',
      addedAt: 2,
      connectionId: 'dev'
    })
    const pairedSshWt = makeMainWt(pairedSshRepo, {
      hostId: 'ssh:dev',
      runtimeOwnerEnvironmentId: 'hub'
    })
    const directSshWt = makeMainWt(directSshRepo, { hostId: 'ssh:dev' })

    const repos = [directSshRepo, pairedSshRepo]
    const worktreesByRepo = { api: [directSshWt, pairedSshWt] }
    expect(selectWorktreesForRepoRegistration(worktreesByRepo, repos, pairedSshRepo)).toEqual([
      pairedSshWt
    ])
    expect(selectWorktreesForRepoRegistration(worktreesByRepo, repos, directSshRepo)).toEqual([
      directSshWt
    ])

    setupBotNavigationHarness()
    useAppStore.setState({ repos, worktreesByRepo, detectedWorktreesByRepo: {} })
    expect(openRepoWorkspaceFromBotChat(pairedSshRepo, { messageItemId: 'msg-hub' })).toBe(true)
    expect(useAppStore.getState().activeWorktreeId).toBe(pairedSshWt.id)
    expect(useAppStore.getState().activeWorkspaceExecutionHostId).toBe('runtime:hub')
    expect(useAppStore.getState().getKnownWorktreeById(pairedSshWt.id, 'runtime:hub')).toBe(
      pairedSshWt
    )
    expect(readAmpNavigationOrigin(pairedSshWt.id, 'runtime:hub')?.originMessageItemId).toBe(
      'msg-hub'
    )
    expect(readAmpNavigationOrigin(pairedSshWt.id, 'ssh:dev')).toBeNull()

    expect(returnToAmpNavigationOrigin(pairedSshWt.id, 'runtime:hub')).toBe(true)
    expect(useAppStore.getState().activeWorktreeId).toBe(botWorktreeId)

    expect(openRepoWorkspaceFromBotChat(directSshRepo, { messageItemId: 'msg-direct' })).toBe(false)
    expect(useAppStore.getState().activeWorktreeId).toBe(botWorktreeId)
    expect(readAmpNavigationOrigin(directSshWt.id, 'ssh:dev')).toBeNull()
  })

  it('scopes navigation origins by canonical host, prioritizes preferredHostIds, and indexes displayName before path tail', () => {
    setupBotNavigationHarness()
    const sharedPathWtId = 'api::/shared/api'
    captureCurrentBotOriginForTargetWorkspace(sharedPathWtId, {
      targetHostId: 'runtime:wsl:dev',
      messageItemId: 'msg-remote'
    })
    expect(readAmpNavigationOrigin(sharedPathWtId, 'runtime:wsl%3Adev')?.originMessageItemId).toBe(
      'msg-remote'
    )
    expect(readAmpNavigationOrigin(sharedPathWtId, 'local')).toBeNull()

    clearAmpNavigationOrigin(sharedPathWtId, 'local')
    expect(readAmpNavigationOrigin(sharedPathWtId, 'runtime:wsl:dev')?.originMessageItemId).toBe(
      'msg-remote'
    )
    clearAmpNavigationOrigin(sharedPathWtId, 'runtime:wsl%3Adev')
    expect(readAmpNavigationOrigin(sharedPathWtId, 'runtime:wsl:dev')).toBeNull()

    const wslTwin = makeRepo({
      id: 'api',
      path: '/work/api',
      displayName: 'Core',
      executionHostId: 'runtime:wsl%3Adev'
    })
    const localTwin = makeRepo({
      id: 'api',
      path: '/work/service-api',
      displayName: 'api',
      addedAt: 2,
      executionHostId: 'local'
    })
    const wslWt = makeMainWt(wslTwin, { hostId: 'runtime:wsl:dev' })
    const localWt = makeMainWt(localTwin, { hostId: 'local' })

    expect(
      selectWorktreesForRepoRegistration({ api: [localWt, wslWt] }, [localTwin, wslTwin], wslTwin)
    ).toEqual([wslWt])
    expect(
      resolveRepoRegistrationForHost([localTwin, wslTwin], 'api', ['runtime:wsl:dev', 'local'])
    ).toBe(wslTwin)
    expect(
      resolveRepoRegistrationForHost([localTwin, wslTwin], 'api', ['runtime:other', 'local'])
    ).toBe(localTwin)

    const lookup = buildRepoLookup([wslTwin, localTwin], 'runtime:wsl:dev')
    expect(lookup.get('api')).toBe(localTwin)
    expect(lookup.get('core')).toBe(wslTwin)
  })

  it('scopes inline topics to the active workspace person and drops ambiguous same-owner titles', () => {
    const automationRun = makeTopicChat({
      chatId: 'auto-run-1',
      title: 'Nightly build',
      origin: 'automation',
      run: { automationId: 'a1', runId: 'r1' }
    })
    const otherPersonHome = makeTopicChat({
      chatId: 'owner-home',
      title: 'Lin’s Home',
      homeOf: 'Lin'
    })
    const aliceRelease = makeTopicChat({
      chatId: 'alice-release',
      title: 'Release',
      person: { accountId: 'acct-alice', name: 'Alice' }
    })
    const ownerRelease = makeTopicChat({ chatId: 'owner-release', title: 'Release' })
    const ownerDup1 = makeTopicChat({ chatId: 'owner-dup-1', title: 'Triage' })
    const ownerDup2 = makeTopicChat({ chatId: 'owner-dup-2', title: 'triage' })

    const chats = [automationRun, otherPersonHome, aliceRelease, ownerRelease, ownerDup1, ownerDup2]
    expect(buildTopicLookup([automationRun, otherPersonHome]).size).toBe(0)

    const ownerAccount = activeTopicOwnerAccountId(resolveWorkspaceAgent([bot], botWorktreeId))
    expect(ownerAccount).toBe(OWNER_VIEW_ACCOUNT)
    const ownerLookup = buildTopicLookup(chats, ownerAccount)
    expect(ownerLookup.get('release')?.chatId).toBe('owner-release')
    expect(ownerLookup.get('triage')).toBeUndefined()

    expect(
      activeTopicOwnerAccountId(resolveWorkspaceAgent([bot], makePersonKey('acct-alice')))
    ).toBe('acct-alice')
    expect(buildTopicLookup(chats, 'acct-alice').get('release')?.chatId).toBe('alice-release')

    const aliceBotCopy = {
      ...bot,
      shareViewer: { accountId: 'acct-alice', ownerName: 'Owner', teammates: [] }
    }
    expect(activeTopicOwnerAccountId(resolveWorkspaceAgent([aliceBotCopy], botWorktreeId))).toBe(
      'acct-alice'
    )
    expect(
      activeTopicOwnerAccountId(
        resolveWorkspaceAgent([aliceBotCopy], makePersonKey(OWNER_VIEW_ACCOUNT))
      )
    ).toBe(OWNER_VIEW_ACCOUNT)
  })

  it('keeps paired-host worker terminal open and return aligned across active host and null-host terminal reveal', async () => {
    clearRuntimeCompatibilityCache()
    setupBotNavigationHarness()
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
    expect(useAppStore.getState().activeWorkspaceExecutionHostId).toBe('runtime:mini')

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

    setupBotNavigationHarness()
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
    } finally {
      unavailableSpy.mockRestore()
    }
  })

  it('resolves explicit <repo>:<branch> refs by exact case-sensitive git branch without displayName shadowing', () => {
    const shadowed = makeMainWt(
      { id: sampleRepo.id, path: '/Users/test/orca/workspaces/scroll-video-lab/shadow' },
      { branch: 'refs/heads/feature/release', isMainWorktree: false, displayName: 'release' }
    )
    const exactRelease = makeMainWt(
      { id: sampleRepo.id, path: '/Users/test/orca/workspaces/scroll-video-lab/release' },
      { branch: 'refs/heads/release', isMainWorktree: false, displayName: 'wt-release' }
    )

    expect(findWorktreeByExactBranch([shadowed, exactRelease], 'release')?.id).toBe(exactRelease.id)
    expect(findWorktreeByExactBranch([shadowed, exactRelease], 'Release')).toBeUndefined()
    expect(findWorktreeByExactBranch([shadowed], 'release')).toBeUndefined()
    expect(findWorktreeByExactBranch([sampleWorktree, featureWorktree], 'feat/polish')?.id).toBe(
      featureWorktree.id
    )
  })
})
