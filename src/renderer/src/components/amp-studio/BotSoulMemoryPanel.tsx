import { useEffect, useMemo, useRef, useState } from 'react'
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
import { canonicalExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { botFolderDisplay } from '../bots/bot-presentation'
import { useBotForWorkspace } from '../bots/bot-workspace'
import { BotPanelHeader } from '../bots/BotPanelHeader'
import { useBotNeedsYouCount, useBotNow } from '../bots/use-bot-now'
import { updateBotReporting } from '../bots/bot-update-reporting'
import {
  type BotSettingsLeaveGuards,
  BotSettingsLeaveGuardContext,
  createBotSettingsLeaveGuards
} from '../bots/settings-view/bot-settings-leave-guard'
import type { BotHome } from '../settings/bots/bot-home-files'
import { openBotHomeFileTab } from '../settings/bots/bot-home-file-open'
import { BotMemoryBody, BotSoulBody } from '../settings/bots/BotSoulAndMemoryBodies'
import { useBotHome } from '../settings/bots/use-bot-home-file'
import { type BotMemoryTopics, useBotMemoryTopics } from '../settings/bots/use-bot-memory-topics'
import { useBotPictureSetting } from '../settings/bots/use-bot-picture-setting'
import { BotTopicFilesView, BotTopicQuickLinks } from './BotTopicFilesView'
import {
  countNonArchiveTopics,
  listBotTopicFileNames,
  resolveActiveTopicSelection
} from './bot-topic-files-model'
import {
  type AmpMemoryFocusTarget,
  readLatestAmpMemoryFocusTarget,
  subscribeAmpMemoryFocusIntent,
  syncAmpMemoryActiveSection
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

function matchesTargetBot(
  target: AmpMemoryFocusTarget | null,
  botId: string,
  botHostId: Bot['hostId']
): target is AmpMemoryFocusTarget {
  return (
    target !== null &&
    (!target.botId || target.botId === botId) &&
    (!target.botHostId ||
      canonicalExecutionHostId(target.botHostId) === canonicalExecutionHostId(botHostId))
  )
}

function BotTopicCountBadge({ count }: { count: number }): React.JSX.Element | null {
  return count > 0 ? <span className="ml-1 tabular-nums opacity-70">{count}</span> : null
}

function createSerializedLeaveGuard(guards: BotSettingsLeaveGuards): () => Promise<boolean> {
  let inFlight: Promise<boolean> | null = null
  return () => {
    if (inFlight) {
      return Promise.resolve(false)
    }
    const promise = guards.ask().then(
      (allowed) => {
        inFlight = null
        return allowed
      },
      () => {
        inFlight = null
        return false
      }
    )
    inFlight = promise
    return promise
  }
}

function BotSoulMemoryTabs({
  bot,
  home,
  offline,
  defaultSection
}: {
  bot: Bot
  home: BotHome
  offline: boolean
  defaultSection?: MemorySectionTab
}): React.JSX.Element {
  const t = useTranslate()
  const guards = useMemo(() => createBotSettingsLeaveGuards(), [])
  const askLeave = useMemo(() => createSerializedLeaveGuard(guards), [guards])
  const [section, setSection] = useState<MemorySectionTab>(() => {
    const initial = readLatestAmpMemoryFocusTarget()
    return (
      defaultSection ??
      (matchesTargetBot(initial, bot.id, bot.hostId) ? initial.section : undefined) ??
      'memory'
    )
  })
  const [selectedTopic, setSelectedTopic] = useState<string | null>(() => {
    const initial = readLatestAmpMemoryFocusTarget()
    return matchesTargetBot(initial, bot.id, bot.hostId) ? (initial.topicFile ?? null) : null
  })
  const [memorySubTab, setMemorySubTab] = useState<'facts' | 'history'>(() => {
    const initial = readLatestAmpMemoryFocusTarget()
    return matchesTargetBot(initial, bot.id, bot.hostId) && initial.memorySubTab
      ? initial.memorySubTab
      : 'facts'
  })
  const [topicsRefreshTick, setTopicsRefreshTick] = useState(0)
  const [pendingCreated, setPendingCreated] = useState<{
    name: string
    listing: BotMemoryTopics | null
  } | null>(null)
  const topicsListing = useBotMemoryTopics(home, topicsRefreshTick)
  const optimisticCreated =
    pendingCreated && pendingCreated.listing === topicsListing ? pendingCreated.name : null
  const topicNames = useMemo(
    () => listBotTopicFileNames(topicsListing, optimisticCreated),
    [topicsListing, optimisticCreated]
  )
  const effectiveTopic =
    topicsListing !== null ? resolveActiveTopicSelection(topicNames, selectedTopic) : null
  const nonArchiveTopicCount = useMemo(
    () => countNonArchiveTopics(topicsListing, optimisticCreated),
    [topicsListing, optimisticCreated]
  )

  useEffect(() => {
    if (topicsListing !== null && effectiveTopic !== selectedTopic) {
      setSelectedTopic(effectiveTopic)
    }
  }, [effectiveTopic, selectedTopic, topicsListing])

  const navigateWithGuard = async (next: {
    section: MemorySectionTab
    topicFile?: string | null
    memorySubTab?: 'facts' | 'history'
  }): Promise<void> => {
    const sectionChanged = next.section !== section
    const resolvedNextTopic =
      next.topicFile !== undefined
        ? topicsListing !== null
          ? resolveActiveTopicSelection(topicNames, next.topicFile)
          : next.topicFile
        : effectiveTopic
    const topicChanged =
      next.section === 'topics' &&
      section === 'topics' &&
      Boolean(next.topicFile) &&
      resolvedNextTopic !== effectiveTopic
    if ((sectionChanged || topicChanged) && !(await askLeave())) {
      syncAmpMemoryActiveSection(bot.id, section, effectiveTopic, bot.hostId)
      return
    }
    if (next.topicFile) {
      setSelectedTopic(next.topicFile)
    }
    if (next.section === 'memory') {
      if (next.memorySubTab) {
        setMemorySubTab(next.memorySubTab)
      } else if (sectionChanged) {
        setMemorySubTab('facts')
      }
    } else if (sectionChanged) {
      setMemorySubTab('facts')
    }
    if (sectionChanged) {
      setSection(next.section)
    }
    syncAmpMemoryActiveSection(bot.id, next.section, resolvedNextTopic, bot.hostId)
  }

  const navigateRef = useRef(navigateWithGuard)
  useEffect(() => {
    navigateRef.current = navigateWithGuard
  })

  useEffect(
    () =>
      subscribeAmpMemoryFocusIntent((target) => {
        if (!matchesTargetBot(target, bot.id, bot.hostId)) {
          return
        }
        void navigateRef.current({
          section: target.section,
          topicFile: target.topicFile,
          memorySubTab: target.memorySubTab
        })
      }),
    [bot.id, bot.hostId]
  )

  useEffect(() => {
    syncAmpMemoryActiveSection(bot.id, section, effectiveTopic, bot.hostId)
  }, [bot.id, bot.hostId, section, effectiveTopic])

  const focusedChatTab = useAppStore((s) => selectFocusedChatTab(s, s.activeWorktreeId))
  const isSideTopic = useAppStore((s) => {
    if (!focusedChatTab || !s.activeWorktreeId) {
      return false
    }
    return isBotSideChatTab(focusedChatTab, bot, hostlessChatsAreLocal(s, s.activeWorktreeId))
  })

  const switchSection = (next: MemorySectionTab): Promise<void> =>
    navigateWithGuard({ section: next })

  const handleCreatedTopic = (fileName: string): void => {
    setPendingCreated({ name: fileName, listing: topicsListing })
    setSelectedTopic(fileName)
    setTopicsRefreshTick((n) => n + 1)
  }

  const handleDistillFromChat = (): void => {
    const draft = buildDistillDraft(section, effectiveTopic, t)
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
                <BotTopicCountBadge count={nonArchiveTopicCount} />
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
                tab={memorySubTab}
                onTabChange={setMemorySubTab}
                onOpenAsFile={() => openBotHomeFileTab(bot, home, MEMORY_FILE)}
              >
                <BotTopicQuickLinks
                  home={home}
                  listing={topicsListing}
                  onSelectTopic={(name) => {
                    void navigateWithGuard({ section: 'topics', topicFile: name })
                  }}
                />
              </BotMemoryBody>
            </div>
          </TabsContent>

          <TabsContent value="soul" className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col overflow-y-auto pr-0.5">
              <BotSoulBody
                home={home}
                flat
                onOpenAsFile={() => openBotHomeFileTab(bot, home, SOUL_FILE)}
              />
            </div>
          </TabsContent>

          <TabsContent value="topics" className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col overflow-y-auto pr-0.5">
              <BotTopicFilesView
                bot={bot}
                home={home}
                listing={topicsListing}
                topicNames={topicNames}
                activeTopic={effectiveTopic}
                beforeLeave={askLeave}
                onSelectTopic={setSelectedTopic}
                onCreatedTopic={handleCreatedTopic}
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
  const activeHostId = useAppStore((s) => s.activeWorkspaceExecutionHostId)
  const bot = useBotForWorkspace(workspaceId, activeHostId ?? undefined)
  return bot ? <BotSoulMemoryForBot key={`${bot.hostId}:${bot.id}`} bot={bot} /> : null
}
