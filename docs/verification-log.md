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
`0.2.3-alpha.2` 与 `0.3.0-rc.2` 同样声明 `engines.node ^24.22.3 || >=26.13.1`，而 CI 与本机同为
node `v22.21.0` / npm `10.9.4` ⇒ EBADENGINE 只是 warning（当前线列在同版本 node 上装成并启动）；
2026-12-17 本机用同 node 对同 spec 装临时 prefix **exit 0**（仅 EBADENGINE + deprecated 警告），
且该包 115 项依赖 registry 全部可解析（0 个 404）；CI 该步还伴随
`could not remove npm prefix … EBUSY: resource busy or locked`。故判为 GitHub runner 侧
npm/临时目录故障面，修复后再遇同类失败该列会 exit 2 让 CI 变红——那是预期信号，不是兼容性回归。

### 5.9 CI 下限列加固（2026-12-17，本机；紧接 §5.8）

§5.8 的下限列红料把死因锁定在 **install 超时被杀**（06:42:33Z→06:52:35Z = 正好 600 s），
而同一 run 的成功列 `0.3.0-rc.2` 光 install 就用 ≈445 s（06:52:41Z→07:00:06Z）——
旧预算对 runner 冷缓存是「勉强不够」，不是「网络挂了」。据此改四处，全部 fail-toward-honest：

| 落点 | 改动 | 依据 |
|---|---|---|
| `scripts/verify-target.mjs` | `NPM_INSTALL_TIMEOUT_MS` 600 s → **900 s** | 成功列实测 ≈445 s，600 s 撞死 |
| `scripts/verify-target.mjs` | `npm view` / `npm install` 快速失败重试 1 次（`NPM_ATTEMPTS=2`、间隔 15 s）；**超时不重试** | 超时是预算问题，重来只再烧同样的时间 |
| `scripts/verify-target.mjs` | install 加 `--no-audit --no-fund`；`classifyNpmFailure` 新增 **`npm-timeout`** 原因并改取 **stderr 尾 6 行** | 旧口径取首行 ⇒ EBADENGINE 警告顶掉真实死因（§5.8 的 `npm-unreachable` 就是这么来的） |
| `.github/workflows/ci.yml` / `release.yml` | 两个 verify 步加 `NPM_CONFIG_FETCH_RETRIES=5`、`NPM_CONFIG_FETCH_TIMEOUT=120000`、`NPM_CONFIG_FETCH_RETRY_MAXTIMEOUT=30000`；job `timeout-minutes` 45→**60** / 60→**75** | 让 npm 自己按退避重拉单个请求；作业预算须大于两列最坏 install 预算，否则红得读不出因 |

**实证（本机，不联网即可复现的假 npm）**：以 `DSH_NPM_CLI_JS` 指向桩脚本走
`node scripts/verify-install.mjs` 的同一码路径，四组结局逐一命中——

| 桩形态 | 期望并实测 |
|---|---|
| install 打印超时哨兵后 exit 1 | `SKIP (exit 2): npm-timeout: … after 1 attempt(s): 超时被杀（stderr tail: … process timed out after 900000ms）`、`RESULT: outcome=SKIPPED exit=2`、**未重试** |
| install 以 `ECONNRESET` 快速失败 | 先 `[verify-target] npm install attempt 1/2 exit=1 … 15000ms 后重试`，再 `SKIP (exit 2): npm-unreachable: … after 2 attempt(s)`、`exit=2` |
| install 以 `E404` 失败 | `SKIP (exit 2): spec-not-found: … after 2 attempt(s)`、`exit=2` |
| 超时桩 + `DSH_VERIFY_ALLOW_SKIP=1` | `SKIP-ALLOWED … outcome=SKIPPED-ALLOWED`、**exit 0**（仍永不记 pass） |

npm env 覆盖形态亦一手核对：同三个 `NPM_CONFIG_FETCH_*` 变量下
`npm config ls -l` 回显 `fetch-retries = 5` / `fetch-retry-maxtimeout = 30000` /
`fetch-timeout = 120000`（本机 shell node `v22.21.0` + 自带 npm `10.9.4`，与 CI runner 同版本）。

**下限列本机 npm 形态真跑通（2026-12-17 18:11:31→18:16:46 +08:00，本机 node `v22.21.0` + npm `10.9.4`
= 与 CI runner 同版本，HEAD `2b6084e`）**：`DSH_SPEC=@deepseek-ai/dsh@0.2.3-alpha.2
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
