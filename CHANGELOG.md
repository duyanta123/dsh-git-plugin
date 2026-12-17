# Changelog

本文件记录 **`dsh-gitkit`**（GitHub 仓库 `dsh-git-plugin` 唯一对外发布的包）的发布历史，以及已在 `main`、尚未随版本发布的变更。

**版本锚定口径**：一次正式发布应当同时满足 —— git tag `v<version>`、根 `package.json` 的 `version`、`packages/host/package.json` 的 `version`、npm 上已发布的 `dsh-gitkit@<version>` 四处同值，且 tag 解析到发布所用的 commit。该断言由 `scripts/build-client.mjs`（push CI 构建门禁）与 `.github/workflows/release.yml`（tag / 手动补发两条路径）执行。锚定机制建立之前有两处历史例外，逐条登记在下文「历史例外」小节，不做粉饰。

**条目依据**：日期取自 `git tag` 与 `npm view dsh-gitkit time`（2026-12-16 实测）；变更内容取自对应区间的 `git log`；测试规模、client bundle 体积、locale 键数等实测数字一律注明其 `docs/verification-log.md` §5 实跑回填表中的日期；未回填的项不写数字。

---

## [Unreleased]

以下变更已在 `main`，**不在** npm 已发布的 `dsh-gitkit@0.5.0` 里 —— 0.5.0 对应 tag `v0.5.0` = commit `92ec268`；`git log --oneline v0.5.0..HEAD` 是权威提交清单（本节前四条来自 `11be0c8`、`f7b5e7d`、`bdbced2`、`e26a17f`，其后是 2026-12-17 门面重构轮的提交）。发布下一版时，把本节改写成对应版本号小节。

来源：`git show --stat 11be0c8`、`git show --stat bdbced2`、`git show --stat e26a17f`、`git show --stat f7b5e7d` 与源码核对（2026-12-17）。

**双语门面与文档台账重构（本轮新增，同样只在 `main`）**

- `README.md` 重写为英文产品门面（471→**276 行**，2026-12-17 编排轮重测，§1 能力概览 / §2 安装 / §3 配置 / §4 边界与不做 / §5 证据 / §6 架构 / §7 许可·版本·联系），新建逐节镜像 `README.zh-CN.md`（**243 行**，同口径含嵌图与图注；两语 `^#{1,3} ` 计数 9=9、main-only 标注 9=9，同轮重测）。两语均保留 `v0.5.0` 版本锚与「商业授权与联系」小节名（`SECURITY.md` 的联系渠道依赖后者）。
- 门面面板示意图资产：新增 `docs/assets/git-panel-overview.png`（959 379 bytes，2026-12-17 实测），英文门面 `README.md:28` 与中文门面 `README.zh-CN.md:25` 各以带 alt 文本的行内图嵌入**标题区之后、§1 之前**，图注两语均明写「示意图，非真实运行截图 / illustrative mock-up, not a screenshot of a running build」并点明文件清单与 diff 正文为编造。**该图只在仓库门面可见**——`docs/assets/` 不在 `packages/host/package.json` 的 `files` 白名单内，npm 包页刻意不嵌图（否则包页引用会 404）。
- 深度台账下沉 `docs/` 三份：`docs/known-limitations.md`（132 行，旧 §5 全量 18 条 + 非目标 + 图例）、`docs/host-compatibility.md`（144 行：兼容口径 / 为何必须重启宿主 / npm 发布锚定链 / 包形态沿革）、`docs/verification-log.md`（452 行 / 14 张表：工具链 / verify 列口径 / 实跑表组 / A1–A10 验收 / 规模对照；行数按 2026-12-17 编排轮重测，加固轮 §5.8–§5.9 全部实跑登记都在其中）。门面对应章节只留摘要 + 指针。
- `docs/capability-spec.md` §1.0.2 的 `Config` 块补全至源码真实 **32 键**（权威 = `packages/host/src/index.ts:154` 起的 `export interface Config`），并加「配置面权威口径」引用块；未新建 `docs/configuration.md`。
- 全仓 `README §N` 跳引用清扫：`CHANGELOG.md` / `SECURITY.md` / `CONTRIBUTING.md` / `AGENTS.md` / `CLAUDE.md` / `.github/ISSUE_TEMPLATE/feature_request.yml` / `docs/capability-spec.md` 的旧门面节号指针逐条改指新落点；host 源码/测试与 `scripts/verify-install.mjs` 里的 10 处旧门面指针（8 个文件：`src/index.ts` ×2、`src/remote-ops.ts`、`src/merge-rebase.ts`、`src/conflicts.ts`、`src/checkpoints.ts`、`src/guard-scan.ts`、`tests/client/locales.spec.ts`、`scripts/verify-install.mjs` ×2）同步改指 `docs/known-limitations.md` 条目号 / `docs/verification-log.md` §1 / `SECURITY.md` §2.3 / `README.md` §2「Install」。
- 历史台账（`docs/v2-implementation-plan.md`、`docs/v3-implementation-plan.md`、`docs/dsh-gitkit-会话级改造计划-v3.md`、`docs/single-package-merge.workflow.yaml`、`docs/host-wiring-notes.md`）**正文不改**，各加一行顶部过期注记：文中 `README §N` 与精确行号按 2026-12-16 版门面读。
- 事实勘误：`packages/host/CONTRACT.md` 的 `engines.dsh` 行由 `>=0.2.1-rc.5` 归真为 `>=0.2.3-alpha.2`（0.5.0 提交 `17fe861` 抬升，`git show v0.5.0:packages/host/package.json` 与当前 manifest 双向核对一致）；`packages/host/README.md`（npm 包页，49→201 行）改为单文件双语（English 段在前、`## 中文` 段在后，顶部 `English | [中文](#中文)` 同页锚点），并纠正两处旧叙述——`dsh-gitkit-bundle` **从未发布到 npm**（2026-12-17 实测 registry 404），「先 remove 薄包」只适用于当年 `file:` 装过旧双包的 profile；`dsh-gitkit-ui` 弃用改为完成态（registry 实测文案已上线）。
- 纯文档轮：不改运行时代码、不改任何门禁断言、不改两份 manifest 的 `files` 与版本号；`pnpm --dir` 提示从门面移除后，`CONTRIBUTING.md` / `AGENTS.md` / `CLAUDE.md` 的相应措辞改为自述。
- 全新只读评审轮修订（2026-12-17；采纳 5 条、核为误报 2 条）：门面 §5 的发布门禁链补标 `check:locale` 为〔main，未发布〕——一手实测 `git show v0.5.0:.github/workflows/ci.yml` 与 `...release.yml` 均无该步（只有 typecheck / test / build / verify 单个 npm 列），同段 CI 双列已打标，属漏标而非口径冲突。`docs/host-compatibility.md` 的排障指纹由「状态永远『检查中』」改回词典真实串 `header.checking` = 「Git…」（`locales.ts:28/569`，原串在词典 0 命中，门面 §2 用的是正确串）。中文门面 §1 的 hook 勾选项改用 zh 真实串「跳过 hooks（--no-verify）」（`locales.ts:383`——原文误引英文串，而该节开头声明「下面的文案都是 UI 真实渲染的原文」）。`docs/known-limitations.md` 的轮询默认值行号改指 `packages/host/src/watcher.ts:85` 的 `DEFAULT_POLL_INTERVAL_MS`（原写 `:59`，该行是 `watch()`）。门面 §6 的「6 个豁免方法」括注列全（ping + Agent 工具状态 / 审计日志 / 自动化状态 / 检查点列表与差异）。否掉的两条：npm 包页「`0.3.0-rc.2` 已被 CI verify-install 列覆盖」在 `main` 上成立（`.github/workflows/ci.yml:61` 确有该列，peer 区间与 CI 列是两回事，与 `npm view` 的 peer 差异不构成矛盾）；「中英门面 §4/§7 某边多一句」经逐行比对两边对称。同时补 `docs/verification-log.md` §5.6 本轮门禁实跑行并同步 §4 规模口径。

