#!/usr/bin/env node
/**
 * sync-locale.mjs — 把 locales.ts 的词典重生成成包资产镜像
 * packages/host/locale/{zh,en}.json（键排序、2 空格缩进、结尾换行）。
 *
 * 用法：`pnpm run sync:locale`（root package.json scripts）。退出码 0 = 已写出两个 JSON；
 * 1 = 求值或对齐失败（不写半成品）。
 *
 * 词典求值复用 check-locale.mjs:40-51 的受控沙箱手法：仓库 devDependency 的
 * typescript.transpileModule 平移成 CJS 后在受控沙箱里 `new Function` 求值取
 * `gitZh`/`gitEn`，`require` 抛错以守住 locales.ts 零 import 契约——不走打包器，
 * 不进测试运行时。
 *
 * 生成后由 `pnpm run check:locale` 第 4 项（双向键集 + 逐键值相等）守卫漂移：
 * 只改 locales.ts 不重生成，check:locale 直接红。
 */
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const here = (() => fileURLToPath(new URL('.', import.meta.url)))()
const repo = resolveRepo(here)
const LOCALES_TS = join(repo, 'packages', 'host', 'src', 'client', 'locales.ts')

const require = createRequire(import.meta.url)
const ts = require('typescript')

// ── 词典求值（与 check-locale.mjs 同款受控沙箱） ──────────────────────────────
const source = readFileSync(LOCALES_TS, 'utf8')
const transpiled = ts.transpileModule(source, {
  fileName: 'locales.ts',
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const sandboxModule = { exports: {} }
const sandboxRequire = (id) => {
  throw new Error(`sync-locale: locales.ts must stay import-free (saw require(${JSON.stringify(id)}))`)
}
// 受控求值：locales.ts 的文件头契约承诺零 import/零副作用导出。
new Function('module', 'exports', 'require', transpiled)(sandboxModule, sandboxModule.exports, sandboxRequire)
const { gitZh, gitEn, NS } = sandboxModule.exports
if (NS !== 'git') throw new Error(`sync-locale: locales.ts NS 应为 'git'，实为 ${JSON.stringify(NS)}`)
if (typeof gitZh !== 'object' || gitZh === null) throw new Error('sync-locale: gitZh 求值失败')
if (typeof gitEn !== 'object' || gitEn === null) throw new Error('sync-locale: gitEn 求值失败')

// ── 键集对齐 gate（zh 权威；不一致时 fail-closed，不写出半成品资产） ───────────
const zhKeys = Object.keys(gitZh).sort()
const enKeys = Object.keys(gitEn).sort()
for (const key of zhKeys) {
  if (!(key in gitEn)) throw new Error(`sync-locale: en 缺少 zh 权威键 "${key}"——先补齐再重生成`)
}
for (const key of enKeys) {
  if (!(key in gitZh)) throw new Error(`sync-locale: en 多出 zh 没有的键 "${key}"——先对齐再重生成`)
}

// ── 写出镜像（键排序、2 空格缩进、结尾换行） ──────────────────────────────────
for (const [lang, dict, keys] of [
  ['zh', gitZh, zhKeys],
  ['en', gitEn, enKeys],
]) {
  const sorted = {}
  for (const key of keys) sorted[key] = dict[key]
  const file = join(repo, 'packages', 'host', 'locale', `${lang}.json`)
  // JSON 对象保持插入顺序；locale 键含 '.' 均非数组索引形态，sort 顺序即落盘顺序。
  writeFileSync(file, `${JSON.stringify(sorted, null, 2)}\n`, 'utf8')
  console.log(`sync-locale: wrote ${relative(repo, file).split(sep).join('/')} (${keys.length} keys)`)
}

// ── helpers ─────────────────────────────────────────────────────────────────
function resolveRepo(from) {
  let dir = from
  while (dir !== join(dir, '..')) {
    if (statSyncSafe(join(dir, 'pnpm-workspace.yaml')) !== null) return dir
    dir = join(dir, '..')
  }
  throw new Error('sync-locale: repo root not found (pnpm-workspace.yaml)')
}

function statSyncSafe(path) {
  try {
    return statSync(path)
  } catch {
    return null
  }
}
