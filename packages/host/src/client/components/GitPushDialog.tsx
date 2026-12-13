/**
 * dsh-gitkit — GitPushDialog：推送对话框（V2 批次一 [27][57]；plan §3.6）。
 *
 * 装配：remote picker（remoteList 数据，原语 Menu 下拉）+ force 勾选（对话框内）
 * + **force danger 双闸**——force 勾选后确认点击不再直跑，先开 GitConfirmDialog
 * severity='danger' 的「不可逆」勾选闸二次确认（勾选前确认按钮禁用，闸的纯逻辑
 * confirmButtonEnabled ui-model.ts:114），确认后才 push({force:true, acknowledged:true})
 * ——host 侧 acknowledged 守卫的 UI 对应物（双闸语义 plan §3.1 [清单 27]）。
 * setUpstream 状态展示：upstream 缺失 ⇒ 提示行「将随推送建立跟踪」。
 *
 * 浮层：原语 Modal（拉起方在自身组件树内渲染；不注册 root 槽——map §3.1）。
 * 渲染决策收敛在 admin-view-model.pushDialogView（tests/push-dialog.spec 断言）。
 *
 * **V2 批次四扩面（plan §6.6）**：[69] 关联展示——分支可用时经 prFace.prLink 查询
 * 当前分支关联 PR（无关联/失败 ⇒ null，静默不占位），行内 anchor 打开（原语菜单行
 * 是 button 不可嵌 anchor，对话框内是合法 anchor 面）；推送成功 → 停留成功态
 * （「推送完成」+ 关联 PR anchor + 「创建 PR…」引导按钮 [46]——onCreatePr 由拉起方
 * 装配到 GitPrDialog）。prFace/onCreatePr 双可选：缺席时行为与批次一完全一致。
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Checkbox, Menu, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ReactNode } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { PushResult, RemoteInfo } from 'dsh-gitkit/types'
import type { GitAdminFace } from '../admin-face.js'
import { pushDialogView } from '../admin-view-model.js'
import type { ErrorAction } from '../error-map.js'
import { useDialogAction } from '../hooks/useDialogAction.js'
import type { NS } from '../locales.js'
import type { GitPrFace } from '../pr-face.js'
import { prLinkView } from '../pr-view-model.js'
import type { PrLinkView } from '../pr-view-model.js'
import { GitErrorNotice } from './GitErrorNotice.js'
import { GitConfirmDialog } from './GitConfirmDialog.js'

/** 当前分支的投影（拉起方从状态快照传入；null = 快照未就绪）。 */
export type PushDialogBranch = {
  name: string | null
  upstream: string | null
  detached: boolean
  unborn: boolean
} | null

export interface GitPushDialogProps {
  /** false = 不渲染（原语 Modal 亦不挂载）。 */
  open: boolean
  /** 词典 t（拉起方 bind 后传入——本组件不直接注册 locale）。 */
  t: TranslateNS<typeof NS>
  /** 管理面业务面（push/remoteList 的消费半；会话池条目闭包，每会话一实例）。 */
  face: GitAdminFace
  /** 当前分支投影（分支可用性与 upstream 提示的判据）。 */
  branch: PushDialogBranch
  /** 推送成功（拉起方关框）。 */
  onDone(): void
  /** 关框（Cancel / Esc / 遮罩点击）。 */
  onClose(): void
  /**
   * PR 业务面（V2 批次四 [69]；缺席 = 不做关联查询——批次一行为不回归）。
   */
  prFace?: GitPrFace
  /**
   * 「创建 PR…」引导（V2 批次四 [46]；推送成功态的引导按钮——拉起方装配
   * GitPrDialog；缺席不渲染引导）。
   */
  onCreatePr?(): void
}

