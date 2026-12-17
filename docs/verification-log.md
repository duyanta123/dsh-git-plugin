# 门禁实跑台账（verification log）

本文件是**实跑记录的唯一权威落点**，由 2026-12-16 版 README 的 §6（五张实跑表）与 §4
（工具链与 verify 口径段）原样平移：逐条保留**实测日期、命令形态与退出码结论**。
现行门面的 §5「证据」只给摘要，细节在此。凡标 **〔main，未发布〕** 的记录对应 `main` 上的迭代，
**不在**已发布的 npm `dsh-gitkit@0.5.0`（tag `v0.5.0` = commit `92ec268`）里。

纪律不变：**结果只以实跑回填、不预设通过**（自 0.1.2 起）；未执行 = 不记 pass；skip ≠ pass。

---

## 1. 工具链（本机实测）

| 组件 | 版本 | 备注 |
|---|---|---|
| Node | v22.21.0 | dsh 树自身要求 ≥24.9.0，但宿主启动与插件装载在 node 22 实测可用 |
| pnpm | 11.8.0 | 根 `packageManager` 钉死；CI 用 `corepack enable` |
| git | 2.55.0.windows.2 | 本发布版本的实测 git |
| 环 | Windows + Git Bash | 见下方「Windows shell 语法」 |

dsh 源码树默认取 `D:\DeepSeekHarness`（可用环境变量 `DSH_TREE` 改指向），**只读参照**——
本仓库从不写入该树。门禁命令面（`typecheck` / `build` / `test` / `check:locale` /
`verify:load` / `verify:install`）的权威清单在 `CONTRIBUTING.md`，本文件只登记**跑出来的结果**。

## 2. verify 矩阵列口径

列解析见 `scripts/verify-target.mjs` 头注（`verify:install` / `verify:load` 同构消费）：

```bash
node scripts/verify-install.mjs                                    # 缺省 = dev-tree 列（被测 CLI = DSH_TREE 源码入口，断言面全严格）
DSH_SPEC=@deepseek-ai/dsh@0.2.3-alpha.2 node scripts/verify-install.mjs   # npm 列（npm view 探活 + 临时 prefix 安装后裸启动）
DSH_BIN=<dsh包根>/lib/bin.js node scripts/verify-install.mjs       # 现成可执行列（与 DSH_SPEC 同设 → exit 1）
```

- 退出码纪律：0=pass / 1=fail / 2=skip（npm 列 npm-cli.js 缺失或 view|install 失败且未设
  `DSH_VERIFY_ALLOW_SKIP=1`；设 ALLOW 时 exit 0 但 RESULT 行 outcome=SKIPPED-ALLOWED——skip 永不记 pass）。
- **`verify:load` 的流面降级（0.5.0）**：`followStatus` 流/上行相依赖运行时全局 WebSocket 的 `headers`
  选项（Node ≥24 实测支持）；能力探针判定不支持时该相**未跑**，整体记 `outcome=PASS-DEGRADED`、
  RESULT 行带 `stream=NOT-RUN`、默认 exit 1（仅 `DSH_VERIFY_ALLOW_SKIP=1` 时 exit 0）——**永不记 PASS**。
- **engines 下限闸（0.5.0）**：`DSH_SPEC` 钉的版本**低于**本包 `engines.dsh` 下限（`>=0.2.3-alpha.2`）时，该列
  **不安装不启动**，RESULT 行 outcome=`SKIPPED-ENGINES-FLOOR`、exit 0——**永不记 pass**，且
  `DSH_VERIFY_ALLOW_SKIP` 不适用（那是 npm 不可达的 skip 纪律，不是下限豁免）。`DSH_SPEC` 未钉精确版本
  （dist-tag / 区间 / 无版本）时装前无法判定下限 ⇒ 同闸 fail-closed 拒绝，outcome=`SKIPPED-FLOOR-UNVERIFIED`、
  exit 0、永不记 pass。现成可执行列（`DSH_BIN`）同闸适用（宿主版本取 `<pkgRoot>/package.json` 的 `version`）；
  **dev-tree 列不设下限闸**（残余缺口，如实登记：被测对象就是本机参照源码树，指向旧树时该列结果不可作为
  「下限之上可装载」的证据）；下限本身不可解析（manifest 无 `>=` 形态）时 npm/bin 列 **fail-closed 抛错**
  （exit 1）——闸门不可静默停用。两条既有观测列（NEGATIVE_SPECS：`0.1.7-rc.2`、`0.2.1-rc.2`）均低于新下限
  ⇒ 由本闸接管；观测列分支（KNOWN-UNSUPPORTED / PASS-UNEXPECTED 双结局合法、纯记录式）保留给 **≥ 下限**的
  已知不支持形态。
- **Windows shell 语法**：`VAR=… node …` 前缀式只在 Git Bash / POSIX shell 生效。PowerShell 用
  `$env:DSH_SPEC='@deepseek-ai/dsh@0.2.3-alpha.2'; node scripts/verify-install.mjs`（跑完
  `Remove-Item Env:DSH_SPEC` 清除，残留会让后续命令意外落入 npm 列）；cmd 用
  `set "DSH_SPEC=@deepseek-ai/dsh@0.2.3-alpha.2" && node scripts\verify-install.mjs`。

## 3. `verify:load` 与 `verify:install` 的分工

- `verify:load`：开发者回归（覆盖深，跑得慢，装单包）；
- `verify:install`：发布冒烟（用户安装形态，装一个包；**两相各一轮**——working-copy 相 + clean-clone 相，
  clone 相取已提交 HEAD、在 clone 内 `pnpm install --frozen-lockfile` + build 后走同一断言链；
  断言清单见脚本头注）。
- 两者都会创建临时 `DSH_HOME` 与夹具仓库并在结束时 taskkill 宿主进程树、删除临时目录。
- 测试范式：真实临时 git 仓库 + world 重读断言（照 dsh `workspace-changes/tests/support.ts`）。
- CI 侧（`windows-latest`）：`pnpm install --frozen-lockfile` → `typecheck` → `check:locale` → `test`
  → `build` → verify 安装矩阵 npm 列；CI 显式设 `DSH_VERIFY_INSTALL_SKIP_CLONE=1`，**clean-clone 相始终是
  本地发布门禁**〔main，未发布：`check:locale` 步与双 npm 列在发布面 workflow 里不存在，见
  `docs/host-compatibility.md` §3〕。

## 4. 规模口径（测试面）

| 口径 | 发布面 tag `v0.5.0` | `main`〔main，未发布〕 |
|---|---|---|
| spec 文件数 | **77**（host 75 + root 2） | **78**（host 76 + root 2） |
| 用例数 | 1388（`e26a17f` 记录口径，随后 `bdbced2` 推到 1397） | **1397**（2026-12-16 与 2026-12-17 三次实跑均为 1397，见 §5.5 / §5.6 / §5.7） |
| locale 键数（zh 权威） | **416** | **420** |
| `@Remote` 方法 / lookup / 豁免 | 56 / 50 / 6 | 56 / 50 / 6（同） |
| `git/*` 域码 | 40 | 40 |
| Config 键 | 32 | 32 |

## 5. 实跑回填表

表内 `§N` 记号沿用回填当日原文：**未写文件名的 `§N` 指 `docs/v3-implementation-plan.md`**
（§6.7 / §7.6 / §7.7-4 均已核对存在）；带全路径者按路径读。

### 5.1 v0.2.0 发布终检（2026-11-10）——全绿

