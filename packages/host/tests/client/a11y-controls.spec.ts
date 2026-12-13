/**
 * UI 批次 C（交互与 a11y）补测——T-007 落地的 a11y 行为此前零 spec 覆盖，本文件只补
 * 测试、不改实现：
 *   ① `radioRovingIndex` 纯函数键位（方向键循环 / Home / End / 其余键不拦截）；
 *   ② `DialogRadioGroup` 的 roving tabindex（role='radiogroup' + aria-label、每项
 *      role='radio' + aria-checked，选中项 tabindex=0、其余 -1 ⇒ 整组只停一次 Tab）；
 *   ③ 两个对话框 picker anchor 的可访问名（push.remoteLabel / pr.baseLabel 的 zh 文案）；
 *   ④ shell picker 的 aria-labelledby 指向同一渲染内标签 span 的 id。
 *
 * 写法沿用 pr-dialog / push-dialog 的静态渲染冒烟（FakePoolRpc + 业务面 +
 * renderToStaticMarkup + zhT + uiPrimitivesStub）；断言只读 data-* / aria 属性与 zh
 * 文案，不引入 jsdom（effect 半不可驱动——交互时序由纯函数断言覆盖）。
 */

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { createGitAdminFace } from '../../src/client/admin-face.ts'
import { createGitPrFace } from '../../src/client/pr-face.ts'
import {
  DialogBranchPickerField, DialogRadioGroup, radioRovingIndex,
} from '../../src/client/components/branch-action-shell.tsx'
import type { DialogBranchPickerModel } from '../../src/client/components/branch-action-shell.tsx'
import { GitPrDialog } from '../../src/client/components/GitPrDialog.tsx'
import { GitPushDialog } from '../../src/client/components/GitPushDialog.tsx'
import { branchPickerEntries } from '../../src/client/ui-model.ts'
import type { GitRpcFace } from '../../src/client/remote/mount.ts'
import { FakePoolRpc, zhT } from './support.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => (await import('./support.ts')).uiPrimitivesStub())

/** 静态标记里的一个开标签（名 + 属性表）。 */
interface OpenTag {
  name: string
  attrs: Record<string, string>
}

/**
 * 静态标记里全部开标签（React SSR 把属性值里的 `"` 转义为 `&quot;`，故 `[^"]*` 安全；
 * 闭合标签与注释不匹配）。
 */
function openTags(html: string): OpenTag[] {
  const tags: OpenTag[] = []
  for (const match of html.matchAll(/<([A-Za-z][\w-]*)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*\/?>/g)) {
    const attrs: Record<string, string> = {}
    for (const attr of (match[2] ?? '').matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) {
      attrs[attr[1] ?? ''] = attr[2] ?? ''
    }
    tags.push({ name: match[1] ?? '', attrs })
  }
  return tags
}

/** 恰有一个携带该属性（value 省略 = 只看属性在场）的开标签；多于/少于一个即 fail loud。 */
function onlyTag(html: string, attr: string, value?: string): OpenTag {
  const found = openTags(html).filter((tag) => (value === undefined ? attr in tag.attrs : tag.attrs[attr] === value))
  const label = value === undefined ? attr : `${attr}="${value}"`
  expect(found, `${label} 应恰有一个开标签（实际 ${found.length} 个）`).toHaveLength(1)
  return found[0]!
}

// ── ① radioRovingIndex 纯函数键位 ───────────────────────────────────────────────

