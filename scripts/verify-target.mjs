#!/usr/bin/env node
/**
 * verify-target.mjs — P3 门禁矩阵共享模块：列解析（resolveTarget）+ 发布形态安装
 * （npmInstallToPrefix）+ 退出码/skip 纪律（applySkipDiscipline）。
 * （审查与修复报告 §2.3「修复方案」；verify-install.mjs / verify-load.mjs 同构消费。）
 *
 * 列语义：
 *   - 缺省（无 DSH_SPEC/DSH_BIN）= dev-tree 列：与 v0.1.1 行为逐位一致 ——
 *     `node --import tsx/esm <DSH_TREE>/apps/cli/src/bin.ts`、cwd=DSH_TREE、断言面全严格
 *     （层标签 / 严格 boot 行 / 激活 marker 全串 / strict typert 全开）。
 *   - `DSH_SPEC=@deepseek-ai/dsh@<ver>` = npm 列：npm view 探活 + `npm i --prefix <tmp>
 *     --no-audit --no-fund`（两步各自有限重试，且每次调用的重试共用同一笔时间预算），
 *     装后 `node <tmp>/node_modules/@deepseek-ai/dsh/lib/bin.js` 裸启动、cwd=<tmp>。
 *     resolveTarget 零网络：npm 列的 cli/cliCwd 先为 null，由调用方在 try 内首步
 *     npmInstallToPrefix 成功后回填（延迟解析消除双重安装与顶层 SkipError 不可达）。
 *   - `DSH_BIN=<pkgRoot>/lib/bin.js` = 现成可执行列：cliCwd = resolve(DSH_BIN,'..','..')，
 *     两道存在性断言（防 DSH_BIN 指错子路径时 spawn 触发 child 'error' 事件而 run()
 *     未捕获 throw —— 报告 §2.3 备注级修订；run() 的 'error' 监听器是第二道防线）。
 *   - 同设 DSH_SPEC + DSH_BIN → resolveTarget throw（→ 调用方 exit 1）。
 *   - DSH_SPEC 命中 NEGATIVE_SPECS = 声明下限外观测列：宿主不强制校验（0.1.x 实证
 *     grep -c engines=0；0.2.1-rc.2~rc.4 是否校验未实证），不写「预期拒绝」——
 *     KNOWN-UNSUPPORTED（exit 0）或 PASS-UNEXPECTED（exit 1）双结局合法；
 *     KNOWN-UNSUPPORTED 行为纯记录式（记录实际失败形态，不预设失败形状）。
 *   - 0.5.0 engines 下限闸（计划 v3 §8）：DSH_SPEC 钉的版本**低于**本包
 *     `packages/host/package.json` 的 `engines.dsh` 下限时，该列**不安装不启动**，
 *     记 `SKIPPED-ENGINES-FLOOR` 并 exit 0——永不记 pass，且不受
 *     DSH_VERIFY_ALLOW_SKIP 影响（那是 npm 不可达的 skip 纪律，不是下限豁免）。
 *     现有两条 NEGATIVE_SPECS 均低于 0.5.0 下限 ⇒ 由本闸接管（观测列分支保留给
 *     ≥ 下限的已知不支持形态）。
 *   - 同闸的 fail-closed 分支：DSH_SPEC **未钉精确版本**（dist-tag / 区间 / 无版本）时
 *     装前无法判定下限 ⇒ 同样不安装不启动，记 `SKIPPED-FLOOR-UNVERIFIED` 并 exit 0
 *     （永不记 pass）。否则 `latest` 解析到下限之下会被静默安装并启动。
 *   - 现成可执行列（DSH_BIN）同闸适用：宿主版本取 `<pkgRoot>/package.json` 的 version，
 *     低于下限或不解析 ⇒ 不启动、同样两个 outcome。
 *   - 下限本身不可解析（manifest 的 `engines.dsh` 无 `>=` 形态）时，npm/bin 列
 *     **fail-closed 抛错**（exit 1）——闸门不可静默停用；dev-tree 列不受影响。
 *   - **dev-tree 列不设下限闸**（残余缺口，如实登记）：被测对象就是本机参照源码树
 *     （默认 `D:\DeepSeekHarness`，可用 DSH_TREE 改指向），闸门会让主本地门禁不可用；
 *     指向旧树时该列结果**不可**作为「下限之上可装载」的证据。
 *
 * npm 调用形态（修订②重做）：禁止 execFileSync('npm'/'npm.cmd') —— npm/npm.cmd shim
 * 双路在 win32 实测皆堵（ENOENT / EINVAL：CVE-2024-27980 修复后 Node ≥20.12.2/21.7.3
 * 对无 shell 的 .cmd spawn 强制 EINVAL）；一律 node 直跑 npm CLI 入口：
 * DSH_NPM_CLI_JS env 覆盖或默认 join(dirname(process.execPath),'node_modules','npm',
 * 'bin','npm-cli.js')（官方 node 发行版布局成立；缺失 → SkipError → skip 纪律）。
 *
 * 退出码与 skip 纪律：0=pass（观测列 KNOWN-UNSUPPORTED 亦 0）；1=fail（含观测列
 * PASS-UNEXPECTED）；2=skip（npm-cli.js 缺失 / npm view|install 失败且用尽了尝试次数或
 * 预算，且未设 DSH_VERIFY_ALLOW_SKIP=1；SkipError 原因按优先级分类
 * npm-timeout（进程被脚本超时杀死）> spec-not-found（合并输出里匹配
 * E404 / 'npm error 404' / '404 Not Found' / 'is not in this registry'）> npm-unreachable，
 * 三者一律附 **合并后各次尝试输出的末尾**（截尾 600 字符，保住最后几行 `npm error …`；
 * 首行常是 EBADENGINE 之类警告，会把真实死因顶掉）。out = stdout+stderr 合并，成功路径只回
 * stdout（`npm view` 的版本号解析面必须干净）。
 * 超时/被杀一律排第一，即使同一次输出里还夹着 404 杂串——把「预算不够」误判成「包不存在」
 * 会让人朝错方向修。
 * 预算纪律：npm view / npm install 各自最多 NPM_ATTEMPTS 次尝试，但**各次共用同一笔预算**
 * （NPM_VIEW_TIMEOUT_MS / NPM_INSTALL_TIMEOUT_MS 是墙上时间硬上限），且超时或 spawn 失败
 * 不重试；因此本函数的耗时上限 ≈ 两笔预算之和 + 有限退避。**注意这只是一列的一部分**：
 * 调用方 verify-install.mjs 在 npm 装成后还有 plugin add 300 s / dump-config 120 s /
 * host boot 180 s / 4 次 fetch 各 30 s ≈ 12 min 的列内相位预算，workflow 的
 * timeout-minutes 必须把两笔一起算，否则「作业被砍、读不出因」又会回来。慢列可按列抬升：DSH_NPM_VIEW_TIMEOUT_MS / DSH_NPM_INSTALL_TIMEOUT_MS
 * （合法区间 60 s ~ 60 min，越界或非数字一律 throw → 调用方 exit 1，绝不静默回落）。
 * 失败标题另附 npm 自己最新一份 debug 日志（`<cache>/_logs`，见 npmLogsDir）的**末尾记录行**
 * （超时被杀的进程不会打印收尾，光靠 stdout 读不出砍在哪一段；含 auth/token/password 的行滤掉）。
 * 设 ALLOW 时 exit 0 但 RESULT 行 outcome=SKIPPED-ALLOWED，永不把 skip 记 pass；CI/release
 * 不设 ALLOW ⇒ exit 2 即步失败。每列结束打印 RESULT 行（由调用方在统一 finally 之后打印）。
 *
 * bootLineMatch：dev-tree 列单一严格形 /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/
 * （与 verify-install.mjs / verify-load.mjs 的历史 boot 行断言逐字一致）；npm/bin 列加
 * 宽松兜底形（宿主 boot 行形状可能随版本漂移）。
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, killTree } from './verify-rpc.mjs'

export const EXIT_PASS = 0
export const EXIT_FAIL = 1
export const EXIT_SKIP = 2

/**
 * 声明下限外观测列（engines 下限之下的宿主形态）：双结局合法、纯记录式。
 * 硬编码表需人工同步——漂移后果是显式失败而非静默（报告 P3 残余风险）。
 * 0.5.0 起两条均低于 `engines.dsh` 下限 ⇒ 由 engines 下限闸接管（SKIPPED-ENGINES-FLOOR）。
 */