下表为 **v0.2.0 发布终检（2026-11-10）实跑回填：全绿**——结果以实跑回填
（0.1.2 起一律以实跑回填、不预设通过的纪律不变）；release.yml 在每次 `v*` 标签发布前按同口径
复跑门禁（typecheck → check:locale → test → build + verify 安装矩阵 npm 列——同时钉声明下限
`@deepseek-ai/dsh@0.2.3-alpha.2` 与当前运行线 `@deepseek-ai/dsh@0.3.0-rc.2`）。
〔main，未发布：上句的 `check:locale` 步与「双 npm 列」属 `main`；发布面 `v0.5.0` 的
`ci.yml` / `release.yml` 只有下限一列且不含 `check:locale`，见 `docs/host-compatibility.md` §3〕
verify 矩阵列口径见上方 §2。

| 门禁 | 命令 | 结果 |
|---|---|---|
| typecheck | `pnpm --dir dsh-git-plugin run typecheck` | **exit 0**（v0.2.0 终检实测回填） |
| test | `pnpm --dir dsh-git-plugin run test` | **exit 0，820 用例全过**（v0.2.0 终检实测回填；57 文件 = 26 host + 29 client + 2 root） |
| build | `pnpm --dir dsh-git-plugin run build` | **exit 0**（v0.2.0 终检实测回填） |
| check:locale | `pnpm --dir dsh-git-plugin run check:locale` | **exit 0**（v0.2.0 终检实测回填） |
| verify:load | `pnpm --dir dsh-git-plugin run verify:load` | **未回填**（本次终检回填未含本项，结果未提供——不预设通过；真实网络/凭证路径人工走查不进自动门禁） |
| verify:install | `pnpm --dir dsh-git-plugin run verify:install` | **dev-tree 列两相 PASS**（working-copy 相 + clean-clone 相，v0.2.0 终检实测回填；npm 列与现成可执行列本次回填未含；clean-clone 相为本地发布门禁，CI 设 `DSH_VERIFY_INSTALL_SKIP_CLONE=1` 跳过） |

### 5.2 v0.3.0 批次五收口实跑（2026-11-18，本机 dev-tree 列）

**v0.3.0 批次五收口实跑（2026-11-18，本机 dev-tree 列；发布终检以 tag 批实跑为准）**：

| 门禁 | 命令 | 结果 |
|---|---|---|
| typecheck | `pnpm run typecheck` | **exit 0**（typert 生成 + 三 tsc） |
| test | `pnpm test` | **exit 0，1042 用例全过**（65 文件 = 31 host + 32 client + 2 root；V3 五批增量含冲突/merge-rebase/agent-tools/checkpoints/automation spec） |
| build | `pnpm run build` | **exit 0**（client bundle 755734 bytes；四 manifest 0.3.0 + 根 description/README 锚同文——build-client.mjs fail-closed 链通过） |
| check:locale | `pnpm run check:locale` | **exit 0**（376 键 zh 权威，en aligned；23 tsx 无裸串） |
| verify:load | `node scripts/verify-load.mjs` | **RESULT: outcome=PASS**（dev-tree 列；五批断言面全跑——含 agentTools 两相位、checkpointDiff 负路径、automationStatus 形状；checkpointList 降级 WARN 为 §6.7 预登记口径非失败） |
| verify:install | — | **未回填**（发布批动作——随 tag `v0.3.0` 流程执行 dev-tree 两相 + npm 列，§7.7-4） |

### 5.3 单包合并验收实跑（2026-11-24，本机；候选版 `0.4.0-rc.0` 的发布前门禁）

| 门禁 | 命令 | 结果 |
|---|---|---|
| install | `pnpm install --frozen-lockfile` | **exit 0**（lockfile 只剩 `packages/host`、`packages/typert-protocol` 两个 importer） |
| typecheck | `pnpm run typecheck` | **exit 0**（typert 生成 + 三 tsc） |
| test | `pnpm test` | **exit 0，1147 用例全过**（71 文件 = 32 host + 37 client + 2 root；默认 6 worker 一次通过，289 s） |
| build | `pnpm run build` | **exit 0**（client bundle 754452 bytes；单包发布面 fail-closed 检查通过） |
| check:locale | `pnpm run check:locale` | **exit 0**（376 键 zh 权威，en aligned；29 tsx 无裸串） |
| pack | `npm pack --dry-run --ignore-scripts`（`packages/host`） | **128 文件**（lib 120 / locale 2 / 顶层 6），12 个必需条目在场，无 src/tests/node_modules/tsconfig |
| verify:load | `pnpm run verify:load` | **RESULT: outcome=PASS**（dev-tree 列；单次 `file:` 安装即得 host + client，boot 图 client 条目 inject 8 项且不含自身；checkpointList / automationStatus 降级 WARN 为预登记口径非失败） |
| verify:install | `pnpm run verify:install` | **dev-tree 列两相 PASS**（working-copy + clean-clone；dump-config 插入行位于 `# == dsh-gitkit` 层下，无退役行） |
| verify:install（npm 列） | `$env:DSH_SPEC='@deepseek-ai/dsh@0.2.1-rc.5'; node scripts/verify-install.mjs` | **npm 列两相 PASS**（未设 `DSH_VERIFY_INSTALL_SKIP_CLONE` / `DSH_VERIFY_ALLOW_SKIP`；该宿主版本的 dump-config 不带层标签，按列降级为全文 id 行判据） |

### 5.4 0.5.0 会话级改造验收实跑（2026-12-11 复跑，本机）

**0.5.0 会话级改造验收实跑（2026-12-11 复跑，本机；当时 0.5.0 尚未发布，随后已打 tag `v0.5.0` 并发布 npm `dsh-gitkit@0.5.0`）**：

| 门禁 | 命令 | 结果 |
|---|---|---|
| typecheck | `pnpm run typecheck` | **exit 0**（typert 生成 + 三 tsc） |
| test | `pnpm test` | **exit 0，1303 用例全过**（73 文件 = 33 host + 38 client + 2 root；279.38 s；含 2026-12-11 新增的 A2「同一调用链 repoRoot 字面相等」断言） |
| build | `pnpm run build` | **exit 0**（落盘 `packages/host/lib/client.js` **929357 bytes**，脚本按字节口径打印；单包发布面 fail-closed 检查通过，dsh-gitkit@0.5.0，host + client 两面、一条 insert 行、许可三件在场） |
| check:locale | `pnpm run check:locale` | **exit 0**（381 键 zh 权威，en aligned；29 tsx 无裸串） |
| verify:load | `pnpm run verify:load` | **RESULT: outcome=PASS**（dev-tree 列 `D:\DeepSeekHarness`；lookup 严格描述符 `gateway/input-invalid (field=gitRepoScopeId)`、旧客户端 `gateway/arguments-invalid`、`diffScope` 改名往返、followStatus R1 首帧 + R5 上行 `refresh`、scope-unavailable 读拒 + 写拒零审计 + 豁免 `git/ping` 仍可服务；stream 面真跑 ⇒ 非 `PASS-DEGRADED`；`checkpointList entries=[]` 与 `automationStatus lastActions=[]` 两处 WARN 为 `docs/v3-implementation-plan.md` §7.6 预登记的 status-only 降级口径，非失败；2026-12-10 实跑，本轮改动仅测试文件与 verify-install 脚本、未触及 host/client 源，未复跑） |
| verify:install | `pnpm run verify:install` | **dev-tree 列两相 PASS**（2026-12-11；working-copy 相 served client bundle **929424** bytes = 落盘 `lib/client.js` 929357 + 67 combo trailer，rev `fc24b87cabd3`；clean-clone 相 served **929450** bytes，rev `f27c36f4d80d`，clone 内 `pnpm install --frozen-lockfile` + `pnpm run build` 后走同一断言链；**两相均 served 与落盘逐字节相等断言通过**；dump-config 插入行位于 `# == dsh-gitkit` 层下，无退役行；`RESULT: outcome=PASS exit=0 target=dev-tree: D:\DeepSeekHarness`） |
| verify:install（npm 列） | `$env:DSH_SPEC='@deepseek-ai/dsh@0.2.3-alpha.2'; node scripts/verify-install.mjs` | **npm 列两相 PASS**（2026-12-11 本机；未设 `DSH_VERIFY_INSTALL_SKIP_CLONE` / `DSH_VERIFY_ALLOW_SKIP`；working-copy served 929424 / clean-clone served 929450，均逐字节断言通过，无 WARN；`RESULT: outcome=PASS exit=0 target=npm: @deepseek-ai/dsh@0.2.3-alpha.2`） |
| engines 下限闸行为 | `DSH_SPEC=@deepseek-ai/dsh@0.2.1-rc.2` / `@0.1.7-rc.2` / `@latest` / 无版本 + `node scripts/verify-install.mjs` | 前两项 **SKIPPED-ENGINES-FLOOR**（低于 `engines.dsh >=0.2.3-alpha.2`），后两项 **SKIPPED-FLOOR-UNVERIFIED**（未钉精确版本、装前不可判定）——四者均在装前短路（不安装不启动）、exit 0、永不记 pass，`DSH_VERIFY_ALLOW_SKIP=1` 不改变结局 |

