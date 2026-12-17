#!/usr/bin/env node
/**
 * 假 npm CLI —— 只为 `scripts/verify-target.mjs` 的 npm 列失败分类服务（不联网即可复现）。
 * 用法：DSH_NPM_CLI_JS 指到本文件、FAKE_NPM_MODE 选形态，再跑 `node scripts/verify-install.mjs`：
 *
 *   view 侧
 *     sleep      永不返回（证明脚本计时器真能 killTree 收割、超时不重试）
 *     slowfail   第 1 次 20 s 后 ECONNRESET 快速失败、第 2 次挂死
 *                （证明两次尝试**共用同一笔预算**：第 2 次的哨兵毫秒数 = 剩余预算而非满额；
 *                  计数器落在本目录 fake-npm-view-count.txt，跑前请删）
 *   install 侧
 *     timeout / both  打印超时哨兵（both 另加 E404 杂串，证明超时优先级压过 404）
 *     notfound        打印 E404 + 'is not in this registry'
 *     fastfail        ECONNRESET 快速失败（证明第二次尝试的输出会被重试，且合并进分类）
 *     bogus404        `127.0.0.1:4040 dependency SomeDep@1.404.0`（裸 /404/ 的回归用例）
 *     longout         6 行 140+ 字符噪声后接 `npm error code E404`（证明截的是尾不是头）
 *     emptyfail       空输出 exit 1（不得抛异常）
 *     okinstall       install 成功并在 --prefix 下伪造 node_modules/@deepseek-ai/dsh/lib/bin.js
 *                     （配合 view 侧的 EBADENGINE stderr 噪声，证明 `npm view` 的版本号只吃 stdout；
 *                       直接调 npmInstallToPrefix 看返回值，见 docs/verification-log.md §5.9）
 *
 * 示例（把 view 预算压到 60 s 以复刻「预算下限也能起跑」那条）：
 *   DSH_SPEC=@deepseek-ai/dsh@0.2.3-alpha.2 DSH_VERIFY_INSTALL_SKIP_CLONE=1 \
 *   DSH_NPM_VIEW_TIMEOUT_MS=60000 DSH_NPM_CLI_JS=scripts/fixtures/fake-npm-cli.mjs \
 *   FAKE_NPM_MODE=sleep node scripts/verify-install.mjs ; echo $?   # 期望 exit 2
 *
 * 本文件不参与发布（不在 `files` 里）、不参与 tsc（无 tsconfig include scripts/）。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const mode = process.env.FAKE_NPM_MODE ?? 'timeout'
const counter = join(dirname(fileURLToPath(import.meta.url)), 'fake-npm-view-count.txt')
let hang = false

if (args[0] === 'view') {
  if (mode === 'sleep') {
    console.error('[fake-npm] view 挂起不返回，等待脚本计时器收割')
    setInterval(() => {}, 60_000)
    hang = true
  } else if (mode === 'slowfail') {
    const n = existsSync(counter) ? Number(readFileSync(counter, 'utf8')) + 1 : 1
    writeFileSync(counter, String(n))
    if (n >= 2) {
      console.error(`[fake-npm] view 第 ${n} 次挂起（等待剩余预算被收割）`)
      setInterval(() => {}, 60_000)
      hang = true
    } else {
      console.error(`[fake-npm] view 第 ${n} 次：20 s 后 ECONNRESET 快速失败`)
      await new Promise((wakeup) => setTimeout(wakeup, 20_000))
      console.error('npm error code ECONNRESET')
      process.exit(1)
    }
  } else {
    // 成功路径附带 stderr 噪声：证明 `npm view` 的版本号只吃 stdout，warning 不会顶掉解析面。
    console.error('npm warn EBADENGINE Unsupported engine { npm warn EBADENGINE   package: \'x@1\' }')
    console.log('0.2.3-alpha.2')
    process.exit(0)
  }
} else if (args[0] === 'install') {
  if (mode === 'okinstall') {
    const at = args.indexOf('--prefix')
    const prefix = at >= 0 ? args[at + 1] : ''
    if (!prefix) {
      console.error('npm error okinstall needs a --prefix argument')
      process.exit(1)
    }
    const pkgDir = join(prefix, 'node_modules', '@deepseek-ai', 'dsh')
    mkdirSync(join(pkgDir, 'lib'), { recursive: true })
    writeFileSync(join(pkgDir, 'package.json'), '{"name":"@deepseek-ai/dsh","version":"0.5.0","bin":{"dsh":"lib/bin.js"}}\n')
    writeFileSync(join(pkgDir, 'lib', 'bin.js'), '// fake host entry for the stdout-only view parse proof\n')
    console.log('added 115 packages in 1s')
    process.exit(0)
  }
  if (mode === 'timeout' || mode === 'both') {
    console.warn('npm warn EBADENGINE Unsupported engine {')
    console.error('[verify-target] process timed out after 900000ms')
  }
  if (mode === 'notfound' || mode === 'both') {
    console.error('npm error code E404')
    console.error("npm error 404 '@deepseek-ai/dsh@9.9.9' is not in this registry.")
  }
  if (mode === 'fastfail') console.error('npm error code ECONNRESET')
  if (mode === 'bogus404') {
    console.error('npm http fetch GET https://registry.npmjs.org/@deepseek-ai%2fdsh attempt 1 failed with ECONNREFUSED')
    console.error('npm error code ECONNREFUSED 127.0.0.1:4040 dependency SomeDep@1.404.0')
  }
  if (mode === 'longout') {
    for (let i = 0; i < 6; i += 1) {
      console.error(`npm http fetch GET https://registry.npmjs.org/@deepseek-ai/dsh/-/dsh-${i}.tgz 200 ${'x'.repeat(140)}`)
    }
    console.error('npm error code E404')
  }
  process.exit(1)
}
// 挂起形态必须活着走到脚本计时器；末尾兜底 exit 只在非挂起形态下生效。
if (!hang) process.exit(0)
