/**
 * dsh-gitkit — UI 纯视图模型（tests/ui-model.spec 的被测面）。
 *
 * C1 GitHeaderButton 的渲染决策全部收敛为纯函数（组件只做 t/订阅/事件）——
 * spec §6 的纯函数单测纪律：分支名/角标/detached/unborn/禁用态不依赖 DOM 即可断言。
 */

import { isUnavailableCode } from './error-map.js'
import type { GitLocaleKey } from './locales.js'
import type { GitStatusSourceState } from './store/git-status-source.js'
import { HOST_PROTOCOL_MISMATCH_CODE } from 'dsh-gitkit/types'

/** header 按钮的展示形态（与词典 header.* 键一一对应）。 */
export type HeaderViewKind = 'checking' | 'no-repo' | 'unborn' | 'detached' | 'branch'

/** header 按钮渲染模型。 */
export interface HeaderView {
  kind: HeaderViewKind
  /** 文案键（header.checking/noRepo/overrideInvalid/scopeUnavailable/unborn/detached/branch）。 */
  labelKey: GitLocaleKey
  /** 文案插值参数（branch → {name}；detached → {oid}）。 */
  params: Record<string, string>
  /** 变更角标数（distinct 路径——UU 同文件在 staged/unstaged/conflicted 不重复计数）。 */
  badge: number
  /** 冲突文件数（problems.conflicted 行）。 */
  conflicted: number
  /** 工作区是否干净（problems.clean 行）。 */
  clean: boolean
  /** 菜单动作是否可用（无仓库时禁用 [清单 54]；unborn 仓库仍可提交 [清单 64]）。 */
  actionsEnabled: boolean
}

/**
 * 快照 → 角标数：四组（staged/unstaged/untracked/conflicted）出现过的**去重路径**数。
 * spec §3.1 口径为「staged+unstaged+untracked+conflicted 总数」，ZCode `main ●3` 形态；
 * UU 条目会同时出现在三组，逐组求和会把一个冲突文件数成三次——按去重路径计。
 */
export function badgeCount(snapshot: {
  staged: readonly { path: string }[]
  unstaged: readonly { path: string }[]
  untracked: readonly { path: string }[]
  conflicted: readonly { path: string }[]
}): number {
  const paths = new Set<string>()
  for (const group of [snapshot.staged, snapshot.unstaged, snapshot.untracked, snapshot.conflicted]) {
    for (const change of group) paths.add(change.path)
  }
  return paths.size
}

/**
 * 不可用三码的 header 标签（UI 批次 B）：与错误条文案同口径——override 失效 / 会话不可
 * 解析不再说成「不是 git 仓库」（kind 仍为 'no-repo'，菜单行为不变）。
 */
function unavailableLabelKey(code: string): GitLocaleKey {
  if (code === 'git/session-workspace-unresolved') return 'header.overrideInvalid'
  if (code === 'git/scope-unavailable') return 'header.scopeUnavailable'
  return 'header.noRepo'
}