### 5.5 0.5.0 协议握手 / 体验加固迭代实跑（2026-12-16）〔main，未发布〕

**〔main，未发布〕0.5.0 协议握手 / 体验加固迭代验收实跑（2026-12-16，本机；对应 `main` 上的握手与体验加固迭代 —— 该迭代不在已发布的 0.5.0 里，见 `CHANGELOG.md` 的 `[Unreleased]`）**：

| 门禁 | 命令 | 结果 |
|---|---|---|
| typecheck | `pnpm run typecheck` | **exit 0**（typert 生成 + 三 tsc） |
| check:locale | `pnpm run check:locale` | **exit 0**（420 键 zh 权威，en aligned；30 tsx 无裸串；locale 资产镜像一致） |
| test | `pnpm run test` | **exit 0，1397 用例全过**（78 文件 = 33 host + 43 client + 2 root；380.91 s；含协议握手 / 状态视图 / 聚焦刷新回归） |
| build | `pnpm run build` | **exit 0**（落盘 `packages/host/lib/client.js` **971163 bytes**；单包发布面 fail-closed 检查通过，dsh-gitkit@0.5.0） |
| verify:install（npm 列 · 0.3.0-rc.2） | `DSH_SPEC=@deepseek-ai/dsh@0.3.0-rc.2` + `DSH_VERIFY_INSTALL_SKIP_CLONE=1 node scripts/verify-install.mjs` | **working-copy PASS**（ping `protocolVersion=1`；served client bundle 971230 bytes = 落盘 + 67 combo trailer，逐字节一致；`RESULT: outcome=PASS exit=0`；clean-clone 按 skip env 跳过） |
| verify:install（npm 列 · 0.2.3-alpha.2） | `DSH_SPEC=@deepseek-ai/dsh@0.2.3-alpha.2` + `DSH_VERIFY_INSTALL_SKIP_CLONE=1 node scripts/verify-install.mjs` | **working-copy PASS**（同断言链；`RESULT: outcome=PASS exit=0`；clean-clone 按 skip env 跳过） |
| 升级失配回归 | `pnpm exec vitest run packages/host/tests/client/remote-mount.spec.ts` 等 | **通过**：假旧宿主（ping 无 `protocolVersion`）下普通 RPC 与 followStatus 流迭代的 `gateway/arguments-invalid` 均归一化为 `client/host-outdated`；新宿主协议匹配时保留原错误码。另由 `ping.spec.ts` 钉 `protocolVersion = GIT_PROTOCOL_VERSION`、`error-map.spec.ts` 钉 `refresh.hostOutdated`、`focus-refresh.spec.ts` 钉 focus/visibility 去抖、`changes-view-model.spec.ts` 钉错误/加载态与 `hasSnapshot` |

**本轮未做/未验证**：Phase 3 性能收敛（同 repoRoot 分片合并、autoFetch 会话化）按约定留待下一轮；
真实浏览器手测聚焦刷新/刷新按钮未做（组件静态渲染与纯函数测试覆盖）；`verify:load` 未重跑
（Node 22 下 WebSocket headers 探针会降级，本轮以 `verify:install` 两列实际宿主加载 + `ping`/`status`
往返覆盖）。

### 5.6 双语门面重构轮实跑（2026-12-17，本机；本轮改动为文档/注释/图片）

串行执行（同一时刻只跑一道门禁、不挂并发代理，避免争用 `packages/host/lib/` 与真实 git 用例超时），
日志落 `C:\Users\duyan\AppData\Local\Temp\dsh-gates-20261217\`（`results.txt` 记逐道退出码）。

| 门禁 | 命令 | 结果 |
|---|---|---|
| typecheck | `pnpm run typecheck` | **exit 0**（10:18:21→10:18:41，20 s；`build:host` + root/host/host-client 三处 tsc） |
| check:locale | `pnpm run check:locale` | **exit 0**（420 键 zh 权威，en aligned；locale 资产镜像一致；30 tsx 无裸串） |
| test | `pnpm test` | **exit 0，1397 用例全过**（**78 文件通过 (78)**；Duration 179.78 s = transform 5.14 s / import 24.91 s / tests 1016.65 s） |
| build | `pnpm run build` | **exit 0**（落盘 `packages/host/lib/client.js` **971163 bytes**，与 §5.5 逐字节同尺寸——本轮只动文档与注释，bundle 面未变；单包发布面 fail-closed 检查通过，含根 `README.md` 的 `v0.5.0` 字面锚） |
| verify:load / verify:install | — | **本轮未执行**（不当作通过）：两者需真实宿主与 profile，而本轮约束把 `C:\Users\duyan\.dsh` 定为只读；改动面不含 RPC 面、manifest 字段或 client 源，发布面锚定由 build 的 fail-closed 链覆盖 |

### 5.7 提交后推送前复跑（2026-12-17，本机；HEAD `4aee9e0`）

本轮 7 个提交（`008140d`…`4aee9e0`）全部落盘、工作区干净后，按推送门禁再串行跑一遍四道门
（日志落 `/tmp/tmp.PcCvYW07uk/`，逐道退出码见其 `results.txt`；同一时刻只跑一道，不挂并发代理）。

| 门禁 | 命令 | 结果 |
|---|---|---|
| typecheck | `pnpm run typecheck` | **exit 0**（14:30:28→14:30:46，18 s） |
| check:locale | `pnpm run check:locale` | **exit 0**（zh 权威 420 键、en aligned；locale 资产镜像一致；30 tsx 无裸串） |
| test | `pnpm test` | **exit 0，1397 用例全过 / 78 文件通过 (78)**（Duration 181.69 s = transform 5.13 s / import 22.40 s / tests 1030.68 s） |
| build | `pnpm run build` | **exit 0**（`packages/host/lib/client.js` **971163 bytes**，与 §5.5 / §5.6 逐字节同尺寸；单包发布面 fail-closed 检查通过，含根 `README.md` 的 `v0.5.0` 字面锚） |
| verify:load / verify:install | — | **仍未执行**（不当作通过）：约束同 §5.6——`C:\Users\duyan\.dsh` 只读，且本轮改动面不含 RPC 面 / manifest 字段 / client 源 |

推送后由 GitHub Actions（`.github/workflows/ci.yml`，`windows-latest`）在远端复跑同一链，结果按实况回填。

口径边界：本表测的是 HEAD `4aee9e0`。其后的提交只改 `CHANGELOG.md` 与本文件的台账行——无门禁读取路径
（`scripts/build-client.mjs` 的 fail-closed 锚只读根 `README.md`，本轮门面此后未变；`grep -rn README --include=*.spec.ts`
只命中测试自建夹具，不读仓库门面），故不再重跑四道门；远端 CI 会在最终 HEAD 上完整复跑。

### 5.8 远端 CI 实跑回填与 skip 退出码缺陷（2026-12-17，run `49993565743`，HEAD `0e32a7e`）

推送 `origin/main` `11be0c8..0e32a7e`（0/0 分歧）后由 Actions 观测：workflow `ci`、`windows-latest`、
job `gate`，06:38:05Z 起、07:01:22Z 结束，`gh run watch` exit 0，run 结论 **completed / success**。
逐步实况（`gh run view --log` 一手取）：

| 步 | 结论 | 一手观测 |
|---|---|---|
| Install / Typecheck / Check locale / Test / Build | success | 与 §5.7 本机同链 |
| Verify install（npm 列 · `@deepseek-ai/dsh@0.2.3-alpha.2`） | **步 success，实为 skip** | `[verify-install] SKIP (exit 2): npm-unreachable: npm install --prefix … failed for @deepseek-ai/dsh@0.2.3-alpha.2`（06:42:33Z→06:52:35Z，≈10 min）+ `RESULT: outcome=SKIPPED exit=undefined` —— 该列**未装成宿主、未启动**，不得记 pass |
| Verify install（npm 列 · `@deepseek-ai/dsh@0.3.0-rc.2`） | success（真跑） | host booted `http://127.0.0.1:54336`（token acquired）、装载标记 `GitService active` present、served HTML 含 `dsh-gitkit` client 入口、bundle **971229 bytes** = 盘上 `lib/client.js` + 67 combo trailer（rev `2cb09cbd1fc2`）、`ping` → `git version 2.56.1.windows.2 protocolVersion=1`、`status` → ready snapshot、`phase result: outcome=PASS exit=0`；clean-clone 相按 CI 侧 `DSH_VERIFY_INSTALL_SKIP_CLONE=1` 跳过（既有口径，非本轮新增） |