describe('radioRovingIndex — roving tabindex 落点（方向键循环 / Home / End / 其余键不拦截）', () => {
  const CASES: Array<[string, number, number, number]> = [
    ['ArrowRight', 0, 3, 1],
    ['ArrowDown', 0, 3, 1],
    ['ArrowRight', 1, 3, 2],
    ['ArrowDown', 2, 3, 0], // 末项回绕首项
    ['ArrowLeft', 1, 3, 0],
    ['ArrowUp', 2, 3, 1],
    ['ArrowLeft', 0, 3, 2], // 首项回绕末项
    ['ArrowUp', 0, 3, 2],
    ['ArrowRight', 0, 1, 0], // 单项组恒落在自身
    ['ArrowLeft', 0, 1, 0],
  ]

  it.each(CASES)('%s @ %d/%d ⇒ %d', (key, index, count, expected) => {
    expect(radioRovingIndex(key, index, count)).toBe(expected)
  })

  it('方向键落点恒等于取模公式：前进 (index+1)%count / 后退 (index+count-1)%count', () => {
    for (const count of [1, 2, 3, 5]) {
      for (let index = 0; index < count; index++) {
        expect(radioRovingIndex('ArrowRight', index, count)).toBe((index + 1) % count)
        expect(radioRovingIndex('ArrowDown', index, count)).toBe((index + 1) % count)
        expect(radioRovingIndex('ArrowLeft', index, count)).toBe((index + count - 1) % count)
        expect(radioRovingIndex('ArrowUp', index, count)).toBe((index + count - 1) % count)
      }
    }
  })

  it('Home ⇒ 0；End ⇒ count-1（与当前选中项无关）', () => {
    expect(radioRovingIndex('Home', 2, 3)).toBe(0)
    expect(radioRovingIndex('Home', 0, 3)).toBe(0)
    expect(radioRovingIndex('End', 0, 3)).toBe(2)
    expect(radioRovingIndex('End', 2, 3)).toBe(2)
  })

  it.each(['Tab', 'Enter', ' ', 'Escape', 'a', 'PageDown', 'Shift'])('其余键 %s ⇒ null（不拦截——Tab 照常穿过整组）', (key) => {
    expect(radioRovingIndex(key, 1, 3)).toBeNull()
  })
})

// ── ② DialogRadioGroup 的 roving tabindex ───────────────────────────────────────

/** ff 三态夹具（merge 对话框消费面的形态——本 spec 只借其形状作静态渲染夹具）。 */
type FfMode = 'auto' | 'ff-only' | 'no-ff'
const FF_MODES: readonly FfMode[] = ['auto', 'ff-only', 'no-ff']
const FF_LABEL_KEYS: Readonly<Record<FfMode, 'merge.ff.auto' | 'merge.ff.ffOnly' | 'merge.ff.noFf'>> = {
  auto: 'merge.ff.auto',
  'ff-only': 'merge.ff.ffOnly',
  'no-ff': 'merge.ff.noFf',
}
const GROUP_LABEL = zhT('merge.ffLabel')

function renderRadioGroup(value: FfMode): string {
  return renderToStaticMarkup(createElement(DialogRadioGroup<FfMode>, {
    modes: FF_MODES,
    value,
    onChange: () => {},
    label: GROUP_LABEL,
    labelKeys: FF_LABEL_KEYS,
    classBase: 'dsh-git-merge-dialog',
    dataAnchor: 'data-git-merge-ff',
    t: zhT as unknown as TranslateNS<'git'>,
  }))
}

describe('DialogRadioGroup — roving tabindex（整组只停一次 Tab）', () => {
  it('组容器 role=radiogroup + aria-label 取组标签；组标签另有一段可见文案', () => {
    const html = renderRadioGroup('auto')
    const group = onlyTag(html, 'role', 'radiogroup')
    expect(group.name).toBe('div')
    expect(group.attrs['aria-label']).toBe(GROUP_LABEL)
    expect(onlyTag(html, 'class', 'dsh-git-merge-dialog__kind-label').name).toBe('p')
  })

  for (const value of FF_MODES) {
    it(`选中 ${value}：该项 tabindex=0 / aria-checked=true，其余 tabindex=-1 / aria-checked=false`, () => {
      const html = renderRadioGroup(value)
      const radios = openTags(html).filter((tag) => tag.attrs['role'] === 'radio')
      expect(radios).toHaveLength(FF_MODES.length)
      for (const mode of FF_MODES) {
        const item = onlyTag(html, 'data-git-merge-ff', mode)
        expect(item.name, mode).toBe('button')
        expect(item.attrs['role'], mode).toBe('radio')
        expect(item.attrs['aria-checked'], mode).toBe(mode === value ? 'true' : 'false')
        expect(item.attrs['tabindex'], mode).toBe(mode === value ? '0' : '-1')
      }
      // 整组只停一次 Tab：恰一个 tabindex=0，其余全 -1（未选中项不进 Tab 序）。
      expect(radios.filter((tag) => tag.attrs['tabindex'] === '0')).toHaveLength(1)
      expect(radios.filter((tag) => tag.attrs['tabindex'] === '-1')).toHaveLength(FF_MODES.length - 1)
      // 每项文案走 zh 词典（labelKeys 经 t 渲染）。
      expect(html).toContain(zhT(FF_LABEL_KEYS[value]))
    })
  }
})

