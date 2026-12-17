# 贡献指南

面向第一次接手 `dsh-git-plugin` 的贡献者。接口与能力的权威文档是 `docs/capability-spec.md`；本文件只讲**怎么改、改完跑什么、哪些东西不能碰**。

本仓库的 AI 协作约定写在 `AGENTS.md`（154 行；其镜像 `CLAUDE.md` 与之仅差标题行和「面向哪个工具」那一句）——人和机器读同一份口径，改一份要同步另一份。

## 1. 环境基线

| 项 | 值 | 依据 |
|---|---|---|
| Node | v22.21.0 | `docs/verification-log.md` §1「工具链（本机实测）」 |
| pnpm | 11.8.0 | 根 `package.json` 的 `packageManager`；CI 用 `corepack enable` 取同一版本 |
| git | 2.55.0.windows.2 | 本发布的实测环境（`docs/verification-log.md` §1）；测试大量依赖真实 git 子进程 |
| 平台 | windows-latest | `.github/workflows/ci.yml` 与 `release.yml` 同口径 |

**pnpm 是唯一入口**。仓库根执行：

```bash
pnpm install            # 开发
pnpm install --frozen-lockfile   # CI / 复现（与两条工作流一致）
```

`pnpm-lock.yaml` 是**入库**的（`.gitignore` 里有注记说明它刻意不被忽略），依赖变更必须带着锁文件一起提交。

依赖解析有两个钉法不要动：`pnpm-workspace.yaml` 把 `vite` 8.2.2 / `rolldown` 1.2.7 与 dsh 树的 lockfile 对齐（改动可能触发原生 binding 下载或版本错位），并把 `@deepseek-ai/dsh-typert-protocol` 以 `link:packages/typert-protocol` 注册——typert 生成器的 analyzer 只认根 `packages/` 下登记的包，换成 registry 依赖会让生成失败。

`D:\DeepSeekHarness` 是 dsh 源码树，**只读参照**（可用 `DSH_TREE` 改指向）。本仓库从不写入该树，贡献者也不要写。

## 2. 门禁命令

全部从仓库根执行。若在仓库根的**上级**目录操作本项目，请把每条命令加上 `--dir dsh-git-plugin`（例如 `pnpm --dir dsh-git-plugin test`），否则 pnpm 找不到这个 workspace。

| 目的 | 命令 | 说明 |
|---|---|---|
| 类型检查 | `pnpm run typecheck` | 脚本先跑 `build:host` 再跑三次 `tsc`（根 / host 面 / client 面）。**先构建是刻意的**：typert 生成器要产出描述符产物，后续 `tsc` 与测试都消费它 |
| 测试 | `pnpm test` | `vitest run`。单文件：`pnpm exec vitest run packages/host/tests/status.spec.ts`；单例：`pnpm exec vitest run -t "用例名片段"` |
| 本地化 | `pnpm run check:locale` | zh/en 键与占位符对齐 + JSX 无裸用户可见串 |
| 本地化同步 | `pnpm run sync:locale` | 由 `scripts/sync-locale.mjs` 生成 locale 资产镜像 |
| 构建 | `pnpm run build` | `build:host`（protocol 声明 + tsdown + typert 生成 + host 声明）+ `build:client`（`scripts/build-client.mjs` 的 rolldown 闭包产物与**单包发布面 fail-closed 检查**，随后 `tsc -p packages/host/tsconfig.build.client.json` 产出 `lib/client/**/*.d.ts`） |
| 深度联调 | `pnpm run verify:load` | 真实 dsh 宿主装载 + RPC 往返；脚本内部会先构建 |
| 发布冒烟 | `pnpm run verify:install` | 发布门禁，见下 |

### `verify:install` 的两相与列

**不构建工作副本**——跑它之前先 `pnpm run build`。它跑两相，各自一轮：

- `working-copy`：全新 `DSH_HOME`/profile → 单条 `file:` 安装 `packages/host` → dump-config 断言唯一一行 `dsh-plugin-git` → web 启动 → `git/status` ready → 服务端 HTML 带 `dsh-gitkit` 的 client 条目且 `inject` 不自引用；
- `clean-clone`：`git clone` 本仓库到已提交 HEAD → 在 clone 内 `pnpm install --frozen-lockfile` + `pnpm run build` → 走同一断言链。CI 显式设 `DSH_VERIFY_INSTALL_SKIP_CLONE=1` 跳过这一相（clone 相会让 CI 时长近乎翻倍），所以**干净 clone 相是本地发布门禁**，发版前必须自己跑。

