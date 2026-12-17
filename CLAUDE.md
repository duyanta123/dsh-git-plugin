# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

`dsh-git-plugin` is a pnpm-workspace monorepo implementing a Git plugin for DeepSeek Harness (dsh). v1 covers workspace change awareness, stage/unstage/discard, commit (including AI-generated messages), push/pull/fetch, and a commit graph.

| Path | npm name | Role |
|---|---|---|
| `packages/host` | `dsh-gitkit` | **The single published package (two faces).** Node face: Cordis plugin, a `TypertRemoteService` exposed on wire namespace `git` with 56 `@Remote` methods (50 take the `gitRepoScope` lookup as first parameter, 6 are exempt). Web face (`src/client`, delivered through `exports["./client"]` + `dsh.client`): client bundle with header entry, Changes tab, Commit-graph tab. |
| `packages/typert-protocol` | `@deepseek-ai/dsh-typert-protocol` | Unmodified vendored npm copy (0.2.2-alpha.2), build-time/type-plane only. |

Single `file:` install entry: `dsh plugin --profile <p> add file:<repo>/packages/host` — the package carries its own `dsh.bundle`, so no shim package is needed. The former `packages/client-ui` (`dsh-gitkit-ui`) and `git-bundle` (`dsh-gitkit-bundle`) were retired by the 2026-11-23 single-package merge; `scripts/build-client.mjs` fails the build if either directory reappears.

Two scope constraints shape the code: since 0.5.0 every request carries its own `GitRepoScope` (one session = one repository scope; several sessions may coexist and never share process-level state — reads, writes and the status stream all resolve through `scope.ts`); dsh exposes no event broadcast to out-of-tree plugins, so host→client updates use a `followStatus` typert stream plus write-invalidation rather than events.

The authoritative interface spec is committed in-repo at `docs/capability-spec.md` (also `docs/feature-checklist.md`, `docs/host-capability-map.md`, `docs/ported-sources/SOURCES.md`). The dsh source tree is read-only reference at `D:\DeepSeekHarness` (override with `DSH_TREE`); never write into it.

## Commands

Run from the repository root. From the **parent** directory, prefix every command with `--dir dsh-git-plugin` (e.g. `pnpm --dir dsh-git-plugin test`); without it pnpm cannot see this workspace.

```bash
pnpm install                 # workspace install
pnpm run typecheck           # build:host (typert generation) then tsc for root/host/client
pnpm run build               # host bundle + typert artifacts + client bundle + single-package release-surface checks
pnpm test                    # vitest run (78 spec files = 33 host + 43 client + 2 root; 1397 cases — re-measured 2026-12-16; was 77 files / 1388 cases on 2026-12-15, 73 / 1303 at first 0.5.0 measurement, 71 / 1147 after the 2026-11-23 single-package merge, 65 / 1042 at v0.3.0)
pnpm exec vitest run packages/host/tests/status.spec.ts   # one file
pnpm exec vitest run -t "substring of test name"          # one test by name
pnpm run check:locale        # zh/en key+placeholder parity and no bare JSX strings
pnpm run verify:load         # full integration against a real dsh host (builds first)
pnpm run verify:install      # clean-profile install smoke, two phases (working-copy + clean clone; does NOT build the working copy — run build first)
```

`typecheck` runs `build:host` first on purpose: typert generation produces descriptor artifacts that the later `tsc` runs and tests consume.

Both workflows run the same gate on `windows-latest`: `.github/workflows/ci.yml` (every push/PR) and `release.yml` run `pnpm install --frozen-lockfile` → `typecheck` → `check:locale` → `test` → `build` → verify install matrix (npm column: `node scripts/verify-install.mjs` run twice with `DSH_SPEC=@deepseek-ai/dsh@0.2.3-alpha.2` and `@deepseek-ai/dsh@0.3.0-rc.2`; no `DSH_VERIFY_ALLOW_SKIP`, so an npm-column failure or skip exits non-zero and fails the step. A `DSH_SPEC` below the declared `engines.dsh` floor is **not installed and not booted** — the run records `SKIPPED-ENGINES-FLOOR` and exits 0, which is never a pass. CI sets `DSH_VERIFY_INSTALL_SKIP_CLONE=1` — the clean-clone phase stays a local release-gate concern).

