/**
 * M10 loader-composition 测试（④-K 提交对话框模块 ask §③；spec §6 第 11 行「装载冒烟」
 * 的进程内组合半——真宿主往返在 scripts/verify-load.mjs M11）。
 *
 * **模块表三方对账，断言无未加载行**（composition table = 提交链路的装载面）：
 *   1. host `REMOTE_METHODS`（src/index.ts 源面权威）——16 个 @Remote 方法；
 *   2. typert-generator 生成产物 `dsh-gitkit/remote` 的 `methods` 键——生成描述符；
 *   3. client `GIT_NAMESPACE_METHODS` + `createGitRpcClient()` 产物的函数键——client 面。
 * 三层键集必须两两相等：host 声明了而生成产物没有 = 生成器漏行；生成产物有而 client
 * 面没有 = client 落后（调用在方法缺席处 TypeError）；多出的行 = 幽灵面。
 *
 * 另断言提交链路 UI 桩已全部接线（无未加载桩行）：装配面不再有 ④-K 之前的
 * openCommitDialog no-op 占位，两个拉起方（header 菜单 / 变更面板底部按钮）引用
 * GitCommitDialog，快捷键 aria-keyshortcuts 四组锚在位（ask §②）。
 *
 * 位置注记：放在 packages/host/tests/client（单包合并后 client 半与 host 同包；
 * 包编译面把 `dsh-gitkit/remote`、`dsh-gitkit/types` 解析为同包 self-reference，根 tsconfig
 * 无 paths 表，locales.ts 的 declare module 增补也只在包程序内合法——包级组合测试是对账层
 * 的自然归属）。
 *
 * **0.5.0 会话级改造**（提交序列 7；计划 v3 §7.2「三方法表 + scope 首参；错误码常量」）：
 * 三方对账升到 scope 面——host 50 个 scope 方法 ⇄ 生成描述符 lookup 首参方法集（三元组
 * `gitRepoScope` / `gitRepoScopeId` / `gitRepoScope`）⇄ client `GIT_SCOPE_METHODS`；豁免六
 * 方法 ⇄ `GIT_SCOPE_EXEMPT_METHODS`。实参表整体加 sessionId 首参；装配文本断言改为会话池
 * 形态（动作面由 session-pool 铸造，apply 顶层零根级 store）。
 */

import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import gitRemote from 'dsh-gitkit/remote'
import type { TypertClientRemote } from '@deepseek-ai/dsh-typert-protocol'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import {
  GATEWAY_UNAVAILABLE, GIT_NAMESPACE_METHODS, GIT_SCOPE_EXEMPT_METHODS, GIT_SCOPE_METHODS,
  createGitRpcClient,
} from '../../src/client/remote/mount.ts'
import { ERROR_MAP, GATEWAY_MAP, REFRESH_HINT_CODES, UNAVAILABLE_CODES, errorMapEntry } from '../../src/client/error-map.ts'
import { headerMenuItems, headerViewModel } from '../../src/client/ui-model.ts'
import {
  ROW_ACTION_DANGER_SEPARATOR_ID, buildRowActionEntries, changeRowActionItems,
  conflictRowActionItems, stashRowActionItems,
} from '../../src/client/components/RowActionsMenu.tsx'
import type { GitStatusSourceState } from '../../src/client/store/git-status-source.ts'
import type { GitStatusSnapshot } from 'dsh-gitkit/types'
import { zhT } from './support.ts'

import type { GitRemoteContext } from '../../src/client/remote/mount.ts'

// UI 批次 D · WS-B：RowActionsMenu 运行期只从 ui-primitives 取 Menu（桩提供 anchor），
// MenuItem/MenuEntry 为 type-only 导入；菜单内容断言走纯函数（见文末 describe）。
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => (await import('./support.ts')).uiPrimitivesStub())

/**
 * 假 Context（生产读法）：命名空间经 `ctx.get('remote.git')` 领取——`ctx.remote.git`
 * 在真宿主会被 Service 的 traceable 代理改写成受 inject 守卫的访问（见 mount.ts 注记）。
 * 本文件的假体仍把命名空间平铺在 remote 上，只作取值的便捷源。
 */
function fakeGitContext(remote: TypertClientRemote & { git?: unknown }): GitRemoteContext {
  return { remote, get: (name: string) => (name === 'remote.git' ? remote.git as unknown as Record<string, unknown> | undefined : undefined) }
}

// 本文件位于 packages/host/tests/client/ —— 向上四级到仓库根。
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const clientSrc = (rel: string): string => path.join(repoRoot, 'packages', 'host', 'src', 'client', rel)

async function readText(abs: string): Promise<string> {
  // 源码锚断言按 LF 字面量书写；CI 的 windows-latest checkout 会给出 CRLF（仓库无 .gitattributes），
  // 这里统一归一化，使断言只关心代码结构而不关心行尾。
  const text = await readFile(abs, 'utf8')
  return text.replace(/\r\n/g, '\n')
}

/** host src/index.ts 的 REMOTE_METHODS 字面量解析（源面权威——不依赖构建产物）。 */
async function remoteMethodsOfSource(): Promise<string[]> {
  const source = await readText(path.join(repoRoot, 'packages', 'host', 'src', 'index.ts'))
  const match = source.match(/export const REMOTE_METHODS = \[([^\]]+)\] as const/)
  expect(match, 'host src/index.ts must declare REMOTE_METHODS as a const array').not.toBeNull()
  return (match![1] ?? '').split(',').map((item) => item.trim().replaceAll("'", '')).filter((item) => item.length > 0)
}

