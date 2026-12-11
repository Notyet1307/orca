import { useContext, useEffect, useRef, useState } from 'react'
import { FileText, History, Loader2, Plus, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useBotHostOffline } from '@/lib/bot-host-views'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { Bot } from '../../../../shared/bot-types'
import { BOT_MEMORY_ARCHIVE } from '../../../../shared/bots/bot-memory-archive'
import { BotSettingsLeaveGuardContext } from '../bots/settings-view/bot-settings-leave-guard'
import type { BotHome } from '../settings/bots/bot-home-files'
import { openBotHomeFileTab } from '../settings/bots/bot-home-file-open'
import { BotSoulEditor } from '../settings/bots/BotSoulEditor'
import { useBotHomeFile } from '../settings/bots/use-bot-home-file'
import { type BotMemoryTopics, useBotMemoryTopics } from '../settings/bots/use-bot-memory-topics'
import { useBotHostLabel } from '../bots/use-bot-host-label'
import {
  createTopicFileOnHost,
  listBotTopicFileNames,
  normalizeTopicFileName,
  resolveActiveTopicSelection,
  toMemoryPath
} from './bot-topic-files-model'

export { listBotTopicFileNames, normalizeTopicFileName, resolveActiveTopicSelection }

function NewTopicFileForm({
  home,
  existingNames,
  beforeLeave,
  onCreated,
  onCancel
}: {
  home: BotHome
  existingNames: readonly string[]
  beforeLeave: () => Promise<boolean>
  onCreated: (fileName: string) => void
  onCancel: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [draftName, setDraftName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (submitting) {
      return
    }
    const fileName = normalizeTopicFileName(draftName)
    if (!fileName) {
      setError(
        t(
          'ampStudio.memory.invalidTopicName',
          'Use letters, numbers, dots, hyphens, or underscores without paths.'
        )
      )
      return
    }
    if (existingNames.some((name) => name.toLowerCase() === fileName.toLowerCase())) {
      setError(
        t('ampStudio.memory.topicAlreadyExists', '{{file}} already exists.', { file: fileName })
      )
      return
    }
    if (!(await beforeLeave())) {
      return
    }
    setSubmitting(true)
    setError(null)
    const outcome = await createTopicFileOnHost(home, fileName)
    setSubmitting(false)
    if (outcome.status === 'created') {
      onCreated(fileName)
      return
    }
    if (outcome.status === 'exists') {
      setError(
        t('ampStudio.memory.topicAlreadyExists', '{{file}} already exists.', { file: fileName })
      )
      return
    }
    setError(
      outcome.message ?? t('ampStudio.memory.createTopicFailed', "Couldn't create topic file.")
    )
  }

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="flex flex-col gap-1.5 rounded-md border border-border/70 p-2"
    >
      <div className="flex items-center gap-1.5">
        <Input
          ref={inputRef}
          variant="code"
          density="compact"
          value={draftName}
          disabled={submitting}
          aria-label={t('ampStudio.memory.newTopicLabel', 'New topic file name')}
          aria-invalid={error !== null}
          placeholder={t('ampStudio.memory.newTopicPlaceholder', 'topic-name.md')}
          onChange={(event) => {
            setDraftName(event.target.value)
            if (error) {
              setError(null)
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
              event.stopPropagation()
              onCancel()
            }
          }}
        />
        <Button type="submit" variant="secondary" size="xs" disabled={submitting}>
          {t('ampStudio.memory.createTopic', 'Create')}
        </Button>
        <Button type="button" variant="ghost" size="xs" disabled={submitting} onClick={onCancel}>
          {t('common.cancel', 'Cancel')}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-2xs text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  )
}

function TopicDocumentEditor({
  bot,
  home,
  topicName
}: {
  bot: Bot
  home: BotHome
  topicName: string
}): React.JSX.Element {
  const t = useTranslate()
  const relativePath = toMemoryPath(topicName)
  const file = useBotHomeFile(home, relativePath)
  const offline = useBotHostOffline(home.bot.hostId)
  const host = useBotHostLabel(home.bot.hostId)

  if (file.disk !== null) {
    return (
      <BotSoulEditor
        key={relativePath}
        file={{ ...file, disk: file.disk }}
        fileName={relativePath}
        label={relativePath}
        flat
        onOpenAsFile={() => openBotHomeFileTab(bot, home, relativePath)}
      />
    )
  }
  if (file.readError && offline && host) {
    return (
      <p className="px-1 text-xs text-muted-foreground">
        {t('bots.settingsView.unreadOffline', '{{file}} opens once {{host}} is back.', {
          file: relativePath,
          host
        })}
      </p>
    )
  }
  if (file.readError) {
    return (
      <div role="alert" className="flex items-center gap-2 text-xs text-destructive">
        {file.readError}
        <Button variant="ghost" size="xs" onClick={() => void file.refresh()}>
          {t('settings.bots.retry', 'Retry')}
        </Button>
      </div>
    )
  }
  return (
    <div className="flex min-h-24 items-center justify-center gap-2 text-xs text-muted-foreground">
      <Loader2 className="size-4 animate-spin" />
      {t('bots.settingsView.reading', 'Reading {{file}}…', { file: relativePath })}
    </div>
  )
}

