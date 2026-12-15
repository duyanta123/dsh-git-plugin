/**
 * error-map 测试（本模块 ask §④；spec §3.4）：
 * Record<GitCode, …> 的穷尽在编译面（host 增删域码即编译错）；本文件运行期再锁
 * ① 全域码都有条目且键值恰等；② 条目的词典键在 zh/en 都存在；③ 动作清单 = spec
 * §3.4 的清单；④ 视图模型（params/details 脱敏/陌生码回落/gateway 条目）。
 *
 * **0.5.0 会话级改造**（提交序列 7；计划 v3 §3.7 错误映射行）：gateway 保留码表
 * 扩到七键（spec 三码 + lookup 面四码 → `refresh.hint` + reload；旧宿主由 RPC 层
 * 归一化为 `client/host-outdated` → `refresh.hostOutdated` 无动作）；两个 scope
 * 域码的条目（scope-required 无动作 / scope-unavailable 带 retry——会话归档恢复后
 * 可重解析）；不可用类域码判据 `isUnavailableCode`（三码同列，状态源/header/变更
 * 面板共用的唯一权威）。
 */

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { GitCode } from '../../src/client/error-map.ts'
import {
  CLIENT_MAP, ERROR_MAP, GATEWAY_MAP, REFRESH_HINT_CODES, UNAVAILABLE_CODES, errorMapEntry, errorNoticeView, isUnavailableCode,
} from '../../src/client/error-map.ts'
import { GitErrorNotice } from '../../src/client/components/GitErrorNotice.tsx'
import { gitEn, gitZh } from '../../src/client/locales.ts'
import { zhT } from './support.ts'
import { GIT_PROTOCOL_VERSION, HOST_PROTOCOL_MISMATCH_CODE } from '../../src/types.ts'

/** host 包声明过的域码全集（GitCode 类型面镜像；host 增删码时先编译错后改此表）。 */
const ALL_GIT_CODES: readonly GitCode[] = [
  'git/no-repository',
  'git/session-workspace-unresolved',
  'git/identity-missing',
  'git/nothing-staged',
  'git/empty-message',
  'git/no-upstream',
  'git/no-remote',
  'git/diverged',
  'git/push-rejected',
  'git/auth-failed',
  'git/pull-diverged',
  'git/timeout',
  'git/git-error',
  'git/llm-route-unresolved',
  'git/llm-failed',
  'git/no-paths',
  'git/bad-request',
  'git/hook-failed',
  'git/no-branch',
  'git/dirty-worktree',
  'git/choose-remote',
  // V2 批次一管理面新码（host refs-admin 模块；plan §3.4）。
  'git/branch-not-found',
  'git/branch-not-merged',
  'git/branch-exists',
  'git/tag-exists',
  'git/tag-not-found',
  'git/worktree-failed',
  // V2 批次二历史面新码（host blame/time-travel/graph 扩展；plan §4.4）。
  'git/blame-oversized',
  'git/merge-conflict',
  'git/unknown-revision',
  'git/operation-in-progress',
  // V2 批次三提交链路与护栏新码（host staging-patch/stash/guard-scan；plan §5.4）。
  'git/stage-patch-failed',
  'git/stash-not-found',
  'git/commit-blocked',
  // V2 批次四体验集成新码（host admin-repo/pr；plan §6.4）。
  'git/init-failed',
  'git/pr-tool-missing',
  'git/pr-create-failed',
  // V3 批次四检查点新码（host session-watch/checkpoints；plan §6.5）。
  'git/checkpoint-unavailable',
  // 0.4.1 Phase 0 fail-closed 两码（host error-codes.ts；docs/dsh-gitkit-会话级改造计划-v3.md §4 条目 2）。
  'git/scope-required',
  'git/scope-unavailable',
]

