import React, { useMemo } from 'react'
import { BookOpen, FileText, FolderGit2, MessageSquare } from 'lucide-react'
import { openWorkspaceChatRow } from '@/components/bots/bot-session-open'
import { useBotOwnChatTree } from '@/components/bots/use-bot-chat-tree'
import { CommentMarkdownDocumentCode } from '@/components/comment-markdown/comment-markdown-code-renderers'
import { useAppStore } from '@/store'
import { useRepos } from '@/store/repos/use-repository-catalog'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'
import type { WorkspaceAgentContext } from '../../../../shared/bots/workspace-agent-resolution'
import {
  canonicalExecutionHostId,
  getRepoExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import type { Repo } from '../../../../shared/repository/repo-types'
import { OWNER_VIEW_ACCOUNT } from '../../../../shared/workspace/identity/person-workspace-key'
import type { Worktree } from '../../../../shared/worktree/types'
import { useWorkspaceAgent } from '../bots/bot-workspace'
import { requestOpenAmpBotMemorySection } from './amp-memory-focus-intent'
import {
  openRepoWorkspaceFromBotChat,
  resolveMessageItemIdFromElement,
  selectWorktreesForRepoRegistration
} from './navigation-origin'

type ResolvedInlineEntity =
  | { kind: 'soul'; label: string }
  | { kind: 'memory'; label: string }
  | { kind: 'topic-file'; label: string; topicFile: string }
  | { kind: 'topic'; label: string; chat: BotChatTreeChat }
  | { kind: 'project'; label: string; repo: Repo; worktreeId?: string }

function repoTailName(path: string): string {
  const normalized = path.replace(/[\\/]+$/, '')
  const slashIndex = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'))
  return slashIndex >= 0 ? normalized.slice(slashIndex + 1) : normalized
}

export function buildRepoLookup(
  repos: readonly Repo[],
  preferredHostId: ExecutionHostId | null = null
): ReadonlyMap<string, Repo> {
  const preferredCanonical = canonicalExecutionHostId(preferredHostId)
  const ordered = preferredCanonical
    ? [
        ...repos.filter(
          (repo) => canonicalExecutionHostId(getRepoExecutionHostId(repo)) === preferredCanonical
        ),
        ...repos.filter(
          (repo) => canonicalExecutionHostId(getRepoExecutionHostId(repo)) !== preferredCanonical
        )
      ]
    : repos
  const map = new Map<string, Repo>()
  for (const repo of ordered) {
    const displayKey = repo.displayName.trim().toLowerCase()
    if (displayKey.length >= 2 && !map.has(displayKey)) {
      map.set(displayKey, repo)
    }
  }
  for (const repo of ordered) {
    const tailKey = repoTailName(repo.path).trim().toLowerCase()
    if (tailKey.length >= 2 && !map.has(tailKey)) {
      map.set(tailKey, repo)
    }
  }
  return map
}

export function activeTopicOwnerAccountId(
  workspaceAgent: Pick<WorkspaceAgentContext, 'agent' | 'person'> | null
): string {
  if (!workspaceAgent) {
    return OWNER_VIEW_ACCOUNT
  }
  if (workspaceAgent.person !== 'owner') {
    return workspaceAgent.person.accountId
  }
  return workspaceAgent.agent.shareViewer?.accountId ?? OWNER_VIEW_ACCOUNT
}

export function buildTopicLookup(
  chats: readonly BotChatTreeChat[],
  ownerAccountId: string = OWNER_VIEW_ACCOUNT
): ReadonlyMap<string, BotChatTreeChat> {
  const map = new Map<string, BotChatTreeChat>()
  const ambiguous = new Set<string>()
  for (const chat of chats) {
    if (chat.origin !== 'side' || chat.run || chat.homeOf !== undefined) {
      continue
    }
    const chatOwnerAccountId = chat.person?.accountId ?? OWNER_VIEW_ACCOUNT
    if (chatOwnerAccountId !== ownerAccountId) {
      continue
    }
    const key = chat.title.trim().toLowerCase()
    if (key.length < 2 || ambiguous.has(key)) {
      continue
    }
    if (map.has(key)) {
      map.delete(key)
      ambiguous.add(key)
      continue
    }
    map.set(key, chat)
  }
  return map
}

function normalizeGitBranchRef(branch: string): string {
  return branch.replace(/^refs\/heads\//, '').trim()
}

export function findWorktreeByExactBranch(
  worktrees: readonly Worktree[] | undefined,
  branchRef: string
): Worktree | undefined {
  if (!worktrees || worktrees.length === 0) {
    return undefined
  }
  const target = normalizeGitBranchRef(branchRef)
  if (!target) {
    return undefined
  }
  return worktrees.find((wt) => normalizeGitBranchRef(wt.branch) === target)
}

function matchRepoByName(text: string, reposByName: ReadonlyMap<string, Repo>): Repo | undefined {
  const direct = reposByName.get(text.toLowerCase())
  if (direct) {
    return direct
  }
  if (text.includes('/') && !text.includes(' ')) {
    return reposByName.get(repoTailName(text).toLowerCase())
  }
  return undefined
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

function isSameActiveRepoRegistration(
  repo: Repo,
  activeRepoId: string | null,
  activeHostId: ExecutionHostId | null
): boolean {
  const activeCanonical = canonicalExecutionHostId(activeHostId)
  return (
    repo.id === activeRepoId &&
    (activeCanonical === null ||
      canonicalExecutionHostId(getRepoExecutionHostId(repo)) === activeCanonical)
  )
}

export function resolveInlineEntity(
  text: string,
  onBotWorkspace: boolean,
  activeRepoId: string | null,
  activeHostId: ExecutionHostId | null,
  repos: readonly Repo[],
  reposByName: ReadonlyMap<string, Repo>,
  worktreesByRepo: Readonly<Record<string, Worktree[]>>,
  topicsByTitle: ReadonlyMap<string, BotChatTreeChat>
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
    const explicitTopic = /^topic:\s*(.+)$/i.exec(text)
    if (explicitTopic) {
      const chat = topicsByTitle.get(explicitTopic[1].trim().toLowerCase())
      if (chat) {
        return { kind: 'topic', label: explicitTopic[1].trim(), chat }
      }
    }
  }

  const colonIndex = text.indexOf(':')
  if (colonIndex > 0 && colonIndex < text.length - 1) {
    const repoPart = text.slice(0, colonIndex).trim()
    const refPart = text.slice(colonIndex + 1).trim()
    const repo = matchRepoByName(repoPart, reposByName)
    if (repo && !isSameActiveRepoRegistration(repo, activeRepoId, activeHostId)) {
      const repoWorktrees = selectWorktreesForRepoRegistration(worktreesByRepo, repos, repo)
      const matchedWorktree = findWorktreeByExactBranch(repoWorktrees, refPart)
      return matchedWorktree
        ? {
            kind: 'project',
            label: text,
            repo,
            worktreeId: matchedWorktree.id
          }
        : null
    }
  }

  const matchedRepo = matchRepoByName(text, reposByName)
  if (matchedRepo && !isSameActiveRepoRegistration(matchedRepo, activeRepoId, activeHostId)) {
    return { kind: 'project', label: text, repo: matchedRepo }
  }

  if (onBotWorkspace) {
    const matchedTopic = topicsByTitle.get(text.toLowerCase())
    if (matchedTopic) {
      return { kind: 'topic', label: text, chat: matchedTopic }
    }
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
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const activeHostId = useAppStore((s) => s.activeWorkspaceExecutionHostId)
  const activeRepoId = useAppStore((s) => s.activeRepoId)
  const worktreesByRepo = useAppStore(selectWorktreesByRepo)
  const workspaceAgent = useWorkspaceAgent(activeWorktreeId, activeHostId ?? undefined)
  const bot = workspaceAgent?.agent ?? null
  const { chats } = useBotOwnChatTree(bot)
  const repos = useRepos()
  const preferredHostId = bot?.hostId ?? activeHostId
  const reposByName = useMemo(
    () => buildRepoLookup(repos, preferredHostId),
    [repos, preferredHostId]
  )
  const topicOwnerAccountId = activeTopicOwnerAccountId(workspaceAgent)
  const topicsByTitle = useMemo(
    () => buildTopicLookup(chats, topicOwnerAccountId),
    [chats, topicOwnerAccountId]
  )

  const inlineText = className ? null : extractSingleLineCodeText(children)
  const entity = inlineText
    ? resolveInlineEntity(
        inlineText,
        bot !== null,
        activeRepoId,
        activeHostId,
        repos,
        reposByName,
        worktreesByRepo,
        topicsByTitle
      )
    : null

  if (!entity) {
    return (
      <CommentMarkdownDocumentCode className={className}>{children}</CommentMarkdownDocumentCode>
    )
  }

  const handleActivate = (event: React.MouseEvent<HTMLButtonElement>): void => {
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
      case 'topic':
        if (bot) {
          openWorkspaceChatRow(bot, entity.chat, activeWorktreeId ?? undefined)
        }
        return
      case 'project': {
        const messageItemId = resolveMessageItemIdFromElement(event.currentTarget)
        openRepoWorkspaceFromBotChat(entity.repo, {
          worktreeId: entity.worktreeId,
          messageItemId
        })
      }
    }
  }

  const Icon =
    entity.kind === 'project'
      ? FolderGit2
      : entity.kind === 'topic'
        ? MessageSquare
        : entity.kind === 'topic-file'
          ? FileText
          : BookOpen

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
