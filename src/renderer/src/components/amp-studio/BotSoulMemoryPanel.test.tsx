// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { openBotSettings } from '@/components/bots/bot-settings-open'
import { ConfirmationDialogProvider } from '@/components/dismiss/confirmation/confirmation-dialog'
import { TooltipProvider } from '@/components/ui/tooltip'
import { stubBots } from '@/component-fixtures/fixture-bots'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { useAppStore } from '@/store'
import type { BotActivity } from '../../../../shared/bots/bot-activity-model'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { fixtureCos } from '../../component-fixtures/fixture-bot-panel'
import {
  readLatestAmpMemoryFocusTarget,
  requestOpenAmpBotMemorySection,
  resetAmpMemoryFocusTarget
} from './amp-memory-focus-intent'
import { BotSoulMemoryForBot } from './BotSoulMemoryPanel'
import { normalizeTopicFileName, resolveActiveTopicSelection } from './BotTopicFilesView'

const bot = { ...fixtureCos, name: 'Architect' }
const worktreeId = folderWorkspaceKey(bot.folderWorkspaceId)

const EMPTY_ACTIVITY: BotActivity = {
  workers: [],
  inProgress: [],
  completed: [],
  automations: [],
  waits: [],
  upNext: { state: { running: false, seenAt: 0, lastLookedAt: 1 }, items: [] }
}

function setupBotHomeHarness(): {
  files: Map<string, string>
  memoryEditCalls: unknown[]
} {
  const folderPath = `/Users/test/.orca/bots/${bot.folder}`
  const files = new Map<string, string>([
    [`${folderPath}/MEMORY.md`, '# Memory\n\n- 2026-12-11 Keep remote runtime stateless\n'],
    [`${folderPath}/SOUL.md`, '# Architect Soul\n\nKeep layers cleanly decoupled.\n'],
    [`${folderPath}/memory/gateway-auth.md`, '# Gateway Auth\n\nUse E2EE v2 handshake.\n']
  ])
  const memoryEditCalls: unknown[] = []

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
    readFile: async ({ filePath }: { filePath: string }) => ({
      content: files.get(filePath) ?? '',
      isBinary: false
    }),
    writeFile: async ({ filePath, content }: { filePath: string; content: string }) => {
      files.set(filePath, content)
      return { ok: true }
    },
    readDir: async () => {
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

  return { files, memoryEditCalls }
}

afterEach(() => {
  cleanup()
  resetAmpMemoryFocusTarget()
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
})
