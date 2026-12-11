import React from 'react'
import { CloudOff, Inbox, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { SIDEBAR_NAV_DIMMED_ICON_CLASS_NAME } from '@/components/sidebar/chrome/sidebar-nav-controls'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store'
import {
  toggleAmpNeedYouActivity,
  useAmpNeedYouSnapshot,
  type AmpNeedYouSnapshot
} from './amp-need-you'
import { AMP_NEED_YOU_SHORTCUT_BINDING, getAmpShortcutKeys } from './amp-studio-shortcuts'
import { useAmpStudioZhPatch } from './amp-studio-zh'

export function AmpSidebarNeedYouRowView({
  snapshot,
  active,
  onToggle
}: {
  snapshot: AmpNeedYouSnapshot
  active: boolean
  onToggle: () => void
}): React.JSX.Element {
  useAmpStudioZhPatch()
  useTranslation()
  const t = useTranslate()
  const shortcutKeys = getAmpShortcutKeys(AMP_NEED_YOU_SHORTCUT_BINDING)

  const { count, syncState, unsyncedHosts } = snapshot
  const unsynced = syncState !== 'synced'
  const hasItems = count > 0

  const mainLabel = unsynced
    ? hasItems
      ? t('ampStudio.needYou.partialCount', '{{n}}+ Need You', { n: count })
      : t('ampStudio.needYou.baseLabel', 'Need You')
    : hasItems
      ? t('ampStudio.needYou.activeCount', '{{n}} Need You', { n: count })
      : t('ampStudio.needYou.zeroCount', '0 Need You')

  const syncBadge =
    syncState === 'offline'
      ? t('ampStudio.needYou.offlineBadge', 'Offline')
      : syncState === 'pending-sync'
        ? t('ampStudio.needYou.pendingBadge', 'Pending')
        : null

  const hostDetail = unsyncedHosts.join(', ')
  const ariaLabel =
    syncState === 'offline'
      ? hostDetail
        ? t('ampStudio.needYou.ariaOfflineHost', '{{label}} ({{host}} offline, pending sync)', {
            label: mainLabel,
            host: hostDetail
          })
        : t('ampStudio.needYou.ariaOffline', '{{label}} (remote host offline, pending sync)', {
            label: mainLabel
          })
      : syncState === 'pending-sync'
        ? t('ampStudio.needYou.ariaPendingSync', '{{label}} (pending initial sync)', {
            label: mainLabel
          })
        : mainLabel

  return (
    <div className="px-2 pt-2 pb-0.5" data-amp-need-you={syncState}>
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={active}
        aria-label={ariaLabel}
        className={cn(
          'group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] font-medium tracking-tight transition-colors focus-visible:ring-2 focus-visible:ring-worktree-sidebar-ring focus-visible:outline-none',
          active
            ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground'
            : hasItems
              ? 'text-worktree-sidebar-foreground hover:bg-worktree-sidebar-foreground/8'
              : 'text-worktree-sidebar-foreground/60 hover:bg-worktree-sidebar-foreground/8'
        )}
      >
        <span className="flex size-4 shrink-0 items-center justify-center" aria-hidden="true">
          {hasItems ? (
            <span className="size-2 rounded-full bg-unread" />
          ) : syncState === 'offline' ? (
            <CloudOff
              className={cn('size-3.5', !active && 'text-worktree-sidebar-foreground/55')}
              strokeWidth={1.75}
            />
          ) : syncState === 'pending-sync' ? (
            <RefreshCw
              className={cn('size-3.5', !active && SIDEBAR_NAV_DIMMED_ICON_CLASS_NAME)}
              strokeWidth={1.75}
            />
          ) : (
            <Inbox
              className={cn('size-4', !active && SIDEBAR_NAV_DIMMED_ICON_CLASS_NAME)}
              strokeWidth={active ? 2.25 : 1.75}
            />
          )}
        </span>

        <span className="min-w-0 flex-1 truncate tabular-nums">{mainLabel}</span>

        {syncBadge ? (
          <span
            data-amp-need-you-sync-badge=""
            className="shrink-0 rounded-full border border-worktree-sidebar-border/80 bg-worktree-sidebar-foreground/6 px-1.5 py-px text-2xs font-medium text-worktree-sidebar-foreground/65 group-hover:hidden group-focus-visible:hidden"
          >
            {syncBadge}
          </span>
        ) : null}

        <span className="pointer-events-none hidden shrink-0 items-center gap-1 group-hover:flex group-focus-visible:flex">
          <ShortcutKeyCombo keys={shortcutKeys} size="compact" />
        </span>
      </button>
    </div>
  )
}

export const AmpSidebarNeedYouRow = React.memo(function AmpSidebarNeedYouRow(): React.JSX.Element {
  const snapshot = useAmpNeedYouSnapshot()
  const active = useAppStore(
    (s) => s.activeView === 'terminal' && (s.sidebarBody ?? 'workspaces') === 'agents'
  )

  return (
    <AmpSidebarNeedYouRowView
      snapshot={snapshot}
      active={active}
      onToggle={toggleAmpNeedYouActivity}
    />
  )
})