/** 推送对话框（remote picker + force danger 双闸；原语 Modal 浮层）。 */
export function GitPushDialog(props: GitPushDialogProps): ReactNode {
  const { open, t, face, branch, onDone, onClose, prFace, onCreatePr } = props
  const [remotes, setRemotes] = useState<readonly RemoteInfo[]>([])
  const [pickerOpen, setPickerOpen] = useState(false)
  const [selectedRemote, setSelectedRemote] = useState<string | null>(null)
  const [force, setForce] = useState(false)
  const [dangerAsk, setDangerAsk] = useState(false)
  // ── V2 批次四：推送成功态 + [69] 关联 PR（prFace 缺席时恒 null——批次一行为）──
  const [pushed, setPushed] = useState(false)
  const [link, setLink] = useState<PrLinkView | null>(null)
  // runPush 点击时组装的终态入参（useDialogAction 的 run 闭包经 ref 读取——
  // options 组装依赖点击时的 acked/danger 闸终态）。
  const pushOptionsRef = useRef<Parameters<GitAdminFace['push']>[0] | null>(null)
  // 最近一次失败的步骤（错误条 retry 的重放目标——GitCommitDialog lastFailureRef 同款）：
  // 'remotes' = 开框远端清单拉取；'push' = 推送本体。0.5.0（计划 v3 §3.7 / 风险 R6）：
  // 会话归档后打开中的对话框收到 git/scope-unavailable——错误条给重试位，重放该步，
  // 会话恢复后即成功。
  const failedStepRef = useRef<'remotes' | 'push' | { sync: 'fetch' | 'pull' | 'abort' } | null>(null)
  // [69] 当前分支可用名（branch 不可用 ⇒ null——prFace 缺席/分支不可用不查）。
  const linkBranchName = branch !== null && !branch.unborn && !branch.detached ? branch.name : null

  // pending/error 的 open 重置（false→true 边沿清陈旧错误）+ 防重入 + 「先置
  // pending=false 再消费成功面」时序收敛到 useDialogAction；成功不关框——
  // onDone 转 pushed 终态（V2 批次四行为）。
  const { pending, error, run, setError } = useDialogAction<PushResult>({
    open,
    run: async () => face.push(pushOptionsRef.current!),
    onDone: () => {
      // V2 批次四：推送成功停成功态（「推送完成」+ [69] 关联 PR anchor 重查——
      // upstream 刚建立/更新，此时查 prForBranch 最准）+ 「创建 PR…」引导。
      setPushed(true)
      if (prFace !== undefined && linkBranchName !== null) {
        void prFace.prLink(linkBranchName).then((value) => {
          setLink(prLinkView({ ok: true, value }))
        })
      }
    },
  })

  // 开框重置 + 取远端清单（失败进错误条，picker 空——可取消重开）。
  useEffect(() => {
    if (!open) return
    setRemotes([])
    setSelectedRemote(null)
    setPickerOpen(false)
    setForce(false)
    setDangerAsk(false)
    setPushed(false)
    setLink(null)
    let cancelled = false
    void face.listRemotes().then((result) => {
      if (cancelled) return
      if (result.ok) {
        setRemotes(result.value.remotes)
        setSelectedRemote(result.value.remotes[0]?.name ?? null)
      } else {
        failedStepRef.current = 'remotes'
        setError(result.error)
      }
    })
    return () => { cancelled = true }
  }, [open, face])

  // [69] 开框即查当前分支关联 PR（静默降级：无关联/失败 ⇒ null 不占位；
  // 分支不可用/prFace 缺席 ⇒ 不查——批次一行为不回归）。
  useEffect(() => {
    if (!open) return
    if (prFace === undefined || linkBranchName === null) {
      setLink(null)
      return
    }
    let cancelled = false
    void prFace.prLink(linkBranchName).then((value) => {
      if (!cancelled) setLink(prLinkView({ ok: true, value }))
    })
    return () => { cancelled = true }
  }, [open, linkBranchName, prFace])

  // 展示层视图（forceAcked 恒 false——force 勾选后的 options 组装只发生在 runPush
  // 的终态重算里；此处 canConfirm 只表达「确认可点」语义，force 时点击转 danger 闸）。
  const view = useMemo(() => pushDialogView({ remotes, selectedRemote, branch, force, forceAcked: false, pending }), [remotes, selectedRemote, branch, force, pending])

  const runPush = (acked: boolean): void => {
    // acked = danger 勾选闸已过（force 路径）或非 force 直推；组装终态入参
    // （pending 不影响 options 组装——canConfirm 语义由视图面承担）。
    const final = pushDialogView({ remotes, selectedRemote, branch, force, forceAcked: acked, pending: false })
    if (final.options === null) return
    pushOptionsRef.current = final.options
    failedStepRef.current = 'push'
    void run()
  }

  /** 远端清单重拉（retry 目标 'remotes'；与开框拉取同形但不重置表单，成功清错误条）。 */
  const reloadRemotes = (): void => {
    void face.listRemotes().then((result) => {
      if (result.ok) {
        setRemotes(result.value.remotes)
        setSelectedRemote(result.value.remotes[0]?.name ?? null)
        setError(null)
        return
      }
      setError(result.error)
    })
  }

  /**
   * 错误条动作（0.5.0）。GitErrorNotice 只在映射表给动作的码上渲染按钮——每个动作都有
   * 去处，不留死按钮：retry 重放最近失败的步骤；set-upstream = 推送本体（推送即建
   * upstream）；fetch/pull 先同步再重拉远端；abort 放弃中间态后重拉。
   */
  const runErrorAction = (action: ErrorAction): void => {
    if (action === 'retry') {
      if (failedStepRef.current === 'remotes') reloadRemotes()
      else if (failedStepRef.current === 'push') void run()
      // UI 批次 B：同步失败也要可重放——否则「重试」会落到更早的步骤（点「获取」失败后
      // 再点「重试」会变成再推一次）。
      else if (failedStepRef.current !== null) runErrorAction(failedStepRef.current.sync)
      return
    }
    if (action === 'set-upstream') {
      runPush(false)
      return
    }
    const syncStep = action === 'fetch' || action === 'pull' || action === 'abort' ? action : null
    if (syncStep === null) return
    const sync = syncStep === 'fetch' ? face.fetch({ remote: null })
      : syncStep === 'pull' ? face.pull()
        : face.abortOperation()
    void sync.then((result) => {
      if (result.ok) reloadRemotes()
      else {
        failedStepRef.current = { sync: syncStep }
        setError(result.error)
      }
    })
  }

  const onConfirm = (): void => {
    if (!view.canConfirm) return
    if (view.forceGate.ask) {
      setDangerAsk(true) // force 双闸第一闸已过（勾选），进 danger 二次确认
      return
    }
    runPush(false)
  }

  if (!open) return null

  if (pushed) {
    // V2 批次四：推送成功态——「推送完成」+ [69] 关联 PR anchor（无关联不占位）+
    // 「创建 PR…」引导（[46]；onCreatePr 缺席不渲染）。
    return (
      <Modal
        open={open}
        onClose={onDone}
        title={t('push.title')}
        closeLabel={t('common.close')}
        footer={(
          <>
            <Button
              variant='outline'
              className='dsh-git-push-dialog__cancel'
              onClick={() => { onDone() }}
            >
              {t('common.close')}
            </Button>
            {onCreatePr !== undefined && (
              <Button
                variant='primary'
                className='dsh-git-push-dialog__create-pr'
                data-git-push-create-pr=''
                onClick={() => { onDone(); onCreatePr() }}
              >
                {t('menu.prCreate')}
              </Button>
            )}
          </>
        )}
      >
        <div className='dsh-git-push-dialog' data-git-push-dialog='' data-git-push-pushed=''>
          <p className='dsh-git-push-dialog__done' role='status' data-git-push-done=''>{t('push.done')}</p>
          {link !== null && (
            <p className='dsh-git-push-dialog__link' data-git-push-link=''>
              <span className='dsh-git-push-dialog__link-label'>{t('pr.linkLabel')}</span>
              <a
                className='dsh-git-push-dialog__link-anchor'
                data-git-push-link-anchor=''
                href={link.url}
                target='_blank'
                rel='noreferrer'
              >
                {link.number !== null ? t('pr.link.badge', { number: link.number }) : link.url}
              </a>
              {link.state !== null && (
                <span className='dsh-git-push-dialog__link-state' data-git-push-link-state=''>{link.state}</span>
              )}
            </p>
          )}
        </div>
      </Modal>
    )
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={t('push.title')}
        closeLabel={t('common.close')}
        footer={(
          <>
            <Button
              variant='outline'
              className='dsh-git-push-dialog__cancel'
              onClick={() => { onClose() }}
            >
              {t('confirm.cancel')}
            </Button>
            <Button
              variant='primary'
              className='dsh-git-push-dialog__confirm'
              data-git-push-confirm=''
              disabled={!view.canConfirm}
              onClick={onConfirm}
            >
              {pending ? t('commit.pushing') : t('menu.push')}
            </Button>
          </>
        )}
      >
        <div className='dsh-git-push-dialog' data-git-push-dialog=''>
          {/* 错误条带动作位（0.5.0）：scope-unavailable / service-unavailable 的 retry 重放失败步骤。 */}
          {error !== null && <GitErrorNotice error={error} t={t} onAction={runErrorAction} />}
          <div className='dsh-git-push-dialog__field'>
            <span className='dsh-git-push-dialog__field-label'>{t('push.remoteLabel')}</span>
            <Menu
              open={pickerOpen}
              anchor={
                <button
                  type='button'
                  className='dsh-git-push-dialog__picker'
                  data-git-push-picker=''
                  aria-haspopup='menu'
                  aria-expanded={pickerOpen}
                  aria-label={t('push.remoteLabel')}
                  disabled={remotes.length === 0}
                  onClick={() => { setPickerOpen((value) => !value) }}
                >
                  {view.selectedRemote ?? ''}
                </button>
              }
              items={view.remoteChoices.map((choice) => ({
                id: choice.name,
                label: `${choice.name} — ${choice.url}`,
              }))}
              selectedId={view.selectedRemote ?? undefined}
              onSelect={(id) => {
                setSelectedRemote(id)
                setPickerOpen(false)
              }}
              onClose={() => { setPickerOpen(false) }}
              className='dsh-git-push-dialog__picker-anchor'
            />
          </div>
          {branch !== null && !branch.unborn && (
            <p className='dsh-git-push-dialog__branch' data-git-push-branch=''>
              {branch.name ?? ''}
            </p>
          )}
          {view.showSetUpstreamNote && (
            <p className='dsh-git-push-dialog__note' data-git-push-upstream-note=''>
              {t('push.setUpstreamMissing')}
            </p>
          )}
          {/* [69] 当前分支已关联的 PR（无关联/查询失败 ⇒ null 不占位——静默降级）。 */}
          {link !== null && (
            <p className='dsh-git-push-dialog__link' data-git-push-link=''>
              <span className='dsh-git-push-dialog__link-label'>{t('pr.linkLabel')}</span>
              <a
                className='dsh-git-push-dialog__link-anchor'
                data-git-push-link-anchor=''
                href={link.url}
                target='_blank'
                rel='noreferrer'
              >
                {link.number !== null ? t('pr.link.badge', { number: link.number }) : link.url}
              </a>
              {link.state !== null && (
                <span className='dsh-git-push-dialog__link-state' data-git-push-link-state=''>{link.state}</span>
              )}
            </p>
          )}
          <Checkbox
            className='dsh-git-push-dialog__force'
            checked={force}
            disabled={pending}
            label={t('push.force')}
            onChange={setForce}
          />
        </div>
      </Modal>

      {/* force danger 双闸第二闸：severity='danger' + 「不可逆」勾选闸（GitConfirmDialog），
          勾选前确认禁用；确认后 push({force:true, acknowledged:true})。 */}
      <GitConfirmDialog
        open={dangerAsk}
        title={t('push.forceConfirmTitle')}
        message={t('push.forceMessage')}
        severity='danger'
        confirmLabel={t('menu.push')}
        cancelLabel={t('confirm.cancel')}
        checkboxLabel={t('confirm.dangerCheckbox')}
        onConfirm={() => {
          setDangerAsk(false)
          runPush(true)
        }}
        onCancel={() => { setDangerAsk(false) }}
      />
    </>
  )
}