列由 `scripts/verify-target.mjs` 解析：缺省是 dev-tree 列（被测 CLI = `DSH_TREE` 源码入口，断言面全严格）；`DSH_SPEC=@deepseek-ai/dsh@<精确版本>` 走 npm 列；`DSH_BIN=<dsh包根>/lib/bin.js` 走现成可执行列。

退出码纪律：`0` = pass / `1` = fail / `2` = skip。**skip 永不记 pass**。低于 `engines.dsh` 下限（当前 `>=0.2.3-alpha.2`）的 `DSH_SPEC` 列在装前短路，记 `SKIPPED-ENGINES-FLOOR`、exit 0；`DSH_SPEC` 没钉精确版本时记 `SKIPPED-FLOOR-UNVERIFIED`——两种都不是通过。

npm 列的 install 韧性同在该文件（口径来自 2026-12-17 两次 CI run `49993565743` / `50030766748`，见 `docs/verification-log.md` §5.8 / §5.9）：`npm view` 探活（预算 **180 s**）+ `npm install --prefix <tmp> --no-audit --no-fund`（预算 **900 s**）；**快速失败重试一次**（间隔 15 s），但两次尝试**共用同一笔预算**——重试只拿剩余时间（**重试**在剩余不足 60 s 时直接不起跑，首次尝试不受此闸约束，所以 60 s 这个下限真的可用），所以这两个数就是单列的墙上时间硬上限；**超时不重试**，spawn 失败这种确定性错误也不重试。失败按优先级分类 `npm-timeout` > `spec-not-found`（锚定 `E404` / `npm error 404` / `404 Not Found` / `is not in this registry`，不用裸 `/404/`——端口号或 `1.404.0` 这类数字会误判）> `npm-unreachable`，证据取**各次尝试合并输出的末尾 600 字符**（首行常是 EBADENGINE 警告会把死因顶掉，真实 `npm error …` 在尾部）；标题还附 npm 自己最新一份 debug 日志的**末尾记录行**（npm 10 行形如 `<seq> <level> <text>`，含 auth/token/password 的行与 `//user:pass@` 内联凭据 URL 滤掉——行级过滤，未做值级脱敏），用来回答「被砍在哪一段」。这两笔预算可按列改：`DSH_NPM_VIEW_TIMEOUT_MS` / `DSH_NPM_INSTALL_TIMEOUT_MS`（整数毫秒，区间 60 s~60 min，越界直接 exit 1，不静默回落）。这些只改变「失败怎么被读出」和耗时，不放宽判据——重试用尽仍失败照样 exit 2。两份工作流另在 verify 步设 `NPM_CONFIG_FETCH_RETRIES=3`（npm 默认 2；取 5 的话单请求 120 s 的退避包络 ≈840 s，几乎吃满 900 s install 预算）/ `NPM_CONFIG_FETCH_TIMEOUT=120000` / `NPM_CONFIG_FETCH_RETRY_MAXTIMEOUT=30000`，下限列现设 `DSH_NPM_INSTALL_TIMEOUT_MS=1500000`（**标定尝试而非实测结论**：该列撞满 900 s 仍没装完），并把 job `timeout-minutes` 设为 **30（gate）/ 55（verify-npm）/ 40（publish，仅 release）**：2026-12-17 第四轮把两列 npm 从同一作业的**顺序两步**改成 `verify-npm` 的两条并行 matrix 腿（`fail-fast: false`，一手教训 = run `50030766748` 下限列 exit 2 直接终止作业，当前线列整跑 0 次命中），所以每作业只需覆盖**一列的最坏**，而那一列的两笔都得算——npm 装（下限列 view 180 s + install 1500 s ≈ 28 min、当前线列 ≈ 18 min）**和** verify-install 的列内相位（`plugin add` 300 s + `dump-config` 120 s + host boot 180 s + 4 次 fetch ×30 s ≈ **12 min/列**，常量在 `scripts/verify-install.mjs:100-104`），再加该作业自己的 pnpm install/build ≈ 5 min 与 runner 起步 ≈ 2 min ⇒ 最坏一腿 ≈ 47 min，取 55。每腿各自重跑 `pnpm install --frozen-lockfile` + `pnpm run build`（verify-install 装载的是盘上 `packages/host/lib` 产物），不走跨作业传 workspace——Windows + pnpm 符号链接的产物传递是新的故障面，宁可多花几分钟。旧的单作业求和口径（两列 ≈ 70 min + 门禁 ≈ 7 + 起步 ≈ 2 ⇒ 79 min，故 ci 取 90 / release 取 115）随串行编排一起作废；release 的 `publish` 作业只跑锚定断言 + install/build + Publish + tarball 侦探（≈ 25 min，取 40）。

