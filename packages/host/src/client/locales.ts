/**
 * dsh-gitkit — locale 词典（spec §4；M14 首批键组）。
 *
 * 机制（map §4.4）：apply 层 `ctx.locale.register(NS, { zh, en })`，zh+en 双语齐备强制；
 * 槽注册传 `locale: NS` 组件获得类型化 `t`；词典扁平 `Record<string, string>` + `{name}`
 * 插值。**键集权威 = zh 词典**（map §3.5），`GitLocaleKey = keyof typeof gitZh` 经
 * `declare module '@deepseek-ai/dsh-client-ui-slots'` 合并进 LocaleNamespaceMap（本文件
 * 底部——放置于同文件保证键集与类型声明单点同步）。
 *
 * 首批键组（M14 ask §⑤ + F 变更面板模块 ask §⑥）：header / errors(+common) / confirm /
 * problems / shortcut / menu / tab，另含 C1 菜单标签所需的 menu 组与两个右栏 tab 定义
 * 标题所需的 tab 组（spec §3.1 `title: () => t('tab.changes.title')` 的键）；F 变更
 * 面板模块补齐 spec §4 的 changes 键组（种子全集）与 diff 键组（FileDiffView 占位/
 * 注记）。en/zh 必须逐键对齐——`check:locale`
 * 仓库脚本与 tests/locales.spec.ts 双重把关（键集合相等 + `{name}` 占位符一致）。
 *
 * 本文件保持**零 import**：scripts/check-locale.mjs（M14）以 typescript.transpileModule
 * 平移后直接求值取词典，不依赖打包器。
 */

/** locale 命名空间（spec §4）。 */
export const NS = 'git' as const

