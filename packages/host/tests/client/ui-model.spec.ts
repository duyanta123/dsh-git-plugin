/**
 * UI 纯视图模型测试（C1 GitHeaderButton 的渲染决策 + C5 确认闸——本模块 ask §③/④；
 * spec §6 纯函数单测纪律：分支名/角标/detached/unborn/禁用态不依赖 DOM 断言）。
 * V2 批次一扩面（plan §3.7）：sync 占位消失（推送/拉取/获取三真行）、管理面扩行、
 * 分支子菜单渲染模型（当前分支打勾 / detached 短 oid 信息行）、删除分支清单
 * （当前分支除外）。
 * V2 批次二扩面（plan §4.7）：菜单两新行（与当前分支比较 / 重置当前分支）+ 两个
 * 「非当前分支」子菜单的可见性模型（compare / reset——当前分支除外 + detached/unborn
 * 空清单）。
 *
 * **0.5.0 会话级改造**（提交序列 7；计划 v3 §7.2「会话域地址」）：header 视图模型对
 * 两个 scope 域码的投影（error-map.UNAVAILABLE_CODES 同口径）；文件末是会话域地址的
 * 纯函数面（addresses.ts：铸造 / 严格解析 / canOpen 认领，含提交图旧静态地址的
 * 只读兼容 R5）。
 */

import { describe, expect, it } from 'vitest'
import {
  GIT_GRAPH_ADDRESS, canOpenChangesAddress, canOpenGraphAddress, gitChangesAddress, gitGraphAddress,
  parseGitChangesAddress, parseGitGraphAddress,
} from '../../src/client/addresses.ts'
import {
  badgeCount, branchCompareEntries, branchDeleteEntries, branchResetEntries, branchSubmenuEntries,
  confirmButtonEnabled, headerMenuItems, headerViewModel,
  repoBindingView,
} from '../../src/client/ui-model.ts'
import type { GitStatusSourceState } from '../../src/client/store/git-status-source.ts'
import type { GitStatusSnapshot } from 'dsh-gitkit/types'
import { HOST_PROTOCOL_MISMATCH_CODE } from '../../src/types.ts'

function mkState(overrides: Partial<GitStatusSourceState> = {}): GitStatusSourceState {
  return {
    repo: { available: false, root: null, checking: true },
    status: null,
    statusError: null,
    revision: 0,
    streaming: false,
    ...overrides,
  }
}

function mkSnapshot(overrides: Partial<GitStatusSnapshot> = {}): GitStatusSnapshot {
  return {
    repoRoot: 'D:/repo',
    generatedAt: '2026-10-31T00:00:00.000Z',
    branch: {
      name: 'main', oid: 'a'.repeat(40), abbrevOid: 'aaaaaaa', upstream: 'origin/main',
      ahead: 0, behind: 0, detached: false, unborn: false,
    },
    staged: [], unstaged: [], untracked: [], conflicted: [], clean: true,
    workspaceOverride: false,
    ...overrides,
  }
}

function change(path: string) {
  return { path, origPath: null, kind: 'modified' as const, x: 'M', y: '.', conflicted: false, binary: false, additions: 1, deletions: 0, submodule: false }
}

describe('badgeCount — 变更角标（去重路径）', () => {
  it('四组并集去重：UU 冲突文件不重复计数', () => {
    const count = badgeCount({
      staged: [change('a.ts'), change('conflict.ts')],
      unstaged: [change('b.ts'), change('conflict.ts')],
      untracked: [change('c.ts')],
      conflicted: [change('conflict.ts')],
    })
    expect(count).toBe(4)
  })

  it('空快照 → 0', () => {
    expect(badgeCount(mkSnapshot())).toBe(0)
  })
})