export const NEGATIVE_SPECS = ['@deepseek-ai/dsh@0.1.7-rc.2', '@deepseek-ai/dsh@0.2.1-rc.2']

// 探活预算刻意大于 npm 单请求 fetch-timeout（workflow 设 120s）加一次退避（10s）：registry
// 卡顿时让 npm 自己重一次，而不是被脚本计时器先砍——否则每次卡顿都会稳定落进 npm-timeout。
const NPM_VIEW_TIMEOUT_MS = 180_000
// 预算按 CI 实测标定（run 49993565743）：`0.3.0-rc.2` 列 install 用时 ≈445s，下限
// `0.2.3-alpha.2` 列撞满旧的 600_000 被杀——runner 冷缓存的 npm install 本就在 10 分钟量级
// （dsh 包体仅 ≈6.7MB，但 115 个 `@deepseek-ai/*` 依赖是几百个请求，冷缓存下耗时由请求数
// 而非单个大包决定），600s 是「勉强不够」而不是「网络挂了」。抬到 900s，配合 workflow 的
// npm fetch 参数与 --no-audit --no-fund，仍失败即如实 skip（exit 2），绝不改判 pass。
// 复核加固（2026-12-17）：同一调用内的各次尝试**共用这笔预算**（runNpm 的 deadline），所以
// 下面两个数就是该步的墙上时间硬上限——文档里「作业预算 > 两列最坏耗时」的推导据此才成立。
const NPM_INSTALL_TIMEOUT_MS = 900_000
// 快速失败（registry 5xx / 连接重置）用一次有限重试吸收；超时不重试——剩余预算已见底，
// 重来一遍只是把同一笔时间再烧一次。
const NPM_ATTEMPTS = 2
const NPM_RETRY_DELAY_MS = 15_000
// 剩余预算不足此数就**不再开重试**：重试的价值是让 npm 走完一轮，而不是压哨起跑再被砍。
// 首次尝试不受此闸约束（否则预算取区间下限 60 s 会因毫秒级流逝而零次起跑）。
const NPM_ATTEMPT_MIN_BUDGET_MS = 60_000
const TIMEOUT_SENTINEL = '[verify-target] process timed out after'
const SPAWN_FAIL_SENTINEL = '[verify-target] spawn failed'
// 只认 registry 缺失的明确形状。旧口径带一个裸 `/404/`，会把端口号、版本号里的 404
// 甚至传递依赖的 404 误判成「钉的这个 spec 不存在」，把人引向查错方向。
const SPEC_NOT_FOUND_RE = /\bE404\b|npm error 404\b|404 Not Found|is not in this registry/i
// 预算 env 覆盖的合法区间：低于 60 s 没有意义（连一次冷装起步都不够），高于 60 min 会把
// 作业预算吞掉。区间外一律 fail-closed 抛错（→ 调用方 exit 1），不静默回落默认值。
const BUDGET_MIN_MS = 60_000
const BUDGET_MAX_MS = 3_600_000
const here = dirname(fileURLToPath(import.meta.url))

