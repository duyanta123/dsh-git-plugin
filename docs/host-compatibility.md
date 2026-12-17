# 宿主兼容性口径与发布锚定

本文件承载 `dsh-gitkit` 的**宿主版本准入口径**与 **npm 发布锚定链**，由 2026-12-16 版 README 的
§2「安装」中那段兼容性口径与 npm 发布小节平移而来；现行门面的 §2 只留 3 行摘要 + 指向本文件。
凡标 **〔main，未发布〕** 者位于 `main`、
**不在**已发布的 npm `dsh-gitkit@0.5.0`（tag `v0.5.0` = commit `92ec268`）里。
字面权威 = 根与 `packages/host` 两份 manifest 的 `engines.dsh` / `peerDependencies`。

---

## 1. 兼容性口径（0.5.0 抬升下限）

- **声明下限 `>=0.2.3-alpha.2`（0.5.0 抬升）**：0.5.0 的 wire 面新增 typert **lookup 参数面**
  （`gitRepoScope` 参数 / `gitRepoScopeId` wire 值 + hostTypeSymbol / wireTypeSymbol 契约），该面只在
  0.2.3-alpha.2 线上做过**源码级逐符号核对**（`D:\DeepSeekHarness` HEAD `4b399c3` = tag `dsh-v0.2.3-alpha.2`）
  与 **S1 spike 实测**（lookup 解析、strict 描述符装载、域错误透传——2026-11-28 一次性 spike 脚本输出
  `S1 lookup OK: resolver RemoteError passes through as git/scope-unavailable (details.sessionId kept)`；
  该 spike 不在库内，本仓脚本无法复现此行）。真机装载门禁（`verify:load` / `verify:install` dev-tree 列）
  结果以 `docs/verification-log.md` 回填为准——未回填前不宣称「实测支持」。

- **0.2.1-rc.5 与 0.2.2 线低于新下限**：engines-first 宿主按 `engines.dsh` 单独裁决 ⇒ 拒载；
  出路 = 升级 dsh ≥ 0.2.3-alpha.2（npm 上 0.4.0 及更早的插件版本仍可在旧宿主上使用，版本并存不冲突）。
  下限抬升是声明修正而非回归：0.5.0 的 lookup 面在旧宿主上无法工作。0.2.2 线（alpha.2/alpha.3/rc.1）
  在 0.4.x 时期做过逐符号快查（2026-11-07，两版 pass）并登记过未验证缺口——自 0.5.0 起该线低于下限
  不再放行，缺口登记随之失效。

- **npm 上 0.2.3-alpha.2 与 0.3.0-rc.2 均已发布** ⇒ CI 与 release 工作流的 npm 列同时跑
  `DSH_SPEC=@deepseek-ai/dsh@0.2.3-alpha.2`（声明下限）与 `@deepseek-ai/dsh@0.3.0-rc.2`（当前运行线），
  两行都保持严格门〔main，未发布〕。发布面 `v0.5.0` 的 `ci.yml` / `release.yml` 只有**一个** npm 列
  （`@deepseek-ai/dsh@0.2.3-alpha.2`）且**不含** `check:locale` 步——一手复核
  `git show v0.5.0:.github/workflows/ci.yml` 与 `...release.yml`（2026-12-17）。

- **「严格门」在 2026-12-17 之前是纸面上的**〔main，未发布〕：verify 脚本顶层 catch 按不存在的属性
  解构 skip 退出码，npm 不可达类 skip 会**静默 exit 0**，CI 步照样绿（一手观测：run `49993565743`
  下限列 `RESULT: outcome=SKIPPED exit=undefined` 而步结论 success）。`c4f4847` 归位后 skip → exit 2
  才真正让该步失败，实证见 `docs/verification-log.md` §5.8。同 run 的另一手结论：**下限列在 CI 上从未
  真装成宿主**（runner 侧 npm 失败，≈10 min 后放弃；本机同一条 node/npm 线装同 spec **整列 PASS**——
  装成 + 启宿主 + `GitService active` + `ping`/`status` RPC，见 §5.9，且该包 115 项依赖全可解析），
  而**当前线列 `0.3.0-rc.2` 是真跑通的**（宿主启动 + `GitService active` + `ping`/`status` RPC）。
  因此「0.2.3-alpha.2 已 CI 实测装载」这句不成立——该宿主线的一手装载证据 = 源码级逐符号核对 +
  S1 spike + dev-tree 实跑 + **本机 npm 发布形态实装启动**（2026-12-17，仍**不等于** CI 该列已实测；
  本机 node/npm = `22.21.0`/`10.9.4`，runner 一手回显 = `22.24.0`/`10.9.9`，同线不同补丁号）。
  死因一手定位 = **npm install 撞满超时被杀**（首次 run 撞 600 s；同 run 成功列 `0.3.0-rc.2`
  光 install 也要 ≈445 s），旧分类只取 stderr 首行 ⇒ 被误标成 `npm-unreachable`。〔main，未发布〕加固见
  `docs/verification-log.md` §5.9：install 预算 900 s 且两次尝试**共用同一笔预算**（挂钟实证：桩「首次
  20 s 快速失败、二次挂死」在 120 s 预算下，第 2 次的哨兵写的是剩余 84911 ms 而非满额（收口后按
  最终码重测同形 = 84888 ms）；剩余不足 60 s
  不再重试；首次尝试总是起跑）、超时不重试、新增 `npm-timeout` 分类取合并输出**末尾** 600 字符、workflow 加
  `NPM_CONFIG_FETCH_*`（retries 3），并把两列 npm 拆成 `verify-npm` 的**并行 matrix**（`fail-fast: false`；
  一手教训 = run `50030766748` 里下限列 exit 2 直接终止作业，当前线列整跑 0 次命中），作业超时随之定为
  **30（gate）/ 55（verify-npm）/ 40（publish）**——单作业上界只须含**一列**，但该列的两笔都要算：
  npm 装与 verify-install 的**列内相位**（`plugin add` 300 s / `dump-config` 120 s / boot 180 s /
  4 次 fetch ×30 s ≈ 12 min/列，常量在 `scripts/verify-install.mjs:100-104`）；预算另做成 env 旋钮
  `DSH_NPM_VIEW_TIMEOUT_MS` / `DSH_NPM_INSTALL_TIMEOUT_MS`（越界 exit 1），失败标题附 npm 自身 debug
  日志的末尾记录行——下限列的 `DSH_NPM_INSTALL_TIMEOUT_MS=1500000` 是**标定尝试而非实测结论**。**加固后的 CI
  实测已回填（run `50030766748`）：诊断面达成（该列如实报 `npm-timeout`、`exit 2`、902 s 撞满预算），
  稳定面未达成（runner 冷缓存的 install 仍需 >900 s）——该列口径是「已加固、CI 仍红且原因可读」，
  既不记 pass，也不说「CI 已实测通过」。**