describe('headerViewModel — C1 渲染决策', () => {
  it('初始（checking）→ 检查态，动作禁用', () => {
    const view = headerViewModel(mkState())
    expect(view.kind).toBe('checking')
    expect(view.labelKey).toBe('header.checking')
    expect(view.actionsEnabled).toBe(false)
  })

  it('no-repository 错误 → 无仓库空态 [清单 54]', () => {
    const view = headerViewModel(mkState({
      statusError: { code: 'git/no-repository', message: 'not a repo' },
      repo: { available: false, root: null, checking: false },
    }))
    expect(view.kind).toBe('no-repo')
    expect(view.labelKey).toBe('header.noRepo')
    expect(view.actionsEnabled).toBe(false)
  })

  it('可重试错误（gateway/service-unavailable）→ 保持检查态', () => {
    const view = headerViewModel(mkState({
      statusError: { code: 'gateway/service-unavailable', message: 'not ready' },
    }))
    expect(view.kind).toBe('checking')
  })

  it('宿主协议失配（client/host-outdated）→ 明确标签且动作禁用（不是永久「检查中」）', () => {
    const view = headerViewModel(mkState({
      statusError: { code: HOST_PROTOCOL_MISMATCH_CODE, message: 'args fields do not match' },
    }))
    expect(view.kind).toBe('checking')
    expect(view.labelKey).toBe('header.hostOutdated')
    expect(view.actionsEnabled).toBe(false)
  })

  it('0.5.0 两个 scope 域码与 no-repository 同口径（error-map.UNAVAILABLE_CODES 唯一权威）', () => {
    // scope-unavailable：会话/目录不可解析（归档会话、子代理无目录）⇒ 无仓库空态，而非永驻检查中。
    const unavailable = headerViewModel(mkState({
      statusError: { code: 'git/scope-unavailable', message: 'gone', details: { sessionId: 'sess-1' } },
      repo: { available: false, root: null, checking: false },
    }))
    expect(unavailable.kind).toBe('no-repo')
    // UI 批次 B：标签按码分声——与错误条文案同口径（不再说成「不是 git 仓库」）。
    expect(unavailable.labelKey).toBe('header.scopeUnavailable')
    expect(unavailable.actionsEnabled).toBe(false)
    // session-workspace-unresolved：0.5.0 只剩 override 失效一种来源——同列不可用类。
    const unresolved = headerViewModel(mkState({
      statusError: { code: 'git/session-workspace-unresolved', message: 'override gone' },
    }))
    expect(unresolved.kind).toBe('no-repo')
    expect(unresolved.labelKey).toBe('header.overrideInvalid')
    // 不在不可用类的域码（如流上的瞬时失败）仍按检查态——判据不按 'git/' 前缀一刀切。
    expect(headerViewModel(mkState({ statusError: { code: 'git/timeout', message: 'slow' } })).kind).toBe('checking')
    expect(headerViewModel(mkState({ statusError: { code: 'git/scope-required', message: 'ambiguous' } })).kind).toBe('checking')
  })

  it('普通分支 → header.branch {name} + 角标 [清单 47]', () => {
    const view = headerViewModel(mkState({
      status: mkSnapshot({
        clean: false,
        unstaged: [change('a.ts')],
      }),
    }))
    expect(view.kind).toBe('branch')
    expect(view.labelKey).toBe('header.branch')
    expect(view.params).toEqual({ name: 'main' })
    expect(view.badge).toBe(1)
    expect(view.clean).toBe(false)
    expect(view.actionsEnabled).toBe(true)
  })

  it('detached → header.detached {oid=短 oid} [清单 65]', () => {
    const view = headerViewModel(mkState({
      status: mkSnapshot({ branch: { name: null, oid: 'b'.repeat(40), abbrevOid: 'bbbbbbb', upstream: null, ahead: null, behind: null, detached: true, unborn: false } }),
    }))
    expect(view.kind).toBe('detached')
    expect(view.labelKey).toBe('header.detached')
    expect(view.params).toEqual({ oid: 'bbbbbbb' })
  })

  it('unborn → header.unborn，动作仍可用（首提交路径）[清单 64]', () => {
    const view = headerViewModel(mkState({
      status: mkSnapshot({
        branch: { name: 'main', oid: null, abbrevOid: null, upstream: null, ahead: null, behind: null, detached: false, unborn: true },
        untracked: [change('c.ts')],
        clean: false,
      }),
    }))
    expect(view.kind).toBe('unborn')
    expect(view.labelKey).toBe('header.unborn')
    expect(view.actionsEnabled).toBe(true)
    expect(view.badge).toBe(1)
  })
})