**假绿根因（已修）**：`applySkipDiscipline` 返回 `{ outcome, exit }`，两处顶层 catch 却按
`{ outcome, exitCode }` 解构 ⇒ `exitCode` 取到 `undefined` ⇒ `process.exitCode = undefined` ⇒ 退出 0，
`ci.yml` 的严格门被静默绕过。落点 `scripts/verify-install.mjs:630`、`scripts/verify-load.mjs:2239`
（相位级解构 `verify-install.mjs:525` / `verify-load.mjs:553` 原本带 `exit:` 重命名，行为正确）。
修复提交 `c4f4847`；本机走同一 SkipError 码路径实证：`verify-install` 与 `verify-load` 的 skip 均
**exit 2** 且 `RESULT: outcome=SKIPPED exit=2`；`DSH_VERIFY_ALLOW_SKIP=1` 仍 **exit 0** 且
`outcome=SKIPPED-ALLOWED`（永不记 pass）。

**下限列失败的性质 = runner 侧 npm 失败，不是引擎拒绝、也不是包缺失**：
`0.2.3-alpha.2` 与 `0.3.0-rc.2` 同样声明 `engines.node ^24.22.3 || >=26.13.1`，而 CI runner 一手回显
node `v22.24.0` / npm `10.9.9`（run 50030766748 的 EBADENGINE 行）、本机 shell node `v22.21.0` /
npm `10.9.4` —— **同为 22.x + npm 10.9.x 线，但不是同一补丁号**（此前本节写「CI 与本机同为
22.21.0」是未经一手核对的推断，已由 run 日志更正）；EBADENGINE 因此只是 warning：当前线列在
runner 自己的 22.x 上装成并启动过。
2026-12-17 本机用同 node 对同 spec 装临时 prefix **exit 0**（仅 EBADENGINE + deprecated 警告），
且该包 115 项依赖 registry 全部可解析（0 个 404）；CI 该步还伴随
`could not remove npm prefix … EBUSY: resource busy or locked`。故判为 GitHub runner 侧
npm/临时目录故障面，修复后再遇同类失败该列会 exit 2 让 CI 变红——那是预期信号，不是兼容性回归。

### 5.9 CI 下限列加固（2026-12-17，本机；紧接 §5.8）

§5.8 的下限列红料把死因锁定在 **install 超时被杀**（06:42:33Z→06:52:35Z = 正好 600 s），
而同一 run 的成功列 `0.3.0-rc.2` 光 install 就用 ≈445 s（06:52:41Z→07:00:06Z）——
旧预算对 runner 冷缓存是「勉强不够」，不是「网络挂了」。据此改四处，全部 fail-toward-honest
（下表已含 2026-12-17 只读复核后的修正，复核条目见本节末）：

| 落点 | 改动 | 依据 |
|---|---|---|
| `scripts/verify-target.mjs` | `NPM_INSTALL_TIMEOUT_MS` 600 s → **900 s**；`NPM_VIEW_TIMEOUT_MS` 120 s → **180 s** | 成功列实测 ≈445 s，600 s 撞死；view 预算须大于 npm 单请求 fetch-timeout（120 s）+ 一次退避（10 s），否则 registry 卡顿时稳定被脚本计时器先砍，每跑都是 `npm-timeout` |
| `scripts/verify-target.mjs` | `npm view` / `npm install` 最多 `NPM_ATTEMPTS=2` 次尝试（间隔 15 s），**各次共用同一笔预算**（第一次尝试前定死 `deadline`，后续只拿剩余；不足 `NPM_ATTEMPT_MIN_BUDGET_MS=60 s` 不再起跑）；**超时不重试、spawn 失败不重试** | 复核发现「每次尝试独立计时」会让最坏耗时翻倍：非超时失败在 ≈899 s 到达仍可拿满 900 s，加 view 的 255 s ⇒ ≈34.5 min/列、两列 ≈69 min，直接越过 ci.yml 的 60 min。共用预算后 `NPM_*_TIMEOUT_MS` 才是真硬上限，文档里的作业预算推导才成立 |
| `scripts/verify-target.mjs` | install 加 `--no-audit --no-fund`；`classifyNpmFailure` 新增 **`npm-timeout`**、优先级 = 超时 > `spec-not-found` > `npm-unreachable`；证据从「stderr 尾 6 行取前 600 字符」改为「各次尝试合并输出取**末尾** 600 字符」；`spec-not-found` 由裸 `/E404\|not found\|404/` 收紧为锚定形 | 旧口径取首行 ⇒ EBADENGINE 警告顶掉真实死因（§5.8 的 `npm-unreachable` 就是这么来的）；`.slice(0, 600)` 会把最该看见的尾行（哨兵 / `npm error 404`）截掉；裸 `404` 会让端口 `127.0.0.1:4040`、版本 `1.404.0` 被误判成「钉的 spec 不存在」；超时排第一是因为被杀那一跑输出里什么杂串都可能出现 |
| `scripts/verify-target.mjs` | 预算改由 env 决定：`DSH_NPM_VIEW_TIMEOUT_MS` / `DSH_NPM_INSTALL_TIMEOUT_MS`（合法区间 60 s~60 min，越界或非法值**抛错 → exit 1**，不静默回落）；失败标题另附 npm 最新一份 debug 日志的末尾记录行（`npmLogsDir` 按 `<cache>/_logs` 优先，滤掉含 auth/token/password 的行） | 慢列（CI 下限列）要在**不改码**的前提下单独标定；被杀进程不打印收尾，光看 stdout 读不出砍在哪一段 |
| `.github/workflows/ci.yml` / `release.yml` | 两个 verify 步加 `NPM_CONFIG_FETCH_RETRIES=3`、`NPM_CONFIG_FETCH_TIMEOUT=120000`、`NPM_CONFIG_FETCH_RETRY_MAXTIMEOUT=30000`；下限列另设 `DSH_NPM_INSTALL_TIMEOUT_MS=1500000`；作业预算随编排走（串行单作业 60 → 75 → 90（ci）/ 115（release），第四轮拆并行 matrix 后 = **30 `gate` / 55 `verify-npm` / 40 `publish`**） | 让 npm 自己按退避重拉单个请求。retries 取 3（npm 默认 2）而非 5：单请求 120 s × (1+3) + 退避 ≈540 s 明显小于 900 s install 预算，取 5 的包络 ≈840 s 等于把超时从脚本层挪进 npm 层。串行版的推导是「下限列 view 180 s + install 1500 s ≈ 28 min、当前线列 ≈ 18 min ⇒ 两列求和，再加门禁链与列内相位」——75 那版**漏了列内相位**（第三轮自曝，见下表），补成 90/115 后仍留着结构性缺陷：一列红就终止作业，另一列根本不跑。拆成两条 matrix 腿后每腿只算自己那列的两笔（npm 装 + 列内相位 ≈12 min）加本作业 install/build ≈5 min 与起步 ≈2 min ⇒ ≈47 min，取 55；`gate` 只剩门禁链（实测 ≈7-10 min）取 30；`publish` 是锚定断言 + install/build + Publish + tarball 侦探（≈25 min）取 40。**下限列的 1500 s 是标定尝试而非实测结论**（runner 冷缓存到底要多久未知），1500 s 之前它撞满 900 s 仍没装完 |

