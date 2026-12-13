/**
 * dsh-gitkit — GitPrDialog：创建 PR 对话框（V2 批次四 [46][69]；plan §6.6）。
 *
 * 装配：AI 生成描述按钮（[46]——generatePrDescription 结果填 title/body，有内容时
 * 先经覆盖确认，镜像 GitCommitDialog 的 aiOverwrite 形态）+ title/body 编辑 +
 * base 分支选择（refs 数据——pr-view-model.prBaseChoices，本地/远端分支都可选、
 * 当前分支排除）+ draft 勾选 + **创建 danger 确认**（GitConfirmDialog
 * severity='danger' 勾选闸——创建对外可见 PR 的二次确认，plan §6.6）+ 成功展示
 * PR URL（anchor 打开）。D1=A：创建载体 = host 半 gh CLI，本组件只消费确认闸与
 * 结果；[70] 合并策略约定段在 host prompt 组装，组件无落点。
 *
 * [69] 关联展示的交互面在推送对话框与分支选择器行（pr-view-model.prLinkView）；
 * 本组件的成功 URL 是 PR 链接的主打开面（原语菜单行是 button，不可嵌 anchor）。
 *
 * 浮层：原语 Modal（拉起方在自身组件树内渲染；不注册 root 槽——map §3.1）。
 * 渲染决策收敛在 pr-view-model.prDialogView（tests/pr-dialog.spec 断言）。
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Checkbox, Menu, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ReactNode } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { PrResult } from 'dsh-gitkit/types'
import type { RefInfo } from 'dsh-gitkit/types'
import type { NS } from '../locales.js'
import type { GitPrFace } from '../pr-face.js'
import type { ErrorAction } from '../error-map.js'
import { prBaseChoices, prDialogView, prLinkView } from '../pr-view-model.js'
import { useDialogAction } from '../hooks/useDialogAction.js'
import { GitConfirmDialog } from './GitConfirmDialog.js'
import { GitErrorNotice } from './GitErrorNotice.js'

export interface GitPrDialogProps {
  /** false = 不渲染（原语 Modal 亦不挂载）。 */
  open: boolean
  /** 词典 t（拉起方 bind 后传入——本组件不直接注册 locale）。 */
  t: TranslateNS<typeof NS>
  /** PR 业务面（listRefs/generateDescription/createPr；会话池条目闭包，每会话一实例）。 */
  face: GitPrFace
  /** 当前分支短名（PR 的 head；null = 分支不可用——detached/unborn，创建禁用）。 */
  head: string | null
  /** 创建成功（拉起方关框；URL 展示在框内成功态，关闭即收）。 */
  onDone(): void
  /** 关框（Cancel / Esc / 遮罩点击）。 */
  onClose(): void
}

