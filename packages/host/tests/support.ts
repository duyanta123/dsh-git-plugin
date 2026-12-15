/**
 * 测试公共设施（范式照 dsh 树 workspace-changes/tests/support.ts：mkdtemp + cleanups
 * 逆序清理 + execFileSync 真 git 造仓库；断言纪律 = 验证世界而非自述）。
 *
 * SubprocessFace 的测试替身是真执行：spawn 真实 git 子进程（node child_process →
 * CreateProcess 语义按 PATH 解析可执行名），env 合并语义照 dsh subprocess
 * （types.ts:99-106：env 合并到净化后的父环境，`undefined` = 墓碑即删除）。
 */

import { execFileSync, spawn as nodeSpawn } from 'node:child_process'
import { once } from 'node:events'
import { realpathSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, resolve, join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { watch as chokidarWatch } from 'chokidar'
import type { SubprocessFace } from '../src/git-runner.ts'
import type { GitFsWatchFace } from '../src/watcher.ts'
import type { GitRepoScope } from '../src/types.ts'
import type { Config } from '../src/index.ts'
import { GitService } from '../src/index.ts'

/** Run git synchronously inside a fixture repository（world 重读用）。 */
export function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  })
}

/** A temporary directory removed by the returned cleanup. */
export async function scratchDir(prefix: string, cleanups: Array<() => Promise<unknown>>): Promise<string> {
  const created = await mkdtemp(join(tmpdir(), prefix))
  // Windows 的 %TEMP% 可能是 8.3 短名（CI: RUNNER~1）或大小写与磁盘不一致，git 返回
  // 规范长名——测试里的路径字符串必须与 git 输出同形。JS 版 realpath 不规范化这些
  // 形态，必须用 .native（GetFinalPathNameByHandle）。
  const dir = realpathSync.native(created)
  // Windows：git 子进程的瞬态 cwd 句柄/杀软扫描会让 rmdir 撞上 EBUSY——rm 带重试。
  cleanups.push(() => rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }))
  return dir
}

/**
 * A temporary git repository (`git init -q -b main`).
 *
 * 身份三态：
 * - `identity === undefined` → 写入夹具默认仓库级身份（t / t@example.com，与 `git()` 的 -c 同值）：
 *   引擎子进程（scrubbed env、无 -c）执行 revert/merge 等创建提交的命令时不依赖机器全局配置。
 * - 显式对象 → 只写给定键（身份查询用例造"部分身份"夹具）。
 * - `null` → 明确不写任何仓库级身份（依赖身份缺失的负向用例）。
 */
export async function scratchRepo(
  prefix: string,
  cleanups: Array<() => Promise<unknown>>,
  identity?: { name?: string; email?: string } | null,
): Promise<string> {
  const dir = await scratchDir(prefix, cleanups)
  git(dir, 'init', '-q', '-b', 'main')
  const resolved = identity === undefined ? { name: 't', email: 't@example.com' } : identity
  if (resolved?.name !== undefined) git(dir, 'config', 'user.name', resolved.name)
  if (resolved?.email !== undefined) git(dir, 'config', 'user.email', resolved.email)
  return dir
}

/**
 * 引擎级测试的 scope 夹具（0.5.0 提交序列 2——计划 §3.3 引擎公有方法 scope 首参）：
 * sessionId 'test'（直连调用面无 lookup 解析——消费面只有分片键/缓存键）、
 * workspaceRoot = 夹具仓库、source 标 'header-cwd'（直接给目录的测试通道，非解析
 * 产物——ScopeResolver 的行为面归 workspace.spec 的表驱动用例管）。
 * 0.5.0 提交序列 5：source 可选覆盖（identity 的 workspaceSource 投影断言需要
 * 'workspace-override' 夹具——service 直连把 scope 原样进引擎，来源即调用方给的值）。
 */
export function scopeOf(workspaceRoot: string, source: GitRepoScope['source'] = 'header-cwd'): GitRepoScope {
  return { sessionId: 'test', workspaceRoot, source, delegated: false }
}

/**
 * 双仓同 HEAD oid 夹具（0.5.0 提交序列 2——计划 §7.1「各引擎 spec：双仓同 oid
 * 『写只落 A』各 1 例」）：两个独立小仓库 A/B，各以**固定身份 + 固定日期 + 同一
 * 内容**提交一个文件 ⇒ 两仓 HEAD commit oid 逐字节相等（oid 的输入 = tree + 作者/
 * 提交者身份与时间戳 + 消息，全部钉死后与仓库路径无关）。夹具自检 oid 相等（漂移
 * 即抛——防世界差异污染「写只落 A」断言的唯一自由变量）。只建小仓库（R9——不建
 * 大世界，双仓夹具只建小仓库）。
 */
