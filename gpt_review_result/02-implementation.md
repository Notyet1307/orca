# 实现建议与验收清单

[返回目录](README.md) · [产品与界面设计](01-product-design.md)

本页的代码链接固定到评审时的版本。文中「建议」和「验收」描述目标行为，当前提交只归档文档与交互稿。

## 1. 保留原生运行时和工作台

[04 原型中的示意代码](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/.stitch/screens/04-amp-project-thread.html#L262-L283) 演示了在 App 层切换整棵渲染树。实际 [App.tsx](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/renderer/src/App.tsx#L92-L152) 统一处理启动、会话持久化、Runtime 同步和全局服务。建议沿用这些生命周期，在既有工作台内部切换布局和样式，缩小后续同步上游时的冲突范围。

```mermaid
flowchart TD
    A["App.tsx"] --> B["启动、持久化与远端同步"]
    A --> C["全局服务与弹窗"]
    A --> D["AppWorkspaceShell"]
    D --> E["固定导航与当前标签"]
    D --> F["保留已挂载的工作台"]
    D --> G["上下文检查器"]
    F --> H["原生会话与草稿"]
    F --> I["编辑器、Diff 与终端"]
    B --> J["读取原生状态并生成展示数据"]
    J --> E
    J --> G
```

| 代码位置 | 现状与建议 |
| --- | --- |
| [AppWorkspaceShell](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/renderer/src/app-shell/AppWorkspaceShell.tsx#L256-L360) | 已组合导航、页面和工作台。优先在这些位置增加 Studio 布局选项，外壳切换沿用原有工作区实例。 |
| [useAppChromeLayout](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/renderer/src/app-shell/chrome/use-app-chrome-layout.ts#L63-L97) | 保留终端工作台的延迟挂载、隐藏保活、未保存内容保护和尺寸同步逻辑。 |
| [TabGroupPanel](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/renderer/src/components/tab-group/TabGroupPanel.tsx#L48-L90) | 当前页签依赖工作树和分组。跨工作区来源放到回跳入口，避免将其他工作区的会话强行插入本组。 |
| [RightSidebar](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/renderer/src/components/right-sidebar/RightSidebar.tsx#L208-L236) 和 [面板内容](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/renderer/src/components/right-sidebar/right-sidebar-panel-content.tsx#L51-L80) | 已有文件、源代码管理、检查和 Bot 面板。切换工作树时保留原有挂载策略。完整 Diff 和终端走工作台原生面板。 |
| [样式规范](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/docs/STYLEGUIDE.md#L21-L57) 与 [原稿](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/.stitch/DESIGN.md) | 外框、画布、激活行先映射至已有变量。原稿的系统字体、融合式页签与原生 Geist、胶囊页签有差异，作为可选主题单独评估，保留深色和高对比度可读性。 |

建议先做可切回的 Studio 展示选项，保留原版作为回退路径。两个外壳共用一套会话和执行状态。演示中的本地 JavaScript 状态只用于说明交互，产品实现继续使用原生状态和事件。

## 2. 把一次讨论和一次执行准确关联

### 已有能力

- [BotChatTree](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/shared/bots/bot-chat-tree.ts#L4-L99) 区分会话、当前活动会话、执行者、派发、主机、工作区和可选 Git 分支。一个话题可以有多项工作。`chatId` 与 `liveSessionId` 在某些情况下不同。
- [Bot 的配置](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/shared/bots/bot-record-schemas.ts#L225-L235) 只有一个可选绑定项目。`skillProjects` 指技能来源。展示「这个话题发起的工作」应读取派发或事项关联。
- [BotItem](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/shared/bots/bot-items.ts#L280-L316) 有归属、验收目标、问题、等待原因、来源会话和链接。[关联结果](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/shared/bots/bot-items.ts#L145-L199) 支持执行、报告、PR、文件等，并可对续办链去重。
- [会话分叉记录](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/shared/agent-session/lifecycle/records/agent-session-forked-from.ts#L1-L12) 保存来源会话和消息位置。[是否可分叉](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/shared/native-chat/transcript/turns/native-chat-fork-offer.ts#L24-L45) 由主机、Agent 和会话能力共同决定。

### 最容易出错的归属判断

[botWorkspaceChats](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/shared/bots/bot-workspace-chats.ts#L4-L35) 按工作区里最近一次派发决定展示归组。假设话题 A 和 B 先后复用工作区 W，当前列表中 W 可能出现在 B 下。从 A 的旧报告打开 W 后，直接反查当前归组会把用户带回 B。

建议在派发或用户打开任务时保留独立的来源位置。第一版从已有记录和用户实际点击路径取值，按可用信息逐级降级。若跨设备或重启后无法从已有数据重建，就明确提示缺失，再评估持久化扩展。

| 信息 | 推荐使用 | 约束 |
| --- | --- | --- |
| 讨论来源 | 来源主机、Bot、逻辑会话、原始 sessionId 和消息 itemId | 话题标题可改，展示名称不可充当主键。 |
| 交付事项 | 已有关联时读取 BotItem.uid、状态、问题和验收条件 | 事项 UID 和时间线消息 itemId 是不同标识。普通聊天可没有事项。 |
| 执行目标 | dispatchId、目标主机、工作区、可用的执行会话或终端信息 | 缺失时沿用原生降级，不用项目名猜测主机。 |
| 审阅依据 | 明确关联的提交、PR、文件、报告及核验时间 | 不能根据整个工作区的差异给单次执行归功。 |
| 用户界面 | 分组、当前页签、滚动锚点、焦点和草稿 | 复用原生草稿与会话状态。切换主题不应清空未发送内容。 |

**推荐导航顺序**

1. 先解析点击对象和来源。只在可验证时展示项目或提交关联。
2. 事项入口复用 [openBotItemInHome](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/renderer/src/components/bots/items/bot-item-open.ts#L25-L40)。执行入口复用 [openOrchestrationWorker](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/renderer/src/lib/open-orchestration-worker.ts#L80-L104)，按已有能力打开会话、派发、记录或工作区。
3. 返回时先用 [openWorkspaceChatRow](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/renderer/src/components/bots/bot-session-open.ts#L219-L245) 解析对应会话，再在会话就绪后利用[消息定位](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/renderer/src/lib/agent-session/open/bot-link-item-target.ts#L3-L26)。只允许最后一次有效导航改变焦点。
4. 消息位置不可用时回原会话并说明原因。已归档则打开历史。来源未知时不显示虚假的来源按钮。远端不可达时保留当前视图和重试入口。

内部定位能力与外部链接支持范围不同。[Bot 深链解析](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/shared/bot-deep-link.ts#L67-L95) 对 conversation 参数有要求。第一版不要假设所有会话都能构造通用 URL。

## 3. 统一待处理数量和工作状态

[Activity Inbox](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/renderer/src/components/activity/inbox/activity-inbox.ts#L28-L80) 已区分请求和结果，并过滤由协调者负责的子 Worker。[收件箱条目](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/renderer/src/components/activity/inbox/activity-inbox-entries.tsx#L36-L74) 包含 Agent、事项与访问请求。[useBotNow](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/renderer/src/components/bots/use-bot-now.ts#L26-L68) 给单个 Bot 提供待处理信息。

全局入口建议读取收件箱中的真实未解决请求，按原始请求的稳定标识归并。Bot 内部沿用原生待处理逻辑。不要直接累加所有角标，[已发布计数](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/renderer/src/components/bots/bot-needs-you-published.ts#L1-L27) 可能因为相应面板未挂载而不可用。

| 状态或事件 | 建议显示 |
| --- | --- |
| 提问、权限、需要人回答的事项 | 待我处理。已读仍保留，收到解决回执后移除。 |
| 执行中、等待主管 Bot、等待 CI | 工作进度，显示等待对象和原因。 |
| 结束、失败、结论未确认 | 结果列表。另有明确的待答请求时提供快捷处理入口。 |
| 同一事项多次续办，子执行者重复上报 | 事项下展示最新进度，仍保留历史依据，同一个问题只计一次。 |
| 部分主机断开，或权限不足 | 标出来源、最后同步时间及不可用范围。未知数量不能显示为零。 |

## 4. 验收与记忆要有真实依据

[原生变更范围](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/renderer/src/components/right-sidebar/source-control/panel/change-scope.ts#L8-L28) 支持全部变更、未提交和指定提交。有已知关联的提交时优先定位该提交，否则直接写明当前范围。工作区有旧变更时，给出分开核对的入口。报告中的验证结论要能打开原始记录，过期的结果标明时间。用户确认需求范围后只回传该决定，保留 Git 操作本身的权限与确认逻辑。

[记忆回执](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/main/bots/bot-turn-memory-receipt.ts#L48-L84) 在并发修改或归属不清时可能不会产生。缺少回执时提供查看文件或历史的入口，避免断言本轮写入成功或失败。[记忆历史](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/src/shared/bots/bot-memory-history.ts#L1-L49) 针对 MEMORY.md 保存变更、来源和可撤销性，默认保留 90 天。SOUL.md 和其他主题文件的撤销能力需分别核实。

## 5. 建议实施顺序

| 优先级 | 交付项 | 完成标志 |
| --- | --- | --- |
| P0 | 同一个工作台的两种布局 | 固定导航含义，原版与 Studio 切换不丢会话和终端。 |
| P0 | 来源定位与双向跳转 | 从讨论打开关联工作，能回到正确的发起消息。 |
| P0 | 统一待处理入口 | 请求去重，读过未答仍在，外部等待不占人工待办。 |
| P1 | 验收视图 | 验收条件、证据、范围和下一步在同一视图可核对。 |
| P1 | 记忆变化与历史 | 能追溯写入，缺失或不支持的动作有清楚解释。 |
| P1 | 草稿、阅读位置和离线恢复 | 多会话、多主机切换不串内容，重连不重复提交。 |
| P2 | 搜索、键盘与多窗口 | 可按 Bot、话题、项目和文件快速返回，焦点跟随用户最后一次操作。 |

## 6. 后续接入真实客户端的验收场景

以下为计划验证的场景，本次归档未在真实客户端执行。

- [ ] 在讨论中输入草稿，进入执行会话另写草稿。往返两次，内容、滚动位置和收件人均正确。
- [ ] 同一主机的两个话题先后使用同一工作区，从较早报告回跳仍指向较早的讨论。
- [ ] 两台主机存在同名项目。切换、离线、重连后仍在目标主机，旧请求晚到不会抢焦点。
- [ ] 同一条权限请求同时出现在 Bot 和活动列表。全局只计一次，标记已读不会取消请求。
- [ ] 执行已结束、日志仍在，打开时给出可用记录。会话归档、目标删除或主机不可达分别展示不同恢复方式。
- [ ] 工作区混有既有改动。指定提交视图与全部变更的范围、文件数和增删统计分别正确。
- [ ] 纯文件夹工作区与调研事项没有 Git 提交时，仍能核对报告、附件和原始要求。
- [ ] 同时修改记忆、缺失回执或无法撤销时，界面不显示误导性成功或可逆操作。
- [ ] 在 macOS、Windows、Linux 和窄窗口检查控件位置、中文输入法、焦点恢复、移动端返回路径与颜色对比度。
- [ ] 保持一条终端会话和一份未保存文件，切换原版与 Studio、隐藏再恢复工作台，确认进程、编辑内容与关闭保护仍有效。