**实证（本机，不联网即可复现的假 npm）**：桩脚本已入库为
`scripts/fixtures/fake-npm-cli.mjs`（头注列出全部十个形态与一条示例命令；不在 `files` 发布面、不在任何
tsconfig 的 include 面），以 `DSH_NPM_CLI_JS` 指向它走
`node scripts/verify-install.mjs` 的同一码路径，九个形态逐一命中（`okinstall` 除外——它走
下面「成功解析面」那条直调 `npmInstallToPrefix` 的用例），下表即**第三轮收口后按最终码重跑**的输出
（2026-12-17 19:09→19:23 +08:00，标题已是 `output tail:` 新形态）：

| 桩形态 | 期望并实测 |
|---|---|
| install 打印超时哨兵后 exit 1 | `SKIP (exit 2): npm-timeout: … after 1 attempt(s): 超时被杀（output tail: [attempt 1] … process timed out after 900000ms）`、`RESULT: outcome=SKIPPED exit=2`、**未重试** |
| install 以 `ECONNRESET` 快速失败 | 先 `[verify-target] npm install attempt 1/2 exit=1 … 15000ms 后重试`，再 `SKIP (exit 2): npm-unreachable: … after 2 attempt(s) … (output tail: [attempt 1] npm error code ECONNRESET \| [attempt 2] npm error code ECONNRESET)`、`exit=2` —— 两次尝试的输出都进分类，第一次的死因不被第二次顶掉 |
| install 以 `E404` 失败 | `SKIP (exit 2): spec-not-found: … after 2 attempt(s)`、`exit=2` |
| install **同时**打印超时哨兵与 `E404` | `SKIP (exit 2): npm-timeout: … after 1 attempt(s)` —— 超时优先级压过 404 杂串，实测分类不被带偏 |
| install 只打印 `ECONNREFUSED 127.0.0.1:4040 dependency SomeDep@1.404.0` | `npm-unreachable`（**不是** `spec-not-found`）—— 锚定正则的回归用例，旧 `/404/` 会误标 |
| install 打 6 行 140+ 字符噪声后以 `npm error code E404` 结尾 | 分类 `spec-not-found`，且打印的 output tail **末尾仍含 `npm error code E404`**（一手全文：`… (output tail: xxx…xxx \| npm http fetch GET …/dsh-4.tgz 200 xxx… \| …/dsh-5.tgz 200 xxx… \| npm error code E404)`，头部噪声被 600 字符窗截掉、尾部证据保住）—— 尾截（`.slice(-600)`）生效，旧 `.slice(0, 600)` 会把它截掉 |
| install 空输出 exit 1 | `npm-unreachable … after 2 attempt(s)`，合并输出为 `[attempt 1] \| [attempt 2]`，无异常抛出 |
| 超时桩 + `DSH_VERIFY_ALLOW_SKIP=1` | `SKIP-ALLOWED … outcome=SKIPPED-ALLOWED`、**exit 0**（仍永不记 pass） |

**真挂钟超时与「共用预算」的挂钟实证（非桩自报哨兵）**：把桩 `view` 改成永不返回（`setInterval`
保持事件循环），由脚本计时器 `killTree` 收割。四条实测（都用 `DSH_NPM_VIEW_TIMEOUT_MS` 把预算压到
分钟级，免得为验证计时器真等 15 min）：

| 桩形态 + 预算 | 一手输出 | 结论 |
|---|---|---|
| `FAKE_NPM_MODE=sleep`（view 永不返回），`DSH_NPM_VIEW_TIMEOUT_MS=90000` | 起 10:47:14 → `npm-timeout: … after 1 attempt(s) (budget 90000ms) … [verify-target] process timed out after 90000ms`、`exit=2`、**未重试** | `killTree` 在 win32 真能收掉挂死的 node 子进程；超时不重试 |
| `FAKE_NPM_MODE=slowfail`（第 1 次 20 s 后 `ECONNRESET`，第 2 次挂死），预算 `120000` | 首轮：起 10:51:54 → 终 10:53:59；收口后按最终码重跑：起 11:21:31 → 终 11:23:36 +0（挂钟 125 s）；`npm-timeout: … after 2 attempt(s) (budget 120000ms) … 超时被杀（output tail: [attempt 1] … ECONNRESET \| [attempt 2] … \| [verify-target] process timed out after `**`84888ms`**`，首轮同形测得 `84911ms`）` | **共用预算的证据**：第 2 次拿到的 `timeoutMs` = 120000 − 已耗 ≈35.1 s = **84888 ms**，不是满额 120000；挂钟总额钉在预算上（首轮缺陷「各自计时」在此形上会被读成 120000） |
| 同上 `slowfail`，预算 `60000` | `npm-unreachable: … after 1 attempt(s) (budget 60000ms)`、挂钟 41 s | **重试剩余预算 <60 s 不起跑**的闸生效：第 2 次被拒绝，标题按第 1 次的真实死因分类（`ECONNRESET` → unreachable），不把「没机会重试」伪装成超时 |
| `FAKE_NPM_MODE=sleep`，预算取合法区间**下限** `60000` | 起 11:02:26 → 终 11:03:32；`npm-timeout: … after 1 attempt(s) (budget 60000ms) … process timed out after 60000ms`、`exit=2` | 首次尝试不受该闸约束：预算压到区间下限也真跑了一次并被收割。修前形态是「零次起跑 + `budget 已用尽` 的假死因」——把文档承诺的 `[60 s, 60 min]` 下限变成陷阱（见下表末行） |

**入库桩的自证（`date -u` 11:09→11:23，即本机 19:09→19:23 +08:00，全部走库内路径
`scripts/fixtures/fake-npm-cli.mjs`）**：`notfound` / `both` / `timeout` / `bogus404` / `longout` /
`emptyfail` / `fastfail` 七个 install 形态 + `sleep`、`slowfail` 两个 view 形态 +
`DSH_VERIFY_ALLOW_SKIP=1` 组合全部重跑，皆命中期望分类（前九个 exit 2、ALLOW 组合 exit 0），
其中 `timeout` → `npm-timeout` 且 1 次尝试、`longout` → `spec-not-found` 且 tail 末尾含
`npm error code E404`、`bogus404` → `npm-unreachable`、`sleep` + 预算 60 s →
`timed out after 60000ms`、`slowfail` + 预算 120 s → `timed out after 84888ms`——即上表的结论
可由任何人离线复现。

