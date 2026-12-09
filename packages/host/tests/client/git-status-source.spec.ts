/**
 * createGitStatusSource 单测（spec §6 stores.spec 的状态源切片 + 本模块 ask §②）：
 * followStatus 消费、R5 上行、connection/reset 重订、代际/revision 丢帧、错误帧投影。
 * 假 GitRpcFace（内存流）——spec §3.2「测试 = 内存假实现」。
 *
 * **0.5.0 会话池化**（提交序列 7；计划 v3 §7.2「每会话 source；followStatus(sessionId)；
 * 错误映射；release 后流关闭」）：构造带 sessionId（`createGitStatusSource(rpc, sessionId,
 * hooks)`——开流 `followStatus(sessionId)`，无 bindSession/selectSession 设想）；文件末
 * 「0.5.0 会话池化」describe：sessionId 开流/重订、每会话 source 隔离、scope-unavailable
 * 的两条抵达路径（流内错误帧投影 / 开流即失败迭代器抛错保码 + 投影 + 不触发
 * onOpenFailed）、gateway lookup 面四码保码不改投影、流终止旧快照作废、dispose 关流。
 */

import { readFile } from 'node:fs/promises'
import { describe, expect, it, vi } from 'vitest'
import type { GitFollowCommand, GitStatusFrame, GitStatusSnapshot } from 'dsh-gitkit/types'
import { createGitStatusSource, snapshotSignature } from '../../src/client/store/git-status-source.ts'
import type { GitErrorLike, GitRpcFace, GitStreamHandle } from '../../src/client/remote/mount.ts'
import { GATEWAY_UNAVAILABLE } from '../../src/client/remote/mount.ts'
import { errorFrame, FakeStream, mkRemoteError, mkSnapshot, statusFrame } from './support.ts'

/**
 * 假 RPC（结构化切片——graph-store.spec FakeGraphRpc 同款形态）：只实现状态源实际
 * 消费的 followStatus（+ status 断言守卫——数据面走流，status 被调即表明消费面漂移）；
 * 全量镜像守卫桩已收敛删除（support.ts 收纳 FakeStream 与假快照工厂同批）。
 * 可注入拒绝与延迟（挂载等待）。
 */
class FakeRpc implements Pick<GitRpcFace, 'followStatus' | 'status'> {
  streams: FakeStream[] = []
  /** 逐次开流的 sessionId 实参（0.5.0 分片键断言面）。 */
  openedFor: string[] = []
  followCalls = 0
  private gate: Promise<void> | null = null
  private openGate: (() => void) | null = null
  failWith: Error | null = null

  /** 门控：followStatus 在 openGate() 前挂起（挂载等待仿真）。 */
  holdCalls(): void {
    this.gate = new Promise<void>((resolve) => { this.openGate = resolve })
  }

  releaseCalls(): void {
    this.openGate?.()
    this.openGate = null
  }

  async followStatus(sessionId: string): Promise<GitStreamHandle<GitStatusFrame, GitFollowCommand>> {
    this.followCalls += 1
    this.openedFor.push(sessionId)
    if (this.failWith !== null) throw this.failWith
    if (this.gate !== null) await this.gate
    const stream = new FakeStream()
    this.streams.push(stream)
    return stream
  }

  /** status 未被状态源消费（数据面走流）——断言守卫。 */
  async status(): Promise<never> {
    throw new Error('FakeRpc.status must not be called by the source')
  }

  latest(): FakeStream {
    const stream = this.streams.at(-1)
    if (stream === undefined) throw new Error('FakeRpc: no stream opened')
    return stream
  }
}

/** 一条 staged 变更（路径置换回归用；形状照 host GitStatusChange 的 wire 面）。 */
function stagedChange(path: string): GitStatusSnapshot['staged'][number] {
  return { path, origPath: null, kind: 'modified', x: 'M', y: '.', conflicted: false, binary: false, additions: 1, deletions: 0, submodule: false }
}

async function settled(): Promise<void> {
  await new Promise((resolve) => { setTimeout(resolve, 0) })
  await new Promise((resolve) => { setTimeout(resolve, 0) })
}