- **提交分组实况（一手 `git show --stat` 复核，2026-12-17）**：门面重写**没有独立成提交**——`README.md`（471→263 行，推送后又因 §5.8 勘误、§5.9 加固轮、第三轮收口与第四轮编排增至 276 行）、新建 `README.zh-CN.md`（232 行，同因增至 243 行）与示意图 `docs/assets/git-panel-overview.png` 连同引用清扫一起落在 `80dbd7e`，而该提交正文只写「清扫旧门面节号指针并登记本轮未发布面」，未提名门面与嵌图（成因：前一步 `git add` 已暂存这三个路径，后续 `git commit` 连带提交）。本节按实况登记，不改写已生成的本地历史（无 amend / rebase / 强推）。本轮其余提交：`008140d` = docs 三份台账下沉 + `capability-spec.md` §1.0.2 补全；`c7909f9` = `packages/host/README.md` 双语产品页；`3b99c97` = 5 份历史台账过期注记；`7d99d6b` = npm 包页纠正的发布层归属标注。

- **推送前门禁复跑（`docs/verification-log.md` §5.7）**：7 个提交全部落盘、工作区干净后串行重跑四道门，逐道 exit 0——typecheck 18 s、`check:locale` 420 键 / 30 tsx、`pnpm test` **78 文件 / 1397 用例全过**（181.69 s）、`pnpm run build` 落盘 `lib/client.js` **971163 bytes**（与 §5.5 / §5.6 逐字节同尺寸，本轮无运行时面改动）。`verify:load` / `verify:install` **当时未执行**，不当作通过（约束：运行时 profile 只读；改动面不含 RPC 面 / manifest 字段 / client 源）。同日推送后补跑的下限 npm 列本机整列 **PASS**，见下一条与 `docs/verification-log.md` §5.9；`verify:load` 仍未执行。

