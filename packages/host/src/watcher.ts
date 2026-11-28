/*!
 * Ported from zai-org/ZCode@3c5b227649371507ddc4eb46ac5133afe6db1cab
 *   path: packages/services/src/fileWatcher/fileWatcherService.ts
 *         （DEBOUNCE_MS = 150 常量 :13 与「clearTimeout + setTimeout 防抖窗」结构 :78-92；
 *          登记口径含引用计数启停语义——research/ported-sources/SOURCES.md:36）
 * License: Apache-2.0 — Copyright 2026 Z.AI Co., Ltd
 * Modifications: 2026-10-31（M9 watcher/followStatus 模块）——
 *   ① node:fs.watch 换宿主 fs 能力面（GitFsWatchFace = ctx.fs.resolve + ctx.fs.watch 的
 *      结构切片，同 git-runner.ts SubprocessFace 先例；【map】§4.2：watch 是可选能力，
 *      远端（ssh）provider 无 override → 基类默认拒绝）；
 *   ② 监听目标改三目标（.git/index 文件、.git/HEAD 文件、仓库根目录 depth:0）——
 *      宿主 watch 限制（depth:0 不递归、目录目标无忽略过滤、回调不带内容路径）下的
 *      设计：.git/index 由 index 重写触发（add/commit/stage），.git/HEAD 由切分支触发，
 *      仓库根 depth:0 盖顶层直接子项；.git 内部超出 depth 0 不产生事件（fs-local 实读，
 *      map §4.2 ✅核），故根目标对 .git 自身变动天然「过滤」；防抖回调无路径可过滤 →
 *      R2 内容比对承担去重；嵌套目录编辑只有 R4 轮询兜底能捕获（已知限制，测试断言）；
 *   ③ 事件风暴防线从「路径过滤」改为 ZCode 同款防抖 + R2 变化才推（帧签名剔除
 *      generatedAt 后比对）；
 *   ④ 引用计数启停为本模块实现（首个订阅开 watch+定时器，末个订阅者断开全关）；
 *   ⑤ R6 降级：watch 抛错/拒绝/回调报错 → 仅 warn 一次 → 转纯轮询（拉闸后回调忽略）；
 *   ⑥ GitStatusFrame 流帧与 R1–R5 触发规则、上行 refresh 命令为本模块设计
 *      （workflow 任务口径 M9）；失效+重算范式对照 dsh workspace-files changes.ts
 *      follow()（MIT，仅语义对照）。
 *   2026-11-28（0.5.0 提交序列 2，docs/dsh-gitkit-会话级改造计划-v3.md §3.3）——
 *   buildFrame 的扫描世界改经构造项注入的 resolveScope 通道现读（StatusEngine.current
 *   首参随引擎面 scope 化）；全局单管线/单 lastFrame 形态当时不变。
 *   2026-11-28（0.5.0 提交序列 4，计划 v3 §3.5 分片化定案）——
 *   ⑦ 引擎改 sessionId 分片（分片键 = scope.sessionId——不是 workspaceRoot：会话目录
 *      会变）：每分片独立持有 subscribers/lastFrame/单飞管线/三目标 watch/防抖定时器/
 *      episode/degraded/warned/watchGeneration；全局只留**一个**轮询定时器遍历活跃分片
 *      requestSync('poll')，分片引用归零销毁该分片的 watch 与防抖定时器，全部分片归零
 *      关轮询定时器；
 *   ⑧ 分片不钉死 scope：buildFrame 每帧经注入的 resolveScope(sessionId) 重解析当前
 *      作用域（构造项改按分片键传参），workspaceRoot 变化即重定位——关/重建 watch、
 *      清 R2 基线（强制后续出帧），scope 帧本身旁路 R2；
 *   ⑨ 新增帧 reason 'scope'（即时跟随）：与 manual 同等旁路 R2、REASON_PRIORITY 首位；
 *      触发源 = index.ts 的 session/event 监听（workspace-root/change → requestSync
 *      (session.id, 'scope')）；
 *   ⑩ notifyMutation(scope) 对所有活跃分片广播 'mutation'（N 小、R2 去重兜住无变化
 *      分片；0.5.x 再按 repoRoot 收窄）；refresh(scope)（R5 uplink）只打该分片，
 *      缺省（wire 面尚无 scope 的过渡通道）广播全部分片。
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * dsh-gitkit — 状态监听与流式广播引擎（spec §2.3 host 侧刷新契约 + 计划 v3 §3.5
 * 分片化落地面）。
 *
 * 事件广播不可用（spec §2.1：API_REMOTE_FORWARDED_EVENTS 静态收口无 git/*），「推送」
 * 落为 `followStatus` 流方法（typert stream 模式）：client 打开一条逻辑流，host 按
 * R1–R6 规则推 GitStatusFrame：
 *
 *   R1 initial   —— 每个订阅建立即推当前快照/错误帧（无条件）；
 *   R2 变化才推   —— watch 触发的重算，帧内容（剔除 generatedAt 的签名）与上一帧相同不推；
 *   R3 mutation  —— 本插件写操作完成 → notifyMutation(scope) → 全部分片各自动重算推帧
 *                   （reason='mutation'，同样受 R2 约束）；
 *   R4 poll      —— 全局轮询定时器遍历活跃分片定时重算推帧（reason='poll'；
 *                   嵌套目录编辑只能靠它）；
 *   R5 manual    —— 客户端经流上行 {type:'refresh'}（或进程内 refresh(scope)）→ 该分片
 *                   重算**无条件**推帧（reason='manual'——客户端失步后要求重同步，
 *                   受 R2 约束会永远收不到帧，故 manual 是旁路）；
 *   R6 降级      —— fs watch 不可用（能力缺失/拒绝/抛错/回调报错）→ 仅 warn 一次 →
 *                   关该分片全部 watch 转纯轮询（后续失效回调被忽略，不再产生 'change' 帧）。
 *   scope        —— 会话作用域即时跟随（0.5.0 提交序列 4，计划 §3.5）：workspace-root/
 *                   change 事件触发该会话分片重解析推帧（reason='scope'，旁路 R2）。
 *
 * 分片模型（§3.5）：分片键 = scope.sessionId（不是 workspaceRoot——会话目录会变）。
 * 分片不钉死 scope：buildFrame 每帧经注入的 resolveScope(sessionId) 重解析当前作用域
 * （会话切换目录 / override 变更在下一次重算即跟随），workspaceRoot 变化即重定位——
 * 关/重建该分片 watch、清 R2 基线、scope 帧强制通告（客户端签名含 repoRoot，不会误丢）。
 * 分片引用归零即销毁（关该分片 watch 与防抖定时器）；全局轮询定时器在无活跃分片时关闭。
 * 订阅建立前的 requestSync 为 no-op——R1 initial 推送订阅时刻的当前世界，无语义损失。
 */

