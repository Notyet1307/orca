---
name: Orca Amp Studio
colors:
  shell-frame: '#EAECE7'
  canvas-sheet: '#FAFAF8'
  user-bubble: '#EAEEE8'
  surface-subtle: '#F3F4F1'
  active-row: '#DDE0DA'
  inline-chip: '#F1F2EE'
  foreground-ink: '#0B0D0B'
  muted-text: '#686C66'
  faint-text: '#8F938D'
  hairline-border: '#D8DBD5'
  orb-blue: '#2B7CB8'
  orb-amber: '#C86D1F'
  orb-violet: '#6D55B5'
  diff-added: '#247A4D'
  diff-modified: '#B8741A'
  diff-deleted: '#C43B31'
typography:
  section-heading:
    fontFamily: Geist, -apple-system, BlinkMacSystemFont, PingFang SC, sans-serif
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 24px
    letterSpacing: -0.015em
  body-prose:
    fontFamily: Geist, -apple-system, BlinkMacSystemFont, PingFang SC, sans-serif
    fontSize: 14px
    fontWeight: '400'
    lineHeight: '1.62'
  ui-chrome:
    fontFamily: Geist, -apple-system, BlinkMacSystemFont, PingFang SC, sans-serif
    fontSize: 13px
    fontWeight: '500'
    lineHeight: '1.4'
  code-mono:
    fontFamily: Geist Mono, Berkeley Mono, SF Mono, monospace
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

# Orca Studio 权威设计与持续演进方案（AMP-Inspired Edition）

> **单一事实源声明**：本文档是本仓库前端视觉设计、信息架构与工程演进的**唯一权威规范**。同目录下的 `screens/03-amp-bot-space.{png,html}` 与 `screens/04-amp-project-thread.{png,html}` 仅作为空间比例与视觉氛围的北极星参考；静态画稿中若与本文档存在局部差异（如示意 Emoji、示意伪代码或静态列表数据），一律以本文档为准。

---

## 1. 仓库定位与顶层工程原则

### 1.1 纯自用定位与双机拓扑

- **纯个人自用 Fork（永不向上游 `stablyai/orca` 提 PR）**：界面设计无需迁就上游的通用多人协作、外部 IM 连接器营销或全功能堆叠，**100% 服务于个人高频工作流**，日常不用的低频视觉噪音可在视图层直接折叠或隐藏。
- **双机分离协作**：
  - **Mac mini（执行端）**：常驻官方最新版 Orca Runtime（`ws://<tailscale-ip>:6768`），跟随官方自动更新，不在上面看界面。
  - **MacBook（交互端）**：运行本仓库定制前端（支持 `pnpm dev:web` 浏览器热更新直连或 `pnpm dev` / 本地打包桌面端），通过 Orca 原生跨版本容忍的 E2EE v2 远程协议（`RUNTIME_PROTOCOL_VERSION`）连接 Mac mini。

### 1.2 三层低冲突解耦架构（保障随时无痛同步上游）

上游 `stablyai/orca` 日均合并数十个 PR。为确保未来 Mac mini 协议大版本升级时，本仓库执行 `git fetch upstream main && git rebase upstream/main` 几乎零冲突，所有改造严格分层：

1. **第 1 层 — 零冲突主题层（`orca-amp-theme`）**
   - 通过 Orca 公开的 `PLUGIN_APP_THEME_TOKENS`（`src/shared/plugins/artifacts/plugin-theme-artifact.ts`）与 `main.css` 语义变量承载全部色彩与表面层次。主用 **AMP Light**，同时提供同色系 **AMP Dark** 满足仓库亮/暗成对门禁，组件内严禁硬编码裸 Hex。
2. **第 2 层 — 单外壳原地降噪（Single-Shell Quiet Chrome）**
   - **严禁在 `App.tsx` 整树卸载切换另一套外壳**：必须保留 `AppWorkspaceShell.tsx` 内 `<TerminalWorkbenchContainer>` 的延迟挂载与隐藏保活生命周期，确保切换视图时终端 WebGL、编辑器未保存内容与会话草稿绝不丢失。
   - **不维护“原版 / Studio 双外壳”运行时切换**：只维护一套干净外壳，对原有壳层文件仅做 `<= 10 行` 的开关式减法（去多余分割线、默认收起低频入口）。