/** zh 词典——键集权威。 */
export const gitZh = {
  // ── header：C1 GitHeaderButton 状态面（spec §4 header 组 + 本模块禁用/检查态） ──
  'header.title': 'Git 仓库状态',
  'header.checking': 'Git…',
  // 0.5.0 迭代：宿主协议版本与 client 不一致（通常为更新插件后未重启 DSH）。
  'header.hostOutdated': '插件版本不匹配',
  'header.branch': '{name}',
  'header.detached': 'HEAD 分离于 {oid}',
  'header.unborn': '空仓库（尚无提交）',
  'header.noRepo': '不是 git 仓库',
  // UI 批次 B：不可用三码的 header 标签按码分声（与错误条文案同口径——override 失效 /
  // 会话不可解析不再说成「不是 git 仓库」）。
  'header.overrideInvalid': 'workspaceOverride 不可用',
  'header.scopeUnavailable': '会话工作区不可用',
  // UI 批次 C1：会话钩子三态——无会话坐标（null/'' 同口径）与池终结（disposeAll）各落
  // 自己的帧（错误条文案与按钮标签同键）。
  'header.noSession': '无会话',
  'header.disposed': 'Git 数据面已停止，请刷新页面。',
  'header.badge': '{count} 处变更',
  // ── menu：C1 菜单动作（打开变更面板 / 提交图 / 提交… / 提交并推送… / 推送·拉取·获取
  //    / 分支子菜单·新建分支·打标签·Worktree·删除分支——V2 批次一扩行）──
  // ④-K 提交对话框模块：commit / commitPush 接通对话框拉起（spec §3.1 [清单 48]）。
  // V2 批次一：v1 的 sync 占位行拆为 push/pull/fetch 三真行（plan §3.6），管理面
  // 扩行（分支子菜单/新建分支/打标签/Worktree/删除分支）随之落词典。
  'menu.openChanges': '打开变更面板',
  'menu.graph': '提交图',
  'menu.commit': '提交…',
  'menu.commitPush': '提交并推送…',
  'menu.push': '推送',
  'menu.pull': '拉取',
  'menu.fetch': '获取',
  'menu.branches': '分支',
  'menu.branchCompare': '与当前分支比较…',
  'menu.branchReset': '重置当前分支…',
  // V3 批次二扩行（v3-implementation-plan §4.6）：merge/rebase 两行拉起对话框。
  'menu.branchMerge': '合并到当前分支…',
  'menu.branchRebase': '变基到…',
  // V3 批次三（[45]；v3-implementation-plan §5.7）：header 菜单「Agent 工具」状态行
  // （只读展示，无操作面——工具启停在 profile 配置层）。{mode} = Config 档位字面量
  // （'readonly'/'readwrite'——配置 token 原样词条，用户可对着 profile config 核对）。
  'agentTools.status.off': 'Agent 工具：关闭',
  'agentTools.status.on': 'Agent 工具：{mode}（{count} 个工具）',
  // V3 批次五（[42][43]；v3-implementation-plan §7.5）：header 菜单「自动化」状态行
  // （只读观测，无操作面——启停在 profile 配置层）。{commit}/{branch} = Config 档位
  // 字面量（'off'/'turn-end'/'session-start'——配置 token 原样词条，agentTools {mode}
  // 同款）。最近动作摘要 = lastActions 首条（host newest-first 环）；{kind} 词条见
  // automation.action 组；{detail} = host 白名单摘要原样（英文诊断风格——audit 同
  // 纪律不落消息正文）。
  'automation.status.off': '自动化：关闭',
  'automation.status.on': '自动化：提交 {commit} · 分支 {branch}',
  'automation.status.latest': '最近动作：{kind} {outcome} — {detail}',
  'automation.action.commit': '自动提交',
  'automation.action.branch': '自动开分支',
  'automation.action.ok': '成功',
  'automation.action.fail': '未成功',
  'menu.branchCreate': '新建分支…',
  'menu.tagCreate': '打标签…',
  'menu.worktree': 'Worktree…',
  'menu.branchDelete': '删除分支…',
  // V2 批次四扩行（plan §6.6）：无仓库空态的初始化行（[8]）+ 创建 PR 入口（[46]）。
  'menu.initRepo': '初始化 Git 仓库…',
  'menu.prCreate': '创建 PR…',
  // UI 批次 D · WS-D：header 菜单六组组标题（一条分隔线 + 组标题；组间只靠标题）。
  'menu.group.views': '视图',
  'menu.group.commit': '提交',
  'menu.group.sync': '同步',
  'menu.group.branches': '分支',
  'menu.group.tags': '标签与工作树',
  'menu.group.pr': 'Pull Request',
  // ── problems：菜单头部的仓库摘要行（冲突计数 / 干净态） ──
  'problems.conflicted': '{count} 个冲突文件',
  'problems.clean': '工作区干净',
  // ── shortcut：[清单 51] V2 批次四命中命令面板机制（spike 结论 found=true）——
  //    全局快捷键已注册（ctx.shortcuts），页脚改为真实键位与改键入口提示。
  //    键位经 dsh ShortcutRegistry 校验规则选定（Ctrl/Cmd+C 为系统保留，评审修复）──
  'shortcut.hint': '全局快捷键：Ctrl/Cmd+Shift+E 变更面板 · Ctrl/Cmd+Shift+G 提交图（可在设置的快捷键页修改）',
  'shortcut.noSession': '没有打开的会话。',
  // ── tab：右栏两个 tab 定义的 chip 标题（spec §3.1；tab 体在后续模块落地） ──
  'tab.changes.title': 'Git 变更',
  'tab.graph.title': '提交图',
  // ── graph：GitGraphTab —— spec §4 graph 键组 + 详情面板（F7 提交图模块补齐） ──
  // P3-4（v2 plan §10）：死键 'graph.head' 双删——无 t('graph.head') 调用；detached
  // 判别值在消费方以字面量 'HEAD' 表达（graph-view-model rowRefChips 同注释）。
  'graph.loadMore': '加载更多提交…',
  // UI 批次 D · WS-C：图分页的键盘可达按钮文案（与在途段落的 graph.loadMore 键分置）。
  'graph.loadMoreAction': '加载更多提交',
  'graph.noCommits': '没有提交。',
  'graph.loading': '加载中…',
  // UI 批次 C1：会话钩子三态（无会话坐标 / 池终结 disposeAll）。
  'graph.noSession': '当前没有会话，无法显示提交图。',
  'graph.disposed': 'Git 数据面已停止，提交图不可用。请刷新页面。',
  'graph.detail.files': '变更文件（{count}）',
  'graph.detail.totalTruncated': '变更文件清单超过预算，仅显示部分。',
  // ── graph.search：图 tab 顶栏搜索框 + 过滤 chip（V2 批次二 [35]；plan §4.6）──
  'graph.search.placeholder': '搜索提交信息…',
  'graph.search.authorPlaceholder': '搜索作者…',
  'graph.search.authorHint': '作者按子串或正则匹配。',
  'graph.search.chipQuery': '消息：{query}',
  'graph.search.chipAuthor': '作者：{author}',
  'graph.search.clear': '清除过滤',
  'graph.search.emptyResult': '没有匹配的提交。',
  // ── graph.wip：图首页「未提交改动」合成节点（[38]；plan §4.6 纯 client 合成）──
  'graph.wip.label': '未提交的更改',
  'graph.wip.counts': '已暂存 {staged} · 更改 {unstaged} · 未跟踪 {untracked} · 冲突 {conflicted}',
  // ── graph.compare：分支对比面板（[36]；plan §4.6 ahead/behind 两列）──
  'graph.compare.title': '分支对比：{compare} ← {base}',
  'graph.compare.ahead': '领先 {base}（{count}）',
  'graph.compare.behind': '落后 {base}（{count}）',
  'graph.compare.mergeBase': '合并基：{oid}',
  'graph.compare.empty': '该方向没有独有提交。',
  'graph.compare.pending': '对比加载中…',
  'graph.compare.close': '关闭对比',
  // ── graph.path：单文件历史 path 模式顶栏（[60]；plan §4.6 path chip + 退出）──
  'graph.path.chip': '文件历史：{path}',
  'graph.path.exit': '退出文件历史',
  // ── changes：C2 GitChangesTab —— spec §4 changes 键组（种子全集）+ 组装所需动作/提示 ──
  // P3-5（v2 plan §10）：死键 'changes.oversized' 双删——实际占位走 'diff.oversized'
  // （FileDiffView.tsx 的占位形态）。
  'changes.staged': '已暂存',
  'changes.unstaged': '更改',
  'changes.untracked': '未跟踪',
  'changes.conflicted': '冲突',
  'changes.loading': '仓库状态加载中…',
  // 0.5.0 迭代：错误态与加载态分离——有错误且无快照时不再显示「加载中」。
  'changes.statusError': '仓库状态加载失败，请查看上方错误信息。',
  // UI 批次 C1：会话钩子三态（无会话坐标 / 池终结 disposeAll）。
  'changes.noSession': '当前没有会话，无法显示 Git 变更。',
  'changes.disposed': 'Git 数据面已停止，变更面板不可用。请刷新页面。',
  'changes.empty': '工作区干净，没有变更。',
  'changes.emptyRepo': '空仓库：还没有任何提交。先暂存文件，完成首次提交。',
  'changes.binary': '二进制',
  'changes.truncated': '差异内容超过单文件上限，被截断。',
  'changes.loadFailed': '差异加载失败（超出本次预算或命令失败）。',
  'changes.stage': '暂存',
  'changes.unstage': '取消暂存',
  'changes.discard': '丢弃',
  'changes.checkAria': '切换 {path} 的暂存勾选',
  'changes.submodule': '子模块',
  'changes.discardConflict': '若文件仍存在未合并的冲突，请先解决冲突再丢弃。',
  'changes.blameMode': '追溯',
  'changes.diffMode': '差异',
  'changes.fileHistory': '文件历史',
  // ── changes.submodule：[61] 子模块徽标详情（plan §6.6：徽标 → 详情面板，
  //    submoduleStatus 列表——path / 当前 oid vs 记录 oid 差异高亮 / state 徽标）──
  'submodule.details': '子模块详情',
  'submodule.loading': '子模块状态加载中…',
  'submodule.empty': '没有子模块。',
  'submodule.state.clean': '正常',
  'submodule.state.dirty': '有未提交变更',
  'submodule.state.uninitialized': '未初始化',
  'submodule.state.mismatch': 'HEAD 漂移',
  'submodule.state.unknown': '状态未知',
  'submodule.recordedOid': '记录 oid：{oid}',
  'submodule.currentOid': '当前 oid：{oid}',
  'submodule.mismatchHint': '该子模块的当前 HEAD 与记录 oid 不一致。',
  // ── changes.hunk：diff 区 hunk/行级勾选（[10]；D7=B worktree 侧=暂存、staged 侧=
  //    反向还原；plan §5.6）──
  'changes.hunkCheckAria': '切换整个 hunk 的勾选（{header}）',
  'changes.lineCheckAria': '切换第 {line} 行的勾选',
  // ── changes.crlf：CRLF 提示条（[56]；可折叠不阻断；plan §5.6）──
  'changes.crlf.title': '行尾提示',
  'changes.crlf.summary': 'core.autocrlf = {value}；{count} 个文件 CRLF/LF 混用。',
  'changes.crlf.unset': '未设置',
  'changes.crlf.files': '混用行尾的文件：{files}',
  // ── stash：ChangesTab 顶部 stash 计数 chip → 面板（[14]；D4=B includeUntracked
  //    缺省勾选 + untracked 计数提示；plan §5.6）──
  'stash.chip': 'Stash',
  'stash.chipCount': 'Stash（{count}）',
  'stash.panelTitle': 'Stash 条目',
  'stash.loading': 'stash 加载中…',
  'stash.empty': '没有 stash 条目。',
  'stash.pushAll': 'Stash 全部变更',
  'stash.pushAllIncludeUntracked': '包含未跟踪文件（-u）',
  'stash.untrackedHint': '{count} 个未跟踪文件将被一并暂存；构建产物等大文件易被卷入，可取消勾选排除。',
  'stash.pop': '应用',
  'stash.drop': '删除',
  'stash.popConflict': '应用遇到冲突：stash 条目已保留未丢失，请解决冲突后再试。',
  'stash.drop.title': '删除 stash',
  'stash.drop.message': '将删除第 {index} 条 stash（{message}），且无法撤销。',
  // ── conflict：V3 批次一 [13] 冲突条 + 冲突面板（v3-implementation-plan §3.7：变更 tab
  //    顶部冲突条常驻入口（计数 + operation 徽标）→ 面板（文件列表 code/kind 徽标 +
  //    ours/theirs 按钮由 oursExists/theirsExists 驱动禁用 + DD 两向同效显式确认 +
  //    手动标记行）→ 底部 继续操作/放弃操作（danger 闸））──
  'conflict.bar.label': '冲突待解决（{count}）',
  'conflict.bar.resolved': '冲突已全部解决，操作待继续',
  'conflict.operation.cherry-pick': '正在 cherry-pick',
  'conflict.operation.revert': '正在 revert',
  'conflict.operation.merge': '正在 merge',
  'conflict.operation.rebase': '正在 rebase',
  'conflict.panelTitle': '解决冲突',
  'conflict.loading': '冲突清单加载中…',
  'conflict.empty': '没有未解决的冲突。',
  'conflict.kind.modified': '修改',
  'conflict.kind.added': '新增',
  'conflict.kind.deleted': '删除',
  'conflict.ours': '保留我方（ours）',
  'conflict.theirs': '采用对方（theirs）',
  'conflict.ddAccept': '接受删除（双方均已删除，两向同效）',
  'conflict.ddConfirmHint': '再次点击确认接受删除。',
  'conflict.markResolved': '我已手动编辑，标记已解决',
  'conflict.selectHint': '选择一个文件查看解决动作。',
  'conflict.continue': '继续操作',
  'conflict.continueRunning': '继续中…',
  'conflict.continueDone': '操作已完成。',
  'conflict.continueNext': '已停在下一批冲突（{count} 个文件），请继续解决。',
  'conflict.abort': '放弃操作',
  'conflict.abort.title': '放弃当前操作',
  'conflict.abort.message': '将放弃进行中的 {op} 操作并恢复到操作前状态，无法撤销。',
  'conflict.resolving': '处理中…',
  // ── diff：FileDiffView 占位与渲染注记（C2/C3 共用；本模块 ask §⑥ 补齐） ──
  'diff.loading': '差异加载中…',
  'diff.binary': '二进制文件，没有文本差异。',
  'diff.oversized': '该文件的差异超过大小上限，未加载。',
  'diff.truncated': '差异过长，仅渲染前 {count} 行。',
  'diff.empty': '该文件没有文本差异。',
  // ── blame：ChangesTab 文件详情区 blame 模式（[34]；D3=B -L 区间分片；plan §4.6）──
  'blame.loading': '追溯加载中…',
  'blame.empty': '该文件没有可追溯的行。',
  'blame.chunkHint': '文件较大，追溯按可视区间分片加载。',
  'blame.oversizedFallback': '该文件的追溯超出单次上限，无法分片加载。',
  'blame.time.now': '刚刚',
  'blame.time.minutes': '{count} 分钟前',
  'blame.time.hours': '{count} 小时前',
  'blame.time.days': '{count} 天前',
  // ── confirm：C5 GitConfirmDialog（danger 语义 + 确认勾选 + 路径全量列表） ──
  'confirm.ok': '确认',
  'confirm.cancel': '取消',
  'confirm.dangerCheckbox': '我已了解该操作不可逆',
  'confirm.discard.title': '丢弃工作区改动',
  'confirm.discard.message': '将丢弃 {count} 个文件的工作区改动，且无法撤销。',
  'confirm.discard.itemsTitle': '将丢弃以下文件的工作区改动：',
  'confirm.push.diverged': '远程已包含本地没有的提交（落后 {behind}），推送前需要先合并远程改动。',
  'confirm.setUpstreamTitle': '设置 upstream 并推送',
  'confirm.setUpstreamMessage': '当前分支尚未建立 upstream。确认后将执行推送并建立跟踪（push --set-upstream）。',
  // ── admin：V2 批次一管理面对话框（分支/标签/worktree/推送，plan §3.6）──
  'branch.detached': 'HEAD 分离（{oid}）',
  'branch.create.title': '新建分支',
  'branch.create.nameLabel': '分支名',
  'branch.create.startLabel': '起点（可选，缺省当前 HEAD）',
  'branch.create.checkout': '创建后切换',
  'branch.create.nameRequired': '分支名不能为空。',
  'branch.delete.title': '删除分支',
  'branch.delete.message': '将删除分支 {name}。未合并的提交会被 git 拒绝。',
  'tag.create.title': '打标签',
  'tag.create.nameLabel': '标签名',
  'tag.create.messageLabel': '标注消息（可选，填写即创建 annotated tag）',
  'tag.create.targetLabel': '目标提交',
  'tag.create.nameRequired': '标签名不能为空。',
  'tag.menuDelete': '删除标签…',
  'tag.menuCreateHere': '在此提交打标签…',
  'tag.delete.title': '删除标签',
  'tag.delete.message': '将删除标签 {name}。',
  'worktree.title': 'Worktree 管理',
  'worktree.empty': '没有附加的 worktree。',
  'worktree.detached': '（HEAD 分离）',
  'worktree.bare': '（bare）',
  'worktree.locked': '（锁定）',
  'worktree.remove': '移除',
  'worktree.removeTitle': '移除 worktree',
  'worktree.removeMessage': '将移除 {path}。',
  'worktree.removeForceMessage': '该 worktree 可能存在未提交的变更，强制移除无法撤销。',
  'worktree.removeForce': '强制移除',
  'worktree.addTitle': '新建 worktree',
  'worktree.pathLabel': '路径',
  'worktree.existingBranch': '现有分支',
  'worktree.newBranch': '新建分支',
  'worktree.branchLabel': '分支名',
  'worktree.add': '创建',
  'worktree.pathRequired': '路径不能为空。',
  'worktree.branchRequired': '分支名不能为空。',
  'worktree.modeLabel': '分支来源',
  // ── init：[8] 非 git 目录的空态引导卡片（plan §6.6：说明 + 初始化按钮 +
  //    workspaceOverride 钉死态不显示——见 init-empty-state.ts 的判定口径）──
  'init.card.title': '此目录还不是 Git 仓库',
  'init.card.body': '初始化后即可使用变更审查与提交图。',
  'init.card.action': '初始化 Git 仓库',
  'init.card.running': '初始化中…',
  'push.title': '推送',
  'push.remoteLabel': '远端',
  'push.setUpstreamMissing': '当前分支尚未建立 upstream，将随推送建立跟踪。',
  'push.force': '强制推送（覆盖远端）',
  'push.forceMessage': '强制推送将用本地分支覆盖远端分支，远端独有的提交会丢失且无法恢复。',
  'push.forceConfirmTitle': '确认强制推送',
  'push.done': '推送完成。',
  // ── pr：[46] PR 对话框（AI 描述按钮 + base 选择 + draft + 创建 danger 确认 +
  //    成功 URL 展示）与 [69] prForBranch 关联展示（plan §6.6）。[70] 合并策略约定段
  //    在 host generatePrDescription 的 prompt 组装，client 无词典落点。──
  'pr.title': '创建 PR',
  'pr.titleLabel': '标题',
  'pr.bodyLabel': '描述',
  'pr.baseLabel': '目标分支（base）',
  'pr.baseDefault': '远端默认分支',
  'pr.generate': 'AI 生成描述',
  'pr.generating': '生成中…',
  'pr.draft': '草稿 PR（draft）',
  'pr.create': '创建 PR',
  'pr.creating': '创建中…',
  'pr.createConfirmTitle': '确认创建 PR',
  'pr.createConfirmMessage': '将在远端仓库创建 PR（对外可见）：{head} → {base}。',
  'pr.aiOverwriteTitle': '覆盖当前标题与描述？',
  'pr.aiOverwriteMessage': 'AI 生成的内容将替换标题与描述输入框中的当前内容。',
  'pr.success': 'PR 已创建。',
  'pr.linkLabel': '关联 PR',
  'pr.link.badge': '↗ PR #{number}',
  // ── timeTravel：[37] cherry-pick / revert / reset（plan §4.6 行菜单 + reset 子菜单）──
  'menu.commitCherryPick': 'Cherry-pick 到当前分支',
  'menu.commitRevert': 'Revert 此提交',
  'timeTravel.cherryPick.title': 'Cherry-pick 提交',
  'timeTravel.cherryPick.message': '将把 {shortOid} {subject} 应用到当前分支。',
  'timeTravel.revert.title': 'Revert 提交',
  'timeTravel.revert.message': '将创建一个撤销 {shortOid} {subject} 的新提交。',
  'timeTravel.reset.title': '重置当前分支到 {target}',
  'timeTravel.reset.kindLabel': '重置模式',
  'timeTravel.reset.soft': 'soft——更改保留在暂存区',
  'timeTravel.reset.mixed': 'mixed——更改保留在工作区（未暂存）',
  'timeTravel.reset.hard': 'hard——丢弃全部未提交更改（不可逆）',
  'timeTravel.reset.hardMessage': '将丢弃 {count} 个文件的未提交更改，且无法撤销。',
  // ── merge / rebase：V3 批次二 [28][29] 对话框（v3-implementation-plan §4.6：
  //    分支选择器扩两行——merge（branch picker + ff 三态单选 + no-ff 时 message
  //    编辑 + danger 恒档确认——合并提交是对外可见动作）/ rebase（upstream picker
  //    + onto 可选 + danger 恒档确认——重写历史语义文案明示）；冲突路径零新 UI）──
  'merge.title': '合并到当前分支',
  'merge.currentBranch': '当前分支：{name}',
  'merge.branchLabel': '要合并的分支',
  'merge.branchEmpty': '没有可合并的分支',
  'merge.ffLabel': '快进模式',
  'merge.ff.auto': 'auto——可快进则快进，否则创建合并提交',
  'merge.ff.ffOnly': 'ff-only——仅快进（不可快进则拒绝，零改动）',
  'merge.ff.noFf': 'no-ff——恒创建合并提交',
  'merge.messageLabel': '合并提交消息（可选，缺省由 git 生成）',
  'merge.dangerNote': '合并将移动当前分支指针；no-ff 还会创建合并提交——这是对外可见的动作。',
  'merge.merging': '合并中…',
  'rebase.title': '变基当前分支',
  'rebase.currentBranch': '当前分支：{name}',
  'rebase.upstreamLabel': '变基基底（upstream）',
  'rebase.upstreamEmpty': '没有可作为基底的分支',
  'rebase.ontoLabel': 'onto（可选，缺省 = upstream）',
  'rebase.rewriteNote': '变基将重写当前分支历史：基底之后的既有提交会被复制为新提交（oid 改变）；若这些提交已推送，之后推送需要强制推送。',
  'rebase.rebasing': '变基中…',
  // ── commit：C4 GitCommitDialog —— spec §4 commit dialog 键组（种子全集，值随
  //    host locale/*.json 包资产同文案）+ ④-K 组件所需的动作/确认/计数扩充键 ──
  'commit.title': '提交',
  'commit.placeholder': '提交信息（推荐 Conventional Commits）',
  'commit.generate': 'AI 生成',
  'commit.generating': '生成中…',
  'commit.fetching': '获取中…',
  'commit.pulling': '拉取中…',
  'commit.amend': '修订上一次提交 {shortOid} {subject}',
  'commit.amendWarning': '上一次提交已推送：修订将改写已发布历史，之后推送需要强制推送。',
  'commit.stagedCount': '已暂存 {count} 个文件',
  'commit.notConventional': '提交信息不符合 Conventional Commits（不阻断提交）',
  'commit.commit': '提交',
  'commit.commitPush': '提交并推送',
  'commit.committing': '提交中…',
  'commit.pushing': '推送中…',
  'commit.messageCount': '{count} 字符',
  'commit.amendFallback': '修订上一次提交',
  'commit.amendNoEdit': '修订时留空将保留原提交信息。',
  'commit.skipHooks': '跳过 hooks（--no-verify）',
  'commit.aiOverwriteTitle': '覆盖当前提交信息？',
  'commit.aiOverwriteMessage': 'AI 生成的新信息将替换输入框中的当前内容。',
  // ── commit.trailers：[18] 署名 trailer 编辑区（plan §5.6 ①：预设 Co-authored-by /
  //    Generated-by，可增删；非法行即时警示不阻断——镜像 Conventional 预检形态）──
  'commit.trailers.label': '署名 trailer（可选，每行一条 Key: value）',
  'commit.trailers.addCoauthored': '+ Co-authored-by',
  'commit.trailers.addGenerated': '+ Generated-by',
  'commit.trailers.invalid': 'trailer 行需形如 Key: value（不阻断提交，host 侧会校验）。',
  // ── commit.guard：[21][22] 护栏结果面板（plan §5.6 ②：blocked ⇒ 禁用提交 +
  //    违规列表 + 可豁免类 danger 勾选豁免入口；D5=secret 硬阻断不可豁免）──
  'commit.guard.title': '提交护栏',
  'commit.guard.scanning': '正在扫描暂存内容…',
  'commit.guard.clean': '护栏检查通过，未发现违规。',
  'commit.guard.blocked': '发现 {count} 项违规，提交已拦截。',
  'commit.guard.secretHint': '密钥类违规不可豁免，请移除后再提交。',
  'commit.guard.override': '我已确认上述违规（密钥除外）可以提交',
  'commit.guard.kind.secret': '密钥',
  'commit.guard.kind.env-file': '.env 文件',
  'commit.guard.kind.large-file': '大文件',
  'commit.guard.kind.build-artifact': '构建产物',
  'commit.guard.kind.eol-mixed': '行尾混用',
  // ── commit.process：[63] hook 输出折叠区（plan §5.6 ③：process 字段 +
  //    git/hook-failed details；长输出尾保留 = redactTail，P3-3 复活点）──
  'commit.process.title': '提交命令输出（含 hooks）',
  'commit.process.stdout': 'stdout',
  'commit.process.stderr': 'stderr',
  'commit.process.timedOut': '命令超时。',
  'commit.process.duration': '耗时 {ms} ms',
  'commit.process.truncated': '输出过长，仅保留尾部。',
  // ── errors：C6 GitErrorNotice —— 每个域错误码一键（spec §4 error 组 + host 扩展码） ──
  'error.no-repository': '这里不是 git 仓库（或 git 暂不可用）。',
  'error.identity-missing': '缺少 git 身份配置：{missing}。请先设置 user.name / user.email。',
  'error.nothing-staged': '没有已暂存的变更。',
  'error.empty-message': '提交信息不能为空。',
  'error.no-upstream': '分支 {branch} 尚未设置 upstream。',
  'error.no-remote': '没有可用的远端：{remotes}。',
  // UI 批次 B：host 的「一个远端都没配」形态（remote-ops.ts:519，remotes: []）插值落空 ⇒ 替代文案。
  'error.no-remote.none': '仓库没有配置任何远端。',
  'error.diverged': '本地与远程已分叉（领先 {ahead} 落后 {behind}），请先拉取。',
  'error.push-rejected': '推送被远端拒绝，通常需要先拉取远程改动。',
  'error.auth-failed': '凭证验证失败。若弹出凭证管理器窗口，请完成登录后重试。',
  'error.pull-diverged': '本地与远程已分叉（领先 {ahead}、落后 {behind}），无法快进合并；需要合并或变基后再试。',
  'error.timeout': 'git 命令超时（{op}）。',
  'error.git-error': 'git 命令失败（{op}）。',
  'error.llm-route-unresolved': '无法解析 AI 模型路由。',
  'error.llm-failed': 'AI 生成提交信息失败：{reason}',
  // 0.5.0（计划 v3 §3.7 错误映射行）：语义收窄为 **override 失效**——该码在 0.5.0 只剩
  // 「配置的 workspaceOverride 目录解析不了」一种来源（host scope.ts 规则 1），文案改为
  // 配置目录不可用的提示（原「未找到可用的 git 工作区」是 0.4.x 全局解析的口径）。
  'error.session-workspace-unresolved': '配置的 workspaceOverride 目录不可用（路径不存在或无法解析），请检查插件配置。',
  'error.no-paths': '没有提供要操作的文件路径。',
  'error.bad-request': '请求未执行：{reason}。',
  'error.hook-failed': '提交被 git hook 拒绝，详见下方输出。',
  'error.no-branch': '当前不在任何分支上（HEAD 分离或空仓库），无法执行该操作。',
  'error.dirty-worktree': '工作区有未提交的变更（{branch}，{pathCount} 个文件），请先提交或暂存后再拉取。',
  // UI 批次 B：branch 为 null（detached 态 merge/rebase）⇒ 不带 branch 的替代文案。
  'error.dirty-worktree.none': '工作区有未提交的变更（{pathCount} 个文件），请先提交或暂存后再拉取。',
  'error.choose-remote': '存在多个远端且没有默认远端：{remotes}。请先指定要使用的 remote。',
  // V2 批次一管理面新码（plan §3.4；bad-request 的 reason 联合扩值复用既有
  // 'error.bad-request' 文案插值，不新增键）。
  'error.branch-not-found': '分支 {name} 不存在。',
  'error.branch-not-merged': '分支 {name} 存在未合并的提交，删除被拒绝。',
  'error.branch-exists': '分支 {name} 已存在。',
  'error.tag-exists': '标签 {name} 已存在。',
  'error.tag-not-found': '标签 {name} 不存在。',
  'error.worktree-failed': 'worktree 操作失败（{path}）。',
  // V2 批次二历史面新码（plan §4.4；bad-request 的 reason 联合扩值
  // 'follow-without-path' 复用既有 'error.bad-request' 文案插值，不新增键）。
  'error.blame-oversized': '文件 {path} 的追溯共 {lineCount} 行，超出单次上限（{maxLines}）；请按区间分片浏览。',
  'error.merge-conflict': '操作 {op} 遇到冲突（{count} 个文件）：请解决冲突，或放弃本次操作。',
  'error.unknown-revision': 'git 无法解析 {revision}（{op}）。',
  'error.operation-in-progress': '已有进行中的 {op} 操作：请先解决冲突，或放弃该操作后再试。',
  // V2 批次三提交链路与护栏新码（plan §5.4；bad-request 的 reason 联合扩值
  // 'malformed-trailer' 复用既有 'error.bad-request' 文案插值，不新增键）。
  'error.stage-patch-failed': '选中补丁应用失败（{path}）：可改用整文件的暂存/取消暂存。',
  'error.stash-not-found': '找不到第 {index} 条 stash（可能已被应用或删除）。',
  'error.commit-blocked': '提交被护栏拦截（{count} 项违规）。',
  // V2 批次四体验集成新码（plan §6.4）：init-failed 双插值（path + host 判定的
  // reason）；pr-create-failed 的 stderr 走错误条折叠区（error-map 主文案无插值）。
  'error.init-failed': '在 {path} 初始化 Git 仓库失败：{reason}。',
  'error.pr-tool-missing': 'PR 命令行工具（{tool}）不可用：请安装 GitHub CLI 并完成 gh auth login 后重试。',
  'error.pr-create-failed': '创建 PR 失败，详见下方输出。',
  // V3 批次四检查点新码（plan §6.5）：无记录 seq 的操作侧拒绝——诚实降级文案
  // （Host 重启/会话处置后的回合无变更记录，不伪造数据）。
  'error.checkpoint-unavailable': '检查点不可用（seq {seq}）：宿主重启或会话处置后的回合没有变更记录。',
  // 0.4.1 Phase 0 fail-closed 两码（docs/dsh-gitkit-会话级改造计划-v3.md §4 条目 2/7）：
  // scope-required = 写作用域无法确定的主文案「多工作区，写入已停用」+ reason token
  // 原样插值（'ambiguous-session-workspace'/'no-session-context'——agentTools {mode}
  // 同款配置 token 词条纪律）；scope-unavailable = 会话/目录不可解析（details.sessionId
  // 如实说明；0.5.0 起带重试入口——会话恢复后重试即成功，计划 v3 §3.7/§3.9）。
  'error.scope-required': '多工作区，写入已停用（{reason}）。',
  'error.scope-unavailable': '会话工作区不可用（{sessionId}）。',
  // UI 批次 B：details 缺席/形状漂移（无 sessionId）⇒ 无插值的替代文案。
  'error.scope-unavailable.none': '会话工作区不可用。',
  // workspaceOverride 钉死态的「已固定」徽标（计划 §3.8：header tooltip 与变更 tab 顶栏
  // 绑定条消费；0.5.0 起读数即本会话分片流）。
  'repo.fixed': '已固定',
  // 0.5.0（计划 v3 §3.7 locale 行）：面板绑定仓库文案（header tooltip——repoRoot 全路径
  // + 会话短码；{session} = sessionId 前 8 位）。
  'repo.bound': '绑定仓库：{repoRoot}（会话 {session}）',
  // 0.5.0 错误映射行：网关 lookup 面四码（arguments-invalid / lookup-unavailable /
  // lookup-not-found / provider-mismatch）统一提示——先刷新页面；仍无效则重启 DSH
  // （同时覆盖旧 client / 新 host 与 新 client / 宿主机仍缓存旧 Typert 描述符）。
  'refresh.hint': '插件与当前 DSH 宿主版本不一致。请先刷新页面；如果仍然无效，请完全重启 DSH 后再打开本页。',
  // 0.5.0 迭代：RPC 适配层经 ping 协议版本确认宿主仍是旧描述符——刷新页面必然无效。
  'refresh.hostOutdated': 'DSH 宿主仍在运行旧版插件，仅刷新页面不会生效。请完全退出并重新启动 DSH，然后再打开本页。',
  'error.gateway-service-unavailable': 'git 服务尚未就绪，请重试。',
  'error.gateway': '请求失败（{code}）。',
  'error.action.setUpstream': '设置 upstream 并推送',
  'error.action.fetch': '获取（fetch）',
  'error.action.pull': '拉取（pull）',
  'error.action.abort': '放弃操作',
  // V3 批次一：git/merge-conflict 错误面板的「解决冲突…」入口（plan §3.7——打开变更
  // tab 的冲突面板；'error.action.resolve' 消费方 = 变更 tab 就地开面板 / 图 tab 跨槽
  // 路由到变更 tab）。
  'error.action.resolve': '解决冲突…',
  // ── checkpoint：V3 批次四 [39][40][41] 会话改动时间线 + 归因徽标（v3-implementation-plan
  //    §6.6；相对时间复用 blame.time.* 词典——本组不另造相对时间词汇）。诚实降级口径：
  //    turnUnavailable/unknownTip 明示「宿主重启/会话处置后的记录不保留」（DE=A）。──
  'checkpoint.toggle': '会话改动时间线',
  'checkpoint.toggleCount': '会话改动时间线（{count} 回合）',
  'checkpoint.regionAria': '会话改动时间线',
  'checkpoint.loading': '回合清单加载中…',
  'checkpoint.empty': '当前会话还没有已记录的回合变更。',
  'checkpoint.turn': '回合 {turn}',
  'checkpoint.fileCount': '{count} 个文件',
  'checkpoint.turnUnavailable': '该回合的变更记录不可用（宿主重启或会话处置后的记录不保留）。',
  'checkpoint.restore': '恢复此回合',
  'checkpoint.restore.running': '恢复中…',
  'checkpoint.restore.title': '恢复此回合的文件？',
  'checkpoint.restore.message': '将把回合 {turn} 的 {count} 个文件恢复到该回合开始前的内容，无法自动撤销。',
  'checkpoint.restore.applied': '已恢复 {count} 个文件到该回合开始前的内容。',
  'checkpoint.restore.partial': '已恢复 {applied} 个文件；{failed} 个失败——回合后内容又被改动的文件无法应用，已成功项不回滚。',
  'checkpoint.diffLoading': '差异加载中…',
  'checkpoint.reason.completed': '完成',
  'checkpoint.reason.aborted': '已中止',
  'checkpoint.reason.blocked': '被阻塞',
  'checkpoint.reason.error': '出错',
  'checkpoint.reason.maxTokens': '达到 token 上限',
  'checkpoint.reason.interrupted': '被中断',
  'checkpoint.reason.forked': '已分叉',
  'checkpoint.expandAria': '展开回合 {turn} 的文件清单',
  'checkpoint.collapseAria': '收起回合 {turn} 的文件清单',
  'checkpoint.filterAria': '按归因筛选变更列表',
  'checkpoint.filter.all': '全部',
  'checkpoint.filter.empty': '没有符合该归因筛选的变更文件。',
  'checkpoint.attribution.agent': '回合',
  'checkpoint.attribution.user': '用户',
  'checkpoint.attribution.mixed': '混合',
  'checkpoint.attribution.unknown': '无记录',
  'checkpoint.attribution.agentTip': '回合 {turns} 由 agent 改动',
  'checkpoint.attribution.userTip': '没有已记录的回合触及此文件。',
  'checkpoint.attribution.mixedTip': '回合命中，但回合结束后又被改动。',
  'checkpoint.attribution.unknownTip': '宿主重启前的回合没有变更记录，无法归因。',
  // ── common：错误面板动作与折叠区（spec §4） ──
  'common.retry': '重试',
  // UI 批次 B：lookup 面四码的「刷新页面」动作（GitErrorNotice 的 ACTION_KEYS：reload）。
  'common.reload': '刷新页面',
  // 0.5.0 迭代：变更面板手动刷新入口（嵌套目录改动除轮询外的即时刷新手段）。
  'common.refresh': '刷新',
  'common.details': '详情',
  'common.close': '关闭',
  // UI 批次 D · WS-B：密集行文字动作的 ⋯ 溢出菜单触发器可访问名。
  'common.moreActions': '更多操作',
  // ── UI 批次 C5/C6：提交对话框脏态关闭确认（4 键）+ 成功播报（变更面板 3 键 /
  //    header 直跑 5 键；直推复用既有 push.done）──
  'commit.close.title': '放弃这次提交？',
  'commit.close.message': '提交信息与选项尚未提交，关闭后将丢失。',
  'commit.close.confirm': '放弃并关闭',
  'commit.close.cancel': '继续编辑',
  'commit.done': '提交完成。',
  'changes.announce.stage': '已暂存 {count} 个文件。',
  'changes.announce.unstage': '已取消暂存 {count} 个文件。',
  'changes.announce.discard': '已丢弃 {count} 个文件的改动。',
  'header.done.pull': '拉取完成。',
  'header.done.fetch': '获取完成。',
  'header.done.branchSwitch': '已切换到分支 {name}。',
  'header.done.branchDelete': '已删除分支 {name}。',
  'header.done.initRepo': '已初始化 Git 仓库。',
} as const

