import type { BotActivity } from '../../../../shared/bots/bot-activity-model'
import { defineFixture } from '../../component-fixtures/component-fixture'
import {
  BotPanelFrame,
  botPanelPage,
  fixtureCos,
  stubBotPanel
} from '../../component-fixtures/fixture-bot-panel'
import { subscribeThroughCall } from '../../component-fixtures/fixture-runtime-subscribe'
import { stubUsageLimitFeed } from '../../component-fixtures/fixture-usage-limit-feed'
import { ConfirmationDialogProvider } from '../dismiss/confirmation/confirmation-dialog'
import { BotSoulMemoryForBot, type MemorySectionTab } from './BotSoulMemoryPanel'

const bot = { ...fixtureCos, name: '架构与规划师' }

const EMPTY_ACTIVITY: BotActivity = {
  workers: [],
  inProgress: [],
  completed: [],
  automations: [],
  waits: [],
  upNext: { state: { running: false, seenAt: 0, lastLookedAt: Date.now() }, items: [] }
}

const SOUL =
  '# 架构与规划师\n\n负责系统边界梳理、需求立项拆解与跨端架构决策。\n\n## 工作准则\n\n- 先确认约束边界，再派发具体项目。\n- 核心架构共识及时沉淀回记忆文档。\n'

const MEMORY =
  '# Memory\n\n- 2026-12-11 Mac mini 常驻官方最新版 Runtime，MacBook 维护独立 AMP 浅色定制端\n- 2026-12-11 新增业务面板统一放入 components/amp-studio/ 以保障零冲突同步上游\n'

const TOPIC_E2EE =
  '# E2EE 会话与双机边界\n\n- 远端连接采用 PairedE2EEV2ClientSession 握手，允许客户端与服务端跨小版本漂移。\n- 本地定制仅触碰展示层与右栏独立检查器。\n'

const TOPICS = ['e2ee-boundary.md', 'ui-tokens.md', 'archive.md'].map((name) => ({
  name,
  isDirectory: false,
  isSymlink: false
}))

function setupMemoryStubs(): void {
  stubUsageLimitFeed([])
  stubBotPanel(EMPTY_ACTIVITY, bot)()
  const prevCall = window.api.runtime.call
  Reflect.set(window.api, 'runtime', {
    ...window.api.runtime,
    subscribe: subscribeThroughCall,
    call: async (req: Parameters<typeof prevCall>[0]) => {
      if (req.method === 'bots.memory.history') {
        return { ok: true, result: { rows: [] } }
      }
      if (req.method === 'pairedServerAsks.list') {
        return { ok: true, result: { cards: [] } }
      }
      if (req.method === 'bots.list') {
        return { ok: true, result: { bots: [bot] } }
      }
      if (req.method === 'bots.groups.list') {
        return { ok: true, result: { groups: [] } }
      }
      if (req.method === 'bots.share.status') {
        return { ok: true, result: { status: 'ok', value: [] } }
      }
      return prevCall(req)
    }
  })
  Reflect.set(window.api, 'fs', {
    ...window.api.fs,
    readFile: async ({ filePath }: { filePath: string }) => ({
      content: filePath.endsWith('SOUL.md')
        ? SOUL
        : filePath.endsWith('MEMORY.md')
          ? MEMORY
          : TOPIC_E2EE,
      isBinary: false
    }),
    readDir: async () => TOPICS
  })
}

const memoryPageStore = {
  ...botPanelPage(true, null),
  rightSidebarTab: 'bot-memory' as const
}

function SectionPreview({ section }: { section: MemorySectionTab }): React.JSX.Element {
  return (
    <ConfirmationDialogProvider>
      <div className="flex min-h-[720px] flex-col border-l border-border bg-sidebar">
        <BotSoulMemoryForBot bot={bot} defaultSection={section} />
      </div>
    </ConfirmationDialogProvider>
  )
}

export const memoryTab = defineFixture({
  width: 360,
  store: memoryPageStore,
  setup: setupMemoryStubs,
  render: () => (
    <ConfirmationDialogProvider>
      <BotPanelFrame />
    </ConfirmationDialogProvider>
  )
})

export const soulTab = defineFixture({
  width: 360,
  store: memoryPageStore,
  setup: setupMemoryStubs,
  render: () => <SectionPreview section="soul" />
})

export const topicsTab = defineFixture({
  width: 360,
  store: memoryPageStore,
  setup: setupMemoryStubs,
  render: () => <SectionPreview section="topics" />
})
