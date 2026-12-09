/**
 * client 侧测试公共设施（收纳三份 spec 的内联假实现副本——只做收纳，行为面不变）：
 *   - FakeStream 内存流：原 git-status-source.spec:15± 与 changes-store.spec:19± 的
 *     队列驱动版两份 + graph-store.spec:44± 的不驱动精简版一份。队列版是超集
 *     （push 推帧 / sent 上行记录 / disposed 计数齐备）；graph-store 的套件不驱动流，
 *     收敛后「dispose 后迭代器 done」的外显行为与原精简版一致。
 *   - 假快照工厂 mkSnapshot/statusFrame/errorFrame：原 git-status-source 与
 *     changes-store 各持一份副本。两文件的 mkSnapshot 缺省 branch 三键不同
 *     （upstream 'origin/main'/0/0 vs null）——两文件均不断言这三键的值，且
 *     snapshotSignature 只做同文件内一致性比较，收敛为 status-source 侧原形后
 *     观测等价（changes-store 的 revision 流内部自洽不变）。
 * 断言纪律不变：spec §3.2「测试 = 内存假实现」。
 *
 * **0.5.0 会话池化扩面**（提交序列 7；计划 v3 §7.2「会话池隔离」各 spec 共用）：
 * FakeStream 增 `fail(error)`（网关 error 帧在 client 侧的形态——迭代器内抛出）；
 * 新增 FakePoolRpc（GIT_NAMESPACE_METHODS 全键假 rpc——`followStatus(sessionId)` 开
 * 逐会话流，其余方法按覆盖表应答、未覆盖 fail-loud）、`settle` 排空与 RemoteError
 * 结构替身 `mkRemoteError`。
 */

import { createElement } from 'react'
import type { ReactNode } from 'react'
import type { GitFollowCommand, GitStatusFrame, GitStatusSnapshot } from 'dsh-gitkit/types'
import type { GitStreamHandle } from '../../src/client/remote/mount.ts'
import { GIT_NAMESPACE_METHODS } from '../../src/client/remote/mount.ts'
import { gitZh } from '../../src/client/locales.ts'

/** 内存流句柄：队列 + 唤醒；记录上行（sent）与 dispose 次数；push 供用例推帧驱动源。 */
export class FakeStream implements GitStreamHandle<GitStatusFrame, GitFollowCommand> {
  readonly sent: GitFollowCommand[] = []
  disposed = 0
  private readonly queue: GitStatusFrame[] = []
  private readonly waiters: Array<() => void> = []
  private finished = false
  /** 待抛的终止错误（队列排空后迭代器以它 reject——网关 error 帧的 client 侧形态）。 */
  private failure: unknown = undefined
  private failing = false

  push(frame: GitStatusFrame): void {
    this.queue.push(frame)
    this.flushWaiters()
  }

  /**
   * 让迭代器在队列排空后以该错误抛出（DSH gateway client 的 stream-client 对网关 error
   * 帧的行为：`throw new RemoteError(frame.error.code, …)`——流在迭代器内终止）。
   */
  fail(error: unknown): void {
    this.failure = error
    this.failing = true
    this.flushWaiters()
  }

  send(item: GitFollowCommand): void { this.sent.push(item) }
  end(): void { /* 半关上行——假实现只记录语义面之外的行为 */ }
  dispose(): void {
    this.disposed += 1
    this.finished = true
    this.flushWaiters()
  }

  [Symbol.asyncIterator](): AsyncIterator<GitStatusFrame> {
    return {
      next: async (): Promise<IteratorResult<GitStatusFrame>> => {
        for (;;) {
          const frame = this.queue.shift()
          if (frame !== undefined) return { done: false, value: frame }
          if (this.failing) {
            this.failing = false
            throw this.failure
          }
          if (this.finished) return { done: true, value: undefined }
          await new Promise<void>((resolve) => { this.waiters.push(resolve) })
        }
      },
    }
  }

  private flushWaiters(): void {
    for (const waiter of this.waiters.splice(0)) waiter()
  }
}

/** 假快照（GitStatusSnapshot 全量形状；overrides 就地覆盖缺省）。 */
export function mkSnapshot(overrides: Partial<GitStatusSnapshot> = {}): GitStatusSnapshot {
  return {
    repoRoot: 'D:/repo',
    generatedAt: new Date().toISOString(),
    branch: {
      name: 'main', oid: 'a'.repeat(40), abbrevOid: 'aaaaaaa', upstream: 'origin/main',
      ahead: 0, behind: 0, detached: false, unborn: false,
    },
    staged: [], unstaged: [], untracked: [], conflicted: [], clean: true,
    workspaceOverride: false,
    ...overrides,
  }
}

/** status 帧（R2 change 推送形状）。 */
export function statusFrame(snapshot: GitStatusSnapshot): GitStatusFrame {
  return { kind: 'status', reason: 'change', snapshot }
}

/** error 帧（不可用投影/R6 降级用例）。 */
export function errorFrame(code: string): GitStatusFrame {
  return { kind: 'error', reason: 'poll', error: { code, message: `boom: ${code}` } }
}

// ── 0.5.0 会话池测试设施（计划 v3 §7.2「会话池隔离」各 spec 共用）────────────────

/** 假 rpc 的一次调用记录（方法名 + 逐位实参——scope 首参断言用）。 */
export interface PoolRpcCall {
  method: string
  args: unknown[]
}

/**
 * 会话池的全量假 rpc（GIT_NAMESPACE_METHODS 全键）：`followStatus(sessionId)` 开出
 * 逐会话记录的 FakeStream；其余方法按 `handlers` 覆盖表应答——**未覆盖即 fail-loud**
 * （用例只该触发它声明的调用；意外调用 = 消费面漂移）。全部调用按序记录到 `calls`。
 */
