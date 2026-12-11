import React, { useMemo } from 'react'
import { BookOpen, FileText, FolderGit2 } from 'lucide-react'
import { CommentMarkdownDocumentCode } from '@/components/comment-markdown/comment-markdown-code-renderers'
import { useAppStore } from '@/store'
import { useRepos } from '@/store/repos/use-repository-catalog'
import type { Repo } from '../../../../shared/repository/repo-types'
import { physicalWorkspaceOf } from '../../../../shared/workspace/identity/person-workspace-key'
import { useBotForWorkspace } from '../bots/bot-workspace'
import { requestOpenAmpBotMemorySection } from './amp-memory-focus-intent'
import { openRepoWorkspaceFromBotChat } from './navigation-origin'

type ResolvedInlineEntity =
  | { kind: 'soul'; label: string }
  | { kind: 'memory'; label: string }
  | { kind: 'topic-file'; label: string; topicFile: string }
  | { kind: 'project'; label: string; repo: Repo }

function repoTailName(path: string): string {
  const normalized = path.replace(/[\\/]+$/, '')
  const slashIndex = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'))
  return slashIndex >= 0 ? normalized.slice(slashIndex + 1) : normalized
}

function buildRepoLookup(repos: readonly Repo[]): ReadonlyMap<string, Repo> {
  const map = new Map<string, Repo>()
  for (const repo of repos) {
    const displayKey = repo.displayName.trim().toLowerCase()
    if (displayKey.length >= 2 && !map.has(displayKey)) {
      map.set(displayKey, repo)
    }
    const tailKey = repoTailName(repo.path).trim().toLowerCase()
    if (tailKey.length >= 2 && !map.has(tailKey)) {
      map.set(tailKey, repo)
    }
  }
  return map
}

function extractSingleLineCodeText(children: React.ReactNode): string | null {
  const parts = React.Children.toArray(children)
  if (parts.length !== 1 || typeof parts[0] !== 'string') {
    return null
  }
  const raw = parts[0]
  if (raw.includes('\n') || raw.length < 2 || raw.length > 96) {
    return null
  }
  return raw.trim()
}

function resolveInlineEntity(
  text: string,
  onBotWorkspace: boolean,
  activeRepoId: string | null,
  reposByName: ReadonlyMap<string, Repo>
): ResolvedInlineEntity | null {
  if (onBotWorkspace) {
    if (text === 'SOUL.md') {
      return { kind: 'soul', label: text }
    }
    if (text === 'MEMORY.md') {
      return { kind: 'memory', label: text }
    }
    const topicMatch = /^memory\/([A-Za-z0-9._-]+\.md)$/.exec(text)
    if (topicMatch) {
      return { kind: 'topic-file', label: text, topicFile: topicMatch[1] }
    }
  }

  const candidateKey = repoTailName(text).toLowerCase()
  const matchedRepo =
    reposByName.get(text.toLowerCase()) ??
    (text.includes('/') && !text.includes(' ') ? reposByName.get(candidateKey) : undefined)
  if (matchedRepo && matchedRepo.id !== activeRepoId) {
    return { kind: 'project', label: text, repo: matchedRepo }
  }
  return null
}

export function NativeChatInlineEntityCode({
  className,
  children
}: {
  className?: string
  children?: React.ReactNode
}): React.JSX.Element {
  const activeWorktreeId = useAppStore((s) =>
    s.activeWorktreeId ? physicalWorkspaceOf(s.activeWorktreeId) : null
  )
  const activeRepoId = useAppStore((s) => s.activeRepoId)
  const bot = useBotForWorkspace(activeWorktreeId)
  const repos = useRepos()
  const reposByName = useMemo(() => buildRepoLookup(repos), [repos])

  const inlineText = className ? null : extractSingleLineCodeText(children)
  const entity = inlineText
    ? resolveInlineEntity(inlineText, bot !== null, activeRepoId, reposByName)
    : null

  if (!entity) {
    return (
      <CommentMarkdownDocumentCode className={className}>{children}</CommentMarkdownDocumentCode>
    )
  }

  const handleActivate = (): void => {
    switch (entity.kind) {
      case 'soul':
        requestOpenAmpBotMemorySection('soul', {
          botId: bot?.id ?? null,
          botHostId: bot?.hostId ?? null
        })
        return
      case 'memory':
        requestOpenAmpBotMemorySection('memory', {
          botId: bot?.id ?? null,
          botHostId: bot?.hostId ?? null,
          memorySubTab: 'facts'
        })
        return
      case 'topic-file':
        requestOpenAmpBotMemorySection('topics', {
          botId: bot?.id ?? null,
          botHostId: bot?.hostId ?? null,
          topicFile: entity.topicFile
        })
        return
      case 'project':
        openRepoWorkspaceFromBotChat(entity.repo)
    }
  }

  const Icon =
    entity.kind === 'project' ? FolderGit2 : entity.kind === 'topic-file' ? FileText : BookOpen

  return (
    <button
      type="button"
      dir="ltr"
      data-amp-entity-chip={entity.kind}
      onClick={handleActivate}
      className="mx-0.5 inline-flex cursor-pointer items-center gap-1 rounded-md border border-chat-inline-code-border bg-chat-inline-code-surface px-1.5 py-0.5 align-baseline font-mono text-chat-code text-chat-foreground transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <Icon className="size-3 shrink-0 text-chat-foreground-faint" />
      <span>{entity.label}</span>
    </button>
  )
}