3. **第 3 层 — 独立业务模块目录（`src/renderer/src/components/amp-studio/`）**
   - 新增面板与辅助状态全部放入独立的 `components/amp-studio/` 目录（上游永不触碰该路径，rebase 零冲突），在 `right-sidebar-panel-content.tsx` 等宿主文件中仅保留 3~5 行挂载点。

---

## 2. 核心工作流与领域边界

### 2.1 聚焦的两大高频场景

1. **场景 A：职责 Bot 沟通 → 新话题深聊 → 沉淀 `SOUL.md` / `MEMORY.md`**
   - 与负责特定规划职责的常驻 Bot 在**主线会话（Home Chat）**沟通；
   - 涉及细分议题时，在当前 Bot 下开启独立**话题（Topic / Side Chat）**深入讨论，避免污染主线上下文；
   - 讨论收敛后，无需钻多层齿轮设置页或弹新 Tab 遮挡对话，直接在右侧一级 **`Soul & Memory`** 检查器中同屏阅读、内联编辑并沉淀至 `SOUL.md`、`MEMORY.md` 或 `memory/*.md`。
2. **场景 B：Bot 梳理需求 / 创建项目 → 单项目专注执行与审阅 → 精准回跳原话题**
   - 由 Bot 梳理清楚需求或创建/派发目标 Project 后，通过对话流中的**内联引用芯片**或右侧关联项目入口一键切入该项目工作区；
   - 在项目工作区中聚焦 **项目执行对话 + 右侧 `Changes` / `Files` / `Terminal`** 审阅代码差异与运行命令；
   - 处理完毕后，点击顶栏左侧的来源锚点，精准回到当初发起该工作的那条 Bot 话题与消息位置，并恢复未发完的输入草稿。

### 2.2 术语规范与明确不做项（YAGNI）

- **术语解耦**：会话分叉统一称为 **「主线会话 / 新话题（Topic）」**；**「分支（Branch）」** 仅用于指代 Git 分支。
- **动作诚实**：Git 交付拆分为明确的 **提交 / 推送 / PR** 状态动作（遵循 `STYLEGUIDE.md` _"UI copy must not overclaim"_），不使用含义模糊的单一 `Ship` 按钮。
- **明确不做**：不做企业级多角色“工单审批/验收大屏”、不做双外壳切换、不做跨设备草稿同步、不修改远端 Runtime 通信协议。

---

## 3. AMP 风格视觉系统与 Orca Token 映射

### 3.1 五大核心视觉特征

1. **Sheet-on-Frame 一体外框与圆角瓷白画布**：外层框架（左图标轨 + 左列表栏 + 顶栏槽位 + 右检查器）统一采用清透微冷的鼠尾草灰石色（`#EAECE7`），**左 `44px` 图标轨与 `224px` 列表栏共底色、中间无 `1px` 竖线**；主工作区为内嵌圆角瓷白画布（`#FAFAF8`）。
2. **水平延展极细分组线**：侧栏分组标题采用紧凑 `12.5px` 灰字紧接 `1px` 水平延伸细线至右端操作钮或计数（如 `Bots ————————— +`）。
3. **整屏零大色块实心 CTA 按钮**：所有顶栏与面板操作均采用轻盈的 `13px` 图标+文字幽灵按钮或浅灰半透明胶囊；高饱和色彩仅出现在 `12–14px` 的 `lucide-react` 线性状态小图标与 `+142 -8` 代码增删微统计数字上。
4. **轻量化对话流与内联实体芯片**：用户消息为右对齐浅雾灰绿短胶囊（`#EAEEE8`）；AI 回复无气泡框、无头像框，直接排布于 `#FAFAF8` 画布（阅读列最大宽度收敛在 `66ch–70ch`）；提及的 `SOUL.md`、`MEMORY.md`、`memory/*.md`、话题与项目渲染为带 `lucide-react` 小图标的可点击内联芯片。
5. **右侧无套娃上下文检查器**：右侧栏条目直接排布在底板上，严禁“白卡片套白卡片”的多层框线堆叠。

### 3.2 Orca 主题 Token 精确映射表（Light 主用 / Dark 配套）