import { join } from 'node:path'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import type { GitLoggerFace } from './error-codes.ts'
import type { StatusEngine, StatusState } from './status.ts'
import type { GitFrameError, GitRepoScope, GitStatusFrame, GitStatusFrameReason } from './types.ts'

/** fs 事件防抖默认毫秒（ZCode fileWatcherService.ts:13 DEBOUNCE_MS；spec §1.0.2 debounceMs）。 */
export const DEFAULT_DEBOUNCE_MS = 150

/** 兜底轮询默认间隔毫秒（ZCode useGitAutoRefresh 60s，SOURCES.md:40；spec §1.0.2 pollIntervalMs）。 */
export const DEFAULT_POLL_INTERVAL_MS = 60_000

/**
 * 宿主 fs 能力的结构切片（本包不依赖 @deepseek-ai/dsh-fs 类型包，运行时对象由宿主
 * 提供）。`resolve` 把路径定型为 provider 的 target（opaque）；`watch` 的 `changed`
 * 是**失效回调、不带内容路径**（map §4.2），`signal` 只取消初始化，已建立的 watcher
 * 用返回的 close 关闭；不支持 watching 的 provider（基类默认实现/ssh 世界）拒绝。
 */
export interface GitFsWatchFace {
  resolve(path: string, opts?: { cwd?: string; signal?: AbortSignal }): Promise<unknown>
  watch(
    target: unknown,
    changed: (error?: Error) => void,
    signal: AbortSignal,
  ): Promise<() => Promise<void>>
}

export interface StatusWatcherOptions {
  /** fs 事件防抖毫秒（缺省 {@link DEFAULT_DEBOUNCE_MS}）。 */
  debounceMs?: number
  /** 兜底轮询间隔毫秒（缺省 {@link DEFAULT_POLL_INTERVAL_MS}）。 */
  pollIntervalMs?: number
  /** host 文件监听开关（缺省 true；false = 纯轮询，info 级日志不算 R6 故障）。 */
  watchEnabled?: boolean
  /** cordis logger 结构切片（可缺省——测试静音）。 */
  logger?: GitLoggerFace
}