describe('headerMenuItems — V2 批次一菜单模型（同步占位转真 + 管理面扩行）', () => {
  it('仓库可用时：v1 的 sync 占位消失，推送/拉取/获取三真行 + 管理面扩行 + 批次二两新行 + 批次四创建 PR 行 + V3 批次二 merge/rebase 两行全部可点', () => {
    const view = headerViewModel(mkState({ status: mkSnapshot() }))
    const items = headerMenuItems(view)
    expect(items.map((item) => item.id)).toEqual([
      'open-changes', 'open-graph', 'commit', 'commit-push',
      'push', 'pull', 'fetch',
      'branches', 'branch-compare', 'branch-reset', 'branch-merge', 'branch-rebase',
      'branch-create', 'tag-create', 'worktree',
      'pr-create', 'branch-delete',
    ])
    expect(items.every((item) => item.enabled)).toBe(true)
    expect(items.map((item) => item.id as string)).not.toContain('sync')
    expect(items.find((item) => item.id === 'commit')?.labelKey).toBe('menu.commit')
    expect(items.find((item) => item.id === 'commit-push')?.labelKey).toBe('menu.commitPush')
    expect(items.find((item) => item.id === 'push')?.labelKey).toBe('menu.push')
    expect(items.find((item) => item.id === 'fetch')?.labelKey).toBe('menu.fetch')
    expect(items.find((item) => item.id === 'worktree')?.labelKey).toBe('menu.worktree')
    expect(items.find((item) => item.id === 'pr-create')?.labelKey).toBe('menu.prCreate')
  })

  it('无仓库态：整菜单收敛为单行「初始化 Git 仓库…」（[8] 空态引导 header 半——可点）', () => {
    const view = headerViewModel(mkState({
      statusError: { code: 'git/no-repository', message: 'x' },
      repo: { available: false, root: null, checking: false },
    }))
    const items = headerMenuItems(view)
    expect(items.map((item) => item.id)).toEqual(['init-repo'])
    expect(items[0]?.labelKey).toBe('menu.initRepo')
    expect(items.every((item) => item.enabled)).toBe(true)
  })

  it('检查中态：保持完整菜单且全部禁用（v1 [清单 54] 行为不回归）', () => {
    const view = headerViewModel(mkState())
    const items = headerMenuItems(view)
    expect(items.map((item) => item.id)).not.toContain('init-repo')
    expect(items.every((item) => !item.enabled)).toBe(true)
  })
})

describe('branchSubmenuEntries — 分支子菜单渲染模型（plan §3.6）', () => {
  it('逐本地分支一行；当前分支标 current（组件渲染 ✓ 前缀——原语子菜单无 selected 面）', () => {
    const entries = branchSubmenuEntries({
      branches: [{ shortName: 'main' }, { shortName: 'feature/a' }, { shortName: 'dev' }],
      headName: 'feature/a',
      detached: false,
      abbrevOid: 'ccccccc',
    })
    expect(entries.map((entry) => entry.id)).toEqual([
      'branch-switch:main', 'branch-switch:feature/a', 'branch-switch:dev',
    ])
    expect(entries.map((entry) => entry.current)).toEqual([false, true, false])
    expect(entries.every((entry) => !entry.disabled)).toBe(true)
    expect(entries.every((entry) => entry.labelKey === undefined)).toBe(true)
  })

  it('detached：前置禁用信息行（header.detached {oid=短 oid}——detached 显短 oid）', () => {
    const entries = branchSubmenuEntries({
      branches: [{ shortName: 'main' }],
      headName: null,
      detached: true,
      abbrevOid: 'ddddddd',
    })
    expect(entries).toHaveLength(2)
    expect(entries[0]).toMatchObject({
      id: 'branch-head',
      labelKey: 'header.detached',
      params: { oid: 'ddddddd' },
      disabled: true,
      current: false,
    })
    expect(entries[1]).toMatchObject({ id: 'branch-switch:main', current: false })
  })

  it('detached 而短 oid 缺席（oid null）⇒ 无信息行，仅分支行', () => {
    const entries = branchSubmenuEntries({
      branches: [{ shortName: 'main' }],
      headName: null,
      detached: true,
      abbrevOid: null,
    })
    expect(entries.map((entry) => entry.id)).toEqual(['branch-switch:main'])
  })

  it('空分支清单（unborn）⇒ 空数组（无 detached 行、无分支行）', () => {
    const entries = branchSubmenuEntries({
      branches: [],
      headName: null,
      detached: false,
      abbrevOid: null,
    })
    expect(entries).toEqual([])
  })

  it('V2 批次四（[69]）：prNumbers 在场时关联分支行带 prNumber（无关联分支缺省——不占位）', () => {
    const entries = branchSubmenuEntries({
      branches: [{ shortName: 'main' }, { shortName: 'feature/a' }, { shortName: 'dev' }],
      headName: 'main',
      detached: false,
      abbrevOid: null,
      prNumbers: { main: 12, dev: null },
    })
    expect(entries.find((entry) => entry.id === 'branch-switch:main')?.prNumber).toBe(12)
    // feature/a 不在 prNumbers、dev 的查询结果为 null——两行都不带 prNumber 字段。
    expect(entries.find((entry) => entry.id === 'branch-switch:feature/a')?.prNumber).toBeUndefined()
    expect(entries.find((entry) => entry.id === 'branch-switch:dev')?.prNumber).toBeUndefined()
  })

  it('prNumbers 缺席（旧装配/pr 面缺席）⇒ 全部行无 prNumber 字段', () => {
    const entries = branchSubmenuEntries({
      branches: [{ shortName: 'main' }],
      headName: 'main',
      detached: false,
      abbrevOid: null,
    })
    expect(entries[0]?.prNumber).toBeUndefined()
  })
})