describe('createGitStatusSource — followStatus 消费（R1 initial / R2+）', () => {
  it('首帧 status 建立可用态并计数 revision', async () => {
    const rpc = new FakeRpc()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 's1')
    source.start()
    await settled()
    rpc.latest().push(statusFrame(mkSnapshot()))
    await vi.waitFor(() => {
      const state = source.store.getSnapshot()
      expect(state.status).not.toBeNull()
      expect(state.repo.available).toBe(true)
      expect(state.repo.root).toBe('D:/repo')
      expect(state.repo.checking).toBe(false)
      expect(state.revision).toBe(1)
      expect(state.streaming).toBe(true)
      expect(state.statusError).toBeNull()
    })
    source.dispose()
  })

  it('内容重复帧被丢（revision 不计数、status 引用不变）——R5 无条件帧幂等', async () => {
    const rpc = new FakeRpc()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 's1')
    source.start()
    await settled()
    const first = mkSnapshot()
    rpc.latest().push(statusFrame(first))
    await vi.waitFor(() => expect(source.store.getSnapshot().revision).toBe(1))
    const before = source.store.getSnapshot().status
    // 同内容、新 generatedAt（host 重算必换时间戳）+ manual（R5 无条件推）。
    const duplicate = mkSnapshot({ generatedAt: new Date(Date.now() + 5_000).toISOString() })
    rpc.latest().push({ kind: 'status', reason: 'manual', snapshot: duplicate })
    await settled()
    const state = source.store.getSnapshot()
    expect(state.revision).toBe(1)
    expect(state.status).toBe(before)
    source.dispose()
  })

  it('内容变化帧被接受（revision 递增）', async () => {
    const rpc = new FakeRpc()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 's1')
    source.start()
    await settled()
    rpc.latest().push(statusFrame(mkSnapshot()))
    await vi.waitFor(() => expect(source.store.getSnapshot().revision).toBe(1))
    rpc.latest().push(statusFrame(mkSnapshot({
      clean: false,
      staged: [{ path: 'a.ts', origPath: null, kind: 'modified', x: 'M', y: '.', conflicted: false, binary: false, additions: 1, deletions: 0, submodule: false }],
    })))
    await vi.waitFor(() => expect(source.store.getSnapshot().revision).toBe(2))
    expect(source.store.getSnapshot().status?.clean).toBe(false)
    source.dispose()
  })

  it('snapshotSignature 剔除 generatedAt（同内容判等）', () => {
    const base = mkSnapshot()
    const other = mkSnapshot({ generatedAt: new Date(Date.now() + 60_000).toISOString() })
    expect(snapshotSignature(base)).toBe(snapshotSignature(other))
    expect(snapshotSignature(base)).not.toBe(snapshotSignature(mkSnapshot({ clean: false })))
  })

  it('snapshotSignature 纳入四组路径数组（与 host frameSignature 同粒度）', () => {
    // 路径置换（计数不变）⇒ 签名不等——P1 丢帧修复的字段面。
    const base = mkSnapshot({ clean: false, staged: [stagedChange('a.ts')] })
    const permuted = mkSnapshot({ clean: false, staged: [stagedChange('b.ts')] })
    expect(snapshotSignature(base)).not.toBe(snapshotSignature(permuted))
    // 同内容（generatedAt 不同）⇒ 签名相等（剔除口径不变）。
    expect(snapshotSignature(base)).toBe(
      snapshotSignature(mkSnapshot({ clean: false, staged: [stagedChange('a.ts')], generatedAt: new Date(Date.now() + 60_000).toISOString() })),
    )
    // 其余三组（unstaged/untracked/conflicted）同口径纳入。
    expect(snapshotSignature(base)).not.toBe(snapshotSignature(mkSnapshot({ clean: false, staged: [stagedChange('a.ts')], untracked: [stagedChange('n.ts')] })))
  })

  it('路径置换且计数不变 ⇒ 不丢帧、新路径进状态', async () => {
    const rpc = new FakeRpc()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 's1')
    source.start()
    await settled()
    rpc.latest().push(statusFrame(mkSnapshot({ clean: false, staged: [stagedChange('a.ts')] })))
    await vi.waitFor(() => expect(source.store.getSnapshot().revision).toBe(1))
    // staged=[a.ts] → [b.ts]：计数不变（1→1）、generatedAt 更新（host 重算必换）。
    // 修复前：签名只含 oid+计数+clean ⇒ 判重丢帧；修复后：路径数组入签 ⇒ 帧被接受。
    rpc.latest().push(statusFrame(mkSnapshot({
      clean: false,
      staged: [stagedChange('b.ts')],
      generatedAt: new Date(Date.now() + 5_000).toISOString(),
    })))
    await vi.waitFor(() => expect(source.store.getSnapshot().revision).toBe(2))
    const state = source.store.getSnapshot()
    expect(state.status?.staged.map((change) => change.path)).toEqual(['b.ts'])
    expect(state.repo.available).toBe(true)
    source.dispose()
  })
})

