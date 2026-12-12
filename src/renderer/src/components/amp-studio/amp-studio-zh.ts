import { useEffect } from 'react'
import { i18n } from '@/i18n/i18n'

// Keep in sync with locales/zh.json#ampStudio so bundled dev mode reflects new Simplified Chinese keys without restarting Vite.
const AMP_STUDIO_ZH_RESOURCES = {
  ampStudio: {
    memory: {
      createTopic: '创建',
      createTopicFailed: '创建主题文档失败。',
      distillFromChat: '提炼记忆',
      distillFromTopic: '提炼话题',
      distillMemoryDraft:
        '请提炼当前话题已达成的关键决策与可复用事实，更新至 MEMORY.md（或对应的 memory/<topic>.md 主题文档），并简要说明变更内容。',
      distillSoulDraft:
        '请提炼当前话题已商定的长期角色准则或协作边界，更新至 SOUL.md，并简要说明变更内容。',
      distillTooltip: '在当前活跃话题输入框中预填指令，将讨论结论沉淀至记忆文档',
      distillTopicFileDraft: '请提炼当前话题的结论，更新至 memory/{{file}}，并简要说明变更内容。',
      invalidTopicName: '仅支持字母、数字、点、短横线或下划线，且不能包含路径。',
      loadingTopics: '正在读取主题文档…',
      newTopic: '新建主题',
      newTopicLabel: '新主题文档文件名',
      newTopicPlaceholder: 'topic-name.md',
      noTopics: 'memory/ 下暂无主题文档。可在话题讨论后让 Bot 将专题结论沉淀至 memory/<topic>.md。',
      refresh: '刷新',
      sharedReadOnly: 'Soul 与记忆文档归该 Bot 创建者所有，仅可在创建者的 Orca 上编辑。',
      topicAlreadyExists: '{{file}} 已存在。',
      topicsTab: '主题',
      viewInline: '查看'
    },
    nav: {
      dismissOrigin: '关闭返回链接',
      returnTooltip: '返回「{{target}}」'
    },
    needYou: {
      activeCount: '{{n}} 项待处理',
      ariaOffline: '{{label}}（远端主机离线，待同步）',
      ariaOfflineHost: '{{label}}（{{host}} 离线，待同步）',
      ariaPendingSync: '{{label}}（等待首次同步）',
      baseLabel: '待处理',
      offlineBadge: '离线',
      partialCount: '{{n}}+ 项待处理',
      pendingBadge: '待同步',
      zeroCount: '无待处理'
    }
  }
} as const

export function ensureAmpStudioZhResources(): void {
  if (i18n.hasResourceBundle('zh', 'translation')) {
    i18n.addResourceBundle('zh', 'translation', AMP_STUDIO_ZH_RESOURCES, true, true)
  }
}

export function useAmpStudioZhPatch(): void {
  useEffect(() => {
    ensureAmpStudioZhResources()
    const onChange = (): void => ensureAmpStudioZhResources()
    i18n.on('languageChanged', onChange)
    return () => {
      i18n.off('languageChanged', onChange)
    }
  }, [])
}