/** 状态源快照 → header 渲染模型（纯函数）。 */
export function headerViewModel(state: GitStatusSourceState): HeaderView {
  const snapshot = state.status
  if (snapshot === null) {
    // 快照未就绪：域错误不可用类 ⇒ 无仓库空态；否则按「检查中」。不可用判据的权威表在
    // error-map.UNAVAILABLE_CODES（与状态源的 repo 投影同口径——0.5.0 起 scope-unavailable
    // 与 session-workspace-unresolved 同列：会话/目录不可解析时 header 落「无仓库」空态
    // 而非永驻「检查中」，计划 v3 §3.7 错误映射行）。
    const error = state.statusError
    if (error !== null && error.code === HOST_PROTOCOL_MISMATCH_CODE) {
      // 宿主仍是旧协议：与「检查中」一样没有可用数据，但文案必须告诉用户重启 DSH，
      // 而不是让它停在「Git…」看起来还在等待。
      return {
        kind: 'checking',
        labelKey: 'header.hostOutdated',
        params: {},
        badge: 0,
        conflicted: 0,
        clean: false,
        actionsEnabled: false,
      }
    }
    if (error !== null && isUnavailableCode(error.code)) {
      return {
        kind: 'no-repo',
        labelKey: unavailableLabelKey(error.code),
        params: {},
        badge: 0,
        conflicted: 0,
        clean: false,
        actionsEnabled: false,
      }
    }
    return {
      kind: 'checking',
      labelKey: 'header.checking',
      params: {},
      badge: 0,
      conflicted: 0,
      clean: false,
      actionsEnabled: false,
    }
  }
  const branch = snapshot.branch
  const badge = badgeCount(snapshot)
  if (branch.unborn) {
    return { kind: 'unborn', labelKey: 'header.unborn', params: {}, badge, conflicted: snapshot.conflicted.length, clean: snapshot.clean, actionsEnabled: true }
  }
  if (branch.detached || branch.name === null) {
    const oid = branch.abbrevOid ?? branch.oid ?? ''
    return { kind: 'detached', labelKey: 'header.detached', params: { oid }, badge, conflicted: snapshot.conflicted.length, clean: snapshot.clean, actionsEnabled: true }
  }
  return {
    kind: 'branch',
    labelKey: 'header.branch',
    params: { name: branch.name },
    badge,
    conflicted: snapshot.conflicted.length,
    clean: snapshot.clean,
    actionsEnabled: true,
  }
}

/**
 * C1 菜单条目的纯模型（V2 批次一扩行：打开变更面板 / 提交图 / 提交… / 提交并推送… /
 * 推送 / 拉取 / 获取 / 分支子菜单 / 新建分支… / 打标签… / Worktree… / 删除分支…；
 * V2 批次二再扩两行：与当前分支比较…（[36] 对比入口）/ 重置当前分支…（[37] reset
 * 子菜单））。v1 的 `sync` 占位行已拆为 push/pull/fetch 三真行（plan §3.6）。
 * **V2 批次四扩行（plan §6.6）**：无仓库态整菜单收敛为单行「初始化 Git 仓库…」
 * （[8] 空态引导——actionsEnabled=false 的例外，init 恰在无仓库时可用）；有仓库态
 * 增「创建 PR…」（[46]，分支可用性同 push 行——headName 在装配半判）。
 * **V3 批次二扩行（v3-implementation-plan §4.6）**：branch-merge / branch-rebase
 * 两行拉起对话框（branch/upstream picker 在对话框内——branchPickerEntries 供
 * 装配半判「无可选分支整行禁用」）。
 */
export type HeaderMenuId =
  | 'open-changes' | 'open-graph' | 'commit' | 'commit-push'
  | 'push' | 'pull' | 'fetch'
  | 'branches' | 'branch-compare' | 'branch-reset'
  | 'branch-merge' | 'branch-rebase'
  | 'branch-create' | 'tag-create' | 'worktree' | 'branch-delete'
  | 'init-repo' | 'pr-create'

export interface HeaderMenuItem {
  id: HeaderMenuId
  labelKey: GitLocaleKey
}

/**
 * 菜单模型。无仓库态（kind='no-repo'）⇒ 单行「初始化 Git 仓库…」（可点——[8] 的
 * header 半入口；ui-model 外的判定细节见 init-empty-state.ts，检查中态仍无行）。
 * 其余态 actionsEnabled=false 时全部禁用——无仓库无动作 [清单 54]。
 */
