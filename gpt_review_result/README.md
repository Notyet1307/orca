# Orca Studio 前端设计评审

2026-12-11 · 评审基线 [custom-ui / b1973da6](https://github.com/Notyet1307/orca/commit/b1973da6136c2bbf7e1a00df3a2533af064c868d)

**建议保留 Amp 风格的浅色工作台，把 Bot 讨论和项目审阅做成同一窗口内的两种布局。** 用户在一个话题里安排工作，离开后能快速看清哪些事需要自己决定，审阅时能核对改动和验证依据，处理完能回到当初发起工作的那条消息。

## 从这里开始

| 文件 | 适合解决的问题 |
| --- | --- |
| [产品判断与界面设计](01-product-design.md) | 为什么要改？导航、话题、待处理、验收和记忆各自展示什么？ |
| [实现建议与验收清单](02-implementation.md) | 哪些原生组件可以复用？怎样保持工作台和会话状态？第一版做到哪里？ |
| [交互设计稿](Orca-Studio-Review.html) | 对照两张原图，实际走一遍从讨论到验收、再回到原话题的过程。 |

## 体验交互稿

在 GitHub 打开 HTML 文件，下载原文件后用浏览器打开。已经检出仓库时，可直接打开本目录下的 `Orca-Studio-Review.html`。无需安装依赖、启动 Orca 或连接主机。建议先用桌面宽屏查看。

1. 在底栏切换「原稿 / 交互稿」和「Bot 讨论 / 项目审阅」。原图可点击放大。
2. 回到交互稿的 Bot 讨论，在输入框留半句未发送的草稿，点「查看变更与验证」。
3. 在「指定提交」和「工作区全部变更」间切换。后者多出一份此前已有的文档修改，审阅时应明确区分。
4. 点击左上角的来源话题，检查原消息定位和草稿恢复。再点正文中的 `MEMORY.md`，看本次写入了哪两条约定。
5. 回到审阅页，选择「只留本机」或「要求调整」，确认回复。观察原话题回执和待处理数量如何一起变化。
6. 用底栏「离线」检查只读状态。「重置」清空演示数据，「说明」提供设计依据和源码链接。

## 范围与证据

本目录是评审材料和离线原型。原型里的事项 #24、提交 `a82c14d`、代码差异、记忆回执及验证记录均为示例。它不会发送真实消息、执行 Git 操作或连接远端。刷新后演示状态清空。原型的状态切换已做脚本检查，尚未完成浏览器视觉复核和 Electron 集成验证。

评审基于仓库 [设计规范](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/.stitch/DESIGN.md)、[Bot Space](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/.stitch/screens/03-amp-bot-space.png)、[Project Thread](https://github.com/Notyet1307/orca/blob/b1973da6136c2bbf7e1a00df3a2533af064c868d/.stitch/screens/04-amp-project-thread.png) 及对应版本的原生实现。两张原图已嵌入 HTML，方便离线比较。Amp 的交互参考见 [Spaces](https://ampcode.com/docs/spaces) 和 [Threads](https://ampcode.com/docs/threads)。

设计稿内的桌面主机分工是本次讨论采用的场景。以下文档将仓库已有能力与建议新增的行为分开描述，未把原型演示当作已上线功能。
