/**
 * UI 批次 D · WS-D：header 菜单分组（D3）+ adminBusy 收窄（D4）——纯函数断言。
 *
 * 本文件由 WS-D 新建，写入用户裁决的核心断言子集：
 *   ① 6 个组标题 id/文本/顺序；
 *   ② 唯一一条分隔线的位置（状态块之后、首组标题之前）；
 *   ③ 17 行覆盖且每行恰一次；
 *   ④ 组内相对顺序等于模型顺序；
 *   ⑤ branch-delete 带 danger: true 且其余 16 行不带；
 *   ⑥ 无仓库态只有 init-repo 且无组标题；
 *   ⑦ busy 真值表（adminBusy:true → 恰 push/pull/fetch/branches/branch-delete 被禁，
 *      其余 12 行不禁）；
 *   ⑧ 子菜单行按前缀分闸（branch-switch:* / branch-delete:* 受闸；
 *      branch-compare:* / branch-reset:* 不受闸）；
 *   ⑨ enabled:false 仍全禁。
 *
 * WS-E 负责在本文件上扩展到 rail WS-E 节的完整断言集（17×busy×enabled 正交性等式、
 * submenu 空清单缺席、footer 断言等）——不重复新建、不删除本文件已有断言。
 * WS-E 已追加（⑩–⑰）：17×busy×enabled 正交性等式；submenu 空清单整键缺席；
 * footer 单条 shortcut 行；headName/pickerCount 专行条件；toSubmenuItem 直测；
 * 状态块（conflicts / agent-tools / automation+latest）在场与缺席；空组省略；
 * 未归组 id fail loud。
 *
 * Menu 桩只渲染 anchor：菜单分组与 busy 闸只能经 header-menu.ts 纯函数断言，不靠 SSR。
 */

import { describe, expect, it } from 'vitest'
import type { MenuEntry, MenuItem, MenuLabel, MenuSeparator } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { GitStatusSnapshot } from 'dsh-gitkit/types'
import {
  ADMIN_GATED_MENU_IDS, ADMIN_GATED_SUBMENU_PREFIXES, HEADER_MENU_ACTIONS_SEPARATOR_ID,
  HEADER_MENU_GROUPS, HEADER_MENU_GROUP_PREFIX, HEADER_MENU_SHORTCUT_ID, headerMenuEntries,
  headerMenuFooter, headerRowAdminGated, toSubmenuItem,
} from '../../src/client/header-menu.ts'
import type { HeaderMenuEntriesInput } from '../../src/client/header-menu.ts'
import { agentToolsStatusLine, automationStatusLines } from '../../src/client/admin-view-model.ts'
import { gitEn } from '../../src/client/locales.ts'
import type { GitStatusSourceState } from '../../src/client/store/git-status-source.ts'
import {
  branchCompareEntries, branchDeleteEntries, branchResetEntries, branchSubmenuEntries,
  headerMenuItems, headerViewModel,
} from '../../src/client/ui-model.ts'
import { zhT } from './support.ts'

/** 真词典 t（zh；support.zhT）。 */
const t = zhT as unknown as TranslateNS<'git'>

const REPO_BRANCHES = [{ shortName: 'main' }, { shortName: 'feature/a' }] as const

function change(path: string, overrides: Partial<GitStatusSnapshot['staged'][number]> = {}) {
  return {
    path, origPath: null, kind: 'modified' as const, x: 'M', y: '.',
    conflicted: false, binary: false, additions: 1, deletions: 0, submodule: false,
    ...overrides,
  }
}

function repoState(overrides: Partial<GitStatusSnapshot> = {}): GitStatusSourceState {
  const status: GitStatusSnapshot = {
    repoRoot: 'D:/repo',
    generatedAt: '2026-12-15T00:00:00.000Z',
    branch: {
      name: 'main', oid: 'a'.repeat(40), abbrevOid: 'aaaaaaa', upstream: 'origin/main',
      ahead: 0, behind: 0, detached: false, unborn: false,
    },
    staged: [], unstaged: [], untracked: [], conflicted: [], clean: true,
    workspaceOverride: false,
    ...overrides,
  }
  return {
    repo: { available: true, root: 'D:/repo', checking: false },
    status,
    statusError: null,
    revision: 1,
    streaming: true,
  }
}