- **远端 CI 复跑揭出的门禁缺陷（2026-12-17，修复提交 `c4f4847`）**：推送后 CI run `49993565743`（job `gate`）步结论全绿，但一手日志显示下限 npm 列 `@deepseek-ai/dsh@0.2.3-alpha.2` **从未装成宿主**——`SKIP (exit 2): npm-unreachable`（06:42:33Z→06:52:35Z 后放弃）+ `RESULT: outcome=SKIPPED exit=undefined`。根因：`applySkipDiscipline` 返回 `{ outcome, exit }`，两处**顶层** catch 却按 `{ outcome, exitCode }` 解构 ⇒ 退出码取到 `undefined` ⇒ `process.exitCode = undefined` ⇒ 退出 0，`ci.yml` 声明的「不设 ALLOW_SKIP ⇒ skip 即步失败」被静默绕过（`scripts/verify-install.mjs:630`、`scripts/verify-load.mjs:2239`；相位级解构 `:525` / `:553` 原本带 `exit:` 重命名，行为正确）。修复后本机走同一 SkipError 码路径实证：两脚本 skip → **exit 2**（`RESULT: outcome=SKIPPED exit=2`），`DSH_VERIFY_ALLOW_SKIP=1` 仍 exit 0 且 `outcome=SKIPPED-ALLOWED`（永不记 pass）。
- **CI 下限列加固（2026-12-17，分两轮，`docs/verification-log.md` §5.9）**：把 §5.8 读出的死因（install 撞满 600 s 被杀，而同 run 成功列光 install 就 ≈445 s）转成脚本与工作流改动——`scripts/verify-target.mjs` 的 `NPM_INSTALL_TIMEOUT_MS` 抬到 **900 s**、`NPM_VIEW_TIMEOUT_MS` 抬到 **180 s**（须大于 npm 单请求 120 s fetch-timeout + 一次退避）、`npm view`/`npm install` **最多 2 次尝试且共用同一笔预算**（间隔 15 s；超时与 spawn 失败不重试，**重试**剩余预算 <60 s 不起跑、首次尝试不受此闸约束）、install 加 `--no-audit --no-fund`、`classifyNpmFailure` 新增 **`npm-timeout`** 并**按优先级**超时 > `spec-not-found`（锚定 `E404` / `npm error 404` / `404 Not Found` / `is not in this registry`，不再是裸 `/404/`）> `npm-unreachable`，证据取**各次尝试合并输出的末尾 600 字符**（旧口径取首行 ⇒ EBADENGINE 警告顶掉真实死因，§5.8 那句 `npm-unreachable` 即由此误标；旧的尾截还会把最该看见的哨兵行砍掉）。`.github/workflows/ci.yml` / `release.yml` 在两个 verify 步加 `NPM_CONFIG_FETCH_RETRIES=3`（npm 默认 2；取 5 时单请求 120 s × 6 的退避包络 ≈840 s 几乎吃满 900 s install 预算，等于把超时从脚本层挪进 npm 层）、`NPM_CONFIG_FETCH_TIMEOUT=120000`、`NPM_CONFIG_FETCH_RETRY_MAXTIMEOUT=30000`（一手核对：**空环境**回显默认 2 / 60000 / 300000，带三变量后回显 3 / 30000 / 120000），job `timeout-minutes` ci **90** / release **115**——依据是每列都要算**两段**：npm 装（下限列 view 180 s + install 1500 s ≈ 28 min、当前线列 view 180 s + install 900 s ≈ 18 min）+ **列内相位**（装成之后的 `plugin add` 300 s + `dump-config` 120 s + 启宿主 180 s + 4 次 fetch ×30 s ≈ 12 min/列，常量在 `scripts/verify-install.mjs:100-104`）⇒ 两列 ≈ 70 min，加门禁链 ≈ 7 min 与 runner 起步 ≈ 2 min ⇒ 最坏 ≈ 79 min；release 另有 Publish 与 tarball 侦探步 ≈ 20 min ⇒ ≈ 100 min。首轮提交 `5f7384c` 当日已 push，其「两次尝试各自计时」的预算推导漏洞与 fetch 包络问题由同日晚间的只读复核挑出（另含尾截方向、只回传最后一次输出、裸 `/404/` 三处中危），修正结果即上文口径，两轮差异登记在 §5.9 而非回改历史。九组 skip 结局本机以 `DSH_NPM_CLI_JS` 桩 npm 实证（桩已入库为 `scripts/fixtures/fake-npm-cli.mjs`，不联网即可复现，形态清单与示例命令在其头注）：超时 → `npm-timeout` **exit 2** 且只 1 次尝试；`ECONNRESET` → 重试后 `npm-unreachable` exit 2（两次尝试输出合并可见）；`E404` → `spec-not-found` exit 2；超时哨兵与 `E404` 同时出现 → 判 `npm-timeout`（优先级压过杂串）；`:4040` / `1.404.0` 噪声 → `npm-unreachable`（锚定回归用例）；6 行 140+ 字符噪声后接 `npm error code E404` → 尾部证据仍在；空输出快速失败 → `npm-unreachable` 不抛异常；超时 + `DSH_VERIFY_ALLOW_SKIP=1` → exit 0 且 `outcome=SKIPPED-ALLOWED`（仍永不记 pass）。另加四条**挂钟**证明（`DSH_NPM_VIEW_TIMEOUT_MS` 压到分钟级以免真等 15 min）：桩 `view` 挂起不返回 + 预算 90 s → 脚本 `killTree` 在 90 s 收割、1 次尝试、exit 2（顺带证明 win32 收尸有效）；桩「第 1 次 20 s 快速失败、第 2 次挂死」+ 预算 120 s → 第 2 次哨兵写的是 **`timed out after 84911ms`**（= 120000 − 已耗 35089），共用预算得证；同桩 + 预算 60 s → 剩余 25 s < 重试闸 60 s，第 2 次**拒绝起跑**并按第 1 次真实死因分类；挂起桩 + 预算取 env 合法区间**下限** 60 s → 首次尝试仍真跑并在 60 s 处被收割（这条抓出并修掉了一个自曝边界：起步闸原先连首次起跑也拦，把文档承诺的 60 s 下限变成「零次尝试 + 假死因」陷阱）。**加固不改变判据严格度**：重试与超时只影响失败如何被分类与耗时，skip 依旧 exit 2 让 CI 变红。
**同轮下限列本机实跑（18:11:31→18:16:46 +08:00）整列 PASS**：`DSH_SPEC=@deepseek-ai/dsh@0.2.3-alpha.2 DSH_VERIFY_INSTALL_SKIP_CLONE=1 node scripts/verify-install.mjs` → exit 0，宿主启动（`GitService active`）、`ping` → `git 2.55.0.windows.2 protocolVersion=1`、`status` ready、served bundle 971230 bytes = 盘上 971163 + 67 combo trailer；本机 shell node `v22.21.0` + npm `10.9.4`，与 CI runner 一手回显的 `v22.24.0` + `10.9.9` **同线不同补丁号**（此前写「同版本」是未核对的推断，已更正），故 §5.8 那次失败指向 runner 侧故障面。下限线证据随之改写：源码级核对 + S1 spike + dev-tree 列 + **本机 npm 形态实装启动**（仍不等于 CI 实测）。落点：`docs/verification-log.md` §5.9、`docs/host-compatibility.md` §1、双语门面 §5。加固轮门禁复跑四道 exit 0（typecheck / check:locale 420 键 / test 78 文件 1397 用例 188.43 s / build `lib/client.js` 971163 bytes）。
- **加固后的 CI 实测（2026-12-17，run `50030766748`，HEAD `5f7384c`）**：门禁链 Install/Typecheck/Check locale/Test/Build 全 ✓，**下限列仍红**，但红得可读——`SKIP (exit 2): npm-timeout: … after 1 attempt(s)`、起 10:27:11.30Z → 终 10:42:13.16Z = **902 s**（正好撞满新的 900 s 预算）、哨兵行落在 stderr tail 末项、`RESULT: outcome=SKIPPED exit=2`，并复现 §5.8 的 `EBUSY: resource busy or locked` 签名。⇒ **诊断目标达成、稳定目标未达成**：runner 冷缓存下 `0.2.3-alpha.2` 的 install 仍需 >900 s（本机同 spec 整列只 ≈5 min15s），该步 exit 2 终止作业后**第二列 `0.3.0-rc.2` 这一跑完全没执行**（run 日志 0 次命中），故本次不给下限列记 pass，也不给当前线列记新证据。随带把 install/view 预算做成 env 旋钮（`DSH_NPM_INSTALL_TIMEOUT_MS` / `DSH_NPM_VIEW_TIMEOUT_MS`，区间 60 s~60 min、越界即 exit 1 不静默回落）并在失败标题附 npm 自身 debug 日志的**末尾记录行**（npm 10 的日志行形如 `<seq> <level> <text>`，首轮按 ISO 时间戳前缀过滤实测**静默失效**、第二段复核改为记录行白名单并实跑证明渲染；含 auth/token/password 的行滤掉），让下一跑能回答「还差多少、砍在哪一段」；该列口径由此定为**「已加固、CI 仍红且原因可读」**。
- **第三轮只读复核收口（2026-12-17，`docs/verification-log.md` §5.9）**：又挑出 1 高危 + 3 中危 + 2 低危，全部先一手核对再采纳。高危 = 两份 workflow 的作业预算推导**只算了 npm 装**、漏了列内相位 ≈12 min/列 ⇒ ci.yml 的 75 是**负余量**，改 **90 / 115** 并把算法逐条写进注释与文档（该数值随下一条的编排改造一起被 **30 / 55 / 40** 取代）。中危 = `budgetFromEnv` 的 `Number.isFinite` + `Math.round` 会**静默取整**接受 `1500000.7`（与文档「整数毫秒」矛盾）→ 改 `Number.isInteger`，`45000` / `1500000.7` / `abc` 三值按最终码实跑皆 exit 1；`runProcess` 把 stdout/stderr 混成一份，成功路径也用它 ⇒ `npm view` 的版本号可能被一条 stderr 警告顶掉 → 成功只回 stdout、失败仍回合并输出，并用新形态 `okinstall`（让 install 真成功）**直调 `npmInstallToPrefix`** 实证 `viewVersion === '0.2.3-alpha.2'`；低危 = 日志尾「先 `.slice(-4)` 再整体 `.slice(-600)`」会把行首静默挤掉 ⇒ 改**从最尾往前收、总长 600 封顶、每行再截 200**，凭据过滤补 `//user:pass@` 内联 URL 形态，三条失败标题 `stderr tail:` 更名 `output tail:`（截的确实是合并输出）。同轮自曝一条**登记错的证据**：先前写「用 `npm column ready … → 0.2.3-alpha.2` 实证解析面干净」，但桩下 install 之后还要真启宿主，该行**永远打印不出来**——证据已换成上面那条函数级直调，§5.9 同步更正。挂钟矩阵按最终码整体重跑（19:09→19:23 +08:00），共用预算那条重测为 `timed out after 84888ms`（首轮 `84911ms`）。预算口径复核一致：默认 view 180 s / install 900 s，下限列由 workflow 用 env 抬到 1500 s，最坏单列 npm 装 = 180 + 1500 s = 28 min，仍落在 `verify-target.mjs:368` 那道 `[60000, 3600000]` 整数校验之内，不与校验上限打架。顺带收口 `CLAUDE.md` 与 `AGENTS.md` 的长期漂移——前者的 §Commands 段停在加固前的 729 字符口径，现同步为同一段，两文件只差首两行的自我指称（`# AGENTS.md` / `# CLAUDE.md` 与 Codex / Claude Code 措辞，一手 diff 复核）。收口后门禁串行复跑四道 **exit 0**（19:25:49→19:30:02 +08:00：`pnpm test` 78 文件 / 1397 用例、vitest `Duration 212.65s`；`check:locale` 420 键 × zh/en + 30 个 `.tsx` 无裸串；`build` 落盘 `lib/client.js` 971163 bytes，与前三轮同尺寸）；`verify:load` 与 clean-clone 相位仍未执行、不记 pass。

