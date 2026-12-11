import { getShortcutPlatform } from '@/lib/keyboard/shortcut-platform'
import { formatKeybinding, formatKeybindingList } from '../../../../shared/keybindings/formatting'
import { keybindingMatchesInput } from '../../../../shared/keybindings/matching'
import type { KeybindingInput } from '../../../../shared/keybindings/types'

export const AMP_NEED_YOU_SHORTCUT_BINDING = 'Mod+Alt+U'
export const AMP_BOT_MEMORY_SHORTCUT_BINDING = 'Mod+Shift+L'
export const AMP_RETURN_ORIGIN_SHORTCUT_BINDING = 'Mod+Alt+O'

export const AMP_DUAL_SIDEBAR_BREAKPOINT = 1080
export const AMP_COMPACT_CANVAS_BREAKPOINT = 760

export function getAmpShortcutKeys(
  binding: string,
  platform: NodeJS.Platform = getShortcutPlatform()
): string[] {
  return formatKeybinding(binding, platform)
}

export function getAmpShortcutLabel(
  binding: string,
  platform: NodeJS.Platform = getShortcutPlatform()
): string {
  return formatKeybindingList([binding], platform)
}

export function matchesAmpShortcut(
  binding: string,
  input: KeybindingInput,
  platform: NodeJS.Platform = getShortcutPlatform()
): boolean {
  return keybindingMatchesInput(binding, input, platform)
}

export type AmpResponsiveLatches = {
  autoCollapsedLeft: boolean
  autoCollapsedRight: boolean
}

export type AmpResponsiveSidebarState = {
  sidebarOpen: boolean
  rightSidebarOpen: boolean
}

export type AmpResponsiveCollapseStep = {
  nextSidebarOpen?: boolean
  nextRightSidebarOpen?: boolean
  latches: AmpResponsiveLatches
}

/**
 * Computes non-destructive sidebar collapse/restore transitions only when crossing width breakpoints,
 * so manual Cmd+B / Cmd+L toggles at a fixed window width are never fought.
 */
export function computeAmpResponsiveSidebarCollapse(
  prevWidth: number,
  nextWidth: number,
  current: AmpResponsiveSidebarState,
  latches: AmpResponsiveLatches
): AmpResponsiveCollapseStep {
  if (!Number.isFinite(prevWidth) || !Number.isFinite(nextWidth) || prevWidth === nextWidth) {
    return { latches }
  }

  let { autoCollapsedLeft, autoCollapsedRight } = latches
  let nextSidebarOpen: boolean | undefined
  let nextRightSidebarOpen: boolean | undefined
  let effectiveLeft = current.sidebarOpen
  let effectiveRight = current.rightSidebarOpen

  // Shrinking below dual-sidebar comfort threshold folds the left workspace list first when both are open.
  if (prevWidth >= AMP_DUAL_SIDEBAR_BREAKPOINT && nextWidth < AMP_DUAL_SIDEBAR_BREAKPOINT) {
    if (effectiveLeft && effectiveRight) {
      nextSidebarOpen = false
      effectiveLeft = false
      autoCollapsedLeft = true
    }
  }

  // Shrinking into compact single-canvas width folds any remaining open sidebars.
  if (prevWidth >= AMP_COMPACT_CANVAS_BREAKPOINT && nextWidth < AMP_COMPACT_CANVAS_BREAKPOINT) {
    if (effectiveLeft) {
      nextSidebarOpen = false
      effectiveLeft = false
      autoCollapsedLeft = true
    }
    if (effectiveRight) {
      nextRightSidebarOpen = false
      effectiveRight = false
      autoCollapsedRight = true
    }
  }

  // Widening out of compact width restores an auto-collapsed right inspector first.
  if (prevWidth < AMP_COMPACT_CANVAS_BREAKPOINT && nextWidth >= AMP_COMPACT_CANVAS_BREAKPOINT) {
    if (autoCollapsedRight && !effectiveRight) {
      nextRightSidebarOpen = true
      effectiveRight = true
    }
    autoCollapsedRight = false
  }

  // Widening back to full dual-sidebar width restores an auto-collapsed left workspace list.
  if (prevWidth < AMP_DUAL_SIDEBAR_BREAKPOINT && nextWidth >= AMP_DUAL_SIDEBAR_BREAKPOINT) {
    if (autoCollapsedLeft && !effectiveLeft) {
      nextSidebarOpen = true
    }
    autoCollapsedLeft = false
  }

  return {
    ...(nextSidebarOpen !== undefined ? { nextSidebarOpen } : {}),
    ...(nextRightSidebarOpen !== undefined ? { nextRightSidebarOpen } : {}),
    latches: { autoCollapsedLeft, autoCollapsedRight }
  }
}

export function computeAmpInitialResponsiveSidebarCollapse(
  width: number,
  current: AmpResponsiveSidebarState
): AmpResponsiveCollapseStep {
  if (!Number.isFinite(width) || width >= AMP_DUAL_SIDEBAR_BREAKPOINT) {
    return { latches: { autoCollapsedLeft: false, autoCollapsedRight: false } }
  }
  return computeAmpResponsiveSidebarCollapse(AMP_DUAL_SIDEBAR_BREAKPOINT, width, current, {
    autoCollapsedLeft: false,
    autoCollapsedRight: false
  })
}