/** 本包声明的 dsh 下限（`packages/host/package.json` engines.dsh 的首个 `>=` 版本）。 */
function declaredEnginesFloor() {
  try {
    const manifest = JSON.parse(readFileSync(join(here, '..', 'packages', 'host', 'package.json'), 'utf8'))
    const range = manifest?.engines?.dsh
    if (typeof range !== 'string') return null
    const match = />=\s*(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/.exec(range)
    return match === null ? null : match[1]
  } catch {
    return null
  }
}

/** 精确版本解析（major.minor.patch[-prerelease][+build]）；非精确版本（tag/区间）返回 null。 */
function parseVersion(value) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(value)
  if (match === null) return null
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    pre: match[4] === undefined ? [] : match[4].split('.').map((id) => (/^\d+$/.test(id) ? Number(id) : id)),
  }
}

/** semver 序比较（预发布 < 正式版；数字标识 < 字母标识；前缀相同短者靠前）。 */
function compareVersions(left, right) {
  for (let index = 0; index < 3; index += 1) {
    if (left.core[index] !== right.core[index]) return left.core[index] < right.core[index] ? -1 : 1
  }
  if (left.pre.length === 0 || right.pre.length === 0) {
    if (left.pre.length === right.pre.length) return 0
    return left.pre.length === 0 ? 1 : -1
  }
  const length = Math.max(left.pre.length, right.pre.length)
  for (let index = 0; index < length; index += 1) {
    const a = left.pre[index]
    const b = right.pre[index]
    if (a === undefined) return -1
    if (b === undefined) return 1
    if (a === b) continue
    const aNumeric = typeof a === 'number'
    const bNumeric = typeof b === 'number'
    if (aNumeric !== bNumeric) return aNumeric ? -1 : 1
    return a < b ? -1 : 1
  }
  return 0
}