上述分类与预算纪律**不联网即可复现**：把 `DSH_NPM_CLI_JS` 指向库内桩 `scripts/fixtures/fake-npm-cli.mjs`、用 `FAKE_NPM_MODE` 选形态（`sleep` / `slowfail` / `timeout` / `notfound` / `both` / `fastfail` / `bogus404` / `longout` / `emptyfail`，外加让 install 真成功的 `okinstall`——它配合临时 `--prefix` 直调 `npmInstallToPrefix`，用来证明 `npm view` 的版本号只吃 stdout），再跑 `node scripts/verify-install.mjs`——形态清单与示例命令在桩文件头注，逐条实测结论登记在 `docs/verification-log.md` §5.9。

`verify:load` 的流面依赖运行时全局 WebSocket 的 `headers` 选项（Node ≥24 实测支持）；能力探针判定不支持时该相**未跑**，整体记 `outcome=PASS-DEGRADED`、默认 exit 1——同样**永不记 PASS**。

Windows 上注意 shell 语法：`VAR=… node …` 前缀式只在 Git Bash / POSIX shell 生效，PowerShell 要用 `$env:DSH_SPEC='…'`（跑完清掉，残留会让后续命令意外落进 npm 列）。

### CI 跑什么

`.github/workflows/ci.yml`（每次 push / PR）与 `release.yml` 跑同一组门禁，顺序固定：

```
pnpm install --frozen-lockfile → typecheck → check:locale → test → build
  → verify-install npm 列 ×2（DSH_SPEC=@deepseek-ai/dsh@0.2.3-alpha.2 与 @0.3.0-rc.2，均设 DSH_VERIFY_INSTALL_SKIP_CLONE=1）
```

npm 列不设 `DSH_VERIFY_ALLOW_SKIP`，所以失败或跳过都会让该步红。**不要预设通过**：任何「已验证」的说法都要能给出命令与实跑结果。

## 3. 仓库结构

| 路径 | 角色 |
|---|---|
| `packages/host` | **唯一发布包 `dsh-gitkit`，双面**。node 半 = Cordis 插件，把 `TypertRemoteService` 挂在 wire 命名空间 `git` 上（56 个 `@Remote` 方法）；web 半 = `src/client`，经 `exports["./client"]` + `dsh.client` 交付 |
| `packages/typert-protocol` | `@deepseek-ai/dsh-typert-protocol`——dsh MIT 包的**未改动 vendored 副本**，仅构建期/类型面使用，**不发布** |
| `tests/` | 根级合规守卫（`skeleton.spec.ts` 骨架与发布面、`licenses.spec.ts` 许可与移植） |
| `scripts/` | 纯 Node ESM 门禁脚本（构建、locale、verify 系列） |
| `docs/` | 接口权威与设计沿革（`capability-spec.md`、`feature-checklist.md`、`host-capability-map.md`、V2/V3 实施方案、会话级改造计划 v3、移植源登记） |

`lib/` 被全局 gitignore。`packages/host/lib/` 是构建产物；`packages/typert-protocol/lib` 是 vendored 输入而非产物——**不要删**。

历史上曾有两个额外目录（`packages/client-ui`、`git-bundle`），已在 2026-11-23 的单包合并中退役；`scripts/build-client.mjs` 会在它们重新出现时直接让构建失败。

## 4. 硬约束（逐条到文件）

这些不是风格偏好，都有门禁兜着，违反就是红：

