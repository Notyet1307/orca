// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { openBotSettings } from '@/components/bots/bot-settings-open'
import { ConfirmationDialogProvider } from '@/components/dismiss/confirmation/confirmation-dialog'
import { TooltipProvider } from '@/components/ui/tooltip'
import { stubBots } from '@/component-fixtures/fixture-bots'
import { publishBots, setBotHostListing, stampBotHost } from '@/lib/bot-catalog-snapshot'
import { getShortcutPlatform } from '@/lib/keyboard/shortcut-platform'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { useAppStore } from '@/store'
import type { Bot } from '../../../../shared/bot-types'
import type { BotActivity } from '../../../../shared/bots/bot-activity-model'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { fixtureCos } from '../../component-fixtures/fixture-bot-panel'
import {
  readLatestAmpMemoryFocusTarget,
  requestOpenAmpBotMemorySection,
  resetAmpMemoryFocusTarget
} from './amp-memory-focus-intent'
import { AmpStudioShellController } from './AmpStudioShellController'
import { createTopicFileOnHost } from './bot-topic-files-model'
import { BotSoulMemoryForBot } from './BotSoulMemoryPanel'
import { normalizeTopicFileName, resolveActiveTopicSelection } from './BotTopicFilesView'
import { NativeChatInlineEntityCode } from './NativeChatInlineEntityChip'

const bot: Bot = { ...fixtureCos, name: 'Architect' }
const worktreeId = folderWorkspaceKey(bot.folderWorkspaceId)

const EMPTY_ACTIVITY: BotActivity = {
  workers: [],
  inProgress: [],
  completed: [],
  automations: [],
  waits: [],
  upNext: { state: { running: false, seenAt: 0, lastLookedAt: 1 }, items: [] }
}

function setupBotHomeHarness(options?: {
  failReadPaths?: ReadonlySet<string>
  failReadDir?: () => boolean
}): {
  folderPath: string
  files: Map<string, string>
  memoryEditCalls: unknown[]
  readDirCalls: () => number
} {
  const folderPath = `/Users/test/.orca/bots/${bot.folder}`
  const files = new Map<string, string>([
    [`${folderPath}/MEMORY.md`, '# Memory\n\n- 2026-12-11 Keep remote runtime stateless\n'],
    [`${folderPath}/SOUL.md`, '# Architect Soul\n\nKeep layers cleanly decoupled.\n'],
    [`${folderPath}/memory/gateway-auth.md`, '# Gateway Auth\n\nUse E2EE v2 handshake.\n']
  ])
  const memoryEditCalls: unknown[] = []
  let readDirCount = 0

  const existingApi: unknown = Reflect.get(window, 'api')
  const apiHost: Record<string, unknown> =
    typeof existingApi === 'object' && existingApi !== null ? { ...existingApi } : {}
  Reflect.set(window, 'api', apiHost)
  Reflect.set(window.api, 'ui', { set: async () => {} })
  Reflect.set(window.api, 'runtime', {
    subscribe: async () => ({ unsubscribe: () => {} }),
    call: async (req: { method: string; params?: unknown }) => {
      if (req.method === 'bots.memory.edit') {
        memoryEditCalls.push(req.params)
        return { ok: true, result: { alreadyInMemory: false } }
      }
      if (req.method === 'bots.activity') {
        return { ok: true, result: { activity: EMPTY_ACTIVITY } }
      }
      if (req.method === 'bots.memory.history') {
        return { ok: true, result: { rows: [] } }
      }
      if (req.method === 'pairedServerAsks.list') {
        return { ok: true, result: { cards: [] } }
      }
      if (req.method === 'bots.share.status') {
        return { ok: true, result: { status: 'ok', value: [] } }
      }
      return { ok: true, result: {} }
    }
  })
  Reflect.set(window.api, 'fs', {
    readFile: async ({ filePath }: { filePath: string }) => {
      if (options?.failReadPaths?.has(filePath)) {
        throw new Error('Host unreachable')
      }
      return {
        content: files.get(filePath) ?? '',
        isBinary: false
      }
    },
    createFile: async ({ filePath }: { filePath: string }) => {
      if (files.has(filePath)) {
        throw Object.assign(
          new Error(
            `A file or folder named '${filePath.split('/').pop()}' already exists in this location`
          ),
          { code: 'EEXIST' }
        )
      }
      files.set(filePath, '')
    },
    writeFile: async ({ filePath, content }: { filePath: string; content: string }) => {
      files.set(filePath, content)
      return { ok: true }
    },
    readDir: async () => {
      readDirCount += 1
      if (options?.failReadDir?.()) {
        throw new Error('Directory unreachable')
      }
      const prefix = `${folderPath}/memory/`
      return Array.from(files.keys())
        .filter((key) => key.startsWith(prefix))
        .map((key) => ({
          name: key.slice(prefix.length),
          isDirectory: false,
          isSymlink: false
        }))
    }
  })
  stubBots([bot])

  useAppStore.setState({
    activeView: 'terminal',
    activeWorktreeId: worktreeId,
    activeWorkspaceKey: worktreeId,
    activeWorkspaceExecutionHostId: bot.hostId,
    rightSidebarOpen: true,
    rightSidebarTab: 'bot-memory',
    folderWorkspaces: [
      makeFolderWorkspace({
        id: bot.folderWorkspaceId,
        projectGroupId: 'bots',
        name: bot.name,
        folderPath
      })
    ]
  })

  return { folderPath, files, memoryEditCalls, readDirCalls: () => readDirCount }
}

