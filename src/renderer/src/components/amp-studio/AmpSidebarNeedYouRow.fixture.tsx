import { setRendererUiLanguage } from '@/i18n/i18n'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { AmpSidebarNeedYouRowView } from './AmpSidebarNeedYouRow'
import { ensureAmpStudioZhResources } from './amp-studio-zh'

const noop = (): void => {}

function NeedYouStatesPreview(): React.JSX.Element {
  return (
    <div className="flex flex-col divide-y divide-worktree-sidebar-border/40 bg-worktree-sidebar py-1">
      <AmpSidebarNeedYouRowView
        snapshot={{ count: 0, syncState: 'synced', unsyncedHosts: [] }}
        active={false}
        onToggle={noop}
      />
      <AmpSidebarNeedYouRowView
        snapshot={{ count: 3, syncState: 'synced', unsyncedHosts: [] }}
        active={false}
        onToggle={noop}
      />
      <AmpSidebarNeedYouRowView
        snapshot={{ count: 3, syncState: 'synced', unsyncedHosts: [] }}
        active
        onToggle={noop}
      />
      <AmpSidebarNeedYouRowView
        snapshot={{ count: 0, syncState: 'pending-sync', unsyncedHosts: ['Mac mini'] }}
        active={false}
        onToggle={noop}
      />
      <AmpSidebarNeedYouRowView
        snapshot={{ count: 2, syncState: 'offline', unsyncedHosts: ['Mac mini'] }}
        active={false}
        onToggle={noop}
      />
    </div>
  )
}

export const states = defineFixture({
  width: 224,
  render: () => <NeedYouStatesPreview />,
  interact: async () => {
    await setRendererUiLanguage('en')
  }
})

export const chineseStates = defineFixture({
  width: 224,
  render: () => <NeedYouStatesPreview />,
  interact: async () => {
    await setRendererUiLanguage('zh')
    ensureAmpStudioZhResources()
  }
})
