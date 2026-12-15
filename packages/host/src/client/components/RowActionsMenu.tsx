/**
 * dsh-gitkit — RowActionsMenu：密集行文字动作的 `⋯` 溢出菜单（UI 批次 D · WS-B）。
 *
 * 契约（rail WS-B）：
 * - 触发器 = `.dsh-git-overflow-trigger` + `data-git-row-actions`（surface =
 *   change / stash / conflict）+ aria-haspopup='menu' + aria-expanded + aria-label
 *   （common.moreActions）；可见字形是纯符号 `{'⋯'}`（check-locale 豁免）；
 * - 浮层用宿主 `Menu`：`portal` 必需（行在 overflow:auto 容器里，不 portal 会被裁切）
 *   + `align='end'` + `dense`（宿主行高 30px，仍 ≥24px；不用 `compact`）；
 * - `MenuItem` / `MenuEntry` 只做 **type-only** 导入（support.ts 的 uiPrimitivesStub
 *   只导出 7 个运行期符号——新增运行期导入会打爆全部 client spec）；
 * - 破坏性项 `danger: true`（纯视觉）；既有 GitConfirmDialog severity='danger' 勾选闸
 *   保持不动；≥3 项的菜单在破坏性项前插一条 `{ type: 'separator' }`；
 * - checkpoint「恢复此回合」不建单项菜单（保持可见按钮，rail 已定例外）——surface
 *   只有 change / stash / conflict 三种；
 * - 菜单内容收敛为纯函数（changeRowActionItems / stashRowActionItems /
 *   conflictRowActionItems + buildRowActionEntries）——Menu 桩只渲染 anchor，菜单项
 *   只能靠纯函数或源码锚断言，不能靠 SSR。
 */

import { useState } from 'react'
import { Menu } from '@deepseek-ai/dsh-client-ui-primitives'
import type { MenuEntry, MenuItem } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ReactNode } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { ChangeRow } from '../changes-view-model.js'
import type { ConflictRowView } from '../conflict-view-model.js'
import type { NS } from '../locales.js'

/** 行内溢出菜单的三种挂载面（checkpoint 例外不建菜单）。 */
export type RowActionsSurface = 'change' | 'stash' | 'conflict'

/** 菜单项纯数据（label 已由装配方 t 折算；danger/disabled 缺省不传）。 */
export interface RowActionMenuItem {
  id: string
  label: string
  danger?: boolean
  disabled?: boolean
}

/** 破坏性项前的分隔线 id（仅 ≥3 项的菜单出现）。 */
export const ROW_ACTION_DANGER_SEPARATOR_ID = 'dsh-git-row-actions-sep-danger'

/**
 * 菜单项纯数据 → 宿主 MenuEntry[]：项数 ≥3 时，在破坏性项（danger）前插一条 separator。
 * 破坏性项位于首位时不插（前方无可分隔的项）。
 */
export function buildRowActionEntries(items: readonly RowActionMenuItem[]): MenuEntry[] {
  const dangerIndex = items.findIndex((item) => item.danger === true)
  const separatorIndex = items.length >= 3 && dangerIndex > 0 ? dangerIndex : -1
  const entries: MenuEntry[] = []
  items.forEach((item, index) => {
    if (index === separatorIndex) entries.push({ type: 'separator', id: ROW_ACTION_DANGER_SEPARATOR_ID })
    const entry: MenuItem = { id: item.id, label: item.label }
    if (item.danger === true) entry.danger = true
    if (item.disabled === true) entry.disabled = true
    entries.push(entry)
  })
  return entries
}

/** 变更卡菜单项（原行内动作按钮顺序：取消暂存 / 暂存 / 丢弃 / 文件历史 / 子模块详情）。 */
export function changeRowActionItems(
  actions: ChangeRow['actions'],
  options: { history: boolean; submodule: boolean },
  t: TranslateNS<typeof NS>,
): RowActionMenuItem[] {
  const items: RowActionMenuItem[] = []
  if (actions.unstage) items.push({ id: 'unstage', label: t('changes.unstage') })
  if (actions.stage) items.push({ id: 'stage', label: t('changes.stage') })
  if (actions.discard) items.push({ id: 'discard', label: t('changes.discard'), danger: true })
  if (options.history) items.push({ id: 'history', label: t('changes.fileHistory') })
  if (options.submodule) items.push({ id: 'submodule', label: t('submodule.details') })
  return items
}

/** stash 行菜单项（应用 / 删除；busy 时整组禁用——原行内按钮 disabled={stashBusy}）。 */
export function stashRowActionItems(busy: boolean, t: TranslateNS<typeof NS>): RowActionMenuItem[] {
  return [
    { id: 'pop', label: t('stash.pop'), disabled: busy },
    { id: 'drop', label: t('stash.drop'), danger: true, disabled: busy },
  ]
}

/**
 * 冲突行菜单项（rail 已定口径：严格全收）：DD 对称行 = 接受删除 + 标记已解决；
 * 非对称行 = 保留我方 + 采用对方 + 标记已解决。busy 禁用口径与原按钮逐条保真；
 * dd 文案在 resolve 在途时切 conflict.resolving（原实现保真）。
 */
export function conflictRowActionItems(
  row: Pick<ConflictRowView, 'ddSymmetric' | 'oursEnabled' | 'theirsEnabled'>,
  busy: boolean,
  resolving: boolean,
  t: TranslateNS<typeof NS>,
): RowActionMenuItem[] {
  const items: RowActionMenuItem[] = []
  if (row.ddSymmetric) {
    items.push({
      id: 'dd-accept',
      label: resolving ? t('conflict.resolving') : t('conflict.ddAccept'),
      danger: true,
      disabled: busy,
    })
  } else {
    items.push({ id: 'ours', label: t('conflict.ours'), disabled: !row.oursEnabled || busy })
    items.push({ id: 'theirs', label: t('conflict.theirs'), disabled: !row.theirsEnabled || busy })
  }
  items.push({ id: 'mark-resolved', label: t('conflict.markResolved'), disabled: busy })
  return items
}

export interface RowActionsMenuProps {
  surface: RowActionsSurface
  t: TranslateNS<typeof NS>
  items: readonly RowActionMenuItem[]
  onSelect(id: string): void
}

/** 行内文字动作的 `⋯` 溢出菜单（无动作项时不渲染触发器）。 */
export function RowActionsMenu(props: RowActionsMenuProps): ReactNode {
  const { surface, t, items, onSelect } = props
  const [open, setOpen] = useState(false)
  const entries = buildRowActionEntries(items)
  if (entries.length === 0) return null
  return (
    <Menu
      open={open}
      anchor={(
        <button
          type='button'
          className='dsh-git-overflow-trigger'
          data-git-row-actions=''
          data-git-row-actions-surface={surface}
          aria-haspopup='menu'
          aria-expanded={open}
          aria-label={t('common.moreActions')}
          onClick={() => { setOpen((value) => !value) }}
        >
          {'⋯'}
        </button>
      )}
      portal
      align='end'
      dense
      items={entries}
      onSelect={(id) => {
        setOpen(false)
        onSelect(id)
      }}
      onClose={() => { setOpen(false) }}
    />
  )
}
