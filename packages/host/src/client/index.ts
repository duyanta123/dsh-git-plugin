/**
 * dsh-gitkit — client 半（web 面）装配骨架（spec §3.1 组件清单与插槽映射）。
 *
 * 注册形态照 research/host-capability-map.md §3.2/§3.3 + dsh 树 HEAD ce7073d512
 * 实读的活例：
 *   - `packages/client/ui-open-in-app/src/client/index.ts:125-132`（header utilities
 *     注入：`ctx.slots.inject('conversation.session.header.utilities', () =>
 *     ctx.slots.register({ name, id, order, locale, inject }, Comp))`；
 *   - `packages/client/ui-deliverables/src/client/index.ts:57-103`（tab 定义两段注册的
 *     第一段 `ctx.effect(() => ctx.sidebarRightTabs.register(definition))`；第二段
 *     keyed `sidebar.right.pane.tab` body 注册 `store: createXxxStore()` + inject 面
 *     `hooks` 隔间；`ctx.on('connection/reset')` 重置缓存）；
 *   - `packages/client/ui-deliverables/src/client/host-read-store.ts`（范式 A 数据缓存
 *     的 generation/reset 语义，map §3.4）。
 *
 * inject 清单（map §3.5 + spec §3.1，缺 `remote.git`——其由本插件自己 $mount，
 * 声明注入即装载死锁，见 remote/mount.ts 头注与 CONTRACT.md §2）。
 *
 * **不碰 `conversation.session.header.corner`**：那是 AppFrame header 的自留席位
 * （map §3.2），本插件只注册 `conversation.session.header.utilities`。
 *
 * **V2 批次四（plan §6.6）inject 扩面**：`sessions`（活跃会话解析——全局快捷键打开
 * 会话域变更面板）、`shortcuts`（[51] 全局快捷键——spike 结论 (A)）、`commandUi`
 * （[51] '/' 菜单贡献——spike 结论 (C)）。服务包名同步加进 package.json 的
 * `dsh.client.inject`（ui-open-in-app 先例）；两个服务的类型面 = commands-face.ts
 * 的结构化局部声明（零 devDependencies——plan §0.4-5 零新增 client 运行期依赖）。
 *
 * **V3 批次四（[39][40][41]；v3-implementation-plan §6.6）装配扩面**：检查点/归因
 * 数据缓存（范式 A——timeline 打开折叠区才拉 / attribution 按 revision 一次 / 回合
 * diff 槽 seq:index）+ changes tab 的 timeline/attribution/diff 三动作 + 变更动作面的
 * `checkpointRestore` 写直通（danger 闸与 baseRevision 捕获在组件状态机
 * checkpoint-view.reduceRestore）。
 *
 * **0.5.0 会话池（提交序列 7；计划 v3 §3.7）**：0.4.x 的 root 作用域数据缓存（状态源
 * / 6 store / 4 动作面，apply 顶层铸一次）整体退役——改为 **每会话一份数据面**（
 * session-pool.ts 的 `SessionStores`：本会话 `followStatus(sessionId)` 分片流 + store
 * + 闭包持 sessionId 的动作面），同 HEAD oid 的两仓由独立 store 天然隔离（A7）。
 * apply 顶层只剩三样 root 作用域的稳定物：
 *   - rpc 客户端（`createGitRpcClient`，ready 门可重铸——remote/ready-gate.ts）+ 会话池（引用计数 acquire/
 *     release；条目的生命周期由三个挂载点的组件 useEffect 驱动——inject 结果按
 *     (entry × 会话绑定) 缓存，故 inject 面只承载池访问器，见 session-pool.ts 头注）；
 *   - 跨槽位意图通道（graph-intent-store，root 单例——意图携带 sessionId，图 tab 只
 *     消费本会话意图，多窗口防串）；
 *   - 右栏导航 + inject 面铸造（session-faces.ts：header / 图 tab / 变更 tab 三面的
 *     会话域地址与意图投递都在那里，接线可测）。
 * `connection/reset` ⇒ 逐条目 reset（对象身份保稳，语义与 0.4.x 根级 store 的
 * reset 逐项同构）+ 清意图；插件清理 ⇒ disposeAll。tab UI 态仍随槽位
 * （createChangesTabStore / createGraphTabStore 范式 B，框架按会话铸实例）。
 */

