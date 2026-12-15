/**
 * dsh-gitkit — header 菜单装配纯函数缝（UI 批次 D · WS-D：D3 分组 + D4 adminBusy 收窄）。
 *
 * 本模块（纯 `.ts`，无 React；`MenuItem`/`MenuEntry` 只做 **type-only** 导入）接管
 * GitHeaderButton 的原 `menuEntries` / `menuFooter` 装配与 `toSubmenuItem` 映射，并
 * 成为 `adminBusy` 判据的唯一权威。组件保留全部 state/hook/对话框，只调用本模块；
 * `ui-model.ts` 一个字不动（模型面与装配面分离，D3/D4 可纯函数单测）。
 *
 * **D3 分组（已定口径：一条分隔线 + 组标题）**
 * - 状态块（summary / conflicts / agent-tools / automation）之后**唯一一条** separator
 *   （`dsh-git-menu-sep-actions`），六个动作组之间只靠组标题 label 分隔；
 * - 每组 `{ type: 'label', id: 'dsh-git-menu-group-*' }` + 该组行；组内相对顺序 = 模型
 *   （`headerMenuItems`）原顺序；空组不发标题也不发分隔线；
 * - 无仓库态只有 `init-repo` 一行，不套任何组标题（也不发光组分隔线）；
 * - `branch-delete` 留在「分支」组内并加 `danger: true`（宿主 `MenuItem` 的纯视觉标红，
 *   不改任何闸门——既有 `GitConfirmDialog` 确认闸保持不动）；
 * - 键盘安全：宿主 `MenuLabel`/`MenuSeparator` 是非交互装饰行，方向键走查
 *   `button:not(:disabled)` 天然跳过。
 *
 * **D4 adminBusy 收窄（依据 `runMenuId` 与 `onSelect`）**
 * - `ADMIN_GATED_MENU_IDS`：`push` / `pull` / `fetch` / `init-repo`（直跑 runAdmin）、
 *   `branches`（含 `branch-switch:*` 子行——切分支直跑）、`branch-delete`（含
 *   `branch-delete:*` 子行——删分支）；
 * - 子菜单行按 id 前缀分闸：`branch-switch:*`、`branch-delete:*` 受闸；
 *   `branch-compare:*`、`branch-reset:*` 不受闸；
 * - `disabled` 统一为 `!item.enabled || (adminBusy && headerRowAdminGated(id))`，各专行
 *   在此基础上叠加既有可用性条件（`headName === null`、候选清单为空等）；`item.enabled`
 *   路径不动（checking 态全部 `enabled === false` 的模型口径不回归）；
 * - **对话框行放开（已定口径，写进注释）**：`open-changes` / `open-graph` /
 *   `branch-compare`（纯导航）与 `commit` / `commit-push` / `pr-create` /
 *   `branch-create` / `tag-create` / `worktree` / `branch-merge` / `branch-rebase` /
 *   `branch-reset`（只拉对话框）在 `adminBusy` 下不禁用。这意味着在 header 直跑动作
 *   在途时仍可打开对话框——这些对话框各自有 `useDialogAction` 闸（在途禁用/互斥由各自
 *   对话框负责），**都不读 `adminBusy`**；把 `adminBusy` 串进 8 个对话框是另一批的事，
 *   本轮只在此写明口径。
 */

import type { MenuEntry, MenuItem } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { agentToolsStatusLine, automationStatusLines } from './admin-view-model.js'
import type { GitLocaleKey } from './locales.js'
import type { HeaderMenuId, HeaderMenuItem, HeaderSubmenuEntry, HeaderView } from './ui-model.js'

/** 状态块与动作组之间唯一分隔线的稳定 id。 */
export const HEADER_MENU_ACTIONS_SEPARATOR_ID = 'dsh-git-menu-sep-actions'

/** 组标题 label 行 id 前缀（'dsh-git-menu-group-*'）。 */
export const HEADER_MENU_GROUP_PREFIX = 'dsh-git-menu-group-'

/** 菜单页脚快捷键提示行的稳定 id。 */
export const HEADER_MENU_SHORTCUT_ID = 'dsh-git-menu-shortcut'

