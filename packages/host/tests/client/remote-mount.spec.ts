/**
 * remote/mount 适配层单测（spec §3.2 RPC 注入口的生产半）：
 * $mount 接线、ready 门（挂载完成前调用等待）、错误折叠（gateway/service-unavailable）。
 * 生成产物 `dsh-gitkit/remote` 的运行期面以最小假体注入（bundle 构建产物含真实
 * 生成物，verify:load 在真宿主断言）。
 *
 * 假体形状对齐生产读法（回归锚：2026-11-21）：命名空间经 `ctx.get('remote.git')`
 * 读取——**不是** `ctx.remote.git`。真实宿主上 `ctx.remote.git` 会被 Service 的
 * traceable 代理改写成受 inject 守卫的 `ctx['remote.git']`，而本插件不 inject 该
 * 命名空间（声明即装载死锁），故旧假体把 `git` 平铺在 remote 对象上的形状会掩盖
 * 生产缺陷（网关 401 形态：cannot get property "remote.git" without inject）。
 *
 * **0.5.0 会话级改造**（提交序列 7；计划 v3 §7.2「新方法面转发；`ctx.get('remote.git')`
 * 回归」）：50 个 scope 方法 sessionId 首参（wire = lookup 参数 `gitRepoScopeId`）、
 * 豁免六方法 arity 不变、`followStatus(sessionId, signal)` 显式实现——文件末按
 * GIT_SCOPE_METHODS / GIT_SCOPE_EXEMPT_METHODS 两张清单逐方法钉转发位序。
 */

import { describe, expect, it, vi } from 'vitest'
import type { GitStatusFrame, GitStatusSnapshot } from 'dsh-gitkit/types'
import type { TypertClientRemote } from '@deepseek-ai/dsh-typert-protocol'
import type { GitRemoteContext } from '../../src/client/remote/mount.ts'
import {
  GATEWAY_UNAVAILABLE, GIT_NAMESPACE_METHODS, GIT_SCOPE_EXEMPT_METHODS, GIT_SCOPE_METHODS,
  createGitRpcClient, mountGitRemote,
} from '../../src/client/remote/mount.ts'
import { createReadyGate } from '../../src/client/remote/ready-gate.ts'
import { GIT_PROTOCOL_VERSION, HOST_PROTOCOL_MISMATCH_CODE } from '../../src/types.ts'

interface MountRecorder {
  mounted: unknown[]
  calls: number
}

/**
 * 假 Context：记录 `$mount` 贡献，并按生产读法以 `get('remote.git')` 暴露的最小方法桩。
 * `git === null` = 命名空间未挂载（`get` 返回 undefined）。
 */
function fakeContext(recorder: MountRecorder, git: Record<string, unknown> | null): GitRemoteContext {
  return {
    remote: {
      $mount: async (contribution: unknown) => {
        recorder.calls += 1
        recorder.mounted.push(contribution)
        return async () => { /* unmount no-op */ }
      },
    } as unknown as TypertClientRemote,
    get: (name: string) => (name === 'remote.git' ? git ?? undefined : undefined),
  }
}

describe('mountGitRemote — 挂 ④-A 生成产物', () => {
  it('$mount 收到生成贡献（package 字段 = dsh-gitkit）', async () => {
    const recorder: MountRecorder = { mounted: [], calls: 0 }
    const disposer = await mountGitRemote(fakeContext(recorder, null))
    expect(recorder.calls).toBe(1)
    const contribution = recorder.mounted[0] as { package?: string }
    expect(contribution?.package).toBe('dsh-gitkit')
    await disposer()
  })
})