// 唯一样式导入点（审查报告 §2.2 P2）：side-effect import 经 build-client.mjs 的
// dsh-git-css-inline 插件虚拟化 → 注入代码编译进 factory 闭包，materialization 时
// 执行、先于任何组件渲染（模块体副作用住在 factory 闭包内的 Lazy CJS 语义）。
import './styles/git.css'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Events['connection/reset'] 官方增强（dsh-client-connection/src/client/index.ts:26-31）——
// npm 发布面需显式引入该模块，声明合并才会进编译程序。
import type {} from '@deepseek-ai/dsh-client-connection/client'
// Context.remote 官方增强（gateway client installNamespace 的类型面，挂载见 remote/mount.ts）。
import type {} from '@deepseek-ai/dsh-api-gateway/client'
// 会话头工具槽的 SlotMap 合并面（'conversation.session.header.utilities' 的声明处，
// ui-conversation/src/client/contract/slots.ts:235-239）。
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { SidebarRightTabDefinition } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { canOpenChangesAddress, canOpenGraphAddress } from './addresses.js'
// V2 批次四（[51]）：命令面板贡献 + 全局快捷键的装配与结构化服务面（spike 命中分支）。
import { activeSessionId, gitCommandContributions, gitShortcutCommands } from './commands-face.js'
import type { GitPaletteContext } from './commands-face.js'
import { GitGraphTab } from './components/git-graph-tab.js'
import { GitChangesTab } from './components/GitChangesTab.js'
import { GitHeaderButton } from './components/GitHeaderButton.js'
import { gitEn, gitZh, NS } from './locales.js'
import { createGitRpcClient, GATEWAY_UNAVAILABLE, mountGitRemote } from './remote/mount.js'
import { createReadyGate } from './remote/ready-gate.js'
import { installFocusRefresh } from './focus-refresh.js'
import { changesFace, graphFace, headerFace, sessionNavigation } from './session-faces.js'
import type { GitNavigator, SessionFaceDeps } from './session-faces.js'
import { createSessionPool } from './session-pool.js'
import { createChangesTabStore } from './store/changes-tab-store.js'
import { createGraphTabStore } from './store/graph-tab-store.js'
import { createGraphIntentStore } from './store/graph-intent-store.js'

/**
 * inject 清单（spec §3.1 的 `['slots','locale','remote','remote.git','sidebarRightTabs',
 * 'sidebarRight']` 去掉 `remote.git`——命名空间由本插件 apply 内 $mount，先声明先死锁；
 * 余项逐一到齐）。**V2 批次四** += `sessions`（活跃会话解析）/ `shortcuts`（全局快捷键）
 * / `commandUi`（'/' 菜单贡献）——[51] spike 命中分支的三服务。规则：
 * "may use only the dependencies named by its inject"。
 */
export const inject = ['slots', 'locale', 'remote', 'sidebarRightTabs', 'sidebarRight', 'sessions', 'shortcuts', 'commandUi'] as const

/** locale 命名空间（spec §4；词典与 LocaleNamespaceMap 合并在 locales.ts 单点）。 */
export { NS } from './locales.js'

/**
 * Client 插件体：locale 词典 + Remote 命名空间挂载 + 会话池 + 跨槽位意图通道 + tab 定义
 * + header 按钮 + 两个右栏 tab body（变更审查 / 提交图，多贡献 generator 注册）。数据
 * 缓存不再住 root 作用域——每会话一份数据面由 session-pool 铸造，三个挂载点在组件
 * useEffect 里 acquire/release（map §3.4 句柄-作用域规则在会话粒度上的落地）；tab UI 态
 * 随槽位（范式 B，框架按会话铸实例）。
 */