- **CI 编排改造：npm 两列拆成并行 matrix job（2026-12-17，第四轮）**：一手教训 = run `50030766748` 里两列是同 job 的串行 step，下限列 exit 2 直接终止作业 ⇒ 当前线列 `0.3.0-rc.2` **整跑 0 次命中**，一列的红把另一列的证据一起吃掉。改法 = `.github/workflows/ci.yml` 与 `release.yml` 都拆成 `gate`（install → typecheck → check:locale → test → build）+ 独立 `verify-npm`（`strategy.fail-fast: false` 的**两 entry matrix**，每列 `label` / `spec` / `installBudgetMs` 走 `include`），`release.yml` 的 `publish` 改 `needs: [gate, verify-npm]`。每腿重跑自己的 `pnpm install --frozen-lockfile` + `pnpm run build`，不跨 job 传 workspace——Windows + pnpm 符号链接的产物传递风险不值当，换来的是两列彼此独立。作业超时重算为 **30（gate）/ 55（verify-npm）/ 40（publish）**：matrix 后单作业只含**一列**，最坏腿 = npm 装（下限列 view 180 s + install 1500 s ≈ 28 min）+ 列内相位 ≈ 12 min + 本腿 install/build ≈ 5 min + runner 起步 ≈ 2 min ⇒ ≈ 47 min；旧的 90 / 115（串行单 job 要含两列 ≈ 79 min ci / ≈ 100 min release）随之作废。**判据严格度不变**：仍不设 `DSH_VERIFY_ALLOW_SKIP`，skip → exit 2 让该列变红，只是不再牵连兄弟列。YAML 结构用只读树 `D:\DeepSeekHarness\node_modules\.pnpm\yaml@2.9.0` 的解析器复核（不新增依赖、不写那棵树）：`gate{timeout=30, steps=8}`、`verify-npm{timeout=55, needs=gate, fail-fast=false, matrix=[floor, current]}`、`publish{timeout=40, needs=[gate, verify-npm], steps=10}`。**新编排的 CI 实况待本跑回填**，尤其「下限列红时当前线列是否真跑完」。编排轮门禁串行复跑四道 **exit 0**（20:34:48→20:38:59 +08:00，整链 4m11s：`check:locale` 420 键、`pnpm test` 78 文件 / 1397 用例 `Duration 209.35s`、`build` 落盘 `lib/client.js` 971163 bytes 与前四轮同尺寸）；本轮只动编排与文档，npm 列分类证据沿用收口轮；`verify:load` 与 clean-clone 相位仍未执行、不记 pass。落点：`AGENTS.md` / `CLAUDE.md` §Commands、`CONTRIBUTING.md`、`docs/host-compatibility.md` §1、`docs/verification-log.md` §5.9、双语门面 §5。

- **下限宿主线证据口径随之收紧**：`0.2.3-alpha.2` 不再宣称「CI 实测装载」。该列失败属 runner 侧 npm / 临时目录故障面而非兼容性事实：runner 一手回显 node `v22.24.0` + npm `10.9.9`、本机 `v22.21.0` + `10.9.4`（同线不同补丁号），`0.2.3-alpha.2` 与 `0.3.0-rc.2` 同样声明 `engines.node ^24.22.3 || >=26.13.1`（EBADENGINE 只是 warning，当前线列在 runner 自己的 22.x 上装成并启动），本机对同 spec 装临时 prefix **exit 0**，且该包 115 项依赖 registry 全部可解析（0 个 404）。该线一手证据 = 源码级逐符号核对 + S1 spike + dev-tree 装载实跑。当前线 `0.3.0-rc.2` 列为真跑通（宿主启动、`GitService active` 标记、`ping` → `protocolVersion=1`、`status` ready、served bundle == 盘上 +67 combo trailer）。落点：双语门面 §5、`docs/host-compatibility.md` §1、`docs/verification-log.md` §5.8。

**仓库公开面（本轮新增，同样只在 `main`）**

- 新增 `CHANGELOG.md`、`CONTRIBUTING.md`、`SECURITY.md` 与 `.github/ISSUE_TEMPLATE/bug_report.yml` / `feature_request.yml`；`packages/host/package.json` 增补 17 项 `keywords`。全部为文档 / Issue 表单 / 清单字段，不改运行时代码与任何门禁断言。`keywords` 要等下一次发布才随包清单进 tarball——用 `workflow_dispatch` 补发同一版本会被 `scripts/verify-release-tarball.mjs` 的逐字节比对报清单字段差异，那是预期信号。