export async function twinRepos(
  prefix: string,
  cleanups: Array<() => Promise<unknown>>,
): Promise<{ a: string; b: string; oid: string }> {
  const seedDate = '2026-01-01T00:00:00+0000'
  const commitTwin = (repo: string): string => {
    execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-qm', 'twin base'], {
      cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_AUTHOR_DATE: seedDate, GIT_COMMITTER_DATE: seedDate },
    })
    return git(repo, 'rev-parse', 'HEAD').trim()
  }
  const a = await scratchRepo(`${prefix}a-`, cleanups)
  const b = await scratchRepo(`${prefix}b-`, cleanups)
  await writeFile(join(a, 'seed.txt'), 'twin\n', 'utf8')
  await writeFile(join(b, 'seed.txt'), 'twin\n', 'utf8')
  git(a, 'add', '.')
  git(b, 'add', '.')
  const oidA = commitTwin(a)
  const oidB = commitTwin(b)
  if (oidA !== oidB) throw new Error(`twinRepos fixture drifted: ${oidA} vs ${oidB} (same-seed commits must share the oid)`)
  return { a, b, oid: oidA }
}

/**
 * 真实 spawn 的 SubprocessFace 替身：真 git 子进程 + dsh env 合并语义
 * （父环境 ⊕ spec.env，`undefined` 墓碑 = 从父环境删除）。
 *
 * 输出保尾语义（dsh subprocess-local：stdout 溢出保尾部 + truncated 置真；
 * stderr 固定尾部）在本替身内模拟——readFrom 的 text 在 lossy 时只留最后 maxBytes 字节。
 *
 * @param record 可选记录数组：每次 spawn 的 {argv, cwd, env} 追加于此（断言前缀/env 用）。
 */
export function localSubprocess(record?: SpawnRecord[]): SubprocessFace {
  return {
    async resolveExecutable(command) {
      // node spawn 在 Windows 走 CreateProcess 的 PATH+.exe 解析，裸名即可命中；
      // 找不到时由 spawn 的 error 事件如实失败。
      return command
    },
    spawn(spec) {
      record?.push({ argv: [...spec.argv], cwd: spec.cwd, env: { ...spec.env } })
      const env: Record<string, string> = {}
      for (const [key, value] of Object.entries(process.env)) {
        if (value !== undefined) env[key] = value
      }
      for (const [key, value] of Object.entries(spec.env ?? {})) {
        if (value === undefined) delete env[key]
        else env[key] = value
      }
      const stdinSpec = spec.stdio.stdin
      const child = nodeSpawn(spec.argv[0] as string, spec.argv.slice(1) as string[], {
        cwd: spec.cwd,
        env,
        windowsHide: true,
        stdio: [stdinSpec === 'ignore' ? 'ignore' : 'pipe', 'pipe', 'pipe'],
      })
      const stdout: Buffer[] = []
      const stderr: Buffer[] = []
      let stdoutBytes = 0
      let stderrBytes = 0
      child.stdout?.on('data', (chunk: Buffer) => { stdout.push(chunk); stdoutBytes += chunk.length })
      child.stderr?.on('data', (chunk: Buffer) => { stderr.push(chunk); stderrBytes += chunk.length })
      // 强杀与管道读取竞态时，Windows 上流会发 ECONNRESET/EPIPE；无 error 监听会变成
      // 未捕获异常，直接带走 vitest worker（CI 的 "Worker exited unexpectedly"）。
      child.stdout?.on('error', () => {})
      child.stderr?.on('error', () => {})
      if (stdinSpec !== 'ignore') {
        child.stdin?.on('error', () => {})
        child.stdin?.end(stdinSpec.data)
      }
      let exited = false
      let abort: (() => void) | undefined
      const onExit = (): void => {
        exited = true
        if (abort !== undefined && spec.signal !== undefined) spec.signal.removeEventListener('abort', abort)
      }
      child.on('exit', onExit)
      child.on('error', onExit)
      if (spec.signal !== undefined) {
        abort = () => {
          // AbortSignal.timeout 在命令**正常结束之后**仍会触发；对早已退出的 PID 执行
          // taskkill /T /F 会命中被系统复用的无关进程——CI 上 vitest worker 随机消失
          //（"Worker exited unexpectedly"）的根因。
          if (exited || child.exitCode !== null) return
          // runbook §6.9：Windows 终止一律 taskkill /PID /T /F。
          const killer = nodeSpawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
          killer.on('error', () => {})
        }
        if (spec.signal.aborted) abort()
        else spec.signal.addEventListener('abort', abort, { once: true })
      }
      const done = new Promise<{ exitCode: number | null; signal?: unknown }>((resolveDone) => {
        child.on('error', () => { resolveDone({ exitCode: null }) })
        child.on('close', (code) => { resolveDone({ exitCode: code }) })
      })
      const tail = (buffers: Buffer[], bytes: number): string =>
        Buffer.concat(buffers).subarray(-bytes).toString('utf8')
      const stdoutText = () => stdoutBytes > spec.stdio.stdout.maxBytes
        ? tail(stdout, spec.stdio.stdout.maxBytes)
        : Buffer.concat(stdout).toString('utf8')
      const stderrText = () => stderrBytes > spec.stdio.stderr.maxBytes
        ? tail(stderr, spec.stdio.stderr.maxBytes)
        : Buffer.concat(stderr).toString('utf8')
      return {
        done,
        collected: {
          stdout: {
            readFrom(offset: number) {
              const text = stdoutText()
              return { text: text.slice(offset), lossy: stdoutBytes > spec.stdio.stdout.maxBytes }
            },
          },
          stderr: {
            readFrom(offset: number) {
              const text = stderrText()
              return { text: text.slice(offset), lossy: stderrBytes > spec.stdio.stderr.maxBytes }
            },
          },
        },
      }
    },
  }
}