describe('branchDeleteEntries — 删除分支子菜单（当前分支除外）', () => {
  it('当前分支不进清单（git 拒删当前分支——UI 前置排除），其余逐行可点', () => {
    const entries = branchDeleteEntries({
      branches: [{ shortName: 'main' }, { shortName: 'feature/a' }],
      headName: 'main',
    })
    expect(entries.map((entry) => entry.id)).toEqual(['branch-delete:feature/a'])
    expect(entries.every((entry) => !entry.disabled)).toBe(true)
  })

  it('detached（无当前分支）⇒ 全部分支可删；唯一分支即当前 ⇒ 空清单（行整行禁用由装配半承担）', () => {
    expect(branchDeleteEntries({ branches: [{ shortName: 'a' }, { shortName: 'b' }], headName: null })
      .map((entry) => entry.id)).toEqual(['branch-delete:a', 'branch-delete:b'])
    expect(branchDeleteEntries({ branches: [{ shortName: 'main' }], headName: 'main' })).toEqual([])
  })
})

describe('branchCompareEntries — 「与当前分支比较」子菜单（V2 批次二 [36]）', () => {
  it('非当前分支逐行（compare 半 = 当前分支，base 从清单选）；id 前缀 branch-compare:', () => {
    const entries = branchCompareEntries({
      branches: [{ shortName: 'main' }, { shortName: 'feature/a' }],
      headName: 'main',
    })
    expect(entries.map((entry) => entry.id)).toEqual(['branch-compare:feature/a'])
    expect(entries.every((entry) => !entry.disabled)).toBe(true)
  })

  it('detached/unborn（无当前分支）⇒ 空清单（整行禁用由装配半承担——compareEntryEnabled 同口径）', () => {
    expect(branchCompareEntries({ branches: [{ shortName: 'main' }], headName: null })).toEqual([])
  })
})

describe('branchResetEntries — reset 目标子菜单（V2 批次二 [37]）', () => {
  it('非当前分支逐行（重置到自己无意义——当前分支除外）；id 前缀 branch-reset:', () => {
    const entries = branchResetEntries({
      branches: [{ shortName: 'main' }, { shortName: 'dev' }, { shortName: 'feature/a' }],
      headName: 'dev',
    })
    expect(entries.map((entry) => entry.id)).toEqual(['branch-reset:main', 'branch-reset:feature/a'])
    expect(entries.every((entry) => !entry.disabled)).toBe(true)
  })

  it('detached/unborn（无当前分支）⇒ 空清单（重置当前分支的语义需要分支在场）', () => {
    expect(branchResetEntries({ branches: [{ shortName: 'main' }], headName: null })).toEqual([])
  })
})

describe('confirmButtonEnabled — C5 danger 确认闸', () => {
  it('normal 恒可确认；danger 必须勾选', () => {
    expect(confirmButtonEnabled('normal', false)).toBe(true)
    expect(confirmButtonEnabled('normal', true)).toBe(true)
    expect(confirmButtonEnabled('danger', false)).toBe(false)
    expect(confirmButtonEnabled('danger', true)).toBe(true)
  })
})