describe('ERROR_MAP — Record 穷尽约束（运行期镜像）', () => {
  it('键域恰为 host 声明的域码全集（不多不少）', () => {
    const keys = Object.keys(ERROR_MAP).sort()
    expect(keys).toEqual([...ALL_GIT_CODES].sort())
  })

  it('每个条目的词典键在 zh/en 都存在（词条不悬空）', () => {
    for (const [code, entry] of Object.entries(ERROR_MAP)) {
      expect(gitZh[entry.key], `${code} → ${entry.key}: zh 缺词条`).toBeTruthy()
      expect((gitEn as Record<string, string>)[entry.key], `${code} → ${entry.key}: en 缺词条`).toBeTruthy()
    }
  })

  it('词典 error.<name> 键与域码一一对应（去 git/ 前缀的命名规则）', () => {
    for (const code of ALL_GIT_CODES) {
      const expected = `error.${code.slice('git/'.length)}`
      expect(ERROR_MAP[code]?.key).toBe(expected)
    }
  })
})

describe('动作清单 = spec §3.4', () => {
  it('service-unavailable → retry；no-upstream → set-upstream；diverged → fetch/pull', () => {
    expect(errorMapEntry('gateway/service-unavailable')?.actions).toEqual(['retry'])
    expect(errorMapEntry('git/no-upstream')?.actions).toEqual(['set-upstream'])
    expect(errorMapEntry('git/diverged')?.actions).toEqual(['fetch', 'pull'])
  })

  it('UI 批次 B：auth-failed / timeout / git-error → retry；push-rejected → fetch/pull；pull-diverged / no-repository 仍无动作', () => {
    expect(errorMapEntry('git/auth-failed')?.actions).toEqual(['retry'])
    expect(errorMapEntry('git/timeout')?.actions).toEqual(['retry'])
    expect(errorMapEntry('git/git-error')?.actions).toEqual(['retry'])
    expect(errorMapEntry('git/push-rejected')?.actions).toEqual(['fetch', 'pull'])
    // pull-diverged 重试必然重现（插件内无快进合并路径）；no-repository 无动作可给。
    expect(errorMapEntry('git/pull-diverged')?.actions ?? []).toEqual([])
    expect(errorMapEntry('git/no-repository')?.actions ?? []).toEqual([])
  })

  it('gateway 保留码七键齐备（spec §3.4 三码 + 0.5.0 lookup 面四码）；陌生 code → null（client 容忍陌生码）', () => {
    expect(Object.keys(GATEWAY_MAP).sort()).toEqual([
      'gateway/cancelled', 'gateway/input-invalid', 'gateway/service-unavailable',
      ...REFRESH_HINT_CODES,
    ].sort())
    expect(errorMapEntry('git/__totally-unknown__')).toBeNull()
    expect(errorMapEntry('gateway/not-a-code')).toBeNull()
    expect(errorMapEntry('')).toBeNull()
  })
})

// ── 0.5.0 会话级改造的错误映射（提交序列 7；计划 v3 §3.7 错误映射行）────────────────

