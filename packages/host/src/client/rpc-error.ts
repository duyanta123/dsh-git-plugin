/**
 * dsh-gitkit — RPC 失败原因折叠助手（Phase 1 低风险去重提取；0.5.0 头注补错误映射）。
 *
 * `causeCode`/`causeMessage` 原为六个 store 文件里的逐字私有副本
 * （store/git-status-source.ts、store/git-changes-store.ts、store/git-graph-store.ts、
 * store/git-blame-store.ts、store/git-compare-store.ts、store/checkpoint-store.ts），
 * 本文件收口为唯一定义；函数体逐字节保真，语义不变：
 *  - `cause` 携带字符串 `code`（RemoteError 的域码折叠面，spec §1.0.1）⇒ 原样透传；
 *  - 否则回落载波层折叠码 `gateway/service-unavailable`（GATEWAY_UNAVAILABLE，
 *    remote/mount.ts 的单一权威定义——此处只 import，不复制字面量）；
 *  - `causeMessage`：Error ⇒ message，其余 ⇒ String()。
 *
 * **0.5.0 错误映射（提交序列 7；计划 v3 §3.7 错误映射行）**：scope 化后网关 lookup 面
 * 的错误以 **RemoteError** 抵达 client（DSH gateway client 实读：非流调用由
 * `rebuiltFailure` 重建 `{ok:false,error}` 直通——client/index.ts:871-873；流调用在
 * 迭代器内 `throw new RemoteError(frame.error.code, …)`——stream-client.ts:169-171；
 * 载波丢失由 RemoteStream.read() 内部重连、不外逸——remote-stream.ts:135-146）。两条
 * 路径的码都经 `causeCode` 的「字符串 code 原样透传」保住，**本文件函数体零改动**；码 →
 * 文案的映射在 error-map.ts（四个 gateway lookup 码统一「刷新页面以加载新插件」
 * `refresh.hint`）与状态源的不可用投影（scope-unavailable 与
 * session-workspace-unresolved 同列）。唯一折叠码的场景是流句柄 reject / 命名空间缺席
 * （remote/mount.ts `unavailableCause`——载波与本地错误，无域码可丢）。
 * 纯函数、无状态——无模块级句柄。
 */

import { GATEWAY_UNAVAILABLE } from './remote/mount.js'

/** 失败原因的域码：字符串 `code` 原样透传，否则回落 GATEWAY_UNAVAILABLE。 */
export function causeCode(cause: unknown): string {
  const code = (cause as { code?: unknown } | null)?.code
  return typeof code === 'string' ? code : GATEWAY_UNAVAILABLE
}

/** 失败原因的消息：Error ⇒ message，其余 ⇒ String(cause)。 */
export function causeMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}