**成功解析面（`npm view` 只吃 stdout）的直调证据**：`okinstall` 形态让 `npm install` 真的成功
（在 `--prefix` 下伪造 `node_modules/@deepseek-ai/dsh/lib/bin.js`），view 分支照常往 **stderr**
打一条 `npm warn EBADENGINE …` 再往 stdout 打版本号。直调导出函数
`npmInstallToPrefix('@deepseek-ai/dsh@0.2.3-alpha.2', <mkdtemp>, { env })` 实测回
`{"viewVersion":"0.2.3-alpha.2","cliArgs":["bin.js"]}` 且进程 **exit 0**（脚本
`%TEMP%\qoder-cli\probe-view-parse.mjs`，一次性探针、不入库）。口径如实：这条走的是**函数级**码路径，
不是 `verify-install` 整列——整列的 `npm column ready … → <version>` 行在桩下**永远不会打印**
（`okinstall` 之后还要真启宿主），所以先前把那条 ready 行写成本轮证据是不成立的，已按此更正。

**失败标题的 npm debug 日志尾**：按最终码重跑的 `fastfail` 全文里可见
`| npm 2026-12-17T10_48_09_757Z-debug-0.log tail: 4 silly config load:file:C:\Users\duyan\.npmrc ‖
5 silly config load:file:…\npm\etc\npmrc ‖ 6 verbose title npm root ‖ 7 verbose argv "root" "--global" ‖
8 verbose logfile logs-max:10 dir:…\_logs\2026-12-17T10_48_09_757Z- ‖ … ‖ 12 verbose node v22.21.0 ‖
13 verbose npm  v10.9.4 ‖ 14 verbose exit 0 ‖ 15 info ok`——即「从最尾往前收到总长 600 封顶、
每行再截 200」的最终形态（`8 …757Z-` 那行就是被 200 字符截断的实例，宁截行不丢行）。口径如实：
桩形态下这份日志是 `_logs` 里**当前最新**的一份（来自此前真实 npm 调用，不是本次桩），它证明的只是
「取文件 + 滤凭据 + 截尾」这条码路可用；真实 CI 失败里 npm 自己会写这份日志，最新一份即被砍的那次调用。
含 `auth` / `token` / `password` 的行与 `//user:pass@` 形态的内联凭据 URL 一律滤除（本轮补了后者，
过滤面是行级、未做值级脱敏——登记为已知边界）。

npm env 覆盖形态亦一手核对（本机 shell node `v22.21.0` + 自带 npm `10.9.4`；CI runner 为
node `v22.24.0` + npm `10.9.9`，同线不同补丁号）：
**空 `NPM_CONFIG_*` 环境**下 `npm config ls -l` 回显默认 `fetch-retries = 2` /
`fetch-retry-maxtimeout = 60000` / `fetch-timeout = 300000`；带上 workflow 那三个变量后回显
`fetch-retries = 3` / `fetch-retry-maxtimeout = 30000` / `fetch-timeout = 120000`
（前一次核对时 shell 里已带着 env，只能证明映射、证不了默认值——本次补齐）。

**本节的加固分三轮（如实登记，不改写首轮口径）**：首轮 = 提交 `5f7384c`（2026-12-17 已 push），
随后一次只读复核在**同一份 diff** 上挑出两处高危、三处中危；第二轮修正后又跑了一次只读复核，
再挑出一处高危（作业预算）与若干中低危。上表描述的是修正后的最终形态：

| 复核结论 | 首轮缺陷 | 修正 |
|---|---|---|
| 高危 | 两次尝试各自计时 ⇒ 非超时失败在 ≈899 s 到达仍能拿满 900 s（900+15+900 s）+ view 255 s ≈ 34.5 min/列，两列 ≈69 min 越过 ci.yml 的 60 min；而注释写的正是「作业预算大于两列最坏 install 预算」 | `runNpm` 在第一次尝试前定死 `deadline`，重试只拿剩余预算，剩余 <60 s 不再重试 ⇒ **npm 装这一步**的硬上限 = 该列 install 预算（当前线 900 s ≈ 18 min；下限列抬到 1500 s 后 ≈ 28 min）。整列另加列内相位 ≈12 min，见第三轮行 |
| 高危 | `NPM_CONFIG_FETCH_RETRIES=5` + `fetch-timeout=120000` 的退避包络 ≈840 s ≈ install 预算；且 view 预算 120 s 小于「一次请求 + 一次退避」，registry 卡顿时稳定被脚本砍并标 `npm-timeout` | retries 降到 3（默认 2），view 预算抬到 180 s |
| 中危 | `.slice(0, 600)` 保留的是尾部的**头部**，最该看见的哨兵/`npm error 404` 行会被截掉 | 改取合并输出的末尾 600 字符 |
| 中危 | `runNpm` 只回传最后一次尝试的 `out`，第一次的真死因丢失 | 各次尝试带 `[attempt N]` 前缀合并后进分类 |
| 中危 | 裸 `/E404\|not found\|404/`：端口 `:4040`、版本 `1.404.0`、传递依赖 404 都能命中 | 锚定 `SPEC_NOT_FOUND_RE` |
| 低危 | spawn 失败（确定性）被当作可重试；`SkipError` 文档未列 `npm-timeout`；台账「四组」实为五组；AGENTS/CONTRIBUTING 仍按修正前的原因顺序描述 | 一并修 |
| 中危（**第二轮复跑自曝**） | 新增的 npm debug 日志尾诊断取 `/^\d{4}-\d{2}-\d{2}T/` 行，而 npm 10 的记录行形如 `<seq> <level> <text>`（一手核对 `_logs` 最新文件）⇒ 诊断**静默失效**、失败标题里根本没出现这段，而台账与门面已按「附时间戳行尾」写过口径 | 改按 `^\d+ (verbose\|info\|warn\|error\|silly\|timing) ` 取末尾记录行，并**实跑证明其渲染**（见上表末段）；文档口径同步为「末尾记录行」 |
| 高危（**第三轮复核挑出**） | 两份 workflow 的作业预算推导**只算了 npm 装**，漏了同一列在装成之后还要跑的相位：`plugin add` 300 s + `dump-config` 120 s + host boot 180 s + 4 次 fetch ×30 s ≈ **12 min/列**（一手核对 `scripts/verify-install.mjs:100-104` 与调用点）⇒ 真实上界是两列 ≈70 min + 门禁 ≈7 + 起步 ≈2 ≈ **79 min**，ci.yml 的 75 是**负余量**，release.yml 的 90 同理 | ci 取 **90**、release 取 **115**，注释逐条列出算法并注明「上一版漏列内相位」；脚本头注同步写明「两笔预算只是列的一部分」（**第四轮拆并行 matrix 后由 30 / 55 / 40 取代，见下**） |
| 中危（第三轮） | `budgetFromEnv` 用 `Number.isFinite` + `Math.round`，`DSH_NPM_INSTALL_TIMEOUT_MS=1500000.7` 这类小数值会被**静默取整接受**，而文档写的是「整数毫秒，非整数 exit 1」 | 改 `Number.isInteger`，小数一律抛错。按最终码三值实跑：`DSH_NPM_VIEW_TIMEOUT_MS=45000` / `1500000.7` / `abc` ⇒ 皆 **exit 1**、`msg=must be a whole number of ms in [60000, 3600000]`（区间与越界仍是原有纪律） |
| 中危（第三轮） | `runProcess` 把 stdout 与 stderr 混成一份，成功路径也用它 ⇒ `npm view` 的版本号取的是**合并输出的最后一行**，npm 的一条 stderr 警告就能顶掉版本号 | stdout 单独留存，成功只回 stdout；失败仍回合并输出做证据。桩的成功分支现在**故意往 stderr 打一条 EBADENGINE 警告**，用 `okinstall` 形态直调 `npmInstallToPrefix` 实证 `viewVersion === '0.2.3-alpha.2'`（见上「成功解析面」段；先前登记的「用 `npm column ready` 行实证」在桩下根本打印不出来，已更正） |
| 低危（第三轮） | 日志尾先 `.slice(-4)` 再整体 `.slice(-600)`，行首被静默挤掉，「末尾记录行」名不副实；凭据过滤只认 `auth\|token\|password`，漏 `//user:pass@` 形态的内联凭据 URL | 改成**从最尾往前收、总长封顶 600**（宁少引几行）；过滤加 `//[^ ]*:[^ ]*@` |
| 低危（第三轮） | 三条失败标题都写 `stderr tail:`，实际截的是 stdout+stderr 合并输出；AGENTS / CONTRIBUTING 的桩形态清单漏了 `both`（唯一支撑「超时优先级压过 404」那条证据的形态） | 标题改 `output tail:`，并按新标题把矩阵整体重跑取证（上表引用即重跑后的原文）；两份文档的形态清单补齐为**十个**（`sleep` / `slowfail` / `timeout` / `notfound` / `both` / `fastfail` / `bogus404` / `longout` / `emptyfail` / `okinstall`） |

