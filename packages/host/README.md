# dsh-gitkit

Git plugin for **dsh (DeepSeek Harness)** — a Git panel inside a dsh session: see what changed,
stage and commit, sync with a remote, and read the commit graph.

English | [中文](#中文)

## What this package is

**One npm package, two faces.**

| Face | Entry | Delivered by | Contents |
|---|---|---|---|
| node (host plugin) | `lib/index.js` (`main`) | the insert row in `cordis.patch.yml` (`id: dsh-plugin-git`) — the package carries its own `dsh.bundle.patch`, so `dsh plugin add` reconciles it automatically | a `TypertRemoteService` on the wire namespace `git`: status / diff / stage / commit / push / pull / fetch / log / refs / blame / stash / worktree / submodule / PR |
| web (client bundle) | `lib/client.js` (`exports["./client"]`) | `dsh.client` in the manifest (`platform: web`), merged by the host into `window.__DSH_BOOT__` | the Git entry in the session header + the changes tab + the commit-graph tab |

Generated Typert artifacts: `exports["./typert"]` (host-side strict descriptors, auto-registered by
dsh's typert-loader) and `exports["./remote"]` (the client-side codec contribution). Both are produced
by `@deepseek-ai/dsh-typert-generator` — never hand-edit them. Types: `exports["./types"]`,
`exports["./errors"]`.

Since 0.5.0 every request carries its own repository scope, so one dsh session = one repository scope
and concurrent sessions never share process-level state.

## Install

Requires dsh `>= 0.2.3-alpha.2` (declared as `engines.dsh`; the current `0.3.0-rc.2` line is covered by
the CI verify-install column) and `git` on `PATH`.

```bash
# from npm (single package since 0.4.0; use dsh-gitkit@next for pre-releases)
dsh plugin --profile <profile> add dsh-gitkit

# from source — build first, because lib/ is not committed
pnpm install --frozen-lockfile && pnpm run build   # repository root
dsh plugin --profile <profile> add file:<absolute-path>/dsh-git-plugin/packages/host
```

**Restart the dsh host process afterwards — a page reload is not enough.** dsh's `typert-loader` caches
imported Typert manifests for the lifetime of the host process, so a reload replaces only the browser
bundle. Against an unrestarted host, a 0.4.0 → 0.5.0 update fails with
`gateway/arguments-invalid: unexpected "gitRepoScopeId"`. Quit and start `dsh web` again.

Verify the install (optional, same criterion as the release gate):

```bash
dsh --profile <profile> --dump-config
```

Expect one insert row — these two lines must appear (some host versions omit the `# == dsh-gitkit`
layer comment, so match on the rows, not the label):

```text
  - id: dsh-plugin-git
    name: 'dsh-gitkit'
```

Then open dsh web: the Git entry appears in the session header, with the changes tab and the graph tab.

## Configure (optional)

Add a profile-level patch (the `id` must match the insert row):

```yaml
- id: dsh-plugin-git
  config:
    workspaceOverride: 'D:/path/to/repo'   # pin the workspace; defaults to the session cwd
```

`Config` has 32 keys in total (timeouts, diff budgets, watch/poll intervals, LLM route overrides, agent
tool tier, checkpoint ring size, automation switches). The single authority for them is
[`docs/capability-spec.md`](https://github.com/duyanta123/dsh-git-plugin/blob/main/docs/capability-spec.md)
§1.0.2.

## Migrating from the old two-package line

Profiles that installed 0.3.0 and earlier **through `file:`** had two entries
(`dsh-gitkit-bundle` + `dsh-gitkit-ui`); remove the old one first:
`dsh plugin --profile <profile> remove dsh-gitkit-bundle`.

- `dsh-gitkit-bundle` was **never published to npm** (registry 404, measured 2026-12-17), so an
  npm-based profile has nothing to remove.
- `dsh-gitkit-ui` **is deprecated** on the registry. Old versions stay installable and are not
  unpublished.

## License & provenance

Apache-2.0 ([`LICENSE`](LICENSE)). Third-party material used as reference or adapted is attributed by
tier in [`NOTICE.md`](NOTICE.md) §2 and
[`PORTING.md`](https://github.com/duyanta123/dsh-git-plugin/blob/main/PORTING.md), with full texts in
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md). No code from GitLens `packages/plus/**`,
mhutchie/vscode-git-graph or gitamine (GPL-3.0) is present in this repository.

## More

Full documentation lives in the repository:
[`README.md`](https://github.com/duyanta123/dsh-git-plugin) (English) ·
[`README.zh-CN.md`](https://github.com/duyanta123/dsh-git-plugin/blob/main/README.zh-CN.md) (中文) ·
[`docs/capability-spec.md`](https://github.com/duyanta123/dsh-git-plugin/blob/main/docs/capability-spec.md)
(interface authority) ·
[`docs/known-limitations.md`](https://github.com/duyanta123/dsh-git-plugin/blob/main/docs/known-limitations.md) ·
[`docs/host-compatibility.md`](https://github.com/duyanta123/dsh-git-plugin/blob/main/docs/host-compatibility.md).

---

## 中文

**dsh（DeepSeek Harness）的 Git 插件** —— dsh 会话里的 Git 面板：看清工作区改动、暂存与提交、与远端同步、
读提交图。

[English](#dsh-gitkit) | 中文

### 这个包是什么

**一个 npm 包，两面。**

| 面 | 入口 | 交付方式 | 内容 |
|---|---|---|---|
| node（宿主插件） | `lib/index.js`（`main`） | `cordis.patch.yml` 的 insert 行（`id: dsh-plugin-git`）——包自带 `dsh.bundle.patch`，`dsh plugin add` 时自动 reconcile 挂载 | `git` 线命名空间上的 `TypertRemoteService`：status / diff / stage / commit / push / pull / fetch / log / refs / blame / stash / worktree / submodule / PR |
| web（client bundle） | `lib/client.js`（`exports["./client"]`） | manifest 的 `dsh.client`（`platform: web`），由宿主编入 `window.__DSH_BOOT__` | 会话 header 的 Git 入口 + 变更审查 tab + 提交图 tab |

生成的 Typert 产物：`exports["./typert"]`（host 面 strict 描述符，由 dsh typert-loader 自动注册）、
`exports["./remote"]`（client 面 codec 贡献）——两者由 `@deepseek-ai/dsh-typert-generator` 生成，
**不要手改**。类型面：`exports["./types"]`、`exports["./errors"]`。

0.5.0 起每个请求自带仓库作用域，因此一个 dsh 会话 = 一个仓库作用域，并发会话之间不共享进程级状态。

### 安装

要求 dsh `>= 0.2.3-alpha.2`（声明在 `engines.dsh`；当前 `0.3.0-rc.2` 线已在 CI 的 verify-install npm 列覆盖）
，以及 `PATH` 上可用的 `git`。

```bash
# npm 安装（0.4.0 起为单包；预发布版本用 dsh-gitkit@next）
dsh plugin --profile <profile> add dsh-gitkit

# 源码安装 —— 先构建，lib/ 不入库
pnpm install --frozen-lockfile && pnpm run build   # 仓库根
dsh plugin --profile <profile> add file:<绝对路径>/dsh-git-plugin/packages/host
```

**装完必须完全重启 dsh 宿主进程，刷新页面不够。** dsh 的 `typert-loader` 对已导入的 Typert manifest 做
进程级缓存，刷新只会换掉浏览器端 bundle。0.4.0 → 0.5.0 若不重启宿主，会得到
`gateway/arguments-invalid: unexpected "gitRepoScopeId"`。请退出后重新 `dsh web`。

安装自检（可选，与发布门禁同一判据）：

```bash
dsh --profile <profile> --dump-config
```

应出现唯一一行 insert——只要下面两行在场即可（部分宿主版本不打印 `# == dsh-gitkit` 层标签，故按行判定）：

```text
  - id: dsh-plugin-git
    name: 'dsh-gitkit'
```

随后打开 dsh web：会话头部出现 Git 入口，右侧是变更 tab 与提交图 tab。

### 配置（可选）

在 profile 层 patch 追加（`id` 必须与 insert 行一致）：

```yaml
- id: dsh-plugin-git
  config:
    workspaceOverride: 'D:/path/to/repo'   # 钉死工作区；默认取当前 session 的 cwd
```

`Config` 共 32 键（超时、diff 预算、监听/轮询间隔、LLM 路由覆盖、agent 工具档位、检查点环容量、自动化
开关）。权威口径唯一归口在
[`docs/capability-spec.md`](https://github.com/duyanta123/dsh-git-plugin/blob/main/docs/capability-spec.md)
§1.0.2。

### 从旧双包形态迁移

0.3.0 及更早通过 **`file:`** 安装过的 profile 里有两个条目（`dsh-gitkit-bundle` + `dsh-gitkit-ui`），
先删掉旧的：`dsh plugin --profile <profile> remove dsh-gitkit-bundle`。

- `dsh-gitkit-bundle` **从未发布到 npm**（registry 404，2026-12-17 实测），npm 形态的 profile 没有东西要删。
- `dsh-gitkit-ui` **已在 registry 弃用**。旧版本仍可安装，且不会下架。

### 许可与出处

Apache-2.0（[`LICENSE`](LICENSE)）。作为参考或改编使用的第三方材料按级别登记在
[`NOTICE.md`](NOTICE.md) §2 与
[`PORTING.md`](https://github.com/duyanta123/dsh-git-plugin/blob/main/PORTING.md)，全文见
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。本仓库不含 GitLens `packages/plus/**`、
mhutchie/vscode-git-graph、gitamine（GPL-3.0）的代码。

### 更多

完整文档在仓库：[`README.md`](https://github.com/duyanta123/dsh-git-plugin)（英文门面）·
[`README.zh-CN.md`](https://github.com/duyanta123/dsh-git-plugin/blob/main/README.zh-CN.md)（中文门面）·
[`docs/capability-spec.md`](https://github.com/duyanta123/dsh-git-plugin/blob/main/docs/capability-spec.md)
（接口权威）·
[`docs/known-limitations.md`](https://github.com/duyanta123/dsh-git-plugin/blob/main/docs/known-limitations.md)
（已知限制）·
[`docs/host-compatibility.md`](https://github.com/duyanta123/dsh-git-plugin/blob/main/docs/host-compatibility.md)
（兼容性口径）。