export function BotTopicQuickLinks({
  home,
  listing: listingProp,
  onSelectTopic
}: {
  home: BotHome
  listing?: BotMemoryTopics | null
  onSelectTopic: (name: string) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const queried = useBotMemoryTopics(home, 0, listingProp === undefined)
  const listing = listingProp === undefined ? queried : listingProp
  const names = listBotTopicFileNames(listing)
  if (names.length === 0) {
    return null
  }
  return (
    <div className="flex flex-col gap-1.5 pt-1">
      <div className="px-1 text-xs font-medium text-muted-foreground">
        {t('bots.settingsView.topicFiles', 'Topic files')}
      </div>
      <div className="flex flex-col gap-0.5">
        {names.map((name) => {
          const isArchive = name === BOT_MEMORY_ARCHIVE
          return (
            <button
              key={name}
              type="button"
              onClick={() => onSelectTopic(name)}
              className="flex h-8 w-full items-center justify-between gap-2 rounded-md px-2 text-left text-xs text-foreground transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className="flex min-w-0 items-center gap-2">
                {isArchive ? (
                  <History className="size-3.5 shrink-0 text-muted-foreground" />
                ) : (
                  <FileText className="size-3.5 shrink-0 text-muted-foreground" />
                )}
                <span className="truncate font-mono">{name}</span>
              </span>
              <span className="shrink-0 text-2xs text-muted-foreground">
                {t('ampStudio.memory.viewInline', 'View')}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function BotTopicFilesView({
  bot,
  home,
  listing,
  loadingTopics = false,
  topicNames,
  activeTopic,
  beforeLeave: beforeLeaveProp,
  onSelectTopic,
  onCreatedTopic,
  onRefreshTopics
}: {
  bot: Bot
  home: BotHome
  listing: BotMemoryTopics | null
  loadingTopics?: boolean
  topicNames: readonly string[]
  activeTopic: string | null
  beforeLeave?: () => Promise<boolean>
  onSelectTopic: (name: string) => void
  onCreatedTopic: (name: string) => void
  onRefreshTopics: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const guards = useContext(BotSettingsLeaveGuardContext)
  const offline = useBotHostOffline(home.bot.hostId)
  const [creating, setCreating] = useState(false)
  const names = topicNames

  const beforeLeave = (): Promise<boolean> =>
    beforeLeaveProp ? beforeLeaveProp() : guards ? guards.ask() : Promise.resolve(true)

  const handleSelectTopic = async (name: string): Promise<void> => {
    if (name === activeTopic) {
      return
    }
    if (await beforeLeave()) {
      onSelectTopic(name)
    }
  }

  const handleCreated = (fileName: string): void => {
    setCreating(false)
    onCreatedTopic(fileName)
  }

  if (listing === null || loadingTopics) {
    return (
      <div className="flex min-h-24 items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        {t('ampStudio.memory.loadingTopics', 'Loading topic files…')}
      </div>
    )
  }

  if (names.length === 0 || !activeTopic) {
    return (
      <div className="flex flex-col gap-2 px-1 py-3 text-xs text-muted-foreground">
        <p>
          {t(
            'ampStudio.memory.noTopics',
            'No topic files in memory/ yet. Ask the bot in a topic chat to distill notes into memory/<topic>.md.'
          )}
        </p>
        {creating ? (
          <NewTopicFileForm
            home={home}
            existingNames={names}
            beforeLeave={beforeLeave}
            onCreated={handleCreated}
            onCancel={() => setCreating(false)}
          />
        ) : (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="xs"
              disabled={offline}
              onClick={() => setCreating(true)}
            >
              <Plus className="size-3.5" />
              {t('ampStudio.memory.newTopic', 'New topic')}
            </Button>
            <Button type="button" variant="ghost" size="xs" onClick={onRefreshTopics}>
              <RefreshCw className="size-3.5" />
              {t('ampStudio.memory.refresh', 'Refresh')}
            </Button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-1">
        {names.map((name) => {
          const selected = name === activeTopic
          return (
            <button
              key={name}
              type="button"
              onClick={() => void handleSelectTopic(name)}
              className={cn(
                'inline-flex h-6 max-w-full items-center gap-1 rounded-md px-2 font-mono text-2xs transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                selected
                  ? 'bg-accent font-medium text-foreground'
                  : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
              )}
            >
              <span className="truncate">{name}</span>
            </button>
          )
        })}
        <Button
          type="button"
          variant="ghost-muted"
          size="xs-compact"
          disabled={offline}
          onClick={() => setCreating((open) => !open)}
        >
          <Plus className="size-3" />
          {t('ampStudio.memory.newTopic', 'New topic')}
        </Button>
      </div>

      {creating ? (
        <NewTopicFileForm
          home={home}
          existingNames={names}
          beforeLeave={beforeLeave}
          onCreated={handleCreated}
          onCancel={() => setCreating(false)}
        />
      ) : null}

      <TopicDocumentEditor
        key={`${home.bot.hostId}\u0000${home.folderPath}\u0000${activeTopic}`}
        bot={bot}
        home={home}
        topicName={activeTopic}
      />
    </div>
  )
}