⇒ 首轮的「作业预算」推导有漏洞且已在 `origin/main` 上，这是事实，登记于此而不是回改历史。
第二轮的自曝亦同：纸面写完 ≠ 诊断可用，是复跑失败用例把它抓出来的。

**同轮复核再自曝一处边界（不在上面两轮的复核清单里，是我复跑挂钟用例时撞出来的）**：起步闸
原先同时管「首次起跑」，于是把 `DSH_NPM_VIEW_TIMEOUT_MS` / `DSH_NPM_INSTALL_TIMEOUT_MS` 设成
env 校验允许的**下限 60000** 时，毫秒级流逝会让 `deadline - Date.now() < 60000` 在第一次判断就成立
⇒ 零次尝试 + 一条「预算已用尽」的假死因，正好把文档承诺的 `[60 s, 60 min]` 区间下限变成陷阱。
修正 = 闸只约束重试（`attempt === 0` 无条件起跑），并用 `sleep` 桩在 60000 预算上实跑证明首次
尝试真被执行并在 60 s 处被收割（见上表末行）。

**第四轮 = 编排改造（2026-12-17，用户拍板「拆成并行双 job」）**：一手事实链 = run `50030766748`
里两列 npm 是同一作业的**顺序两步**，下限列 `exit 2` 直接终止作业 ⇒ 当前线列整跑 0 次命中
（run 日志查 `0.3.0-rc.2` 无该列起跑记录），也就是「一次红吃掉两列证据」；预算再准也治不了这个
结构性观测缺陷。改造 = 两份 workflow 各拆 `gate` + `verify-npm`（两条 matrix 腿，
`fail-fast: false`，每腿自己跑 `pnpm install --frozen-lockfile` + `pnpm run build`，因为
verify-install 装载的是盘上 `packages/host/lib` 产物；不跨作业传 workspace —— Windows + pnpm
符号链接的产物传递是新故障面，宁可多花几分钟），`release.yml` 的发布链独立成 `publish` 并
`needs: [gate, verify-npm]`；作业预算 30 / 55 / 40，推导见上表 workflow 行。
**判据严格度不降**：仍不设 `DSH_VERIFY_ALLOW_SKIP`，任一腿 skip/fail 都是 `exit 2` 让工作流红，
只是不再连带取消兄弟腿。校验 = 两份 YAML 用 `yaml@2.9.0` 解析通过并回显 job 结构、matrix 两腿的
`DSH_SPEC` / `DSH_NPM_INSTALL_TIMEOUT_MS`（`1500000` / `900000`）与 `fail-fast: false`
（解析器取自只读参考树 `D:\DeepSeekHarness\node_modules\.pnpm`，本仓未新增任何依赖，
也未写该树一笔）。**新编排的 CI 实况待本跑回填**——尤其「下限列红时当前线列是否真跑完」。

**下限列本机 npm 形态真跑通（2026-12-17 18:11:31→18:16:46 +08:00，本机 node `v22.21.0` + npm `10.9.4`
= 与 CI runner 同一条 22.x/npm 10.9.x 线（runner 实测 22.24.0/10.9.9，非同一补丁号），HEAD `2b6084e`）**：`DSH_SPEC=@deepseek-ai/dsh@0.2.3-alpha.2
DSH_VERIFY_INSTALL_SKIP_CLONE=1 node scripts/verify-install.mjs` → **exit 0**、
`RESULT: outcome=PASS exit=0 target=npm: @deepseek-ai/dsh@0.2.3-alpha.2`。整列（含 install + 装插件 +
启宿主 + RPC）≈5 min15s。一手断言链全中：`npm column ready`（`npm view version → 0.2.3-alpha.2`）、
`installed dsh-gitkit (exit 0)`、`profile recorded: dependencies=["dsh-gitkit"]`、
`dump-config OK: host insert row present; no retired rows`、`host booted: http://127.0.0.1:52813`、
`host load marker: full "GitService active": present`、served bundle **971230 bytes** =
盘上 `lib/client.js` **971163** + 67 combo trailer（rev `901a611cd7ac`）、
`ping RPC OK: git version 2.55.0.windows.2 protocolVersion=1`、`status RPC OK: ready snapshot on 'main'`、
`phase result: outcome=PASS exit=0`；clean-clone 相按 `DSH_VERIFY_INSTALL_SKIP_CLONE=1` 跳过（非通过）。

⇒ 下限 `0.2.3-alpha.2` 的装载证据由「源码级逐符号核对 + S1 spike + dev-tree 列」升级为**另加
npm 发布形态在本机实装并启动**；且因 node/npm 版本与 runner 一致，§5.8 那次失败更明确地指向
GitHub runner 侧的 npm/临时目录故障面，而非宿主兼容性问题。**CI 列的结论仍待加固后的下一 run 回填**——
本机通过不等于 CI 通过。

**加固轮门禁复跑（本机串行，2026-12-17 18:19 起）**：`typecheck` / `check:locale`（zh 权威 **420 键**、en 对齐、镜像 asset 420×2、扫 30 个 `.tsx`）/ `pnpm test`（**78 文件 / 1397 用例全过**，188.43 s）/ `pnpm run build`（`lib/client.js` **971163 bytes**，与 §5.7 同尺寸）四道 **exit 0**。改动面 = `scripts/verify-target.mjs` + 两份 workflow + 门面/台账文档，无运行时与 manifest 字段变更。

**第二轮修正后再跑（本机串行，2026-12-17 18:54:12→18:57:53 +08:00）**：四道依旧 **exit 0**——
`typecheck` 19 s、`check:locale` 2 s、`pnpm test` **78 文件 / 1397 用例全过**（183.59 s）、
`pnpm run build` 落盘 `lib/client.js` **971163 bytes**（与 §5.7 / 首轮同尺寸）并打印
`single-package release surface verified (dsh-gitkit@0.5.0 at packages/host; host + client face)`。
本轮改动面仍是脚本 + 两份 workflow + 文档，**无运行时面、无 manifest 字段变更**；`verify:load`
与 clean-clone 相仍未执行，不记通过。

**最终态再跑一遍（本机串行，`date -u` 11:05:01→11:08:42，即 19:05→19:08 +08:00）**：这一跑覆盖的是
**落盘前的最后形态**（含 `runNpm` 起步闸只拦重试的修正与入库桩）。四道 **exit 0**——`typecheck` 20 s、
`check:locale` 1 s、`pnpm test` **78 文件全过**（181.70 s）、`pnpm run build` 落盘
`lib/client.js` **971163 bytes**（与前两轮同尺寸）+ `single-package release surface verified`。
入库桩 `scripts/fixtures/fake-npm-cli.mjs` 的四条自证与本跑并发（桩只写临时 prefix，不碰 `lib/`）。