/** 一个订阅者的下行队列与唤醒句柄（async generator 单消费者）。 */
interface WatchSubscriber {
  queue: GitStatusFrame[]
  wakeup: (() => void) | null
  signal: AbortSignal
  released: boolean
  /** 首个 disconnect 的完整收尾 promise（abort 路径与生成器 finally 竞争时共享）。 */
  releasePromise: Promise<void>
}

/**
 * 一个会话分片的全部运行态（计划 §3.5 分片字段清单：subscribers/lastFrame/chain/
 * repoRoot/watchers/episode/degraded/warned/watchGeneration/debounceTimer）。
 * 生命周期 = 订阅引用期：首个订阅创建并 start，引用归零 stop 并从分片表删除。
 */
interface WatchShard {
  /** 分片键 = scope.sessionId（§3.5——不是 workspaceRoot：会话目录会变）。 */
  readonly sessionId: string
  /** 订阅集合（引用计数的真值来源：size 即本分片活跃订阅数）。 */
  readonly subscribers: Set<WatchSubscriber>
  /** R2 基线：本分片最近一次广播/initial 的帧（workspaceRoot 迁移时清空）。 */
  lastFrame: GitStatusFrame | null
  /** 本分片最近一次重解析出的 workspaceRoot（迁移检测锚；null = 尚未成功解析过）。 */
  scopeWorkspaceRoot: string | null
  /** 帧计算单飞管线（本分片的 initial 与重算共用，保证基线读写串行）。 */
  chain: Promise<unknown>
  draining: boolean
  /** 本分片的未决触发（防抖后的合并点；pickReason 取最强原因落帧）。 */
  readonly pendingReasons: Set<GitStatusFrameReason>
  /** 启用期标记（引用 > 0；stopShard 复位——陈旧 watch 回调据此自弃）。 */
  running: boolean
  /** 本分片启用期（stopShard 时 abort——只用于取消 watch 初始化，不取消 git 扫描）。 */
  episode: AbortController
  /** R6 拉闸闩（分片粒度）：置位后本分片不再打开任何 watch、忽略后续失效回调。 */
  degraded: boolean
  /** R6 已 warn 过（分片生命周期内仅一次）。 */
  warned: boolean
  /** watch 代际（分片粒度）：retarget/关闭/降级递增，陈旧回调与未完成 open 序列据此自弃。 */
  watchGeneration: number
  /** 已打开的 watch close 函数（分片重定位 / 引用归零时全部关闭）。 */
  watcherCloses: Array<() => Promise<void>>
  /** 当前 watch 三目标所属的 repoRoot（随 ready 帧解析，变更时重建）。 */
  watchedRepoRoot: string | null
  /** 本分片的防抖定时器（ZCode 防抖窗——分片粒度，窗内连发只触发一次重算）。 */
  debounceTimer: NodeJS.Timeout | null
}

/** 分片工厂：全部运行态按初始值装配（引用归零销毁后再订阅 = 全新分片——R6 拉闸不跨分片生命周期）。 */
function newShard(sessionId: string): WatchShard {
  return {
    sessionId,
    subscribers: new Set(),
    lastFrame: null,
    scopeWorkspaceRoot: null,
    chain: Promise.resolve(),
    draining: false,
    pendingReasons: new Set(),
    running: false,
    episode: new AbortController(),
    degraded: false,
    warned: false,
    watchGeneration: 0,
    watcherCloses: [],
    watchedRepoRoot: null,
    debounceTimer: null,
  }
}

/** 帧推送原因的优先序：同一防抖窗内多个触发合并为一次重算时，取最强原因落帧（scope 首位——即时跟随的迁移帧盖过常规触发）。 */
const REASON_PRIORITY: readonly GitStatusFrameReason[] = ['scope', 'mutation', 'manual', 'change', 'poll']

/** R2 的内容签名：剔除 generatedAt（每次重算必变）后全量结构比对（含 repoRoot——workspaceRoot 迁移的帧不会误丢）。 */
function frameSignature(frame: GitStatusFrame): string {
  if (frame.kind === 'error') {
    return `error:${frame.error.code}:${frame.error.message}`
  }
  const snapshot = frame.snapshot
  return JSON.stringify({
    repoRoot: snapshot.repoRoot,
    branch: snapshot.branch,
    staged: snapshot.staged,
    unstaged: snapshot.unstaged,
    untracked: snapshot.untracked,
    conflicted: snapshot.conflicted,
    clean: snapshot.clean,
  })
}

