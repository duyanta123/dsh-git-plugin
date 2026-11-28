/**
 * workspace.ts 集成测试（spec §⑥ 范式：真实临时目录；断言 = 解析结果落盘真实路径）。
 * 覆盖：session→cwd 解析服务面（eligibleSessionCwd / observe 时机）、
 * Config.workspaceOverride 优先、git/session-workspace-unresolved 域码；
 * 0.4.1 Phase 0（docs/dsh-gitkit-会话级改造计划-v3.md §4 条目 1/§7.1）：per-session
 * 记忆 + activeWorkspaces（live 过滤/disposed 逐出/同目录去重）+ workspaceOfSession
 * （workingDirectory 权威源 → header.cwd 回退 → git/scope-unavailable 三态）+ overrideConfig。
 */

import { realpath } from 'node:fs/promises'
import { remoteErrorOf } from '@deepseek-ai/dsh-typert-protocol'
import { afterEach, describe, expect, it } from 'vitest'
import { WorkspaceResolver, eligibleSessionCwd } from '../src/workspace.ts'
import type { GitSessionEventFace, GitSessionFace, GitWorkspaceQueryHost } from '../src/workspace.ts'
import { scratchDir } from './support.ts'

const cleanups: Array<() => Promise<unknown>> = []
afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()!()
})

function header(cwd?: string, origin?: string, delegationDepth?: number) {
  // exactOptionalPropertyTypes：可选键只以「存在且为 string/number」或「缺键」出现。
  return {
    ...(cwd === undefined ? {} : { cwd }),
    ...(origin === undefined ? {} : { origin }),
    ...(delegationDepth === undefined ? {} : { delegationDepth }),
  }
}

describe('eligibleSessionCwd（dsh workspace-changes index.ts:60-62 资格语义）', () => {
  it('普通顶层会话：返回 header.cwd', () => {
    expect(eligibleSessionCwd(header('D:/repo', 'user'))).toBe('D:/repo')
  })

  it('子代理来源：跳过（undefined）', () => {
    expect(eligibleSessionCwd(header('D:/repo', 'subagent'))).toBeUndefined()
  })

  it('被委托回合（delegationDepth > 0）：跳过', () => {
    expect(eligibleSessionCwd(header('D:/repo', 'user', 1))).toBeUndefined()
    expect(eligibleSessionCwd(header('D:/repo', 'user', 3))).toBeUndefined()
  })

  it('无 cwd（宿主进程外会话）与空串：跳过', () => {
    expect(eligibleSessionCwd(header(undefined, 'user'))).toBeUndefined()
    expect(eligibleSessionCwd(header('', 'user'))).toBeUndefined()
  })

  it('delegationDepth 缺省视为 0（?? 0）', () => {
    expect(eligibleSessionCwd(header('D:/repo', 'user', undefined))).toBe('D:/repo')
  })
})

describe('WorkspaceResolver（session → cwd + workspaceOverride）', () => {
  it('非 turn/start 事件不记忆（observe 时机 = workspace-changes index.ts:84-87）', async () => {
    const dir = await scratchDir('dshgit-ws-', cleanups)
    const resolver = new WorkspaceResolver('')
    resolver.observe({ id: 'session-1', header: header(dir, 'user') }, { type: 'turn/end' })
    resolver.observe({ id: 'session-1', header: header(dir, 'user') }, { type: 'tool/result' })
    expect(resolver.observedSessionCwd).toBeUndefined()
    await expect(resolver.resolve()).rejects.toMatchObject({ code: 'git/session-workspace-unresolved' })
  })

  it('turn/start 记忆最近一个顶层会话 cwd，realpath 规范化（recorder.ts:136 语义）', async () => {
    const dir = await scratchDir('dshgit-ws-', cleanups)
    const resolver = new WorkspaceResolver('')
    resolver.observe({ id: 'session-1', header: header('D:/does-not-exist', 'user') }, { type: 'turn/start' })
    resolver.observe({ id: 'session-1', header: header(dir, 'user') }, { type: 'turn/start' })
    expect(resolver.observedSessionCwd).toBe(dir)
    const resolution = await resolver.resolve()
    expect(resolution.source).toBe('session')
    expect(resolution.root).toBe(await realpath(dir))
  })

  it('workspaceOverride 优先于已记忆的会话 cwd', async () => {
    const overrideDir = await scratchDir('dshgit-ws-ov-', cleanups)
    const sessionDir = await scratchDir('dshgit-ws-se-', cleanups)
    const resolver = new WorkspaceResolver(overrideDir)
    resolver.observe({ id: 'session-1', header: header(sessionDir, 'user') }, { type: 'turn/start' })
    const resolution = await resolver.resolve()
    expect(resolution.source).toBe('workspace-override')
    expect(resolution.root).toBe(await realpath(overrideDir))
  })

  it('workspaceOverride 指向不存在目录：解析失败且不回落会话（显式配置坏了要响）', async () => {
    const sessionDir = await scratchDir('dshgit-ws-se-', cleanups)
    const resolver = new WorkspaceResolver('D:/definitely/not/a/dir/dshgit')
    resolver.observe({ id: 'session-1', header: header(sessionDir, 'user') }, { type: 'turn/start' })
    const error = await resolver.resolve().then(
      () => { throw new Error('expected rejection') },
      (cause: unknown) => cause,
    )
    expect(remoteErrorOf(error)?.code).toBe('git/session-workspace-unresolved')
    expect((error as Error).message).toContain('workspaceOverride')
  })

  it('会话目录消失：git/session-workspace-unresolved', async () => {
    const dir = await scratchDir('dshgit-ws-gone-', cleanups)
    const resolver = new WorkspaceResolver('')
    resolver.observe({ id: 'session-1', header: header(dir, 'user') }, { type: 'turn/start' })
    await rmDir(dir)
    await expect(resolver.resolve()).rejects.toMatchObject({ code: 'git/session-workspace-unresolved' })
  })

  it('经宿主事件面自挂 session/event（构造期注册形态）', async () => {
    const dir = await scratchDir('dshgit-ws-ct-', cleanups)
    const registered: string[] = []
    const listeners: Array<(session: { id: string; header: Record<string, unknown> }, event: { type: string }) => void> = []
    const host = {
      on(event: string, listener: (session: { id: string; header: Record<string, unknown> }, event: { type: string }) => void) {
        registered.push(event)
        listeners.push(listener)
        return listener
      },
      // 0.4.1 Phase 0：GitWorkspaceQueryHost 的切片现读通道（本用例不提供 sessions/
      // workingDirectory ⇒ get 恒 undefined——切片缺席降级路径）。
      get(_key: string) { return undefined },
    }
    const resolver = new WorkspaceResolver('', host)
    // 0.4.1 Phase 0：session/event 与 session/disposed 双监听都注册（ disposed 是新面）。
    expect(registered).toContain('session/event')
    expect(registered).toContain('session/disposed')
    expect(listeners).toHaveLength(2)
    listeners[0]!({ id: 'session-1', header: header(dir, 'user') }, { type: 'turn/start' })
    const resolution = await resolver.resolve()
    expect(resolution.source).toBe('session')
    expect(resolution.root).toBe(await realpath(dir))
  })
})