/**
 * 单个版本串相对声明下限的裁决（三态，fail-closed）：
 *   'below'        精确版本低于下限 ⇒ 不安装不启动（SKIPPED-ENGINES-FLOOR）；
 *   'unverifiable' 版本串缺失或不是精确版本（dist-tag / 区间）⇒ 装前无法判定，
 *                  同样不安装不启动（SKIPPED-FLOOR-UNVERIFIED）——否则 `latest` 之类
 *                  解析到下限之下时会被静默安装并启动，违反「低于下限不安装不启动」；
 *   'ok' / 'no-floor' 正常列 / 下限不可解析——npm 与 bin 列 fail-closed 抛错（闸门不可
 *                  静默停用），dev-tree 列不设闸。
 */
function versionFloorGate(version, floor) {
  if (floor === null) return 'no-floor'
  const declared = parseVersion(floor)
  if (declared === null) return 'no-floor'
  const pinned = parseVersion(typeof version === 'string' ? version : '')
  if (pinned === null) return 'unverifiable'
  return compareVersions(pinned, declared) < 0 ? 'below' : 'ok'
}

/** DSH_SPEC 相对声明下限的裁决：`@scope/pkg@<ver>` 取最后一个 `@` 之后的版本部分。 */
function specFloorGate(spec, floor) {
  const at = spec.lastIndexOf('@')
  return versionFloorGate(at > 0 ? spec.slice(at + 1) : '', floor)
}

/** 现成可执行列的宿主版本：`<pkgRoot>/package.json` 的 version（缺失/不可解析 ⇒ null）。 */
function readPackageVersion(pkgRoot) {
  try {
    const manifest = JSON.parse(readFileSync(join(pkgRoot, 'package.json'), 'utf8'))
    return typeof manifest?.version === 'string' ? manifest.version : null
  } catch {
    return null
  }
}

// assert / killTree 收口至 ./verify-rpc.mjs（verify 系公共助手单源；resolveTarget 的
// 存在性断言与 npmInstallToPrefix/runProcess 的超时 kill 两道防线消费同一实现）。

/** skip 纪律的异常载体：reason ∈ 'npm-timeout' | 'spec-not-found' | 'npm-unreachable'。 */
export class SkipError extends Error {
  constructor(reason, message) {
    super(message)
    this.name = 'SkipError'
    this.reason = reason
  }
}

/**
 * npm CLI 入口解析：DSH_NPM_CLI_JS env 覆盖，或默认官方 node 安装布局。
 * 缺失 → SkipError('npm-unreachable')（skip 纪律归调用方裁决）。
 */
export function resolveNpmCliJs(env = process.env) {
  const fromEnv = env.DSH_NPM_CLI_JS
  if (fromEnv && fromEnv.trim().length > 0) {
    const resolved = resolve(fromEnv.trim())
    if (!existsSync(resolved)) {
      throw new SkipError('npm-unreachable', `DSH_NPM_CLI_JS points to a missing file: ${resolved}`)
    }
    return resolved
  }
  const fallback = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
  if (!existsSync(fallback)) {
    throw new SkipError('npm-unreachable', `npm-cli.js not found at ${fallback}（非标准 node 安装布局请设 DSH_NPM_CLI_JS）`)
  }
  return fallback
}

/**
 * 列解析（零网络，调用方在模块顶层同步执行）。
 * 返回对象字段：kind/label/observation、四个严格断言开关（strictLayerLabel /
 * strictBootLine / strictActivationMarker / strictTypert）、cli / cliArgs / cliCwd
 * （npm 列先为 null，由调用方在 try 内 npmInstallToPrefix 成功后回填）、npmSpec。
 */