/** 一次重算失败（含工作区解析不出/非仓库）→ 帧错误投影（wire 面 code+message）。 */
function frameErrorOf(cause: unknown): GitFrameError {
  if (cause instanceof RemoteError) {
    return { code: cause.code, message: cause.message }
  }
  return { code: 'git/git-error', message: cause instanceof Error ? cause.message : String(cause) }
}

/** 从待处理集合取最强原因（一并清空——同一窗内一次重算盖全部触发）。 */
function pickReason(pending: Set<GitStatusFrameReason>): GitStatusFrameReason {
  let chosen: GitStatusFrameReason = 'poll'
  for (const reason of pending) {
    if (REASON_PRIORITY.indexOf(reason) < REASON_PRIORITY.indexOf(chosen)) chosen = reason
  }
  pending.clear()
  return chosen
}

/**
 * 状态监听引擎：sessionId 分片 × 三目标 watch + 防抖 + 轮询兜底 + 引用计数启停 +
 * R1–R6/scope 推送规则。每个分片全部帧计算经自己的单飞管线串行（重算触发合并 +
 * R2 基线一致），StatusEngine 负责扫描去重与三态，本引擎在每次重算前显式按键失效
 * 其 TTL 缓存（watch 事件语义 = 失效信号，dsh workspace-files changes.ts 的失效+重取
 * 范式）。全局只保留一个轮询定时器（遍历活跃分片），分片互不串帧。
 */
export class StatusWatcher {
  private readonly debounceMs: number
  private readonly pollIntervalMs: number
  private readonly watchEnabled: boolean
  private readonly logger: GitLoggerFace | undefined

  /** 分片表（键 = sessionId，§3.5 分片键；引用归零即删除）。 */
  private readonly shards = new Map<string, WatchShard>()
  /** 全局唯一轮询定时器（§3.5：遍历活跃分片 requestSync('poll')；无活跃分片时关闭）。 */
  private pollTimer: NodeJS.Timeout | null = null

  constructor(
    /** 只读 status 引擎（重算真值来源；TTL 缓存由本引擎在每次重算前按键失效）。 */
    private readonly statusEngine: StatusEngine,
    /** 宿主 fs 能力切片；undefined = 能力缺失 → R6 纯轮询。 */
    private readonly fs: GitFsWatchFace | undefined,
    /**
     * 分片重解析通道（§3.5「分片不钉死 scope」）：buildFrame 每帧以分片键 sessionId
     * 现读当前 `GitRepoScope`——会话切换目录 / override 变更后下一次重算即跟随新世界
     * （workspaceRoot 迁移 → 关/重建 watch、清 R2 基线、scope 帧强制通告）。
     */
    private readonly resolveScope: (sessionId: string) => Promise<GitRepoScope>,
    options: StatusWatcherOptions = {},
  ) {
    this.debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS
    this.watchEnabled = options.watchEnabled ?? true
    this.logger = options.logger
  }

  // ── 订阅面 ──────────────────────────────────────────────────────────────

  /**
   * 打开一条状态帧流（`followStatus` 流方法的引擎面）。
   * 分片寻址（§3.5）：`scope.sessionId` 决定流落在哪个分片——同会话多订阅共享一套
   * watch 与基线，不同会话各自独立世界。
   * R1：生成器首帧 = 建立订阅时的当前状态（无条件，不经 R2 门）。
   * 清理：外部 signal abort / 消费者 return（断开）→ 分片引用释放，分片引用归零
   * 销毁其 watch 与防抖定时器（全部分片归零时轮询定时器一并关闭）。
   */
  follow(scope: GitRepoScope, external?: AbortSignal): AsyncIterable<GitStatusFrame> {
    const controller = new AbortController()
    const signal = external === undefined
      ? controller.signal
      : AbortSignal.any([external, controller.signal])
    const subscriber: WatchSubscriber = {
      queue: [], wakeup: null, signal, released: false,
      releasePromise: Promise.resolve(),
    }
    const self = this
    async function* frames(): AsyncIterable<GitStatusFrame> {
      const shard = self.acquire(scope.sessionId, subscriber)
      const onAbort = (): void => { void self.disconnect(shard, subscriber) }
      signal.addEventListener('abort', onAbort, { once: true })
      // 订阅建立前到达的触发（如上行 refresh 在首个消费者 next() 之前入队）在此补踢。
      if (shard.pendingReasons.size > 0) self.kickShardDrain(shard)
      try {
        const initial = await self.computeInitial(shard)
        yield initial
        while (!signal.aborted) {
          if (subscriber.queue.length === 0) {
            await new Promise<void>((resolveWait) => {
              subscriber.wakeup = resolveWait
              // 唤醒句柄登记与队列复查之间无 await（同步段），广播不会漏唤醒。
              if (subscriber.queue.length > 0 || signal.aborted) {
                subscriber.wakeup = null
                resolveWait()
              }
            })
            subscriber.wakeup = null
            continue
          }
          yield subscriber.queue.shift() as GitStatusFrame
        }
      } finally {
        signal.removeEventListener('abort', onAbort)
        await self.disconnect(shard, subscriber)
      }
    }
    return frames()
  }

