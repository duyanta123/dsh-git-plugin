/**
 * dsh-gitkit — 工作区状态源（spec §3.2 范式 A + 本模块 ask §②；0.5.0 会话池化）。
 *
 * 数据缓存用裸 observable：`createSnapshotStore`（@deepseek-ai/dsh-client-store 引擎，
 * zustand vanilla + immer —— map §3.4 范式 A，ui-deliverables HostReadStore 同构）。
 * **0.5.0 提交序列 7（计划 v3 §3.7）**：root 作用域单例 → **会话池每会话实例**——
 * 构造带 `sessionId`，数据面开 `rpc.followStatus(sessionId, signal)` 的本会话分片流；
 * 实例生命周期由 session-pool 的 acquire/release 引用计数管理（refs 归零 dispose），
 * 模块级 store 句柄禁止——本工厂每次调用产独立实例。
 *
 * 数据面 = ④-D 的 `git followStatus` 流（typert stream；R1–R6 帧）。消费规则：
 *
 *  - **代际（generation）丢帧**：每代流持一个单调代际号；`reset()`（connection/reset）
 *    与 `dispose()` 递增代际并 dispose 旧句柄——旧流在清空竞态里迟到的帧一律丢弃
 *    （绝不覆盖新代际的状态）。
 *  - **revision 丢帧**：`state.revision` 只对**被接受**的帧递增；剔除 `generatedAt` 的
 *    内容签名与上一帧相同的帧被丢弃（spec §2.3「client 侧消费契约」块的快照比对口径），
 *    不写 store、不 bump revision、不触发渲染（host R5 manual 的无条件帧与 R1 重放
 *    由此幂等）。
 *  - **错误以帧通告**：`GitStatusFrame` 的 error 分支落 `statusError` + `repo.available`
 *    投影（不可用三码——error-map.UNAVAILABLE_CODES：no-repository /
 *    session-workspace-unresolved / **scope-unavailable**，0.5.0 把后者与前者同列，
 *    计划 v3 §3.7 错误映射行）；流不断开，仓库就绪后的下一帧 status 自然恢复
 *    （watcher R1' 语义）。
 *  - **流以错误终止**（0.5.0）：网关 RemoteError 在流迭代器内抛出（如开流即
 *    `git/scope-unavailable`——会话/目录不可解析），码经 causeCode 原样透传；域码属
 *    不可用类时与错误帧同列做不可用投影，否则保留既有状态等 reset/refresh 重开。
 *  - **connection/reset 重订**：`reset()` 清空全部状态（回到 checking）并立即重开流
 *    （spec §2.3 client 表「全缓存清空 + 立即重拉」；ui-deliverables HostReadStore.reset
 *    的 generation 语义同构）。
 *  - **R5 manual**：`refresh()` 在流开着时走上行 `{type:'refresh'}`；流未开（启动失败
 *    /载波断）时退化为重开流（重试路径）。
 *  - **dispose 是终结**（0.5.0 评审修复）：置终结位后 start / refresh / reset /
 *    projectUnavailable 一律 no-op——条目出池后迟到的写后刷新不得重开流（池够不到的
 *    僵尸流，计划 v3 §9 R4）；在途的开流由代际比对兜住（迟到的句柄立即 dispose）。
 */

import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { GitFollowCommand, GitStatusFrame, GitStatusSnapshot } from 'dsh-gitkit/types'
import { isUnavailableCode } from '../error-map.js'
import type { GitErrorLike, GitRpcFace, GitStreamHandle } from '../remote/mount.js'
import { causeCode, causeMessage } from '../rpc-error.js'

/** 状态源快照（store 形状；范式 A 数据缓存）。 */
export interface GitStatusSourceState {
  /** 工作区可用性投影（[清单 54] header 空态的依据）。 */
  repo: { available: boolean; root: string | null; checking: boolean }
  /** 最近一帧工作区快照；尚未就绪/不可用时 null。 */
  status: GitStatusSnapshot | null
  /** 最近一帧的域错误投影（帧通告不断流）。 */
  statusError: GitErrorLike | null
  /** 被接受的帧计数（丢帧不计数；tests/git-status-source.spec 断言）。 */
  revision: number
  /** followStatus 流是否开着（含挂载等待中）。 */
  streaming: boolean
}