describe('createGitRpcClient — ready 门与错误折叠', () => {
  it('ready resolve 前 status 挂起，resolve 后透传命名空间结果', async () => {
    const gate: { open?: () => void } = {}
    const ready = new Promise<void>((resolve) => { gate.open = resolve })
    const statusResult = { ok: true, value: { repoRoot: 'D:/repo' } } as const
    const recorder: MountRecorder = { mounted: [], calls: 0 }
    const git = {
      status: vi.fn(async () => statusResult),
    }
    const rpc = createGitRpcClient(fakeContext(recorder, git), ready)
    let settled = false
    void rpc.status('sess-9').then(() => { settled = true })
    await new Promise((resolve) => { setTimeout(resolve, 0) })
    expect(settled).toBe(false) // ready 未开：调用挂起（mount 完成前无命名空间）
    expect(git.status).not.toHaveBeenCalled()
    gate.open?.()
    await vi.waitFor(() => expect(settled).toBe(true))
    expect(git.status).toHaveBeenCalledTimes(1)
    const result = await rpc.status('sess-9')
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value).toEqual({ repoRoot: 'D:/repo' })
  })

  it('载波异常折叠为 ok:false + gateway/service-unavailable（UI 重试口径）', async () => {
    const ready = Promise.resolve()
    const recorder: MountRecorder = { mounted: [], calls: 0 }
    const git = {
      status: vi.fn(async () => { throw new Error('socket gone') }),
    }
    const rpc = createGitRpcClient(fakeContext(recorder, git), ready)
    const result = await rpc.status('sess-9')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe(GATEWAY_UNAVAILABLE)
      expect(result.error.message).toContain('socket gone')
    }
  })

  it('命名空间缺失 ⇒ 折叠为 gateway/service-unavailable（不炸调用方）', async () => {
    const ready = Promise.resolve()
    const recorder: MountRecorder = { mounted: [], calls: 0 }
    const rpc = createGitRpcClient(fakeContext(recorder, null), ready)
    const result = await rpc.status('sess-9')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe(GATEWAY_UNAVAILABLE)
  })

  it('命名空间不可经属性读取得（ctx.remote.git 形态 ⇒ 仍按未挂载折叠）', async () => {
    const ready = Promise.resolve()
    // 回归锚：假体刻意不提供 ctx.remote.git——生产读法只认 ctx.get('remote.git')。
    const context = {
      remote: {
        $mount: async () => async () => { /* no-op */ },
        git: { status: vi.fn(async () => ({ ok: true, value: {} })) },
      } as unknown as TypertClientRemote,
      get: () => undefined,
    }
    const rpc = createGitRpcClient(context, ready)
    const result = await rpc.status('sess-9')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe(GATEWAY_UNAVAILABLE)
  })

  it('followStatus(sessionId, signal)：ready 后返回命名空间流句柄（两实参同实例抵达）；载波异常以带码 Error 重组', async () => {
    const ready = Promise.resolve()
    const recorder: MountRecorder = { mounted: [], calls: 0 }
    const fakeHandle = {
      async *[Symbol.asyncIterator](): AsyncIterator<GitStatusFrame> { /* 空流 */ },
      send: vi.fn(),
      end: vi.fn(),
      dispose: vi.fn(),
    }
    const followStatus = vi.fn((): unknown => fakeHandle)
    const git = { followStatus }
    const rpc = createGitRpcClient(fakeContext(recorder, git), ready)
    const signal = new AbortController().signal
    const handle = await rpc.followStatus('sess-9', signal)
    expect(handle).not.toBe(fakeHandle) // 协议归一化包装层（send/end/dispose + 迭代转发）
    handle.send({ type: 'refresh' })
    handle.end()
    handle.dispose()
    expect(fakeHandle.send).toHaveBeenCalledWith({ type: 'refresh' })
    expect(fakeHandle.end).toHaveBeenCalledTimes(1)
    expect(fakeHandle.dispose).toHaveBeenCalledTimes(1)
    // 0.5.0：sessionId = lookup 首参（分片键），signal 原位——同实例抵达命名空间。
    expect(followStatus).toHaveBeenCalledTimes(1)
    expect(followStatus.mock.calls[0]).toEqual(['sess-9', signal])
    const failing = createGitRpcClient(fakeContext(recorder, {
      followStatus: () => { throw new Error('carrier down') },
    }), ready)
    await expect(failing.followStatus('sess-9')).rejects.toMatchObject({ code: GATEWAY_UNAVAILABLE })
  })

  it('status 的 RemoteResult 不经折叠直接透传（错误分支按 code 判别——含 0.5.0 两个 scope 域码）', async () => {
    const ready = Promise.resolve()
    const recorder: MountRecorder = { mounted: [], calls: 0 }
    // 0.5.0 新域码与既有不可用码同路：{ok:false,error} 原样过线，码不被载波折叠吞掉。
    for (const code of ['git/no-repository', 'git/scope-required', 'git/scope-unavailable', 'git/session-workspace-unresolved']) {
      const failure = { ok: false, error: { code, message: 'boom', details: { probed: 'D:/x' } } }
      const git = { status: vi.fn(async () => failure) }
      const rpc = createGitRpcClient(fakeContext(recorder, git), ready)
      const result = await rpc.status('sess-9')
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.error.code).toBe(code)
    }
  })

  it('协议握手：旧宿主（ping 无 protocolVersion）的 arguments-invalid 归一化为 client/host-outdated', async () => {
    const ready = Promise.resolve()
    const recorder: MountRecorder = { mounted: [], calls: 0 }
    const failure = {
      ok: false as const,
      error: {
        code: 'gateway/arguments-invalid',
        message: 'args fields do not match the descriptor: unexpected "gitRepoScopeId"',
        details: { field: 'gitRepoScopeId' },
      },
    }
    const ping = vi.fn(async () => ({
      ok: true as const,
      value: { ok: true as const, gitVersion: 'git version 2.55.0' },
    }))
    const stashList = vi.fn(async () => failure)
    const rpc = createGitRpcClient(fakeContext(recorder, { ping, stashList }), ready)
    const result = await rpc.stashList('sess-9')
    expect(ping).toHaveBeenCalledTimes(1)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe(HOST_PROTOCOL_MISMATCH_CODE)
      expect(result.error.message).toContain('unexpected "gitRepoScopeId"')
      expect(result.error.details).toEqual({ field: 'gitRepoScopeId' })
    }
  })

  it('协议握手：当前协议宿主返回 arguments-invalid 时原样保留；其他错误码不触发 ping', async () => {
    const ready = Promise.resolve()
    const recorder: MountRecorder = { mounted: [], calls: 0 }
    const argsError = {
      ok: false as const,
      error: { code: 'gateway/arguments-invalid', message: 'bad args' },
    }
    const ping = vi.fn(async () => ({
      ok: true as const,
      value: { ok: true as const, gitVersion: 'git version 2.55.0', protocolVersion: GIT_PROTOCOL_VERSION },
    }))
    const stashList = vi.fn(async () => argsError)
    const rpc = createGitRpcClient(fakeContext(recorder, { ping, stashList }), ready)
    const result = await rpc.stashList('sess-9')
    expect(result).toEqual(argsError)
    expect(ping).toHaveBeenCalledTimes(1)

    const ping2 = vi.fn(async () => ({ ok: true as const, value: { ok: true as const, gitVersion: '' } }))
    const statusFailure = { ok: false as const, error: { code: 'git/no-repository', message: 'not a repo' } }
    const rpc2 = createGitRpcClient(fakeContext(recorder, {
      ping: ping2,
      status: vi.fn(async () => statusFailure),
    }), ready)
    const statusResult = await rpc2.status('sess-9')
    expect(statusResult).toEqual(statusFailure)
    expect(ping2).not.toHaveBeenCalled()
  })

  it('协议握手：旧宿主流迭代里的 arguments-invalid 同样归一化为 client/host-outdated', async () => {
    const ready = Promise.resolve()
    const recorder: MountRecorder = { mounted: [], calls: 0 }
    const argsError = Object.assign(
      new Error('args fields do not match the descriptor: unexpected "gitRepoScopeId"'),
      { code: 'gateway/arguments-invalid' },
    )
    const failingHandle = {
      async *[Symbol.asyncIterator](): AsyncIterator<GitStatusFrame> {
        throw argsError
      },
      send: () => {},
      end: () => {},
      dispose: () => {},
    }
    const ping = vi.fn(async () => ({
      ok: true as const,
      value: { ok: true as const, gitVersion: 'git version 2.55.0' },
    }))
    const rpc = createGitRpcClient(fakeContext(recorder, {
      ping,
      followStatus: vi.fn(() => failingHandle),
    }), ready)
    const handle = await rpc.followStatus('sess-9')
    const iterate = async (): Promise<void> => {
      for await (const frame of handle) void frame
    }
    await expect(iterate()).rejects.toMatchObject({
      code: HOST_PROTOCOL_MISMATCH_CODE,
      message: 'args fields do not match the descriptor: unexpected "gitRepoScopeId"',
    })
    expect(ping).toHaveBeenCalledTimes(1)
  })

  // ── 评审修复：ready 门可重铸（取门函数形态）──────────────────────────────────────
  it('取门函数形态：失败轮次的门被 reject ⇒ 调用快速失败（不挂死）；新一轮 open()+resolve() 后恢复', async () => {
    const recorder: MountRecorder = { mounted: [], calls: 0 }
    const git = { status: vi.fn(async () => ({ ok: true, value: { repoRoot: 'D:/repo' } })) }
    const gate = createReadyGate()
    const rpc = createGitRpcClient(fakeContext(recorder, git), () => gate.current())
    // 第一轮 mount 失败：门拒绝 ⇒ status 折叠成载波不可用（onOpenFailed 的触发源）。
    gate.open()
    gate.reject(new Error('mount boom'))
    const failed = await rpc.status('sess-9')
    expect(failed.ok).toBe(false)
    if (!failed.ok) {
      expect(failed.error.code).toBe(GATEWAY_UNAVAILABLE)
      expect(failed.error.message).toContain('mount boom')
    }
    expect(git.status).not.toHaveBeenCalled()
    // 第二轮尝试：open() 换待定门（调用挂起）→ resolve() 放行 ⇒ 透传命名空间结果。
    gate.open()
    let settled = false
    void rpc.status('sess-9').then(() => { settled = true })
    await new Promise((resolve) => { setTimeout(resolve, 0) })
    expect(settled).toBe(false)
    gate.resolve()
    await vi.waitFor(() => expect(settled).toBe(true))
    expect(git.status).toHaveBeenCalledTimes(1)
    // followStatus 同样吃门（流句柄直返；拒绝态以带码 Error 重组）。
    const followStatus = vi.fn((): unknown => ({ async *[Symbol.asyncIterator]() { /* 空流 */ }, send: () => {}, end: () => {}, dispose: () => {} }))
    const streamRpc = createGitRpcClient(fakeContext(recorder, { followStatus }), () => gate.current())
    await expect(streamRpc.followStatus('sess-9')).resolves.toBeDefined()
    gate.open()
    gate.reject(new Error('mount boom again'))
    await expect(streamRpc.followStatus('sess-9')).rejects.toMatchObject({ code: GATEWAY_UNAVAILABLE })
  })
})