  /**
   * R5 manual：显式刷新（无条件推帧——内容未变也推，客户端失步后重同步用）。
   * 分片寻址（§3.5「uplink 按分片」）：带 scope 只打该分片；缺省（c4 wire 面尚无
   * scope 的过渡通道）广播全部分片——R5 是失步重同步语义，多刷无害（各分片独立管线）。
   */
  refresh(scope?: GitRepoScope): void {
    if (scope === undefined) {
      this.requestAllShards('manual')
      return
    }
    this.requestSync(scope.sessionId, 'manual')
  }

  /**
   * R3 mutation：本插件写操作完成后的失效入口（写面 afterWrite(scope) 接线）。
   * 分片广播（§3.5）：对所有活跃分片 requestSync('mutation')——N 小、R2 去重兜住
   * 无变化分片（0.5.x 再按 repoRoot 收窄）；`scope` 参数当前仅占位（收窄后的寻址键）。
   * 重算受 R2 约束——净效果为零的写（如 stage 后立刻 unstage）不产生帧。
   */
  notifyMutation(_scope?: GitRepoScope): void {
    this.requestAllShards('mutation')
  }

  /**
   * 事件的分片寻址触发入口（§3.5 即时跟随）：index.ts 的 session/event 监听在
   * workspace-root/change 事件时以 `requestSync(session.id, 'scope')` 调用。分片
   * 不存在（该会话无订阅者）时为 no-op——订阅建立时的 R1 initial 已携带最新世界，
   * 无语义损失；存在时下一次重算重解析出新 workspaceRoot → scope 帧（R2 旁路）。
   */
  requestSync(sessionId: string, reason: GitStatusFrameReason): void {
    const shard = this.shards.get(sessionId)
    if (shard === undefined) return
    this.requestShardSync(shard, reason)
  }

  /** 观测面：当前订阅数（全部分片之和）。 */
  get subscriberCount(): number {
    let total = 0
    for (const shard of this.shards.values()) total += shard.subscribers.size
    return total
  }

  /** 观测面：当前打开的 watch 数（全部分片之和；引用计数断言用）。 */
  get openWatcherCount(): number {
    let total = 0
    for (const shard of this.shards.values()) total += shard.watcherCloses.length
    return total
  }

  /** 观测面：任一活跃分片是否已降级纯轮询（R6 / watchEnabled=false / fs 能力缺失）。 */
  get degradedToPolling(): boolean {
    for (const shard of this.shards.values()) {
      if (shard.degraded) return true
    }
    return false
  }

  /** 观测面：活跃分片数（§3.5 分片生命周期断言用）。 */
  get shardCount(): number {
    return this.shards.size
  }

  /** 观测面：全局轮询定时器是否在跑（§3.5「全局只留一个轮询定时器」的生命周期锚——定时器本体是引擎单字段，双分片也只有一个）。 */
  get pollTimerActive(): boolean {
    return this.pollTimer !== null
  }

  // ── 分片生命周期（引用计数） ────────────────────────────────────────────

  /** 取分片并计数订阅：不存在则创建；首个订阅 start 该分片（含全局轮询定时器兜底）。 */
  private acquire(sessionId: string, subscriber: WatchSubscriber): WatchShard {
    let shard = this.shards.get(sessionId)
    if (shard === undefined) {
      shard = newShard(sessionId)
      this.shards.set(sessionId, shard)
    }
    shard.subscribers.add(subscriber)
    if (shard.subscribers.size === 1) this.startShard(shard)
    return shard
  }