Toolchain recorded in `docs/verification-log.md` §1: Node 22.21.0, pnpm 11.8.0, git 2.55.0.windows.2. The plugin declares `engines.dsh >= 0.2.3-alpha.2` — the dsh version against which the 0.5.0 consumed API surface (including the typert lookup parameter face) has been compared symbol-by-symbol at source level (`D:\DeepSeekHarness` HEAD `4b399c3` = tag `dsh-v0.2.3-alpha.2`), plus the S1 lookup spike; `0.2.3-alpha.2` is published on npm, so CI's npm column pins it (together with the current `0.3.0-rc.2` line). peerDependencies are aligned additively (`^0.2.1-rc.5 || ^0.2.2-alpha.2 || ^0.2.3-alpha.2 || ^0.3.0-rc.2`, cordis adds `~4.2.0-alpha.1`) because engines is the real gate for engines-first hosts; devDeps stay at 0.2.2-alpha.2 (the generator already understands lookups). The on-host load and install tests are pre-release gates, re-run per release — results are back-filled in `docs/verification-log.md` §5 (the `README.md` §5 / `README.zh-CN.md` §5 Evidence section carries only the summary). Two-generation host semantics: engines-first hosts (the 0.2.1 line onward) decide on `engines.dsh` alone (`includePrerelease:true`), peerDependencies not consulted; peer-only hosts (≤0.2.0.x) ignore engines and evaluate peerDependencies. First-hand evidence for the peer-only generation covers only the `dsh-v0.2.0-rc.1`/`dsh-v0.2.0-rc.2` tags and the 0.1.7-rc.2 CLI; the remaining 0.2.0.x versions are inferred, not verified.

### Release and publishing

- Two manifests must stay on one version: root `package.json` and `packages/host/package.json`. `scripts/build-client.mjs` fail-closed asserts they are equal **and** that the root `description` and `README.md` anchor the same `v<version>`, plus the whole single-package release surface: package name == bundle id == `dsh-gitkit`, the `exports["./typert"]` / `["./remote"]` / `["./client"]` shapes, `dsh.bundle.patch` + `dsh.client` (`platform: web`, `inject` without the package itself), exactly one insert row in `cordis.patch.yml`, the `files` list, the license trio, and that the retired `packages/client-ui` / `git-bundle` directories are absent (it runs inside `pnpm run build`, so the push-CI build gate enforces it); `release.yml` asserts tag (`v` stripped) == root == package. Bump both plus the description/README anchor before tagging or the gate fails. The anchor reads **`README.md` only** — the Chinese mirror `README.zh-CN.md` is not gated (and not in the `files` list), so its `v<version>` and section parity are a manual two-language obligation.
- Pushing a `v*` tag runs `.github/workflows/release.yml`, which publishes **only** `dsh-gitkit` via `pnpm --filter dsh-gitkit publish --no-git-checks --tag <dist-tag>`, where the dist-tag is `next` for prerelease versions (any `-` in the version) and `latest` for stable ones — the merged single-package line starts at 0.4.0, and only its stable release takes over `latest` from the two-package 0.3.0. `dsh-gitkit-ui` is no longer published; deprecate it only after the stable 0.4.0 release is verified (`npm deprecate "dsh-gitkit-ui@*" …`), never during the rc stage (until 0.4.0 takes over `latest`, a `latest` install still needs the two-package line), and never unpublish old versions (existing profiles may still reinstall them). Do not switch to a bare `pnpm -r publish`: the vendored `@deepseek-ai/dsh-typert-protocol` would be published too.
- `workflow_dispatch` is the manual re-publish channel and is **fail-closed anchored to the tagged release**: a gate step asserts root/package manifest versions are equal, that tag `v<version>` exists, and that it resolves exactly to the checkout `GITHUB_SHA` — otherwise it throws and Publish never executes (the npm 0.1.1 vs tag v0.1.1 content-mismatch lesson). Requires the `NPM_TOKEN` repository secret.
- After Publish, `scripts/verify-release-tarball.mjs` (detective layer) compares the just-published registry tarball byte-for-byte against a repack of the current checkout — the tag channel checks out the tag and the dispatch channel is anchored to the same commit, so "repack of this checkout" ≡ "repack of a tag checkout". Any mismatch exits 1: compare the stderr diff list manually instead of rerunning (a rerun hits the same-version republish rejection in Publish).
- The published package declares no lifecycle build scripts (`prepack`/`prepare`) — the release workflow's explicit Build step runs before publish, and a local `pnpm pack` packs whatever `lib/` is on disk (run `pnpm run build` first or the pack embeds stale artifacts — the v0.3.0 detective lesson). Local installs go straight to `file:<repo>/packages/host`; there is no shim package.