describe('repoBindingView — 0.4.1 仓库绑定视图（计划 v3 §3.8/D6）', () => {
  const initial: GitStatusSourceState = {
    repo: { available: false, root: null, checking: true },
    status: null,
    statusError: null,
    revision: 0,
    streaming: false,
  }

  it('status 未就绪 ⇒ repoRoot null（整条缺席——消费方不渲染绑定条）', () => {
    const view = repoBindingView(initial, 'sess-abcdef12')
    expect(view.repoRoot).toBeNull()
    expect(view.repoRootShort).toBe('')
    expect(view.sessionToken).toBe('sess-abc')
    expect(view.fixed).toBe(false)
  })

  it('status 就绪 ⇒ repoRoot 透传 + 会话短码（id 前 8 位）+ workspaceOverride 钉死态', () => {
    const view = repoBindingView({ ...initial, status: mkSnapshot({ repoRoot: 'D:/repo', workspaceOverride: true }) }, 'sess-abcdef12')
    expect(view.repoRoot).toBe('D:/repo')
    expect(view.repoRootShort).toBe('D:/repo')
    expect(view.sessionToken).toBe('sess-abc')
    expect(view.fixed).toBe(true)
  })

  it('长路径保尾截断（… + 尾部——路径尾段信息量最大；REPO_BINDING_PATH_MAX 封顶）', () => {
    const longRoot = 'D:/' + 'deep/'.repeat(20) + 'repo-tail'
    const view = repoBindingView({ ...initial, status: mkSnapshot({ repoRoot: longRoot }) }, 'sess-abcdef12')
    expect(view.repoRootShort.startsWith('…')).toBe(true)
    expect(view.repoRootShort.endsWith('repo-tail')).toBe(true)
    expect(view.repoRootShort.length).toBeLessThanOrEqual(57) // … + 56
    expect(view.fixed).toBe(false)
  })
})

// ── 0.5.0 会话域地址（提交序列 7；计划 v3 §3.7 / §7.2「会话域地址」）──────────────────
// 地址铸造/严格解析/canOpen 认领是纯函数（addresses.ts）——tab 路由的全部决策面在此，
// 不依赖框架；「同地址幂等、不同 Session 各自一个 tab」由 tab-registry 的 contentId
// 语义承接（addresses.ts 头注实读），这里只钉地址本身的形状空间。

describe('0.5.0 — 会话域地址：铸造（gitChangesAddress / gitGraphAddress）', () => {
  it('形状 = 前缀 + encodeURIComponent(sessionId) 单段；两会话地址必不同', () => {
    expect(gitChangesAddress('sess-A')).toBe('dsh-resource://git-changes/session/sess-A')
    expect(gitGraphAddress('sess-A')).toBe('dsh-resource://dsh-plugin.git/graph/sess-A')
    expect(gitGraphAddress('sess-A')).not.toBe(gitGraphAddress('sess-B'))
    expect(gitChangesAddress('sess-A')).not.toBe(gitChangesAddress('sess-B'))
    // 新铸造的图地址带会话尾段，与 0.4.x 的旧静态地址形状不相交。
    expect(gitGraphAddress('sess-A')).not.toBe(GIT_GRAPH_ADDRESS)
    expect(GIT_GRAPH_ADDRESS).toBe('dsh-resource://dsh-plugin.git/graph')
  })

  it('特殊字符的会话 id 经 percent 编码成单段（斜杠/问号/井号/空格/中文/百分号），解码往返一致', () => {
    const odd = 'a/b?c#d e%中文'
    for (const mint of [gitChangesAddress, gitGraphAddress]) {
      const address = mint(odd)
      // 尾段（最后一个 '/' 之后）恰一段：编码后 id 内的斜杠不再裸露。
      const tail = address.slice(address.lastIndexOf('/') + 1)
      expect(tail.includes('/')).toBe(false)
      expect(decodeURIComponent(tail)).toBe(odd)
    }
    expect(parseGitChangesAddress(gitChangesAddress(odd))?.sessionId).toBe(odd)
    expect(parseGitGraphAddress(gitGraphAddress(odd))?.sessionId).toBe(odd)
  })
})

