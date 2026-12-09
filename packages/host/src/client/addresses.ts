/**
 * dsh-gitkit — 右栏 tab 资源地址（本模块 ask §①；spec §3.1；0.5.0 会话域化）。
 *
 * **变更审查 tab = 会话域地址**：`dsh-resource://git-changes/session/{sessionId}`——
 * 铸造与严格解析照 ui-deliverables changes.ts:143-165 范本（changesReviewAddress /
 * parseChangesReviewAddress：前缀 + 段数 + 逐段校验 + decode 容错）。同地址幂等
 * （tab-registry claim 的 contentId = address 本身，两次 open 同一 Session 是同一个
 * tab——tab-registry.ts:141-154 实读）；不同 Session 各自一个 tab。
 *
 * **提交图 tab = 会话域地址（0.5.0 提交序列 7；计划 v3 §3.7）**：
 * `dsh-resource://dsh-plugin.git/graph/{sessionId}`——同 HEAD oid 的两仓由会话域
 * 地址天然隔离（每个 Session 一个 tab 实例）。旧静态地址
 * `dsh-resource://dsh-plugin.git/graph`（0.4.x 铸造的链接/收藏）**保留一版只读
 * 兼容**（R5：canOpen 认两种形状，0.5.x 删除——tab body 的会话坐标来自 inject
 * 首参而非 contentId，旧地址打开后渲染本会话的图，功能不缺失）。
 *
 * `openResource` 对非 `dsh-resource://` 或无人认领的地址 throw（map §3.3）——认领由
 * tab 定义的 patterns（`dsh-resource://dsh-plugin.git/**` / `dsh-resource://git-changes/**`）
 * + canOpen（严格解析通过）共同完成；解析不过的地址不属于本插件（本插件铸造之外的
 * 形状一律拒绝）。
 */

/** 变更审查 tab 的地址前缀（会话域；后接 encodeURIComponent(sessionId) 单段）。 */
export const GIT_CHANGES_ADDRESS_PREFIX = 'dsh-resource://git-changes/session/'

/** 提交图 tab 的会话域地址前缀（后接 encodeURIComponent(sessionId) 单段）。 */
export const GIT_GRAPH_ADDRESS_PREFIX = 'dsh-resource://dsh-plugin.git/graph/'

/**
 * 提交图 tab 的**旧静态地址**（0.4.x；只读兼容一版——R5，0.5.x 删除）。
 * 新铸造一律走 {@link gitGraphAddress} 的会话域地址。
 */
export const GIT_GRAPH_ADDRESS = 'dsh-resource://dsh-plugin.git/graph'

/** 变更审查 tab 的会话坐标（解析产物）。 */
export interface GitChangesCoordinates {
  sessionId: string
}

/** 提交图 tab 的会话坐标（解析产物）。 */
export interface GitGraphCoordinates {
  sessionId: string
}

/**
 * 铸造一个会话的变更审查 tab 地址。
 * @param sessionId - 归属会话（slot 框架注入的 session id）。
 * @returns `dsh-resource://git-changes/session/{encoded}` 地址。
 */
export function gitChangesAddress(sessionId: string): string {
  return `${GIT_CHANGES_ADDRESS_PREFIX}${encodeURIComponent(sessionId)}`
}

/**
 * 铸造一个会话的提交图 tab 地址（0.5.0 会话域；计划 v3 §3.7）。
 * @param sessionId - 归属会话（slot 框架注入的 session id）。
 * @returns `dsh-resource://dsh-plugin.git/graph/{encoded}` 地址。
 */
export function gitGraphAddress(sessionId: string): string {
  return `${GIT_GRAPH_ADDRESS_PREFIX}${encodeURIComponent(sessionId)}`
}

/** 单段 sessionId 解析骨架（两地址共用：恰一段 + 非空 + decode 容错）。 */
function parseSessionSegment(address: string, prefix: string): string | undefined {
  if (!address.startsWith(prefix)) return undefined
  const rest = address.slice(prefix.length)
  // 恰一段：sessionId 编码后不含裸 '/'；多段/空段都不是本插件铸造的形状。
  if (rest === '' || rest.includes('/')) return undefined
  try {
    const sessionId = decodeURIComponent(rest)
    if (sessionId === '') return undefined
    return sessionId
  } catch {
    // 坏 percent 序列不是本插件铸造的地址。
    return undefined
  }
}

/**
 * 严格解析一个变更审查 tab 地址（照 ui-deliverables parseChangesReviewAddress 范本）。
 * 规则：前缀命中 → 恰一段 → 非空 → percent 解码不抛错且解码后非空。
 * @param address - 资源地址。
 * @returns 会话坐标；任何其他地址（含本插件铸造之外的形状）→ undefined。
 */
export function parseGitChangesAddress(address: string): GitChangesCoordinates | undefined {
  const sessionId = parseSessionSegment(address, GIT_CHANGES_ADDRESS_PREFIX)
  return sessionId === undefined ? undefined : { sessionId }
}

/**
 * 严格解析一个提交图 tab 地址（0.5.0 会话域；旧静态地址不在此列——canOpen 单独认领，
 * 见 {@link GIT_GRAPH_ADDRESS}）。规则同 parseGitChangesAddress。
 * @param address - 资源地址。
 * @returns 会话坐标；任何其他地址 → undefined。
 */
export function parseGitGraphAddress(address: string): GitGraphCoordinates | undefined {
  const sessionId = parseSessionSegment(address, GIT_GRAPH_ADDRESS_PREFIX)
  return sessionId === undefined ? undefined : { sessionId }
}

/**
 * tab 定义 `canOpen` 判定（认领面）：严格解析通过的变更审查地址才算本插件的。
 * @param address - 被 patterns 初筛命中的资源地址。
 * @returns 是否由本插件的变更审查 tab 类型打开。
 */
export function canOpenChangesAddress(address: string): boolean {
  return parseGitChangesAddress(address) !== undefined
}

/**
 * tab 定义 `canOpen` 判定（认领面）：提交图认两种形状——会话域地址（0.5.0 起的
 * 新铸造）与旧静态地址（0.4.x 只读兼容一版，R5）。两者形状空间不相交（旧地址无
 * 尾段，不命中带斜杠的会话域前缀），新铸造永不落到旧地址。
 *
 * **会话域不是认领判据**：tab 定义的 `canOpen` 只拿到地址（`tab-registry.ts:130`
 * `(address: string) => boolean`），拿不到当前会话——「地址里的 sessionId 与 tab body
 * 的会话是否一致」只能在 body 里比。body 的会话坐标**恒取 inject 首参**（session-faces.ts：
 * 同一页面同时显示多个会话的图不在本计划内），故地址尾段的作用是**tab 身份**（每会话
 * 一个 tab 实例、两会话不撞同一个 tab），而陈旧的跨会话地址（历史消息里的旧链接）
 * 打开后渲染的是**本会话**的图——不产生跨会话数据，也不需要为此 fail loud。
 * @param address - 被 patterns 初筛命中的资源地址。
 * @returns 是否由本插件的提交图 tab 类型打开。
 */
export function canOpenGraphAddress(address: string): boolean {
  return address === GIT_GRAPH_ADDRESS || parseGitGraphAddress(address) !== undefined
}