1. **生成物不得手改**：`packages/host/lib/typert.host.js` / `typert.host.d.ts` / `typert.remote-client.js` / `typert.remote-client.d.ts(.map)` 由 typert 生成器写出。要改它们，改 `packages/host/src/index.ts` 的 `@Remote` 签名后重跑 `pnpm run build`。
2. **三份方法清单必须同值**：host 的 `REMOTE_METHODS`、生成描述符的 `methods` 键集、client 的 `GIT_NAMESPACE_METHODS` / `GitRpcFace` / `GitNamespaceFace`。漂移由 `packages/host/tests/client/loader-composition.spec.ts` 拦下。
3. **单包发布面 fail-closed**：`scripts/build-client.mjs` 在 `pnpm run build` 里断言——两份 manifest 版本相等、根 `description` 与根 `README.md` 都锚住 `v<version>`、包名 == bundle id == `dsh-gitkit`、`exports` 的 `./typert`/`./remote`/`./client` 形状、`dsh.bundle.patch` + `dsh.client`（`platform: web`、`inject` 不含包自身）、`cordis.patch.yml` 恰一行 insert 且 id/name 与身份一致、`files` 清单、许可三件套在场、退役目录缺席、bundle 注册 id 正确且不含退役身份、`require("react")` 与 `data-plugin-css` 注入器都在产物里。升版要**同时**改根与 `packages/host` 的 `version`、根 description 与 README 的版本锚，否则构建红。版本锚**只校验 `README.md`**（脚本读的就是这一个文件）——中文镜像 `README.zh-CN.md` 不在门禁内，它的 `v<version>` 与节号对齐靠人工与评审保证，改门面时请两语同改。
4. **生成顺序不可颠倒**：`build:client` 依赖 `build:host` 产出的 `lib/typert.remote-client.js`（该 codec 被**内联**进 bundle，不是 external）。脚本对该文件做存在性与 mtime 双重检查，陈旧即抛错。
5. **locale zh 权威**：`packages/host/src/client/locales.ts` 必须**保持零 import**（`scripts/check-locale.mjs` 直接求值该文件）。每个键与每个 `{placeholder}` 都要同时存在于 `gitZh` 与 `gitEn`；JSX 里不允许出现裸的用户可见串。`pnpm run check:locale` 与 `packages/host/tests/client/locales.spec.ts` 双向守。
6. **移植登记**：任何移植/对照第三方材料的文件都要在 `NOTICE.md` §2 与 `PORTING.md` 登记 A/B/C 级（级别定义见 `PORTING.md` §1，文件头模板见 `NOTICE.md` §3）。A 级（代码逐行/近似逐行进入）必须带 `/*! Ported from repo@commit … License … Modifications … SPDX … */` 头。**禁用来源**：GitLens 的 `packages/plus/**`、`mhutchie/vscode-git-graph`、gitamine（GPL-3.0）——零代码进入，连边界字面量都不许出现在出货面。由 `tests/licenses.spec.ts` 强制。
7. **许可文件同文**：`LICENSE` 与 `NOTICE.md` 在根与 `packages/host` 必须逐字节一致，`THIRD_PARTY_NOTICES.md` 也是。改一份就复制到另一份。
8. **wire 类型面**：跨 RPC 只允许 null / string / boolean / 有限 number /  plain object / array。输出里不放 `Map`/`Set`，`Date` 只以 ISO 字符串出现，可选入参缺省而不是传 `undefined`——strict codec 会丢掉未声明字段。
9. **错误处理**：错误用域码 `git/<kebab>` 由 `RemoteError` 承载，目录在 `packages/host/src/error-codes.ts`（客户端按 `code` 分支，不按 `instanceof`）。stderr 进 details / 日志 / 线之前一律过 `sanitizeStderr`；非零退出是结果而非异常，除非 `assertGitOk` 判定；stdout 被截断算错误，绝不静默解析。日志等级：读 `debug`、写 `info`、失败 `warn` 带码；**永不记录提交正文与文件内容**。

## 5. 测试怎么写