export class FakePoolRpc {
  readonly calls: PoolRpcCall[] = []
  /** sessionId → 该会话开出的流（按开流序）。 */
  readonly streams = new Map<string, FakeStream[]>()
  /** followStatus 的拒绝计划（载波失败用例；null = 正常开流）。 */
  followFailure: Error | null = null
  /** 方法覆盖表（键 = GIT_NAMESPACE_METHODS 成员，followStatus 除外）。 */
  readonly handlers: Partial<Record<string, (...args: unknown[]) => unknown>> = {}

  constructor() {
    // followStatus 之外的清单方法逐一装上记录 + 覆盖表分发（未覆盖 = fail-loud 拒绝）。
    for (const name of GIT_NAMESPACE_METHODS) {
      if (name === 'followStatus') continue
      Object.defineProperty(this, name, {
        value: (...args: unknown[]) => {
          this.calls.push({ method: name, args })
          const handler = this.handlers[name]
          if (handler === undefined) {
            return Promise.reject(new Error(`FakePoolRpc: unexpected ${name} call (no handler registered)`))
          }
          return Promise.resolve(handler(...args))
        },
      })
    }
  }

  followStatus(sessionId: string): Promise<GitStreamHandle<GitStatusFrame, GitFollowCommand>> {
    this.calls.push({ method: 'followStatus', args: [sessionId] })
    if (this.followFailure !== null) return Promise.reject(this.followFailure)
    const stream = new FakeStream()
    const list = this.streams.get(sessionId) ?? []
    list.push(stream)
    this.streams.set(sessionId, list)
    return Promise.resolve(stream)
  }

  /** 某会话的最新流（无 ⇒ fail loud）。 */
  streamOf(sessionId: string): FakeStream {
    const stream = this.streams.get(sessionId)?.at(-1)
    if (stream === undefined) throw new Error(`FakePoolRpc: no stream opened for ${sessionId}`)
    return stream
  }

  /** 某方法的调用实参序列（缺失即空）。 */
  callsOf(method: string): unknown[][] {
    return this.calls.filter((call) => call.method === method).map((call) => call.args)
  }

  /**
   * 注册覆盖（链式）。处理器签名由用例自定（scope 方法 = `(sessionId, …实参)`；
   * 豁免方法 = 原实参）——形参以 `never[]` 承接：任意具体签名都可赋值（strictFunctionTypes
   * 下 `(sessionId: string) => …` 不可赋给 `(...args: unknown[])`）。
   */
  on(name: string, handler: (...args: never[]) => unknown): this {
    this.handlers[name] = handler as (...args: unknown[]) => unknown
    return this
  }
}

/** 排空微任务/宏任务（开流 + 订阅回调的异步落地）。 */
export async function settle(): Promise<void> {
  for (let at = 0; at < 4; at++) await new Promise<void>((resolve) => { setTimeout(resolve, 0) })
}

/**
 * 过线 Remote 失败的最小结构替身（DSH typert-protocol RemoteError 的判别面——
 * `isDSHRemoteError: true` 标记 + 字符串 `code`，按结构判别绝不 instanceof）。
 */
export function mkRemoteError(code: string, message: string): Error & { code: string; isDSHRemoteError: true } {
  return Object.assign(new Error(message), { name: 'RemoteError', code, isDSHRemoteError: true as const })
}

// ── 组件体静态渲染设施（react-dom/server；本仓无 jsdom/testing-library，effect 半不可驱动）──

/** zh 真词典 t（locales.ts 零 import，进程内直接求值安全——graph-error-surfaces.spec 范式）。
 *  调用点以 `as unknown as TranslateNS<'git'>` 对齐框架词典类型。 */
export function zhT(key: string, params?: Record<string, unknown>): string {
  const template = (gitZh as Record<string, string>)[key] ?? key
  return template.replaceAll(/\{(\w+)\}/gu, (_, name: string) => String(params?.[name] ?? `{${name}}`))
}

/**
 * `@deepseek-ai/dsh-client-ui-primitives` 的具名桩工厂（vi.mock 的 factory 体——须在
 * 各 spec 文件内调用 `vi.mock(path, async () => (await import('./support.ts')).uiPrimitivesStub())`；
 * 工厂不能引用 spec 顶层变量，故经异步 import 取本函数）。真机走注入 require 的
 * externals（本仓未装 peer）；七个具名 = client 源码从该包引入的全部运行期符号。
 * 三个「壳」原语透传其内容，让组件的业务标记可被静态渲染断言：Modal 渲染 children
 * （open=false ⇒ null）、Menu 渲染 anchor、Button 渲染 children；其余空渲染。
 */
export function uiPrimitivesStub(): Record<string, unknown> {
  return {
    // Modal：footer + children 依序透传（对话框的确认按钮在 footer 槽）。
    Modal: (props: { open?: boolean; footer?: ReactNode; children?: ReactNode }): ReactNode =>
      (props.open === false ? null : createElement('dsh-modal-stub', null, props.footer, props.children)),
    Menu: (props: { anchor?: ReactNode }): ReactNode => props.anchor ?? null,
    // Button：其余 props 透传到 <button>（data-* 测试锚、disabled、onClick 都保留）。
    Button: ({ children, ...rest }: { children?: ReactNode } & Record<string, unknown>): ReactNode =>
      createElement('button', rest, children),
    Checkbox: (): null => null,
    Input: (): null => null,
    languageForPath: () => null,
    useCodeHighlighter: () => () => undefined,
  }
}