afterEach(() => {
  cleanup()
  resetAmpMemoryFocusTarget()
  setBotHostListing({
    hosts: [{ hostId: LOCAL_EXECUTION_HOST_ID, state: 'live' }],
    updateNeeded: []
  })
})

describe('BotSoulMemoryPanel invariants', () => {
  it('rejects path traversal, separators, and reserved names in topic file normalization', () => {
    expect(normalizeTopicFileName('gateway-auth')).toBe('gateway-auth.md')
    expect(normalizeTopicFileName('memory/api_v2.md')).toBe('api_v2.md')
    expect(normalizeTopicFileName('../x.md')).toBeNull()
    expect(normalizeTopicFileName('a/b.md')).toBeNull()
    expect(normalizeTopicFileName('a\\b.md')).toBeNull()
    expect(normalizeTopicFileName('archive.md')).toBeNull()
    expect(normalizeTopicFileName('   ')).toBeNull()
    expect(resolveActiveTopicSelection(['current.md'], 'old.md')).toBe('current.md')
    expect(resolveActiveTopicSelection([], 'old.md')).toBeNull()
    expect(resolveActiveTopicSelection(['a.md', 'b.md'], 'b.md')).toBe('b.md')
  })

  it('does not unmount or flush an unsaved quick-add fact when re-opening already-active MEMORY.md', async () => {
    const { memoryEditCalls } = setupBotHomeHarness()

    render(
      <TooltipProvider>
        <ConfirmationDialogProvider>
          <BotSoulMemoryForBot bot={bot} />
        </ConfirmationDialogProvider>
      </TooltipProvider>
    )

    const quickAdd = await screen.findByLabelText('Add memory')
    fireEvent.change(quickAdd, { target: { value: 'Half-typed unsubmitted fact' } })

    requestOpenAmpBotMemorySection('memory', {
      botId: bot.id,
      botHostId: bot.hostId,
      memorySubTab: 'facts'
    })
    openBotSettings(bot.id, 'memory')

    await waitFor(() => {
      expect(screen.getByLabelText('Add memory')).toHaveProperty(
        'value',
        'Half-typed unsubmitted fact'
      )
    })
    expect(memoryEditCalls).toHaveLength(0)
  })

  it('guards a conflicted topic draft against silent discard on external memory navigation', async () => {
    const { files } = setupBotHomeHarness()
    const topicPath = `/Users/test/.orca/bots/${bot.folder}/memory/gateway-auth.md`
    requestOpenAmpBotMemorySection('topics', {
      botId: bot.id,
      botHostId: bot.hostId,
      topicFile: 'gateway-auth.md'
    })

    render(
      <TooltipProvider>
        <ConfirmationDialogProvider>
          <BotSoulMemoryForBot bot={bot} />
        </ConfirmationDialogProvider>
      </TooltipProvider>
    )

    await waitFor(() => {
      expect(screen.getByText('memory/gateway-auth.md')).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('tab', { name: 'Edit' }))
    const editor = screen.getByLabelText('memory/gateway-auth.md')
    fireEvent.change(editor, { target: { value: '# Gateway Auth\n\nLocal unsaved draft.\n' } })

    files.set(topicPath, '# Gateway Auth\n\nBot updated externally.\n')
    fireEvent(window, new Event('focus'))

    await waitFor(() => {
      expect(screen.getByText(/changed on disk/i)).toBeTruthy()
    })

    openBotSettings(bot.id, 'memory')

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeTruthy()
    })

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(screen.getByLabelText('memory/gateway-auth.md')).toHaveProperty(
      'value',
      '# Gateway Auth\n\nLocal unsaved draft.\n'
    )
    expect(readLatestAmpMemoryFocusTarget()?.section).toBe('topics')
  })

  it('refuses to overwrite existing empty or identical topic files on host create', async () => {
    const { folderPath, files } = setupBotHomeHarness()
    const home = { bot, folderPath }
    files.set(`${folderPath}/memory/empty-topic.md`, '')
    files.set(`${folderPath}/memory/same-heading.md`, '# same-heading\n\n')

    expect(await createTopicFileOnHost(home, 'empty-topic.md')).toEqual({ status: 'exists' })
    expect(files.get(`${folderPath}/memory/empty-topic.md`)).toBe('')

    expect(await createTopicFileOnHost(home, 'same-heading.md')).toEqual({ status: 'exists' })
    expect(await createTopicFileOnHost(home, 'brand-new.md')).toEqual({ status: 'created' })
    expect(files.get(`${folderPath}/memory/brand-new.md`)).toBe('# brand-new\n\n')
  })

  it('refreshes stale topic directory and keeps requested new topic instead of falling back', async () => {
    const { folderPath, files, readDirCalls } = setupBotHomeHarness()

    render(
      <TooltipProvider>
        <ConfirmationDialogProvider>
          <BotSoulMemoryForBot bot={bot} />
        </ConfirmationDialogProvider>
      </TooltipProvider>
    )

    await screen.findByText('gateway-auth.md')
    expect(readDirCalls()).toBe(1)

    files.set(`${folderPath}/memory/fresh-topic.md`, '# Fresh Topic\n\nCreated after mount.\n')
    requestOpenAmpBotMemorySection('topics', {
      botId: bot.id,
      botHostId: bot.hostId,
      topicFile: 'fresh-topic.md'
    })

    await waitFor(() => {
      expect(screen.getByText('memory/fresh-topic.md')).toBeTruthy()
    })
    expect(readLatestAmpMemoryFocusTarget()?.topicFile).toBe('fresh-topic.md')
  })

  it('dispatches host-qualified bot identity when local and remote bots share a workspace id', () => {
    setupBotHomeHarness()
    const remoteHostId = 'runtime:paired-host' as const
    const remoteBot = stampBotHost(remoteHostId, {
      ...bot,
      id: 'bot-remote',
      name: 'Remote Architect'
    })
    setBotHostListing({
      hosts: [
        { hostId: LOCAL_EXECUTION_HOST_ID, state: 'live' },
        { hostId: remoteHostId, state: 'live' }
      ],
      updateNeeded: []
    })
    publishBots([bot], undefined, LOCAL_EXECUTION_HOST_ID)
    publishBots([remoteBot], undefined, remoteHostId)
    useAppStore.setState({
      activeView: 'terminal',
      activeWorktreeId: worktreeId,
      activeWorkspaceKey: worktreeId,
      activeWorkspaceExecutionHostId: remoteHostId,
      rightSidebarOpen: false,
      rightSidebarTab: 'explorer'
    })

    render(
      <>
        <AmpStudioShellController />
        <NativeChatInlineEntityCode>memory/gateway-auth.md</NativeChatInlineEntityCode>
      </>
    )

    const isMac = getShortcutPlatform() === 'darwin'
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'l',
        code: 'KeyL',
        metaKey: isMac,
        ctrlKey: !isMac,
        shiftKey: true,
        cancelable: true
      })
    )
    expect(readLatestAmpMemoryFocusTarget()).toMatchObject({
      botId: remoteBot.id,
      botHostId: remoteBot.hostId,
      section: 'memory'
    })

    fireEvent.click(screen.getByRole('button', { name: 'memory/gateway-auth.md' }))
    expect(readLatestAmpMemoryFocusTarget()).toMatchObject({
      botId: remoteBot.id,
      botHostId: remoteBot.hostId,
      section: 'topics',
      topicFile: 'gateway-auth.md'
    })
  })

  it('isolates topic editor read state across topic switches instead of leaking prior topic text on failure', async () => {
    const failedTopicPath = `/Users/test/.orca/bots/${bot.folder}/memory/broken-topic.md`
    const { files } = setupBotHomeHarness({ failReadPaths: new Set([failedTopicPath]) })
    files.set(failedTopicPath, '# Broken Topic\n')
    requestOpenAmpBotMemorySection('topics', {
      botId: bot.id,
      botHostId: bot.hostId,
      topicFile: 'gateway-auth.md'
    })

    render(
      <TooltipProvider>
        <ConfirmationDialogProvider>
          <BotSoulMemoryForBot bot={bot} />
        </ConfirmationDialogProvider>
      </TooltipProvider>
    )

    await screen.findByText(/Use E2EE v2 handshake\./)

    fireEvent.click(screen.getByRole('button', { name: 'broken-topic.md' }))

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Host unreachable')
    })
    expect(screen.queryByText(/Use E2EE v2 handshake\./)).toBeNull()
  })

  it('restores resize-collapsed sidebars after widening in settings while preserving manual closes', () => {
    setupBotHomeHarness()
    const originalWidth = window.innerWidth
    const setWidth = (width: number): void => {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
    }
    try {
      setWidth(1400)
      useAppStore.setState({
        activeView: 'terminal',
        sidebarOpen: true,
        rightSidebarOpen: true
      })

      render(<AmpStudioShellController />)

      setWidth(700)
      window.dispatchEvent(new Event('resize'))
      expect(useAppStore.getState().sidebarOpen).toBe(false)
      expect(useAppStore.getState().rightSidebarOpen).toBe(false)

      useAppStore.setState({ activeView: 'settings' })
      setWidth(1400)
      window.dispatchEvent(new Event('resize'))
      expect(useAppStore.getState().sidebarOpen).toBe(false)
      expect(useAppStore.getState().rightSidebarOpen).toBe(false)

      useAppStore.setState({ activeView: 'terminal' })
      expect(useAppStore.getState().sidebarOpen).toBe(true)
      expect(useAppStore.getState().rightSidebarOpen).toBe(true)

      setWidth(700)
      window.dispatchEvent(new Event('resize'))
      useAppStore.getState().setSidebarOpen(true)
      useAppStore.getState().setSidebarOpen(false)
      useAppStore.setState({ activeView: 'settings' })
      setWidth(1400)
      window.dispatchEvent(new Event('resize'))
      useAppStore.setState({ activeView: 'terminal' })
      expect(useAppStore.getState().sidebarOpen).toBe(false)
      expect(useAppStore.getState().rightSidebarOpen).toBe(true)
    } finally {
      setWidth(originalWidth)
    }
  })

  it('shows a retryable error instead of an endless spinner when topic directory read fails', async () => {
    let shouldFail = true
    setupBotHomeHarness({ failReadDir: () => shouldFail })
    const failedBot: Bot = { ...bot, folder: 'cos-dir-fail', folderWorkspaceId: 'fw-dir-fail' }
    useAppStore.setState({
      folderWorkspaces: [
        makeFolderWorkspace({
          id: failedBot.folderWorkspaceId,
          projectGroupId: 'bots',
          name: failedBot.name,
          folderPath: `/Users/test/.orca/bots/${failedBot.folder}`
        })
      ]
    })

    render(
      <TooltipProvider>
        <ConfirmationDialogProvider>
          <BotSoulMemoryForBot bot={failedBot} defaultSection="topics" />
        </ConfirmationDialogProvider>
      </TooltipProvider>
    )

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Directory unreachable')
    })
    expect(screen.queryByText(/Loading topic files/)).toBeNull()

    shouldFail = false
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })
})