function noRepoState(): GitStatusSourceState {
  return {
    repo: { available: false, root: null, checking: false },
    status: null,
    statusError: { code: 'git/no-repository', message: 'not a repo' },
    revision: 1,
    streaming: true,
  }
}

function defaultSubmenus(): HeaderMenuEntriesInput['submenus'] {
  const branches = [...REPO_BRANCHES]
  return {
    branches: branchSubmenuEntries({ branches, headName: 'main', detached: false, abbrevOid: null }),
    branchCompare: branchCompareEntries({ branches, headName: 'main' }),
    branchReset: branchResetEntries({ branches, headName: 'main' }),
    branchDelete: branchDeleteEntries({ branches, headName: 'main' }),
  }
}

function mkInput(overrides: Partial<HeaderMenuEntriesInput> = {}): HeaderMenuEntriesInput {
  const view = overrides.view ?? headerViewModel(repoState())
  return {
    view,
    items: overrides.items ?? headerMenuItems(view),
    t: overrides.t ?? t,
    adminBusy: overrides.adminBusy ?? false,
    agentToolsLine: overrides.agentToolsLine ?? null,
    automationLines: overrides.automationLines ?? null,
    submenus: overrides.submenus ?? defaultSubmenus(),
    pickerCount: overrides.pickerCount ?? 1,
    headName: overrides.headName === undefined ? 'main' : overrides.headName,
  }
}

function isLabel(entry: MenuEntry): entry is MenuLabel {
  return 'type' in entry && entry.type === 'label'
}

function isSeparator(entry: MenuEntry): entry is MenuSeparator {
  return 'type' in entry && entry.type === 'separator'
}

function isRow(entry: MenuEntry): entry is MenuItem {
  return !('type' in entry)
}

function groupLabels(entries: readonly MenuEntry[]): MenuLabel[] {
  return entries.filter((entry): entry is MenuLabel =>
    isLabel(entry) && entry.id.startsWith(HEADER_MENU_GROUP_PREFIX))
}

function rowsOf(entries: readonly MenuEntry[]): MenuItem[] {
  return entries.filter(isRow)
}