export function apply(ctx: ClientContext): void {
  // ── locale 词典（zh+en 双语齐备强制，map §4.4）──
  ctx.effect(() => ctx.locale.register(NS, { zh: { ...gitZh }, en: { ...gitEn } }), 'dsh-plugin-git: dictionaries')
  const t = ctx.locale.bind(NS)

  // ── 数据面（0.5.0 会话池，计划 v3 §3.7）──
  // ready 门可重铸（评审修复，见 remote/ready-gate.ts）：mount 失败 ⇒ 拒绝当前门
  // （调用折叠成 gateway/service-unavailable，不再永久挂起）→ 条目 open() 失败 →
  // onOpenFailed → 下方 retryMount 重走 $mount；新一轮尝试换一张待定门。
  const readyGate = createReadyGate()
  const rpc = createGitRpcClient(ctx, () => readyGate.current())
  // 跨槽位意图通道（V2 批次二 plan §4.6：header 对比入口 / changes 文件历史 → 图 tab
  // 模式切换）。0.5.0 保持 root 作用域单例，意图体携带拉起方 sessionId——图 tab 只消费
  // 本会话意图（多窗口防串，session-faces.ts 铸造）。
  const graphIntent = createGraphIntentStore()
  // P3-8（plan §6.6）：mount 失败不再裸 reject——onOpenFailed 钩子触发下方 retryMount
  // 重走 $mount（状态源开流失败的载波路径与 mount 缺席路径共用一个恢复口）。
  const pool = createSessionPool(rpc, { onOpenFailed: () => { void retryMount() } })
  // 右栏导航 = inject 面的唯一 openResource 出口；faceDeps 是 inject 结果里仅有的稳定物。
  const navigator: GitNavigator = {
    openResource: (address) => { ctx.sidebarRight.openResource(address) },
  }
  const faceDeps: SessionFaceDeps = { pool, graphIntent, navigator }
  ctx.on('connection/reset', () => {
    // 逐条目 reset（对象身份保稳——keepMounted 的图 tab 仍持有条目内 store 句柄）：
    // 全缓存清空 + 立即重订，与 0.4.x 根级 store 的 reset 逐项同构。
    pool.resetAll()
    graphIntent.consume()
  })
  // 0.5.0 迭代：嵌套目录改动只能靠宿主 60s 兜底轮询；回到页面时主动 R5 manual
  // 刷新一次（去抖合并 focus/visibilitychange），不提高宿主轮询次数。
  ctx.effect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return () => {}
    return installFocusRefresh(() => { pool.refreshAll() }, {
      addWindowListener: (type, listener) => { window.addEventListener(type, listener) },
      removeWindowListener: (type, listener) => { window.removeEventListener(type, listener) },
      addDocumentListener: (type, listener) => { document.addEventListener(type, listener) },
      removeDocumentListener: (type, listener) => { document.removeEventListener(type, listener) },
      isVisible: () => document.visibilityState === 'visible',
      setTimeout: (callback, delayMs) => setTimeout(callback, delayMs),
      clearTimeout: (handle) => { clearTimeout(handle as ReturnType<typeof setTimeout>) },
    })
  }, 'dsh-plugin-git: refresh on focus')
  ctx.effect(() => () => { pool.disposeAll() }, 'dsh-plugin-git: client data stores')

  // ── remote.git 命名空间（④-A 生成产物）挂载 ──
  // **P3-8（plan §6.6 + §10）**：v1 的 mount effect 无 catch，$mount reject 直接打断
  // fiber、UI 不落任何错误面。现为：reject → 会话池 projectAll 投影（gateway/
  // service-unavailable 同形；广播到全部池条目并记忆——之后新建的条目同样落错误面）
  // + logger.warn（宿主日志面，非 UI 弹窗），fiber 存活；重试 = 状态错误条的重试动作
  // （refresh）→ 开流失败（ready 门拒绝态下调用快速失败）→ onOpenFailed → retryMount
  // 重走 $mount（幂等：已挂载即 no-op）。
  let mountDispose: (() => Promise<void>) | null = null
  // 在途闸（评审修复）：多个池条目同时开流失败会并发触发 retryMount——只有一次
  // $mount 在途，其余直接复用等待（$mount 对已挂载命名空间幂等，但并发重入无意义且
  // 会重复铸 carrier）。
  let mountInFlight: Promise<void> | null = null
  const retryMount = (): void => {
    if (mountDispose !== null || mountInFlight !== null) return
    mountInFlight = (async () => {
      // 本轮尝试的新门：尝试期间的调用挂在它上面，成功即放行。
      readyGate.open()
      try {
        mountDispose = await mountGitRemote(ctx)
        // 失败投影只覆盖「mount 仍未成」的窗口：成功后清除记忆，此后新建的条目与
        // connection/reset 不再被盖上陈旧的 gateway/service-unavailable。
        pool.clearProjection()
        readyGate.resolve()
        // 会话条目在 acquire 时即已 start（rpc 的 ready 门保证首流等到命名空间就绪）
        // ——挂载完成即放行全部在途开流。**不再对条目补调 start()**：start 只在句柄已开
        // 时幂等，对在途重入会开出第二条流（0.4.x 的 `source.start()` 随 root 单例退役）。
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause)
        ctx.logger.warn('dsh-plugin-git: remote.git mount failed (%s) — %s', GATEWAY_UNAVAILABLE, message)
        pool.projectAll(cause)
        // 拒绝本轮的门：调用快速失败（→ onOpenFailed → 下一轮重试），绝不挂死。
        readyGate.reject(cause)
      } finally {
        mountInFlight = null
      }
    })()
  }
  ctx.effect(() => {
    retryMount()
    return () => {
      void mountDispose?.()
      mountDispose = null
    }
  }, 'dsh-plugin-git: remote.git mount')

  // ── 右栏 tab 定义（两段注册第一段；kind 不同 ⇒ 无冲突——spec §3.1）──
  // 变更审查 = 会话域地址 `dsh-resource://git-changes/session/{id}`：patterns 空间
  // `dsh-resource://git-changes/**`，canOpen 用严格解析认领（本插件铸造之外的形状
  // 一律拒绝；与提交图定义无共同 pattern，无 tie 问题）。
  const changesDefinition: SidebarRightTabDefinition = {
    id: 'dsh-plugin.git.changes',
    kind: 'git-changes',
    keepMounted: false,
    patterns: ['dsh-resource://git-changes/**'],
    priority: 'extension',
    canOpen: canOpenChangesAddress,
    title: () => t('tab.changes.title'),
  }
  // 提交图（0.5.0 会话域地址 `dsh-resource://dsh-plugin.git/graph/{sessionId}`）：
  // canOpen 严格解析认领会话域地址，并认 0.4.x 的旧静态地址（只读兼容一版——R5，
  // 0.5.x 删除；旧地址的 tab body 以 inject 首参的会话渲染，功能不缺失）。
  const graphDefinition: SidebarRightTabDefinition = {
    id: 'dsh-plugin.git.graph',
    kind: 'git-graph',
    keepMounted: true, // 图重算昂贵（map §3.3；spec §3.1）
    patterns: ['dsh-resource://dsh-plugin.git/**'],
    priority: 'extension',
    canOpen: canOpenGraphAddress,
    title: () => t('tab.graph.title'),
  }
  ctx.effect(() => ctx.sidebarRightTabs.register(changesDefinition), 'dsh-plugin-git: changes tab type')
  ctx.effect(() => ctx.sidebarRightTabs.register(graphDefinition), 'dsh-plugin-git: graph tab type')

  // ── C2/C3 两个 tab body @ sidebar.right.pane.tab（keyed；两段注册第二段）──
  // 多贡献 generator 形态（map §3.3 范本：ui-sidebar-right client/index.ts:204-243
  // ——单 inject 事务化安装两个 keyed 席位、逆序拆除）。graph 定义 keepMounted: true
  // （图重算昂贵，隐藏不卸载——map §3.3/spec §3.1）。inject 面只带会话池访问器
  // （+图 tab 的意图通道与导航闭包）——数据面由组件在 useEffect 里向池取用。
  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', function* () {
    yield ctx.slots.register({
      name: 'sidebar.right.pane.tab',
      key: 'dsh-plugin.git.changes',
      locale: NS,
      store: createChangesTabStore(),
      // inject 工厂首参 = 框架解析的 sessionId（graph tab 同款）：会话池取用键、绑定条
      // 与时间线的会话坐标。**不从 tab.contentId 取会话**（评审修复）——openResource 把
      // 地址放进当前在屏会话的面板，地址尾段可指向别的会话（陈旧链接/他方铸造），
      // 以它为池键会把别的会话的状态与写动作带进本面板。
      inject: (sessionId: string) => changesFace(faceDeps, sessionId),
    }, GitChangesTab)
    yield ctx.slots.register({
      name: 'sidebar.right.pane.tab',
      key: 'dsh-plugin.git.graph',
      locale: NS,
      store: createGraphTabStore(),
      // inject 工厂首参 = 框架解析的 sessionId（GitHeaderButton 同款——registry.ts
      // runInject：session scope 传入 binding.key）：会话池取用键、WIP 节点点击
      // （[38]）与意图判别的会话坐标。
      inject: (sessionId: string) => graphFace(faceDeps, sessionId),
    }, GitGraphTab)
  }), 'dsh-plugin-git: tab bodies')

  // ── C1 GitHeaderButton @ conversation.session.header.utilities（spec §3.1 范本行）──
  // inject 工厂首参 = 框架解析的 sessionId（registry.ts runInject 实读：session scope
  // 传入 binding.key）——会话池取用键 + 会话域地址的铸造坐标。
  ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
    name: 'conversation.session.header.utilities',
    id: 'dsh-plugin.git.header',
    order: -10,
    locale: NS,
    inject: (sessionId: string) => headerFace(faceDeps, sessionId),
  }, GitHeaderButton))

  // ── V2 批次四（[51]）命令面板命中分支：spike 结论 found=true —— client 半注册
  // 纯 UI 动作（(C) ctx.commandUi.register——'/' 菜单贡献）+ 全局快捷键（(A)
  // ctx.shortcuts.register）。真实宿主动作（提交/推送/拉取/获取/stash——spike 建议
  // ①）归 host 半 ctx.commands.register，本插件 client 半不注册。服务以结构化
  // 交集面访问（commands-face.ts GitPaletteContext——零 devDependencies 类型面）。
  // **注册失败降级纪律（批次四评审修复）**：两个 register 在宿主侧都可能 throw
  // （commandUi 撞名 fail loud——ui-commands service.ts 契约；shortcuts 的保留键/
  // 浏览器白名单/重叠校验——registry.ts:88-97），throw 从 ctx.effect 同步穿出 =
  // 插件 apply 失败、全部 UI 挂死。装配半已保证 defaults 逐 profile 过镜像校验
  // （commands-face.shortcutDefaultIssue），此处再兜一层：单条注册失败 →
  // logger.warn + 跳过该条（菜单/快捷键是便利入口，不值得赔上整个插件）。
  const palette = ctx as ClientContext & GitPaletteContext
  const registerPaletteEntry = (
    effectName: string,
    register: () => (() => void) | undefined,
  ): (() => void) | undefined => {
    try {
      return register()
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause)
      ctx.logger.warn('dsh-plugin-git: %s registration failed (degraded without it) — %s', effectName, message)
      return undefined
    }
  }
  // 0.5.0（计划 v3 §3.7）：命令面板/快捷键的「提交图」改会话域地址——与「变更面板」
  // 同以命令所在会话驱动（sessionNavigation；无会话无从打开）。
  const nav = sessionNavigation(faceDeps)
  ctx.effect(() => {
    const disposers = gitCommandContributions({
      labelOpenChanges: t('menu.openChanges'),
      labelOpenGraph: t('menu.graph'),
      openChanges: nav.changes,
      openGraph: nav.graph,
    }).map((contribution) => registerPaletteEntry(`commandUi:${contribution.name}`, () => palette.commandUi.register(contribution)))
      .filter((dispose) => dispose !== undefined)
    // label() 是每次 candidate pass 重读的闭包（ui-commands 契约——locale 变化
    // 下一开菜单即生效），无需重注册。
    return () => { for (const dispose of disposers.reverse()) dispose() }
  }, 'dsh-plugin-git: command palette contributions')

  ctx.effect(() => {
    const disposers = gitShortcutCommands({
      labelOpenChanges: t('menu.openChanges'),
      labelOpenGraph: t('menu.graph'),
      blockedNoSession: t('shortcut.noSession'),
      openChanges: nav.changes,
      openGraph: nav.graph,
      activeSessionId: () => activeSessionId(palette.sessions.list.getSnapshot().byId),
    }).map((command) => registerPaletteEntry(`shortcuts:${command.id}`, () => palette.shortcuts.register(command)))
      .filter((dispose) => dispose !== undefined)
    return () => { for (const dispose of disposers.reverse()) dispose() }
  }, 'dsh-plugin-git: global shortcuts')
}