export function resolveTarget(env = process.env) {
  const spec = env.DSH_SPEC?.trim() || null
  const bin = env.DSH_BIN?.trim() || null
  if (spec && bin) {
    throw new Error(`DSH_SPEC and DSH_BIN are mutually exclusive（同设 → exit 1）: DSH_SPEC=${spec} DSH_BIN=${bin}`)
  }

  if (bin) {
    // 现成可执行列：cliCwd = 包根等价物 resolve(DSH_BIN,'..','..')。
    const binPath = resolve(bin)
    const pkgRoot = resolve(binPath, '..', '..')
    // 两道存在性断言（第一道防线；run() 的 'error' 监听器为第二道）：
    assert(existsSync(binPath), `DSH_BIN does not exist: ${binPath}（期望 <pkgRoot>/lib/bin.js）`)
    assert(existsSync(join(pkgRoot, 'package.json')),
      `DSH_BIN package root has no package.json: ${pkgRoot}（cliCwd = resolve(DSH_BIN,'..','..')）`)
    // 下限闸同构适用：现成可执行列的宿主版本取 <pkgRoot>/package.json 的 version。
    const declaredFloor = declaredEnginesFloor()
    const gate = versionFloorGate(readPackageVersion(pkgRoot), declaredFloor)
    const belowFloor = gate === 'below'
    const floorUnverified = gate === 'unverifiable'
    if (gate === 'no-floor') {
      throw new Error('packages/host/package.json engines.dsh has no parsable `>=` floor — the engines floor gate cannot be enforced for the DSH_BIN column (fail-closed; fix the manifest or use the dev-tree column)')
    }
    if (floorUnverified) {
      console.warn(`[verify-target] WARN: DSH_BIN=${binPath} has no parsable version in ${join(pkgRoot, 'package.json')} — the engines floor (>=${declaredFloor}) cannot be checked, so this column is refused`)
    }
    return {
      kind: belowFloor ? 'bin-below-floor' : floorUnverified ? 'bin-floor-unverified' : 'bin',
      label: belowFloor
        ? `bin-below-floor: ${binPath} (< engines.dsh >=${declaredFloor})`
        : floorUnverified
          ? `bin-floor-unverified: ${binPath} (no parsable version — engines.dsh >=${declaredFloor} unverifiable)`
          : `bin: ${binPath}`,
      observation: false,
      enginesFloor: belowFloor,
      floorUnverified,
      declaredFloor,
      strictLayerLabel: false,
      strictBootLine: false,
      strictActivationMarker: false,
      strictTypert: true,
      cli: process.execPath,
      cliArgs: [binPath],
      cliCwd: pkgRoot,
      npmSpec: null,
    }
  }

  if (spec) {
    const declaredFloor = declaredEnginesFloor()
    const gate = specFloorGate(spec, declaredFloor)
    const belowFloor = gate === 'below'
    const floorUnverified = gate === 'unverifiable'
    if (gate === 'no-floor') {
      throw new Error('packages/host/package.json engines.dsh has no parsable `>=` floor — the engines floor gate cannot be enforced for the npm column (fail-closed; fix the manifest or use the dev-tree column)')
    }
    if (floorUnverified) {
      console.warn(`[verify-target] WARN: DSH_SPEC=${spec} pins no exact version (dist-tag / range / no version) — the engines floor (>=${declaredFloor}) cannot be checked before install, so this column is refused`)
    }
    // 下限闸先于观测列：低于声明下限（或装前无法判定）的宿主不安装不启动。
    const observation = !belowFloor && !floorUnverified && NEGATIVE_SPECS.includes(spec)
    return {
      kind: belowFloor ? 'npm-below-floor' : floorUnverified ? 'npm-floor-unverified' : observation ? 'npm-observation' : 'npm',
      label: belowFloor
        ? `npm-below-floor: ${spec} (< engines.dsh >=${declaredFloor})`
        : floorUnverified
          ? `npm-floor-unverified: ${spec} (no exact version — engines.dsh >=${declaredFloor} unverifiable before install)`
          : observation ? `npm-observation: ${spec}` : `npm: ${spec}`,
      observation,
      enginesFloor: belowFloor,
      floorUnverified,
      declaredFloor,
      strictLayerLabel: false,
      strictBootLine: false,
      strictActivationMarker: false,
      strictTypert: true,
      cli: null,
      cliArgs: null,
      cliCwd: null,
      npmSpec: spec,
    }
  }

  // dev-tree 列：缺省形态，与 v0.1.1 行为逐位一致（DSH_TREE 默认值保持源码双反斜杠形态）。
  const tree = resolve(env.DSH_TREE ?? 'D:\\DeepSeekHarness')
  return {
    kind: 'dev-tree',
    label: `dev-tree: ${tree}`,
    observation: false,
    enginesFloor: false,
    floorUnverified: false,
    declaredFloor: declaredEnginesFloor(),
    strictLayerLabel: true,
    strictBootLine: true,
    strictActivationMarker: true,
    strictTypert: true,
    cli: process.execPath,
    cliArgs: ['--import', 'tsx/esm', join(tree, 'apps', 'cli', 'src', 'bin.ts')],
    cliCwd: tree,
    npmSpec: null,
  }
}