/** en 词典——与 zh 逐键对齐（check:locale 与 locales.spec 双重校验）。 */
export const gitEn = {
  // ── header ──
  'header.title': 'Git repository status',
  'header.checking': 'Git…',
  'header.hostOutdated': 'Plugin version mismatch',
  'header.branch': '{name}',
  'header.detached': 'HEAD detached at {oid}',
  'header.unborn': 'Empty repository (no commits yet)',
  'header.noRepo': 'Not a git repository',
  // UI batch B: the three unavailable codes get their own header labels (same voice as the
  // error-notice copy — an invalid override / an unresolvable session is not "not a repo").
  'header.overrideInvalid': 'workspaceOverride unavailable',
  'header.scopeUnavailable': 'Session workspace unavailable',
  // UI batch C1: three-state session hook — no session coordinate (null/'' same rule)
  // and pool disposal (disposeAll) each get their own frame (shared by label + notice).
  'header.noSession': 'No session',
  'header.disposed': 'The Git data plane stopped. Reload the page.',
  'header.badge': '{count} changes',
  // ── menu ──
  'menu.openChanges': 'Open changes panel',
  'menu.graph': 'Commit graph',
  'menu.commit': 'Commit…',
  'menu.commitPush': 'Commit & Push…',
  'menu.push': 'Push',
  'menu.pull': 'Pull',
  'menu.fetch': 'Fetch',
  'menu.branches': 'Branches',
  'menu.branchCompare': 'Compare with current branch…',
  'menu.branchReset': 'Reset current branch…',
  // V3 batch-2 rows (v3-implementation-plan §4.6): merge/rebase rows open dialogs.
  'menu.branchMerge': 'Merge into current branch…',
  'menu.branchRebase': 'Rebase onto…',
  // V3 batch-3 ([45]; v3-implementation-plan §5.7): header-menu "Agent tools" status
  // line (read-only display, no action surface — toggling lives in the profile
  // config). {mode} = the Config tier token verbatim ('readonly'/'readwrite' — the
  // literal config word, so users can cross-check their profile config).
  'agentTools.status.off': 'Agent tools: off',
  'agentTools.status.on': 'Agent tools: {mode} ({count} tools)',
  // V3 batch-5 ([42][43]; v3-implementation-plan §7.5): header-menu "Automation"
  // status line (read-only display, no action surface — toggling lives in the
  // profile config). {commit}/{branch} = the Config tier tokens verbatim
  // ('off'/'turn-end'/'session-start' — agentTools {mode} same discipline). The
  // recent-action summary = the first lastActions entry (host newest-first ring);
  // {kind} words live in the automation.action group; {detail} = the host whitelist
  // summary verbatim (English diagnostic style — audit discipline: no message bodies).
  'automation.status.off': 'Automation: off',
  'automation.status.on': 'Automation: commit {commit} · branch {branch}',
  'automation.status.latest': 'Recent action: {kind} {outcome} — {detail}',
  'automation.action.commit': 'auto-commit',
  'automation.action.branch': 'auto-branch',
  'automation.action.ok': 'ok',
  'automation.action.fail': 'failed',
  'menu.branchCreate': 'New branch…',
  'menu.tagCreate': 'Create tag…',
  'menu.worktree': 'Worktree…',
  'menu.branchDelete': 'Delete branch…',
  // V2 batch-4 rows (plan §6.6): init entry for the no-repository empty state ([8])
  // and the create-PR entry ([46]).
  'menu.initRepo': 'Initialize Git repository…',
  'menu.prCreate': 'Create PR…',
  // UI batch D · WS-D: six header-menu group headings (one separator + group labels;
  // groups separated by headings only).
  'menu.group.views': 'Views',
  'menu.group.commit': 'Commit',
  'menu.group.sync': 'Sync',
  'menu.group.branches': 'Branches',
  'menu.group.tags': 'Tags & worktrees',
  'menu.group.pr': 'Pull request',
  // ── problems ──
  'problems.conflicted': '{count} conflicted file(s)',
  'problems.clean': 'Working tree clean',
  // ── shortcut：[51] V2 batch-4 hit the command-palette mechanism (spike found=true) —
  //    global shortcuts are registered (ctx.shortcuts); the footer shows real keys.
  //    Keys chosen against the dsh ShortcutRegistry validation rules (Ctrl/Cmd+C is a
  //    system-reserved binding — review fix) ──
  'shortcut.hint': 'Global shortcuts: Ctrl/Cmd+Shift+E changes · Ctrl/Cmd+Shift+G graph (editable in Settings → Keyboard shortcuts)',
  'shortcut.noSession': 'No open session.',
  // ── tab ──
  'tab.changes.title': 'Git changes',
  'tab.graph.title': 'Commit graph',
  // ── graph：GitGraphTab ──
  // P3-4 (v2 plan §10): dead key 'graph.head' removed on both languages — no
  // t('graph.head') call exists; the detached marker is the literal 'HEAD' at the
  // consumers (rowRefChips/detailViewModel keep their own comment).
  'graph.loadMore': 'Loading more commits…',
  // UI batch D · WS-C: label of the keyboard-reachable graph pagination button.
  'graph.loadMoreAction': 'Load more commits',
  'graph.noCommits': 'No commits.',
  'graph.loading': 'Loading…',
  // UI batch C1: three-state session hook (no session coordinate / pool disposed).
  'graph.noSession': 'No session — the commit graph is unavailable.',
  'graph.disposed': 'The Git data plane stopped; the commit graph is unavailable. Reload the page.',
  'graph.detail.files': 'Changed files ({count})',
  'graph.detail.totalTruncated': 'The changed-file list was truncated by the budget.',
  // ── graph.search：graph tab top bar search + filter chips (V2 batch 2 [35]) ──
  'graph.search.placeholder': 'Search commit messages…',
  'graph.search.authorPlaceholder': 'Search author…',
  'graph.search.authorHint': 'The author matches by substring or regex.',
  'graph.search.chipQuery': 'Message: {query}',
  'graph.search.chipAuthor': 'Author: {author}',
  'graph.search.clear': 'Clear filters',
  'graph.search.emptyResult': 'No commits match the filters.',
  // ── graph.wip：synthetic WIP node at the top of the graph ([38]) ──
  'graph.wip.label': 'Uncommitted changes',
  'graph.wip.counts': 'Staged {staged} · Changes {unstaged} · Untracked {untracked} · Conflicts {conflicted}',
  // ── graph.compare：branch compare panel ([36]) ──
  'graph.compare.title': 'Compare branches: {compare} ← {base}',
  'graph.compare.ahead': 'Ahead of {base} ({count})',
  'graph.compare.behind': 'Behind {base} ({count})',
  'graph.compare.mergeBase': 'Merge base: {oid}',
  'graph.compare.empty': 'No commits unique to this side.',
  'graph.compare.pending': 'Loading compare…',
  'graph.compare.close': 'Close compare',
  // ── graph.path：single-file history path mode top bar ([60]) ──
  'graph.path.chip': 'File history: {path}',
  'graph.path.exit': 'Exit file history',
  // ── changes：C2 GitChangesTab ──
  // P3-5 (v2 plan §10): dead key 'changes.oversized' removed — the actual placeholder
  // is 'diff.oversized' (FileDiffView.tsx).
  'changes.staged': 'Staged',
  'changes.unstaged': 'Changes',
  'changes.untracked': 'Untracked',
  'changes.conflicted': 'Conflicts',
  'changes.loading': 'Loading repository status…',
  'changes.statusError': 'Repository status failed to load. See the error above.',
  // UI batch C1: three-state session hook (no session coordinate / pool disposed).
  'changes.noSession': 'No session — Git changes are unavailable.',
  'changes.disposed': 'The Git data plane stopped; the changes panel is unavailable. Reload the page.',
  'changes.empty': 'Working tree clean — no changes.',
  'changes.emptyRepo': 'Empty repository: no commits yet. Stage files and make the first commit.',
  'changes.binary': 'Binary',
  'changes.truncated': 'The diff content exceeded the per-file limit and was truncated.',
  'changes.loadFailed': 'Diff failed to load (over budget or the command failed).',
  'changes.stage': 'Stage',
  'changes.unstage': 'Unstage',
  'changes.discard': 'Discard',
  'changes.checkAria': 'Toggle the staged checkbox for {path}',
  'changes.submodule': 'Submodule',
  'changes.discardConflict': 'If the file still has unresolved conflict markers, resolve them before discarding.',
  'changes.blameMode': 'Blame',
  'changes.diffMode': 'Diff',
  'changes.fileHistory': 'File history',
  // ── changes.submodule：[61] submodule badge details (plan §6.6: badge → details
  //    panel, submoduleStatus list — path / current vs recorded oid highlight / state) ──
  'submodule.details': 'Submodule details',
  'submodule.loading': 'Loading submodule status…',
  'submodule.empty': 'No submodules.',
  'submodule.state.clean': 'clean',
  'submodule.state.dirty': 'dirty',
  'submodule.state.uninitialized': 'uninitialized',
  'submodule.state.mismatch': 'HEAD drifted',
  'submodule.state.unknown': 'unknown',
  'submodule.recordedOid': 'Recorded oid: {oid}',
  'submodule.currentOid': 'Current oid: {oid}',
  'submodule.mismatchHint': 'The submodule HEAD differs from the recorded oid.',
  // ── changes.hunk：hunk/line-level checkboxes in the diff area ([10]; D7=B both
  //    sides — worktree side = stage, staged side = reverse; plan §5.6) ──
  'changes.hunkCheckAria': 'Toggle the whole hunk ({header})',
  'changes.lineCheckAria': 'Toggle staging for line {line}',
  // ── changes.crlf：CRLF notice bar ([56]; collapsible, non-blocking) ──
  'changes.crlf.title': 'Line-ending notice',
  'changes.crlf.summary': 'core.autocrlf = {value}; {count} file(s) mix CRLF/LF.',
  'changes.crlf.unset': 'unset',
  'changes.crlf.files': 'Files with mixed line endings: {files}',
  // ── stash：stash count chip → panel in the changes tab ([14]; D4=B includeUntracked
  //    ticked by default + untracked count hint; plan §5.6) ──
  'stash.chip': 'Stash',
  'stash.chipCount': 'Stash ({count})',
  'stash.panelTitle': 'Stash entries',
  'stash.loading': 'Loading stash…',
  'stash.empty': 'No stash entries.',
  'stash.pushAll': 'Stash all changes',
  'stash.pushAllIncludeUntracked': 'Include untracked files (-u)',
  'stash.untrackedHint': '{count} untracked file(s) will be stashed too; large artifacts are easy to sweep in — untick to exclude them.',
  'stash.pop': 'Apply',
  'stash.drop': 'Drop',
  'stash.popConflict': 'The apply hit conflicts: the stash entry is kept and nothing was lost. Resolve the conflicts and retry.',
  'stash.drop.title': 'Drop stash',
  'stash.drop.message': 'Stash entry {index} ({message}) will be dropped; this cannot be undone.',
  // ── conflict：V3 batch-1 [13] conflict bar + panel (v3-implementation-plan §3.7:
  //    persistent bar at the top of the changes tab (count + operation badge) → panel
  //    (file list with code/kind badges + ours/theirs buttons gated by
  //    oursExists/theirsExists + DD explicit same-effect confirm + manual mark row) →
  //    footer continue/abort (danger gate)) ──
  'conflict.bar.label': 'Conflicts to resolve ({count})',
  'conflict.bar.resolved': 'All conflicts resolved — the operation awaits continue',
  'conflict.operation.cherry-pick': 'cherry-pick in progress',
  'conflict.operation.revert': 'revert in progress',
  'conflict.operation.merge': 'merge in progress',
  'conflict.operation.rebase': 'rebase in progress',
  'conflict.panelTitle': 'Resolve conflicts',
  'conflict.loading': 'Loading conflict list…',
  'conflict.empty': 'No unresolved conflicts.',
  'conflict.kind.modified': 'modified',
  'conflict.kind.added': 'added',
  'conflict.kind.deleted': 'deleted',
  'conflict.ours': 'Keep ours',
  'conflict.theirs': 'Take theirs',
  'conflict.ddAccept': 'Accept deletion (deleted on both sides; both directions are equivalent)',
  'conflict.ddConfirmHint': 'Click again to confirm the deletion.',
  'conflict.markResolved': 'I edited it manually — mark resolved',
  'conflict.selectHint': 'Select a file to see its resolution actions.',
  'conflict.continue': 'Continue operation',
  'conflict.continueRunning': 'Continuing…',
  'conflict.continueDone': 'The operation is complete.',
  'conflict.continueNext': 'Stopped at the next batch of conflicts ({count} file(s)); keep resolving.',
  'conflict.abort': 'Abort operation',
  'conflict.abort.title': 'Abort the current operation',
  'conflict.abort.message': 'The in-progress {op} operation will be aborted and rolled back to its pre-operation state; this cannot be undone.',
  'conflict.resolving': 'Working…',
  // ── diff：FileDiffView ──
  'diff.loading': 'Loading diff…',
  'diff.binary': 'Binary file — no textual diff.',
  'diff.oversized': 'The diff of this file exceeds the size limit and was not loaded.',
  'diff.truncated': 'The diff is long; only the first {count} lines are rendered.',
  'diff.empty': 'This file has no textual diff.',
  // ── blame：ChangesTab file detail blame mode ([34]; D3=B -L slice loading) ──
  'blame.loading': 'Loading blame…',
  'blame.empty': 'This file has no blameable lines.',
  'blame.chunkHint': 'Large file: blame loads in slices as you scroll.',
  'blame.oversizedFallback': 'Blame for this file exceeds the per-call cap and cannot be sliced.',
  'blame.time.now': 'just now',
  'blame.time.minutes': '{count} min ago',
  'blame.time.hours': '{count} h ago',
  'blame.time.days': '{count} d ago',
  // ── confirm ──
  'confirm.ok': 'Confirm',
  'confirm.cancel': 'Cancel',
  'confirm.dangerCheckbox': 'I understand this cannot be undone',
  'confirm.discard.title': 'Discard working-tree changes',
  'confirm.discard.message': 'Discard working-tree changes of {count} file(s)? This cannot be undone.',
  'confirm.discard.itemsTitle': 'The working-tree changes of these files will be discarded:',
  'confirm.push.diverged': 'The remote has commits the local branch does not (behind {behind}); merge remote changes before pushing.',
  'confirm.setUpstreamTitle': 'Set upstream and push',
  'confirm.setUpstreamMessage': 'The current branch has no upstream. Confirming will push and set up tracking (push --set-upstream).',
  // ── admin：V2 批次一管理面对话框（branch/tag/worktree/push；en 与 zh 逐键对齐）──
  'branch.detached': 'HEAD detached ({oid})',
  'branch.create.title': 'New branch',
  'branch.create.nameLabel': 'Branch name',
  'branch.create.startLabel': 'Start point (optional; defaults to HEAD)',
  'branch.create.checkout': 'Check out after creation',
  'branch.create.nameRequired': 'Branch name must not be empty.',
  'branch.delete.title': 'Delete branch',
  'branch.delete.message': 'Delete branch {name}? Git rejects deleting unmerged commits.',
  'tag.create.title': 'Create tag',
  'tag.create.nameLabel': 'Tag name',
  'tag.create.messageLabel': 'Annotation (optional; providing one creates an annotated tag)',
  'tag.create.targetLabel': 'Target commit',
  'tag.create.nameRequired': 'Tag name must not be empty.',
  'tag.menuDelete': 'Delete tag…',
  'tag.menuCreateHere': 'Create tag here…',
  'tag.delete.title': 'Delete tag',
  'tag.delete.message': 'Delete tag {name}?',
  'worktree.title': 'Worktrees',
  'worktree.empty': 'No linked worktrees.',
  'worktree.detached': '(detached)',
  'worktree.bare': '(bare)',
  'worktree.locked': '(locked)',
  'worktree.remove': 'Remove',
  'worktree.removeTitle': 'Remove worktree',
  'worktree.removeMessage': 'Remove {path}?',
  'worktree.removeForceMessage': 'This worktree may have uncommitted changes; force removal cannot be undone.',
  'worktree.removeForce': 'Force remove',
  'worktree.addTitle': 'Add worktree',
  'worktree.pathLabel': 'Path',
  'worktree.existingBranch': 'Existing branch',
  'worktree.newBranch': 'New branch',
  'worktree.branchLabel': 'Branch name',
  'worktree.add': 'Create',
  'worktree.pathRequired': 'Path must not be empty.',
  'worktree.branchRequired': 'Branch name must not be empty.',
  'worktree.modeLabel': 'Branch source',
  // ── init：[8] empty-state guidance card for non-git directories (plan §6.6:
  //    copy + init button; hidden while workspaceOverride is pinned — see
  //    init-empty-state.ts for the exact visibility rule) ──
  'init.card.title': 'This directory is not a Git repository yet',
  'init.card.body': 'Initialize it to use the changes review and the commit graph.',
  'init.card.action': 'Initialize Git repository',
  'init.card.running': 'Initializing…',
  'push.title': 'Push',
  'push.remoteLabel': 'Remote',
  'push.setUpstreamMissing': 'The branch has no upstream; tracking will be set up with this push.',
  'push.force': 'Force push (overwrites the remote)',
  'push.forceMessage': 'Force push overwrites the remote branch with the local one; commits unique to the remote are lost and cannot be recovered.',
  'push.forceConfirmTitle': 'Confirm force push',
  'push.done': 'Push completed.',
  // ── pr：[46] PR dialog (AI description button + base picker + draft + creation
  //    danger gate + success URL) and [69] prForBranch link display (plan §6.6).
  //    [70] (merge-policy convention paragraph) lives in the host prompt assembly —
  //    no client dictionary keys. ──
  'pr.title': 'Create PR',
  'pr.titleLabel': 'Title',
  'pr.bodyLabel': 'Description',
  'pr.baseLabel': 'Base branch',
  'pr.baseDefault': 'the remote default branch',
  'pr.generate': 'Generate description with AI',
  'pr.generating': 'Generating…',
  'pr.draft': 'Draft PR',
  'pr.create': 'Create PR',
  'pr.creating': 'Creating…',
  'pr.createConfirmTitle': 'Confirm PR creation',
  'pr.createConfirmMessage': 'A PR will be created in the remote repository (publicly visible): {head} → {base}.',
  'pr.aiOverwriteTitle': 'Overwrite the current title and description?',
  'pr.aiOverwriteMessage': 'The generated text will replace the current title and description.',
  'pr.success': 'The PR was created.',
  'pr.linkLabel': 'Linked PR',
  'pr.link.badge': '↗ PR #{number}',
  // ── timeTravel：[37] cherry-pick / revert / reset (row menu + reset submenu) ──
  'menu.commitCherryPick': 'Cherry-pick onto current branch',
  'menu.commitRevert': 'Revert this commit',
  'timeTravel.cherryPick.title': 'Cherry-pick commit',
  'timeTravel.cherryPick.message': 'Applies {shortOid} {subject} onto the current branch.',
  'timeTravel.revert.title': 'Revert commit',
  'timeTravel.revert.message': 'Creates a new commit undoing {shortOid} {subject}.',
  'timeTravel.reset.title': 'Reset current branch to {target}',
  'timeTravel.reset.kindLabel': 'Reset mode',
  'timeTravel.reset.soft': 'soft — keep changes staged',
  'timeTravel.reset.mixed': 'mixed — keep changes in the working tree (unstaged)',
  'timeTravel.reset.hard': 'hard — discard all uncommitted changes (irreversible)',
  'timeTravel.reset.hardMessage': 'Discards the uncommitted changes of {count} file(s); this cannot be undone.',
  // ── merge / rebase：V3 batch-2 [28][29] dialogs (v3-implementation-plan §4.6:
  //    branch-selector rows — merge (branch picker + ff tri-state radio + message
  //    editor when no-ff + always-danger confirm — a merge commit is externally
  //    visible) / rebase (upstream picker + optional onto + always-danger confirm —
  //    rewrite-history wording shown); conflict path adds no new UI) ──
  'merge.title': 'Merge into current branch',
  'merge.currentBranch': 'Current branch: {name}',
  'merge.branchLabel': 'Branch to merge',
  'merge.branchEmpty': 'No branch to merge',
  'merge.ffLabel': 'Fast-forward mode',
  'merge.ff.auto': 'auto — fast-forward when possible, otherwise create a merge commit',
  'merge.ff.ffOnly': 'ff-only — fast-forward only (rejected when not possible, zero changes)',
  'merge.ff.noFf': 'no-ff — always create a merge commit',
  'merge.messageLabel': 'Merge commit message (optional; generated by git when empty)',
  'merge.dangerNote': 'Merging moves the current branch pointer; no-ff also creates a merge commit — an externally visible action.',
  'merge.merging': 'Merging…',
  'rebase.title': 'Rebase current branch',
  'rebase.currentBranch': 'Current branch: {name}',
  'rebase.upstreamLabel': 'Upstream (rebase base)',
  'rebase.upstreamEmpty': 'No branch to rebase onto',
  'rebase.ontoLabel': 'onto (optional; defaults to upstream)',
  'rebase.rewriteNote': 'Rebase rewrites the current branch history: commits after the base are replayed as new commits (oids change); if they were pushed, the next push requires force.',
  'rebase.rebasing': 'Rebasing…',
  // ── commit：C4 GitCommitDialog（en 与 zh 逐键对齐；种子值随 host locale/en.json）──
  'commit.title': 'Commit',
  'commit.placeholder': 'Commit message (Conventional Commits recommended)',
  'commit.generate': 'Generate with AI',
  'commit.generating': 'Generating…',
  'commit.fetching': 'Fetching…',
  'commit.pulling': 'Pulling…',
  'commit.amend': 'Amend previous commit {shortOid} {subject}',
  'commit.amendWarning': 'The previous commit was already pushed: amending rewrites published history, and the next push will require force.',
  'commit.stagedCount': '{count} file(s) staged',
  'commit.notConventional': 'The message does not follow Conventional Commits (non-blocking)',
  'commit.commit': 'Commit',
  'commit.commitPush': 'Commit & Push',
  'commit.committing': 'Committing…',
  'commit.pushing': 'Pushing…',
  'commit.messageCount': '{count} characters',
  'commit.amendFallback': 'Amend previous commit',
  'commit.amendNoEdit': 'Leave the message empty when amending to keep the previous one.',
  'commit.skipHooks': 'Skip hooks (--no-verify)',
  'commit.aiOverwriteTitle': 'Overwrite the current commit message?',
  'commit.aiOverwriteMessage': 'The generated message will replace the current content of the editor.',
  // ── commit.trailers：[18] attribution trailer editor (plan §5.6 ①; preset
  //    Co-authored-by / Generated-by rows, add/remove; invalid lines warn inline,
  //    non-blocking — mirrors the Conventional precheck) ──
  'commit.trailers.label': 'Attribution trailers (optional; one Key: value per line)',
  'commit.trailers.addCoauthored': '+ Co-authored-by',
  'commit.trailers.addGenerated': '+ Generated-by',
  'commit.trailers.invalid': 'Trailer lines must look like Key: value (non-blocking; the host validates them).',
  // ── commit.guard：[21][22] guardrail result panel (plan §5.6 ②; blocked ⇒ commit
  //    disabled + violation list + danger-override entry for exemptible kinds;
  //    D5=secret kind is a hard block and cannot be exempted) ──
  'commit.guard.title': 'Commit guardrails',
  'commit.guard.scanning': 'Scanning staged content…',
  'commit.guard.clean': 'Guardrail check passed — no violations.',
  'commit.guard.blocked': '{count} violation(s) found; the commit is blocked.',
  'commit.guard.secretHint': 'Secret violations cannot be exempted; remove them and commit again.',
  'commit.guard.override': 'I confirm the violations above (except secrets) may be committed',
  'commit.guard.kind.secret': 'Secret',
  'commit.guard.kind.env-file': '.env file',
  'commit.guard.kind.large-file': 'Large file',
  'commit.guard.kind.build-artifact': 'Build artifact',
  'commit.guard.kind.eol-mixed': 'Mixed line endings',
  // ── commit.process：[63] hook output collapse ([63]; process field + git/hook-failed
  //    details; long output keeps the tail via redactTail — P3-3 revival) ──
  'commit.process.title': 'Commit command output (hooks included)',
  'commit.process.stdout': 'stdout',
  'commit.process.stderr': 'stderr',
  'commit.process.timedOut': 'The command timed out.',
  'commit.process.duration': 'Took {ms} ms',
  'commit.process.truncated': 'Output was long; only the tail is kept.',
  // ── errors ──
  'error.no-repository': 'This is not a git repository (or git is currently unavailable).',
  'error.identity-missing': 'Missing git identity: {missing}. Set user.name / user.email first.',
  'error.nothing-staged': 'Nothing is staged.',
  'error.empty-message': 'The commit message must not be empty.',
  'error.no-upstream': 'Branch {branch} has no upstream.',
  'error.no-remote': 'No usable remote: {remotes}.',
  // UI batch B: the host's "no remote configured at all" shape (remote-ops.ts:519, remotes: [])
  // interpolates to nothing — alternative copy without interpolation.
  'error.no-remote.none': 'This repository has no remotes configured.',
  'error.diverged': 'Local and remote have diverged (ahead {ahead}, behind {behind}). Pull first.',
  'error.push-rejected': 'The push was rejected by the remote; pull remote changes first.',
  'error.auth-failed': 'Authentication failed. If a credential-manager window appears, sign in and retry.',
  'error.pull-diverged': 'Local and remote have diverged (ahead {ahead}, behind {behind}); a fast-forward is not possible. Merge or rebase, then retry.',
  'error.timeout': 'The git command timed out ({op}).',
  'error.git-error': 'The git command failed ({op}).',
  'error.llm-route-unresolved': 'Unable to resolve the AI model route.',
  'error.llm-failed': 'AI commit-message generation failed: {reason}',
  // 0.5.0 (plan v3 §3.7 error-mapping row): narrowed to "override is invalid" — the only
  // remaining source is a workspaceOverride directory that does not resolve (scope rule 1).
  'error.session-workspace-unresolved': 'The configured workspaceOverride directory is unavailable (missing or unresolvable). Check the plugin configuration.',
  'error.no-paths': 'No file paths were given.',
  'error.bad-request': 'The request was not executed: {reason}.',
  'error.hook-failed': 'The commit was rejected by a git hook; see the output below.',
  'error.no-branch': 'HEAD is detached or the repository is unborn; this operation needs a branch.',
  'error.dirty-worktree': 'The working tree of {branch} has uncommitted changes ({pathCount} file(s)); commit or stage them before pulling.',
  // UI batch B: branch is null (merge/rebase on a detached HEAD) — alternative copy without it.
  'error.dirty-worktree.none': 'The working tree has uncommitted changes ({pathCount} file(s)); commit or stage them before pulling.',
  'error.choose-remote': 'Multiple remotes exist and none is the default: {remotes}. Specify a remote first.',
  // V2 batch-1 admin codes (plan §3.4); the bad-request reason union extension
  // ('force-unacknowledged') reuses the existing 'error.bad-request' interpolation.
  'error.branch-not-found': 'Branch {name} does not exist.',
  'error.branch-not-merged': 'Branch {name} has unmerged commits; the delete was rejected.',
  'error.branch-exists': 'Branch {name} already exists.',
  'error.tag-exists': 'Tag {name} already exists.',
  'error.tag-not-found': 'Tag {name} does not exist.',
  'error.worktree-failed': 'The worktree operation failed ({path}).',
  // V2 batch-2 history codes (plan §4.4); the bad-request reason union extension
  // ('follow-without-path') reuses the existing 'error.bad-request' interpolation.
  'error.blame-oversized': 'Blame for {path} has {lineCount} lines, above the per-call cap ({maxLines}); browse by line ranges.',
  'error.merge-conflict': 'The {op} operation hit conflicts ({count} file(s)): resolve them, or abort the operation.',
  'error.unknown-revision': 'Git cannot resolve {revision} ({op}).',
  'error.operation-in-progress': 'A {op} operation is already in progress: resolve it or abort it first.',
  // V2 batch-3 commit-pipeline/guardrail codes (plan §5.4); the bad-request reason
  // union extension ('malformed-trailer') reuses the existing 'error.bad-request'
  // interpolation — no new key.
  'error.stage-patch-failed': 'Applying the selected patch failed ({path}): fall back to staging/unstaging the whole file.',
  'error.stash-not-found': 'Stash entry {index} was not found (it may already be applied or dropped).',
  'error.commit-blocked': 'The commit is blocked by guardrails ({count} violation(s)).',
  // V2 batch-4 integration codes (plan §6.4): init-failed interpolates path + the
  // host-determined reason; pr-create-failed's stderr goes to the error-notice
  // details fold (no interpolation in the main copy).
  'error.init-failed': 'Initializing a Git repository at {path} failed: {reason}.',
  'error.pr-tool-missing': 'The PR command-line tool ({tool}) is unavailable: install the GitHub CLI and run gh auth login first.',
  'error.pr-create-failed': 'Creating the PR failed; see the output below.',
  // V3 batch-4 checkpoint code (plan §6.5): operator-side rejection of a record-less
  // seq — honest-degradation copy (turns from before a Host restart or session
  // disposal carry no change records; no data is fabricated).
  'error.checkpoint-unavailable': 'The checkpoint is unavailable (seq {seq}): turns from before a Host restart or session disposal carry no change records.',
  // 0.4.1 Phase 0 fail-closed codes (docs/dsh-gitkit-会话级改造计划-v3.md §4 items 2/7).
  // 0.5.0: scope-unavailable carries a retry entry (retrying after the session is back succeeds).
  'error.scope-required': 'Multiple workspaces active; writes are disabled ({reason}).',
  'error.scope-unavailable': 'Session workspace unavailable ({sessionId}).',
  // UI batch B: details missing / drifted (no sessionId) — alternative copy without interpolation.
  'error.scope-unavailable.none': 'Session workspace unavailable.',
  // The "pinned" badge for a workspaceOverride-bound workspace (plan §3.8).
  'repo.fixed': 'Pinned',
  // 0.5.0 (plan v3 §3.7 locale row): bound-repository copy for the header tooltip
  // ({session} = first 8 chars of the session id).
  'repo.bound': 'Bound repository: {repoRoot} (session {session})',
  // 0.5.0 error-mapping row: the four gateway lookup codes share one hint — refresh the
  // page first, and fully restart DSH if it persists (covers both stale client and stale
  // host Typert manifest caches).
  'refresh.hint': 'The plugin and the running DSH host versions do not match. Refresh the page first; if the problem persists, fully restart DSH and reopen this page.',
  // 0.5.0 iteration: the RPC layer confirmed through ping that the host still serves the
  // old descriptor — refreshing the page can never fix that.
  'refresh.hostOutdated': 'The DSH host is still running the previous plugin build. Refreshing the page cannot fix this. Fully restart DSH, then open this page again.',
  'error.gateway-service-unavailable': 'The git service is not ready yet. Retry.',
  'error.gateway': 'The request failed ({code}).',
  'error.action.setUpstream': 'Set upstream and push',
  'error.action.fetch': 'Fetch',
  'error.action.pull': 'Pull',
  'error.action.abort': 'Abort operation',
  // V3 batch-1: the "Resolve conflicts…" entry of the git/merge-conflict error panel
  // (plan §3.7 — opens the changes-tab conflict panel; consumers = the changes tab
  // opening it in place / the graph tab routing across slots to the changes tab).
  'error.action.resolve': 'Resolve conflicts…',
  // ── checkpoint: V3 batch-4 [39][40][41] session change timeline + attribution badges
  //    (v3-implementation-plan §6.6; relative time reuses the blame.time.* vocabulary).
  //    Honest-degradation wording: turnUnavailable / unknownTip state plainly that
  //    records do not survive a Host restart or session disposal (DE=A). ──
  'checkpoint.toggle': 'Session change timeline',
  'checkpoint.toggleCount': 'Session change timeline ({count} turns)',
  'checkpoint.regionAria': 'Session change timeline',
  'checkpoint.loading': 'Loading turn list…',
  'checkpoint.empty': 'No recorded turn changes for the current session yet.',
  'checkpoint.turn': 'Turn {turn}',
  'checkpoint.fileCount': '{count} file(s)',
  'checkpoint.turnUnavailable': 'The change record for this turn is unavailable (records do not survive a Host restart or session disposal).',
  'checkpoint.restore': 'Restore this turn',
  'checkpoint.restore.running': 'Restoring…',
  'checkpoint.restore.title': 'Restore this turn\'s files?',
  'checkpoint.restore.message': 'The {count} file(s) of turn {turn} will be restored to their content before that turn started; this cannot be undone automatically.',
  'checkpoint.restore.applied': 'Restored {count} file(s) to their pre-turn content.',
  'checkpoint.restore.partial': 'Restored {applied} file(s); {failed} failed — files changed again after the turn could not be applied; applied files are not rolled back.',
  'checkpoint.diffLoading': 'Loading diff…',
  'checkpoint.reason.completed': 'Completed',
  'checkpoint.reason.aborted': 'Aborted',
  'checkpoint.reason.blocked': 'Blocked',
  'checkpoint.reason.error': 'Error',
  'checkpoint.reason.maxTokens': 'Token ceiling',
  'checkpoint.reason.interrupted': 'Interrupted',
  'checkpoint.reason.forked': 'Forked',
  'checkpoint.expandAria': 'Expand the file list of turn {turn}',
  'checkpoint.collapseAria': 'Collapse the file list of turn {turn}',
  'checkpoint.filterAria': 'Filter the change list by attribution',
  'checkpoint.filter.all': 'All',
  'checkpoint.filter.empty': 'No change files match this attribution filter.',
  'checkpoint.attribution.agent': 'agent',
  'checkpoint.attribution.user': 'user',
  'checkpoint.attribution.mixed': 'mixed',
  'checkpoint.attribution.unknown': 'unknown',
  'checkpoint.attribution.agentTip': 'Changed by the agent in turn(s) {turns}',
  'checkpoint.attribution.userTip': 'No recorded turn touched this file.',
  'checkpoint.attribution.mixedTip': 'Changed in a recorded turn and again after it ended.',
  'checkpoint.attribution.unknownTip': 'Turns from before the Host restart carry no change records; attribution is unavailable.',
  // ── common ──
  'common.retry': 'Retry',
  // UI batch B: the "reload page" action of the four lookup codes (ACTION_KEYS: reload).
  'common.reload': 'Reload page',
  // 0.5.0 iteration: manual refresh entry in the changes panel.
  'common.refresh': 'Refresh',
  'common.details': 'Details',
  'common.close': 'Close',
  // UI batch D · WS-B: accessible name of the dense-row `⋯` overflow trigger.
  'common.moreActions': 'More actions',
  // ── UI batch C5/C6: commit-dialog dirty-close confirm (4 keys) + success
  //    announcements (3 changes-panel keys / 5 header direct-run keys; the direct push
  //    reuses the existing push.done) ──
  'commit.close.title': 'Discard this commit?',
  'commit.close.message': 'The commit message and options have not been committed; closing will discard them.',
  'commit.close.confirm': 'Discard and close',
  'commit.close.cancel': 'Keep editing',
  'commit.done': 'Commit completed.',
  'changes.announce.stage': 'Staged {count} file(s).',
  'changes.announce.unstage': 'Unstaged {count} file(s).',
  'changes.announce.discard': 'Discarded changes of {count} file(s).',
  'header.done.pull': 'Pull completed.',
  'header.done.fetch': 'Fetch completed.',
  'header.done.branchSwitch': 'Switched to branch {name}.',
  'header.done.branchDelete': 'Deleted branch {name}.',
  'header.done.initRepo': 'Git repository initialized.',
} as const

/** 本命名空间的词典键集（zh 权威；en 由 check:locale 对齐把关）。 */
export type GitLocaleKey = keyof typeof gitZh

/**
 * `declare module` 合并（spec §3.1/④）：`git` 命名空间的键域 = 本词典键集。
 * 槽注册传 `locale: NS` 后组件的 `t` 即 `TranslateNS<'git'>`。
 */
declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** dsh Git 插件的全部用户可见文案（键集权威 = gitZh）。 */
    'git': GitLocaleKey
  }
}