/** 一次 spawn 的记录（前缀/env 断言用）。 */
export interface SpawnRecord {
  argv: readonly string[]
  cwd: string
  env: Readonly<Record<string, string | undefined>>
}

/** A controlled `GIT_CONFIG_GLOBAL` file (identity 测试的确定性全局配置)。 */
export async function scratchGlobalConfig(
  prefix: string,
  cleanups: Array<() => Promise<unknown>>,
  entries: Record<string, string>,
): Promise<string> {
  const file = join(await scratchDir(prefix, cleanups), 'gitconfig-global')
  const body = Object.entries(entries).map(([key, value]) => `[${key.slice(0, key.lastIndexOf('.'))}]\n\t${key.slice(key.lastIndexOf('.') + 1)} = ${value}`).join('\n')
  await writeFile(file, `${body}\n`, 'utf8')
  return file
}

// ---------- M9 watcher 的 fs watch 面替身 ----------

/**
 * chokidar@5 的宿主 fs watch 面 —— dsh fs-local `LocalFileSystem.watch`
 * （packages/fs/fs-local/src/index.ts:70-91）的**行为仿真**（B 级，PORTING.md 登记）：
 *   - 目录目标 = chokidar 监目录 `depth: 0`（只监直接子项），无 ignore 过滤；
 *   - 文件目标 = 监父目录，`ignored` 只放行根与目标本身；
 *   - 事件回调（失效）不带内容路径；`signal` 只取消初始化，close 关闭已建立者。
 * resolve 与 fs-local 同为「路径定型」语义（缺省不要求存在——absent 文件目标由
 * watch 内部的 stat 兜成父目录监听，目标被创建时照常触发）。
 */
export function chokidarFsFace(): GitFsWatchFace {
  return {
    async resolve(path) {
      return resolve(String(path))
    },
    async watch(target, changed, signal) {
      signal.throwIfAborted()
      const path = resolve(String(target))
      let directory = false
      try {
        directory = (await stat(path)).isDirectory()
      } catch {
        directory = false
      }
      const root = directory ? path : dirname(path)
      const watcher = chokidarWatch(root, {
        ignoreInitial: true,
        depth: 0,
        ...(directory ? {} : {
          ignored: (entry: string) => resolve(entry) !== root && resolve(entry) !== path,
        }),
      })
      watcher.on('all', (_event, entry) => {
        if (directory || resolve(String(entry)) === path) changed()
      })
      watcher.on('error', (error: unknown) => {
        changed(error instanceof Error ? error : new Error(String(error)))
      })
      try {
        await once(watcher, 'ready', { signal })
      } catch (error) {
        await watcher.close()
        throw error
      }
      return async () => { await watcher.close() }
    },
  }
}

/** 一次手动 watch 的记录（三目标形状/引用计数/close 断言用）。 */
export interface RecordedWatch {
  /** 解析后的目标绝对路径。 */
  target: string
  /** 失效回调：测试用它手动模拟 fs 事件（`changed()` 无参 / `changed(error)` 报错）。 */
  changed: (error?: Error) => void
  /** close 已调用（watcher 已关）。 */
  closed: boolean
  /** close 调用次数。 */
  closeCount: number
}

export interface ManualFsFaceHandle {
  face: GitFsWatchFace
  records: RecordedWatch[]
  /** 触发全部未关闭 watcher 的失效回调（无参 = 正常失效）。 */
  fireAll(): void
}