export function headerMenuItems(view: HeaderView): ReadonlyArray<HeaderMenuItem & { enabled: boolean }> {
  if (view.kind === 'no-repo') {
    return [{ id: 'init-repo', labelKey: 'menu.initRepo', enabled: true }]
  }
  const items: HeaderMenuItem[] = [
    { id: 'open-changes', labelKey: 'menu.openChanges' },
    { id: 'open-graph', labelKey: 'menu.graph' },
    // ④-K 提交对话框模块：commit / commitPush 接通对话框拉起（spec §3.1 [清单 48]）。
    { id: 'commit', labelKey: 'menu.commit' },
    { id: 'commit-push', labelKey: 'menu.commitPush' },
    // V2 批次一：sync 占位转真的三行（plan §3.6）——push 行的多 remote 分叉在
    // admin-face/push 对话框（remotes>1 开对话框，单 remote 一步直推）。
    { id: 'push', labelKey: 'menu.push' },
    { id: 'pull', labelKey: 'menu.pull' },
    { id: 'fetch', labelKey: 'menu.fetch' },
    // V2 批次一管理面扩行（plan §3.6）：branches/branch-delete 两行挂子菜单
    // （数据由 admin-face refs()/分支清单装配，见 branchSubmenuEntries /
    // branchDeleteEntries）；branch-create/tag-create/worktree 三行拉起对话框。
    { id: 'branches', labelKey: 'menu.branches' },
    // V2 批次二扩行（plan §4.6）：branch-compare 行挂「非当前分支」子菜单（[36]
    // 对比入口）；branch-reset 行挂 reset 目标子菜单（[37]，soft/mixed/hard 在
    // 选中目标后的对话框内选择——hard 走 danger 勾选闸）。
    { id: 'branch-compare', labelKey: 'menu.branchCompare' },
    { id: 'branch-reset', labelKey: 'menu.branchReset' },
    // V3 批次二扩行（v3-implementation-plan §4.6）：merge/rebase 两行拉起对话框
    // （branch picker 在对话框内——branch-create/tag-create/worktree 的直拉形）。
    { id: 'branch-merge', labelKey: 'menu.branchMerge' },
    { id: 'branch-rebase', labelKey: 'menu.branchRebase' },
    { id: 'branch-create', labelKey: 'menu.branchCreate' },
    { id: 'tag-create', labelKey: 'menu.tagCreate' },
    { id: 'worktree', labelKey: 'menu.worktree' },
    // V2 批次四扩行（plan §6.6）：创建 PR 入口（[46]；分支不可用——detached/unborn/
    // 快照未就绪——由装配半以 headName 判禁用，模型面恒给行）。
    { id: 'pr-create', labelKey: 'menu.prCreate' },
    { id: 'branch-delete', labelKey: 'menu.branchDelete' },
  ]
  return items.map((item) => ({ ...item, enabled: view.actionsEnabled }))
}

/** 分支子菜单的一行（纯模型；组件映射为原语 Menu 的 MenuItem）。 */
export interface HeaderSubmenuEntry {
  id: string
  /** 直显文本（分支名等 git 中性词；labelKey 给定时由 t() 渲染取代）。 */
  label: string
  /** 词典键渲染（detached 信息行复用 'header.detached'）。 */
  labelKey?: GitLocaleKey
  /** labelKey 的插值参数。 */
  params?: Record<string, string>
  disabled: boolean
  /** 当前分支行（原语 Menu 的子菜单行无 selected 面——组件渲染 '✓ ' 前缀表达打勾）。 */
  current: boolean
  /**
   * [69] 该分支的关联 PR 号（prForBranch 结果解析；null/缺席 = 无关联/查询失败——
   * 静默降级不占位，plan §6.6）。组件在行尾追加 '↗ PR #{number}' 徽标词条
   * （pr.link.badge）；原语 MenuItem 的行是 button（不可嵌 anchor——链接打开面在
   * 推送对话框与 PR 对话框），此处为标记展示。
   */
  prNumber?: number | null
}

/**
 * 分支选择子菜单的渲染模型（plan §3.6「当前分支打勾、detached 显短 oid、点击切换」）：
 * detached 时前置一条禁用的信息行（复用 header.detached {oid=短 oid}——不可选，纯提示）；
 * 其后逐本地分支一行，当前分支标 current。unborn/空分支清单 ⇒ 空数组。
 * V2 批次四（[69]）：`prNumbers` 给定时逐分支带关联 PR 号（无关联/失败分支缺省
 * undefined——不占位）。
 */