/** PR 创建对话框（AI 描述 + base picker + draft + danger 闸；原语 Modal 浮层）。 */
export function GitPrDialog(props: GitPrDialogProps): ReactNode {
  const { open, t, face, head, onDone, onClose } = props
  const [refs, setRefs] = useState<readonly RefInfo[]>([])
  const [pickerOpen, setPickerOpen] = useState(false)
  const [selectedBase, setSelectedBase] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [draft, setDraft] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [dangerAsk, setDangerAsk] = useState(false)
  const [overwriteAsk, setOverwriteAsk] = useState(false)
  const [createdUrl, setCreatedUrl] = useState<string | null>(null)
  // runCreate 点击时组装的终态入参（useDialogAction 的 run 闭包经 ref 读取）。
  const prOptionsRef = useRef<Parameters<GitPrFace['createPr']>[0] | null>(null)
  // 最近一次失败的步骤（错误条 retry 的重放目标——GitCommitDialog lastFailureRef 同款）：
  // 'refs' = 开框 refs 拉取；'generate' = AI 描述生成；'create' = 创建本体。0.5.0（计划
  // v3 §3.7 / 风险 R6）：会话归档后打开中的对话框收到 git/scope-unavailable——错误条给
  // 重试位，重放该步，会话恢复后即成功。
  const failedStepRef = useRef<'refs' | 'generate' | 'create' | null>(null)

  // pending/error 的 open 重置（false→true 边沿清陈旧错误）+ 防重入 + 「先置
  // pending=false 再调 onDone」时序收敛到 useDialogAction；AI 生成的错误面与
  // 创建共用同一错误条（hook 的 setError）。
  const { pending, error, run, setError } = useDialogAction<PrResult>({
    open,
    run: async () => face.createPr(prOptionsRef.current!),
    onDone: (value) => {
      setCreatedUrl(value.url)
      onDone()
    },
  })

  // 开框重置 + 取 refs（base picker 数据；失败进错误条——可取消重开）。
  useEffect(() => {
    if (!open) return
    setRefs([])
    setSelectedBase(null)
    setPickerOpen(false)
    setTitle('')
    setBody('')
    setDraft(false)
    setGenerating(false)
    setDangerAsk(false)
    setOverwriteAsk(false)
    setCreatedUrl(null)
    let cancelled = false
    void face.listRefs().then((result) => {
      if (cancelled) return
      if (result.ok) setRefs(result.value)
      else {
        failedStepRef.current = 'refs'
        setError(result.error)
      }
    })
    return () => { cancelled = true }
  }, [open, face])

  const baseChoices = useMemo(() => prBaseChoices({ refs, headName: head }), [refs, head])
  const effectiveBase = selectedBase ?? baseChoices[0]?.name ?? null
  const view = useMemo(
    () => prDialogView({ title, body, base: effectiveBase, head, draft, acked: true, pending }, baseChoices),
    [title, body, effectiveBase, head, draft, pending, baseChoices],
  )

  /** AI 生成落地（覆盖确认后调用；生成结果整体替换标题与描述）。 */
  const applyGenerate = (signal?: AbortSignal): void => {
    setGenerating(true)
    setError(null)
    failedStepRef.current = 'generate'
    void face.generateDescription(signal).then((result) => {
      setGenerating(false)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setTitle(result.value.title)
      setBody(result.value.body)
    })
  }

  /** refs 重拉（retry 目标 'refs'；与开框拉取同形但不重置表单，成功清错误条）。 */
  const reloadRefs = (): void => {
    void face.listRefs().then((result) => {
      if (result.ok) {
        setRefs(result.value)
        setError(null)
        return
      }
      setError(result.error)
    })
  }

  /**
   * 错误条动作（0.5.0）：retry 重放最近失败的步骤（refs 拉取 / AI 生成 / 创建本体）。
   * PR 面的可达码里只有 `git/scope-unavailable` 与 `gateway/service-unavailable` 带动作
   * （都是 retry——pr-create-failed / pr-tool-missing 等无动作），其余动作不可达。
   */
  const runErrorAction = (action: ErrorAction): void => {
    if (action !== 'retry') return
    if (failedStepRef.current === 'refs') reloadRefs()
    else if (failedStepRef.current === 'generate') applyGenerate()
    else if (failedStepRef.current === 'create') void run()
  }

  const onGenerate = (): void => {
    // 有内容先经覆盖确认（normal 闸——GitCommitDialog aiOverwrite 同形态）。
    if (title.trim() !== '' || body.trim() !== '') {
      setOverwriteAsk(true)
      return
    }
    applyGenerate()
  }

  const runCreate = (): void => {
    // acked = danger 勾选闸已过（GitConfirmDialog 的「不可逆」复选框承担）；
    // pending 不影响 options 组装（canConfirm 语义由视图面承担），防重入归 hook 闸。
    const final = prDialogView({ title, body, base: effectiveBase, head, draft, acked: true, pending: false }, baseChoices)
    if (final.options === null) return
    prOptionsRef.current = final.options
    failedStepRef.current = 'create'
    void run()
  }

  const onConfirm = (): void => {
    if (createdUrl !== null) {
      onDone()
      return
    }
    if (!view.canConfirm) return
    setDangerAsk(true) // 创建恒走 danger 二次确认（对外可见动作——plan §6.6）
  }

  if (!open) return null

  const successLink = prLinkView({ ok: true, value: createdUrl !== null ? { url: createdUrl, state: null } : null })

  return (
    <>
      <Modal
        open={open}
        onClose={createdUrl !== null ? onDone : onClose}
        title={t('pr.title')}
        closeLabel={t('common.close')}
        footer={(
          <>
            <Button
              variant='outline'
              className='dsh-git-pr-dialog__cancel'
              onClick={() => {
                if (createdUrl !== null) onDone()
                else onClose()
              }}
            >
              {t('common.close')}
            </Button>
            {createdUrl === null && (
              <Button
                variant='primary'
                className='dsh-git-pr-dialog__confirm'
                data-git-pr-confirm=''
                disabled={!view.canConfirm}
                onClick={onConfirm}
              >
                {pending ? t('pr.creating') : t('pr.create')}
              </Button>
            )}
          </>
        )}
      >
        <div className='dsh-git-pr-dialog' data-git-pr-dialog=''>
          {/* 错误条带动作位（0.5.0）：scope-unavailable / service-unavailable 的 retry 重放失败步骤。 */}
          {error !== null && <GitErrorNotice error={error} t={t} onAction={runErrorAction} />}
          {createdUrl !== null ? (
            <div className='dsh-git-pr-dialog__success' data-git-pr-success=''>
              <p className='dsh-git-pr-dialog__success-line' role='status'>{t('pr.success')}</p>
              {successLink !== null && (
                <a
                  className='dsh-git-pr-dialog__success-link'
                  data-git-pr-link=''
                  href={successLink.url}
                  target='_blank'
                  rel='noreferrer'
                >
                  {successLink.number !== null
                    ? t('pr.link.badge', { number: successLink.number })
                    : successLink.url}
                </a>
              )}
            </div>
          ) : (
            <>
              <div className='dsh-git-pr-dialog__title-row'>
                <button
                  type='button'
                  className='dsh-git-pr-dialog__generate'
                  data-git-pr-generate=''
                  disabled={generating || pending || head === null}
                  onClick={onGenerate}
                >
                  {generating ? t('pr.generating') : t('pr.generate')}
                </button>
              </div>
              <label className='dsh-git-pr-dialog__field'>
                <span className='dsh-git-pr-dialog__field-label'>{t('pr.titleLabel')}</span>
                <input
                  type='text'
                  className='dsh-git-pr-dialog__title-input'
                  data-git-pr-title=''
                  value={title}
                  onChange={(event) => { setTitle(event.target.value) }}
                  disabled={pending}
                />
              </label>
              <label className='dsh-git-pr-dialog__field'>
                <span className='dsh-git-pr-dialog__field-label'>{t('pr.bodyLabel')}</span>
                <textarea
                  className='dsh-git-pr-dialog__body-input'
                  data-git-pr-body=''
                  rows={8}
                  value={body}
                  onChange={(event) => { setBody(event.target.value) }}
                  disabled={pending}
                />
              </label>
              <div className='dsh-git-pr-dialog__field'>
                <span className='dsh-git-pr-dialog__field-label'>{t('pr.baseLabel')}</span>
                <Menu
                  open={pickerOpen}
                  anchor={
                    <button
                      type='button'
                      className='dsh-git-pr-dialog__picker'
                      data-git-pr-picker=''
                      aria-haspopup='menu'
                      aria-expanded={pickerOpen}
                      aria-label={t('pr.baseLabel')}
                      disabled={baseChoices.length === 0}
                      onClick={() => { setPickerOpen((value) => !value) }}
                    >
                      {effectiveBase ?? ''}
                    </button>
                  }
                  items={view.baseChoices.map((choice) => ({
                    id: choice.name,
                    label: choice.name,
                  }))}
                  selectedId={effectiveBase ?? undefined}
                  onSelect={(id) => {
                    setSelectedBase(id)
                    setPickerOpen(false)
                  }}
                  onClose={() => { setPickerOpen(false) }}
                  className='dsh-git-pr-dialog__picker-anchor'
                />
              </div>
              <Checkbox
                className='dsh-git-pr-dialog__draft'
                checked={draft}
                disabled={pending}
                label={t('pr.draft')}
                onChange={setDraft}
              />
            </>
          )}
        </div>
      </Modal>

      {/* 创建 danger 二次确认（severity='danger' ⇒ 「不可逆」勾选闸生效——对外可见
          动作的确认；勾选前确认禁用，确认后 createPr({acknowledged:true})）。 */}
      <GitConfirmDialog
        open={dangerAsk}
        title={t('pr.createConfirmTitle')}
        message={t('pr.createConfirmMessage', {
          head: head ?? '',
          base: effectiveBase ?? t('pr.baseDefault'),
        })}
        severity='danger'
        confirmLabel={t('pr.create')}
        cancelLabel={t('confirm.cancel')}
        checkboxLabel={t('confirm.dangerCheckbox')}
        onConfirm={() => {
          setDangerAsk(false)
          runCreate()
        }}
        onCancel={() => { setDangerAsk(false) }}
      />

      {/* AI 覆盖前确认（GitCommitDialog 同形态——normal 闸，确认后整体替换）。 */}
      <GitConfirmDialog
        open={overwriteAsk}
        title={t('pr.aiOverwriteTitle')}
        message={t('pr.aiOverwriteMessage')}
        severity='normal'
        confirmLabel={t('confirm.ok')}
        cancelLabel={t('confirm.cancel')}
        onConfirm={() => {
          setOverwriteAsk(false)
          applyGenerate()
        }}
        onCancel={() => { setOverwriteAsk(false) }}
      />
    </>
  )
}
