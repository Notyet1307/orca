import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import type { BotHome } from '../settings/bots/bot-home-files'
import { createTopicFileOnHost, normalizeTopicFileName } from './bot-topic-files-model'

export function BotNewTopicFileForm({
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