  /**
   * 订阅断开（幂等）：分片引用计数按订阅者逐个释放（acquire 每订阅 +1，disconnect
   * 每订阅 −1，归零即 stopShard）——首跑实测踩坑：只在「末个订阅者」释放一次会让计数
   * 永不归零、watch 永不关闭。abort 路径（onAbort 的 fire-and-forget）与生成器 finally
   * 竞争时，后到者 await 同一个收尾 promise——保证调用方（如测试的 pump.stop）能等到
   * watch close 与定时器清理**全部完成**，不留悬挂句柄（Windows 句柄不释放会让临时
   * 目录删除 EBUSY）。
   */
  private disconnect(shard: WatchShard, subscriber: WatchSubscriber): Promise<void> {
    if (subscriber.released) return subscriber.releasePromise
    subscriber.released = true
    shard.subscribers.delete(subscriber)
    const wakeup = subscriber.wakeup
    subscriber.wakeup = null
    subscriber.releasePromise = (async () => {
      if (shard.subscribers.size === 0) await this.stopShard(shard)
    })()
    wakeup?.()
    return subscriber.releasePromise
  }

  /** 分片启用期开启：复位基线/解析锚/watch 代际；watch 三目标等首个 ready 帧给出 repoRoot。 */
  private startShard(shard: WatchShard): void {
    shard.running = true
    shard.episode = new AbortController()
    shard.lastFrame = null
    shard.scopeWorkspaceRoot = null
    shard.watchedRepoRoot = null
    shard.pendingReasons.clear()
    this.ensurePollTimer()
    if (!this.watchEnabled) {
      // 配置关闭：纯轮询是显式意图，不算故障（info 级，不触发 R6 warn）。
      shard.degraded = true
      this.logger?.info('git watcher: watchEnabled=false — poll-only')
      return
    }
    if (this.fs === undefined) {
      this.degradeShardToPolling(shard, 'fs capability unavailable on this host context')
    }
  }

  /**
   * 分片启用期关闭（§3.5「引用归零关闭该分片 watcher 与定时器」）：分片防抖定时器/
   * 未决触发/基线/解析锚全部复位，watch 全关，分片从表删除；无活跃分片时全局轮询
   * 定时器一并关闭（空转无意义）。
   */
  private async stopShard(shard: WatchShard): Promise<void> {
    shard.running = false
    if (shard.debounceTimer !== null) {
      clearTimeout(shard.debounceTimer)
      shard.debounceTimer = null
    }
    shard.pendingReasons.clear()
    shard.episode.abort()
    await this.closeShardWatchers(shard)
    shard.lastFrame = null
    shard.watchedRepoRoot = null
    shard.scopeWorkspaceRoot = null
    this.shards.delete(shard.sessionId)
    if (this.shards.size === 0 && this.pollTimer !== null) {
      clearInterval(this.pollTimer)
      this.pollTimer = null
    }
  }

  /**
   * 全局轮询定时器（§3.5「全局只留一个轮询定时器」）：幂等创建（引擎单字段——
   * 任意多活跃分片也只有一个）；到期遍历活跃分片各 requestSync('poll')，requestSync
   * 的订阅守卫会跳过断开进行中（subscribers 已空）的残留分片。
   */
  private ensurePollTimer(): void {
    if (this.pollTimer !== null) return
    const timer = setInterval(() => {
      for (const shard of [...this.shards.values()]) this.requestShardSync(shard, 'poll')
    }, this.pollIntervalMs)
    timer.unref()
    this.pollTimer = timer
  }

  // ── 帧计算与广播（分片内单飞管线） ──────────────────────────────────────

  private serializeShard<T>(shard: WatchShard, task: () => Promise<T>): Promise<T> {
    const run = shard.chain.then(task, task)
    shard.chain = run.then(() => undefined, () => undefined)
    return run
  }

  /** R1 的每个订阅初始帧：串行进分片管线，无条件交付，并充当该分片 R2 的首个基线（若尚无）。 */
  private computeInitial(shard: WatchShard): Promise<GitStatusFrame> {
    return this.serializeShard(shard, async () => {
      const frame = await this.buildShardFrame(shard, 'initial')
      if (shard.lastFrame === null) shard.lastFrame = frame
      return frame
    })
  }

  /** 分片内触发登记：无订阅者直接丢弃；有则入未决集合并踢单飞管线。 */
  private requestShardSync(shard: WatchShard, reason: GitStatusFrameReason): void {
    if (shard.subscribers.size === 0) return
    shard.pendingReasons.add(reason)
    this.kickShardDrain(shard)
  }