| 语义角色            | Orca CSS / Plugin Token                                                | AMP Light（主用默认）             | AMP Dark（配套暗色）              | 用途说明                                   |
| :------------------ | :--------------------------------------------------------------------- | :-------------------------------- | :-------------------------------- | :----------------------------------------- |
| **外层框架底板**    | `--worktree-sidebar`（派生 `--shell-frame`）                           | `#EAECE7`                         | `#121412`                         | Rail、左栏、顶栏底槽与右检查器统一石色底座 |
| **主工作区画布**    | `--background` / `--editor-surface`                                    | `#FAFAF8`                         | `#191C19`                         | 内嵌圆角对话、编辑器与终端主画布           |
| **浮起层与输入舱**  | `--card` / `--popover`                                                 | `#F4F4F2`                         | `#202420`                         | 底部悬浮输入胶囊与下拉浮层表面             |
| **主文字墨色**      | `--foreground` / `--worktree-sidebar-foreground`                       | `#0B0D0B`                         | `#F2F5F1`                         | 正文、激活标题（避免死板纯黑 `#000000`）   |
| **次级说明文字**    | `--muted-foreground` / `--chat-muted-foreground`                       | `#686C66`                         | `#969B94`                         | 职责摘要、工具折叠行、时间戳与分组名       |
| **侧栏激活/悬停行** | `--worktree-sidebar-active` / `--accent`                               | `#DDE0DA`                         | `#262B26`                         | 纯同色系明度压深，不使用彩色粗选中条       |
| **极细结构线**      | `--border` / `--sidebar-border` / `--worktree-sidebar-section-divider` | `#D8DBD5`                         | `#2A2F2A`                         | 画布微描边与分组标题右侧水平延伸细线       |
| **用户提问短气泡**  | `--chat-user-message`                                                  | `#EAEEE8`                         | `#232A24`                         | 右对齐圆润短胶囊底色                       |
| **内联实体芯片**    | `--chat-inline-code` / `--chat-inline-code-border`                     | `#F1F2EE` / `#D7DAD4`             | `#222622` / `#323832`             | 对话内联文件、话题、项目可点击芯片         |
| **代码块表面**      | `--chat-code-block`                                                    | `#F3F4F1`                         | `#151815`                         | 柔和圆角代码块底色                         |
| **主操作强调色**    | `--primary` / `--ring`                                                 | `#181A18`                         | `#E6EAE5`                         | 极小尺寸圆形新建/发送钮与键盘焦点环        |
| **Diff 语义色**     | `--diff-added` / `--git-decoration-modified` / `--diff-removed`        | `#247A4D` / `#B8741A` / `#C43B31` | `#4CC38A` / `#E5A93B` / `#F26D63` | 变更统计数字与代码差异高亮                 |

### 3.3 字体与仓库静态门禁对齐

- **字体规范**：主界面与对话统一使用 `Geist`（搭配系统中文 `PingFang SC`），完全禁止任何衬线体；代码与终端使用 `Geist Mono` / `Berkeley Mono`。
- **门禁兼容**：
  - `src/renderer/src/components/native-chat/` 下严格使用 `docs/styleguide/native-chat.md` 规定的响应式字号工具类（`text-sm`, `text-xs`, `text-2xs`, `text-chat-code`）与语义色类（`text-chat-foreground`, `text-chat-foreground-faint`），不写死像素字号。
  - 全仓图标统一使用 `lucide-react`（默认 `size-3.5` / `size-4`，`1.5px` 线宽），严禁用 Emoji 充当 UI 图标。
  - 若 `components/amp-studio/` 内部需要定制特定布局结构而触发 `@shadcn/lint` 误报，在 `config/oxlint-design-system.json` 中针对 `amp-studio/` 做显式规则豁免，**严禁使用 `--no-verify` 跳过提交检查**。

---

## 4. 关键底层数据机制与避坑准则

1. **跨工作区精准回跳（不依赖 `botWorkspaceChats` 反查）**
   - **原因**：`src/shared/bots/bot-workspace-chats.ts` 按工作区最近一次派发（_newest dispatch wins_）归组；同一工作区被多个话题先后复用时，直接反查会跳回错误话题。
   - **方案**：在渲染层维护轻量的 `navigationOrigin` 记录（`{ hostId, botId, sessionId, messageItemId, label }`）。从 Bot 话题点击进入项目/Worker（调用 `openOrchestrationWorker`）时写入该记录；点击顶栏 `← 返回` 时通过 `openWorkspaceChatRow` 与 `bot-link-item-target` 精确恢复会话、消息锚点与输入框原生草稿（无法定位具体消息时平滑降级回该会话顶部）。