/** 一个动作组：组标题 label 行 + 该组行 id 分区（分区并集 = 有仓库态 17 行全集）。 */
export interface HeaderMenuGroup {
  /** 组标题 label 行 id（'dsh-git-menu-group-*'）。 */
  id: string
  /** 组标题文案键（menu.group.*）。 */
  labelKey: GitLocaleKey
  /** 该组的行 id（顺序即组内展示顺序；与模型相对顺序一致）。 */
  itemIds: readonly HeaderMenuId[]
}

/**
 * 六组分组表（D3）。每组行保持模型原相对顺序：`branches` 组把模型末尾的
 * `branch-delete` 收在组内（`branch-create` 之后），其余组按模型顺序连续切分。
 */
export const HEADER_MENU_GROUPS: readonly HeaderMenuGroup[] = [
  {
    id: `${HEADER_MENU_GROUP_PREFIX}views`,
    labelKey: 'menu.group.views',
    itemIds: ['open-changes', 'open-graph'],
  },
  {
    id: `${HEADER_MENU_GROUP_PREFIX}commit`,
    labelKey: 'menu.group.commit',
    itemIds: ['commit', 'commit-push'],
  },
  {
    id: `${HEADER_MENU_GROUP_PREFIX}sync`,
    labelKey: 'menu.group.sync',
    itemIds: ['push', 'pull', 'fetch'],
  },
  {
    id: `${HEADER_MENU_GROUP_PREFIX}branches`,
    labelKey: 'menu.group.branches',
    itemIds: [
      'branches', 'branch-compare', 'branch-reset', 'branch-merge', 'branch-rebase',
      'branch-create', 'branch-delete',
    ],
  },
  {
    id: `${HEADER_MENU_GROUP_PREFIX}tags`,
    labelKey: 'menu.group.tags',
    itemIds: ['tag-create', 'worktree'],
  },
  {
    id: `${HEADER_MENU_GROUP_PREFIX}pr`,
    labelKey: 'menu.group.pr',
    itemIds: ['pr-create'],
  },
]

/**
 * adminBusy（直跑仓库动作在途）下受闸的顶层行 id。只含会直接跑仓库动作的行与两个
 * 子菜单容器行；对话框行（见文件头「对话框行放开」口径）不在此列。
 */
export const ADMIN_GATED_MENU_IDS: readonly HeaderMenuId[] = [
  'push', 'pull', 'fetch', 'init-repo', 'branches', 'branch-delete',
]

/** adminBusy 下受闸的子菜单行 id 前缀（branch-compare:* / branch-reset:* 不受闸）。 */
export const ADMIN_GATED_SUBMENU_PREFIXES: readonly string[] = [
  'branch-switch:', 'branch-delete:',
]

const ADMIN_GATED_MENU_ID_SET: ReadonlySet<string> = new Set(ADMIN_GATED_MENU_IDS)

/**
 * adminBusy 判据纯函数：该行 id 是否受闸（顶层行按 id 表，子菜单行按 `prefix:` 分闸）。
 * 顶层 id 无冒号、子菜单 id 带前缀——两表并集互不重叠。
 */
export function headerRowAdminGated(id: string): boolean {
  return ADMIN_GATED_MENU_ID_SET.has(id)
    || ADMIN_GATED_SUBMENU_PREFIXES.some((prefix) => id.startsWith(prefix))
}

/** HeaderSubmenuEntry → 原语 MenuItem（`'✓ '` 前缀 = 当前分支行——子菜单无 selected 面；
 *  [69] prNumber 在场时行尾追加 PR 关联徽标词条——无关联分支不带后缀，不占位）。
 *  adminBusy：仅受闸前缀子行（branch-switch:* / branch-delete:*）禁用，其余子行放开。 */
export function toSubmenuItem(entry: HeaderSubmenuEntry, t: TranslateNS<'git'>, adminBusy: boolean): MenuItem {
  const base = entry.labelKey !== undefined
    ? t(entry.labelKey, entry.params)
    : entry.current ? `✓ ${entry.label}` : entry.label
  return {
    id: entry.id,
    label: entry.prNumber !== undefined && entry.prNumber !== null
      ? `${base} ${t('pr.link.badge', { number: entry.prNumber })}`
      : base,
    disabled: entry.disabled || (adminBusy && headerRowAdminGated(entry.id)),
  }
}