describe('createGitStatusSource — 错误帧与投影', () => {
  it('no-repository 错误帧 ⇒ repo 不可用 + statusError；流不断', async () => {
    const rpc = new FakeRpc()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 's1')
    source.start()
    await settled()
    rpc.latest().push(errorFrame('git/no-repository'))
    await vi.waitFor(() => {
      const state = source.store.getSnapshot()
      expect(state.statusError?.code).toBe('git/no-repository')
      expect(state.repo.available).toBe(false)
      expect(state.repo.checking).toBe(false)
      expect(state.revision).toBe(1)
    })
    // 仓库就绪后的下一帧自然恢复（错误以帧通告不断流）。
    rpc.latest().push(statusFrame(mkSnapshot()))
    await vi.waitFor(() => {
      const state = source.store.getSnapshot()
      expect(state.statusError).toBeNull()
      expect(state.repo.available).toBe(true)
    })
    source.dispose()
  })

  it('非仓库类错误帧保留可用投影', async () => {
    const rpc = new FakeRpc()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 's1')
    source.start()
    await settled()
    rpc.latest().push(errorFrame('git/git-error'))
    await vi.waitFor(() => expect(source.store.getSnapshot().statusError?.code).toBe('git/git-error'))
    expect(source.store.getSnapshot().repo.checking).toBe(true)
    source.dispose()
  })

  it('followStatus 载波拒绝 ⇒ gateway/service-unavailable 状态 + 流未开', async () => {
    const rpc = new FakeRpc()
    rpc.failWith = new Error('no connection')
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 's1')
    source.start()
    await vi.waitFor(() => {
      const state = source.store.getSnapshot()
      expect(state.statusError?.code).toBe(GATEWAY_UNAVAILABLE)
      expect(state.streaming).toBe(false)
    })
    expect(rpc.followCalls).toBe(1)
    source.dispose()
  })
})

describe('createGitStatusSource — P3-8 mount 失败投影（V2 批次四；plan §6.6）', () => {
  it('projectUnavailable：mount reject 折叠为 gateway/service-unavailable 同形 + repo 不可用（不抛不弃）', async () => {
    const rpc = new FakeRpc()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 's1')
    source.start()
    await settled()
    // 先以一帧就绪态打底——mount 失败投影应推翻可用态。
    rpc.latest().push(statusFrame(mkSnapshot()))
    await vi.waitFor(() => expect(source.store.getSnapshot().repo.available).toBe(true))
    source.projectUnavailable(new Error('$mount rejected: boot failed'))
    const state = source.store.getSnapshot()
    expect(state.statusError?.code).toBe(GATEWAY_UNAVAILABLE)
    expect(state.statusError?.message).toContain('$mount rejected')
    expect(state.repo).toEqual({ available: false, root: null, checking: false })
    expect(state.streaming).toBe(false)
    // 投影不清流：后续帧（mount 重试成功后）继续可进——流面恢复语义。
    // 帧内容需变化（revision 丢帧按内容签名判重——同内容帧被去重丢弃）。
    rpc.latest().push(statusFrame(mkSnapshot({
      clean: false,
      staged: [{ path: 'recovered.ts', origPath: null, kind: 'modified', x: 'M', y: '.', conflicted: false, binary: false, additions: 1, deletions: 0, submodule: false }],
    })))
    await vi.waitFor(() => expect(source.store.getSnapshot().repo.available).toBe(true))
    source.dispose()
  })

  it('onOpenFailed 钩子：开流失败时通知装配半（mount 重试入口）', async () => {
    const rpc = new FakeRpc()
    rpc.failWith = new Error('namespace down')
    let reported = 0
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 's1', { onOpenFailed: () => { reported += 1 } })
    source.start()
    await vi.waitFor(() => expect(reported).toBe(1))
    source.dispose()
  })

  it('不带 hooks 的旧签名照常工作（可选参数兼容）', async () => {
    const rpc = new FakeRpc()
    rpc.failWith = new Error('down')
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 's1')
    source.start()
    await vi.waitFor(() => expect(source.store.getSnapshot().streaming).toBe(false))
    source.dispose()
  })
})