async function rmDir(dir: string): Promise<void> {
  const { rm } = await import('node:fs/promises')
  await rm(dir, { recursive: true, force: true })
}

// ---------- 0.4.1 Phase 0：per-session 记忆 + activeWorkspaces + workspaceOfSession ----------

/**
 * 可编程宿主 stub：事件监听记录（fire 手动触发）+ sessions/workingDirectory 两个
 * 可选切片（缺省 = 缺席，get(key) 恒 undefined——降级路径的输入）。
 */
function hostStub(options: {
  sessions?: ReadonlyMap<string, GitSessionFace>
  workingDirectory?(session: GitSessionFace): string | undefined
} = {}): { host: GitWorkspaceQueryHost; fire(kind: 'session/event' | 'session/disposed', session: GitSessionFace, event?: GitSessionEventFace): void } {
  const listeners = new Map<string, Array<(session: GitSessionFace, event?: GitSessionEventFace) => void>>()
  return {
    host: {
      on(event: string, listener: (session: GitSessionFace, event?: GitSessionEventFace) => void) {
        const bucket = listeners.get(event) ?? []
        bucket.push(listener)
        listeners.set(event, bucket)
        return listener
      },
      get(key: string) {
        if (key === 'sessions') {
          return options.sessions === undefined ? undefined : { get: (id: string) => options.sessions!.get(id) }
        }
        if (key === 'workingDirectory') {
          return options.workingDirectory === undefined ? undefined : { get: (session: GitSessionFace) => options.workingDirectory!(session) }
        }
        return undefined
      },
    } as GitWorkspaceQueryHost,
    fire(event, session, eventFace) {
      for (const listener of listeners.get(event) ?? []) listener(session, eventFace)
    },
  }
}

function start(event: GitSessionEventFace = { type: 'turn/start' }): GitSessionEventFace {
  return event
}