/**
 * 手动 fs watch 面：watch() 只记录、由测试手动触发 `changed()`。
 * 用于防抖合并、R2 抑制、R3/R5 触发、引用计数与 R6 changed(error) 降级的确定性断言。
 */
export function manualFsFace(): ManualFsFaceHandle {
  const records: RecordedWatch[] = []
  return {
    records,
    fireAll() {
      for (const record of records) {
        if (!record.closed) record.changed()
      }
    },
    face: {
      async resolve(path) {
        return resolve(String(path))
      },
      async watch(target, changed) {
        const record: RecordedWatch = { target: resolve(String(target)), changed, closed: false, closeCount: 0 }
        records.push(record)
        return async () => {
          record.closed = true
          record.closeCount += 1
        }
      },
    },
  }
}

/**
 * 拒绝式 fs watch 面 —— SSH/远端执行世界仿真（dsh fs 基类 `FileSystem.watch` 默认
 * 实现 packages/fs/fs/src/index.ts:116-121：`Promise.reject(FsError)`；ssh provider
 * 无 watch override 即走此路径）。resolve 可用（远端 resolve 存在，缺的只是 watch）。
 */
export function rejectingFsFace(): GitFsWatchFace & { resolveCalls: number; watchAttempts: number } {
  const face = {
    resolveCalls: 0,
    watchAttempts: 0,
    async resolve(path: string) {
      face.resolveCalls += 1
      return resolve(String(path))
    },
    watch() {
      face.watchAttempts += 1
      return Promise.reject(new Error('Filesystem watching is not supported by this provider.'))
    },
  }
  return face
}

// ---------- GitService 测试装配工厂（各 spec 局部 makeService 的共用半） ----------

/** makeGitService 的返回 harness：ctx 供后置 provide（attachTools）与 session 事件发射用。 */
export interface GitServiceHarness {
  service: InstanceType<typeof GitService>
  ctx: Context
}

/**
 * makeGitService 的差异面 = Config 全键（optional）+ 三个装配设施键。
 * 设施键不是 Config 键（host Config 无 record/subprocess/provides 同名键），
 * `| undefined` 显式给出以兼容 exactOptionalPropertyTypes 的条件赋值。
 */
export interface GitServiceTestConfig extends Config {
  /** localSubprocess 的 spawn 记录数组（前缀/env 断言用；缺省不记录）。 */
  record?: SpawnRecord[] | undefined
  /** 自定义 SubprocessFace 替身（status/diff 注入包装替身用；缺省 localSubprocess(record)）。 */
  subprocess?: SubprocessFace | undefined
  /** 构造前按序注入的额外 face（agent-tools 的 tools / message-gen 的 llm / checkpoints 的 workspaceChanges / 0.4.1 的 sessions）。 */
  provides?: ReadonlyArray<readonly [string, unknown]> | undefined
}

/**
 * GitService 测试装配工厂：26 个 spec 局部 makeService 的共用半收敛于此——
 * `new Context() as never` + provide('subprocess', localSubprocess(…)) + 构造前
 * provides + `new GitService(ctx, config)`，装配语义逐 spec 保真：
 *   - `repo` → `workspaceOverride`（位置参数，调用方原样传入）；
 *   - 基线 Config 只放**全部 spec 一致**的两键（gitCommand: 'git'、fastTimeoutMs:
 *     15_000）；其余差异键（commitTimeoutMs、networkTimeoutMs、outputMaxBytes、
 *     autoFetchIntervalMs、llm 三键、agentTools、guard 三键、ghCommand、autoCommit
 *     六键等）由调用方经 `config` 逐键表达——**不归一化**：spec 原本省略的键继续
 *     缺席，保持原有的「缺省走 schemastery 默认 / undefined 语义」（例如省略
 *     autoFetchIntervalMs 与显式 0 在运行时同为不挂定时器，但键面照旧）；
 *   - `record`/`subprocess`/`provides` 在构造前生效，注入时序与原 spec 相同
 *     （subprocess → provides → 构造）。
 */
export function makeGitService(repo: string, config: GitServiceTestConfig = {}): GitServiceHarness {
  const { record, subprocess, provides, ...overrides } = config
  const ctx = new Context() as never
  const face = ctx as { provide(name: string, value: unknown): void }
  face.provide('subprocess', subprocess ?? localSubprocess(record))
  for (const [name, value] of provides ?? []) face.provide(name, value)
  const service = new GitService(ctx, {
    gitCommand: 'git', fastTimeoutMs: 15_000, workspaceOverride: repo, ...overrides,
  })
  return { service, ctx }
}