/** 菜单装配输入：模型行、状态块视图、翻译、busy 与四个子菜单清单。 */
export interface HeaderMenuEntriesInput {
  /** headerViewModel(state) 的渲染模型（摘要/冲突状态行数据源）。 */
  view: HeaderView
  /** headerMenuItems(view) 的模型输出（已含 enabled）；装配只消费不重算 enabled。 */
  items: readonly (HeaderMenuItem & { enabled: boolean })[]
  /** 词典翻译（组件注入的 t 或测试 zhT）。 */
  t: TranslateNS<'git'>
  /** 直跑仓库动作在途（UI 批次 C5；本模块是判据唯一权威）。 */
  adminBusy: boolean
  /** Agent 工具状态行（agentToolsStatusLine 输出；null ⇒ 整行缺席）。 */
  agentToolsLine: ReturnType<typeof agentToolsStatusLine>
  /** 自动化状态行组（automationStatusLines 输出；null ⇒ 整组缺席）。 */
  automationLines: ReturnType<typeof automationStatusLines>
  /** 四个子菜单行的条目清单（ui-model 的 *Entries 输出）。 */
  submenus: {
    branches: readonly HeaderSubmenuEntry[]
    branchCompare: readonly HeaderSubmenuEntry[]
    branchReset: readonly HeaderSubmenuEntry[]
    branchDelete: readonly HeaderSubmenuEntry[]
  }
  /** merge/rebase 行的候选清单条数（branchPickerEntries(...).length；0 ⇒ 两行禁用）。 */
  pickerCount: number
  /** 当前分支短名（null = detached/unborn/快照未就绪；pr-create 行额外禁用条件）。 */
  headName: string | null
}

/** 状态块四类只读 label 行（summary / conflicts / agent-tools / automation + latest）。 */
function statusLabels(input: HeaderMenuEntriesInput): MenuEntry[] {
  const { view, t, agentToolsLine, automationLines } = input
  const entries: MenuEntry[] = [
    {
      type: 'label',
      id: 'dsh-git-menu-summary',
      text: view.badge === 0 && view.clean
        ? t('problems.clean')
        : t('header.badge', { count: view.badge }),
    },
  ]
  if (view.conflicted > 0) {
    entries.push({
      type: 'label',
      id: 'dsh-git-menu-conflicts',
      text: t('problems.conflicted', { count: view.conflicted }),
    })
  }
  if (agentToolsLine !== null) {
    entries.push({
      type: 'label',
      id: 'dsh-git-menu-agent-tools',
      text: t(agentToolsLine.labelKey, agentToolsLine.params),
    })
  }
  if (automationLines !== null) {
    entries.push({
      type: 'label',
      id: 'dsh-git-menu-automation',
      text: t(automationLines.status.labelKey, automationLines.status.params),
    })
    if (automationLines.latest !== null) {
      entries.push({
        type: 'label',
        id: 'dsh-git-menu-automation-latest',
        text: t('automation.status.latest', {
          kind: t(automationLines.latest.kindKey),
          outcome: t(automationLines.latest.ok ? 'automation.action.ok' : 'automation.action.fail'),
          detail: automationLines.latest.detail,
        }),
      })
    }
  }
  return entries
}

/**
 * 单行装配：`disabled = !item.enabled || (adminBusy && headerRowAdminGated(id))`，各专行
 * 叠加既有可用性条件（`headName === null` / 候选清单为空）；子菜单键仅在清单非空时出现
 * （空清单整键缺席——不传 `submenu: undefined`）。
 */