describe('0.5.0 — scope 域码与 lookup 面四码的条目', () => {
  it('git/scope-required（写作用域歧义/无上下文）：{reason} 插值、无动作（fail-closed 的说明面——重试无意义）', () => {
    const view = errorNoticeView({
      code: 'git/scope-required', message: 'ambiguous', details: { reason: 'ambiguous-session-workspace' },
    })
    expect(view.key).toBe('error.scope-required')
    expect(view.params).toEqual({ reason: 'ambiguous-session-workspace' })
    expect(view.actions).toEqual([])
    // 词典插值位在位（zh/en 双语）。
    expect(gitZh['error.scope-required']).toContain('{reason}')
    expect(gitEn['error.scope-required']).toContain('{reason}')
    // details 形状漂移 ⇒ 空串插值不炸。
    expect(errorNoticeView({ code: 'git/scope-required', message: 'x', details: undefined }).params).toEqual({ reason: '' })
  })

  it('git/scope-unavailable（会话/目录不可解析）：{sessionId} 如实插值 + retry 动作（会话归档→恢复后重解析即成功）', () => {
    const view = errorNoticeView({
      code: 'git/scope-unavailable', message: 'gone', details: { sessionId: 'sess-9' },
    })
    expect(view.key).toBe('error.scope-unavailable')
    expect(view.params).toEqual({ sessionId: 'sess-9' })
    expect(view.actions).toEqual(['retry'])
    expect(gitZh['error.scope-unavailable']).toContain('{sessionId}')
    expect(gitEn['error.scope-unavailable']).toContain('{sessionId}')
    expect(errorMapEntry('git/scope-unavailable')?.actions).toEqual(['retry'])
    // details 形状漂移 ⇒ 插值落空：params 仍安全降级，主文案换无插位的替代键（不留「不可用（）」）。
    const drifted = errorNoticeView({ code: 'git/scope-unavailable', message: 'gone', details: undefined })
    expect(drifted.params).toEqual({ sessionId: '' })
    expect(drifted.key).toBe('error.scope-unavailable.none')
    expect(gitZh['error.scope-unavailable.none']).not.toContain('{sessionId}')
    expect(gitEn['error.scope-unavailable.none']).not.toContain('{sessionId}')
  })

  it('lookup 面四码（REFRESH_HINT_CODES）→ refresh.hint + reload 动作（先刷新，仍无效则重启 DSH）', () => {
    expect([...REFRESH_HINT_CODES]).toEqual([
      'gateway/arguments-invalid', 'gateway/lookup-unavailable', 'gateway/lookup-not-found', 'gateway/provider-mismatch',
    ])
    for (const code of REFRESH_HINT_CODES) {
      const view = errorNoticeView({ code, message: 'lookup failed', details: { field: 'x' } })
      expect(view.key, code).toBe('refresh.hint')
      expect(view.actions, code).toEqual(['reload'])
      expect(view.params, code).toEqual({})
      expect(view.fallbackText, code).toBeNull()
      expect(GATEWAY_MAP[code], code).toEqual({ key: 'refresh.hint', actions: ['reload'] })
    }
    // 词条 zh/en 在场且覆盖「先刷新、仍无效则重启」两个方向。
    expect(gitZh['refresh.hint']).toContain('刷新')
    expect(gitZh['refresh.hint']).toContain('重启')
    expect(gitEn['refresh.hint']).toContain('Refresh')
    expect(gitEn['refresh.hint']).toContain('restart')
    // 既有三码的条目不被四码扩表波及。
    expect(errorMapEntry('gateway/service-unavailable')).toEqual({ key: 'error.gateway-service-unavailable', actions: ['retry'] })
    expect(errorMapEntry('gateway/cancelled')?.key).toBe('error.gateway')
    expect(errorMapEntry('gateway/input-invalid')?.key).toBe('error.gateway')
  })

  it('client/host-outdated → refresh.hostOutdated（无动作；协议握手确认宿主仍缓存旧描述符）', () => {
    const view = errorNoticeView({ code: HOST_PROTOCOL_MISMATCH_CODE, message: 'args fields do not match' })
    expect(view.key).toBe('refresh.hostOutdated')
    expect(view.actions).toEqual([])
    expect(view.fallbackText).toBeNull()
    expect(errorMapEntry(HOST_PROTOCOL_MISMATCH_CODE)).toEqual({ key: 'refresh.hostOutdated' })
    expect(CLIENT_MAP[HOST_PROTOCOL_MISMATCH_CODE]).toEqual({ key: 'refresh.hostOutdated' })
    expect(gitZh['refresh.hostOutdated']).toContain('重新启动 DSH')
    expect(gitEn['refresh.hostOutdated']).toContain('restart DSH')
    expect(GIT_PROTOCOL_VERSION).toBeGreaterThan(0)
  })

  it('git/session-workspace-unresolved 在 0.5.0 归入 override 失效提示（唯一来源 = 配置目录不可解析）', () => {
    expect(errorMapEntry('git/session-workspace-unresolved')?.key).toBe('error.session-workspace-unresolved')
    expect(errorMapEntry('git/session-workspace-unresolved')?.actions ?? []).toEqual([])
    for (const dictionary of [gitZh, gitEn]) {
      const text = (dictionary as Record<string, string>)['error.session-workspace-unresolved'] ?? ''
      expect(text).toContain('workspaceOverride')
      expect(text).not.toContain('{repoRoot}') // 不再按「目标目录不是仓库」措辞
    }
  })
})