**协议握手与升级护栏**

- `ping` 增加返回 `protocolVersion`，取值 `GIT_PROTOCOL_VERSION = 1`（`packages/host/src/types.ts:26`）。
- client RPC 层在 lookup 面调用失败后改用 `ping` 校验协议：运行中的宿主仍持有旧 Typert 描述符时，失败归一化为客户端专用码 `client/host-outdated`，并给出 `refresh.hostOutdated` 文案 —— 明确要求**完全退出并重启 DSH 宿主**（DSH 的 typert-loader 对已导入 manifest 做进程级缓存，仅刷新页面只换浏览器端 bundle，不够）。落点 `packages/host/src/client/remote/mount.ts`、`packages/host/src/client/error-map.ts`。
- 会话 header 增加 `header.hostOutdated` 版本失配标签：宿主协议失配时 header 不再停在「看起来还在等待」的形态，而是直接给出重启指引（`packages/host/src/client/locales.ts:30`、`packages/host/src/client/ui-model.ts:70`）。
- 四个 gateway lookup 码的 `refresh.hint` 文案改为「先刷新页面；如果仍然无效，请完全重启 DSH」，不再只给「刷新」这一条无效路径。

**状态面与刷新体验**

- 状态源有错误但无快照时不再保持「检查中」：错误提示与加载态分离，变更 tab 直接显示状态错误；无快照时提交 / stash / 冲突等写入口由 `hasSnapshot` 门控禁用（`packages/host/src/client/changes-view-model.ts`）。
- 变更面板新增手动刷新按钮（R5 manual 帧）。
- 窗口重新聚焦 / 页面恢复可见时，客户端去抖后对所有在池会话统一发一次 R5 manual 刷新（`packages/host/src/client/focus-refresh.ts` → `SessionPool.refreshAll()`）。该改动不改宿主轮询成本，只缓解「嵌套目录改动最长 60 秒才可见」。

**兼容性与 CI**

- peerDependencies 追加 `^0.3.0-rc.2` 一线（`@deepseek-ai/dsh-llm` / `dsh-timeout` / `dsh-typert-protocol`；旧区间保留，加法对齐）。`engines.dsh` 维持 0.5.0 抬升后的 `>=0.2.3-alpha.2`，本迭代未再改。
- `.github/workflows/ci.yml` 新增 `pnpm run check:locale` 步；verify-install 的 npm 列由一行扩为两行，分别钉 `@deepseek-ai/dsh@0.2.3-alpha.2`（声明下限）与 `@deepseek-ai/dsh@0.3.0-rc.2`（当前运行线）。`.github/workflows/release.yml` 同步为两列。
- locale 新增 `refresh.hostOutdated` / `header.hostOutdated` 等键，zh 权威、en 同步。

**本迭代实测口径**（2026-12-16 本机，见 `docs/verification-log.md` §5.5「0.5.0 协议握手 / 体验加固迭代实跑」表〔main，未发布〕）

- `pnpm run typecheck` exit 0；`pnpm run check:locale` exit 0（420 键 zh 权威，en aligned，30 tsx 无裸串）。
- `pnpm run test` exit 0，**1397 用例全过**（**78** spec 文件 = 33 host 顶层 + 43 client + 2 root；380.91 s）。
- `pnpm run build` exit 0，落盘 `packages/host/lib/client.js` **971163 bytes**。
- verify-install npm 列（`0.3.0-rc.2` 与 `0.2.3-alpha.2`，均设 `DSH_VERIFY_INSTALL_SKIP_CLONE=1`）：working-copy 相 PASS，`ping` 回报 `protocolVersion=1`，served bundle 与落盘逐字节一致；clean-clone 相按该 env 跳过。
- **未执行、不记通过**：`verify:load` 本轮未重跑；真实浏览器手测聚焦刷新/刷新按钮未做；Phase 3 性能收敛（同 repoRoot 分片合并、autoFetch 会话化）未做。

**文档口径同步**（`e26a17f`，纯文档，无代码变更）

- `AGENTS.md` 与其镜像 `CLAUDE.md` 的测试规模同步为当轮实测；`README.md` 把未单独发版的 0.4.1 表述统一为「0.4.1 Phase 0 已并入 v0.5.0」；`packages/host/README.md` 的 dsh 下限改为 `>=0.2.3-alpha.2`。

---

## 0.5.0 (2026-12-15)

tag `v0.5.0` = commit `92ec268`（tag 日期 2026-12-15）；npm `dsh-gitkit@0.5.0` 发布于 2026-12-15T15:14Z，接管 dist-tag `latest`。区间来源：`git log --oneline v0.4.0..v0.5.0`；设计权威 = `docs/dsh-gitkit-会话级改造计划-v3.md`（v3.0）。

**会话级作用域（本版主线）**

- **逐请求作用域**：host 不再持有任何进程级会话记忆。56 个 `@Remote` 方法中 **50 个**首参改为 typert lookup `gitRepoScope`（wire 只传 `gitRepoScopeId`，host 侧解析为 `GitRepoScope { sessionId, workspaceRoot, source, delegated }`）；**6 个**不读仓库的方法豁免 —— `ping` / `agentToolsStatus` / `auditLog` / `automationStatus` / `checkpointList` / `checkpointDiff`。方法总数不变（提交 `d8819ed`、`2fe1d4a`）。`identity` / `diff` 的次参相应改名 `identityScope` / `diffScope`。
- **`ScopeResolver` 解析链，失败不回落**（提交 `d5d0f48`）：`workspaceOverride`（realpath 失败 ⇒ `git/session-workspace-unresolved`）→ live 会话 `workingDirectory` → `header.cwd` → 归档持久化 + 投影缓存 → 工具路径沿 `parentSession` 上溯 → 全部失败 ⇒ `git/scope-unavailable { sessionId }`。失败不缓存、绝不回落别的会话、无 `process.cwd` 兜底（`packages/host/src/scope.ts`）。
- **读、写、流同一 scope**：`followStatus` 按 sessionId 分片且每帧重解析作用域（`8bc7eb3`）；status 缓存键改为 `workspaceRoot` 并支持 `invalidate(scope)`（`c545829`）；后台写者 scope 化、审计条目带 sessionId（`bda46a5`）；作用域缺失或不可解析时写操作零命令拒绝。
- **作用域只来自可信来源**：UI 槽位 sessionId、`ToolRunContext.agent.id`、自动化事件 sessionId —— 不接受模型参数里的 sessionId（`packages/host/src/agent-tools.ts:110`、`:505`）。
- **进程级写守卫退役**：0.4.1 Phase 0 的 `writeGuard` 与 `WorkspaceResolver` 在本版收口删除（`ef70624`）—— 逐请求 scope 下无歧义可守，保留反而会误拒多会话写。`git/scope-required` 自本版起只剩 `no-session-context` 一种来源。
- **客户端每会话一份数据面**（`9adf691`）：会话池（状态源 + 6 store + 4 动作面）按 sessionId acquire/release；tab 地址会话域化，两个仓库同 HEAD oid 也天然隔离；0.4.x 的静态图地址只读兼容一版。

