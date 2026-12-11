import { describe, expect, it } from 'vitest'
import {
  AMP_COMPACT_CANVAS_BREAKPOINT as COMPACT,
  AMP_DUAL_SIDEBAR_BREAKPOINT as DUAL,
  computeAmpResponsiveSidebarCollapse as step,
  type AmpResponsiveLatches
} from './amp-studio-shortcuts'

const NONE: AmpResponsiveLatches = { autoCollapsedLeft: false, autoCollapsedRight: false }

describe('computeAmpResponsiveSidebarCollapse', () => {
  it('restores only what it folded, across a shrink and widen round trip', () => {
    const open = { sidebarOpen: true, rightSidebarOpen: true }
    const narrow = step(DUAL + 100, COMPACT - 10, open, NONE)
    expect(narrow).toEqual({
      nextSidebarOpen: false,
      nextRightSidebarOpen: false,
      latches: { autoCollapsedLeft: true, autoCollapsedRight: true }
    })
    const closed = { sidebarOpen: false, rightSidebarOpen: false }
    const wide = step(COMPACT - 10, DUAL + 100, closed, narrow.latches)
    expect(wide).toEqual({ nextSidebarOpen: true, nextRightSidebarOpen: true, latches: NONE })
  })

  it('never reopens a sidebar the user closed, and ignores resizes that cross no breakpoint', () => {
    const userClosedLeft = { sidebarOpen: false, rightSidebarOpen: true }
    expect(step(DUAL - 10, DUAL + 100, userClosedLeft, NONE)).toEqual({ latches: NONE })
    const open = { sidebarOpen: true, rightSidebarOpen: true }
    expect(step(DUAL + 200, DUAL + 100, open, NONE)).toEqual({ latches: NONE })
  })
})
