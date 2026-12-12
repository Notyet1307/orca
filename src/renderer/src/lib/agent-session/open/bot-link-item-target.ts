import { create } from 'zustand'

export type BotLinkItemTarget = { sessionId: string; itemId: string }
/** Without an item: the chat's newest output (or top when `fallback === 'top'`). */
export type BotLinkTarget = { sessionId: string; itemId?: string; fallback?: 'bottom' | 'top' }

/** Scroll once; the selected pending prompt stays selected until it resolves. */
export const useBotLinkItemTarget = create<{
  target: BotLinkTarget | null
  prompt: BotLinkItemTarget | null
}>()(() => ({ target: null, prompt: null }))

export function targetBotLinkItem(sessionId: string, itemId?: string): void {
  const target = itemId ? { sessionId, itemId } : null
  useBotLinkItemTarget.setState({ target, prompt: target })
}

export function targetBotLinkItemWithTopFallback(sessionId: string, itemId?: string | null): void {
  const id = itemId || undefined
  useBotLinkItemTarget.setState({
    target: { sessionId, ...(id ? { itemId: id } : {}), fallback: 'top' },
    prompt: id ? { sessionId, itemId: id } : null
  })
}

/** Back to the chat's newest output, keeping any selected prompt. */
export function targetBotChatLatest(sessionId: string): void {
  useBotLinkItemTarget.setState({ target: { sessionId } })
}

export function consumeBotLinkItem(target: BotLinkTarget): void {
  if (useBotLinkItemTarget.getState().target === target) {
    useBotLinkItemTarget.setState({ target: null })
  }
}

export function useBotLinkPrompt<T extends { itemId: string }>(
  sessionId: string,
  prompts: readonly T[]
): T | null {
  const target = useBotLinkItemTarget((state) => state.prompt)
  return (
    (target?.sessionId === sessionId
      ? prompts.find((item) => item.itemId === target.itemId)
      : null) ??
    prompts[0] ??
    null
  )
}
