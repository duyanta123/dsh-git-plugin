/**
 * dsh-gitkit — mount ready 门（可重铸；评审修复）。
 *
 * **为什么不是一张一次性 Promise**：`createGitRpcClient` 的每次调用先 await ready 门
 * （命名空间挂载完成前不触达 `ctx.get('remote.git')`）。0.4.x～0.5.0-⑥ 的门是一张只
 * resolve 的 Promise——`$mount` reject 时它永不 settle，于是**所有调用永久挂起**：
 * 条目 `open()` 既不失败也不成功，`onOpenFailed` 永不触发，apply 半文档里的恢复链
 * （状态错误条「重试」→ refresh → 开流失败 → onOpenFailed → retryMount 重走 $mount）
 * 是死路。本模块把门做成可重铸：
 *
 *   - `open()`：新一轮 $mount 尝试开始 ⇒ 换一张**待定**门（尝试期间的调用挂起，
 *     成功即放行——等价于旧门的挂载前等待语义）；
 *   - `resolve()`：本轮挂载成功 ⇒ 放行当前门；
 *   - `reject(cause)`：本轮挂载失败 ⇒ 拒绝当前门——在途与随后的调用折叠成
 *     `gateway/service-unavailable`（不挂死），条目 `open()` 失败触发 `onOpenFailed`
 *     ⇒ 装配半重试 $mount（apply 半的 mountInFlight 在途闸保证并发只试一次）。
 *
 * 失败与下一次尝试之间**保持拒绝态**（不换门）：这段时间的调用快速失败并触发重试，
 * 而不是挂在一张没人会 resolve 的新门上。
 */
export interface ReadyGate {
  /** 当前门（`createGitRpcClient` 每次调用现取——门随重试轮次更替）。 */
  current(): Promise<void>
  /** 新一轮 mount 尝试开始：换一张待定门。 */
  open(): void
  /** 本轮成功：放行当前门。 */
  resolve(): void
  /** 本轮失败：拒绝当前门（调用方折叠成载波不可用，不再挂死）。 */
  reject(cause: unknown): void
}

export function createReadyGate(): ReadyGate {
  let resolveCurrent: (() => void) | null = null
  let rejectCurrent: ((cause: unknown) => void) | null = null
  let gate = pending()
  return {
    current: () => gate,
    open() { gate = pending() },
    resolve() { resolveCurrent?.() },
    reject(cause) { rejectCurrent?.(cause) },
  }

  function pending(): Promise<void> {
    const next = new Promise<void>((resolve, reject) => {
      resolveCurrent = resolve
      rejectCurrent = reject
    })
    // 拒绝态的消费者是 createGitRpcClient 的 await；此处先挂一个空 catch 标为已处理，
    // 避免「失败后无任何调用」的窗口里冒 unhandledrejection。
    next.catch(() => {})
    return next
  }
}