**第三轮收口后再跑（本机串行，`date -u` 11:25:49→11:30:02，即 19:25:49→19:30:02 +08:00）**：覆盖
收口后的落盘形态（`Number.isInteger` / stdout 分流 / 日志尾前向累加 / `output tail:` 标题 / 桩新增
`okinstall` / `CLAUDE.md` 同步）。四道依旧 **exit 0**——`pnpm test` **78 文件 / 1397 用例全过**
（vitest `Duration 212.65s`）、`check:locale` zh 权威 **420 键 × zh/en** 镜像 + 30 个 `.tsx` 无裸串、
`pnpm run build` 落盘 `lib/client.js` **971163 bytes**（与前三轮逐字节同尺寸）+
`single-package release surface verified (dsh-gitkit@0.5.0 …)`。本轮改动面 = `scripts/` + 两份
workflow + 文档，**不含 RPC 面 / manifest 字段 / client 源**；`verify:load` 与 clean-clone 相位
**仍未执行**，不作通过。

**编排轮再跑（本机串行，`date -u` 12:34:48→12:38:59，即 20:34:48→20:38:59 +08:00，整链 4m11s）**：覆盖
第四轮落盘形态（两份 workflow 拆 `gate` + `verify-npm` 并行 matrix、`publish` 独立、§5.9 与本台账
行数同步）。四道 **exit 0**——`typecheck`（tsdown 3195 ms）、`check:locale` zh 权威 **420 键**
（en aligned: yes、镜像资产 420 键 × zh/en、30 个 `.tsx` 无裸串）、`pnpm test` **78 文件 / 1397 用例全过**
（vitest `Duration 209.35s`）、`pnpm run build` 落盘 `lib/client.js` **971163 bytes**（与前四轮逐字节同尺寸）
+ `single-package release surface verified (dsh-gitkit@0.5.0 at packages/host; host + client faces, one
insert row, release trio present)`。本轮只动 workflow 编排与文档、**不含脚本判定路径**，故 npm 列分类
证据沿用收口轮（不重复烧挂钟矩阵）；`verify:load` 与 clean-clone 相位**仍未执行**，不作通过。
YAML 结构复核（同轮再跑，解析器 = 只读参考树 `D:\DeepSeekHarness\node_modules\.pnpm\yaml@2.9.0`，
本仓未新增依赖、未写该树）：`ci.yml` 回显 `gate{timeout=30, steps=8}` +
`verify-npm{timeout=55, needs="gate", steps=6, fail-fast=false, matrix=[0.2.3-alpha.2/1500000,
0.3.0-rc.2/900000]}`；`release.yml` 同两作业 + `publish{timeout=40, needs=["gate","verify-npm"], steps=10}`；
verify 步 env 回显 `DSH_SPEC=${{ matrix.spec }}`、`DSH_NPM_INSTALL_TIMEOUT_MS=${{ matrix.installBudgetMs }}`、
`DSH_VERIFY_INSTALL_SKIP_CLONE=1` 与三个 `NPM_CONFIG_FETCH_*`。另有一手佐证支持拆分动机：
`gh run view 50030766748 --json jobs` 回显该 run **只有一个作业** `gate => failure`——旧编排里两列是同作业
的顺序步，故下限列 exit 2 之后当前线列没有独立结论可言。

**加固后的 CI 首跑（run `50030766748`，HEAD `5f7384c`，作业 10:23:25Z→10:42:18Z）**：门禁链
Install / Typecheck / Check locale / Test / Build 全 ✓，**下限列仍红**——但这次红得可读：

```
10:27:11.30Z [verify-install] npm column: installing @deepseek-ai/dsh@0.2.3-alpha.2 into prefix …dshgit-install-npm-o2iXPS
10:42:13.16Z [verify-install] SKIP (exit 2): npm-timeout: npm install --prefix … failed for @deepseek-ai/dsh@0.2.3-alpha.2
             after 1 attempt(s): 超时被杀（stderr tail: npm warn EBADENGINE … current: { node: 'v22.24.0', npm: '10.9.9' }
             | npm warn deprecated node-domexception@1.0.0: … | [verify-target] process timed out after 900000ms）
10:42:13.16Z [verify-install] WARN: could not remove npm prefix …: EBUSY: resource busy or locked
10:42:13.16Z [verify-install] RESULT: outcome=SKIPPED exit=2 target=npm: @deepseek-ai/dsh@0.2.3-alpha.2
10:42:18.26Z ##[error]Process completed with exit code 1.
```

⇒ 三点一手结论：**(1) 分类修复在 CI 上生效** —— 同一列在 run `49993565743` 报的是被 EBADENGINE
顶掉的 `npm-unreachable`，这次直接读出「撞满 900 s」（起 10:27:11.30Z → 终 10:42:13.16Z = **902 s**），
且哨兵行落在输出尾的**最后一项**。口径修正（第三轮复核挑出）：该 run 跑的是**首轮码**，用的还是
「尾 6 行取**前** 600 字符」的旧截法，这一哨兵之所以可见是因为那次的尾部拼接短于 600 字符——
所以**不能**拿这条 CI 日志当「旧截法会砍掉它」的实证；旧截法的缺陷是对 >600 字符长尾的**静态推断**，
对照证据是本机桩 `longout` 用例（>6×140 字符噪声后接 `npm error code E404`，新截法保住尾行）。
**(2) 耗时问题没解决** —— runner 冷缓存下 `0.2.3-alpha.2` 的 install 需要 >900 s，而本机同 spec
整列（install + 装插件 + 启宿主 + RPC）只用 ≈5 min15s，`EBUSY` 签名亦与 §5.8 复现一致，方向仍是
runner 侧（Windows runner 的实时扫描/临时目录）而非宿主兼容性；**(3) 第二列 `0.3.0-rc.2`
这一跑根本没执行** —— 该步 exit 2 终止作业，整份 run 日志里 `0.3.0-rc.2` 命中 0 次，
所以本次既不给下限列记 pass，也不给当前线列记任何新证据。

⇒ 本轮加固达成的是「死因可读 + 绝不伪装成绿」，**未达成「下限列稳定」**。随带的两项改动正是为
下一跑准备的：预算抬升做成 env 旋钮（慢列可不改码抬预算）、失败标题附 npm 自己 debug 日志的
**末尾记录行**（回答「900 s 之外还差多少、砍在哪一段」；首轮那版按 ISO 时间戳行过滤，实测静默
失效，已在第二轮修好并实跑证明渲染）。**在此之前该列口径仍是「已加固、CI 未过」**。

## 6. 验收对照（A1–A10）

自动化证据与手工矩阵的如实状态登记在 `docs/dsh-gitkit-会话级改造计划-v3.md` §10.1。
2026-12-11 宿主侧补跑：该计划 §7.4 手工回归矩阵 **6/9 通过**（会话 A/B 交替、两仓同 oid / 都 unborn、
目录不是仓库、归档 → 恢复、两连接 A/B 并发、`workspaceOverride`），场景 4（`worktree enter/exit`）/
6（子代理会话页面）/ 9（旧浏览器缓存）未执行；**A8 ≤1 s 本机 Windows 实测未达标**
（改动→帧 ≈1.81 s，根因 = 平台 `subprocess-local` 每 spawn ≈0.75 s，遗留至 Phase 3）；A10 会话 fork 探针
`session/fork-unavailable`（需真实 turn）、A7 图 tab 走查与全部面板目视未执行，均不记 pass。

## 7. 相关文档

- 门面摘要：`README.md` §5 / `README.zh-CN.md` §5
- 宿主兼容与发布锚定：`docs/host-compatibility.md`
- 限制全集：`docs/known-limitations.md`
- 门禁命令与硬约束：`CONTRIBUTING.md`