/** 状态源（store + 命令面）。 */
export interface GitStatusSource {
  readonly store: SnapshotStore<GitStatusSourceState>
  /** 打开首代流（幂等：已开着则 no-op；会话池 acquire 铸条目时调用；dispose 后 no-op）。 */
  start(): void
  /** R5 manual：上行刷新；流未开时退化为重开流。**dispose 后 no-op**（迟到的写后刷新不重开流）。 */
  refresh(): void
  /** connection/reset：全缓存清空 + 立即重订（新代际；旧代际帧全部丢弃；会话池 resetAll 逐条目调；dispose 后 no-op）。 */
  reset(): void
  /**
   * 终结（幂等）：置终结位 + 递增代际 + dispose 句柄。**之后 start / refresh / reset /
   * projectUnavailable 一律 no-op**——实例不可复活（会话池 release 归零 / disposeAll
   * 清理半；重新 acquire 铸的是新实例）。
   */
  dispose(): void
  /**
   * P3-8：mount 失败的错误投影（apply 半在 mountGitRemote reject 时调用——
   * 状态面落 `gateway/service-unavailable` 同形 + repo 不可用投影；不抛不弃，
   * UI 由重试动作走 refresh 重试（apply 半的 onOpenFailed 会一并重试 mount）。
   */
  projectUnavailable(cause: unknown): void
}

const INITIAL_STATE: GitStatusSourceState = {
  repo: { available: false, root: null, checking: true },
  status: null,
  statusError: null,
  revision: 0,
  streaming: false,
}

/**
 * 快照内容签名（spec §2.3「client 侧消费契约」块的快照比对口径——generatedAt 每次
 * 重算必变，**剔除后**比对
 * 才可能判等）。字段集与 host watcher.frameSignature 的 snapshot 半**同粒度**：
 * repoRoot + branch + 四组**路径数组**（staged/unstaged/untracked/conflicted，非计数！）
 * + clean。只比「oid + 分组计数」会漏掉路径置换（staged=[a.ts]→[b.ts] 计数不变）：
 * host 按全量签名判「有变化」推新帧，client 侧判重丢帧 ⇒ 渲染面滞后（P1 修复回归：
 * tests/git-status-source.spec「路径置换」用例）。
 */