export function branchSubmenuEntries(params: {
  branches: readonly { shortName: string }[]
  headName: string | null
  detached: boolean
  abbrevOid: string | null
  /** 分支短名 → 关联 PR 号（pr-view-model.prLinkView 的解析产物）。 */
  prNumbers?: Readonly<Record<string, number | null>>
}): HeaderSubmenuEntry[] {
  const entries: HeaderSubmenuEntry[] = []
  if (params.detached && params.abbrevOid !== null) {
    entries.push({
      id: 'branch-head',
      label: params.abbrevOid,
      labelKey: 'header.detached',
      params: { oid: params.abbrevOid },
      disabled: true,
      current: false,
    })
  }
  for (const branch of params.branches) {
    const prNumber = params.prNumbers?.[branch.shortName]
    entries.push({
      id: `branch-switch:${branch.shortName}`,
      label: branch.shortName,
      disabled: false,
      current: branch.shortName === params.headName,
      ...(prNumber !== undefined && prNumber !== null ? { prNumber } : {}),
    })
  }
  return entries
}

/**
 * 「排除当前分支」条目装配的单一骨架（Phase 2·client 收敛：branchDelete/Compare/
 * Reset/Picker 四函数原互为逐字复制——filter(≠headName) + map(前缀 id 行) 的同构面，
 * 仅 id 前缀与 detached 闸位不同）。`prefix` 是行 id 的权威字面量（'branch-delete:'
 * 等 / BRANCH_PICKER_PREFIX）；行模型恒 `disabled:false, current:false`——排除即
 * 前置禁用（装配半承担整行禁用，见各别名注释）。
 *
 * detached/unborn（headName null）时 filter 恒真 ⇒ **全分支进清单**——这正是
 * branchDeleteEntries 的「无当前分支全可删」口径；compare/reset/picker 三别名的
 * 「无当前分支 ⇒ 空清单」闸（重置/比较/合并自身无意义）由别名半前置 null 判断。
 * 模块内私有——四个导出名与签名不变（tests/ui-model.spec、merge-dialog.spec 的
 * 断言面）。
 */
function excludeHeadEntries(prefix: string, params: {
  branches: readonly { shortName: string }[]
  headName: string | null
}): HeaderSubmenuEntry[] {
  return params.branches
    .filter((branch) => branch.shortName !== params.headName)
    .map((branch) => ({ id: `${prefix}${branch.shortName}`, label: branch.shortName, disabled: false, current: false }))
}

/**
 * 删除分支子菜单的渲染模型（plan §3.6「当前分支除外——git 拒删当前分支，UI 前置
 * 禁用」）：当前分支不进清单（排除即前置禁用）；其余分支逐行可点。detached（无当前
 * 分支）⇒ filter 恒真——全部分支可删（excludeHeadEntries 的原生口径，无 null 闸）。
 */
export function branchDeleteEntries(params: {
  branches: readonly { shortName: string }[]
  headName: string | null
}): HeaderSubmenuEntry[] {
  return excludeHeadEntries('branch-delete:', params)
}

/**
 * 「与当前分支比较」子菜单的渲染模型（V2 批次二 [36]；plan §4.6）：compare 半 =
 * 当前分支，base 半从非当前分支选——当前分支不进清单；无当前分支（detached/unborn）
 * ⇒ 空清单（整行禁用由装配半承担，compareEntryEnabled 同口径）。
 */
export function branchCompareEntries(params: {
  branches: readonly { shortName: string }[]
  headName: string | null
}): HeaderSubmenuEntry[] {
  return params.headName === null ? [] : excludeHeadEntries('branch-compare:', params)
}

