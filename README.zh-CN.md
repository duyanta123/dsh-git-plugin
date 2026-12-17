# dsh-gitkit

**dsh（DeepSeek Harness）** 的 **Git 插件** —— 在 dsh 会话里看清工作区改动、暂存并提交、与远端同步、
读提交图。本仓库名为 `dsh-git-plugin`，对外只发布**一个 npm 包 `dsh-gitkit`**（宿主服务 + Web 界面同包）。

[English](README.md) | 中文

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![npm version](https://img.shields.io/npm/v/dsh-gitkit.svg)](https://www.npmjs.com/package/dsh-gitkit)
[![CI](https://github.com/duyanta123/dsh-git-plugin/actions/workflows/ci.yml/badge.svg)](https://github.com/duyanta123/dsh-git-plugin/actions/workflows/ci.yml)
![dsh engines](https://img.shields.io/badge/dsh-%3E%3D0.2.3--alpha.2-informational)

代码版本 **v0.5.0**（会话级作用域：每请求携带自己的 `GitRepoScope`；含 v0.2.0 / v0.3.0 / v0.4.0 全部内容）。
**已发布面 = npm `dsh-gitkit@0.5.0` = tag `v0.5.0` = commit `92ec268`。** 下文标了
**〔main，未发布〕** 的条目只在 `main` 上，**不在**已发布的 0.5.0 里——逐条见 `CHANGELOG.md` 的 `[Unreleased]`。

**相关文档**：[`CHANGELOG.md`](CHANGELOG.md)（发布历史与未发布项）· [`CONTRIBUTING.md`](CONTRIBUTING.md)（门禁命令与硬约束）·
[`SECURITY.md`](SECURITY.md)（漏洞报告口径与真实安全边界）· [`docs/capability-spec.md`](docs/capability-spec.md)（接口权威）·
[`docs/verification-log.md`](docs/verification-log.md)（实跑台账）·
[`docs/host-compatibility.md`](docs/host-compatibility.md)（宿主兼容与发布锚定）·
[`docs/known-limitations.md`](docs/known-limitations.md)（限制全集）。

---

![dsh 的 Git 面板：会话 header 的 Git 入口（改动数角标 + 当前分支）、Git 变更 tab 的 Staged / Changes / Untracked 分组、单文件 diff、提交输入框与 Commit / Generate with AI / Commit & Push 按钮、带分支泳道的提交图](docs/assets/git-panel-overview.png)

*示意图，非真实运行截图。* 面板文案取 UI 实际渲染的串，但文件清单、增删数字与 diff 正文是为画图编造的。

## 1. 你得到什么

下面的文案都是 UI 真实渲染的原文（`packages/host/src/client/locales.ts`）。

**看清改动**
- 会话 header 的 Git 入口带变更角标（「{count} 处变更」）与当前分支名；另有「HEAD 分离于 {oid}」
  「空仓库（尚无提交）」两态。
- 「Git 变更」tab 把工作区分成「已暂存 / 更改 / 未跟踪 / 冲突」四组，另有「子模块」「二进制」徽标，
  并给出 ahead/behind、rename 识别与中文路径。工作区干净时是「工作区干净，没有变更。」
- 单文件 diff，工作区侧与暂存侧两条路。超大差异不会被整份塞过来，而是走 **oversized 标记 + 提示文案**
  （「该文件的差异超过大小上限，未加载。」），长补丁截断并显式提示；真正存在的 oversized **域错误码**
  只有 `git/blame-oversized`。
- 自动刷新：`.git/index` 与 `.git/HEAD` 的 fs watch + 150ms 防抖 + 写后失效 + ≤60s 兜底轮询。
  〔main，未发布〕面板底部「刷新」按钮，以及窗口重新聚焦 / 页面恢复可见时的去抖刷新。

**暂存与撤销**
- 逐文件「暂存 / 取消暂存 / 丢弃」，外加 hunk 级与行级勾选——客户端把选中片段组装成补丁，
  再用 `git apply --cached` 落盘。对未合并路径的丢弃会被**前置拒绝** `git/bad-request`
  （reason `not-discardable`）而不是静默破坏，unborn 仓库的取消暂存回退到 `git rm --cached`。

**提交**
- 「提交」对话框：消息编辑（占位「提交信息（推荐 Conventional Commits）」）、已暂存文件计数、
  amend 且明示「上一次提交已推送：修订将改写已发布历史，之后推送需要强制推送」、
  「跳过 hooks（--no-verify）」、署名 trailer 编辑区、以及 hook 输出（stdout/stderr 尾部）折叠区。
- 「AI 生成」按 staged diff 走 dsh LLM 路由出提交信息。
- 「提交并推送」一步完成。
- 「提交护栏」在每次提交前跑：密钥类是**不可豁免的硬阻断**；`.env` 文件、大文件、构建产物、
  行尾混用四类可按类勾选豁免。

**同步**
- header 菜单的「推送 / 拉取 / 获取」；首次推送自动 `--set-upstream`；分叉与非 ff 情况在执行前
  就给出可读拒绝理由；force 推送需要 UI 的 danger 勾选 + 宿主 `acknowledged` 双闸。
- 多 remote 时在推送对话框选择（单 remote 保持一步直推）；后台定时 fetch 保持 ahead/behind 新鲜
  （`autoFetchIntervalMs`，默认 5 分钟）。

**提交图**
- 「提交图」tab：自研 lane 布局、SVG 渲染、行虚拟化、分页加载（「加载更多提交」）、提交详情
  （numstat + 单文件补丁）、分支/标签装饰、按 message/作者/路径过滤、分支对比、文件历史，
  以及合成的「未提交的更改」节点。

另有 9 组能力，此处不展开：分支·标签·worktree、历史面（追溯、搜索、对比）、提交链路护栏、引导与 Pull Request
集成、冲突解决、merge/rebase、Agent 工具面、检查点与归因、自动化。其权威描述在 `docs/capability-spec.md`。

## 2. 安装

前提：dsh ≥ 0.2.3-alpha.2（兼容性见本节末），`git` 在 PATH（本发布在 git 2.55.0.windows.2 实测）。

**1. npm 形态**（推荐；registry 依赖只钉版本号、不钉路径）：

```bash
dsh plugin --profile <profile> add dsh-gitkit
```

`latest` 就是 `0.5.0`。包自带 `dsh.bundle`，`dsh plugin` 的 reconcile 会自动挂载服务补丁——
不需要手工追加 insert 行，也不需要第二个包装 Web 半。

**2. 必须完全重启 DSH 宿主，仅刷新页面不够。** DSH 的 `typert-loader` 对已导入的 Typert manifest 做
进程级缓存。0.4.0 → 0.5.0 把 50 个方法的 wire 首参改成 `gitRepoScopeId`；不重启宿主时新 client 会收到
`gateway/arguments-invalid: unexpected "gitRepoScopeId"`。请完全退出并重新启动 `dsh web`。
〔main，未发布〕RPC 层还会用 `ping.protocolVersion` 识别这种失配并显示 `client/host-outdated`；
已发布的 0.5.0 只有上面这条人工纪律。

**3. 旧 profile 迁移。** 当年用 `file:` 装过旧双包形态（`dsh-gitkit-bundle` + `dsh-gitkit-ui`）的 profile，
先卸载旧入口：`dsh plugin --profile <profile> remove dsh-gitkit-bundle`，再装新包。
`dsh-gitkit-bundle` **从未发布到 npm**（2026-12-17 实测 registry 404），所以走 npm 安装的 profile
没有东西需要移除。`dsh-gitkit-ui` 在 registry 上已完成弃用（文案已上线），历史版本仍可重装、不下架。

**4. 源码形态（`file:`）。** 全新 clone 必须先构建——`lib/` 产物不入库：

```bash
pnpm install --frozen-lockfile && pnpm run build   # 仓库根
dsh plugin --profile <profile> add file:<绝对路径>/dsh-git-plugin/packages/host
```

> **⚠️ `file:` 会把源目录绝对路径钉进 profile。** dsh 原样写进 profile 的 `package.json` 与
> `pnpm-lock.yaml`，而 pnpm 在该 profile 内的任何包操作都会整份重新解析这些依赖——
> **源目录一旦移动/重命名/删除，整个 profile 的包操作都会失败（含卸载本插件本身）**。
> 出路：① 移动/删除源目录前先 `dsh plugin --profile <profile> remove dsh-gitkit`；
> ② 目录已丢失时手动救援（编辑 profile 的 `package.json` 删掉 `dsh-gitkit` 条目、删除 profile 的
> `pnpm-lock.yaml`、在 profile 目录内 `pnpm install`）；③ 不想被绑定到源目录就走上面的 npm 形态。

**5. 安装自检**（与发布门禁同判据，可选）：

```bash
dsh --profile <profile> --dump-config
```

期待出现一行 insert 记录——判据是**全文出现以下行**，不要求层标签在场（部分宿主版本的输出不带
`# == dsh-gitkit` 层注释）：

```text
  - id: dsh-plugin-git
    name: 'dsh-gitkit'
```

之后打开 dsh web：会话 header 出现 Git 入口（角标 + 变更审查 tab + 提交图 tab）。
默认工作区 = 当前 session 的 cwd；可用 `workspaceOverride` 钉死（见 §3）。

**兼容性三行。** 声明下限 `engines.dsh >= 0.2.3-alpha.2`——0.5.0 的 wire 面新增 typert lookup 参数，
该面只在 0.2.3-alpha.2 线上做过源码级逐符号核对。0.2.1 线起的宿主只按 `engines.dsh` 裁决；
0.2.0 及更早的宿主忽略 engines、按 peerDependencies 裁决。低于下限的宿主上是**host 半拒载、UI 半照常载入**，
识别特征 = 「Git 入口在、状态永远『Git…』、所有 git/\* RPC 失败」。完整口径（含豁免路径与风险）在
[`docs/host-compatibility.md`](docs/host-compatibility.md)。

## 3. 配置

全部运行期配置都在 host 服务的 Config（schemastery）上，通过 profile 层补丁设置。最常改的三项：

```yaml
- id: dsh-plugin-git
  config:
    workspaceOverride: 'D:/path/to/repo'   # 不依赖 session cwd，直接钉死工作区
    autoFetchIntervalMs: 300000            # 定时 fetch 间隔（0 = 关，默认 5 分钟）
    guardLargeFileBytes: 1048576           # 提交护栏：staged 单文件尺寸阈值（字节）
```

`guardBuildPatterns` 与 `guardSecretPatterns` 用于叠加护栏表（密钥类命中仍是硬阻断）。
`Config` 共 **32 键**——超时分档、diff 预算、watch/轮询间隔、LLM 路由覆盖、Agent 工具档位、
检查点环容量与自动化开关等，唯一权威是
[`docs/capability-spec.md`](docs/capability-spec.md) §1.0.2。

## 4. 边界与不做

完整台账（2026-12-17 逐条实测 **18 条**）在 [`docs/known-limitations.md`](docs/known-limitations.md)。
用户最先撞上的几条：

- **嵌套目录改动最迟 60 秒才可见。** 宿主对仓库根的 watch 是 depth:0，其下文件的改动不产生 fs 事件，
  只能靠兜底轮询（`pollIntervalMs`，默认 60_000）。顶层文件与 `.git/index`/`.git/HEAD` 仍是准实时，
  写操作走写后失效、不受此限。〔main，未发布〕「刷新」按钮与聚焦/可见性刷新在不改宿主轮询成本的前提下
  收窄了这个窗口。
- **可能弹出凭证窗口。** 网络命令带 `GIT_TERMINAL_PROMPT=0`，不会在终端挂起等输入；但桌面环境首次
  push/pull/fetch 私有远端时 Git Credential Manager 可能弹认证窗——在弹窗里完成即可。PR 功能依赖
  **GitHub CLI（gh）**，未安装或未登录降级为 `git/pr-tool-missing`。
- **AI 提交信息要配 LLM 路由。** 未配置 `llmProvider`/`llmModel`（且会话无模型捕获）时
  `git/generateCommitMessage` 返回 `git/llm-route-unresolved`；AI 生成 PR 描述走同一路由、同样受限。
- **宿主对出树插件没有事件广播。** 更新只能走 `followStatus` 流 + 写后失效——这是平台的约束，
  不是实现上的取巧。
- **merge/rebase 要求干净工作区。** 四组（staged/unstaged/untracked/conflicted）全空才执行，
  比 git 原生**更严**；被 `git/dirty-worktree` 拒是预期行为，出路是 stash 面板一键暂存。
- **Agent 工具面默认关闭**（`agentTools: off`），且改写历史类操作不进工具白名单；
  可选的 shell+git guard 是**引导性防线、非安全边界**。
- **自动提交命中密钥会撤销整个 index。** 硬阻断走 `git reset`，因此你此前手工暂存的文件会一并退回
  unstaged（worktree 内容原样保留）。敏感场景请用 `autoCommitMode: off`。
- **≤1s 的改动→帧目标未达标。** Windows 本机实测 ≈1.81s，根因是平台每 spawn ≈0.75s 的子进程开销，
  遗留至 Phase 3。见 §5。

明确不做：任意 git 命令透传、宿主内嵌终端、改写历史的自动化、自持一套凭证处理。

## 5. 证据

- 发布门禁：`typecheck` → `check:locale` → `test` → `build` → verify 安装矩阵，跑在 `windows-latest`，
  每次 push/PR 都跑（`.github/workflows/ci.yml`），tag 发布前再跑一遍。〔main，未发布——发布面
  `v0.5.0` 的 workflow 跑同一条链但**不含** `check:locale` 步；实测口径 `git show v0.5.0:.github/workflows/ci.yml`〕
- 测试规模：**78 spec 文件 / 1397 用例〔main，未发布〕**——已发布的 tag `v0.5.0` 处是 **77** 个 spec 文件。
  locale 键数：420〔main，未发布〕，发布包为 416。
- CI 的 npm 列 = 下限 `@deepseek-ai/dsh@0.2.3-alpha.2` + 当前线 `@deepseek-ai/dsh@0.3.0-rc.2`
  〔main，未发布——发布面的 workflow 只跑下限一列〕。实况：当前线列在 runner 上真启了宿主
  （装载标记 + `ping`/`status` 往返，run `49993565743`），而**下限列从未在 runner 上过**——
  早先那次只是因 skip 退出码缺陷才报了绿（已由 `c4f4847` 修），加固之后仍然失败
  （run `50030766748`：`npm-timeout`，在 900 s install 预算处被砍，`exit 2`）——所以**下限线不算
  CI 实测过**，它的证据 = 源码级逐符号核对 + dev-tree 装载 + 本机以与 runner 同一条 node/npm 线
  （本机 22.21.0/10.9.4，runner 22.24.0/10.9.9）跑通的 npm 形态实装启动（2026-12-17，
  这不等于 CI 该列已实测）。加固真正换来的是诊断：可读的 `npm-timeout` 与 `EBUSY` 签名，
  不再是被 EBADENGINE 顶掉的误导性 `npm-unreachable`；预算还做成了按列可调的 env 旋钮
  （`DSH_NPM_*_TIMEOUT_MS`），失败标题会引 npm 自身 debug 日志的末尾记录行，下限列现设
  1500 s install 预算——这是**标定尝试而非实测结论**，且两列改为 `fail-fast: false` 的并行
  job，一列的红不再把另一列的证据一起吃掉〔main，未发布〕。逐条见
  [`docs/verification-log.md`](docs/verification-log.md) §5.8 / §5.9。
- 发布锚定：tag `v<version>` == 两份 manifest == npm 版本，构建门禁 fail-closed 断言，
  发布后再做 tarball 逐字节比对。
- 宿主侧验收：手工回归矩阵 **6/9 通过**，A8 未达标，A7/A10 未执行——按实况登记，不记 pass
  （逐条见 [`docs/verification-log.md`](docs/verification-log.md) §6）。

逐轮实跑明细（日期、命令、退出码、served bundle 字节）在
[`docs/verification-log.md`](docs/verification-log.md)。

## 6. 架构

一个发布包、两张面孔。Node 半是 Cordis 插件，把 `TypertRemoteService` 挂在 wire 命名空间 `git` 上：
**56 个 `@Remote` 方法**，其中 **50 个首参是 lookup `gitRepoScope`**、**6 个完全不读仓库**
（ping 加五个只读观测面：Agent 工具、审计日志、自动化、检查点列表/差异）。Web 半是经包清单交付的 client bundle，挂进宿主 UI。
vendored 的协议包（`packages/typert-protocol`）只在构建期/类型面使用、不发布。

命令执行走**四个 `GitRunner` 实例**（readonly / write / commit / network）：两套安全前缀、三档超时、
每次 spawn 都用清洗过的环境变量、输出带字节预算。能力按关注点拆成引擎——作用域解析、状态快照与
porcelain 解析、diff 预算、stage/unstage/discard 写操作、提交链路、远端操作、引用管理、
merge/rebase、冲突、消息生成、提交图查询、watcher、护栏扫描、检查点、自动化、Agent 工具面。
错误统一是 `RemoteError` + **40 个 `git/<name>` 域码**，details 里的 stderr 一律先脱敏；
客户端按 `code` 分支，不按类型判断。UI 侧 zh/en 两份 locale，键数对齐由门禁保证。

逐方法的契约、wire 类型、域码目录与配置面都在
[`docs/capability-spec.md`](docs/capability-spec.md)。

## 7. 许可、版本与联系

以 **Apache-2.0** 分发（`Copyright 2026 dsh-git-plugin contributors`，见 [`LICENSE`](LICENSE)）。
对照/移植的第三方材料按 A/B/C 级在 [`NOTICE.md`](NOTICE.md) §2 与 [`PORTING.md`](PORTING.md) 逐条登记，
全文许可见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)；这三件在仓库根与 `packages/host` 必须字节一致。
GitLens 专有目录（`packages/plus/**`）、mhutchie/vscode-git-graph、gitamine（GPL-3.0）零代码进入本仓库——
由合规守卫 spec 断言。

**版本策略。** 推 `v*` 标签即发布 `dsh-gitkit` 到 npm：预发布版本进 `next`，正式版进 `latest`。
历史版本永不下架；`dsh-gitkit-ui` 采取弃用而非删除。锚定链（tag == 两份 manifest == npm 版本 +
tarball 逐字节侦探步）见 [`docs/host-compatibility.md`](docs/host-compatibility.md)。

### 商业授权与联系

Apache-2.0 已授予的权利——使用、修改、再分发（**含商业用途**）——不受影响，义务仅为保留许可文本
与本 NOTICE（即"被动署名"：使用本插件的发行包里会带着这份声明与仓库链接）。若你需要**去除/替换署名**、
**闭源集成**、**优先支持或定制开发**的替代授权，或只是想告知我们你的使用场景，欢迎联系：

**GitHub [@duyanta123](https://github.com/duyanta123) · 3351868726@qq.com**

上游第三方代码（见 `THIRD_PARTY_NOTICES.md`）按其原许可（Apache-2.0 / MIT）独立授权，
本节不收紧也不扩展其权利。