describe('0.5.0 — 会话域地址：严格解析（parseGitChangesAddress / parseGitGraphAddress）', () => {
  it('合法地址 → 会话坐标；往返一致', () => {
    expect(parseGitChangesAddress('dsh-resource://git-changes/session/sess-A')).toEqual({ sessionId: 'sess-A' })
    expect(parseGitGraphAddress('dsh-resource://dsh-plugin.git/graph/sess-A')).toEqual({ sessionId: 'sess-A' })
    expect(parseGitGraphAddress(gitGraphAddress('x%2Fy'))).toEqual({ sessionId: 'x%2Fy' }) // '%' 自身被编码，解码只还原一次
  })

  it('本插件铸造之外的形状一律 undefined：异主机 / 异前缀 / 空段 / 多段 / 坏 percent 序列 / 前缀超集字符串', () => {
    for (const address of [
      'https://example.com/git-changes/session/sess-A', // 异主机
      'dsh-resource://dsh-plugin.git/graph/sess-A', // 图地址不是变更地址
      'dsh-resource://git-changes/session/', // 空段
      'dsh-resource://git-changes/session/a/b', // 多段
      'dsh-resource://git-changes/session/%E0%A4%A', // 坏 percent 序列
      'dsh-resource://git-changes/sessionx/sess-A', // 前缀的超集字符串不算命中
    ]) {
      expect(parseGitChangesAddress(address), address).toBeUndefined()
    }
    for (const address of [
      'dsh-resource://dsh-plugin.git/graph', // 旧静态地址无尾段（canOpen 单独认领，不在此列）
      'dsh-resource://dsh-plugin.git/graph/', // 空段
      'dsh-resource://dsh-plugin.git/graph/a/b', // 多段
      'dsh-resource://dsh-plugin.git/graph/%ZZ', // 坏 percent 序列
      'dsh-resource://dsh-plugin.git/graphx/sess-A', // 前缀超集
      'dsh-resource://git-changes/session/sess-A', // 变更地址不是图地址
    ]) {
      expect(parseGitGraphAddress(address), address).toBeUndefined()
    }
  })
})

describe('0.5.0 — canOpen 认领谓词（tab 定义 canOpen；patterns 初筛后的严格判定）', () => {
  it('变更审查：只认严格解析通过的会话域地址', () => {
    expect(canOpenChangesAddress(gitChangesAddress('sess-A'))).toBe(true)
    expect(canOpenChangesAddress('dsh-resource://git-changes/session/')).toBe(false)
    expect(canOpenChangesAddress('dsh-resource://git-changes/session/a/b')).toBe(false)
    expect(canOpenChangesAddress('dsh-resource://git-changes/sess-A')).toBe(false) // 缺 session 段
    expect(canOpenChangesAddress(GIT_GRAPH_ADDRESS)).toBe(false)
  })

  it('提交图：认会话域地址，也认 0.4.x 旧静态地址（R5：保留一版只读兼容）', () => {
    expect(canOpenGraphAddress(gitGraphAddress('sess-A'))).toBe(true)
    expect(canOpenGraphAddress(GIT_GRAPH_ADDRESS)).toBe(true) // 旧链接/收藏仍可打开
    // 旧静态地址的「近似形」不认领：尾斜杠 = 空段，不是合法形状。
    expect(canOpenGraphAddress(`${GIT_GRAPH_ADDRESS}/`)).toBe(false)
    expect(canOpenGraphAddress('dsh-resource://dsh-plugin.git/graphx')).toBe(false)
    expect(canOpenGraphAddress('dsh-resource://dsh-plugin.git/')).toBe(false)
    // 旧静态地址不是会话域地址：解析不出会话坐标（tab body 的会话来自 inject 首参）。
    expect(parseGitGraphAddress(GIT_GRAPH_ADDRESS)).toBeUndefined()
  })

  it('patterns 与 canOpen 的分工：patterns 宽匹配（`dsh-plugin.git/**`）放进来的同主机其他路径被 canOpen 拒绝', () => {
    // 同主机的其他路径会通过 patterns 初筛，必须由 canOpen 严格拒绝——
    // 否则本插件会认领不属于自己的地址。
    expect(canOpenGraphAddress('dsh-resource://dsh-plugin.git/compare')).toBe(false)
    expect(canOpenGraphAddress('dsh-resource://dsh-plugin.git/')).toBe(false)
    expect(canOpenGraphAddress('dsh-resource://dsh-plugin.git/graph/sess-A/extra')).toBe(false)
  })
})