// ── ③④ picker anchor 的可访问名 ────────────────────────────────────────────────

describe('GitPushDialog — remote picker anchor 的可访问名', () => {
  it('anchor 带 aria-label（push.remoteLabel 的 zh 文案）+ aria-haspopup / aria-expanded', () => {
    const rpc = new FakePoolRpc()
    const face = createGitAdminFace(rpc as unknown as GitRpcFace, 'sess-1')
    const html = renderToStaticMarkup(createElement(GitPushDialog, {
      open: true,
      t: zhT as unknown as TranslateNS<'git'>,
      face,
      branch: { name: 'main', upstream: 'origin/main', detached: false, unborn: false },
      onDone: () => {},
      onClose: () => {},
    }))
    const anchor = onlyTag(html, 'data-git-push-picker')
    expect(anchor.name).toBe('button')
    expect(anchor.attrs['aria-label']).toBe(zhT('push.remoteLabel'))
    expect(anchor.attrs['aria-label']).not.toBe('push.remoteLabel') // zh 词条在位（非键名回落）
    expect(anchor.attrs['aria-haspopup']).toBe('menu')
    expect(anchor.attrs['aria-expanded']).toBe('false')
    // 静态渲染不跑 effect：开框的远端清单拉取尚未发生（渲染期零 rpc）。
    expect(rpc.calls).toEqual([])
  })
})

describe('GitPrDialog — base picker anchor 的可访问名', () => {
  it('anchor 带 aria-label（pr.baseLabel 的 zh 文案）+ aria-haspopup / aria-expanded', () => {
    const rpc = new FakePoolRpc()
    const face = createGitPrFace(rpc as unknown as GitRpcFace, 'sess-1')
    const html = renderToStaticMarkup(createElement(GitPrDialog, {
      open: true,
      t: zhT as unknown as TranslateNS<'git'>,
      face,
      head: 'feature/x',
      onDone: () => {},
      onClose: () => {},
    }))
    const anchor = onlyTag(html, 'data-git-pr-picker')
    expect(anchor.name).toBe('button')
    expect(anchor.attrs['aria-label']).toBe(zhT('pr.baseLabel'))
    expect(anchor.attrs['aria-label']).not.toBe('pr.baseLabel') // zh 词条在位（非键名回落）
    expect(anchor.attrs['aria-haspopup']).toBe('menu')
    expect(anchor.attrs['aria-expanded']).toBe('false')
    expect(rpc.calls).toEqual([])
  })
})

describe('DialogBranchPickerField — anchor 的可访问名指向标签', () => {
  it('anchor 的 aria-labelledby == 同一渲染内标签 span 的 id（可访问名只取标签）', () => {
    const entries = branchPickerEntries({
      branches: [{ shortName: 'main' }, { shortName: 'topic' }],
      headName: 'feature',
    })
    const model: DialogBranchPickerModel = {
      entries,
      effective: entries[0]?.label ?? null,
      open: false,
      setOpen: () => {},
      select: () => {},
      reset: () => {},
    }
    const label = zhT('merge.branchLabel')
    const html = renderToStaticMarkup(createElement(DialogBranchPickerField, {
      model,
      label,
      classBase: 'dsh-git-merge-dialog',
      anchorData: { 'data-git-merge-picker': '' },
      emptyLabel: zhT('merge.branchEmpty'),
    }))
    const labelSpan = onlyTag(html, 'class', 'dsh-git-merge-dialog__field-label')
    const anchor = onlyTag(html, 'data-git-merge-picker')
    expect(labelSpan.name).toBe('span')
    expect(labelSpan.attrs['id'], '标签 span 必须有 id').toBeTruthy()
    expect(anchor.name).toBe('button')
    expect(anchor.attrs['aria-labelledby']).toBe(labelSpan.attrs['id'])
    expect(anchor.attrs['aria-haspopup']).toBe('menu')
    // aria-labelledby 覆盖按钮文本内容——当前值不进可访问名（已确认口径）。
    expect(anchor.attrs['aria-label']).toBeUndefined()
    expect(html).toContain(label)
  })
})