/**
 * reset 目标子菜单的渲染模型（V2 批次二 [37]；plan §4.6）：重置语义 = 当前分支移到
 * 目标——当前分支不进清单（重置到自己无意义）；detached/unborn（无当前分支）⇒ 空
 * 清单。soft/mixed/hard 三档在选中目标后的对话框内选择（hard 走 danger 勾选闸）。
 */
export function branchResetEntries(params: {
  branches: readonly { shortName: string }[]
  headName: string | null
}): HeaderSubmenuEntry[] {
  return params.headName === null ? [] : excludeHeadEntries('branch-reset:', params)
}

/**
 * merge/rebase 对话框内 branch picker 的选项模型（V3 批次二 [28][29]；
 * v3-implementation-plan §4.6）：当前分支不进清单（合并/变基自身 = up-to-date
 * 空转，UI 前置排除——branchCompare/branchReset 同口径）；无当前分支（detached/
 * unborn）⇒ 空清单。与四条子菜单 entries 函数同形（id 前缀区别调用方；对话框
 * picker 只消费 label，id 供 Menu 行键）。
 */
/**
 * branch picker 条目 id 的 'branch-picker:' 前缀（Phase 2·client 收敛：原
 * ui-model/dialog 三处硬编码魔数收敛为单一导出常量——id 组装（branchPickerEntries）
 * 与消费侧（selectedId 组装 / onSelect 剥前缀）共用同一权威字面量）。
 */
export const BRANCH_PICKER_PREFIX = 'branch-picker:'

export function branchPickerEntries(params: {
  branches: readonly { shortName: string }[]
  headName: string | null
}): HeaderSubmenuEntry[] {
  return params.headName === null ? [] : excludeHeadEntries(BRANCH_PICKER_PREFIX, params)
}

/**
 * C5 danger 确认闸（纯逻辑；tests/ui-model.spec 断言）：normal 恒可确认；
 * danger 必须勾选「不可逆」复选框后才可确认。
 */
export function confirmButtonEnabled(severity: 'normal' | 'danger', checkboxChecked: boolean): boolean {
  return severity !== 'danger' || checkboxChecked
}

/**
 * 仓库绑定视图（计划 v3 §3.8 可观测性：header tooltip + 变更 tab 顶栏显示绑定仓库）。
 * **0.5.0 起读数即本会话的**：status 快照来自会话池条目（本会话 followStatus 分片流）
 * ——0.4.x「全局单管线、读数可能是别的会话的仓库」的注记随会话池化不再成立。
 * 纯函数（tests/ui-model.spec 断言）；截断保尾部（路径尾段信息量最大），完整路径
 * 由消费方放进 title/tooltip。
 */
export interface RepoBindingView {
  /** 绑定仓库根（status 未就绪时 null——消费方整条缺席）。 */
  repoRoot: string | null
  /** 显示用截断路径（repoRoot 为 null 时空串）。 */
  repoRootShort: string
  /** 会话短码（sessionId 前 8 位——多窗口手测的「这条面板是谁」锚）。 */
  sessionToken: string
  /** Config.workspaceOverride 钉死态（快照 workspaceOverride 字段透传）。 */
  fixed: boolean
}

/** 绑定路径的显示封顶字符数（超出保尾部 + 前导省略号）。 */
export const REPO_BINDING_PATH_MAX = 56

export function repoBindingView(state: GitStatusSourceState, sessionId: string): RepoBindingView {
  const repoRoot = state.status?.repoRoot ?? null
  return {
    repoRoot,
    repoRootShort: repoRoot === null ? '' : truncateTail(repoRoot, REPO_BINDING_PATH_MAX),
    sessionToken: sessionId.slice(0, 8),
    fixed: state.status?.workspaceOverride === true,
  }
}

/** 保尾截断（'…' + 尾部 maxChars 字符；短路径原样返回）。 */
function truncateTail(path: string, maxChars: number): string {
  if (path.length <= maxChars) return path
  return `…${path.slice(-(maxChars - 1))}`
}
