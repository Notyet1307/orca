// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { structuredAgentSessionDraftScopeKey } from '@/components/native-chat/drafts/native-chat-draft-scope'
import {
  readNativeChatDraftCache,
  writeNativeChatDraftCache
} from '@/components/native-chat/drafts/native-chat-draft-views'
import { ConfirmationDialogProvider } from '@/components/dismiss/confirmation/confirmation-dialog'
import { TooltipProvider } from '@/components/ui/tooltip'
import { stubBots } from '@/component-fixtures/fixture-bots'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { useAppStore } from '@/store'
import { structuredAgentSessionTabId } from '../../../../shared/agent-session/view/structured-agent-session-projection'
import type { BotActivity } from '../../../../shared/bots/bot-activity-model'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { fixtureCos } from '../../component-fixtures/fixture-bot-panel'
import { BotSoulMemoryForBot } from './BotSoulMemoryPanel'

const bot = { ...fixtureCos, name: 'Architect' }
const worktreeId = folderWorkspaceKey(bot.folderWorkspaceId)
const sideSessionId = 'sess-side-topic-1'
const sideTabId = structuredAgentSessionTabId(sideSessionId)

const EMPTY_ACTIVITY: BotActivity = {
  workers: [],
  inProgress: [],
  completed: [],
  automations: [],
  waits: [],
  upNext: { state: { running: false, seenAt: 0, lastLookedAt: 1 }, items: [] }
}

afterEach(() => {
  cleanup()
  writeNativeChatDraftCache(structuredAgentSessionDraftScopeKey(sideSessionId), '')
})

describe('BotSoulMemoryPanel', () => {
  it('reads MEMORY.md, switches inline to topic files, and seeds a distill prompt into the focused topic chat', async () => {
    const existingApi: unknown = Reflect.get(window, 'api')
    const apiHost: Record<string, unknown> =
      typeof existingApi === 'object' && existingApi !== null ? { ...existingApi } : {}
    Reflect.set(window, 'api', apiHost)
    Reflect.set(window.api, 'runtime', {
      subscribe: async () => ({ unsubscribe: () => {} }),
      call: async (req: { method: string }) => {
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
        content: filePath.endsWith('MEMORY.md')
          ? '# Memory\n\n- 2026-12-11 Keep remote runtime stateless\n'
          : '# Gateway Auth\n\nUse E2EE v2 handshake.\n',
        isBinary: false
      }),
      readDir: async () => [{ name: 'gateway-auth.md', isDirectory: false, isSymlink: false }]
    })
    stubBots([bot])

    useAppStore.setState({
      activeWorktreeId: worktreeId,
      activeWorkspaceKey: worktreeId,
      folderWorkspaces: [
        makeFolderWorkspace({
          id: bot.folderWorkspaceId,
          projectGroupId: 'bots',
          name: bot.name,
          folderPath: `/Users/test/.orca/bots/${bot.folder}`
        })
      ],
      groupsByWorktree: {
        [worktreeId]: [{ id: 'g1', worktreeId, activeTabId: sideTabId, tabOrder: [sideTabId] }]
      },
      activeGroupIdByWorktree: { [worktreeId]: 'g1' },
      unifiedTabsByWorktree: {
        [worktreeId]: [
          {
            id: sideTabId,
            entityId: sideSessionId,
            groupId: 'g1',
            worktreeId,
            contentType: 'agent-session',
            label: 'Gateway auth topic',
            customLabel: null,
            color: null,
            sortOrder: 0,
            createdAt: 1,
            agentSessionAgent: 'claude'
          }
        ]
      }
    })

    render(
      <TooltipProvider>
        <ConfirmationDialogProvider>
          <BotSoulMemoryForBot bot={bot} />
        </ConfirmationDialogProvider>
      </TooltipProvider>
    )

    await waitFor(() => {
      expect(screen.getByText('Keep remote runtime stateless')).toBeTruthy()
    })

    const topicButton = await screen.findByRole('button', { name: /gateway-auth\.md/i })
    fireEvent.click(topicButton)

    await waitFor(() => {
      expect(screen.getByText('memory/gateway-auth.md')).toBeTruthy()
    })

    const distillBtn = screen.getByRole('button', { name: /Distill/i })
    fireEvent.click(distillBtn)

    expect(readNativeChatDraftCache(structuredAgentSessionDraftScopeKey(sideSessionId))).toContain(
      'memory/gateway-auth.md'
    )
  })
})
