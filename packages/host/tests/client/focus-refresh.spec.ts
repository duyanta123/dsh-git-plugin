/**
 * focus-refresh 单测（0.5.0 iteration）：窗口聚焦 / 页面恢复可见合并为一次去抖刷新；
 * 不可见时不调度；清理函数移除监听并清掉待发定时器。
 */

import { describe, expect, it, vi } from 'vitest'
import { installFocusRefresh } from '../../src/client/focus-refresh.ts'
import type { FocusRefreshTargets } from '../../src/client/focus-refresh.ts'

function fakeTargets(visible = true) {
  const listeners = {
    window: new Map<string, Set<() => void>>(),
    document: new Map<string, Set<() => void>>(),
  }
  const timers = new Map<number, () => void>()
  let nextTimer = 1
  let isVisible = visible
  const add = (bucket: Map<string, Set<() => void>>, type: string, listener: () => void): void => {
    const set = bucket.get(type) ?? new Set()
    set.add(listener)
    bucket.set(type, set)
  }
  const remove = (bucket: Map<string, Set<() => void>>, type: string, listener: () => void): void => {
    bucket.get(type)?.delete(listener)
  }
  const targets: FocusRefreshTargets = {
    addWindowListener: (type, listener) => { add(listeners.window, type, listener) },
    removeWindowListener: (type, listener) => { remove(listeners.window, type, listener) },
    addDocumentListener: (type, listener) => { add(listeners.document, type, listener) },
    removeDocumentListener: (type, listener) => { remove(listeners.document, type, listener) },
    isVisible: () => isVisible,
    setTimeout: (callback) => {
      const id = nextTimer++
      timers.set(id, callback)
      return id
    },
    clearTimeout: (handle) => { timers.delete(handle as number) },
  }
  return {
    targets,
    setVisible: (value: boolean) => { isVisible = value },
    fireWindow: (type: string) => { for (const listener of [...(listeners.window.get(type) ?? [])]) listener() },
    fireDocument: (type: string) => { for (const listener of [...(listeners.document.get(type) ?? [])]) listener() },
    pending: () => timers.size,
    runTimers: () => {
      const callbacks = [...timers.values()]
      timers.clear()
      for (const callback of callbacks) callback()
    },
    listeners,
  }
}

describe('installFocusRefresh', () => {
  it('focus 与 visibilitychange 合并为一次去抖刷新；隐藏时忽略；清理移除监听和定时器', () => {
    const refresh = vi.fn()
    const harness = fakeTargets(true)
    const dispose = installFocusRefresh(refresh, harness.targets, 50)
    harness.fireWindow('focus')
    harness.fireDocument('visibilitychange')
    expect(harness.pending()).toBe(1) // 第二次事件替换旧定时器
    harness.runTimers()
    expect(refresh).toHaveBeenCalledTimes(1)

    harness.setVisible(false)
    harness.fireWindow('focus')
    harness.fireDocument('visibilitychange')
    expect(harness.pending()).toBe(0)

    harness.setVisible(true)
    harness.fireWindow('focus')
    expect(harness.pending()).toBe(1)
    dispose()
    expect(harness.pending()).toBe(0)
    expect(harness.listeners.window.get('focus')?.size ?? 0).toBe(0)
    expect(harness.listeners.document.get('visibilitychange')?.size ?? 0).toBe(0)
    refresh.mockClear()
    harness.fireWindow('focus')
    harness.runTimers()
    expect(refresh).not.toHaveBeenCalled()
  })
})
