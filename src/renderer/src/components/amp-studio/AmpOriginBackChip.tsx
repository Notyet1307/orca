import { ArrowLeft, X } from 'lucide-react'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { AMP_RETURN_ORIGIN_SHORTCUT_BINDING, getAmpShortcutKeys } from './amp-studio-shortcuts'
import { useAmpStudioZhPatch } from './amp-studio-zh'
import {
  clearAmpNavigationOrigin,
  returnToAmpNavigationOrigin,
  useAmpNavigationOrigin
} from './navigation-origin'

const NO_DRAG_STYLE: React.CSSProperties & { WebkitAppRegion: string } = {
  WebkitAppRegion: 'no-drag'
}

export function AmpOriginBackChip({
  worktreeId,
  show
}: {
  worktreeId: string
  show: boolean
}): React.JSX.Element | null {
  useAmpStudioZhPatch()
  const t = useTranslate()
  const activeHostId = useAppStore((s) => s.activeWorkspaceExecutionHostId)
  const origin = useAmpNavigationOrigin(worktreeId, activeHostId)
  if (!show || !origin) {
    return null
  }

  const label = origin.topicLabel ? `${origin.botName} · ${origin.topicLabel}` : origin.botName
  const tooltipText = t('ampStudio.nav.returnTooltip', 'Return to {{target}}', { target: label })
  const dismissLabel = t('ampStudio.nav.dismissOrigin', 'Dismiss return link')

  return (
    <div
      style={NO_DRAG_STYLE}
      data-amp-origin-back=""
      className="group/origin ml-1.5 mr-1 flex shrink-0 items-center self-center rounded-md bg-accent/65 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={() => returnToAmpNavigationOrigin(worktreeId, activeHostId)}
            className="inline-flex h-6 max-w-44 items-center gap-1 rounded-l-md pr-1.5 pl-2 font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <ArrowLeft className="size-3.5 shrink-0" />
            <span className="truncate">{label}</span>
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom" align="start" sideOffset={4}>
          <span className="inline-flex items-center gap-1.5">
            <span>{tooltipText}</span>
            <ShortcutKeyCombo
              keys={getAmpShortcutKeys(AMP_RETURN_ORIGIN_SHORTCUT_BINDING)}
              size="compact"
              onFill
            />
          </span>
        </TooltipContent>
      </Tooltip>

      <button
        type="button"
        aria-label={dismissLabel}
        onClick={() => clearAmpNavigationOrigin(worktreeId, activeHostId)}
        className="inline-flex h-6 w-5 items-center justify-center rounded-r-md text-muted-foreground/70 opacity-0 transition-opacity group-hover/origin:opacity-100 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <X className="size-3" />
      </button>
    </div>
  )
}