describe('UI 批次 D · WS-D：header 菜单分组（D3）+ adminBusy 收窄（D4）', () => {
  it('① 6 个组标题：id/文本/顺序与 HEADER_MENU_GROUPS 一致', () => {
    const labels = groupLabels(headerMenuEntries(mkInput()))
    expect(labels.map((label) => label.id)).toEqual([
      'dsh-git-menu-group-views',
      'dsh-git-menu-group-commit',
      'dsh-git-menu-group-sync',
      'dsh-git-menu-group-branches',
      'dsh-git-menu-group-tags',
      'dsh-git-menu-group-pr',
    ])
    expect(labels.map((label) => label.text)).toEqual([
      '视图', '提交', '同步', '分支', '标签与工作树', 'Pull Request',
    ])
    expect(HEADER_MENU_GROUPS.map((group) => group.labelKey)).toEqual([
      'menu.group.views', 'menu.group.commit', 'menu.group.sync',
      'menu.group.branches', 'menu.group.tags', 'menu.group.pr',
    ])
    // zh 权威 + en 同步值（rail 分组表）。
    expect(labels.map((label) => label.text)).toEqual([
      zhT('menu.group.views'), zhT('menu.group.commit'), zhT('menu.group.sync'),
      zhT('menu.group.branches'), zhT('menu.group.tags'), zhT('menu.group.pr'),
    ])
    expect([
      gitEn['menu.group.views'], gitEn['menu.group.commit'], gitEn['menu.group.sync'],
      gitEn['menu.group.branches'], gitEn['menu.group.tags'], gitEn['menu.group.pr'],
    ]).toEqual(['Views', 'Commit', 'Sync', 'Branches', 'Tags & worktrees', 'Pull request'])
  })

  it('② 唯一一条分隔线：位于状态块之后、首个组标题之前（组间无分隔线）', () => {
    const view = headerViewModel(repoState({
      clean: false,
      conflicted: [change('conflict.ts', { conflicted: true, x: 'U', y: 'U' })],
    }))
    expect(view.kind).toBe('branch')
    expect(view.conflicted).toBe(1)
    const entries = headerMenuEntries(mkInput({ view }))
    const separators = entries.filter(isSeparator)
    expect(separators).toHaveLength(1)
    expect(separators[0]?.id).toBe(HEADER_MENU_ACTIONS_SEPARATOR_ID)
    const sepIndex = entries.findIndex(isSeparator)
    expect(sepIndex).toBeGreaterThan(0)
    // 分隔线之前全是状态块 label（summary / conflicts；不含任何组标题）。
    const before = entries.slice(0, sepIndex)
    for (const entry of before) {
      expect(isLabel(entry)).toBe(true)
      expect((entry as MenuLabel).id.startsWith(HEADER_MENU_GROUP_PREFIX)).toBe(false)
    }
    expect(before.some((entry) => isLabel(entry) && entry.id === 'dsh-git-menu-summary')).toBe(true)
    expect(before.some((entry) => isLabel(entry) && entry.id === 'dsh-git-menu-conflicts')).toBe(true)
    // 分隔线之后第一项就是首组标题；其后不再出现分隔线。
    expect(entries[sepIndex + 1]).toMatchObject({ type: 'label', id: 'dsh-git-menu-group-views' })
    expect(entries.slice(sepIndex + 1).some(isSeparator)).toBe(false)
  })

  it('③ 17 行覆盖且每行恰一次（与 headerMenuItems 模型键集相等）', () => {
    const view = headerViewModel(repoState())
    const entries = headerMenuEntries(mkInput({ view }))
    const rows = rowsOf(entries)
    expect(rows).toHaveLength(17)
    const ids = rows.map((row) => row.id)
    expect(new Set(ids).size).toBe(17)
    expect([...ids].sort()).toEqual(headerMenuItems(view).map((item) => item.id).sort())
    // 分组后的展开顺序：branch-delete 收在「分支」组内，pr-create 收在最后一组。
    expect(ids).toEqual([
      'open-changes', 'open-graph',
      'commit', 'commit-push',
      'push', 'pull', 'fetch',
      'branches', 'branch-compare', 'branch-reset', 'branch-merge', 'branch-rebase',
      'branch-create', 'branch-delete',
      'tag-create', 'worktree',
      'pr-create',
    ])
  })

  it('④ 组内相对顺序等于模型顺序（headerMenuItems 的顺序过滤）', () => {
    const view = headerViewModel(repoState())
    const model = headerMenuItems(view).map((item) => item.id)
    const entries = headerMenuEntries(mkInput({ view }))
    const labels = groupLabels(entries)
    expect(labels).toHaveLength(6)
    const positions = labels.map((label) =>
      entries.findIndex((entry) => isLabel(entry) && entry.id === label.id))
    positions.forEach((start, index) => {
      const nextStart = index + 1 < positions.length ? positions[index + 1]! : entries.length
      const segment = entries.slice(start + 1, nextStart)
      expect(segment.every(isRow)).toBe(true)
      const group = HEADER_MENU_GROUPS[index]!
      const segmentIds = segment.filter(isRow).map((row) => row.id)
      expect(segmentIds).toEqual(model.filter((id) => group.itemIds.includes(id)))
    })
  })

  it('⑤ branch-delete 带 danger: true 且其余 16 行不带', () => {
    const rows = rowsOf(headerMenuEntries(mkInput()))
    expect(rows).toHaveLength(17)
    expect(rows.filter((row) => row.danger === true).map((row) => row.id)).toEqual(['branch-delete'])
    for (const row of rows) {
      if (row.id !== 'branch-delete') expect(row.danger).toBeUndefined()
    }
  })

  it('⑥ 无仓库态：只有 init-repo 一行，不套任何组标题', () => {
    const view = headerViewModel(noRepoState())
    expect(view.kind).toBe('no-repo')
    const entries = headerMenuEntries(mkInput({ view }))
    expect(rowsOf(entries).map((row) => row.id)).toEqual(['init-repo'])
    expect(groupLabels(entries)).toEqual([])
    expect(entries.filter(isSeparator)).toEqual([])
  })

  it('⑦ busy 真值表：adminBusy:true → 恰 push/pull/fetch/branches/branch-delete 被禁，其余 12 行不禁', () => {
    const idle = rowsOf(headerMenuEntries(mkInput({ adminBusy: false })))
    expect(idle).toHaveLength(17)
    expect(idle.filter((row) => row.disabled === true)).toEqual([])

    const busy = rowsOf(headerMenuEntries(mkInput({ adminBusy: true })))
    expect(busy).toHaveLength(17)
    const disabled = busy.filter((row) => row.disabled === true).map((row) => row.id).sort()
    expect(disabled).toEqual(['branch-delete', 'branches', 'fetch', 'pull', 'push'])
    const enabled = busy.filter((row) => row.disabled !== true).map((row) => row.id)
    expect(enabled).toHaveLength(12)
    expect(new Set(enabled)).toEqual(new Set([
      'open-changes', 'open-graph', 'commit', 'commit-push', 'branch-compare', 'branch-reset',
      'branch-merge', 'branch-rebase', 'branch-create', 'tag-create', 'worktree', 'pr-create',
    ]))

    // 判据权威表：顶层受闸 id 6 个（含无仓库态 init-repo）；无仓库态 init-repo 同样受闸。
    expect([...ADMIN_GATED_MENU_IDS].sort()).toEqual([
      'branch-delete', 'branches', 'fetch', 'init-repo', 'pull', 'push',
    ])
    expect(headerRowAdminGated('init-repo')).toBe(true)
    const noRepoBusy = rowsOf(headerMenuEntries(mkInput({
      view: headerViewModel(noRepoState()),
      adminBusy: true,
    })))
    expect(noRepoBusy.map((row) => [row.id, row.disabled])).toEqual([['init-repo', true]])
  })

  it('⑧ 子菜单行按前缀分闸：branch-switch:* / branch-delete:* 受闸；branch-compare:* / branch-reset:* 不受闸', () => {
    expect([...ADMIN_GATED_SUBMENU_PREFIXES]).toEqual(['branch-switch:', 'branch-delete:'])
    expect(headerRowAdminGated('branch-switch:main')).toBe(true)
    expect(headerRowAdminGated('branch-delete:feature/a')).toBe(true)
    expect(headerRowAdminGated('branch-compare:feature/a')).toBe(false)
    expect(headerRowAdminGated('branch-reset:feature/a')).toBe(false)

    const busyRows = new Map(
      rowsOf(headerMenuEntries(mkInput({ adminBusy: true }))).map((row) => [row.id, row]),
    )
    const submenuStates = (id: string): Array<[string, boolean | undefined]> =>
      (busyRows.get(id)?.submenu ?? []).map((item) => [item.id, item.disabled])
    expect(submenuStates('branches')).toEqual([
      ['branch-switch:main', true],
      ['branch-switch:feature/a', true],
    ])
    expect(submenuStates('branch-delete')).toEqual([['branch-delete:feature/a', true]])
    expect(submenuStates('branch-compare')).toEqual([['branch-compare:feature/a', false]])
    expect(submenuStates('branch-reset')).toEqual([['branch-reset:feature/a', false]])
    // 容器行本身：branches / branch-delete 受闸；branch-compare / branch-reset 放开。
    expect(busyRows.get('branches')?.disabled).toBe(true)
    expect(busyRows.get('branch-delete')?.disabled).toBe(true)
    expect(busyRows.get('branch-compare')?.disabled).toBe(false)
    expect(busyRows.get('branch-reset')?.disabled).toBe(false)

    // 非 busy：四个子菜单行全部可点。
    const idleRows = new Map(
      rowsOf(headerMenuEntries(mkInput({ adminBusy: false }))).map((row) => [row.id, row]),
    )
    for (const id of ['branches', 'branch-compare', 'branch-reset', 'branch-delete']) {
      const row = idleRows.get(id)
      expect(row?.disabled, id).toBe(false)
      expect(row?.submenu?.every((item) => item.disabled === false), id).toBe(true)
    }
  })

  it('⑨ enabled:false（检查中态）仍然全禁：17 行全部 disabled', () => {
    const checkingView = headerViewModel({
      repo: { available: false, root: null, checking: true },
      status: null,
      statusError: null,
      revision: 0,
      streaming: false,
    })
    expect(checkingView.kind).toBe('checking')
    const items = headerMenuItems(checkingView)
    expect(items).toHaveLength(17)
    expect(items.every((item) => !item.enabled)).toBe(true)
    const rows = rowsOf(headerMenuEntries(mkInput({ view: checkingView, items })))
    expect(rows).toHaveLength(17)
    expect(rows.every((row) => row.disabled === true)).toBe(true)
  })

  // ── WS-E 追加断言（⑩–⑰）────────────────────────────────────────────────

  it('⑩ 17×busy×enabled 正交性等式：disabled === !enabled || (adminBusy && headerRowAdminGated(id))', () => {
    const view = headerViewModel(repoState())
    const model = headerMenuItems(view)
    expect(model).toHaveLength(17)
    for (const enabled of [true, false]) {
      for (const adminBusy of [false, true]) {
        const items = model.map((item) => ({ ...item, enabled }))
        const rows = rowsOf(headerMenuEntries(mkInput({ view, items, adminBusy })))
        expect(rows).toHaveLength(17)
        for (const row of rows) {
          const expected = !enabled || (adminBusy && headerRowAdminGated(row.id))
          expect(row.disabled, `${row.id} enabled=${enabled} busy=${adminBusy}`).toBe(expected)
        }
      }
    }
    // 四角计数核对：17 行全开 / 仅受闸 5 行禁 / enabled=false 全禁（两列）。
    const disabledCount = (enabled: boolean, adminBusy: boolean): number =>
      rowsOf(headerMenuEntries(mkInput({
        view, items: model.map((item) => ({ ...item, enabled })), adminBusy,
      }))).filter((row) => row.disabled === true).length
    expect(disabledCount(true, false)).toBe(0)
    expect(disabledCount(true, true)).toBe(5) // 有仓库态受闸顶层行：push/pull/fetch/branches/branch-delete
    expect(disabledCount(false, false)).toBe(17)
    expect(disabledCount(false, true)).toBe(17)
  })

  it('⑪ submenu 空清单：submenu 键整段缺席；branches 空清单不禁用，compare/reset/delete 空清单禁用', () => {
    const emptySubmenus: HeaderMenuEntriesInput['submenus'] = {
      branches: [], branchCompare: [], branchReset: [], branchDelete: [],
    }
    const rows = new Map(
      rowsOf(headerMenuEntries(mkInput({ submenus: emptySubmenus }))).map((row) => [row.id, row]),
    )
    expect(rows.size).toBe(17)
    for (const id of ['branches', 'branch-compare', 'branch-reset', 'branch-delete']) {
      expect(rows.get(id)?.submenu, id).toBeUndefined()
      expect(rows.get(id), id).not.toHaveProperty('submenu')
    }
    expect(rows.get('branches')?.disabled).toBe(false) // 旧行为一致：branches 空清单不禁用
    expect(rows.get('branch-compare')?.disabled).toBe(true)
    expect(rows.get('branch-reset')?.disabled).toBe(true)
    expect(rows.get('branch-delete')?.disabled).toBe(true)
    expect(rows.get('branch-delete')?.danger).toBe(true)
    // 其余 13 行不受子菜单空清单影响（pickerCount 仍为 1）。
    const untouched = [...rows.values()].filter((row) =>
      !['branches', 'branch-compare', 'branch-reset', 'branch-delete'].includes(row.id))
    expect(untouched).toHaveLength(13)
    expect(untouched.every((row) => row.disabled === false)).toBe(true)

    // 仅 branches 非空 ⇒ 只有 branches 行带 submenu 键（逐清单出现，不连坐）。
    const partialSubmenus: HeaderMenuEntriesInput['submenus'] = {
      ...emptySubmenus, branches: defaultSubmenus().branches,
    }
    const partialRows = new Map(
      rowsOf(headerMenuEntries(mkInput({ submenus: partialSubmenus }))).map((row) => [row.id, row]),
    )
    expect(partialRows.get('branches')?.submenu?.map((item) => item.id))
      .toEqual(['branch-switch:main', 'branch-switch:feature/a'])
    for (const id of ['branch-compare', 'branch-reset', 'branch-delete']) {
      expect(partialRows.get(id), id).not.toHaveProperty('submenu')
    }
  })

  it('⑫ footer：单条 dsh-git-menu-shortcut label 行（zh 文案；en 同键对齐）', () => {
    expect(HEADER_MENU_SHORTCUT_ID).toBe('dsh-git-menu-shortcut')
    const footer = headerMenuFooter(t)
    expect(footer).toHaveLength(1)
    expect(footer).toEqual([
      { type: 'label', id: 'dsh-git-menu-shortcut', text: zhT('shortcut.hint') },
    ])
    expect(footer[0]).toMatchObject({ type: 'label', id: HEADER_MENU_SHORTCUT_ID })
    expect(zhT('shortcut.hint')).not.toBe('')
    expect(gitEn['shortcut.hint']).not.toBe('')
  })

  it('⑬ 专行可用性条件：headName===null 只禁 pr-create；pickerCount===0 只禁 branch-merge/branch-rebase', () => {
    expect(headerRowAdminGated('pr-create')).toBe(false)
    expect(headerRowAdminGated('branch-merge')).toBe(false)
    expect(headerRowAdminGated('branch-rebase')).toBe(false)

    const noHead = new Map(
      rowsOf(headerMenuEntries(mkInput({ headName: null }))).map((row) => [row.id, row]),
    )
    expect(noHead.size).toBe(17)
    expect(noHead.get('pr-create')?.disabled).toBe(true)
    for (const [id, row] of noHead) {
      if (id !== 'pr-create') expect(row.disabled, id).toBe(false)
    }

    const noPicker = new Map(
      rowsOf(headerMenuEntries(mkInput({ pickerCount: 0 }))).map((row) => [row.id, row]),
    )
    expect(noPicker.size).toBe(17)
    expect(noPicker.get('branch-merge')?.disabled).toBe(true)
    expect(noPicker.get('branch-rebase')?.disabled).toBe(true)
    for (const [id, row] of noPicker) {
      if (id !== 'branch-merge' && id !== 'branch-rebase') expect(row.disabled, id).toBe(false)
    }

    // busy 叠加：对话框行在 adminBusy 下放开，但专行条件命中时仍禁（headName null 压过放开）。
    const busyNoHead = new Map(
      rowsOf(headerMenuEntries(mkInput({ headName: null, adminBusy: true }))).map((row) => [row.id, row]),
    )
    expect(busyNoHead.get('pr-create')?.disabled).toBe(true)
    expect(busyNoHead.get('branch-compare')?.disabled).toBe(false)
    expect(busyNoHead.get('branch-reset')?.disabled).toBe(false)
  })

  it('⑭ toSubmenuItem 直测：current ✓ 前缀 / labelKey 翻译 / prNumber 徽标 / entry.disabled 优先 / adminBusy 前缀分闸', () => {
    // current 行：'✓ ' 前缀（子菜单无 selected 面）。
    expect(toSubmenuItem({ id: 'branch-switch:main', label: 'main', disabled: false, current: true }, t, false))
      .toEqual({ id: 'branch-switch:main', label: '✓ main', disabled: false })
    // 非 current 直显 label。
    expect(toSubmenuItem({ id: 'branch-switch:feature/a', label: 'feature/a', disabled: false, current: false }, t, false))
      .toEqual({ id: 'branch-switch:feature/a', label: 'feature/a', disabled: false })
    // labelKey 优先于 label（detached 信息行形态）。
    expect(toSubmenuItem({
      id: 'branch-head', label: 'aaaaaaa', labelKey: 'header.detached',
      params: { oid: 'aaaaaaa' }, disabled: true, current: false,
    }, t, false)).toEqual({
      id: 'branch-head',
      label: zhT('header.detached', { oid: 'aaaaaaa' }),
      disabled: true,
    })
    // prNumber 徽标：行尾追加 pr.link.badge 词条；null / 缺席不占位。
    expect(toSubmenuItem({
      id: 'branch-switch:feature/a', label: 'feature/a', disabled: false, current: false, prNumber: 7,
    }, t, false)).toEqual({
      id: 'branch-switch:feature/a',
      label: `feature/a ${zhT('pr.link.badge', { number: 7 })}`,
      disabled: false,
    })
    expect(toSubmenuItem({
      id: 'branch-switch:feature/a', label: 'feature/a', disabled: false, current: false, prNumber: null,
    }, t, false).label).toBe('feature/a')
    // adminBusy：仅受闸前缀禁用（branch-switch:* / branch-delete:*）；compare/reset 不受闸。
    expect(toSubmenuItem({ id: 'branch-switch:main', label: 'main', disabled: false, current: true }, t, true))
      .toMatchObject({ disabled: true })
    expect(toSubmenuItem({ id: 'branch-delete:feature/a', label: 'feature/a', disabled: false, current: false }, t, true))
      .toMatchObject({ disabled: true })
    expect(toSubmenuItem({ id: 'branch-compare:feature/a', label: 'feature/a', disabled: false, current: false }, t, true))
      .toMatchObject({ disabled: false })
    expect(toSubmenuItem({ id: 'branch-reset:feature/a', label: 'feature/a', disabled: false, current: false }, t, true))
      .toMatchObject({ disabled: false })
    // entry.disabled 优先：非 busy 也保持禁用。
    expect(toSubmenuItem({ id: 'branch-switch:main', label: 'main', disabled: true, current: false }, t, false))
      .toMatchObject({ disabled: true })
  })

  it('⑮ 状态块：conflicts / agent-tools / automation(+latest) 按输入在场，缺席即整行缺失', () => {
    const view = headerViewModel(repoState({
      clean: false,
      conflicted: [change('c.ts', { conflicted: true, x: 'U', y: 'U' })],
    }))
    expect(view.conflicted).toBe(1)
    const agentToolsLine = agentToolsStatusLine({
      mode: 'readonly', toolsFaceAvailable: true, registered: ['git_status', 'git_diff'],
    })
    const automationLines = automationStatusLines({
      autoCommitMode: 'turn-end', autoBranchMode: 'off',
      lastActions: [{
        at: '2026-12-15T00:00:00.000Z', action: 'auto-commit', ok: true,
        detail: 'committed abc1234 on main (turn 2)',
      }],
    })
    const entries = headerMenuEntries(mkInput({ view, agentToolsLine, automationLines }))
    const labels = entries.filter(isLabel)
    expect(labels.slice(0, 5).map((label) => label.id)).toEqual([
      'dsh-git-menu-summary', 'dsh-git-menu-conflicts', 'dsh-git-menu-agent-tools',
      'dsh-git-menu-automation', 'dsh-git-menu-automation-latest',
    ])
    const textById = new Map(labels.map((label) => [label.id, label.text]))
    expect(textById.get('dsh-git-menu-summary')).toBe(zhT('header.badge', { count: view.badge }))
    expect(textById.get('dsh-git-menu-conflicts')).toBe(zhT('problems.conflicted', { count: 1 }))
    expect(textById.get('dsh-git-menu-agent-tools'))
      .toBe(zhT('agentTools.status.on', { mode: 'readonly', count: 2 }))
    expect(textById.get('dsh-git-menu-automation'))
      .toBe(zhT('automation.status.on', { commit: 'turn-end', branch: 'off' }))
    expect(textById.get('dsh-git-menu-automation-latest')).toBe(zhT('automation.status.latest', {
      kind: zhT('automation.action.commit'),
      outcome: zhT('automation.action.ok'),
      detail: 'committed abc1234 on main (turn 2)',
    }))

    // 状态块 label 过滤（排除组标题 label——组标题不属于状态块）。
    const statusBlockIds = (entries: readonly MenuEntry[]): string[] =>
      entries.filter(isLabel)
        .filter((label) => !label.id.startsWith(HEADER_MENU_GROUP_PREFIX))
        .map((label) => label.id)

    // 干净仓库 + 无 agentTools/automation ⇒ 只有 summary 一行。
    const plainLabels = headerMenuEntries(mkInput({ view: headerViewModel(repoState()) })).filter(isLabel)
      .filter((label) => !label.id.startsWith(HEADER_MENU_GROUP_PREFIX))
    expect(plainLabels.map((label) => label.id)).toEqual(['dsh-git-menu-summary'])
    expect(plainLabels[0]?.text).toBe(zhT('problems.clean'))

    // automation 在场但 latest=null（空动作环）⇒ 只有 automation 行，latest 行缺席。
    const noLatestEntries = headerMenuEntries(mkInput({
      automationLines: automationStatusLines({ autoCommitMode: 'off', autoBranchMode: 'off', lastActions: [] }),
    }))
    expect(statusBlockIds(noLatestEntries)).toEqual(['dsh-git-menu-summary', 'dsh-git-menu-automation'])
    const noLatestAutomation = noLatestEntries.filter(isLabel)
      .find((label) => label.id === 'dsh-git-menu-automation')
    expect(noLatestAutomation?.text).toBe(zhT('automation.status.off'))

    // 失败动作 ⇒ outcome 用 fail 词条。
    const failed = headerMenuEntries(mkInput({
      automationLines: automationStatusLines({
        autoCommitMode: 'off', autoBranchMode: 'off',
        lastActions: [{
          at: '2026-12-15T00:00:00.000Z', action: 'auto-branch', ok: false, detail: 'skipped: worktree dirty',
        }],
      }),
    }))
    const failedLatest = failed.filter(isLabel).find((label) => label.id === 'dsh-git-menu-automation-latest')
    expect(failedLatest?.text).toBe(zhT('automation.status.latest', {
      kind: zhT('automation.action.branch'),
      outcome: zhT('automation.action.fail'),
      detail: 'skipped: worktree dirty',
    }))
    // null 状态行 ⇒ 整行缺席（两行均不出现）。
    expect(agentToolsStatusLine(null)).toBeNull()
    expect(automationStatusLines(null)).toBeNull()
    const absentEntries = headerMenuEntries(mkInput({ agentToolsLine: null, automationLines: null }))
    expect(statusBlockIds(absentEntries)).toEqual(['dsh-git-menu-summary'])
    expect(absentEntries.some((entry) => isLabel(entry) && entry.id === 'dsh-git-menu-agent-tools')).toBe(false)
    expect(absentEntries.some((entry) => isLabel(entry) && entry.id === 'dsh-git-menu-automation')).toBe(false)
  })

  it('⑯ 空组省略：组内行全缺 ⇒ 不发组标题、分隔线仍唯一；全空 ⇒ 仅状态块无分隔线', () => {
    const view = headerViewModel(repoState())
    const model = headerMenuItems(view)
    const items = model.filter((item) =>
      item.id !== 'open-changes' && item.id !== 'open-graph' && item.id !== 'pr-create')
    const entries = headerMenuEntries(mkInput({ view, items }))
    expect(groupLabels(entries).map((label) => label.id)).toEqual([
      'dsh-git-menu-group-commit', 'dsh-git-menu-group-sync',
      'dsh-git-menu-group-branches', 'dsh-git-menu-group-tags',
    ])
    expect(entries.filter(isSeparator)).toHaveLength(1)
    const firstGroupLabelIndex = entries.findIndex((entry) =>
      isLabel(entry) && entry.id.startsWith(HEADER_MENU_GROUP_PREFIX))
    expect(firstGroupLabelIndex).toBe(entries.findIndex(isSeparator) + 1)
    expect(rowsOf(entries)).toHaveLength(14)

    const bare = headerMenuEntries(mkInput({ view, items: [] }))
    expect(rowsOf(bare)).toEqual([])
    expect(groupLabels(bare)).toEqual([])
    expect(bare.filter(isSeparator)).toEqual([])
    expect(bare.every(isLabel)).toBe(true)
    expect(bare.length).toBeGreaterThan(0)
  })

  it('⑰ 未归组 id → fail loud（防静默漏行）', () => {
    const view = headerViewModel(repoState())
    const model = headerMenuItems(view)
    const ghost = { id: 'ghost-row', labelKey: 'menu.commit', enabled: true } as unknown as (typeof model)[number]
    expect(() => headerMenuEntries(mkInput({ view, items: [...model, ghost] })))
      .toThrow(/ungrouped menu item\(s\): ghost-row/u)
  })
})