  /** 分片广播入口：全部分片各 requestSync 一个原因（notifyMutation 的 mutation / 无参 refresh 的 manual 走这里）。 */
  private requestAllShards(reason: GitStatusFrameReason): void {
    for (const shard of [...this.shards.values()]) this.requestShardSync(shard, reason)
  }

  /** 分片单飞重算：管线空闲才进，pending 里的触发在循环内全部消化（防抖后的合并点）。 */
  private kickShardDrain(shard: WatchShard): void {
    if (shard.draining) return
    shard.draining = true
    void this.serializeShard(shard, async () => {
      try {
        while (shard.pendingReasons.size > 0) {
          const reason = pickReason(shard.pendingReasons)
          const frame = await this.buildShardFrame(shard, reason)
          // R2 变化才推：manual / scope 旁路（R5 失步重同步与 §3.5 即时跟随的迁移帧
          // 必须无条件通告——客户端签名含 repoRoot，同签名帧不会误丢）。
          if (reason !== 'manual' && reason !== 'scope' && shard.lastFrame !== null
            && frameSignature(frame) === frameSignature(shard.lastFrame)) {
            continue
          }
          this.broadcastShard(shard, frame)
        }
      } finally {
        shard.draining = false
      }
      // finally 与本检查之间触发的新原因由本行兜底（否则要等下一次外部触发）。
      if (shard.pendingReasons.size > 0) this.kickShardDrain(shard)
    })
  }

  /** 广播：更新本分片 R2 基线并投递给该分片全部订阅者（唤醒挂起的生成器）——分片互不串帧。 */
  private broadcastShard(shard: WatchShard, frame: GitStatusFrame): void {
    shard.lastFrame = frame
    for (const subscriber of [...shard.subscribers]) {
      subscriber.queue.push(frame)
      const wakeup = subscriber.wakeup
      if (wakeup !== null) {
        subscriber.wakeup = null
        wakeup()
      }
    }
  }

  /**
   * 一次重算：按分片键重解析 scope → 失效 status 缓存 → 扫描 → 帧；就绪帧顺带驱动
   * 该分片三目标 retarget。
   */
  private async buildShardFrame(shard: WatchShard, reason: GitStatusFrameReason): Promise<GitStatusFrame> {
    let scope: GitRepoScope
    let state: StatusState
    try {
      // 分片不钉死 scope（§3.5）：每帧经注入通道按分片键重解析——会话切换目录 /
      // override 变更在下一次重算即跟随；解析失败（override 失效 / 无会话目录）与
      // 扫描三态同样投影错误帧，流不断开。
      scope = await this.resolveScope(shard.sessionId)
      // 0.5.0 提交序列 3（计划 §3.4）：重算前按键失效（原全局 invalidate()）——
      // watcher 重算是新鲜度权威，本仓条目必逐、重扫必回填；别的仓库缓存条目不受
      // 惊动（纪元全局递增只让他们在飞扫描丢一次回填，无害）。失效挪到 resolveScope
      // 之后：scope 解析失败时本就出错误帧、无扫描发生，旧条目 TTL 兜底无正确性影响。
      this.statusEngine.invalidate(scope)
      state = await this.statusEngine.current(scope)
    } catch (cause) {
      // 工作区解析不出（git/session-workspace-unresolved / git/scope-unavailable）等：
      // 错误帧，流不断开（解析锚不动——解析失败不改变分片的世界认知）。
      return { kind: 'error', reason, error: frameErrorOf(cause) }
    }
    // workspaceRoot 迁移（分片世界换了）：关/重建 watch、清 R2 基线——scope 帧本身
    // 旁路 R2（§3.5 强制出帧），清基线保证迁移后的 change/poll 帧不被旧世界基线误吞
    // （同 repoRoot 的不同 workspaceRoot 迁移场景下签名可能逐字节相同）。
    if (shard.scopeWorkspaceRoot !== null && shard.scopeWorkspaceRoot !== scope.workspaceRoot) {
      shard.lastFrame = null
      shard.watchedRepoRoot = null
      void this.closeShardWatchers(shard)
    }
    shard.scopeWorkspaceRoot = scope.workspaceRoot
    if (state.availability !== 'ready') {
      const error = state.error
      return { kind: 'error', reason, error: { code: error.code, message: error.message } }
    }
    const snapshot = state.snapshot
    this.retargetShardWatchers(shard, snapshot.repoRoot)
    return { kind: 'status', reason, snapshot }
  }