describe('0.5.0 — isUnavailableCode（「仓库不可用」投影的唯一权威）', () => {
  it('三码同列：no-repository / session-workspace-unresolved / scope-unavailable', () => {
    expect([...UNAVAILABLE_CODES]).toEqual([
      'git/no-repository', 'git/session-workspace-unresolved', 'git/scope-unavailable',
    ])
    for (const code of UNAVAILABLE_CODES) expect(isUnavailableCode(code), code).toBe(true)
  })

  it('其余域码、gateway 码与陌生码一律 false（不按 git/ 前缀一刀切）', () => {
    for (const code of [
      'git/scope-required', 'git/timeout', 'git/git-error', 'git/blame-oversized',
      'gateway/service-unavailable', 'gateway/lookup-not-found', 'git/__unknown__', '',
    ]) {
      expect(isUnavailableCode(code), code).toBe(false)
    }
  })
})

describe('GitErrorNotice — 0.5.0 重试位的渲染条件（react-dom/server 静态渲染；组件零 primitives 依赖）', () => {
  /** 渲染一个错误条（onAction 缺席 = 调用方未提供动作执行面）。 */
  function render(code: string, onAction?: (action: string) => void): string {
    const props = {
      error: { code, message: 'boom', details: { sessionId: 'sess-9', reason: 'ambiguous-session-workspace' } },
      t: zhT as unknown as TranslateNS<'git'>,
      ...(onAction !== undefined ? { onAction } : {}),
    }
    return renderToStaticMarkup(createElement(GitErrorNotice as never, props as never))
  }

  it('git/scope-unavailable：onAction 在场 ⇒ 渲染「重试」动作位；缺席 ⇒ 只有文案（不留死按钮）', () => {
    const withAction = render('git/scope-unavailable', () => {})
    expect(withAction).toContain('data-git-error-code="git/scope-unavailable"')
    expect(withAction).toContain('data-git-error-action="retry"')
    expect(withAction).toContain('会话工作区不可用（sess-9）')
    expect(withAction).toContain('重试')
    const withoutAction = render('git/scope-unavailable')
    expect(withoutAction).toContain('会话工作区不可用（sess-9）')
    expect(withoutAction).not.toContain('data-git-error-action') // 无执行面即不渲染按钮
  })

  it('无动作的码即使传了 onAction 也不渲染动作位（scope-required / 陌生码）', () => {
    for (const code of ['git/scope-required', 'gateway/unknown-future']) {
      const html = render(code, () => {})
      expect(html, code).not.toContain('data-git-error-action')
    }
    expect(render('git/scope-required', () => {})).toContain('多工作区，写入已停用（ambiguous-session-workspace）')
  })

  it('lookup 面四码：reload 动作自带执行面——onAction 缺席也渲染（UI 批次 B；硬刷新换新 bundle）', () => {
    for (const code of REFRESH_HINT_CODES) {
      const html = render(code)
      expect(html, code).toContain('data-git-error-action="reload"')
      expect(html, code).toContain('刷新页面')
    }
  })
})

