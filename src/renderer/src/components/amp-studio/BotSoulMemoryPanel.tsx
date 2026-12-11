import { useEffect, useMemo, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { requestNativeChatComposerFocus } from '@/components/native-chat/composer/focus/native-chat-composer-focus-intent'
import { structuredAgentSessionDraftScopeKey } from '@/components/native-chat/drafts/native-chat-draft-scope'
import { appendNativeChatDraftCache } from '@/components/native-chat/drafts/native-chat-draft-views'
import { useTranslate } from '@/i18n/use-translate'
import { openBotHomeTab } from '@/lib/bot-catalog'
import { useBotHostOffline } from '@/lib/bot-host-views'
import { selectFocusedChatTab } from '@/lib/focused-chat-workers'
import { useSharedBotHostOf } from '@/runtime/hosts/shared-bot-hosts/shared-bot-host-catalog'
import { useAppStore } from '@/store'
import { hostlessChatsAreLocal } from '@/lib/workspace/ownership/recorded-workspace-owner'
import type { Bot } from '../../../../shared/bot-types'
import { isBotSideChatTab } from '../../../../shared/bots/bot-home-tab'
import { botFolderDisplay } from '../bots/bot-presentation'
import { useBotForWorkspace } from '../bots/bot-workspace'
import { BotPanelHeader } from '../bots/BotPanelHeader'
import { useBotNeedsYouCount, useBotNow } from '../bots/use-bot-now'
import { updateBotReporting } from '../bots/bot-update-reporting'
import {
  BotSettingsLeaveGuardContext,
  createBotSettingsLeaveGuards
} from '../bots/settings-view/bot-settings-leave-guard'
import type { BotHome } from '../settings/bots/bot-home-files'
import { openBotHomeFileTab } from '../settings/bots/bot-home-file-open'
import { BotMemoryBody, BotSoulBody } from '../settings/bots/BotSoulAndMemoryBodies'
import { useBotHome } from '../settings/bots/use-bot-home-file'
import { useBotMemoryTopicCount } from '../settings/bots/use-bot-memory-topics'
import { useBotPictureSetting } from '../settings/bots/use-bot-picture-setting'
import { BotTopicFilesView, BotTopicQuickLinks } from './BotTopicFilesView'
import {
  readLatestAmpMemoryFocusTarget,
  subscribeAmpMemoryFocusIntent
} from './amp-memory-focus-intent'
import { useAmpStudioZhPatch } from './amp-studio-zh'

export type MemorySectionTab = 'memory' | 'soul' | 'topics'

const MEMORY_FILE = 'MEMORY.md'
const SOUL_FILE = 'SOUL.md'

function isMemorySectionTab(value: string): value is MemorySectionTab {
  return value === 'memory' || value === 'soul' || value === 'topics'
}

function buildDistillDraft(
  section: MemorySectionTab,
  selectedTopic: string | null,
  t: ReturnType<typeof useTranslate>
): string {
  if (section === 'soul') {
    return t(
      'ampStudio.memory.distillSoulDraft',
      'Distill the standing role rules or workflow boundaries agreed in this topic into SOUL.md, and briefly summarize what changed.'
    )
  }
  if (section === 'topics' && selectedTopic) {
    return t(
      'ampStudio.memory.distillTopicFileDraft',
      'Distill the conclusions from this topic into memory/{{file}}, and briefly summarize what changed.',
      { file: selectedTopic }
    )
  }
  return t(
    'ampStudio.memory.distillMemoryDraft',
    'Distill the key decisions and reusable facts from this topic into MEMORY.md (or a dedicated memory/<topic>.md file), and briefly summarize what changed.'
  )
}

function BotSoulMemoryTabs({
  bot,
  home,
  offline,
  defaultSection = 'memory'
}: {
  bot: Bot
  home: BotHome
  offline: boolean
  defaultSection?: MemorySectionTab
}): React.JSX.Element {
  const t = useTranslate()
  const guards = useMemo(() => createBotSettingsLeaveGuards(), [])
  const [section, setSection] = useState<MemorySectionTab>(() => {
    const initial = readLatestAmpMemoryFocusTarget()
    return defaultSection ?? initial?.section ?? 'memory'
  })
  const [selectedTopic, setSelectedTopic] = useState<string | null>(
    () => readLatestAmpMemoryFocusTarget()?.topicFile ?? null
  )
  const [topicsRefreshTick, setTopicsRefreshTick] = useState(0)

  useEffect(
    () =>
      subscribeAmpMemoryFocusIntent((target) => {
        if (target.topicFile) {
          setSelectedTopic(target.topicFile)
        }
        setSection(target.section)
      }),
    []
  )

  const topicCount = useBotMemoryTopicCount(home)
  const focusedChatTab = useAppStore((s) => selectFocusedChatTab(s, s.activeWorktreeId))
  const isSideTopic = useAppStore((s) => {
    if (!focusedChatTab || !s.activeWorktreeId) {
      return false
    }
    return isBotSideChatTab(focusedChatTab, bot, hostlessChatsAreLocal(s, s.activeWorktreeId))
  })

  const switchSection = async (next: MemorySectionTab): Promise<void> => {
    if (next === section) {
      return
    }
    if (await guards.ask()) {
      setSection(next)
    }
  }

  const handleDistillFromChat = (): void => {
    const draft = buildDistillDraft(section, selectedTopic, t)
    const sessionId = focusedChatTab?.entityId
    if (focusedChatTab && sessionId) {
      appendNativeChatDraftCache(structuredAgentSessionDraftScopeKey(sessionId), draft)
      requestNativeChatComposerFocus(focusedChatTab.id, { revealDraft: true })
      return
    }
    void openBotHomeTab(bot, { draft })
  }

  const distillLabel = isSideTopic
    ? t('ampStudio.memory.distillFromTopic', 'Distill topic')
    : t('ampStudio.memory.distillFromChat', 'Distill')

  return (
    <BotSettingsLeaveGuardContext.Provider value={guards}>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-2.5 pt-1 pb-3">
        <Tabs
          value={section}
          onValueChange={(next) => {
            if (isMemorySectionTab(next)) {
              void switchSection(next)
            }
          }}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="flex shrink-0 items-center justify-between gap-1.5 pb-2">
            <TabsList size="sm">
              <TabsTrigger value="memory">{MEMORY_FILE}</TabsTrigger>
              <TabsTrigger value="soul">{SOUL_FILE}</TabsTrigger>
              <TabsTrigger value="topics">
                {t('ampStudio.memory.topicsTab', 'Topics')}
                {topicCount && topicCount > 0 ? (
                  <span className="ml-1 tabular-nums opacity-70">{topicCount}</span>
                ) : null}
              </TabsTrigger>
            </TabsList>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={offline}
                  onClick={handleDistillFromChat}
                  data-amp-distill-topic=""
                >
                  <Sparkles className="size-3.5" />
                  <span className="truncate">{distillLabel}</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" align="end" sideOffset={4}>
                {t(
                  'ampStudio.memory.distillTooltip',
                  'Prepare a prompt in the active topic composer to distill conclusions into memory'
                )}
              </TooltipContent>
            </Tooltip>
          </div>

          <TabsContent value="memory" className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto pr-0.5">
              <BotMemoryBody
                bot={bot}
                home={home}
                onOpenAsFile={() => openBotHomeFileTab(bot, home, MEMORY_FILE)}
              >
                <BotTopicQuickLinks
                  home={home}
                  onSelectTopic={(name) => {
                    setSelectedTopic(name)
                    void switchSection('topics')
                  }}
                />
              </BotMemoryBody>
            </div>
          </TabsContent>

          <TabsContent value="soul" className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col overflow-y-auto pr-0.5">
              <BotSoulBody
                home={home}
                onOpenAsFile={() => openBotHomeFileTab(bot, home, SOUL_FILE)}
              />
            </div>
          </TabsContent>

          <TabsContent value="topics" className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col overflow-y-auto pr-0.5">
              <BotTopicFilesView
                key={topicsRefreshTick}
                bot={bot}
                home={home}
                selectedTopic={selectedTopic}
                onSelectTopic={setSelectedTopic}
                onRefreshTopics={() => setTopicsRefreshTick((n) => n + 1)}
              />
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </BotSettingsLeaveGuardContext.Provider>
  )
}

export function BotSoulMemoryForBot({
  bot,
  defaultSection
}: {
  bot: Bot
  defaultSection?: MemorySectionTab
}): React.JSX.Element {
  useAmpStudioZhPatch()
  const t = useTranslate()
  const home = useBotHome(bot)
  const offline = useBotHostOffline(bot.hostId)
  const readOnly = useSharedBotHostOf(bot.hostId) !== null
  const now = useBotNow(bot)
  const needsYou = useBotNeedsYouCount(bot, now)
  const picture = useBotPictureSetting(bot, (updates) => updateBotReporting(bot, updates))

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden" data-amp-bot-memory-panel="">
      <BotPanelHeader
        bot={bot}
        now={{ needsYou, working: now.working }}
        picture={picture}
        offline={offline}
      />

      {readOnly ? (
        <p className="px-3 py-3 text-xs leading-5 text-muted-foreground">
          {t(
            'ampStudio.memory.sharedReadOnly',
            "Soul and memory files belong to this bot's owner and can only be edited on the owner's Orca."
          )}
        </p>
      ) : !home ? (
        <p className="px-3 py-3 text-xs leading-5 text-muted-foreground">
          {t(
            'bots.settingsView.noHome',
            'Can’t open {{name}}’s soul and memory here. They stay in its folder at {{path}}.',
            { name: bot.name, path: botFolderDisplay(bot.folder) }
          )}
        </p>
      ) : (
        <BotSoulMemoryTabs
          bot={bot}
          home={home}
          offline={offline}
          defaultSection={defaultSection}
        />
      )}
    </div>
  )
}

export default function BotSoulMemoryPanel(): React.JSX.Element | null {
  const workspaceId = useAppStore((s) => s.activeWorktreeId)
  const bot = useBotForWorkspace(workspaceId)
  return bot ? <BotSoulMemoryForBot key={bot.id} bot={bot} /> : null
}
