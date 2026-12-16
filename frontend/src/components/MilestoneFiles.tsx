/**
 * FR-06: Bir proje aşamasına yüklenmiş dosyalar.
 *
 * - Herkes (grubun öğrencileri, danışman, yönetici) listeyi görür ve dosyayı indirebilir.
 * - canEdit (grubun öğrencisi) ise dosya yükleyebilir ve silebilir.
 * Dosya türü ve 20 MB sınırı burada erken kontrol edilir; asıl kontrol sunucudadır.
 *
 * React kavramı — gizli <input type="file">: Görünür bir "Dosya ekle" düğmesi gizli input'a
 * useRef ile ulaşıp tıklar. Kullanıcı dosya seçince onChange tetiklenir ve yükleme başlar.
 */
import { useRef } from 'react'
import type { ChangeEvent } from 'react'
import { projectApi } from '../api/endpoints'
import type { Milestone, Project } from '../api/types'
import { useAction } from '../hooks/useApi'
import { formatDateTime, formatSize } from '../utils/format'

const MAX_BYTES = 20 * 1024 * 1024
const ALLOWED = ['pdf', 'doc', 'docx', 'zip', 'pptx']

type Props = {
  milestone: Milestone
  canEdit: boolean
  onChange: (p: Project) => void
}

export default function MilestoneFiles({ milestone, canEdit, onChange }: Props) {
  const action = useAction()
  // useRef: çizimler arasında korunan, değişince yeniden çizim yapmayan bir "kutu". Burada gizli input'u tutar.
  const inputRef = useRef<HTMLInputElement>(null)

  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // aynı dosya tekrar seçilebilsin
    if (!file) return
    const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : ''
    if (!ALLOWED.includes(ext)) {
      action.setError(`İzin verilen türler: ${ALLOWED.join(', ')}`)
      return
    }
    if (file.size > MAX_BYTES) {
      action.setError('Dosya en fazla 20 MB olabilir.')
      return
    }
    const updated = await action.run(() => projectApi.uploadMilestoneFile(milestone.id, file))
    if (updated) onChange(updated)
  }

  async function remove(fileId: number, name: string) {
    if (!window.confirm(`"${name}" silinsin mi?`)) return
    const updated = await action.run(() => projectApi.deleteMilestoneFile(fileId))
    if (updated) onChange(updated)
  }

  if (!canEdit && milestone.files.length === 0) return null

  return (
    <div className="mt-2 ps-2 border-start">
      {action.error && <div className="small text-danger mb-1">{action.error}</div>}
      {milestone.files.map((f) => (
        <div key={f.id} className="d-flex align-items-center gap-2 small py-1">
          <i className="bi bi-paperclip text-secondary" />
          <button
            type="button"
            className="btn btn-link btn-sm p-0 text-truncate"
            style={{ maxWidth: 260 }}
            title="İndir"
            onClick={() => action.run(() => projectApi.downloadMilestoneFile(f.id, f.fileName))}
          >
            {f.fileName}
          </button>
          <span className="text-secondary">
            {formatSize(f.fileSizeKb)} · {f.uploadedByName} · {formatDateTime(f.uploadedAt)}
          </span>
          {canEdit && (
            <button
              type="button"
              className="btn btn-link btn-sm p-0 text-danger ms-auto"
              title="Dosyayı sil"
              disabled={action.busy}
              onClick={() => remove(f.id, f.fileName)}
            >
              <i className="bi bi-x-lg" />
            </button>
          )}
        </div>
      ))}
      {canEdit && (
        <>
          <input ref={inputRef} type="file" className="d-none" accept={ALLOWED.map((e) => '.' + e).join(',')} onChange={upload} />
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary mt-1"
            disabled={action.busy}
            onClick={() => inputRef.current?.click()}
          >
            {action.busy ? <span className="spinner-border spinner-border-sm me-1" /> : <i className="bi bi-upload me-1" />}
            Dosya ekle
          </button>
          <span className="small text-secondary ms-2">pdf, doc, docx, zip, pptx · en fazla 20 MB</span>
        </>
      )}
    </div>
  )
}