describe('createGitStatusSource — R5 refresh / connection/reset / dispose', () => {
  it('refresh() 在流开着时走上行 {type:refresh}', async () => {
    const rpc = new FakeRpc()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 's1')
    source.start()
    await settled()
    source.refresh()
    expect(rpc.latest().sent).toEqual([{ type: 'refresh' }])
    source.dispose()
  })

  it('refresh() 在流未开时重开流（重试路径）', async () => {
    const rpc = new FakeRpc()
    rpc.failWith = new Error('down')
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 's1')
    source.start()
    await vi.waitFor(() => expect(source.store.getSnapshot().streaming).toBe(false))
    rpc.failWith = null
    source.refresh()
    await settled()
    expect(rpc.followCalls).toBe(2)
    expect(source.store.getSnapshot().streaming).toBe(true)
    source.dispose()
  })

  it('reset() 清空 + 重订：旧代际迟到帧丢弃，新代际帧生效', async () => {
    const rpc = new FakeRpc()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 's1')
    source.start()
    await settled()
    rpc.latest().push(statusFrame(mkSnapshot()))
    await vi.waitFor(() => expect(source.store.getSnapshot().revision).toBe(1))
    const firstStream = rpc.latest()
    source.reset()
    await settled()
    expect(firstStream.disposed).toBe(1)
    const state = source.store.getSnapshot()
    expect(state.status).toBeNull()
    expect(state.revision).toBe(0)
    expect(state.repo.checking).toBe(true)
    // 旧代际流迟到帧：代际已递增 ⇒ 丢帧（状态不得回退）。
    firstStream.push(statusFrame(mkSnapshot()))
    await settled()
    expect(source.store.getSnapshot().revision).toBe(0)
    expect(source.store.getSnapshot().status).toBeNull()
    // 新代际帧生效。
    rpc.latest().push(statusFrame(mkSnapshot()))
    await vi.waitFor(() => expect(source.store.getSnapshot().revision).toBe(1))
    expect(source.store.getSnapshot().repo.available).toBe(true)
    source.dispose()
  })

  it('dispose() 关流且后续帧不再进入', async () => {
    const rpc = new FakeRpc()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 's1')
    source.start()
    await settled()
    const stream = rpc.latest()
    source.dispose()
    expect(stream.disposed).toBe(1)
    stream.push(statusFrame(mkSnapshot()))
    await settled()
    expect(source.store.getSnapshot().revision).toBe(0)
    expect(source.store.getSnapshot().streaming).toBe(false)
  })

  it('start() 幂等：已开着不重开', async () => {
    const rpc = new FakeRpc()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 's1')
    source.start()
    await settled()
    source.start()
    source.start()
    await settled()
    expect(rpc.followCalls).toBe(1)
    source.dispose()
  })
})

describe('createGitStatusSource — 状态源工厂纪律', () => {
  it('每次工厂调用产独立实例（模块级句柄禁止）', async () => {
    const rpcA = new FakeRpc()
    const rpcB = new FakeRpc()
    const a = createGitStatusSource(rpcA as unknown as GitRpcFace, 's1')
    const b = createGitStatusSource(rpcB as unknown as GitRpcFace, 's1')
    expect(a.store).not.toBe(b.store)
    a.start()
    b.start()
    await settled()
    rpcA.latest().push(statusFrame(mkSnapshot()))
    await vi.waitFor(() => expect(a.store.getSnapshot().revision).toBe(1))
    expect(b.store.getSnapshot().revision).toBe(0)
    a.dispose()
    b.dispose()
  })
})

describe('GitErrorLike 形状（spec §3.2 按 code 判别的投影面）', () => {
  it('错误帧投影只带 code/message（details 不上投影）', async () => {
    const rpc = new FakeRpc()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 's1')
    source.start()
    await settled()
    rpc.latest().push(errorFrame('git/no-repository'))
    await vi.waitFor(() => expect(source.store.getSnapshot().statusError).not.toBeNull())
    const error: GitErrorLike = source.store.getSnapshot().statusError as GitErrorLike
    expect(Object.keys(error).sort()).toEqual(['code', 'message'])
    source.dispose()
  })
})