describe('createReadyGate — 可重铸的 ready 门（apply 半的 mount 重试）', () => {
  it('待定门挂起 / resolve 放行 / reject 快速失败 / open 换门', async () => {
    const gate = createReadyGate()
    let settled = false
    void gate.current().then(() => { settled = true })
    await new Promise((resolve) => { setTimeout(resolve, 0) })
    expect(settled).toBe(false)
    gate.resolve()
    await expect(gate.current()).resolves.toBeUndefined()

    gate.open()
    gate.reject(new Error('boom'))
    await expect(gate.current()).rejects.toThrow('boom')
    // 失败后不换门：随后的调用仍快速失败（触发下一轮重试），不会挂死在新门上。
    await expect(gate.current()).rejects.toThrow('boom')

    gate.open()
    const next = gate.current()
    gate.resolve()
    await expect(next).resolves.toBeUndefined()
  })

  it('拒绝态不冒 unhandledrejection（无调用窗口）', async () => {
    const unhandled: unknown[] = []
    const onUnhandled = (reason: unknown): void => { unhandled.push(reason) }
    process.on('unhandledRejection', onUnhandled)
    try {
      const gate = createReadyGate()
      gate.open()
      gate.reject(new Error('mount boom'))
      await new Promise((resolve) => { setTimeout(resolve, 10) })
      expect(unhandled).toEqual([])
    } finally {
      process.off('unhandledRejection', onUnhandled)
    }
  })
})