**兼容性与门禁**

- `engines.dsh` 下限由 `>=0.2.1-rc.5` 抬到 `>=0.2.3-alpha.2`（提交 `17fe861`）—— lookup 参数面只在 0.2.3-alpha.2 线上做过源码级逐符号核对与 S1 spike 实测。
- verify 脚本新增 **engines 下限闸**：低于下限的 `DSH_SPEC` 列不安装不启动，记 `SKIPPED-ENGINES-FLOOR`、exit 0、永不记 pass；`DSH_SPEC` 未钉精确版本时同闸记 `SKIPPED-FLOOR-UNVERIFIED`（fail-closed，否则 `latest` 解析到下限之下会被静默装上）。
- 新增 `scripts/sync-locale.mjs` 与 `pnpm run sync:locale`，并补全 en/zh 翻译键（`eac2a73`）。
- `scripts/build-client.mjs` 落盘体积改为按字节口径打印（`fd40937`）。
- 验收补强：verify-install 增加 served 与落盘 bundle 逐字节比对（`7466cd9`）；A2「同一调用链 repoRoot 字面相等」断言（`25fc5e9`）；测试夹具收口仓库级身份并补冲突前置断言（`92ec268`）；源码锚归一化行尾以修 Windows CI 的 CRLF 误报（`aa123e6`）。

**UI 批次 A–D**（`50912f7` / `841b509` / `8217372` / `c57e2b5`+`64c8826`+`6bbee1d`）

- 变更面板滚动容器修正、四个死令牌清理、检查态文案；错误面可操作性与空插值替代键；会话钩子三态 + a11y 交互面 + 成功播报；密集行控件命中区补齐 24px、密集行文字动作收进 ⋯ 溢出菜单、提交图 tab 补键盘可达的分页按钮。
- 两处客户端逻辑提取为纯函数模块并补单测：提交对话框的脏态关闭守卫 → `packages/host/src/client/commit-view-model.ts`（`a563459`），header 菜单装配 → `packages/host/src/client/header-menu.ts`（`8da16b2`）。
- 域错误码由 38 增至 **40**（`git/scope-required` 与 `git/scope-unavailable`；按 `packages/host/src/error-codes.ts` 中 `'git/<code>':` 条目去重计数，2026-12-16 实测）。

**本版发布时实测口径**

- spec 文件 **77**（33 host 顶层 + 42 client + 2 root，按 `git ls-tree -r --name-only v0.5.0 -- packages/host/tests tests` 计数 = 75 + 2）。
- 2026-12-11 本机复跑（`docs/verification-log.md` §5.4「0.5.0 会话级改造验收实跑」表）：typecheck / build / check:locale 均 exit 0；**1303 用例**全过（73 文件，279.38 s）；落盘 client bundle **929357 bytes**；locale **381 键** zh 权威；`verify:load` dev-tree 列 `outcome=PASS`（stream 面真跑，非 `PASS-DEGRADED`）；`verify:install` dev-tree 两相与 npm 列（`0.2.3-alpha.2`）两相 PASS。
- §7.4 手工矩阵宿主侧补跑结论：**6/9 通过**；A8「改动→帧 ≤1 s」本机 Windows 实测未达标（≈1.81 s，根因是平台 `subprocess-local` 每 spawn ≈0.75 s），遗留至 Phase 3（`docs/verification-log.md` §6「验收对照（A1–A10）」段）。

---

## 0.4.0 (2026-11-25)

tag `v0.4.0` = commit `7dae312`（2026-11-25）；npm `dsh-gitkit@0.4.0` 发布于 2026-11-25T11:56Z。**本节与下一节（`0.4.0-rc.0`）内容实质相同**：`git log --oneline v0.4.0-rc.0..v0.4.0` 只有 `7dae312 chore(release): v0.4.0` 一个版本位提交；正式版接管 `latest`，rc 版留在 `next`。

- **单包合并（本版主线）**：host 与 web 两半并入同一个 npm 包 `dsh-gitkit`；原 client 包 `dsh-gitkit-ui` 与安装薄包 `dsh-gitkit-bundle` 退役（提交 `3f5b348`）。安装入口收敛为一条：`dsh plugin --profile <p> add dsh-gitkit`（npm 形态，见 `README.md` §2「Install」）或 `dsh plugin --profile <p> add file:<repo>/packages/host`（源码形态）。
- 包面由 `exports["./client"]` + `dsh.client`（`platform: web`）交付 Web 半；`dsh.client.inject` 不再含包自身（同包后自身条目会形成 boot 图自依赖边）。
- 修复 client 挂载：`remote.git` 自挂命名空间改为经 `ctx.get` 反射读（`60111eb`）。
- Phase 1–3 简化重构（11 段 60 项，计划跳过 11 项，`c1a7432`）与评审修复批（push refspec 的 src 侧本地名、`stash -z` 第四处收口、agent 写工具的 R3 刷新、prepack 死键清理，`9ceacf3`）。
- 发布侦探脚本三处假阳性归一（client bundle 内嵌 CSS 源绝对路径、`workspace:*` 替换、本地陈旧 `lib/` 警示），并勘误 `prepack` 声明口径（`0fd84a3`）。
- 旧包 `dsh-gitkit-ui` 已按计划在稳定版 0.4.0 验证后弃用（npm 实测 `dsh-gitkit-ui@0.3.0` 的 deprecated 文案指向 `dsh-gitkit@0.4.0` 起只需安装单包；历史版本不下架、不删除）。

---

## 0.4.0-rc.0 (2026-11-25)

tag `v0.4.0-rc.0` = commit `b553189`（2026-11-25）；npm 发布于 2026-11-25T10:53Z，dist-tag `next`。内容即上一节的单包合并，发布形态为预发布候选版。

**候选版发布前门禁实跑**（2026-11-24 本机，`docs/verification-log.md` §5.3「单包合并验收实跑」表）

