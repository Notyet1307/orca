import { useEffect } from 'react'
import { canRevealRightSidebar } from '@/components/right-sidebar/visibility/right-sidebar-visibility'
import { readBots } from '@/lib/bot-catalog-snapshot'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/keyboard/app-keyboard-router'
import { isModalBackdropShown } from '@/lib/overlay-interaction/visible-overlay'
import { selectWorktreeCreationSurfaceShown } from '@/lib/workspace/creation/worktree-creation-surface'
import { useAppStore } from '@/store'
import { physicalWorkspaceOf } from '../../../../shared/workspace/identity/person-workspace-key'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import {
  readLatestAmpMemoryFocusTarget,
  requestOpenAmpBotMemorySection
} from './amp-memory-focus-intent'
import { toggleAmpNeedYouActivity } from './amp-need-you'
import {
  AMP_BOT_MEMORY_SHORTCUT_BINDING,
  AMP_NEED_YOU_SHORTCUT_BINDING,
  AMP_RETURN_ORIGIN_SHORTCUT_BINDING,
  computeAmpResponsiveSidebarCollapse,
  matchesAmpShortcut,
  type AmpResponsiveLatches
} from './amp-studio-shortcuts'
import { readAmpNavigationOrigin, returnToAmpNavigationOrigin } from './navigation-origin'

const MEMORY_SECTION_ORDER = ['memory', 'soul', 'topics'] as const

function nextMemorySection(
  current: (typeof MEMORY_SECTION_ORDER)[number] | undefined
): (typeof MEMORY_SECTION_ORDER)[number] {
  const index = current ? MEMORY_SECTION_ORDER.indexOf(current) : -1
  return MEMORY_SECTION_ORDER[(index + 1) % MEMORY_SECTION_ORDER.length]
}

export function AmpStudioShellController(): null {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing || event.key === 'Process') {
        return
      }
      if (
        event.target instanceof Element &&
        event.target.closest('[data-shortcut-recorder-active]') !== null
      ) {
        return
      }
      if (isModalBackdropShown()) {
        return
      }

      if (matchesAmpShortcut(AMP_NEED_YOU_SHORTCUT_BINDING, event)) {
        event.preventDefault()
        toggleAmpNeedYouActivity()
        return
      }

      const state = useAppStore.getState()

      if (matchesAmpShortcut(AMP_RETURN_ORIGIN_SHORTCUT_BINDING, event)) {
        if (
          state.activeView === 'terminal' &&
          state.activeWorktreeId &&
          readAmpNavigationOrigin(state.activeWorktreeId)
        ) {
          event.preventDefault()
          returnToAmpNavigationOrigin(state.activeWorktreeId)
        }
        return
      }

      if (matchesAmpShortcut(AMP_BOT_MEMORY_SHORTCUT_BINDING, event)) {
        const creationLayoutActive = selectWorktreeCreationSurfaceShown(state)
        if (
          !state.activeWorktreeId ||
          !canRevealRightSidebar({ activeView: state.activeView, creationLayoutActive })
        ) {
          return
        }
        const activePhysical = physicalWorkspaceOf(state.activeWorktreeId)
        const onBotWorkspace = readBots().some(
          (bot) => folderWorkspaceKey(bot.folderWorkspaceId) === activePhysical
        )
        if (!onBotWorkspace) {
          return
        }
        event.preventDefault()
        const currentSection = readLatestAmpMemoryFocusTarget()?.section
        if (state.rightSidebarOpen && state.rightSidebarTab === 'bot-memory') {
          requestOpenAmpBotMemorySection(nextMemorySection(currentSection ?? 'memory'))
        } else {
          requestOpenAmpBotMemorySection(currentSection ?? 'memory')
        }
      }
    }

    addAppKeyListener('keydown', onKeyDown)
    return () => removeAppKeyListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !Number.isFinite(window.innerWidth) ||
      typeof useAppStore.subscribe !== 'function'
    ) {
      return
    }
    let prevWidth = window.innerWidth
    let latches: AmpResponsiveLatches = {
      autoCollapsedLeft: false,
      autoCollapsedRight: false
    }
    let applyingResponsiveChange = false

    const unsubscribeStore = useAppStore.subscribe((state, prev) => {
      if (applyingResponsiveChange) {
        return
      }
      if (state.sidebarOpen !== prev.sidebarOpen) {
        latches = { ...latches, autoCollapsedLeft: false }
      }
      if (state.rightSidebarOpen !== prev.rightSidebarOpen) {
        latches = { ...latches, autoCollapsedRight: false }
      }
    })

    const onResize = (): void => {
      const nextWidth = window.innerWidth
      if (!Number.isFinite(nextWidth) || nextWidth === prevWidth) {
        return
      }
      const state = useAppStore.getState()
      if (state.activeView !== 'terminal') {
        prevWidth = nextWidth
        return
      }
      const step = computeAmpResponsiveSidebarCollapse(
        prevWidth,
        nextWidth,
        {
          sidebarOpen: state.sidebarOpen,
          rightSidebarOpen: state.rightSidebarOpen
        },
        latches
      )
      prevWidth = nextWidth
      latches = step.latches

      if (step.nextSidebarOpen !== undefined || step.nextRightSidebarOpen !== undefined) {
        applyingResponsiveChange = true
        try {
          if (step.nextSidebarOpen !== undefined) {
            state.setSidebarOpen(step.nextSidebarOpen)
          }
          if (step.nextRightSidebarOpen !== undefined) {
            state.setRightSidebarOpen(step.nextRightSidebarOpen)
          }
        } finally {
          applyingResponsiveChange = false
        }
      }
    }

    window.addEventListener('resize', onResize)
    return () => {
      unsubscribeStore()
      window.removeEventListener('resize', onResize)
    }
  }, [])

  return null
}