  // ── 三目标 watch（R6 降级在此实现；全部分片内逻辑） ─────────────────────

  private retargetShardWatchers(shard: WatchShard, repoRoot: string): void {
    if (shard.watchedRepoRoot === repoRoot) return
    shard.watchedRepoRoot = repoRoot
    if (!shard.running || shard.degraded || this.fs === undefined) return
    void this.openShardWatchers(shard, repoRoot)
  }

  /**
   * 三目标：`<该分片 repoRoot>/.git/index`（staging 区写：add/commit/stage/reset），
   * `<repoRoot>/.git/HEAD`（切分支/detach），`<repoRoot>`（目录 depth:0，顶层直接子项）。
   * .git 内部超出 depth 0 不产生根目标事件（fs-local 实读，map §4.2）——根目标对
   * .git 的持续变动天然免疫；单目标 resolve 失败（如 unborn 仓库尚无 index）只跳过
   * 该目标交轮询兜底，**不构成 R6**；watch 本体拒绝/抛错/回调报错 → 该分片 R6 全局降级。
   */
  private async openShardWatchers(shard: WatchShard, repoRoot: string): Promise<void> {
    const fs = this.fs
    if (fs === undefined) return
    // 先关旧代际（closeShardWatchers 递增代际使其回调全部失效），再领取本轮代际——
    // 否则本轮代际会被自己的 closeShardWatchers 立即作废（首跑实测踩坑：三目标永不打开）。
    await this.closeShardWatchers(shard)
    const generation = ++shard.watchGeneration
    if (!shard.running || generation !== shard.watchGeneration) return
    const targets: ReadonlyArray<{ path: string; label: string }> = [
      { path: join(repoRoot, '.git', 'index'), label: '.git/index' },
      { path: join(repoRoot, '.git', 'HEAD'), label: '.git/HEAD' },
      { path: repoRoot, label: 'repoRoot' },
    ]
    for (const target of targets) {
      if (!shard.running || generation !== shard.watchGeneration) return
      let resolved: unknown
      try {
        resolved = await fs.resolve(target.path, { signal: shard.episode.signal })
      } catch (cause) {
        this.logger?.debug(
          `git watcher: target unavailable (${target.label}): ${cause instanceof Error ? cause.message : String(cause)}`,
        )
        continue
      }
      try {
        const close = await fs.watch(resolved, (error) => {
          if (generation !== shard.watchGeneration || !shard.running) return
          if (error !== undefined) {
            this.degradeShardToPolling(shard, `watcher error on ${target.label}: ${error.message}`)
            return
          }
          if (shard.degraded) return
          this.scheduleShardDebounce(shard)
        }, shard.episode.signal)
        if (generation !== shard.watchGeneration || !shard.running) {
          await close()
          return
        }
        shard.watcherCloses.push(close)
      } catch (cause) {
        if (!shard.running || shard.episode.signal.aborted) return
        // R6：watch 能力拒绝（基类默认实现/ssh 世界）或初始化失败 → warn 一次转纯轮询。
        this.degradeShardToPolling(shard, `watch rejected for ${target.label}: ${
          cause instanceof Error ? cause.message : String(cause)}`)
        return
      }
    }
  }

  /** ZCode 防抖窗（fileWatcherService.ts:78-92 结构）：窗内连发只触发一次重算（分片粒度）。 */
  private scheduleShardDebounce(shard: WatchShard): void {
    if (shard.debounceTimer !== null) clearTimeout(shard.debounceTimer)
    shard.debounceTimer = setTimeout(() => {
      shard.debounceTimer = null
      this.requestShardSync(shard, 'change')
    }, this.debounceMs)
  }

  /** R6（分片粒度）：拉闸（warn 仅一次）——关该分片全部 watch；后续失效回调被回调侧的 degraded 闸忽略。 */
  private degradeShardToPolling(shard: WatchShard, reason: string): void {
    void this.closeShardWatchers(shard)
    if (shard.degraded) return
    shard.degraded = true
    if (!shard.warned) {
      shard.warned = true
      this.logger?.warn(`git watcher degraded to poll-only (R6, warn-once): ${reason}`)
    }
  }

  private async closeShardWatchers(shard: WatchShard): Promise<void> {
    shard.watchGeneration += 1
    const closes = shard.watcherCloses
    shard.watcherCloses = []
    await Promise.allSettled(closes.map(close => close()))
  }
}