/**
 * npm view/install 的失败分类，按优先级：**npm-timeout**（runProcess 超时哨兵 ——
 * 2026-12-17 CI run 49993565743 下限列就是撞满 NPM_INSTALL_TIMEOUT_MS 被杀，旧口径只看
 * stderr 首行 ⇒ 被误报成 npm-unreachable + 一行 EBADENGINE 警告）、再 **spec-not-found**
 * （SPEC_NOT_FOUND_RE 锚定的 registry 缺失形，不用裸 `/404/`）、其余 **npm-unreachable**。
 * 超时排第一是因为被杀那一跑的输出里什么杂串都可能出现，把「预算不够」误判成「包不存在」
 * 会让人朝错方向修。证据一律取**各次尝试合并输出的末尾**（`npm error …` 在尾部，首行常是
 * warning；截的是尾不是头，否则最该看见的哨兵行会被截掉）。
 */
function classifyNpmFailure(spec, out, headline) {
  const joined = out.split('\n').map((line) => line.trim()).filter((line) => line.length > 0).join(' | ')
  const tail = joined.length > 600 ? joined.slice(-600) : joined
  if (out.includes(TIMEOUT_SENTINEL)) {
    return new SkipError('npm-timeout', `${headline}: 超时被杀（output tail: ${tail}）`)
  }
  if (SPEC_NOT_FOUND_RE.test(out)) {
    return new SkipError('spec-not-found', `${headline}: spec ${spec} not found on the registry (output tail: ${tail})`)
  }
  return new SkipError('npm-unreachable', `${headline} (output tail: ${tail})`)
}

/** 预算 env 覆盖：`DSH_NPM_VIEW_TIMEOUT_MS` / `DSH_NPM_INSTALL_TIMEOUT_MS`。 */
function budgetFromEnv(env, name, fallbackMs) {
  const raw = env[name]
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallbackMs
  const parsed = Number(String(raw).trim())
  if (!Number.isInteger(parsed) || parsed < BUDGET_MIN_MS || parsed > BUDGET_MAX_MS) {
    throw new Error(`${name} must be a whole number of ms in [${BUDGET_MIN_MS}, ${BUDGET_MAX_MS}] (got ${JSON.stringify(raw)}) — fail-closed, not silently falling back`)
  }
  return parsed
}

/**
 * npm debug 日志目录：`logs-dir` 未配置时 npm 把它放在 **`<cache>/_logs`**（win32 默认
 * `%LOCALAPPDATA%\npm-cache\_logs`；本机一手核对 `npm config get logs-dir` = null、
 * `npm config get cache` = `C:\Users\duyan\AppData\Local\npm-cache`），最后才回退 `~/.npm/_logs`。
 */
function npmLogsDir(env) {
  const explicit = env.npm_config_logs_dir || env.NPM_CONFIG_LOGS_DIR
  if (explicit) return explicit
  const cache = env.npm_config_cache || env.NPM_CONFIG_CACHE ||
    (process.platform === 'win32' && env.LOCALAPPDATA ? join(env.LOCALAPPDATA, 'npm-cache') : null)
  const candidates = [cache && join(cache, '_logs'), join(homedir(), '.npm', '_logs')].filter(Boolean)
  return candidates.find((dir) => existsSync(dir)) ?? candidates[0]
}

/**
 * 阶段级死因证据：npm 自己最新一份 debug 日志的末尾若干行。超时被杀的进程不会打印收尾，
 * stdout/stderr 只剩 warning，而 debug 日志里有带序号的进度行 —— 2026-12-17 两次下限列
 * run（`49993565743` 撞 600 s、`50030766748` 撞 900 s）都是「跑到被砍」，需要知道砍在哪一段。
 * npm 10 的日志行形如 `<seq> <level> <text>`（一手核对本机 `_logs` 最新文件：`0 verbose cli …`、
 * `8 verbose argv "root" "--global"`，**不是** ISO 时间戳前缀），故只收这种记录行；序号 + level
 * 白名单天然滤掉 config 转储里的明文行，再叠加丢弃任何含 auth / token / password 的行。
 * 诊断绝不允许把门禁弄崩，故整体吞掉异常。
 */