2. **全局待处理计数（不直接累加面板角标）**
   - **原因**：`bot-needs-you-published.ts` 在对应面板未挂载时返回 `null`。
   - **方案**：左栏顶部的 `Need You` 统一读取 `Activity Inbox`（`src/renderer/src/components/activity/inbox/activity-inbox.ts`）已去重且已过滤协调者子 Worker 的真实未解决人工请求；远端主机离线或未完成首次同步时显示“待同步”标记，绝不误报为 `0`。
3. **记忆读写与增量回执诚实展示**
   - **原因**：`src/main/bots/bot-turn-memory-receipt.ts` 在并发修改或会话归属不唯一时不会生成回执。
   - **方案**：右侧 `Soul & Memory` 面板直接调用 `bot-home-files` 实时读写 `SOUL.md`、`MEMORY.md` 与 `memory/*.md`；当存在本轮回执或 `bot-memory-history.ts`（`MEMORY.md` 90 天历史）记录时展示差异高亮与回溯，缺少回执时仅如实展示当前文件正文与状态。

---

## 5. 分阶段持续迭代路线图（M1 → M4）

| 阶段                           | 核心目标                                                                         | 主要改动位置                                                                                  | 验收标志                                                                                                  |
| :----------------------------- | :------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------- |
| **M1：视觉底座与壳层降噪**     | 落地 AMP 浅/暗双主题 Token，完成单外壳视觉减法与安静排版                         | 内置/本地 `orca-amp-theme`、`main.css`、`AppRail` / `Sidebar` 微创分割线与分组头样式          | 连上 Mac mini 后整体呈现石色一体外框 + 圆角瓷白画布，无多余竖线与低频杂项干扰，终端与草稿保活完好         |
| **M2：Bot 话题与一级记忆面板** | 打通场景 A：右侧栏一级直达 `Soul & Memory`，顺手完成新话题分叉与记忆沉淀         | `components/amp-studio/BotSoulMemoryPanel.tsx`、`right-sidebar-panel-content.tsx`（仅挂载点） | 在 Bot 任意话题中无需进设置页，右侧同屏即可切换/阅读/内联编辑保存 `SOUL.md`、`MEMORY.md` 与 `memory/*.md` |
| **M3：内联芯片与项目审阅回跳** | 打通场景 B：对话内联芯片跳转、单项目 `Changes / Files / Terminal` 审阅与精准返回 | `components/amp-studio/navigation-origin.ts`、Native Chat 内联芯片渲染、项目顶栏返回锚点      | 点击对话中的项目/执行芯片进入项目审阅（支持指定提交与全部变更区分），点顶栏返回精准回到原话题且草稿不丢   |
| **M4：全局待办与键盘流打磨**   | 接入 `Need You` 真实待处理计数、快捷键流与窄屏自适应折叠                         | `Activity Inbox` 只读选择器、顶栏/右栏快捷键与响应式断点                                      | 多 Bot 并行时一眼看清需人工介入事项；离线状态提示诚实；`pnpm check:changed` 全绿通过                      |

---

## 6. 本地开发验证与上游同步 SOP

### 6.1 日常开发与无干扰视觉验证

- **浏览器极速热更新（直连 Mac mini）**：`pnpm dev:web`（`vite.web.config.ts`）
- **桌面端后台验证（严禁抢占桌面焦点）**：始终携带 `ORCA_BACKGROUND_LAUNCH=1` 启动或使用 `pnpm fixtures:shot <id>` / Playwright CDP 隐藏窗口截图对比。
- **提交前唯一门禁**：运行 `pnpm check:changed`（自动覆盖改动文件的 `oxfmt`、`oxlint`、类型检查与关联测试）。

### 6.2 跟进 Mac mini 官方协议升级 SOP

平时无需跟随上游日更；仅当未来 Mac mini 自动升级后提示客户端协议版本过旧（`incompatible_runtime`）时执行：

```bash
git fetch upstream main
git rebase upstream/main
pnpm install && pnpm check:changed
```

随后推送更新至个人远端 `origin`（`https://github.com/Notyet1307/orca.git`）即可。