## Architecture

### RPC pipeline (host → client)

1. `packages/host/src/index.ts` defines `GitService extends TypertRemoteService`, calls `super(ctx, 'git')` with a **string literal** service key (a typert-generator contract), declares `static inject = ['subprocess']`, `static Config` (schemastery), and the `@Remote` methods.
2. `pnpm run build:host` runs tsdown with `typertPlugin({mode:'workspace', faces:['host']})`. The `faces` pin matters: the manifest now carries `dsh.client`, so the analyzer registers the package for **both** faces and would otherwise demand a root `tsconfig.client.json` (`analyzer.ts` reads it whenever the client face has registrations); the client half has no Typert surface, so host-only reproduces the pre-merge behavior and leaves the generated artifacts byte-identical. The generator writes `lib/typert.host.js/.d.ts` (strict descriptors, auto-registered by the host's typert-loader through `exports["./typert"]`) and `lib/typert.remote-client.js/.d.ts` (client codec contribution through `exports["./remote"]`). **Never hand-edit these files.**
3. The client imports the generated contribution (`import gitRemote from 'dsh-gitkit/remote'`), mounts it with `ctx.remote.$mount(gitRemote)` in `packages/host/src/client/remote/mount.ts`, and wraps the namespace in `createGitRpcClient`, which folds carrier failures into `gateway/service-unavailable`.
4. Stores consume that RPC face; components consume stores through slot `inject` objects.

Three method lists must stay identical: host `REMOTE_METHODS`, the generated descriptor's `methods` keys, and client `GIT_NAMESPACE_METHODS` / `GitRpcFace` / `GitNamespaceFace`. Since 0.5.0, 50 of the 56 methods take `gitRepoScope` as their first parameter (a typert lookup: parameter `gitRepoScope`, wire `gitRepoScopeId`, `hostTypeSymbol` `dsh-gitkit/types#GitRepoScope`, `wireTypeSymbol` `dsh-gitkit/types#GitRepoScopeId`); six are exempt because they never touch a repository — `ping`, `agentToolsStatus`, `auditLog`, `automationStatus`, `checkpointList`, `checkpointDiff`. `identity`/`diff` rename their second parameter to `identityScope`/`diffScope`. `packages/host/tests/client/loader-composition.spec.ts` fails if they drift (it also asserts the single-package identity: bundle id `dsh-gitkit`, no retired identity in the client source tree or in the build script outside its guard constants).

`followStatus` is `@Remote({mode:'stream'})` and returns `RemoteStream<GitStatusFrame, GitFollowCommand>` directly — not a Promise; the generator only accepts Iterable/AsyncIterable/RemoteStream as the direct return type. Its first parameter is the `gitRepoScope` lookup; the stream is sharded by sessionId and re-resolves the scope on every frame (`scope.ts`), so a worktree change is followed without reopening the stream.

`ping` returns `protocolVersion` (from `types.ts`, `GIT_PROTOCOL_VERSION = 1`). `createGitRpcClient` (`client/remote/mount.ts`) checks `ping` after any gateway lookup-shape failure; when the running host still serves an older descriptor (or lacks the marker), the failure is rewritten to the client-only code `client/host-outdated` → `refresh.hostOutdated` (restart DSH). DSH's `typert-loader` caches imported manifests for the lifetime of the host process, so a plugin update that changes wire descriptors requires a host restart; a page refresh only replaces the browser bundle. The four gateway lookup codes keep `refresh.hint`, whose copy now says refresh first and fully restart DSH if it persists.

### Host internals

- **Four `GitRunner` instances** (`git-runner.ts`): `readonly`, `write`, `commit`, `network` — two prefix sets across three timeout tiers (`readonly`/`write` share `fastTimeoutMs`). All instances get `-c safe.bareRepository=explicit`; read-only additionally gets `--no-optional-locks -c core.hooksPath=/dev/null -c core.fsmonitor=false`. Write/commit/network keep user hooks and normal locks. Timeouts: `fastTimeoutMs` (readonly/write), `commitTimeoutMs`, `networkTimeoutMs`. Every spawn uses a scrubbed env (`GIT_TERMINAL_PROMPT=0`, `GIT_LITERAL_PATHSPECS=1`, `LC_ALL=C`, inherited repo/config selectors tombstoned).
- **Engines**, one per concern: `scope.ts` (ScopeResolver: `Config.workspaceOverride` → live `workingDirectory` → `header.cwd` → archived persistence + projection cache → tool-path `allowParent` walk → `git/scope-unavailable`; failures are never cached and never fall back to another session), `workspace.ts` (session/event type projections + `eligibleSessionCwd` only — the resolver class was retired in 0.5.0), `status.ts` (porcelain v2 + concurrent numstat, 1.5 s cache, in-flight dedupe), `status-parser.ts` (v2 parser + v1 fallback + numstat), `diff.ts` (worktree/staged, per-file and total patch budgets), `mutations.ts` (stage/unstage/discard with guards), `commit.ts` (identity → nothing-staged → message → hook classification), `remote-ops.ts` (upstream tri-state, diverged prechecks, stderr classifier), `refs-admin.ts` (branch/tag/remote/worktree admin: existence precheck → mutation → invalidate; force actions double-gated by `acknowledged` — all parsers self-written), `message-gen.ts` (staged diff → trim → LLM route → validate), `graph.ts` (log pagination with `limit+1` over-fetch, refs, commit detail).
- **`watcher.ts`** watches `.git/index`, `.git/HEAD`, and the repo root at depth 0, debounces 150 ms, and falls back to `pollIntervalMs` (default 60 s). It emits R1 initial / R2 change-only / R3 mutation / R4 poll / R5 manual / R6 degraded frames and refcounts subscriptions. Nested-directory edits can only be seen by the poll.
- **Errors** are domain codes `git/<kebab>` carried by `RemoteError`. `error-codes.ts` augments `RemoteErrorDetailsMap` so each code's `details` is typed. stderr is always passed through `sanitizeStderr` before it reaches details, logs, or the wire. Exit codes are results unless `assertGitOk` says otherwise; truncated stdout is an error, never silently parsed.
- **Logging**: reads at `debug`, writes at `info`, failures at `warn` with the code. Never log commit message bodies or file contents.

### Client internals

`packages/host/src/client/index.ts` `apply(ctx)`:

- registers the `git` locale namespace and binds `t`;
- creates the session pool (`session-pool.ts`: per-session status source + 6 stores + 4 action faces, acquire/release by sessionId) and the root-scope `graphIntent` store, all cleaned up via `ctx.effect` and reset on `connection/reset`;
- mounts `remote.git` — deliberately **not** listed in `inject`, because the namespace only exists after this `apply` mounts it; declaring it would deadlock the fiber;
- registers two right-side tab definitions and keyed tab bodies (`sidebar.right.pane.tab`): changes (`dsh-plugin.git.changes`, `keepMounted:false`) and graph (`dsh-plugin.git.graph`, `keepMounted:true`);
- registers the header button at `conversation.session.header.utilities` with `order: -10`.

Data stores live in session-pool entries (generation/reset semantics; `connection/reset` resets every entry in place, dispose happens when the last holder releases it); tab UI state uses per-slot stores. Inject faces carry only cache-safe stable objects (pool accessor, root intent store, navigation closures) — never store instances, because slot inject results are cached per (entry × session binding). Status is stream-driven: each entry opens its own session-sharded `followStatus` stream and drops stale-generation and unchanged-signature frames. Tab addresses are session-domain (`addresses.ts`); the old static graph address stays readable for one version.

0.5.0 iteration: when a status error exists without a snapshot, `ChangesViewModel.checking` is false and `hasSnapshot` gates write entries (commit/stash/conflict actions; changes-tab shows `changes.statusError` instead of a permanent loader). The changes tab has a manual refresh button; `apply` also installs a debounced focus/visibility refresh (`focus-refresh.ts` → `SessionPool.refreshAll()`) that sends R5 manual refreshes to pooled sessions. The header shows `header.hostOutdated` for `client/host-outdated`.

The client bundle is not built by tsdown. `scripts/build-client.mjs` uses rolldown to produce CJS, then wraps it in `window.__ModuleLoader__.load({id, factory})`. React and the dsh client packages are externals resolved through the injected `require`; the externals list mirrors the dsh baseline and must include anything the browser already provides. Stylesheets (`packages/host/src/client/styles/git.css`, the sole entry, plus any `.css`/`.module.css` import) are compiled by lightningcss in the same build and inlined as a `style` injector tagged `data-plugin-css` — the client-modules protocol serves a single JS file, so the bundle must carry its own styles; `git.css` may only reference host design tokens (`--dsw-alias-*`/`--dsw-static-*`/`--dsw-font-*`/`--dsw-radius-*`), never hardcoded colors.

### Build outputs

`lib/` is git-ignored globally. `packages/host/lib/` (host bundle, typert artifacts, `lib/client.js`, `lib/client/*.d.ts`) is a build product; `packages/typert-protocol/lib` is a vendored input, not a build product — do not delete it. If the vendored package is ever committed, it needs `git add -f` for `lib/`.

`pnpm run build` = `build:host` + `build:client`. `scripts/build-client.mjs` emits the wrapped CJS bundle, then performs the single-package release-surface check (see Release and publishing). It also fails when `lib/typert.remote-client.js` is missing or older than `src/index.ts`: the generated remote codec is **inlined** into the bundle (`dsh-gitkit/remote` is not an external — rolldown resolves it through the package's own `exports`), so `build:client` depends on `build:host` and must never pack a stale codec. Two `tsc` passes after rolldown produce the node entry declarations (`tsconfig.build.json`) and the `lib/client/*.d.ts` tree (`tsconfig.build.client.json`) that `exports["./client"].types` points at.

`pnpm-workspace.yaml` pins `vite` 8.2.2 / `rolldown` 1.2.7 (matching the dsh tree's lockfile) to reuse the shared pnpm store; changing them can trigger native-binding downloads or version skew with dsh.

## Cross-cutting contracts

- **Wire types** (`packages/host/src/types.ts`): only null/string/boolean/finite number/plain objects/arrays cross the RPC boundary. No `Map`/`Set` in outputs, `Date` only as ISO strings, optional inputs omitted rather than passed as `undefined`. The strict codec drops fields not declared in the type.
- **Error catalog**: `git/no-repository`, `identity-missing`, `nothing-staged`, `empty-message`, `no-upstream`, `no-remote`, `diverged`, `push-rejected`, `auth-failed`, `pull-diverged`, `timeout`, `git-error`, `llm-route-unresolved`, `llm-failed`, `session-workspace-unresolved`, `no-paths`, `bad-request`, `hook-failed`, `no-branch`, `dirty-worktree`, `choose-remote`, `branch-exists`, `tag-exists`, `branch-not-found`, `tag-not-found`, `branch-not-merged`, `worktree-failed`, `blame-oversized`, `merge-conflict`, `unknown-revision`, `operation-in-progress`, `stage-patch-failed`, `stash-not-found`, `commit-blocked`, `init-failed`, `pr-tool-missing`, `pr-create-failed`, `checkpoint-unavailable`, `scope-required`, `scope-unavailable`. Clients switch on `code`, never `instanceof`.
- **Locale**: `packages/host/src/client/locales.ts` must stay import-free (the checker evaluates it directly). `gitZh` is the key authority; every key and `{placeholder}` must exist in both `gitZh` and `gitEn`; JSX may not contain bare user-visible strings. `pnpm run check:locale` plus `packages/host/tests/client/locales.spec.ts` enforce this.
- **Manifest** (single package, both faces): `exports` must expose `./typert`, `./remote` and `./client` with the exact shapes; `files` must include `lib/index.js`, `lib/types.js`, `lib/*.d.ts`, the typert artifacts incl. `lib/typert.remote-client.d.ts.map`, `lib/client.js`, `lib/client/**/*.d.ts`, `locale`, `cordis.patch.yml`, `README.md`, and the license trio (the `lib/*.d.ts` glob covers per-module declarations — dropping it produces type-less tarballs). `dsh.bundle.patch` is `./cordis.patch.yml`; `dsh.client.platform` is `web`; `dsh.client.inject` lists the dsh client packages/slots the web half consumes and must **not** contain `dsh-gitkit` itself (a self-edge in the boot graph — the old two-package `inject: dsh-gitkit` was a no-op edge because that package had no client face). The patch holds exactly one insert row whose `id`/`name` match the identity. `tests/skeleton.spec.ts` asserts all of this.
- **Typert workspace root**: the generator locates the workspace by finding a directory that contains both `tsconfig.host.json` and `packages/`, then follows `projectReferences`. Do not remove or rename `tsconfig.host.json`, and keep `packages/host` + `packages/typert-protocol` in its references. `pnpm-workspace.yaml` links `@deepseek-ai/dsh-typert-protocol` to `packages/typert-protocol` because the generator only registers packages under the root `packages/`; do not replace that with a registry dependency. The client half is compiled by its own programs (`packages/host/tsconfig.client.json` for type-checking `src/client` + `tests/client`, `tsconfig.build.client.json` for the `lib/client/*.d.ts` emit); `packages/host/tsconfig.json` and `tsconfig.build.json` exclude `src/client` so the host face never pulls React code in.
- **Licensing/porting (hard gate)**: every ported file is registered in `NOTICE.md` §2 and `PORTING.md` with an A/B/C tier. A-tier (code copied/adapted) files need the `/*! Ported from repo@commit … License … Modifications … SPDX … */` header; B/C tiers need an in-file note or a PORTING.md row. Forbidden sources — GitLens `packages/plus/**`, mhutchie/vscode-git-graph, gitamine (GPL-3.0) — must not appear in code. `tests/licenses.spec.ts` enforces existence, provenance, headers, banned identifiers, and the release files.
- **Release docs**: `LICENSE` and `NOTICE.md` must be byte-identical across root and `packages/host`; `THIRD_PARTY_NOTICES.md` must be identical in both. Edit one, copy to the other, or the test fails.

## Tests and verification

- `vitest.config.ts` includes `packages/*/tests/**/*.spec.ts` and `tests/**/*.spec.ts` — 78 files total (33 host specs + 43 client specs under `packages/host/tests`, 2 root compliance guards); the case count is **1397** — re-measured 2026-12-16 (previous: 1388 on 2026-12-15, 1303 at first 0.5.0 measurement, 1147 after the 2026-11-23 single-package merge; 1042 at v0.3.0; the v0.2.0 figure 820 is superseded). It runs the Node environment with `maxWorkers` capped at 6 (`min(6, cores - 1)`; higher counts starve the real-git/timeout assertions) and a pre-transform plugin for TC39 decorators so `@Remote` sources parse.
- Host tests create real temporary git repositories and assert the world by re-reading it (`packages/host/tests/support.ts` provides `scratchRepo`, `git`, a real-spawn `SubprocessFace`, and a chokidar-backed fs face). Client tests use fake RPC faces and view-model assertions.
- `verify:load` covers the deep path (single package installed, real host, RPC round-trips for status/commit/graph/AI negative path). `verify:install` is the release gate and runs **two phases**: `working-copy` (fresh `DSH_HOME`/profile → single `file:` install of `packages/host` → dump-config with the one `dsh-plugin-git` insert row under the `# == dsh-gitkit` layer and no retired rows → web boot → `git/status` ready → served HTML carries the `dsh-gitkit` client entry whose `inject` does not self-reference) and `clean-clone` (`git clone` of this repo at committed HEAD → `pnpm install --frozen-lockfile` + `pnpm run build` inside the clone → the same assertion chain; `DSH_VERIFY_INSTALL_SKIP_CLONE=1` skips it, which CI sets explicitly — the clean-clone phase stays a local release-gate concern). Both scripts take their column from `scripts/verify-target.mjs`: default = dev-tree column (CLI source entry from `DSH_TREE`, strict assertions), `DSH_SPEC=@deepseek-ai/dsh@<ver>` = npm column (npm view probe + temp-prefix install, relaxed assertions with WARN), `DSH_BIN=<pkgRoot>/lib/bin.js` = prebuilt-binary column (setting both → exit 1); exit codes 0=pass / 1=fail / 2=skip (npm column: missing npm-cli.js or failed view/install without `DSH_VERIFY_ALLOW_SKIP=1`; with ALLOW the run exits 0 but the RESULT line reads `outcome=SKIPPED-ALLOWED` — a skip is never recorded as a pass). A `DSH_SPEC` below the declared `engines.dsh` floor short-circuits before any install or boot: `outcome=SKIPPED-ENGINES-FLOOR`, exit 0, never a pass, and `DSH_VERIFY_ALLOW_SKIP` does not apply; a `DSH_SPEC` that pins no exact version (dist-tag / range / no version) cannot be checked against the floor before install and is refused the same way as `outcome=SKIPPED-FLOOR-UNVERIFIED` (exit 0, never a pass); the `DSH_BIN` column runs the same gate on `<pkgRoot>/package.json`'s `version`, while the dev-tree column is deliberately ungated (residual gap: a `DSH_TREE` pointing at an older tree yields no floor evidence), and an unparsable `engines.dsh` floor makes the npm/bin columns fail closed rather than silently disabling the gate. `verify:load` never records an unrun `followStatus` stream/uplink phase as a pass: it reports `outcome=PASS-DEGRADED` with `stream=NOT-RUN` and exits 1 unless `DSH_VERIFY_ALLOW_SKIP=1`. Both create a temporary `DSH_HOME`, kill host process trees, and clean up.

## Environment limits worth remembering

- Nested-directory edits may take up to `pollIntervalMs` (60 s) to appear; top-level files and `.git/index`/`.git/HEAD` are near-real-time.
- `GIT_TERMINAL_PROMPT=0` prevents hangs, but Git Credential Manager may still open a desktop auth window. Without a credential helper the result is `git/auth-failed` with redacted stderr.
- AI commit messages require `llmProvider`/`llmModel` or a captured session route; otherwise `git/llm-route-unresolved` is expected.
- All header menu actions are wired: changes, graph, commit, commit-push, push, pull, fetch (the v1 `sync` placeholder row was replaced by three real rows), plus branch create/switch/delete, tag create/delete, and worktree add/remove dialogs (V2 batch one).
- Submodules are not expanded. Since 0.5.0 the plugin is session-scoped rather than single-session: each request carries its own `GitRepoScope`, and writes are refused when the scope is missing or unresolvable (`git/scope-required` / `git/scope-unavailable`). `autoFetch` still pauses while `workspaceOverride` is empty — its per-session redesign belongs to Phase 3.

## Repository map

```
packages/host/src/        index.ts (service, @Remote, Config, REMOTE_METHODS, gitRepoScope lookup provider)
                          git-runner.ts status.ts status-parser.ts diff.ts workspace.ts scope.ts（0.5.0 会话级作用域）
                          mutations.ts commit.ts remote-ops.ts refs-admin.ts message-gen.ts graph.ts
                          watcher.ts error-codes.ts types.ts
                          blame.ts rev-count.ts time-travel.ts（v2 批次二）
                          staging-patch.ts stash.ts guard-scan.ts diagnostics.ts（v2 批次三）
                          admin-repo.ts submodule.ts audit.ts pr.ts（v2 批次四）
                          conflicts.ts（v3 批次一） merge-rebase.ts（v3 批次二）
                          agent-tools.ts（v3 批次三） session-watch.ts checkpoints.ts（v3 批次四）
                          automation.ts（v3 批次五）
                          repo-root.ts op-guards.ts scan-fresh.ts shared.ts（Phase 1-3 收口共享模块）
packages/host/tests/      support.ts + 33 specs（新增 audit-snapshot.spec.ts）
packages/host/src/client/  index.ts (apply), remote/mount.ts, locales.ts, ui-model.ts,
                          session-pool.ts session-faces.ts addresses.ts error-map.ts focus-refresh.ts（0.5.0 会话池 / 会话域地址 / 错误映射 / 聚焦刷新）,
                          admin-face.ts admin-view-model.ts,
                          blame-view.ts graph-compare.ts graph-search.ts wip-node.ts（v2 批次二）,
                          changes-ops-face.ts stash-view-model.ts（v2 批次三）,
                          init-empty-state.ts pr-face.ts pr-view-model.ts submodule-view-model.ts
                          commands-face.ts（v2 批次四）,
                          conflict-view-model.ts（v3 批次一）, checkpoint-view.ts（v3 批次四）,
                          store/*（含 task-gate.ts）, components/*（含 GitInitCard/GitStashPanel/GitConflictBar/GitCrlfBar/GitDiffArea/branch-action-shell）, hooks/*, rpc-error.ts, graph/*, diff/*, redaction/*（原 m13/*，收尾更名）
packages/host/tests/client/ 43 client specs
scripts/                  build-client.mjs (bundle + single-package release-surface check) check-locale.mjs
                          verify-load.mjs verify-install.mjs verify-target.mjs verify-release-tarball.mjs
                          verify-rpc.mjs（verify 系公共助手单源） hooks/post-typecheck.mjs（编辑后窄口径 tsc 钩子）
tests/                    skeleton.spec.ts licenses.spec.ts
docs/                     capability-spec.md feature-checklist.md host-capability-map.md
                          ported-sources/SOURCES.md
                          dsh-gitkit-会话级改造计划-v3.md（0.5.0 设计权威） dsh-gitkit-会话级改造-workflow.yaml（提交序列与验收）
.github/workflows/        ci.yml (push/PR gate) release.yml (tag/manual npm publish)
```