- **两代宿主校验语义（不变）**：0.2.1 线起（rc.2 世代）宿主为 engines-first——manifest 声明
  `engines.dsh` 时由它单独裁决（`includePrerelease:true`），peerDependencies 不参与；0.2.0 及更早为
  peer-only——忽略 engines、按 peerDependencies 裁决，旧宿主上 **host 半拒载、UI 半照常载入**，
  识别特征 = 「Git 入口在、状态永远『Git…』（`header.checking`）、所有 git/\* RPC 失败」。出路：升级 dsh ≥ 0.2.3-alpha.2，
  或 `dsh plugin allow-version` + `--accept-risk` 豁免（风险自担：豁免只救 host 半装载，运行期行为未验证）。

- **peer 加法对齐**：peerDependencies 追加 0.2.3 线（dsh-llm / dsh-timeout / dsh-typert-protocol：
  发布面为 `^0.2.1-rc.5 || ^0.2.2-alpha.2 || ^0.2.3-alpha.2`；cordis 追加 `~4.2.0-alpha.1`），旧区间保留——
  engines 才是 engines-first 宿主的真实闸门，peer 只服务 peer-only 世代的安装期裁决，收窄区间没有 gate 覆盖。
  `main` 在此基础上再追加 `|| ^0.3.0-rc.2`〔main，未发布〕。

- **verify 下限闸（0.5.0 新增）**：低于声明下限的 `DSH_SPEC` 列**不安装不启动**，RESULT 记
  `SKIPPED-ENGINES-FLOOR`、退出码 0、**永不记 pass**；`DSH_VERIFY_ALLOW_SKIP` 不适用（它是 npm 不可达的
  skip 纪律，不是下限豁免）。同闸 fail-closed 分支：`DSH_SPEC` **未钉精确版本**（dist-tag / 区间 / 无版本，
  装前无法判定下限）时同样不安装不启动，记 `SKIPPED-FLOOR-UNVERIFIED`（exit 0、永不记 pass）——
  否则 `latest` 解析到下限之下会被静默安装并启动。

- **devDeps 维持 0.2.2-alpha.2**（S1 结论）：0.2.2-alpha.2 的生成器已认 lookup（描述符产物实证），
  无需升级、无需重 vendored `packages/typert-protocol`。

- **engines 不被 0.1.x 强制（上游缺口，如实登记）**：0.1.x 宿主不读 `engines.dsh`（已实证），
  声明收紧对它们没有运行时强制力——低于下限的旧宿主可能静默装上插件、在装载期才拒载，
  只能靠本段口径自律。

## 2. 更新插件后为什么必须重启宿主

DSH 的 `typert-loader` 对已导入的 Typert manifest 做**进程级缓存**：页面刷新只替换浏览器端 bundle，
不会更新宿主仍持有的旧描述符。0.4.0 → 0.5.0 把 50 个方法的 wire 首参改成 `gitRepoScopeId`；
不重启宿主时新 client 会收到 `gateway/arguments-invalid: unexpected "gitRepoScopeId"`。
**完全退出并重新启动 `dsh web`** 即可。〔main，未发布〕RPC 层还会用 `ping.protocolVersion` 识别这种失配
并显示 `client/host-outdated`（明确要求重启 DSH），`refresh.hint` 覆盖「先刷新、仍无效则重启」——
发布面 `v0.5.0` 没有握手自动识别（一手复核：`git grep -n protocolVersion v0.5.0 -- packages/host/src` = 0 命中），
只能靠本段人工纪律。