function buildRow(item: HeaderMenuItem & { enabled: boolean }, input: HeaderMenuEntriesInput): MenuItem {
  const { t, adminBusy, submenus, pickerCount, headName } = input
  const gated = !item.enabled || (adminBusy && headerRowAdminGated(item.id))
  const row: MenuItem = { id: item.id, label: t(item.labelKey), disabled: gated }
  // 已定口径：branch-delete 留在「分支」组内并加 danger: true（纯视觉标红，不改闸门）。
  if (item.id === 'branch-delete') row.danger = true
  if (item.id === 'branches') {
    return submenus.branches.length > 0
      ? { ...row, submenu: submenus.branches.map((entry) => toSubmenuItem(entry, t, adminBusy)) }
      : row
  }
  // V2 批次四（[46]）：创建 PR 行——分支不可用（detached/unborn/快照未就绪）禁用。
  if (item.id === 'pr-create') {
    return { ...row, disabled: gated || headName === null }
  }
  if (item.id === 'branch-compare') {
    return {
      ...row,
      disabled: gated || submenus.branchCompare.length === 0,
      ...(submenus.branchCompare.length > 0
        ? { submenu: submenus.branchCompare.map((entry) => toSubmenuItem(entry, t, adminBusy)) }
        : {}),
    }
  }
  if (item.id === 'branch-reset') {
    return {
      ...row,
      disabled: gated || submenus.branchReset.length === 0,
      ...(submenus.branchReset.length > 0
        ? { submenu: submenus.branchReset.map((entry) => toSubmenuItem(entry, t, adminBusy)) }
        : {}),
    }
  }
  // V3 批次二（[28]/[29]）：merge/rebase 直拉行——无可选分支整行禁用。
  if (item.id === 'branch-merge' || item.id === 'branch-rebase') {
    return { ...row, disabled: gated || pickerCount === 0 }
  }
  if (item.id === 'branch-delete') {
    return {
      ...row,
      disabled: gated || submenus.branchDelete.length === 0,
      ...(submenus.branchDelete.length > 0
        ? { submenu: submenus.branchDelete.map((entry) => toSubmenuItem(entry, t, adminBusy)) }
        : {}),
    }
  }
  return row
}

/**
 * 菜单条目装配（原 GitHeaderButton 的 `menuEntries` 字面量）。
 *
 * 结构：`[...状态块 label 行, { type:'separator' }, 每组 { type:'label' } + 该组行]`；
 * 只有状态块与动作组之间一条分隔线；空组不发标题也不发分隔线；无仓库态只有
 * `init-repo` 一行（不套任何组标题）。
 */
export function headerMenuEntries(input: HeaderMenuEntriesInput): MenuEntry[] {
  const { view, t, items } = input
  const entries: MenuEntry[] = statusLabels(input)
  if (view.kind === 'no-repo') {
    // 无仓库态：模型只有 init-repo 一行——不套组标题、不发光组分隔线。
    for (const item of items) entries.push(buildRow(item, input))
    return entries
  }
  const knownIds = new Set<string>(HEADER_MENU_GROUPS.flatMap((group) => group.itemIds))
  const ungrouped = items.filter((item) => !knownIds.has(item.id))
  if (ungrouped.length > 0) {
    // 模型新增行却未归组 = 装配漏行（静默丢弃更糟）——fail loud，测试门禁立即暴露。
    throw new Error(`header-menu: ungrouped menu item(s): ${ungrouped.map((item) => item.id).join(', ')}`)
  }
  const grouped: MenuEntry[] = []
  for (const group of HEADER_MENU_GROUPS) {
    // 组内保持模型原相对顺序（按模型顺序过滤，不按分组表顺序重排）。
    const groupItems = items.filter((item) => group.itemIds.includes(item.id))
    if (groupItems.length === 0) continue // 空组：不发标题也不发分隔线
    grouped.push({ type: 'label', id: group.id, text: t(group.labelKey) })
    for (const item of groupItems) grouped.push(buildRow(item, input))
  }
  if (grouped.length > 0) {
    entries.push({ type: 'separator', id: HEADER_MENU_ACTIONS_SEPARATOR_ID })
    entries.push(...grouped)
  }
  return entries
}

/** 菜单页脚（不变）：单条快捷键提示 label 行（`dsh-git-menu-shortcut`）。 */
export function headerMenuFooter(t: TranslateNS<'git'>): MenuEntry[] {
  return [{ type: 'label', id: HEADER_MENU_SHORTCUT_ID, text: t('shortcut.hint') }]
}