export function snapshotSignature(snapshot: GitStatusSnapshot): string {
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

/** 创建状态源（工厂——模块级句柄禁止，map §3.4；0.5.0 起每会话一实例）。
 *  `sessionId`：本状态源归属的会话（followStatus 分片键——wire 只传身份）。
 *  `hooks.onOpenFailed`：流打开失败（载波/命名空间缺席）后的回调（V2 批次四 P3-8：
 *  apply 半用它触发 mount 重试——mount 失败不再裸 reject 打断 fiber，plan §6.6）。 */
export function createGitStatusSource(
  rpc: GitRpcFace,
  sessionId: string,
  hooks?: { onOpenFailed?(cause: unknown): void },
): GitStatusSource {
  const store = createSnapshotStore<GitStatusSourceState>({ ...INITIAL_STATE, repo: { ...INITIAL_STATE.repo } })
  let generation = 0
  let handle: GitStreamHandle<GitStatusFrame, GitFollowCommand> | null = null
  /**
   * 终结位（dispose 后恒 true）。置位后 start / refresh / reset / projectUnavailable
   * 一律 no-op——**条目出池后迟到的回调不得重开流**：写操作的收尾在 `await call()`
   * 之后才调 `status.refresh()`（git-changes-store 的写后失效、组件闭包的 init /
   * patch / switchBranch），而「写 RPC 在途时会话切换 / 最后持有者卸载」会让条目先
   * 归零 dispose；若 refresh 仍可 open()，重开的流不再被会话池持有，resetAll /
   * disposeAll 都够不到它（僵尸流 + host 侧该会话分片的轮询与 watcher 一直跑到
   * connection/reset 或刷新页面——计划 v3 §9 R4「会话池泄漏/重复流」）。
   */
  let disposed = false

  function set(mutate: (draft: GitStatusSourceState) => void): void {
    store.update(mutate)
  }

  /** 代际内消费一帧；返回是否被接受（丢帧 = false）。 */
  function applyFrame(frame: GitStatusFrame): boolean {
    if (frame.kind === 'error') {
      // 不可用投影（error-map.isUnavailableCode 三码同列——0.5.0 计划 v3 §3.7 错误映射行）。
      const unavailable = isUnavailableCode(frame.error.code)
      set((s) => {
        s.statusError = { code: frame.error.code, message: frame.error.message }
        if (unavailable) {
          s.repo = { available: false, root: null, checking: false }
          s.status = null
        }
        s.revision += 1
      })
      return true
    }
    const snapshot = frame.snapshot
    // revision 丢帧（内容重复）：与上一接受帧同签名 ⇒ 不写不计数。
    // 快照取局部变量——两次 getSnapshot 各自取值无法窄化（原 `as GitStatusSnapshot`
    // 断言由此而生），单次读取后 `!== null` 窄化自然生效。
    const previous = store.getSnapshot().status
    if (previous !== null && snapshotSignature(previous) === snapshotSignature(snapshot)) {
      return false
    }
    set((s) => {
      s.status = snapshot
      s.statusError = null
      s.repo = { available: true, root: snapshot.repoRoot, checking: false }
      s.revision += 1
    })
    return true
  }

  function open(): void {
    const gen = ++generation
    set((s) => { s.streaming = true })
    void (async () => {
      let stream: GitStreamHandle<GitStatusFrame, GitFollowCommand>
      try {
        // 0.5.0：开本会话分片流（lookup wire 只传 gitRepoScopeId = sessionId）。
        stream = await rpc.followStatus(sessionId)
      } catch (cause) {
        if (gen !== generation) return
        set((s) => {
          s.streaming = false
          s.statusError = { code: causeCode(cause), message: causeMessage(cause) }
        })
        // P3-8：开流失败通知装配半（mount 重试钩子；缺省 no-op 保持旧签名兼容）。
        hooks?.onOpenFailed?.(cause)
        return
      }
      if (gen !== generation) {
        stream.dispose()
        return
      }
      handle = stream
      try {
        for await (const frame of stream) {
          if (gen !== generation) return
          applyFrame(frame)
        }
        // host/载波正常收尾：流结束（保持既有状态，等待 reset/refresh 重开）。
        if (gen === generation) set((s) => { s.streaming = false })
      } catch (cause) {
        // 流以错误终止：网关 RemoteError 在迭代器内抛出（码经 causeCode 原样透传——
        // 如开流即 git/scope-unavailable：会话/目录不可解析）。域码属不可用类时与
        // 错误帧**同列**做不可用投影（计划 v3 §3.7）——UI 不永驻「检查中」，旧快照
        // （已不可解析的作用域）不冒充现状。
        if (gen === generation) {
          const code = causeCode(cause)
          const unavailable = isUnavailableCode(code)
          set((s) => {
            s.streaming = false
            s.statusError = { code, message: causeMessage(cause) }
            if (unavailable) {
              s.repo = { available: false, root: null, checking: false }
              s.status = null
            }
          })
        }
      } finally {
        if (handle === stream) handle = null
      }
    })()
  }

  return {
    store,
    start() {
      if (disposed || handle !== null) return
      open()
    },
    refresh() {
      // 终结后 no-op（见 disposed 注记）：迟到的写后刷新不得重开流。
      if (disposed) return
      if (handle !== null) {
        handle.send({ type: 'refresh' })
        return
      }
      open()
    },
    reset() {
      if (disposed) return
      // 旧代际退场：dispose 使旧迭代安静结束；代际已递增，旧帧全部丢弃。
      generation += 1
      const stale = handle
      handle = null
      stale?.dispose()
      set((s) => {
        s.repo = { available: false, root: null, checking: true }
        s.status = null
        s.statusError = null
        s.revision = 0
        s.streaming = false
      })
      open()
    },
    dispose() {
      // 幂等：重复 dispose 不再递增代际、不再写 store。
      if (disposed) return
      disposed = true
      generation += 1
      const stale = handle
      handle = null
      stale?.dispose()
      set((s) => { s.streaming = false })
    },
    projectUnavailable(cause) {
      // 终结后 no-op：已出池的条目不再接收投影（池只对在池条目广播——这里是纵深防御）。
      if (disposed) return
      // P3-8（plan §6.6）：mount reject 的状态面投影——`gateway/service-unavailable`
      // 同形（远程载波层异常的统一折叠码，spec §1.0.1：UI 显示重试），repo 投影置
      // 不可用。不抛不弃：mount 已失败的 fiber 继续活着，错误条由 statusError 驱动。
      set((s) => {
        s.streaming = false
        s.statusError = { code: causeCode(cause), message: causeMessage(cause) }
        s.repo = { available: false, root: null, checking: false }
      })
    },
  }
}