// ── 0.5.0 会话池化（提交序列 7；计划 v3 §7.2「每会话 source；followStatus(sessionId)；
//    错误映射；release 后流关闭」）───────────────────────────────────────────────────

describe('createGitStatusSource — 0.5.0 会话池化（每会话一实例，followStatus(sessionId) 分片流）', () => {
  it('followStatus 以构造期 sessionId 开流（wire 只传会话身份——lookup 参数 gitRepoScopeId）；reset 重订仍是本会话', async () => {
    const rpc = new FakeRpc()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 'sess-A')
    source.start()
    await settled()
    expect(rpc.openedFor).toEqual(['sess-A'])
    // 会话坐标随实例终身不变：connection/reset 重开的新代际流仍打本会话分片。
    source.reset()
    await settled()
    expect(rpc.openedFor).toEqual(['sess-A', 'sess-A'])
    source.dispose()
  })

  it('每会话 source：同 rpc 上两会话各自开流，A 的帧不进 B 的状态；R5 上行只打本会话流', async () => {
    const rpc = new FakeRpc()
    const a = createGitStatusSource(rpc as unknown as GitRpcFace, 'sess-A')
    const b = createGitStatusSource(rpc as unknown as GitRpcFace, 'sess-B')
    a.start()
    b.start()
    await settled()
    expect(rpc.openedFor).toEqual(['sess-A', 'sess-B'])
    const streamA = rpc.streams[0]!
    const streamB = rpc.streams[1]!
    streamA.push(statusFrame(mkSnapshot({ repoRoot: 'D:/repo-A' })))
    await vi.waitFor(() => expect(a.store.getSnapshot().revision).toBe(1))
    expect(b.store.getSnapshot().revision).toBe(0)
    expect(b.store.getSnapshot().status).toBeNull()
    streamB.push(statusFrame(mkSnapshot({ repoRoot: 'D:/repo-B', clean: false })))
    await vi.waitFor(() => expect(b.store.getSnapshot().revision).toBe(1))
    expect(a.store.getSnapshot().status?.repoRoot).toBe('D:/repo-A')
    expect(b.store.getSnapshot().status?.repoRoot).toBe('D:/repo-B')
    a.refresh()
    expect(streamA.sent).toEqual([{ type: 'refresh' }])
    expect(streamB.sent).toEqual([])
    a.dispose()
    b.dispose()
  })

  it('错误映射：scope-unavailable 错误帧 ⇒ 不可用投影（与 session-workspace-unresolved 同列）；下一帧 status 恢复', async () => {
    const rpc = new FakeRpc()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 'sess-A')
    source.start()
    await settled()
    rpc.latest().push(errorFrame('git/scope-unavailable'))
    await vi.waitFor(() => {
      const state = source.store.getSnapshot()
      expect(state.statusError?.code).toBe('git/scope-unavailable')
      expect(state.repo).toEqual({ available: false, root: null, checking: false })
      expect(state.status).toBeNull()
    })
    // 错误以帧通告不断流：会话/目录恢复后的下一帧自然恢复（watcher R1' 语义）。
    rpc.latest().push(statusFrame(mkSnapshot()))
    await vi.waitFor(() => {
      const state = source.store.getSnapshot()
      expect(state.statusError).toBeNull()
      expect(state.repo.available).toBe(true)
    })
    source.dispose()
  })

  it('错误映射：开流即 scope-unavailable——网关 RemoteError 在流迭代器内抛出 ⇒ 域码原样透传（不折叠）+ 不可用投影；不触发 onOpenFailed', async () => {
    const rpc = new FakeRpc()
    const opened = vi.fn()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 'sess-gone', { onOpenFailed: opened })
    source.start()
    await settled()
    // DSH gateway client 对网关 error 帧的行为：迭代器 throw RemoteError（lookup 在开流时解析）。
    rpc.latest().fail(mkRemoteError('git/scope-unavailable', 'session scope unavailable: sess-gone'))
    await vi.waitFor(() => {
      const state = source.store.getSnapshot()
      expect(state.statusError?.code).toBe('git/scope-unavailable')
      expect(state.statusError?.message).toContain('sess-gone')
      expect(state.streaming).toBe(false)
      // 与错误帧同列：UI 不永驻「检查中」（header / 变更面板落不可用空态 + 可重试错误条）。
      expect(state.repo).toEqual({ available: false, root: null, checking: false })
      expect(state.status).toBeNull()
    })
    // 流已开出（非载波/命名空间缺席）——mount 重试钩子不得被触发。
    expect(opened).not.toHaveBeenCalled()
    source.dispose()
  })

  it('错误映射：网关 lookup 面 RemoteError（gateway/lookup-unavailable / arguments-invalid）⇒ 码保住（交 error-map 映射「刷新页面」），不改可用投影', async () => {
    for (const code of ['gateway/lookup-unavailable', 'gateway/arguments-invalid', 'gateway/provider-mismatch', 'gateway/lookup-not-found']) {
      const rpc = new FakeRpc()
      const source = createGitStatusSource(rpc as unknown as GitRpcFace, 'sess-A')
      source.start()
      await settled()
      rpc.latest().fail(mkRemoteError(code, `boom: ${code}`))
      await vi.waitFor(() => expect(source.store.getSnapshot().streaming).toBe(false))
      // 码不被折叠成 gateway/service-unavailable——否则 UI 只会给「请重试」而修不好装配错配。
      expect(source.store.getSnapshot().statusError?.code, code).toBe(code)
      // 非「仓库不可用」类：投影保持初始检查态（不冒充无仓库）。
      expect(source.store.getSnapshot().repo.checking, code).toBe(true)
      source.dispose()
    }
  })

  it('流以不可用类码终止后旧快照不冒充现状（会话存续期目录不可解析的残余面）', async () => {
    const rpc = new FakeRpc()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 'sess-A')
    source.start()
    await settled()
    rpc.latest().push(statusFrame(mkSnapshot()))
    await vi.waitFor(() => expect(source.store.getSnapshot().repo.available).toBe(true))
    // 流终止（如重开流时会话已归档）：旧的状态快照随不可用投影一并作废。
    rpc.latest().fail(mkRemoteError('git/scope-unavailable', 'gone'))
    await vi.waitFor(() => {
      const state = source.store.getSnapshot()
      expect(state.statusError?.code).toBe('git/scope-unavailable')
      expect(state.status).toBeNull()
      expect(state.repo.available).toBe(false)
      expect(state.repo.checking).toBe(false)
    })
    source.dispose()
  })

  it('dispose（会话池 release 归零的清理半）关流：流句柄被 dispose、之后帧不再进入', async () => {
    const rpc = new FakeRpc()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 'sess-A')
    source.start()
    await settled()
    const stream = rpc.latest()
    source.dispose()
    expect(stream.disposed).toBe(1)
    stream.push(statusFrame(mkSnapshot()))
    await settled()
    expect(source.store.getSnapshot().revision).toBe(0)
    expect(source.store.getSnapshot().streaming).toBe(false)
  })

  it('评审修复（R4 僵尸流）：dispose 是终结——之后 start / refresh / reset / projectUnavailable 一律 no-op（不重开流、不写 store）；dispose 幂等', async () => {
    const rpc = new FakeRpc()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 'sess-A')
    source.start()
    await settled()
    expect(rpc.followCalls).toBe(1)
    const stream = rpc.latest()
    source.dispose()
    expect(stream.disposed).toBe(1)
    const terminal = source.store.getSnapshot()
    expect(terminal.statusError).toBeNull()
    // 条目出池后才落地的回调（git-changes-store 写后 status.refresh()、组件闭包的
    // init / patch / switchBranch 收尾、迟到的重订与挂载投影）：旧实现里 refresh 在
    // handle===null 时无条件 open()，重开的流不再被会话池持有——resetAll / disposeAll
    // 都够不到它（泄漏一条流 + host 侧该会话分片的轮询与 watcher）。
    source.refresh()
    source.start()
    source.reset()
    source.projectUnavailable(new Error('late projection'))
    source.dispose() // 幂等：重复 dispose 不再写 store
    await settled()
    expect(rpc.followCalls).toBe(1) // followStatus 不再被调
    expect(rpc.streams).toHaveLength(1) // 无第二条流
    expect(source.store.getSnapshot()).toEqual(terminal) // 快照原样（零写入）
    expect(stream.sent).toEqual([]) // 已 dispose 的流上也不再上行
  })

  it('评审修复（R4 僵尸流）在途半：挂载等待中（开流未返回）dispose ⇒ 迟到的流句柄立即 dispose、不进 handle、不消费帧', async () => {
    const rpc = new FakeRpc()
    rpc.holdCalls()
    const source = createGitStatusSource(rpc as unknown as GitRpcFace, 'sess-A')
    source.start() // 挂在 openGate 上（followStatus 已被调、流尚未创建）
    await settled()
    expect(rpc.followCalls).toBe(1)
    expect(rpc.streams).toHaveLength(0)
    source.dispose()
    rpc.releaseCalls() // 迟到的开流返回
    await settled()
    expect(rpc.streams).toHaveLength(1)
    expect(rpc.streams[0]?.disposed).toBe(1)
    rpc.latest().push(statusFrame(mkSnapshot()))
    await settled()
    expect(source.store.getSnapshot().status).toBeNull()
    expect(source.store.getSnapshot().streaming).toBe(false)
    // 终结后同样不可复活。
    source.refresh()
    await settled()
    expect(rpc.followCalls).toBe(1)
  })
})