describe('M10 模块表三方对账（host REMOTE_METHODS ⇄ 生成描述符 ⇄ client 面）', () => {
  it('生成产物 methods 键 = host REMOTE_METHODS（无未生成的行）', async () => {
    const declared = await remoteMethodsOfSource()
    const generated = Object.keys(gitRemote.methods).map((key) => key.replace(/^git\//, '')).sort()
    expect(declared.sort()).toEqual(generated)
    expect(declared.length).toBeGreaterThan(0)
  })

  it('client GIT_NAMESPACE_METHODS = host REMOTE_METHODS（无缺面的行）', async () => {
    const declared = (await remoteMethodsOfSource()).sort()
    expect([...GIT_NAMESPACE_METHODS].sort()).toEqual(declared)
  })

  it('createGitRpcClient 产物的函数键 = GIT_NAMESPACE_METHODS（无幽灵面行）', () => {
    const ready = Promise.resolve()
    const git = Object.fromEntries(GIT_NAMESPACE_METHODS.map((name) => [name, async () => ({ ok: true, value: {} })]))
    const remote = { $mount: async () => async () => {}, git } as unknown as TypertClientRemote
    const rpc = createGitRpcClient(fakeGitContext(remote), ready)
    const produced = Object.keys(rpc)
      .filter((key) => typeof (rpc as unknown as Record<string, unknown>)[key] === 'function')
      .sort()
    expect(produced).toEqual([...GIT_NAMESPACE_METHODS].sort())
  })

  it('生成描述符的 package 字段 = dsh-gitkit（装载身份；spec 面是运行期形状，类型面只有 methods）', () => {
    const spec = (gitRemote as unknown as { spec: { package: string; methods: Record<string, unknown> } }).spec
    expect(spec.package).toBe('dsh-gitkit')
    expect(Object.keys(spec.methods).every((key) => key.startsWith('git/'))).toBe(true)
  })
})

// =====================================================================
// 0.5.0 scope 首参三方对账 + 错误码常量（计划 v3 §7.2）。生成描述符的 lookup 首参
// 是 wire 面权威：client 面的 sessionId 首参方法清单（GIT_SCOPE_METHODS）必须与它
// 逐名相等——多一个 = client 对豁免方法多传了 scope（host 端参数错位）；少一个 =
// 漏传 scope（host 端 lookup 解析不到，git/scope-required 歧义硬拒）。
// =====================================================================

/** 生成描述符的最小结构投影（只读 parameters 首参——三方对账面）。 */
interface DescriptorShape { parameters?: Array<Record<string, unknown>> }

const descriptors = gitRemote.methods as unknown as Record<string, DescriptorShape>

/** 描述符带 lookup 首参（source:'lookup'）的方法名（去 'git/' 前缀，升序）。 */
function lookupFirstMethods(): string[] {
  return Object.entries(descriptors)
    .filter(([, descriptor]) => descriptor.parameters?.[0]?.source === 'lookup')
    .map(([key]) => key.replace(/^git\//, ''))
    .sort()
}

describe('0.5.0 scope 首参三方对账（host REMOTE_METHODS ⇄ 描述符 lookup 首参 ⇄ client 面）', () => {
  it('描述符 lookup 首参方法集 = GIT_SCOPE_METHODS（50）；其余清单方法 = GIT_SCOPE_EXEMPT_METHODS（6）', async () => {
    const declared = (await remoteMethodsOfSource()).sort()
    const lookupFirst = lookupFirstMethods()
    // 账面：50 + 6 = 56 = host REMOTE_METHODS 全长（两表互斥、并集 = 全集）。
    expect(lookupFirst).toEqual([...GIT_SCOPE_METHODS].sort())
    expect(declared.filter((name) => !lookupFirst.includes(name))).toEqual([...GIT_SCOPE_EXEMPT_METHODS].sort())
    expect(GIT_SCOPE_METHODS).toHaveLength(50)
    expect(GIT_SCOPE_EXEMPT_METHODS).toHaveLength(6)
    for (const name of GIT_SCOPE_EXEMPT_METHODS) expect(GIT_SCOPE_METHODS).not.toContain(name)
  })

  it('lookup 首参三元组逐方法钉死：name=gitRepoScope / wire=gitRepoScopeId / lookup=gitRepoScope（计划 v3 §3.2 S1 结论的 symbol 值）', () => {
    for (const name of GIT_SCOPE_METHODS) {
      const first = descriptors[`git/${name}`]?.parameters?.[0]
      expect(first?.name, `${name} 的 lookup 首参 name`).toBe('gitRepoScope')
      expect(first?.wire, `${name} 的 lookup 首参 wire`).toBe('gitRepoScopeId')
      expect(first?.source, `${name} 的 lookup 首参 source`).toBe('lookup')
      expect(first?.lookup, `${name} 的 lookup 首参 lookup`).toBe('gitRepoScope')
    }
  })

  it('豁免六方法的描述符全无 lookup 参数（首参豁免 = wire 面不出现 gitRepoScope）', () => {
    for (const name of GIT_SCOPE_EXEMPT_METHODS) {
      const parameters = descriptors[`git/${name}`]?.parameters ?? []
      expect(parameters.some((parameter) => parameter.source === 'lookup'), `${name} 不得有 lookup 参数`).toBe(false)
      expect(parameters.some((parameter) => parameter.wire === 'gitRepoScopeId'), `${name} 不得有 gitRepoScopeId`).toBe(false)
    }
  })

  it('错误码常量：GATEWAY_MAP 含 REFRESH_HINT_CODES 四码（统一 refresh.hint + reload 动作）；ERROR_MAP 含两个 scope 域码（scope-unavailable 可重试）', () => {
    expect([...REFRESH_HINT_CODES]).toEqual([
      'gateway/arguments-invalid', 'gateway/lookup-unavailable', 'gateway/lookup-not-found', 'gateway/provider-mismatch',
    ])
    for (const code of REFRESH_HINT_CODES) {
      expect(GATEWAY_MAP[code], `${code} → 刷新提示`).toEqual({ key: 'refresh.hint', actions: ['reload'] })
      expect(errorMapEntry(code)).toEqual({ key: 'refresh.hint', actions: ['reload'] })
    }
    // 既有 gateway 保留码的条目不变（service-unavailable 可重试）。
    expect(GATEWAY_MAP['gateway/service-unavailable']).toEqual({ key: 'error.gateway-service-unavailable', actions: ['retry'] })
    // scope 两域码在 ERROR_MAP（Record 穷尽由编译面保证；这里钉运行期条目）。
    expect(errorMapEntry('git/scope-required')?.key).toBe('error.scope-required')
    expect(errorMapEntry('git/scope-unavailable')).toEqual({
      key: 'error.scope-unavailable', params: expect.any(Function), actions: ['retry'],
      // UI 批次 B：details 缺席时主文案换无插位的替代键。
      altKey: { key: 'error.scope-unavailable.none', when: expect.any(Function) },
    })
    expect(Object.keys(ERROR_MAP)).toEqual(expect.arrayContaining(['git/scope-required', 'git/scope-unavailable']))
    // 不可用类域码三码同列（状态源投影 / header 视图模型 / 变更面板同一口径）。
    expect([...UNAVAILABLE_CODES]).toEqual(['git/no-repository', 'git/session-workspace-unresolved', 'git/scope-unavailable'])
    // 域码与 gateway 码分表（互不越界——errorMapEntry 按 'git/' 前缀路由）。
    for (const code of REFRESH_HINT_CODES) expect(ERROR_MAP as Record<string, unknown>).not.toHaveProperty(code)
    expect(GATEWAY_MAP as Record<string, unknown>).not.toHaveProperty('git/scope-unavailable')
  })
})

// =====================================================================
// 单包合并身份守卫（docs/single-package-merge.workflow.yaml）：client 半并入
// dsh-gitkit 后，client bundle 的注册 id 必须等于包名（client-modules
// manifest.ts：entry id 即包名；bundle 以该 id 经 window.__ModuleLoader__.load
// 注册）。旧包身份若残留在源码树或构建脚本里，boot 图将找不到可注册的 entry。
// =====================================================================

/** client 源码树下的全部 ts/tsx/css 文件（相对 client 根的 POSIX 路径）。 */
async function clientSourceFiles(dir = clientSrc('.')): Promise<string[]> {
  const out: string[] = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await clientSourceFiles(full)))
    else if (/\.(?:ts|tsx|css)$/u.test(entry.name)) out.push(full)
  }
  return out
}

describe('单包合并身份（client bundle id = 包名 dsh-gitkit；源码树零旧包身份）', () => {
  it('scripts/build-client.mjs 的 PACKAGE_ID = dsh-gitkit（entry id 即包名）', async () => {
    const build = await readText(path.join(repoRoot, 'scripts', 'build-client.mjs'))
    expect(build).toContain("const PACKAGE_ID = 'dsh-gitkit'")
    expect(build).toContain("const HOST_ENTRY_ID = 'dsh-plugin-git'")
    // 旧包身份只允许作为“拦截名单”出现：两个 RETIRED 常量的定义行与注释。
    // 剔除这些行后再出现旧包名 = 构建脚本仍在引用退役目录/包（路径、依赖规格、检查块）。
    const retiredGuard = /^\s*(?:const RETIRED_\w+ = |\/\/)/u
    const offending = build.split(/\r?\n/u).filter((line, index) =>
      index > 0 && !retiredGuard.test(line) && /dsh-gitkit-ui|dsh-gitkit-bundle|dsh-plugin-client-ui-git/u.test(line))
    expect(offending).toEqual([])
    expect(build).toContain("RETIRED_PACKAGE_DIRS = ['packages/client-ui', 'git-bundle']")
  })

  it('client 源码树不残留 dsh-gitkit-ui / dsh-plugin-client-ui-git', async () => {
    const files = await clientSourceFiles()
    expect(files.length).toBeGreaterThan(20) // 扫描面有效性
    for (const file of files) {
      const source = await readText(file)
      expect(source, path.relative(repoRoot, file)).not.toMatch(/dsh-gitkit-ui|dsh-plugin-client-ui-git/u)
    }
  })
})

describe('M10 提交链路 UI 桩接线（无未加载桩行，ask ①/②）', () => {
  it('装配面：提交对话框动作面接线进会话池条目（createCommitDialogFace 持本会话 sessionId），openCommitDialog no-op 占位已移除', async () => {
    const assembly = await readText(clientSrc('index.ts'))
    const pool = await readText(clientSrc('session-pool.ts'))
    // 0.5.0：动作面不再在 apply 顶层铸单例——由会话池 acquire 时按 sessionId 铸造
    // （index.ts 持池、session-pool.ts 持铸造）。
    expect(assembly).toContain('createSessionPool(rpc,')
    expect(pool).toContain('commitDialog: createCommitDialogFace(rpc, sessionId)')
    expect(assembly).not.toContain('占位：GitCommitDialog')
    expect(assembly).not.toContain('openCommitDialog')
    expect(pool).not.toContain('openCommitDialog')
  })

  it('apply 顶层零根级 store（计划 v3 §3.7：六个 store 全部每会话实例化，会话池是唯一铸造点）', async () => {
    const assembly = await readText(clientSrc('index.ts'))
    for (const factory of [
      'createGitStatusSource(', 'createGitChangesStore(', 'createGitGraphStore(',
      'createGitCompareStore(', 'createGitBlameStore(', 'createCheckpointStore(',
    ]) {
      expect(assembly, `index.ts 不得在顶层铸 ${factory}`).not.toContain(factory)
    }
    // 会话池是六个 store 与四个动作面的唯一铸造点。
    const pool = await readText(clientSrc('session-pool.ts'))
    for (const factory of [
      'createGitStatusSource(', 'createGitChangesStore(', 'createGitGraphStore(',
      'createGitCompareStore(', 'createGitBlameStore(', 'createCheckpointStore(',
    ]) {
      expect(pool, `session-pool.ts 必须铸 ${factory}`).toContain(factory)
    }
    // 「当前会话选择」设想已废：不存在 bindSession / selectSession 形态的会话切换面。
    expect(assembly).not.toContain('bindSession')
    expect(assembly).not.toContain('selectSession')
    expect(pool).not.toContain('bindSession')
    expect(pool).not.toContain('selectSession')
  })

  it('两个拉起方均引用 GitCommitDialog（header 菜单 / 变更面板底部按钮）', async () => {
    for (const component of ['components/GitHeaderButton.tsx', 'components/GitChangesTab.tsx']) {
      const source = await readText(clientSrc(component))
      expect(source, `${component} must render GitCommitDialog`).toContain('GitCommitDialog')
      expect(source, `${component} must hold the dialog open-intent state`).toContain('commitIntent')
    }
    const changesTab = await readText(clientSrc('components/GitChangesTab.tsx'))
    // 底部提交按钮不再恒禁用——0.5.0 迭代：由「已有状态快照」门控（错误且无快照时禁用，
    // 不再出现「错误条 + 可点提交」；此前由仓库可用性驱动）。
    expect(changesTab).toContain('disabled={!view.hasSnapshot}')
    expect(changesTab).not.toContain('data-git-changes-commit=\'\'\n          disabled\n')
  })

  it('快捷键 aria-keyshortcuts 四组锚在位（对话框 Ctrl/Cmd+Enter+Esc / 列表 Space Enter Delete / 图 ↑↓+Enter）', async () => {
    const dialog = await readText(clientSrc('components/GitCommitDialog.tsx'))
    expect(dialog).toContain("'Control+Enter Meta+Enter'")
    expect(dialog).toContain("aria-keyshortcuts='Escape'")
    expect(dialog).toContain('data-git-commit-dialog=')
    // 原 portal 自建实现已被原语 Modal 取代（初始聚焦锚 = 编辑器上的
    // data-modal-autofocus，Modal useModalLayer querySelector 消费）。
    expect(dialog).toContain('data-modal-autofocus')
    const card = await readText(clientSrc('components/ChangeCard.tsx'))
    expect(card).toContain("'Space Enter Delete'")
    expect(card).toContain("'Space Enter'")
    const graph = await readText(clientSrc('components/git-graph-tab.tsx'))
    expect(graph).toContain("'ArrowDown ArrowUp'")
    expect(graph).toContain("aria-keyshortcuts='Enter'")
  })

  it('命令面板/快捷键注册失败降级锚（批次四评审修复）：apply 内 register 包 try/catch + logger.warn，不穿出 effect', async () => {
    const assembly = await readText(clientSrc('index.ts'))
    // 宿主侧 register 可能 throw（commandUi 撞名 fail loud；shortcuts 保留键/白名单/
    // 重叠校验 registry.ts:88-97）——throw 穿出 ctx.effect = 插件 apply 失败。
    // 装配面必须经 registerPaletteEntry 降级（warn + 跳过该条，其余 UI 照常）。
    expect(assembly).toContain('registerPaletteEntry')
    const guardBody = assembly.slice(assembly.indexOf('registerPaletteEntry'), assembly.indexOf('command palette contributions'))
    expect(guardBody).toContain('try')
    expect(guardBody).toContain('catch')
    expect(guardBody).toContain('ctx.logger.warn')
  })

  it('会话池生命周期接线（计划 v3 §3.7/风险 R4）：connection/reset 逐条目 reset + 清意图；apply 清理 effect disposeAll', async () => {
    const assembly = await readText(clientSrc('index.ts'))
    // 锚真实注册行（文件头注释也提到 'connection/reset'——带 `, () => {` 的才是代码）。
    const start = assembly.indexOf("ctx.on('connection/reset', () => {")
    expect(start, 'index.ts 必须注册 connection/reset').toBeGreaterThan(-1)
    const resetBody = assembly.slice(start, assembly.indexOf('ctx.effect(', start))
    expect(resetBody).toContain('pool.resetAll()')
    expect(resetBody).toContain('graphIntent.consume()')
    expect(assembly).toContain('pool.disposeAll()')
    // mount 失败的恢复口：状态源开流失败钩子 → retryMount；失败投影广播到全部条目。
    expect(assembly).toContain('onOpenFailed: () => { void retryMount() }')
    expect(assembly).toContain('pool.projectAll(')
  })

  it('菜单行已加载：仓库可用时 v1 四动作可点、sync 占位已拆为推送/拉取/获取三真行 + 管理面扩行（V2 批次一）+ 创建 PR 行（批次四）', () => {
    const state: GitStatusSourceState = {
      repo: { available: true, root: 'D:/repo', checking: false },
      status: {
        repoRoot: 'D:/repo',
        generatedAt: '2026-11-01T00:00:00.000Z',
        branch: { name: 'main', oid: 'a'.repeat(40), abbrevOid: 'aaaaaaa', upstream: null, ahead: null, behind: null, detached: false, unborn: false },
        staged: [], unstaged: [], untracked: [], conflicted: [], clean: true, workspaceOverride: false,
      } satisfies GitStatusSnapshot,
      statusError: null,
      revision: 1,
      streaming: true,
    }
    const items = headerMenuItems(headerViewModel(state))
    expect(Object.fromEntries(items.map((item) => [item.id, { enabled: item.enabled }])))
      .toEqual({
        'open-changes': { enabled: true },
        'open-graph': { enabled: true },
        'commit': { enabled: true },
        'commit-push': { enabled: true },
        'push': { enabled: true },
        'pull': { enabled: true },
        'fetch': { enabled: true },
        'branches': { enabled: true },
        // V2 批次二：与当前分支比较（[36]）/ 重置当前分支（[37]）两新行。
        'branch-compare': { enabled: true },
        'branch-reset': { enabled: true },
        // V3 批次二：合并到当前分支（[28]）/ 变基到（[29]）两新行（v3-implementation-plan §4.6）。
        'branch-merge': { enabled: true },
        'branch-rebase': { enabled: true },
        'branch-create': { enabled: true },
        'tag-create': { enabled: true },
        'worktree': { enabled: true },
        // V2 批次四：创建 PR（[46]）。
        'pr-create': { enabled: true },
        'branch-delete': { enabled: true },
      })
  })

  it('菜单行已加载（V2 批次四 [8]）：无仓库态整菜单收敛为单行「初始化 Git 仓库…」（可点）', () => {
    const state: GitStatusSourceState = {
      repo: { available: false, root: null, checking: false },
      status: null,
      statusError: { code: 'git/no-repository', message: 'not a repo' },
      revision: 1,
      streaming: true,
    }
    const items = headerMenuItems(headerViewModel(state))
    expect(items.map((item) => item.id)).toEqual(['init-repo'])
    expect(items.every((item) => item.enabled)).toBe(true)
  })
})

// =====================================================================
// UI 批次 D · WS-B — 密集行文字动作收进 ⋯ 溢出菜单（D1b）。
// Menu 桩只渲染 anchor（菜单项在静态渲染中不可见）——菜单内容一律用纯函数
// （buildRowActionEntries / changeRowActionItems / stashRowActionItems /
// conflictRowActionItems）或源码锚断言，不靠 SSR。
// =====================================================================

/** 真词典 t（zh 权威；test-only 断言用）。 */
const menuT = zhT as unknown as TranslateNS<'git'>

describe('WS-B 行内溢出菜单 — 纯函数菜单内容 + 源码锚', () => {
  it('changeRowActionItems：取消暂存 / 暂存 / 丢弃 / 文件历史 / 子模块详情，仅 discard 为 danger', () => {
    const unstaged = changeRowActionItems(
      { stage: true, unstage: false, discard: true },
      { history: true, submodule: false },
      menuT,
    )
    expect(unstaged).toEqual([
      { id: 'stage', label: '暂存' },
      { id: 'discard', label: '丢弃', danger: true },
      { id: 'history', label: '文件历史' },
    ])
    // 子模块行追加 submodule 项；无 onHistory 装配时 history 缺席。
    const submodule = changeRowActionItems(
      { stage: true, unstage: false, discard: true },
      { history: false, submodule: true },
      menuT,
    )
    expect(submodule.map((item) => item.id)).toEqual(['stage', 'discard', 'submodule'])
    expect(submodule.at(-1)).toEqual({ id: 'submodule', label: '子模块详情' })
    // staged 组仅 unstage（无 discard）。
    const staged = changeRowActionItems(
      { stage: false, unstage: true, discard: false },
      { history: true, submodule: false },
      menuT,
    )
    expect(staged).toEqual([
      { id: 'unstage', label: '取消暂存' },
      { id: 'history', label: '文件历史' },
    ])
  })

  it('buildRowActionEntries：≥3 项在破坏性项前插 separator；<3 项不插；disabled 仅 true 时透传', () => {
    // 3 项 + danger ⇒ 在 discard 前插一条 separator（id 固定）。
    const entries = buildRowActionEntries(changeRowActionItems(
      { stage: true, unstage: false, discard: true },
      { history: true, submodule: false },
      menuT,
    ))
    expect(entries).toEqual([
      { id: 'stage', label: '暂存' },
      { type: 'separator', id: ROW_ACTION_DANGER_SEPARATOR_ID },
      { id: 'discard', label: '丢弃', danger: true },
      { id: 'history', label: '文件历史' },
    ])
    // 3 项但无 danger ⇒ 不插 separator。
    const noDanger = buildRowActionEntries(changeRowActionItems(
      { stage: false, unstage: true, discard: false },
      { history: true, submodule: true },
      menuT,
    ))
    expect(noDanger.some((entry) => 'type' in entry && entry.type === 'separator')).toBe(false)
    expect(noDanger.map((entry) => entry.id)).toEqual(['unstage', 'history', 'submodule'])
    // 2 项 + danger（stash）⇒ 项数不足 3，不插 separator。
    expect(buildRowActionEntries(stashRowActionItems(false, menuT))).toEqual([
      { id: 'pop', label: '应用' },
      { id: 'drop', label: '删除', danger: true },
    ])
    // disabled:true 透传；busy 时 stash 整组禁用。
    expect(buildRowActionEntries(stashRowActionItems(true, menuT))).toEqual([
      { id: 'pop', label: '应用', disabled: true },
      { id: 'drop', label: '删除', danger: true, disabled: true },
    ])
  })

  it('stashRowActionItems：应用 / 删除（drop 为 danger），busy 时两项均 disabled', () => {
    expect(stashRowActionItems(false, menuT)).toEqual([
      { id: 'pop', label: '应用', disabled: false },
      { id: 'drop', label: '删除', danger: true, disabled: false },
    ])
    expect(stashRowActionItems(true, menuT).every((item) => item.disabled === true)).toBe(true)
  })

  it('conflictRowActionItems：严格全收——DD 对称行收为 dd-accept(danger)+mark-resolved；非对称行 ours/theirs/mark-resolved', () => {
    const dd = { ddSymmetric: true, oursEnabled: false, theirsEnabled: false }
    expect(conflictRowActionItems(dd, false, false, menuT)).toEqual([
      { id: 'dd-accept', label: '接受删除（双方均已删除，两向同效）', danger: true, disabled: false },
      { id: 'mark-resolved', label: '我已手动编辑，标记已解决', disabled: false },
    ])
    // resolve 在途时 dd 文案切 conflict.resolving（原按钮行为保真）；busy 整组禁用。
    expect(conflictRowActionItems(dd, true, true, menuT)).toEqual([
      { id: 'dd-accept', label: '处理中…', danger: true, disabled: true },
      { id: 'mark-resolved', label: '我已手动编辑，标记已解决', disabled: true },
    ])
    // UU：双侧可用；无 danger（2 项以上也不出现 separator）。
    const uu = { ddSymmetric: false, oursEnabled: true, theirsEnabled: true }
    expect(conflictRowActionItems(uu, false, false, menuT)).toEqual([
      { id: 'ours', label: '保留我方（ours）', disabled: false },
      { id: 'theirs', label: '采用对方（theirs）', disabled: false },
      { id: 'mark-resolved', label: '我已手动编辑，标记已解决', disabled: false },
    ])
    // 单侧存在（AU）：不可用侧禁用（不可向禁用原样保真）。
    const au = { ddSymmetric: false, oursEnabled: true, theirsEnabled: false }
    expect(conflictRowActionItems(au, false, false, menuT).map((item) => [item.id, item.disabled])).toEqual([
      ['ours', false], ['theirs', true], ['mark-resolved', false],
    ])
    expect(conflictRowActionItems(uu, true, false, menuT).every((item) => item.disabled === true)).toBe(true)
    expect(buildRowActionEntries(conflictRowActionItems(dd, false, false, menuT))
      .some((entry) => 'type' in entry && entry.type === 'separator')).toBe(false)
  })

  it('源码锚：RowActionsMenu 契约（触发器/三属性/portal+align=end+dense/type-only 导入/纯符号 ⋯）', async () => {
    const menu = await readText(clientSrc('components/RowActionsMenu.tsx'))
    expect(menu).toContain("import { Menu } from '@deepseek-ai/dsh-client-ui-primitives'")
    expect(menu).toContain("import type { MenuEntry, MenuItem } from '@deepseek-ai/dsh-client-ui-primitives'")
    expect(menu).toContain("className='dsh-git-overflow-trigger'")
    expect(menu).toContain("data-git-row-actions=''")
    expect(menu).toContain('data-git-row-actions-surface={surface}')
    expect(menu).toContain("aria-haspopup='menu'")
    expect(menu).toContain('aria-expanded={open}')
    expect(menu).toContain("aria-label={t('common.moreActions')}")
    expect(menu).toContain("{'⋯'}")
    expect(menu).toContain('\n      portal\n')
    expect(menu).toContain("\n      align='end'\n")
    expect(menu).toContain('\n      dense\n')
    expect(menu).not.toContain('\n      compact\n')
    expect(menu).toContain("export type RowActionsSurface = 'change' | 'stash' | 'conflict'")
  })

  it('源码锚：三处挂载面接线 + 行内旧动作按钮锚收口 + checkpoint 恢复例外不外扩', async () => {
    const changeCard = await readText(clientSrc('components/ChangeCard.tsx'))
    expect(changeCard).toContain("<RowActionsMenu")
    expect(changeCard).toContain("surface='change'")
    expect(changeCard).not.toContain('data-git-change-action=')
    expect(changeCard).toContain("data-git-change-toggle=''")

    const stash = await readText(clientSrc('components/GitStashPanel.tsx'))
    expect(stash).toContain("surface='stash'")
    expect(stash).toContain('stashRowActionItems(stashBusy, t)')
    expect(stash).not.toContain("data-git-changes-stash-pop=''")
    expect(stash).not.toContain("data-git-changes-stash-drop=''")

    const conflict = await readText(clientSrc('components/GitConflictPanel.tsx'))
    expect(conflict).toContain("surface='conflict'")
    expect(conflict).toContain('conflictRowActionItems(selected, busy, busyKind === \'resolve\', t)')
    for (const retired of ['data-git-conflict-ours', 'data-git-conflict-theirs', 'data-git-conflict-dd=', 'data-git-conflict-mark']) {
      expect(conflict, `conflict 行内动作锚应已收进菜单: ${retired}`).not.toContain(retired)
    }
    expect(conflict).toContain('data-git-conflict-dd-hint')

    // 行级快捷键守卫（WS-B 伴生修复）：只在 target 是行主按钮时接管 Space/Delete。
    const changesTab = await readText(clientSrc('components/GitChangesTab.tsx'))
    expect(changesTab).toContain('target instanceof HTMLButtonElement')
    expect(changesTab).toContain("target.dataset['gitChangeToggle'] === undefined")

    // checkpoint「恢复此回合」例外：保持可见按钮、不建单项 ⋯ 菜单。
    const checkpoint = await readText(clientSrc('components/GitCheckpointTimeline.tsx'))
    expect(checkpoint).toContain("data-git-checkpoint-restore=''")
    expect(checkpoint).not.toContain('RowActionsMenu')
  })
})

// =====================================================================
// Phase 2·client 前置 — RPC 装配对账（GIT_NAMESPACE_METHODS 逐方法可用）。
// 当前 createGitRpcClient 的非流方法是 GIT_NAMESPACE_METHODS 循环装配的 rest 透传
// 包装（`await ready` → 按名分发 → try/await/catch→unavailableResult 折叠），
// `followStatus` 是唯一显式实现；本节循环断言清单每键在产物上存在、调用穿透命名
// 空间、返回 RemoteResult（followStatus 直返流句柄——不是 TypeError）；并断言 scope
// 方法的 sessionId 以**同一实例**透传为首位实参、AbortSignal 以**同一实例**透传为
// 末位实参（0.5.0 实参表整体加 sessionId 首参）。
// =====================================================================

/** blame/cherry-pick/revert/getCommitDetail 夹具 oid（形状占位——替身不读内容）。 */
const OID = 'a'.repeat(40)

/** 0.5.0：实参表的 sessionId 首参（scope 方法——lookup 参数 gitRepoScopeId）。 */
const SESSION = 'sess-1'

/** 命名空间替身的一次调用记录（method + 透传实参——passthrough 断言用）。 */
interface RecordedNamespaceCall {
  method: string
  args: unknown[]
}

/**
 * 命名空间替身（GIT_NAMESPACE_METHODS 全键同形，逐方法独立闭包）：记录每次调用并
 * 按方法名回哨兵——RemoteResult 的 ok 值 = 方法名自身（跨线错接的包装会回错名，
 * 逐方法 toEqual 即响）；followStatus 回哨兵流句柄（直返形状，非 RemoteResult）；
 * rejectNames 内的方法回 rejected Promise（载波失败折叠断言用）。
 */
function recordingNamespaceFace(
  calls: RecordedNamespaceCall[],
  rejectNames: ReadonlySet<string> = new Set(),
): Record<string, (...args: unknown[]) => unknown> {
  return Object.fromEntries(GIT_NAMESPACE_METHODS.map((name) => [
    name,
    (...args: unknown[]) => {
      calls.push({ method: name, args })
      if (rejectNames.has(name)) return Promise.reject(new Error(`fake carrier failure: ${name}`))
      if (name === 'followStatus') return { kind: 'stream-handle', method: name }
      return { ok: true, value: name }
    },
  ]))
}

/**
 * 产物逐方法的调用实参表（scope 方法首位恒为同一 SESSION 实例、末位恒为同一
 * AbortSignal 实例；豁免六方法无 SESSION——arity 不变；漏行/多行在编译面由
 * Record<字面量联合> 键穷举拒绝）。
 */
function callArgs(signal: AbortSignal): Record<(typeof GIT_NAMESPACE_METHODS)[number], unknown[]> {
  return {
    ping: [signal],
    identity: [SESSION, 'merged', signal],
    status: [SESSION, signal],
    diff: [SESSION, 'worktree', null, signal],
    followStatus: [SESSION, signal],
    stage: [SESSION, ['a.txt'], signal],
    unstage: [SESSION, ['a.txt'], signal],
    discard: [SESSION, { paths: ['a.txt'], acknowledged: true, baseRevision: null }, signal],
    commit: [SESSION, { message: 'feat: snap', amend: false, skipHooks: false }, signal],
    push: [SESSION, { setUpstream: true }, signal],
    pull: [SESSION, signal],
    fetch: [SESSION, { remote: null }, signal],
    generateCommitMessage: [SESSION, signal],
    log: [SESSION, { limit: 5, skip: 0 }, signal],
    refs: [SESSION, signal],
    getCommitDetail: [SESSION, { oid: OID, path: null }, signal],
    blame: [SESSION, { path: 'a.txt' }, signal],
    compareBranches: [SESSION, { base: 'main', compare: 'side' }, signal],
    cherryPick: [SESSION, { oid: OID, acknowledged: true, baseRevision: null }, signal],
    revert: [SESSION, { oid: OID, acknowledged: true, baseRevision: null }, signal],
    reset: [SESSION, { kind: 'mixed', target: null, acknowledged: true, baseRevision: null }, signal],
    abortOperation: [SESSION, signal],
    branchCreate: [SESSION, { name: 'feature' }, signal],
    branchSwitch: [SESSION, 'feature', signal],
    branchDelete: [SESSION, { name: 'feature' }, signal],
    tagCreate: [SESSION, { name: 'v1' }, signal],
    tagDelete: [SESSION, 'v1', signal],
    remoteList: [SESSION, signal],
    worktreeList: [SESSION, signal],
    worktreeAdd: [SESSION, { path: 'C:/repo/.wt', newBranch: 'wtb' }, signal],
    worktreeRemove: [SESSION, { path: 'C:/repo/.wt' }, signal],
    stagePatch: [SESSION, { path: 'a.txt', patch: '' }, signal],
    stashPush: [SESSION, { includeUntracked: true }, signal],
    stashList: [SESSION, signal],
    stashPop: [SESSION, { index: 0 }, signal],
    stashDrop: [SESSION, { index: 0, acknowledged: true }, signal],
    scanStaged: [SESSION, signal],
    repoDiagnostics: [SESSION, signal],
    initRepository: [SESSION, signal],
    submoduleStatus: [SESSION, signal],
    auditLog: [{}, signal],
    generatePrDescription: [SESSION, signal],
    createPr: [SESSION, { title: 't', body: 'b', acknowledged: true }, signal],
    prForBranch: [SESSION, 'main', signal],
    conflictList: [SESSION, signal],
    conflictResolve: [SESSION, { choices: [{ path: 'a.txt', resolution: 'ours' }] }, signal],
    conflictMarkResolved: [SESSION, { paths: ['a.txt'] }, signal],
    operationContinue: [SESSION, signal],
    branchMerge: [SESSION, { branch: 'side', fastForward: 'auto', acknowledged: true, baseRevision: null }, signal],
    rebase: [SESSION, { upstream: 'main', acknowledged: true, baseRevision: null }, signal],
    agentToolsStatus: [signal],
    checkpointList: [null, signal],
    checkpointDiff: [{ seq: 1, index: 0 }, signal],
    checkpointRestore: [SESSION, { seq: 1, acknowledged: true, baseRevision: null }, signal],
    attributionGet: [SESSION, signal],
    automationStatus: [signal],
  }
}

describe('Phase 2·client 前置 — RPC 装配对账（GIT_NAMESPACE_METHODS 逐方法可用；0.5.0 scope 首参 + AbortSignal 同实例透传）', () => {
  it('循环：清单每键在产物上存在、调用穿透命名空间、返回 RemoteResult 而非 TypeError（followStatus 直返流句柄）；sessionId（scope 方法首位）与 AbortSignal（末位）逐一以同一实例透传', async () => {
    const calls: RecordedNamespaceCall[] = []
    const remote = { $mount: async () => async () => {}, git: recordingNamespaceFace(calls) } as unknown as TypertClientRemote
    const rpc = createGitRpcClient(fakeGitContext(remote), Promise.resolve())
    const signal = new AbortController().signal
    const argsTable = callArgs(signal)
    // 实参表先对账：覆盖清单全键、无多余行（与编译面 Record<字面量联合> 键穷举双保险）。
    expect(Object.keys(argsTable).sort()).toEqual([...GIT_NAMESPACE_METHODS].sort())
    // 实参表的 scope 形状先对账：scope 方法首位 = SESSION；豁免方法实参表里不出现 SESSION。
    // （以清单字面量联合为索引键——GIT_SCOPE_METHODS 是 readonly string[]，不可直接索引。）
    for (const name of GIT_NAMESPACE_METHODS) {
      const args = argsTable[name]
      if (GIT_SCOPE_METHODS.includes(name)) expect(args[0], `${name} 实参表首位 = SESSION`).toBe(SESSION)
      else expect(args.includes(SESSION), `${name} 实参表不含 sessionId`).toBe(false)
    }
    const produced = rpc as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>
    for (const name of GIT_NAMESPACE_METHODS) {
      expect(typeof produced[name], `${name} 必须是产物上的函数键`).toBe('function')
      const pending = produced[name]!(...argsTable[name])
      expect(pending, `${name}(...) 必须返回 Promise`).toBeInstanceOf(Promise)
      if (name === 'followStatus') {
        // followStatus 直返流句柄形状（非 Promise<RemoteResult>——协议红线）。
        await expect(pending).resolves.toEqual({ kind: 'stream-handle', method: 'followStatus' })
      } else {
        // ok 哨兵 = 方法名自身：跨线错接（包装调错命名空间方法）会回错名即红。
        await expect(pending, `${name}(...) 必须折叠返回 RemoteResult`).resolves.toEqual({ ok: true, value: name })
      }
      const received = calls.filter((call) => call.method === name)
      expect(received, `${name} 恰好穿透命名空间一次`).toHaveLength(1)
      const forwarded = received[0]!.args
      expect(forwarded.slice(0, -1), `${name} 前置实参逐位透传`).toEqual(argsTable[name].slice(0, -1))
      expect(forwarded.at(-1), `${name} 的 AbortSignal 以同一实例透传为末位实参`).toBe(signal)
      if (GIT_SCOPE_METHODS.includes(name)) {
        expect(forwarded[0], `${name} 的 sessionId 以同一实例透传为首位实参`).toBe(SESSION)
      }
    }
    // 全量穿透对账：每个方法各一次、无遗漏无重复（56 = GIT_NAMESPACE_METHODS.length）。
    expect(calls).toHaveLength(GIT_NAMESPACE_METHODS.length)
    expect(calls.map((call) => call.method).sort()).toEqual([...GIT_NAMESPACE_METHODS].sort())
  })

  it('AbortSignal 透传（代表性两方法，类型面直调）：status（sessionId+signal 形）与 fetch（sessionId+options+signal 形）的 sessionId / signal 以同一实例抵达命名空间', async () => {
    const calls: RecordedNamespaceCall[] = []
    const remote = { $mount: async () => async () => {}, git: recordingNamespaceFace(calls) } as unknown as TypertClientRemote
    const rpc = createGitRpcClient(fakeGitContext(remote), Promise.resolve())
    const controller = new AbortController()
    // 类型面直调（rpc: GitRpcFace）——签名声明即行为：signal 缺席/换实例在此即红。
    await rpc.status('sess-7', controller.signal)
    await rpc.fetch('sess-7', { remote: null }, controller.signal)
    const statusCall = calls.find((call) => call.method === 'status')
    expect(statusCall).toBeDefined()
    expect(statusCall!.args).toHaveLength(2)
    expect(statusCall!.args[0]).toBe('sess-7')
    expect(statusCall!.args[1]).toBe(controller.signal)
    const fetchCall = calls.find((call) => call.method === 'fetch')
    expect(fetchCall).toBeDefined()
    expect(fetchCall!.args[0]).toBe('sess-7')
    expect(fetchCall!.args[1]).toEqual({ remote: null })
    expect(fetchCall!.args[2]).toBe(controller.signal)
  })

  it('载波失败折叠（现状锁定）：命名空间方法 reject ⇒ 产物 resolve 为 {ok:false, error.code=gateway/service-unavailable}（不 reject、不 TypeError）', async () => {
    const calls: RecordedNamespaceCall[] = []
    const remote = { $mount: async () => async () => {}, git: recordingNamespaceFace(calls, new Set(['status'])) } as unknown as TypertClientRemote
    const rpc = createGitRpcClient(fakeGitContext(remote), Promise.resolve())
    const result = await rpc.status('sess-1', new AbortController().signal)
    expect(result).toEqual({
      ok: false,
      error: { code: GATEWAY_UNAVAILABLE, message: expect.stringContaining('fake carrier failure: status') },
    })
    expect(calls.map((call) => call.method)).toEqual(['status'])
  })
})
