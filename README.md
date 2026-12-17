# dsh-gitkit

Git plugin for **dsh (DeepSeek Harness)** — a Git panel inside a dsh session: see what changed,
stage and commit, sync with a remote, and read the commit graph. This repository is `dsh-git-plugin`;
the published package is the single npm package **`dsh-gitkit`** (host service + web UI in one package).

English | [中文](README.zh-CN.md)

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![npm version](https://img.shields.io/npm/v/dsh-gitkit.svg)](https://www.npmjs.com/package/dsh-gitkit)
[![CI](https://github.com/duyanta123/dsh-git-plugin/actions/workflows/ci.yml/badge.svg)](https://github.com/duyanta123/dsh-git-plugin/actions/workflows/ci.yml)
![dsh engines](https://img.shields.io/badge/dsh-%3E%3D0.2.3--alpha.2-informational)

Code version **v0.5.0** (session-scoped: every request carries its own `GitRepoScope`; includes
everything from v0.2.0 / v0.3.0 / v0.4.0).
**Published face = npm `dsh-gitkit@0.5.0` = tag `v0.5.0` = commit `92ec268`.** Anything marked
**〔main, unreleased〕** below exists only on `main` and is **not** in the released 0.5.0 — see the
`[Unreleased]` section of `CHANGELOG.md`.

**Docs**: [`CHANGELOG.md`](CHANGELOG.md) · [`CONTRIBUTING.md`](CONTRIBUTING.md) ·
[`SECURITY.md`](SECURITY.md) · [`docs/capability-spec.md`](docs/capability-spec.md) ·
[`docs/verification-log.md`](docs/verification-log.md) ·
[`docs/host-compatibility.md`](docs/host-compatibility.md) ·
[`docs/known-limitations.md`](docs/known-limitations.md) — the `docs/` ledgers are Chinese.

---

![The dsh Git panel: a session header entry with a change-count badge and the branch name, a Git changes tab grouped into Staged / Changes / Untracked, a per-file diff, a commit composer with Commit, Generate with AI and Commit & Push, and a commit graph with branch lanes](docs/assets/git-panel-overview.png)

*Illustrative mock-up, not a screenshot of a running build.* The panel labels are the strings the UI
actually renders; the file list, the +/− counts and the diff body are invented for the drawing.

## 1. What you get

Labels below are the strings the UI actually renders (`packages/host/src/client/locales.ts`).

**See what changed**
- The session header shows a Git entry with a change count badge (`{count} changes`) and the current
  branch; it also reads `HEAD detached at {oid}` and `Empty repository (no commits yet)`.
- The `Git changes` tab groups the worktree as `Staged` / `Changes` / `Untracked` / `Conflicts`, with
  `Submodule` and `Binary` markers, ahead/behind counts, rename detection and non-ASCII paths.
  A clean worktree says `Working tree clean — no changes.`
- Per-file diff, worktree or staged side. Oversized diffs are flagged rather than shipped whole
  (`The diff of this file exceeds the size limit and was not loaded.`) and long patches are truncated
  with a visible notice; `git/blame-oversized` is the one real "oversized" **error code**.
- Auto-refresh: fs watch on `.git/index` and `.git/HEAD` with 150 ms debounce, write-time invalidation,
  plus a ≤60 s fallback poll. 〔main, unreleased〕 a manual `Refresh` button in the panel and a debounced
  refresh when the window regains focus or visibility.

**Stage and undo**
- `Stage` / `Unstage` / `Discard` per file, plus hunk-level and line-level staging assembled into a patch
  client-side and applied with `git apply --cached`. Discarding an unmerged path is refused up front with
  `git/bad-request` (reason `not-discardable`) instead of being silently destructive, and an unborn
  repository falls back to `git rm --cached` for unstaging.

**Commit**
- `Commit` dialog: message editor (`Commit message (Conventional Commits recommended)`), staged file count,
  amend with an explicit "rewrites published history" warning, `Skip hooks (--no-verify)`, attribution
  trailers, and the commit command output (hook stdout/stderr tail) folded into the panel.
- `Generate with AI` builds a message from the staged diff through the dsh LLM route.
- `Commit & Push` in one step.
- `Commit guardrails` runs before every commit: secret patterns are a hard block that cannot be exempted;
  `.env` files, large files, build artifacts and mixed line endings can be exempted per class.

**Sync**
- `Push` (with first-time `--set-upstream`), `Pull`, `Fetch` from the header menu; diverged and
  non-fast-forward cases are refused with a readable reason before anything runs; force push needs a
  danger checkbox in the UI and an `acknowledged` flag on the host.
- Multiple remotes are chosen in the push dialog; a background fetch keeps ahead/behind fresh
  (`autoFetchIntervalMs`, default 5 minutes).

**Commit graph**
- The `Commit graph` tab: lane layout computed in-process, SVG rendering, virtualized rows,
  paginated loading (`Load more commits`), commit detail with numstat and per-file patch,
  branch/tag decorations, message/author/path filters, branch compare, file history, and a synthetic
  `Uncommitted changes` node.

There are 9 more capability groups, not detailed here: branches · tags · worktrees, the history face
(blame, search, compare), the commit-chain guardrails, onboarding and pull-request integration,
conflict resolution, merge/rebase, the agent tool face, checkpoints & attribution, and automation.
`docs/capability-spec.md` is the authoritative description of that surface.

## 2. Install

Requirements: dsh ≥ 0.2.3-alpha.2 (see the compatibility note below) and `git` on `PATH`
(this release was measured on git 2.55.0.windows.2).

**1. From npm** (recommended; a registry dependency pins a version, not a directory):

```bash
dsh plugin --profile <profile> add dsh-gitkit
```

`latest` is `0.5.0`. The package carries its own `dsh.bundle`, so `dsh plugin` reconcile mounts the
service patch automatically — no manual insert row, and no second package for the web half.

**2. Restart the DSH host — a page reload is not enough.** DSH's `typert-loader` caches imported
Typert manifests for the lifetime of the host process. 0.4.0 → 0.5.0 changed the first wire parameter of
50 methods to `gitRepoScopeId`; a new client against an unrestarted host gets
`gateway/arguments-invalid: unexpected "gitRepoScopeId"`. Quit and start `dsh web` again.
〔main, unreleased〕 the RPC layer detects this mismatch via `ping.protocolVersion` and shows
`client/host-outdated`; on the released 0.5.0 you only have the manual rule above.

**3. Migrate an old profile.** Profiles that installed the former two-package line through `file:`
(`dsh-gitkit-bundle` + `dsh-gitkit-ui`) should remove the old entry first:
`dsh plugin --profile <profile> remove dsh-gitkit-bundle`, then install. `dsh-gitkit-bundle` was
**never published to npm** (registry 404, measured 2026-12-17), so npm-based profiles have nothing to
remove. `dsh-gitkit-ui` is deprecated on the registry already — old versions stay installable and are
not unpublished.

**4. From source** (`file:`). A fresh clone must be built first, because `lib/` is not committed:

```bash
pnpm install --frozen-lockfile && pnpm run build   # repository root
dsh plugin --profile <profile> add file:<absolute-path>/dsh-git-plugin/packages/host
```

> **Warning — `file:` pins an absolute path into the profile.** dsh writes the spec verbatim into the
> profile's `package.json` and `pnpm-lock.yaml`, and pnpm re-resolves those dependencies on every
> package operation in that profile. If the source directory moves, is renamed or deleted, **every**
> package operation in the profile fails — including uninstalling this plugin. Either remove the plugin
> before moving the directory, or repair by hand (delete the `dsh-gitkit` entry, delete the profile's
> `pnpm-lock.yaml`, run `pnpm install` in the profile directory), or use the npm form above.

**5. Verify the install** (same criterion as the release gate, optional):

```bash
dsh --profile <profile> --dump-config
```

Expect one insert row — the assertion is that these lines appear anywhere in the output, not that a
layer label is present (some host versions do not emit the `# == dsh-gitkit` layer comment):

```text
  - id: dsh-plugin-git
    name: 'dsh-gitkit'
```

Then open dsh web: the Git entry appears in the session header, with the changes tab and the graph tab.
Default workspace = the current session's cwd; `workspaceOverride` pins it (see §3).

**Compatibility in three lines.** The declared floor is `engines.dsh >= 0.2.3-alpha.2` because the 0.5.0
wire face adds the typert lookup parameter, which was only compared symbol-by-symbol against the
0.2.3-alpha.2 line. Hosts from 0.2.1 on decide by `engines.dsh` alone; hosts ≤ 0.2.0.x ignore `engines`
and evaluate peerDependencies instead. On a host below the floor the host half is refused while the UI
half still loads — the tell is "the Git entry is there, the status stays `Git…`, every git/\* RPC fails".
Full ledger, including the exemption path and its risks: [`docs/host-compatibility.md`](docs/host-compatibility.md).

## 3. Configure

All runtime configuration lives on the host service `Config` (schemastery), set through a profile-level
patch. The three settings that change day-to-day behaviour:

```yaml
- id: dsh-plugin-git
  config:
    workspaceOverride: 'D:/path/to/repo'   # pin the workspace; ignores session cwd
    autoFetchIntervalMs: 300000            # background fetch interval; 0 = off, default 5 min
    guardLargeFileBytes: 1048576           # commit guardrail: per-file staged size threshold
```

`guardBuildPatterns` and `guardSecretPatterns` extend the guardrail tables (the secret class stays a
hard block). The `Config` face has 32 keys in total — timeouts, diff budgets, watch/poll intervals, LLM
route overrides, agent tool tier, checkpoint ring size and the automation switches — and
[`docs/capability-spec.md`](docs/capability-spec.md) §1.0.2 is the single authority for them.

## 4. Limits & non-goals

The full ledger (18 entries, measured 2026-12-17) is [`docs/known-limitations.md`](docs/known-limitations.md).
What users hit first:

- **Nested-directory edits take up to 60 s to show.** The host watches the repository root at depth 0,
  so edits below it produce no fs event and only the fallback poll (`pollIntervalMs`, default 60 000)
  sees them. Top-level files and `.git/index`/`.git/HEAD` are near-real-time, and writes invalidate
  immediately. 〔main, unreleased〕 the manual `Refresh` button and the focus/visibility refresh narrow
  this without changing host poll cost.
- **A credential window may appear.** Network commands set `GIT_TERMINAL_PROMPT=0`, so nothing hangs on
  stdin, but Git Credential Manager can open a GUI prompt on the first push/pull/fetch of a private
  remote — complete it and retry. Pull-request features need the GitHub CLI (`gh`); missing or
  unauthenticated `gh` degrades to `git/pr-tool-missing`.
- **AI commit messages need an LLM route.** Without `llmProvider`/`llmModel` (and no captured session
  model), `git/generateCommitMessage` returns `git/llm-route-unresolved`. PR description generation
  shares the same route and the same limit.
- **There is no event broadcast to out-of-tree plugins.** Updates travel on the `followStatus` stream
  plus write-time invalidation — a design constraint of the host, not a shortcut.
- **merge/rebase demand a clean worktree.** All four groups (staged/unstaged/untracked/conflicted) must
  be empty, which is *stricter* than git itself; refuse-with-`git/dirty-worktree` is expected and the
  stash panel is the escape hatch.
- **The agent tool face is off by default** (`agentTools: off`), and history-rewriting operations are
  excluded from its allow-list. The optional shell-git guard is a guiding rail, not a security boundary.
- **Auto-commit rolls back the whole index when a secret is found.** The hard block runs `git reset`, so
  files you staged by hand go back to unstaged (worktree content is untouched). Use
  `autoCommitMode: off` where that matters.
- **The ≤1 s change-to-frame target was not met.** Measured ≈1.81 s on Windows; the cost is the platform's
  per-spawn subprocess overhead (≈0.75 s), deferred to Phase 3. See §5.

Not on the roadmap: arbitrary git command passthrough, a host-terminal, history-rewriting automation,
or credential handling of our own.

## 5. Evidence

- Release gates: `typecheck` → `check:locale` → `test` → `build` → verify-install matrix, on
  `windows-latest`, for every push/PR (`.github/workflows/ci.yml`) and again before every tag publish.
  〔main, unreleased — the published `v0.5.0` workflows run that chain **without** the `check:locale`
  step; measured with `git show v0.5.0:.github/workflows/ci.yml`〕
- Test scale: **78 spec files / 1397 cases 〔main, unreleased〕** — the released tag `v0.5.0` sits at
  **77** spec files. Locale key count: 420 〔main, unreleased〕 vs 416 on the published package.
- CI npm column: floor `@deepseek-ai/dsh@0.2.3-alpha.2` + current line `@deepseek-ai/dsh@0.3.0-rc.2`
  〔main, unreleased — the published workflows run the floor column only〕. Observed: the current-line
  column boots a real host on the runner (load marker + `ping`/`status` round-trips, run `49993565743`),
  while the **floor column has never passed there** — the earlier run only reported green because of a
  skip exit-code bug that `c4f4847` fixed, and after the hardening it still fails (run `50030766748`:
  `npm-timeout`, killed at the full 900 s install budget, `exit 2`). So the floor line is **not**
  CI-verified; its evidence is source-level comparison, the dev-tree load runs and a local npm-form
  install + boot pass on the same node/npm line as the runner (2026-12-17) — which is not the CI column.
  What the hardening did change is the diagnosis: a readable `npm-timeout` plus `EBUSY` signature
  instead of a misleading `npm-unreachable`, and per-column budget knobs (`DSH_NPM_*_TIMEOUT_MS`) with
  npm's own debug-log record lines quoted in the failure title; the floor step now carries a
  1500 s install budget as a **calibration attempt, not a measured conclusion**, and the two columns
  run as parallel `fail-fast: false` jobs, so one column's red no longer cancels the other's evidence
  〔main, unreleased〕.
  Details in [`docs/verification-log.md`](docs/verification-log.md) §5.8 / §5.9.
- Publish anchoring: tag `v<version>` == both manifests == npm version, asserted fail-closed in the build
  gate, with a byte-for-byte tarball comparison after publish.
- Host-side acceptance: the manual regression matrix is **6/9 passed**, A8 not met, A7/A10 not executed —
  recorded as such, never as a pass (detail in [`docs/verification-log.md`](docs/verification-log.md) §6).

Per-run tables (dates, commands, exit codes, served bundle bytes) are in
[`docs/verification-log.md`](docs/verification-log.md).

## 6. Architecture

One published package with two faces. The Node face is a Cordis plugin exposing a `TypertRemoteService`
on the wire namespace `git`: **56 `@Remote` methods**, of which **50 take the `gitRepoScope` lookup as
their first parameter** and **6 never touch a repository** (ping plus the five read-only observation
faces: agent tools, audit log, automation, checkpoint list/diff).
The web face is the client bundle delivered through the package manifest, mounted into the host UI.
The vendored protocol package (`packages/typert-protocol`) is build-time only and is not published.

Command execution goes through four `GitRunner` instances (readonly / write / commit / network) with two
prefix sets and three timeout tiers, a scrubbed environment on every spawn, and byte budgets on output.
Capabilities are split into engines — scope resolution, status snapshot and porcelain parsing, diff
budgeting, stage/unstage/discard mutations, commit sequencing, remote operations, ref administration,
merge/rebase, conflicts, message generation, graph queries, watcher, guard scanning, checkpoints,
automation and the agent tool face. Errors are `RemoteError` with 40 domain codes of the form `git/<name>`
and sanitized stderr in details; clients branch on the code, never on the class. The UI ships zh and en
locales with key parity enforced by a gate.

Method-by-method contracts, wire types, the domain-code catalog and the config face are in
[`docs/capability-spec.md`](docs/capability-spec.md).

## 7. License, versioning & contact

**Apache-2.0** (`Copyright 2026 dsh-git-plugin contributors`, see [`LICENSE`](LICENSE)).
Third-party material used as reference or adapted is attributed by tier in [`NOTICE.md`](NOTICE.md) §2 and
[`PORTING.md`](PORTING.md), with full texts in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md); those
three files must stay byte-identical between the repository root and `packages/host`. No code from
GitLens `packages/plus/**`, mhutchie/vscode-git-graph or gitamine (GPL-3.0) enters this repository —
a compliance spec asserts it.

**Versioning.** A `v*` tag publishes `dsh-gitkit` to npm: pre-release versions go to `next`, stable
versions to `latest`. Old versions are never unpublished, and `dsh-gitkit-ui` is deprecated rather than
removed. The anchor chain (tag == manifests == npm, plus the tarball detective step) is documented in
[`docs/host-compatibility.md`](docs/host-compatibility.md).

### Commercial licensing and contact

The rights Apache-2.0 already grants — use, modification, redistribution, **including commercial use** —
are unaffected; the obligation is to keep the license text and this notice. If you need an alternative
licence to **remove or replace attribution**, to **integrate in a closed-source product**, or for
**priority support or custom development** — or if you just want to tell us how you use it — reach out:

**GitHub [@duyanta123](https://github.com/duyanta123) · 3351868726@qq.com**

Upstream third-party code (see `THIRD_PARTY_NOTICES.md`) stays under its own licence (Apache-2.0 / MIT);
this section neither narrows nor widens those rights.