## 3. npm 发布机制与锚定链

**一个包**发布到 npm（tag 驱动：推 `v*` 标签 → GitHub Actions 门禁（typecheck/test/build + verify
安装矩阵 npm 列）→ 自动 `pnpm publish`，见 `.github/workflows/release.yml`）。dist-tag 按版本形态选：
预发布版本（如 `0.4.0-rc.0`）发到 `next`，正式版发到 `latest`——单包版的 `0.4.0` 才接管 `latest`，
此前的 `latest = 0.3.0` 仍是双包形态。现网实况（2026-12-17 `npm view dsh-gitkit dist-tags` 实测）：
`latest = 0.5.0`、`next = 0.4.0-rc.0`。

**发布锚定**：tag `v<version>`、根与 `packages/host` 两份 manifest 的 `version`、根 description 与
`README.md` 的版本号在 push CI 构建门禁中断言同值；`workflow_dispatch` 手动补发通道自带 fail-closed
锚定步——两份清单版本必须相等、tag `v<version>` 必须存在且解析到本次 checkout 的 commit，否则拒发
（Publish 不执行）。历史注记（如实）：npm 上的 0.1.1 是锚定恢复前的唯一例外——它自 main HEAD 提交
266d1cf 经手动通道发布，与 tag `v0.1.1` 内容不一致（tag 版 host `files` 缺 `lib/*.d.ts`、当时的 client 包
devDependencies 为本机绝对路径）；0.1.2 起恢复『已发布 == 已打 tag』。

**NPM_TOKEN 口径（v0.3.0 三轮实证，2026-11-18）**：secret 必须是**可直发、免 OTP、非 staging-only**
的 token（Classic `Automation` 类型或等价 granular）——失效/过期 token 的 publish PUT 被 npm 伪装成
`404 Not Found`（v0.2.0 时期有效的 token 八天后即此形态）；staging-only token 报 `403 E_STAGE_REQUIRED`；
带 2FA 强制的 token 报 `ERR_PNPM_OTP_NON_INTERACTIVE`。发布后侦探步（tarball 逐字节比对）对 client bundle
内置 CSS 源路径有归一豁免（`scripts/verify-release-tarball.mjs` 头注）；本地补跑侦探前必须先
`pnpm run build`（包无 prepack——陈旧 lib 会产出假阳性）。

## 4. 包形态沿革与旧包处置

- **单包合并（2026-11-23）**：host 与 web 两半并入**同一个 npm 包 `dsh-gitkit`**，原 `dsh-gitkit-ui` 与
  安装薄包 `dsh-gitkit-bundle` 退役；仓库由一个发布包 + 一个 vendored 类型面包组成（pnpm workspace）。
- **`dsh-gitkit-ui` 弃用已完成**（不再是将来时）：registry 实测 `npm view dsh-gitkit-ui deprecated`
  已带文案「已并入 dsh-gitkit。自 dsh-gitkit@0.4.0 起只需安装 dsh-gitkit；升级前请先从 profile 移除
  dsh-gitkit-ui。历史版本仍可用于旧双包安装，但不再更新。」（2026-12-17 复核）。已发布的
  0.0.0-stage / 0.1.1 / 0.2.0 / 0.3.0 四个版本**不下架、不删除**（npm 不允许重发同版本，删除会破坏
  既有 profile 的可重装性）；`latest` 停在 0.3.0。执行过的命令：

  ```bash
  npm deprecate "dsh-gitkit-ui@*" "已并入 dsh-gitkit。自 dsh-gitkit@0.4.0 起只需安装 dsh-gitkit；升级前请先从 profile 移除 dsh-gitkit-ui。历史版本仍可用于旧双包安装，但不再更新。"
  ```

- **`dsh-gitkit-bundle` 从未发布到 npm**（2026-12-17 实测 `npm view dsh-gitkit-bundle version` = 404）。
  因此「卸载旧薄包」的迁移步骤**只适用于当年用 `file:` 装过该薄包的 profile**，不是 npm 用户的迁移步骤。

- **npm 包页（`packages/host/README.md`）的历史口径**：发布版页面仍写 `>=0.2.1-rc.5` 与「重启 dsh
  **或 patchReload）即生效**」，与自身 `engines.dsh >=0.2.3-alpha.2` 矛盾。〔main，未发布〕该页已在
  2026-12-17 门面重构轮重写为双语产品页并纠正这两处，但 registry 上的页面要等**下一次发布**才会替换——
  按「不为文档单独发 0.5.1」的决定，**引用 npm 页现状当作已发布事实是不对的**。本仓库这份门面按
  main 口径书写。

## 5. 相关文档

- 门面摘要：`README.md` §2 / `README.zh-CN.md` §2
- 实跑与验收记录（含各列退出码）：`docs/verification-log.md`
- 限制全集：`docs/known-limitations.md`
- 接口与配置权威：`docs/capability-spec.md`