describe('errorNoticeView — 视图模型', () => {
  it('diverged details → 插值参数（ahead/behind 数字直通）', () => {
    const view = errorNoticeView({
      code: 'git/diverged',
      message: 'diverged',
      details: { branch: 'main', upstream: 'origin/main', ahead: 2, behind: 3 },
    })
    expect(view.key).toBe('error.diverged')
    expect(view.params).toEqual({ ahead: 2, behind: 3 })
    expect(view.actions).toEqual(['fetch', 'pull'])
    expect(view.fallbackText).toBeNull()
  })

  it('identity-missing 的 missing 数组 → 逗号串参数', () => {
    const view = errorNoticeView({
      code: 'git/identity-missing',
      message: 'missing identity',
      details: { missing: ['user.name', 'user.email'] },
    })
    expect(view.params).toEqual({ missing: 'user.name, user.email' })
  })

  it('details.stderr 进折叠区且过 redact（token=***）', () => {
    const view = errorNoticeView({
      code: 'git/git-error',
      message: 'git push failed',
      details: { op: 'push', exitCode: 128, stderr: 'fatal: token=ghp_secret bad', truncated: false },
    })
    expect(view.detailsText).not.toContain('ghp_secret')
    expect(view.detailsText).toContain('token=***')
  })

  it('details 无 stderr 时回落 message（也过 redact）', () => {
    const view = errorNoticeView({
      code: 'git/timeout',
      message: 'https://u:p@host failed',
      details: { op: 'fetch', timeoutMs: 1000 },
    })
    expect(view.detailsText).toBe('https://***:***@host failed')
  })

  it('陌生 code → key null + fallbackText = redact(message)（透传展示）', () => {
    const view = errorNoticeView({ code: 'gateway/unknown-future', message: 'mystery token=abc' })
    expect(view.key).toBeNull()
    expect(view.fallbackText).toBe('mystery token=***')
    expect(view.actions).toEqual([])
  })

  it('details 形状漂移（undefined/null 字段）不炸 params', () => {
    const view = errorNoticeView({ code: 'git/no-upstream', message: 'no upstream', details: undefined })
    expect(view.params).toEqual({ branch: '' })
    expect(view.key).toBe('error.no-upstream')
  })

  it('V2 批次一管理面码：name/path 进插值；worktree-failed 的 stderr 进折叠区', () => {
    const branch = errorNoticeView({
      code: 'git/branch-exists', message: 'exists', details: { name: 'feature/a' },
    })
    expect(branch.key).toBe('error.branch-exists')
    expect(branch.params).toEqual({ name: 'feature/a' })
    const worktree = errorNoticeView({
      code: 'git/worktree-failed', message: 'wt failed', details: { path: 'D:/wt', stderr: 'fatal: token=abc dirty' },
    })
    expect(worktree.key).toBe('error.worktree-failed')
    expect(worktree.params).toEqual({ path: 'D:/wt' })
    expect(worktree.detailsText).toContain('token=***')
    expect(worktree.detailsText).not.toContain('token=abc')
  })

  it('V2 批次二历史面码：blame-oversized 三参 / unknown-revision / operation-in-progress', () => {
    const blame = errorNoticeView({
      code: 'git/blame-oversized', message: 'oversized',
      details: { path: 'big.txt', lineCount: 120_000, maxLines: 50_000 },
    })
    expect(blame.key).toBe('error.blame-oversized')
    expect(blame.params).toEqual({ path: 'big.txt', lineCount: 120_000, maxLines: 50_000 })
    const unknown = errorNoticeView({
      code: 'git/unknown-revision', message: 'unknown', details: { op: 'compareBranches', revision: 'nope' },
    })
    expect(unknown.key).toBe('error.unknown-revision')
    expect(unknown.params).toEqual({ op: 'compareBranches', revision: 'nope' })
    const inProgress = errorNoticeView({
      code: 'git/operation-in-progress', message: 'busy', details: { op: 'cherry-pick' },
    })
    expect(inProgress.key).toBe('error.operation-in-progress')
    expect(inProgress.params).toEqual({ op: 'cherry-pick' })
  })

  it('merge-conflict：op + conflicted 计数进插值；动作 = abort + resolve（V3 批次一「解决冲突…」入口——plan §4.10/§3.7）', () => {
    const conflict = errorNoticeView({
      code: 'git/merge-conflict', message: 'conflict',
      details: { op: 'cherry-pick', conflicted: ['a.ts', 'b.ts'], abortable: true },
    })
    expect(conflict.key).toBe('error.merge-conflict')
    expect(conflict.params).toEqual({ op: 'cherry-pick', count: 2 })
    expect(conflict.actions).toEqual(['abort', 'resolve'])
    // resolve 的词典键在 zh/en 都有词条（GitErrorNotice ACTION_KEYS 消费面）。
    expect(gitZh['error.action.resolve']).toBeTruthy()
    expect(gitEn['error.action.resolve']).toBeTruthy()
    // details 形状漂移（conflicted 缺席）⇒ 计数安全降级 0。
    const drifted = errorNoticeView({ code: 'git/merge-conflict', message: 'conflict', details: undefined })
    expect(drifted.params).toEqual({ op: '', count: 0 })
  })

  it('V3 批次一：bad-request 新 reason（path-not-conflicted / conflicts-remaining）走既有 {reason} 插值——不加 ERROR_MAP 行', () => {
    // host conflicts 守卫的两种 reason（host error-codes.ts:108-112）——无新码，无新键：
    // 词典路径 = error.bad-request 的 {reason} 原样插值（与 force-unacknowledged /
    // follow-without-path / malformed-trailer 同纪律）。
    for (const reason of ['path-not-conflicted', 'conflicts-remaining']) {
      const view = errorNoticeView({
        code: 'git/bad-request', message: `rejected: ${reason}`,
        details: { reason, paths: ['a.ts'], expected: null, actual: null },
      })
      expect(view.key).toBe('error.bad-request')
      expect(view.params).toEqual({ reason })
      expect(view.actions).toEqual([])
      // 词典插值位在位（zh/en 双语词条非空——文案由 t() 渲染时消费）。
      expect(gitZh['error.bad-request']).toContain('{reason}')
      expect(gitEn['error.bad-request']).toContain('{reason}')
    }
  })

  it('V2 批次三新码：stage-patch-failed path 插值 + stderr 折叠区（脱敏）；stash-not-found index；commit-blocked 计数', () => {
    const stage = errorNoticeView({
      code: 'git/stage-patch-failed', message: 'patch failed',
      details: { path: 'app.ts', stderr: 'error: patch does not apply, token=abc leaked' },
    })
    expect(stage.key).toBe('error.stage-patch-failed')
    expect(stage.params).toEqual({ path: 'app.ts' })
    expect(stage.detailsText).toContain('token=***')
    expect(stage.detailsText).not.toContain('token=abc')
    const stash = errorNoticeView({
      code: 'git/stash-not-found', message: 'gone', details: { index: 2 },
    })
    expect(stash.key).toBe('error.stash-not-found')
    expect(stash.params).toEqual({ index: 2 })
    // details 形状漂移（index 缺席）⇒ 0。
    const stashDrifted = errorNoticeView({ code: 'git/stash-not-found', message: 'gone', details: undefined })
    expect(stashDrifted.params).toEqual({ index: 0 })
    const blocked = errorNoticeView({
      code: 'git/commit-blocked', message: 'blocked',
      details: {
        violations: [
          { kind: 'secret', path: 'keys.txt', detail: 'aws key id', sizeBytes: null, line: 3, redactedMatch: 'AKIA***' },
          { kind: 'env-file', path: '.env', detail: 'staged env file', sizeBytes: 120, line: null, redactedMatch: null },
        ],
        overridable: false,
      },
    })
    expect(blocked.key).toBe('error.commit-blocked')
    expect(blocked.params).toEqual({ count: 2 })
  })

  it('V2 批次四新码：init-failed path+reason 双插值；pr-tool-missing tool；pr-create-failed stderr 折叠区（脱敏）', () => {
    const init = errorNoticeView({
      code: 'git/init-failed', message: 'init failed',
      details: { path: 'D:/proj', reason: 'directory is not empty' },
    })
    expect(init.key).toBe('error.init-failed')
    expect(init.params).toEqual({ path: 'D:/proj', reason: 'directory is not empty' })
    const missing = errorNoticeView({
      code: 'git/pr-tool-missing', message: 'gh missing',
      details: { tool: 'gh' },
    })
    expect(missing.key).toBe('error.pr-tool-missing')
    expect(missing.params).toEqual({ tool: 'gh' })
    const failed = errorNoticeView({
      code: 'git/pr-create-failed', message: 'create failed',
      details: { stderr: 'GraphQL: Bad credentials (github.com), token=abc leaked' },
    })
    expect(failed.key).toBe('error.pr-create-failed')
    expect(failed.params).toEqual({})
    expect(failed.detailsText).toContain('token=***')
    expect(failed.detailsText).not.toContain('token=abc')
    // details 形状漂移（path/reason/tool 缺席）⇒ 空串插值不炸。
    const drifted = errorNoticeView({ code: 'git/init-failed', message: 'init failed', details: undefined })
    expect(drifted.params).toEqual({ path: '', reason: '' })
  })

  it('V3 批次四新码：checkpoint-unavailable seq 插值（无动作——诚实降级说明）', () => {
    const unavailable = errorNoticeView({
      code: 'git/checkpoint-unavailable', message: 'no record', details: { seq: 7 },
    })
    expect(unavailable.key).toBe('error.checkpoint-unavailable')
    expect(unavailable.params).toEqual({ seq: 7 })
    expect(unavailable.actions).toEqual([])
    // details 形状漂移（seq 缺席）⇒ 0 插值不炸。
    const seqDrifted = errorNoticeView({ code: 'git/checkpoint-unavailable', message: 'no record', details: undefined })
    expect(seqDrifted.params).toEqual({ seq: 0 })
    // 词典插值位在位（zh/en 双语词条非空）。
    expect(gitZh['error.checkpoint-unavailable']).toContain('{seq}')
    expect(gitEn['error.checkpoint-unavailable']).toContain('{seq}')
  })
})