// ── 0.5.0 新方法面转发（提交序列 7；计划 v3 §7.2「新方法面转发」）────────────────────

/** 转发断言用的统一可调用形（清单键索引——签名表异构，只钉实参位序）。 */
type Forwarder = (...args: unknown[]) => Promise<unknown>

describe('0.5.0 — 方法面转发：scope 首参逐位透传 / 豁免面 arity 不变', () => {
  /**
   * 全键假命名空间：每方法记录实参并原样回显（RemoteResult 形状）。不校验入参形状——
   * 本组只钉「client 面实参 → 命名空间实参」的位序与同实例性。
   */
  function fakeNamespace(): Record<string, ReturnType<typeof vi.fn>> {
    const namespace: Record<string, ReturnType<typeof vi.fn>> = {}
    for (const name of GIT_NAMESPACE_METHODS) {
      namespace[name] = vi.fn(async (...args: unknown[]) => ({ ok: true, value: { echo: args } }))
    }
    return namespace
  }

  function rpcAsForwarders(git: Record<string, ReturnType<typeof vi.fn>>): Record<string, Forwarder> {
    const recorder: MountRecorder = { mounted: [], calls: 0 }
    return createGitRpcClient(fakeContext(recorder, git), Promise.resolve()) as unknown as Record<string, Forwarder>
  }

  it('scope 方法（50 个）：sessionId 以同一字符串实例抵达命名空间首位实参，其余实参与 signal 原位后移', async () => {
    const git = fakeNamespace()
    const rpc = rpcAsForwarders(git)
    const sessionId = 'sess-1'
    const signal = new AbortController().signal
    for (const name of GIT_SCOPE_METHODS) {
      const forward = rpc[name]
      if (forward === undefined) throw new Error(`client 面缺方法：${name}`)
      const tag = { tag: name }
      // followStatus 是唯一显式实现（流句柄直返，两参定形）；其余 49 个为 rest 透传包装。
      const args: unknown[] = name === 'followStatus' ? [sessionId, signal] : [sessionId, tag, signal]
      const result = await forward(...args) as { ok: boolean; value: { echo: unknown[] } }
      expect(result.ok).toBe(true)
      expect(result.value.echo).toEqual(args)
      // 命名空间侧：首位实参 = 同一 sessionId 实例（lookup 参数 gitRepoScopeId）。
      expect(git[name]?.mock.calls).toHaveLength(1)
      expect(git[name]?.mock.calls[0]?.[0]).toBe(sessionId)
      expect(git[name]?.mock.calls[0]?.[args.length - 1]).toBe(signal)
    }
    // 账面：50 scope + 6 豁免 = 56 = 清单全长（两表互斥且并集 = 全集）。
    expect(GIT_SCOPE_METHODS).toHaveLength(50)
    expect(GIT_SCOPE_EXEMPT_METHODS).toHaveLength(6)
    expect(GIT_NAMESPACE_METHODS).toHaveLength(56)
    for (const name of GIT_SCOPE_EXEMPT_METHODS) expect(GIT_SCOPE_METHODS).not.toContain(name)
  })

  it('豁免方法（6 个）：不吃 sessionId 首参——实参原样转发（arity 不变，无前插）', async () => {
    const git = fakeNamespace()
    const rpc = rpcAsForwarders(git)
    const signal = new AbortController().signal
    for (const name of GIT_SCOPE_EXEMPT_METHODS) {
      const forward = rpc[name]
      if (forward === undefined) throw new Error(`client 面缺方法：${name}`)
      const tag = { tag: name }
      const result = await forward(tag, signal) as { ok: boolean; value: { echo: unknown[] } }
      expect(result.ok).toBe(true)
      expect(result.value.echo).toEqual([tag, signal])
      expect(git[name]?.mock.calls).toEqual([[tag, signal]])
    }
    // 豁免面逐名钉死（计划 v3 §3.3「首参豁免（不读仓库）」六方法）。
    expect([...GIT_SCOPE_EXEMPT_METHODS]).toEqual([
      'ping', 'agentToolsStatus', 'auditLog', 'automationStatus', 'checkpointList', 'checkpointDiff',
    ])
  })

  it('scope 方法的载波 reject 同样折叠 gateway/service-unavailable（首参不改变折叠语义）', async () => {
    const recorder: MountRecorder = { mounted: [], calls: 0 }
    const git = { refs: vi.fn(async () => { throw new Error('socket gone') }) }
    const rpc = createGitRpcClient(fakeContext(recorder, git), Promise.resolve())
    const result = await rpc.refs('sess-1')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe(GATEWAY_UNAVAILABLE)
  })
})

describe('GitStatusSnapshot 类型面（wire 契约抽样）', () => {
  it('快照形状与 host types 声明同构（编译面护栏的运行期抽样）', () => {
    const snapshot: GitStatusSnapshot = {
      repoRoot: 'D:/repo',
      generatedAt: '2026-10-31T00:00:00.000Z',
      branch: {
        name: 'main', oid: null, abbrevOid: null, upstream: null,
        ahead: null, behind: null, detached: false, unborn: true,
      },
      staged: [], unstaged: [], untracked: [], conflicted: [], clean: true, workspaceOverride: false,
    }
    expect(snapshot.branch.unborn).toBe(true)
    expect(snapshot.clean).toBe(true)
  })
})