function npmLogTail(env) {
  try {
    const dir = npmLogsDir(env)
    const newest = readdirSync(dir)
      .filter((name) => name.endsWith('-debug-0.log'))
      .map((name) => ({ path: join(dir, name), mtime: statSync(join(dir, name)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime)[0]
    if (!newest) return ''
    const lines = readFileSync(newest.path, 'utf8').split('\n')
      .map((line) => line.replace(/\r$/, ''))
      .filter((line) => /^\d+ (verbose|info|warn|error|silly|timing) /.test(line)
        && !/(auth|token|password)/i.test(line)
        && !/\/\/[^ ]*:[^ ]*@/.test(line))
      .map((line) => line.slice(0, 200))
    // 从**最尾**往回收，总长封顶 600 字符：宁可少引几行，也不要把最该看见的尾行挤掉。
    const picked = []
    let used = 0
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      const cost = lines[i].length + (picked.length ? 3 : 0)
      if (used + cost > 600) break
      picked.unshift(lines[i])
      used += cost
    }
    if (picked.length === 0) return ''
    return ` | npm ${newest.path.split(/[\\/]/).pop()} tail: ${picked.join(' ‖ ')}`
  } catch {
    return ''
  }
}

/** spawn once, capture output, enforce a timeout, kill the tree on timeout；'error' 事件兜底。 */
function runProcess(cmd, args, { cwd, env, timeoutMs }) {
  return new Promise((resolveRun) => {
    const child = spawn(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
    // merged 是分类/证据用的（stdout + stderr，顺序不保证）；stdout 单独留一份，成功路径
    // 只吃它 —— npm 的 warning 走 stderr，混进 `npm view` 的解析面就会把警告行当成版本号。
    let merged = ''
    let stdout = ''
    const collectStdout = (chunk) => { const text = chunk.toString('utf8'); stdout += text; merged += text }
    const collectStderr = (chunk) => { merged += chunk.toString('utf8') }
    child.stdout.on('data', collectStdout)
    child.stderr.on('data', collectStderr)
    const timer = setTimeout(() => {
      killTree(child.pid)
      resolveRun({ code: -1, out: `${merged}\n${TIMEOUT_SENTINEL} ${timeoutMs}ms`, stdout })
    }, timeoutMs)
    child.on('error', (error) => {
      clearTimeout(timer)
      resolveRun({ code: -1, out: `${merged}\n${SPAWN_FAIL_SENTINEL}: ${error?.message ?? error}`, stdout })
    })
    child.on('exit', (code) => {
      clearTimeout(timer)
      resolveRun({ code: code ?? -1, out: merged, stdout })
    })
  })
}

/**
 * npm 列安装（发布形态）：npm view 探活 + `npm i --prefix <prefixDir> --no-audit --no-fund`。
 * 每步最多 NPM_ATTEMPTS 次尝试（间隔 NPM_RETRY_DELAY_MS），吸收 runner 侧一次性抖动；
 * 各次尝试共用 budgetMs 这笔墙上时间预算，所以本函数的耗时上限就是两步预算之和（加退避）。
 * 一律 node 直跑 npm-cli.js（禁 execFileSync('npm'/'npm.cmd')）。
 * 任何失败 → SkipError（npm-timeout / spec-not-found / npm-unreachable），退出码纪律归调用方。
 * 成功返回 { cli, cliArgs, cliCwd, viewVersion }：调用方回填 target 的同名字段 ——
 * 装后 `node <prefix>/node_modules/@deepseek-ai/dsh/lib/bin.js` 裸启动、cwd=<prefix>。
 */
export async function npmInstallToPrefix(spec, prefixDir, { env = process.env } = {}) {
  const npmCli = resolveNpmCliJs(env)
  // 预算默认值按 CI 实测标定，慢列可由 env 单列抬升（见上方 NPM_*_TIMEOUT_MS 注释）；
  // env 值非法一律抛错 → 调用方 exit 1，不静默回落。
  const viewBudgetMs = budgetFromEnv(env, 'DSH_NPM_VIEW_TIMEOUT_MS', NPM_VIEW_TIMEOUT_MS)
  const installBudgetMs = budgetFromEnv(env, 'DSH_NPM_INSTALL_TIMEOUT_MS', NPM_INSTALL_TIMEOUT_MS)
  // 有限重试的 npm 调用：deadline 在第一次尝试前定死，后续尝试只拿剩余预算，因此超时
  // 不会「刷新」预算；只有快速失败才重试（registry 5xx、连接重置）。spawn 失败是确定性
  // 错误（npm-cli.js 路径/权限），重试没有意义，直接不试。失败时把各次输出带序号合并，
  // 免得第一次的真死因被第二次的表象顶掉。
  const runNpm = async (args, budgetMs, label) => {
    const deadline = Date.now() + budgetMs
    const outputs = []
    let attempt = 0
    let result = { code: -1, out: `${TIMEOUT_SENTINEL} ${budgetMs}ms：${label} 未取得尝试机会（预算已用尽）`, stdout: '' }
    // 起步闸只管**重试**：首次尝试无条件起跑，否则把预算设成区间下限 60000 会因毫秒级流逝
    // 而「零次尝试」，报出一条比超时更难读的假死因。
    while (attempt < NPM_ATTEMPTS && (attempt === 0 || deadline - Date.now() >= NPM_ATTEMPT_MIN_BUDGET_MS)) {
      attempt += 1
      result = await runProcess(process.execPath, [npmCli, ...args],
        { cwd: prefixDir, env, timeoutMs: deadline - Date.now() })
      outputs.push(`[attempt ${attempt}] ${result.out.trim()}`)
      if (result.code === 0) break
      if (result.out.includes(TIMEOUT_SENTINEL) || result.out.includes(SPAWN_FAIL_SENTINEL)) break
      if (attempt === NPM_ATTEMPTS) break
      console.warn(`[verify-target] ${label} attempt ${attempt}/${NPM_ATTEMPTS} exit=${result.code} for ${spec} — ${NPM_RETRY_DELAY_MS}ms 后重试`)
      await new Promise((wakeup) => setTimeout(wakeup, Math.min(NPM_RETRY_DELAY_MS, Math.max(deadline - Date.now(), 0))))
    }
    // 成功只回 stdout（`npm view` 的版本号解析面必须是干净 stdout）；失败回各次尝试的
    // merged 输出合并，第一次的真死因不被第二次的表象顶掉。
    const out = result.code === 0 ? result.stdout : (outputs.join('\n') || result.out)
    return { ...result, out, attempts: attempt }
  }
  // 1) 探活：node <npm-cli.js> view <spec> version（spawn 层探活形态）。
  const view = await runNpm(['view', spec, 'version'], viewBudgetMs, 'npm view')
  if (view.code !== 0) {
    throw classifyNpmFailure(spec, view.out, `npm view probe failed for ${spec} after ${view.attempts} attempt(s) (budget ${viewBudgetMs}ms)${npmLogTail(env)}`)
  }
  // 2) 安装：node <npm-cli.js> install --prefix <prefixDir> <spec> --no-audit --no-fund
  //    （会写 npm cache，正常行为；显式关 audit/fund —— 新 prefix 的 audit 往返是超时主嫌）。
  const install = await runNpm(
    ['install', '--prefix', prefixDir, spec, '--no-audit', '--no-fund'],
    installBudgetMs, 'npm install',
  )
  if (install.code !== 0) {
    throw classifyNpmFailure(spec, install.out, `npm install --prefix ${prefixDir} failed for ${spec} after ${install.attempts} attempt(s) (budget ${installBudgetMs}ms)${npmLogTail(env)}`)
  }
  const binJs = join(prefixDir, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
  if (!existsSync(binJs)) {
    throw new SkipError('npm-unreachable', `npm install reported success but ${binJs} is missing（已发布 dsh 包形状变化？）`)
  }
  const viewLines = view.out.split('\n').map((line) => line.trim()).filter((line) => line.length > 0)
  return {
    cli: process.execPath,
    cliArgs: [binJs],
    cliCwd: prefixDir,
    viewVersion: viewLines[viewLines.length - 1] ?? '',
  }
}

/**
 * boot 行按列匹配：dev-tree 列单一严格形（历史断言逐字）；npm/bin 列加宽松兜底形。
 * 匹配返回 boot URL（原正则第 1 捕获组），不匹配返回 null。
 */
export function bootLineMatch(output, target) {
  const strict = output.match(/dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/)
  if (strict) return strict[1]
  if (target.strictBootLine) return null
  // npm/bin 列宽松兜底形：dsh web: 前缀限定作用域，token 键序/端口形式允许漂移。
  const lenient = output.match(/dsh web: (\S+\/\?token=\S+)/) ?? output.match(/dsh web: (\S+token=\S+)/)
  return lenient ? lenient[1] : null
}

/**
 * skip 纪律：DSH_VERIFY_ALLOW_SKIP=1 → exit 0 但 outcome=SKIPPED-ALLOWED（永不把 skip
 * 记 pass）；否则 exit 2。CI/release 不设 ALLOW ⇒ exit 2 即步失败。
 */
export function applySkipDiscipline(error, tag) {
  const detail = `${error.reason}: ${error.message}`
  if (process.env.DSH_VERIFY_ALLOW_SKIP === '1') {
    console.warn(`${tag} SKIP-ALLOWED (DSH_VERIFY_ALLOW_SKIP=1 → outcome=SKIPPED-ALLOWED, never recorded as pass): ${detail}`)
    return { outcome: 'SKIPPED-ALLOWED', exit: EXIT_PASS }
  }
  console.error(`${tag} SKIP (exit 2): ${detail}`)
  return { outcome: 'SKIPPED', exit: EXIT_SKIP }
}