describe('activeWorkspaces（0.4.1 Phase 0——写守卫歧义判据）', () => {
  it('turn/start 记忆 per-session 目录；不同目录去重计数', async () => {
    const dirA = await scratchDir('dshgit-ws-aw-a-', cleanups)
    const dirB = await scratchDir('dshgit-ws-aw-b-', cleanups)
    const { host } = hostStub()
    const resolver = new WorkspaceResolver('', host)
    resolver.observe({ id: 's-a', header: header(dirA, 'user') }, start())
    resolver.observe({ id: 's-b', header: header(dirB, 'user') }, start())
    const dirs = resolver.activeWorkspaces()
    expect(dirs.size).toBe(2)
    expect([...dirs]).toEqual([dirA, dirB])
  })

  it('同目录多会话去重（size=1 ⇒ 写不歧义——D5 判歧义口径）', async () => {
    const dir = await scratchDir('dshgit-ws-aw-same-', cleanups)
    const resolver = new WorkspaceResolver('', hostStub().host)
    resolver.observe({ id: 's-a', header: header(dir, 'user') }, start())
    resolver.observe({ id: 's-b', header: header(dir, 'user') }, start())
    expect(resolver.activeWorkspaces().size).toBe(1)
  })

  it('session/disposed 逐出 + 计算时过滤 sessions.get(id)===undefined（live 才计入）', async () => {
    const dirA = await scratchDir('dshgit-ws-aw-lv-', cleanups)
    const dirB = await scratchDir('dshgit-ws-aw-gone-', cleanups)
    const sessions = new Map<string, GitSessionFace>([
      ['s-a', { id: 's-a', header: header(dirA, 'user') }],
      // s-b 不在 live 表（事件迟到兜底路径）。
    ])
    const stub = hostStub({ sessions })
    const resolver = new WorkspaceResolver('', stub.host)
    resolver.observe({ id: 's-a', header: header(dirA, 'user') }, start())
    resolver.observe({ id: 's-b', header: header(dirB, 'user') }, start())
    // s-b 不在 live 表 ⇒ 过滤；只剩 A。
    expect(resolver.activeWorkspaces().size).toBe(1)
    // 事件路径逐出：disposed 后 A 也退场（此时 face 里仍查得到也无效——记忆已删）。
    sessions.delete('s-a')
    stub.fire('session/disposed', { id: 's-a', header: header(dirA, 'user') })
    expect(resolver.activeWorkspaces().size).toBe(0)
  })

  it('sessions face 缺席 ⇒ 不过滤（保守——宁可误拒不误放）', async () => {
    const dir = await scratchDir('dshgit-ws-aw-noface-', cleanups)
    const resolver = new WorkspaceResolver('', hostStub().host)
    resolver.observe({ id: 's-a', header: header(dir, 'user') }, start())
    expect(resolver.activeWorkspaces().size).toBe(1)
  })

  it('子代理/委托/无 cwd 会话不入记忆（eligibleSessionCwd 同口径）', async () => {
    const dir = await scratchDir('dshgit-ws-aw-sub-', cleanups)
    const resolver = new WorkspaceResolver('', hostStub().host)
    resolver.observe({ id: 's-sub', header: header(dir, 'subagent') }, start())
    resolver.observe({ id: 's-del', header: header(dir, 'user', 1) }, start())
    resolver.observe({ id: 's-cwdless', header: header(undefined, 'user') }, start())
    expect(resolver.activeWorkspaces().size).toBe(0)
  })
})

describe('workspaceOfSession（0.4.1 Phase 0——live 会话目录解析）', () => {
  it('workingDirectory face 在场 ⇒ 投影值权威；face 缺席 ⇒ 回退 header.cwd（任务公式）', async () => {
    const dir = await scratchDir('dshgit-ws-os-wd-', cleanups)
    const projected = await scratchDir('dshgit-ws-os-proj-', cleanups)
    const session: GitSessionFace = { id: 's-1', header: header(dir, 'user') }
    const withFace = hostStub({
      sessions: new Map([['s-1', session]]),
      workingDirectory: () => projected,
    })
    const resolver = new WorkspaceResolver('', withFace.host)
    await expect(resolver.workspaceOfSession('s-1')).resolves.toBe(await realpath(projected))
    // face 缺席：回退 header.cwd。
    const withoutFace = hostStub({ sessions: new Map([['s-1', session]]) })
    const fallback = new WorkspaceResolver('', withoutFace.host)
    await expect(fallback.workspaceOfSession('s-1')).resolves.toBe(await realpath(dir))
  })

  it('live 缺席 ⇒ git/scope-unavailable（details.sessionId；0.4.1 无持久化回退）', async () => {
    const resolver = new WorkspaceResolver('', hostStub({ sessions: new Map() }).host)
    const error = await resolver.workspaceOfSession('s-missing').then(
      () => { throw new Error('expected rejection') },
      (cause: unknown) => cause,
    )
    const remote = remoteErrorOf(error)
    expect(remote?.code).toBe('git/scope-unavailable')
    expect(remote?.details).toEqual({ sessionId: 's-missing' })
  })

  it('会话目录消失 ⇒ git/scope-unavailable（realpath 失败不回落）', async () => {
    const dir = await scratchDir('dshgit-ws-os-gone-', cleanups)
    const resolver = new WorkspaceResolver('', hostStub({
      sessions: new Map([['s-1', { id: 's-1', header: header(dir, 'user') }]]),
    }).host)
    await rmDir(dir)
    const error = await resolver.workspaceOfSession('s-1').then(
      () => { throw new Error('expected rejection') },
      (cause: unknown) => cause,
    )
    expect(remoteErrorOf(error)?.code).toBe('git/scope-unavailable')
    expect(remoteErrorOf(error)?.details).toEqual({ sessionId: 's-1' })
  })

  it('overrideConfig：Config.workspaceOverride 原样透出（空串 = 自动）', () => {
    expect(new WorkspaceResolver('').overrideConfig).toBe('')
    expect(new WorkspaceResolver('D:/pinned').overrideConfig).toBe('D:/pinned')
  })
})