- **host 用例建真实临时 git 仓库**，断言方式是「重读世界」而不是断言 mock 被调用过。夹具在 `packages/host/tests/support.ts`：`scratchRepo` / `twinRepos`（两仓同 oid 的作用域隔离用例）、`git`（同步 spawn）、`localSubprocess`（真实 `SubprocessFace`，可带 `SpawnRecord[]` 记录）、`chokidarFsFace` / `manualFsFace` / `rejectingFsFace`（fs watch 面）、`scopeOf`、`makeGitService`。
- **client 用例用假 RPC 面** + view-model 断言，不起真服务。
- 用例数量与文件数会写进 `docs/verification-log.md` §4 与 §5（权威台账）、`README.md` §5「Evidence」及其镜像 `README.zh-CN.md`、`AGENTS.md`、`CHANGELOG.md`，改动测试面时请同步这些数字（并标明实测日期）。
- `vitest.config.ts` 把并行上限收敛为 `Math.max(1, Math.min(6, availableParallelism() - 1))`，并把全局 `testTimeout` / `hookTimeout` 定为 60 s。原因写在配置文件注释里：本仓用例大量真实 git 子进程与真实 fs/timer，vitest 默认 12 worker 会把 CPU 打满、让实时类断言在超时边缘抖动；固定 6 worker 又会在 GitHub 4 vCPU runner 上超订。**不要**把它改回固定值或调高。
- 超时只是资源裕量问题：碰到超时时先确认不是断言问题，不要靠放宽超时来「修绿」。

## 6. 提交与 PR

- commit 信息沿用仓库既有的中文 conventional 风格，看 `git log --oneline` 前若干条即可（`feat:` / `fix:` / `refactor!:` / `test:` / `docs:` / `chore(release):`，正文用短列点说清「做了什么、为什么」）。
- 一次提交只做一件事；发布版本位是独立提交（历史上形如 `chore(release): v<x.y.z>`）。
- PR 描述**必须列出你跑过的门禁命令与真实结果**（exit 码、用例数、bundle 字节数等），未跑的写「未执行」——不要把没执行项写成通过，也不要把 skip 写成 pass。
- 改接口面（`@Remote` 签名、wire 类型、域错误码、locale 键）时，同步更新 `docs/capability-spec.md` 与 `README.md` 对应段落（以及 `README.zh-CN.md` 的镜像段），否则文档与代码会立刻分叉；同时把该变更追加到 `CHANGELOG.md` 的 `[Unreleased]` 小节。
- 不要提交 `lib/`、`node_modules/`、`.qoder/`、`.claude/`、临时日志与备份目录。

## 7. 发布（维护者动作，贡献者不需要）

推送 `v*` 标签触发 `.github/workflows/release.yml`：先断言 tag 版本 == 根 manifest == `packages/host` manifest，跑完整门禁，再 `pnpm --filter dsh-gitkit publish`（预发布版本 → dist-tag `next`，正式版 → `latest`），最后由 `scripts/verify-release-tarball.mjs` 把 registry tarball 与本地重打包逐字节比对。`workflow_dispatch` 是手动补发通道，fail-closed 锚定到已打 tag 的 commit。

发布只带 `dsh-gitkit` 一个包——bare `pnpm -r publish` 会把 vendored 的 `@deepseek-ai/dsh-typert-protocol` 一起发出去，那是错误做法。包不声明 `prepack`/`prepare`，所以本地 `pnpm pack` 打包的是磁盘上当前的 `lib/`——补跑发布相关校验前先 `pnpm run build`。

发布完成后，把 `CHANGELOG.md` 的 `[Unreleased]` 小节改写为对应版本号小节：日期取 `git tag` 的 creatordate，实测数字（用例数、bundle 字节数、locale 键数）注明实跑日期与来源，未回填的项不写数字。

## 8. 当前**不存在**的流程

不要找、也不要凭空调用这些本仓库没有的东西：

- 没有 lint / format 脚本（根 `package.json` 的 scripts 只有 typecheck / build / build:host / build:client / check:locale / sync:locale / verify:load / verify:install / test；没有 ESLint、Prettier、Biome 配置），风格以现有源码与 `tsconfig` 检查为准；
- 没有 changesets，也没有自动 changelog 生成器——`CHANGELOG.md` 手写；
- 没有发布用的 Makefile / shell 脚本，编排入口只有根 `package.json` 的 scripts 与 `scripts/*.mjs`；
- 没有依赖更新自动化（无 `.github/dependabot.yml`、无 renovate 配置）；`.github/` 下只有 `workflows/ci.yml`、`workflows/release.yml` 两条工作流与 `ISSUE_TEMPLATE/` 两份 Issue 表单（`bug_report.yml` / `feature_request.yml`），没有 `config.yml`（空白 Issue 仍可提交），也没有 PR 模板；
- 本文件不为分支保护、必需评审人或合并策略背书——仓库侧的实际设置以 GitHub 为准，不在这里声明。