- `pnpm install --frozen-lockfile` exit 0，lockfile 只剩 `packages/host`、`packages/typert-protocol` 两个 importer。
- typecheck / build / check:locale exit 0；**1147 用例**全过（71 文件 = 32 host + 37 client + 2 root，289 s，默认 6 worker 一次通过）；client bundle **754452 bytes**；locale **376 键**。
- `npm pack --dry-run --ignore-scripts`（`packages/host`）：**128 文件**（lib 120 / locale 2 / 顶层 6），无 `src`/`tests`/`node_modules`/`tsconfig` 泄漏。
- `verify:load` dev-tree 列 `outcome=PASS`；`verify:install` dev-tree 两相（working-copy + clean-clone）PASS；npm 列（当时钉 `@deepseek-ai/dsh@0.2.1-rc.5`）两相 PASS。

---

## 0.3.0 (2026-11-18)

tag `v0.3.0` = commit `1ddaab5`（2026-11-18）；npm `dsh-gitkit@0.3.0` 发布于 2026-11-18T17:24Z。**这是最后一个双发布名形态的正式版**（`dsh-gitkit` host 半 + `dsh-gitkit-ui` client 半，单包自 0.4.0 起）。

- **V3 五批全量落地**（提交 `1ddaab5`，区间 `v0.2.0..v0.3.0` 只有它一个功能提交）：`@Remote` 方法 44 → **56**。
  - 批次一 · 冲突解决：`conflictList` / `conflictResolve` / `conflictMarkResolved` / `operationContinue`，`abortOperation` 扩面到 merge/rebase 目录探测；冲突是返回值而非错误，continue 循环驱动逐文件解决。
  - 批次二 · merge / rebase：`branchMerge` / `rebase`；守卫链含 `acknowledged`、`baseRevision` 乐观并发、目标修订剥 `^{commit}` 预检、中间态探测，以及**从严档**（工作区四组全空才执行）。
  - 批次三 · Agent 工具面：`agentTools: off | readonly | readwrite`（默认 `off`）向模型注册 11 个 `git_*` 工具；merge/rebase/cherry-pick/reset 等高危写不进白名单；`agentToolsStatus()` 作观测锚。
  - 批次四 · 检查点 / 归因 / 会话改动时间线：`checkpointList` / `checkpointDiff` / `checkpointRestore` / `attributionGet`；恢复走 `git apply -R`，摘要 500 文件封顶时恢复 fail-closed。
  - 批次五 · 自动化：`automationStatus` + auto-commit（`turn/end`）与 auto-branch（`turn/start`）；secret 命中撤销全部 staged 并跳过；失败不投 UI，经 audit 与 `automationStatus` 双路可查。
- 域错误码 37（0.2.0）→ **38**（0.3.0）——按 `packages/host/src/error-codes.ts` 中 `'git/<code>':` 条目去重计数（2026-12-16 实测）。
- 发布链修复（`3a662ac`）：侦探脚本两处环境缺口（`tar -f` 裸文件名绕开 Windows 盘符远端语法、registry CDN 复制延迟的 `ETARGET` 重试）；`release.yml` 在 checkout 前钉死 `git config --global core.autocrlf false` —— runner 默认 `autocrlf=true` 会把 LICENSE/NOTICE/locale 转成 CRLF。

**本版实跑口径**（2026-11-18 本机 dev-tree 列，`docs/verification-log.md` §5.2「v0.3.0 批次五收口实跑」表；发布终检以 tag 批实跑为准）

- typecheck / build / check:locale exit 0；**1042 用例**全过（65 文件 = 31 host + 32 client + 2 root）；client bundle **755734 bytes**；locale **376 键**、23 tsx 无裸串；`verify:load` dev-tree 列 `outcome=PASS`。
- `verify:install` 当时未回填（属发布批动作，随 tag `v0.3.0` 流程执行）。

---

## 0.2.0 (2026-11-11)

tag `v0.2.0` = commit `f1c92f7`，tag 日期 2026-11-11；npm `dsh-gitkit@0.2.0` 发布于 **2026-11-10T16:28Z**（npm 时间戳比 tag 日期早一天，两处均按实测原样登记）。区间来源：`git log --oneline v0.1.1..v0.2.0`。**双发布名形态**：两个 npm 发布名 `dsh-gitkit` + `dsh-gitkit-ui`，外加从未发布的安装薄包 `dsh-gitkit-bundle`（npm 实测 404，仅作 `file:` 安装入口）。

- **V2 四批全量落地，`@Remote` 方法 16 → 44**：
  - 批次一 · 管理面（`4b0e1ba`）：分支新建/切换/删除、标签创建/删除、`remoteList`、worktree 列表/新增/移除；命令一律带 `--` 分隔符（选项注入防线）、变更前 `rev-parse --verify` 存在性预检并域码化；定时 fetch 默认开。
  - 批次二 · 历史面（`86f6c77`）：blame 逐行（大文件 `-L` 区间分片）、历史搜索、分支对比、cherry-pick / revert / reset（软/混合/硬）与 `abortOperation`、单文件历史、图首页合成 WIP 节点。
  - 批次三 · 提交链路与护栏（`5a02b8a`）：hunk 级与行级 stage/unstage（client 纯函数组装 patch → `git apply --cached --recount`）、stash 面板（push 默认含 untracked / list / pop / drop）、提交护栏 `scanStaged`（secret 类硬阻断不可豁免，`.env`/大文件/构建产物/CRLF 混行可勾选豁免）、提交 trailer 编辑区、hook 输出折叠、CRLF 提示条。
  - 批次四 · 体验集成（`62b14c1`）：非 git 目录引导与 `initRepository`、创建 PR（`generatePrDescription` / `createPr` / `prForBranch`，载体 gh CLI）、'/' 菜单与全局快捷键（**仅客户端半**：两个纯 UI 动作 + `Ctrl/Cmd+Shift+E` / `G`；提交/推送等写动作未进面板，宿主命令注册面未落地）、子模块状态展示、写操作审计日志 `auditLog`。
- **V2 前置修复批**（`d1ca07b`）：client 快照签名粒度对齐、详情/refs 重试；host 侧 StatusEngine 信号串扰与 invalidate 失效两处竞态；stderr 分类器收敛为单一事实源。
- **评审修复批**（`7b1f748`）：覆盖兼容基线、样式管线、门禁矩阵、发布防线与文档归真 —— 该提交把 manifest 版本位写成 `0.1.2`，但 `0.1.2` 既无 tag 也无 npm 发布，故本文件不将其登记为版本（见「历史例外」）。
- 干净 checkout 可装可测（`f0771a1`）：补 npm 客户端依赖、`immer`、容量与门禁；测试夹具的平台适配（`60d42e2` Windows 临时目录规范化、`61788ff` 冲突用例不依赖全局 git identity、`266d1cf` 命令退出后解绑 abort 监听）。
- 发布链收口（`db8c7b5`）：修通 npm 发布产物与 `workflow_dispatch` 手动补发通道。
- 发布准备（`53e506c`）：四 manifest 升版、`docs/capability-spec.md` v2 增补、当时 README 的门禁表按实跑回填（该表现位于 `docs/verification-log.md` §5）。
- 发布后两处夹具修复（`1837e39` CI runner 无全局 git identity 时 cherry-pick/revert 用例炸；`f1c92f7` GH runner 的 8.3 TEMP 短名与 git 规范长名不一致导致 npm 列 `repoRoot` 断言误红）。

