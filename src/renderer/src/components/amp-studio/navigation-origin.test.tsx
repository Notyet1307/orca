// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { stubBots } from '@/component-fixtures/fixture-bots'
import { fixtureCos } from '@/component-fixtures/fixture-bot-panel'
import { TooltipProvider } from '@/components/ui/tooltip'
import { structuredAgentSessionDraftScopeKey } from '@/components/native-chat/drafts/native-chat-draft-scope'
import {
  readNativeChatDraftCache,
  writeNativeChatDraftCache
} from '@/components/native-chat/drafts/native-chat-draft-views'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { makeWorktree } from '@/store/slices/worktrees/worktree.test-fixture'
import { useAppStore } from '@/store'
import { structuredAgentSessionTabId } from '../../../../shared/agent-session/view/structured-agent-session-projection'
import type { Repo } from '../../../../shared/repository/repo-types'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { AmpOriginBackChip } from './AmpOriginBackChip'
import { NativeChatInlineEntityCode } from './NativeChatInlineEntityChip'
import { readLatestAmpMemoryFocusTarget } from './amp-memory-focus-intent'
import { readAmpNavigationOrigin, resetAllAmpNavigationOrigins } from './navigation-origin'

const bot = { ...fixtureCos, name: '工程小管家' }
const botWorktreeId = folderWorkspaceKey(bot.folderWorkspaceId)
const topicASessionId = 'sess-topic-a'
const topicATabId = structuredAgentSessionTabId(topicASessionId)

const sampleRepo: Repo = {
  id: 'repo-scroll-lab',
  path: '/Users/test/Developer/scroll-video-lab',
  displayName: 'scroll-video-lab',
  badgeColor: '#247a4d',
  addedAt: 1,
  kind: 'git'
}

const sampleWorktree = makeWorktree({
  id: 'repo-scroll-lab::/Users/test/Developer/scroll-video-lab',
  repoId: sampleRepo.id,
  path: sampleRepo.path,
  branch: 'main',
  isMainWorktree: true,
  displayName: 'main'
})

afterEach(() => {
  cleanup()
  resetAllAmpNavigationOrigins()
  writeNativeChatDraftCache(structuredAgentSessionDraftScopeKey(topicASessionId), '')
})

describe('AMP Studio inline entity chips and precise topic return origin', () => {
  it('routes memory chips inline and jumps from a Bot topic into a project workspace and back without losing draft', () => {
    const existingApi: unknown = Reflect.get(window, 'api')
    const apiHost: Record<string, unknown> =
      typeof existingApi === 'object' && existingApi !== null ? { ...existingApi } : {}
    Reflect.set(window, 'api', apiHost)
    Reflect.set(window.api, 'ui', { set: async () => {} })
    Reflect.set(window.api, 'gh', { enqueuePRRefresh: async () => {} })
    stubBots([bot])
    writeNativeChatDraftCache(
      structuredAgentSessionDraftScopeKey(topicASessionId),
      '待补充的验收备注草稿'
    )

    useAppStore.setState({
      activeWorktreeId: botWorktreeId,
      activeWorkspaceKey: botWorktreeId,
      activeRepoId: null,
      rightSidebarOpen: true,
      rightSidebarTab: 'bot-activity',
      repos: [sampleRepo],
      worktreesByRepo: { [sampleRepo.id]: [sampleWorktree] },
      folderWorkspaces: [
        makeFolderWorkspace({
          id: bot.folderWorkspaceId,
          projectGroupId: 'bots',
          name: bot.name,
          folderPath: `/Users/test/.orca/bots/${bot.folder}`
        })
      ],
      groupsByWorktree: {
        [botWorktreeId]: [
          {
            id: 'g-bot',
            worktreeId: botWorktreeId,
            activeTabId: topicATabId,
            tabOrder: [topicATabId]
          }
        ]
      },
      activeGroupIdByWorktree: { [botWorktreeId]: 'g-bot' },
      unifiedTabsByWorktree: {
        [botWorktreeId]: [
          {
            id: topicATabId,
            entityId: topicASessionId,
            groupId: 'g-bot',
            worktreeId: botWorktreeId,
            contentType: 'agent-session',
            label: '建仓与流水线方案',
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
        <div>
          <NativeChatInlineEntityCode>memory/cloud-ledgers.md</NativeChatInlineEntityCode>
          <NativeChatInlineEntityCode>scroll-video-lab</NativeChatInlineEntityCode>
          <NativeChatInlineEntityCode>plain_identifier</NativeChatInlineEntityCode>
        </div>
      </TooltipProvider>
    )

    // Plain identifiers stay plain <code>, not buttons
    expect(screen.queryByRole('button', { name: 'plain_identifier' })).toBeNull()

    // Clicking memory/<topic>.md switches the right sidebar to bot-memory -> topics -> cloud-ledgers.md
    fireEvent.click(screen.getByRole('button', { name: 'memory/cloud-ledgers.md' }))
    expect(useAppStore.getState().rightSidebarTab).toBe('bot-memory')
    expect(readLatestAmpMemoryFocusTarget()).toMatchObject({
      section: 'topics',
      topicFile: 'cloud-ledgers.md'
    })

    // Clicking the project chip jumps to the project's workspace, records the exact originating Bot topic, and opens Source Control
    fireEvent.click(screen.getByRole('button', { name: 'scroll-video-lab' }))
    expect(useAppStore.getState().activeWorktreeId).toBe(sampleWorktree.id)
    expect(useAppStore.getState().rightSidebarTab).toBe('source-control')

    const origin = readAmpNavigationOrigin(sampleWorktree.id)
    expect(origin).toMatchObject({
      botName: '工程小管家',
      originWorktreeId: botWorktreeId,
      originSessionId: topicASessionId,
      topicLabel: '建仓与流水线方案'
    })

    // Render the top-bar return chip inside the target project workspace and click back
    const backView = render(
      <TooltipProvider>
        <AmpOriginBackChip worktreeId={sampleWorktree.id} show />
      </TooltipProvider>
    )
    const backBtn = backView.getByRole('button', { name: /工程小管家 · 建仓与流水线方案/ })
    fireEvent.click(backBtn)

    // Verify we landed back on the originating Bot workspace and the unsent draft stayed intact
    expect(useAppStore.getState().activeWorktreeId).toBe(botWorktreeId)
    expect(readNativeChatDraftCache(structuredAgentSessionDraftScopeKey(topicASessionId))).toBe(
      '待补充的验收备注草稿'
    )
  })
})