describe('UI 批次 B — details 插值补齐与空插值替代键', () => {
  it('pull-diverged：ahead/behind 进插值（host error-codes.ts:40 已给，client 曾整段丢弃）', () => {
    const view = errorNoticeView({
      code: 'git/pull-diverged', message: 'diverged',
      details: { branch: 'main', upstream: 'origin/main', ahead: 1, behind: 4 },
    })
    expect(view.key).toBe('error.pull-diverged')
    expect(view.params).toEqual({ ahead: 1, behind: 4 })
    expect(view.actions).toEqual([])
    expect(gitZh['error.pull-diverged']).toContain('{ahead}')
    expect(gitEn['error.pull-diverged']).toContain('{behind}')
  })

  it('dirty-worktree：branch + pathCount 插值；branch 为 null ⇒ 不带 branch 的替代键', () => {
    const view = errorNoticeView({
      code: 'git/dirty-worktree', message: 'dirty', details: { branch: 'main', pathCount: 3 },
    })
    expect(view.key).toBe('error.dirty-worktree')
    expect(view.params).toEqual({ branch: 'main', pathCount: 3 })
    const detached = errorNoticeView({
      code: 'git/dirty-worktree', message: 'dirty', details: { branch: null, pathCount: 3 },
    })
    expect(detached.key).toBe('error.dirty-worktree.none')
    expect(detached.params).toEqual({ branch: '', pathCount: 3 })
    expect(gitZh['error.dirty-worktree.none']).not.toContain('{branch}')
    expect(gitEn['error.dirty-worktree.none']).toContain('{pathCount}')
  })

  it('no-remote：真清单 ⇒ 主文案；remotes: []（一个远端都没配）⇒ 无插值的替代键', () => {
    const named = errorNoticeView({
      code: 'git/no-remote', message: 'no remote', details: { branch: 'main', remotes: ['origin', 'backup'] },
    })
    expect(named.key).toBe('error.no-remote')
    expect(named.params).toEqual({ remotes: 'origin, backup' })
    const none = errorNoticeView({
      code: 'git/no-remote', message: 'no remote', details: { branch: 'main', remotes: [] },
    })
    expect(none.key).toBe('error.no-remote.none')
    expect(gitZh['error.no-remote.none']).not.toContain('{remotes}')
    expect(gitEn['error.no-remote.none']).not.toContain('{remotes}')
  })
})
