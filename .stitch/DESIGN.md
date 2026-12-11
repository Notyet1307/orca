---
name: Orca Amp Light
colors:
  shell-frame: '#EAECE7'
  canvas-sheet: '#FAFAF8'
  user-bubble: '#EAEEE8'
  surface-subtle: '#F2F3F0'
  active-row: '#DDE0DA'
  inline-chip: '#EFEFECE6'
  foreground-ink: '#0B0D0B'
  muted-text: '#686C66'
  faint-text: '#8F938D'
  hairline-border: '#D8DBD5'
  composer-fill: '#F4F4F2'
  composer-send: '#6E716B'
  orb-blue: '#2B7CB8'
  orb-amber: '#C86D1F'
  orb-violet: '#6D55B5'
  diff-added: '#247A4D'
  diff-modified: '#B8741A'
  diff-deleted: '#C43B31'
typography:
  page-title:
    fontFamily: -apple-system, BlinkMacSystemFont, Geist, PingFang SC, sans-serif
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 24px
    letterSpacing: -0.015em
  body-prose:
    fontFamily: -apple-system, BlinkMacSystemFont, Geist, PingFang SC, sans-serif
    fontSize: 14px
    fontWeight: '400'
    lineHeight: '1.62'
  ui-chrome:
    fontFamily: -apple-system, BlinkMacSystemFont, Geist, PingFang SC, sans-serif
    fontSize: 13px
    fontWeight: '500'
    lineHeight: '1.4'
  code-mono:
    fontFamily: Berkeley Mono, Geist Mono, SF Mono, monospace
    fontSize: 12.5px
    fontWeight: '400'
    lineHeight: '1.55'
rounded:
  sm: 6px
  md: 8px
  lg: 12px
  xl: 18px
  full: 9999px
spacing:
  rail: 44px
  sidebar: 224px
  inspector: 320px
---

# Design System: Orca Studio (AMP-Inspired Native macOS Light)

## 1. Visual Theme & Atmosphere

Inspired directly by the native macOS **Amp** desktop experience (`Spaces`, `Threads`, `Orbs`, and `Views`). The aesthetic is **ultra-quiet, translucent stone-and-porcelain minimalism**:

- **Sheet-on-Frame Architecture:** An outer cool-warm sage-stone window frame (`#EAECE7`) seamlessly unifies the far-left icon rail, the navigation sidebar, the inactive top tab strip, and (when open) the right context inspector — **with zero vertical divider lines between the icon rail and sidebar**. Floating inside this frame is a crisp, generously expanse of porcelain-white canvas (`#FAFAF8`) with `12px` rounded corners, seamlessly fused at the top edge into the active folder-style tab.
- **Zero Heavy Solid Buttons:** There are **NO large dark or colored rectangular CTA buttons anywhere in the chrome**. Every toolbar action (`Share`, `Views`, `Ship`, `Review`, `Sync`, `Distill`) is an understated `13px` icon-plus-label ghost button or a whisper-light translucent pill (`#E1E3DD`). Color appears _only_ in delicate `13px` geometric line icons (blue, amber, violet orb/bot emblems) and tiny diff stat numbers (`+142 -8`).
- **Density & Breathing Room:** Calm, generous negative space around conversations (`660px` centered thread column inside a vast `#FAFAF8` sheet), paired with crisp, compact `13px` native macOS lists in the outer stone sidebars.

## 2. Color Palette & Roles

- **Stone Window Frame** (`#EAECE7`) — Continuous outer shell background shared by the `44px` icon rail, `224px` left sidebar, top tab trough, and right inspector panel.
- **Porcelain Canvas Sheet** (`#FAFAF8`) — Primary inset rounded conversation & work canvas; seamlessly merges upward into the currently active top tab.
- **Selected Sidebar Pill** (`#DDE0DA`) — Quiet tonal darkening (`rgba(11, 13, 11, 0.07)`) for the active sidebar row or active rail icon square (`32x32px`, `8px` radius). No colored selection bars.
- **User Prompt Bubble** (`#EAEEE8`) — Compact, right-aligned soft sage-mist pill (`16px` radius, `1px` subtle `#D5DDD3` border) holding user messages; short prompts shrink-wrap cleanly.
- **Inline Entity Chip** (`#F1F2EE` with `1px` `#D7DAD4` border, `6px` radius) — Signature Amp inline reference pills embedded directly inside prose sentences (e.g. `[⑂ 网关鉴权隔离]`, `[📄 MEMORY.md]`, `[📦 orca-shell]`) to link branches, memory files, and spawned projects without bulky banner cards.
- **Code & Composer Surface** (`#F3F4F1`) — Whisper-soft fill for markdown code blocks (`10px` radius) and the bottom floating composer capsule (`20px` radius, `1px` `#D6D8D2` stroke, zero drop-shadow).
- **Deep Carbon Ink** (`#0B0D0B`) — Primary prose, active tab title, and crisp bold lead-ins.
- **Stone Slate** (`#686C66`) — Secondary descriptions, tool-call status lines (`◎ Started branch...`), sidebar section labels, and toolbar actions.
- **Hairline Mist** (`#D8DBD5` / `rgba(135, 139, 134, 0.22)`) — Ultra-subtle 1px border around the inset porcelain canvas and horizontal rule extensions beside sidebar section headers (`Bots ————————— +`).
- **Micro-Icon Accents Only:** Cerulean Orb (`#2B7CB8`), Amber Space (`#C86D1F`), Violet Idle (`#6D55B5`), Diff Green (`#247A4D`), Diff Ochre (`#B8741A`), Diff Red (`#C43B31`).