describe('spec §2.3 快照比对口径守卫（权威 spec 与实现字段面一致——v1.3 归真）', () => {
  /**
   * 独立评审（第 1 轮）spec 失败项的回归守卫：§2.3 client 侧曾权威性地规定按
   * `branch.oid + 分组计数 + generatedAt` 廉价对比——正是 P1 修复证明有损并替换掉的
   * 公式（分组计数漏路径置换：host 按全量签名推新帧、client 判重丢帧 ⇒ 渲染滞后）。
   * v1.3 归真后（同版次整体回填随之把 client 表改为 followStatus 流传输），该口径的
   * 权威规定位置 = §2.3 流帧契约「client 侧消费契约」块 + host R2 行的字段面 + v1.3
   * 修订记录。本守卫钉住三处，防有损公式随 spec 回改复活。
   */
  it('快照比对口径规定全量内容签名（剔除 generatedAt、粒度 ≥ host），有损公式不得回归', async () => {
    const spec = await readFile(new URL('../../../../docs/capability-spec.md', import.meta.url), 'utf8')
    const lines = spec.split('\n')
    // ① §2.3「client 侧消费契约」块：粒度规则（client ≥ host）+ 剔除 generatedAt +
    //    两侧同粒度锚点（client snapshotSignature ≡ host frameSignature 的 snapshot 半）。
    const clientContract = lines.find((line) => line.startsWith('**client 侧消费契约**'))
    if (clientContract === undefined) throw new Error('§2.3「client 侧消费契约」块缺失——权威 spec 必须规定 client 侧快照比对（去重签名）口径')
    for (const token of ['client 去重签名粒度必须 ≥ host', 'generatedAt', '同粒度', 'snapshotSignature', 'frameSignature']) {
      expect(clientContract, `client 消费契约块须含「${token}」`).toContain(token)
    }
    // ② host R2 行的字段面：frameSignature = repoRoot + branch + 四组路径数组 + clean。
    expect(
      lines.find((line) => line.includes('四组路径数组') && line.includes('frameSignature')),
      '§2.3 须有一处规定 frameSignature 字段面（四组路径数组，非分组计数）',
    ).toBeDefined()
    // ③ 修订记录 v1.3：归真记录（路径置换教训）在场。
    const v13 = lines.find((line) => line.includes('**修订记录**：v1.3'))
    if (v13 === undefined) throw new Error('spec 头部须有 v1.3 修订记录行（记录快照比对公式归真）')
    expect(v13).toContain('快照比对')
    expect(v13).toContain('路径置换')
    // ④ 有损公式不得以现行口径回归：「分组计数」只许出现在修订记录（历史引述），
    //    正文一律全量内容签名（路径置换 staged=[a.ts]→[b.ts] 计数不变 ⇒ 丢帧渲染滞后）。
    for (const line of lines) {
      if (!line.includes('分组计数')) continue
      expect(line.startsWith('> **修订记录**'), '「分组计数」只许出现在修订记录（历史引述），不得回到正文口径').toBe(true)
    }
  })
})