**本版终检实跑**（2026-11-10，`docs/verification-log.md` §5.1 v0.2.0 表）

- typecheck / test / build / check:locale 全部 exit 0；**820 用例**全过（57 文件 = 26 host + 29 client + 2 root）。
- `verify:install` dev-tree 列两相 PASS；npm 列与现成可执行列本次未回填。
- `verify:load` **未回填** —— 本次终检未含该项，不预设通过。
- 自本版起确立纪律：结果一律以实跑回填，不预设通过。

---

## 0.1.1 (2026-11-01)

tag `v0.1.1` = commit `e2ac0e6`（2026-11-01）；npm `dsh-gitkit@0.1.1` 发布于 2026-11-01T10:50Z。**两者内容不一致** —— 见「历史例外」。区间来源：`git log --oneline v0.1.0..v0.1.1`。

- **包名定稿**（`ff96a16`，标记为破坏性变更）：npm 发布名定为 `dsh-gitkit`（host 半）与 `dsh-gitkit-ui`（client 半），替换 0.1.0 的 `@dsh-plugin/*` 作用域名；bundle 一致性面与合规守卫断言同步。
- **tag 驱动自动发布**（`98ca0c1`）：新增 `.github/workflows/release.yml` —— 推 `v*` 标签即在 windows runner 上跑 typecheck / test / build 门禁后 `pnpm publish`；补齐发布字段（access / repository / prepack）；README 增 npm 安装节。
- CI 可复现性修复（`a85c9ee`）：vendored `packages/typert-protocol` 补声明构建（`tsconfig.build.json` + 前置进 `build:host`），使全新 checkout（无 `lib/`）也能通过 typecheck 与 test。
- 构建布局对齐上游（`e2ac0e6`）：protocol 包的 `lib/types` js+dts 并排、exports 入口对齐。
- 清理误入库的 `node_modules.bak` 备份目录（`9e18228`，删除 4603 个文件；`.gitignore` 随之加一条。提交正文写的是「2695 文件」，与 `git show --name-only 9e18228` 实测不符，本文件按实测登记）。
- CI 脚本修复（`02b5ffa`）：校验步避开 PowerShell 只读自动变量 `$host`。

---

## 0.1.0 (2026-11-01)

tag `v0.1.0` = commit `14d0402`（2026-11-01）。**该 tag 没有对应的 npm 发布** —— 见「历史例外」。区间即仓库初始三个提交。

- **v1 范围交付**：workspace 变更感知（staged / unstaged / untracked / conflicted 四类 + ahead/behind + detached / unborn / rename / 二进制 / 中文路径）、单文件 diff、stage / unstage / discard、提交（含 amend、空 staged 守卫、identity 缺失域码、AI 生成提交信息）、push / pull / fetch（含首次 `--set-upstream`、diverged 预检、凭证失败分类）、提交图 tab。
- 接口面为 **16 个 `@Remote` 方法**：`status` / `followStatus` / `diff` / `stage` / `unstage` / `discard` / `commit` / `push` / `pull` / `fetch` / `generateCommitMessage` / `log` / `refs` / `getCommitDetail` + `ping` / `identity`。
- **多包形态**（与 0.4.0 起的单包不同）：三个包目录、三个 `@dsh-plugin/*` 作用域名，该 tag 没有 npm 发布 —— `packages/host` = `@dsh-plugin/git`（node 半）、`packages/client-ui` = `@dsh-plugin/client-ui-git`（web 半）、`git-bundle` = `@dsh-plugin/git-bundle`（零代码安装薄包）。
- 多仓库口径为「单 session 单仓库」，状态传输为轮询 + 写后失效 —— 两处均已在后续版本改口（0.5.0 起每会话一个仓库作用域 + `followStatus` 流）。
- 许可与合规收口（`6e5c008`、`14d0402`）：研究文档独立进 `docs/`；GitLens 专有目录与逐条对照材料的副本不入公开仓库（许可禁止再分发/转载），改以 `docs/ported-sources/SOURCES.md` 分发注记 + `NOTICE.md` / `PORTING.md` 登记；Apache-2.0 分发声明落地。

---

## 历史例外（如实登记）

两条锚定机制建立之前的偏差，以及两个只出现在 manifest 版本位、从未发布的号：

1. **tag `v0.1.0` 无对应 npm 发布。** npm 上 `dsh-gitkit` 的最早版本是 `0.0.0-stage`（2026-11-01T10:49Z），其 `description` 为 "Temporary package placeholder for staged publishing"，是占位试发、不承载功能；紧随其后的是 `0.1.1`（10:50Z）。因此「有 tag v0.1.0」与「npm 有 0.1.0」不成立。
2. **npm `0.1.1` 与 tag `v0.1.1` 内容不一致。** 该包是从 `main` HEAD 提交 `266d1cf` 经手动通道发布的；tag 版的 host `files` 缺 `lib/*.d.ts`，当时的 client 包 devDependencies 里是本机绝对路径。这是锚定恢复前的唯一例外，依据 `docs/host-compatibility.md` §3「npm 发布机制与锚定链」的历史注记。**0.1.2 起恢复「已发布 == 已打 tag」** —— 这句话指的是锚定口径恢复，不是一次发布：npm 上没有 0.1.2，tag 也没有 `v0.1.2`。
3. **`0.1.2` 与 `0.4.1` 只是 manifest 版本位，不是发布版本。** `7b1f748` 把两份 manifest 写成 `0.1.2`，`38def0c` 写成 `0.4.1`；两者都既无 tag 也无 npm 发布（`npm view dsh-gitkit versions` 2026-12-16 实测无此二值）。0.4.1 的 Phase 0 内容（多工作区 fail-closed 写守卫、autoFetch 暂停、后台写者不串仓、面板显示绑定仓库）后来并入 0.5.0，其中的写守卫在 0.5.0 收口时又被删除（该口径现登记在 `docs/known-limitations.md` 第 5 条与上文 0.5.0「进程级写守卫退役」行，以及提交 `2ac3a4a` + `ef70624`）。