## 3. Typography Rules

- **Pure Native Sans-Serif Everywhere (No Serifs):** `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Geist", "PingFang SC", sans-serif`. Clean, crisp, modern macOS native proportions. Serifs are strictly banned.
- **Scale Discipline:**
  - **Inline Document / Deep-Dive Heading:** `18px`, weight `600`, tracking `-0.015em` (`#0B0D0B`).
  - **Thread Prose:** `14.5px`, weight `400`, line-height `1.62`, comfortable `64ch–68ch` measure. Bot replies sit directly on the `#FAFAF8` porcelain canvas with **no bubble, no avatar box, and no card border** — often opening with a crisp bold summary word (`**结论：** ...`).
  - **Sidebar, Tabs & Inspector Chrome:** `13px`, weight `400` (`500` when active), tight single-line truncation with subtle `12px` secondary sub-lines (`#686C66`).
- **Monospace:** `Berkeley Mono, Geist Mono, SF Mono` (`12.5px`) for shell one-liners (`$ orca ...`), code blocks, and diff stats.

## 4. Signature AMP Structural Components

1. **Borderless Unified Left Rail + Sidebar (`44px` + `224px` on `#EAECE7`):**
   - Far-left `44px` icon rail: macOS traffic lights at top, followed by `1.5px` monochrome line icons (`Threads/Chats`, `Bots`, `Memory/Docs`, `Projects`, `Environments`, `⋯`), active icon framed in a subtle `#DDE0DA` rounded square; user avatar + tiny status dot at bottom-left.
   - Top utility strip of sidebar: back/forward arrows `← →`, `@` mentions, `🔍` search, and one tiny `26px` dark ink circle (`#141614`) with a white compose/new icon.
   - Section headers styled exactly like Amp: muted `12.5px` label followed immediately by a `1px` horizontal hairline stretching across to a trailing `+` or count (`0 Need You`, `Bots ————————— +`, `Projects ——————— 3`, `Inactive Last 72h ———`).
2. **Fused Folder-Tab Top Bar (`38px` height):**
   - Sits on the `#EAECE7` stone frame. The active tab (`◎ 架构与规划师 · 网关鉴权 ⋯`) has a `#FAFAF8` background with rounded top corners (`10px`) that **fuses seamlessly with zero border** into the `#FAFAF8` main canvas below, plus a quiet `+` button right next to the tab to fork/open a branch tab.
   - Far-right of top bar: lightweight pills/icons (`✦ 沉淀`, `Views` toggle, and a subtle `原版` icon/pill).
3. **Minimalist Canvas Thread & Inline Chips:**
   - User prompts float right as compact `#EAEEE8` pills.
   - Agent tool/branch actions appear as single quiet lines (`◎ Forked from Home chat · Read SOUL.md & MEMORY.md`) above borderless prose paragraphs.
   - Cross-references to branches, memory files, and projects render as **inline clickable chips** (`[⑂ 网关鉴权与隔离]`, `[📄 MEMORY.md]`, `[📦 orca-shell]`) right inside the text flow, plus optional compact 1-line status strips — never giant dashboard banners.
   - Bottom centered floating composer (`max-width: 680px`, `rounded-[20px]`, `#F4F4F2` fill, `1px` `#D6D8D2` border): empty clean text area on top; bottom row has paperclip + subtle model label (`Claude Opus 4.6 · High`) on the left, microphone + `26px` muted-gray circular up-arrow button (`#6E716B`) on the right.
4. **Right Context Inspector (`320px` on `#EAECE7` Stone Frame, toggled via `Views`):**
   - **In Bot Space View:** No nested white cards! Renders directly on the `#EAECE7` stone surface:
     - Top header: Bot title (`架构与规划师`), 2-line goal/role description, host tag (`🖥 Mac mini`).
     - Compact 3-tab strip (`⑂ 分支 4` | `✦ Soul & Memory` | `📦 项目 2`) with the active tab in a small `#DDE0DA` pill.
     - Grouped rows under collapsible headers (`Active ⌄`, `Memory Files ⌄`, `Idle ⌄`): each row has a `13px` colored geometric icon, bold title + relative time (`4m`, `2h`), and a muted 1-line live summary or pending memory diff (`MEMORY.md · +2 lines ready to apply`).
   - **In Project Thread View (Changes / Files / Terminal):**
     - Top tab bar on `#FAFAF8` secondary pane (`Changes` | `Files` | `Terminal`).
     - Action strip underneath: ghost icon-text buttons (`🚀 Ship`, `☰ Review`, `↻ Sync ⌄`) on the left, micro diff stats (`+142 -8 ~3`) on the right.
     - Clean directory-ordered file list (`> StudioShell.tsx src` ... `+142 [A]`, `> App.tsx src` ... `+8 -1 [M]`) expanding inline into a whisper-clean unified code diff.

## 5. Strict Anti-Patterns (Banned)

- **NO** serif fonts (`Fraunces`, `Georgia`, etc.) anywhere.
- **NO** large solid colored buttons (no dark forest-green pill buttons, no blue/purple primary bars).
- **NO** warm yellowed parchment/beige tint — keep the porcelain `#FAFAF8` + cool-warm sage-stone `#EAECE7` crispness.
- **NO** vertical divider line between the leftmost icon rail and the sidebar list.
- **NO** white card-inside-card boxes inside the right sidebar; rows sit directly on the stone surface.
- **NO** avatar boxes or chat bubbles around AI replies; AI replies sit directly on the porcelain canvas.
