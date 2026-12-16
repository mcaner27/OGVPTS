/**
 * Yönetici: KVKK veri silme talepleri (NFR-03) ve veritabanı yedeği (NFR-06).
 *
 * KVKK talebi onaylanınca kullanıcı ANONİMLEŞTİRİLİR: adı, e-postası, şifresi, bildirimleri ve
 * grup üyeliği silinir; görüşme/teslim kayıtları "Silinmiş kullanıcı #id" adıyla kalır.
 * Reddedilirse yazılan gerekçe kullanıcıya bildirim olarak gider.
 */
import { useState } from 'react'
import type { FormEvent } from 'react'
import { adminApi } from '../../api/endpoints'
import type { DeletionRequest, DeletionRequestStatus } from '../../api/types'
import { useAction, useApi } from '../../hooks/useApi'
import PageHeader from '../../components/PageHeader'
import Loading from '../../components/Loading'
import ErrorAlert from '../../components/ErrorAlert'
import EmptyState from '../../components/EmptyState'
import StatusBadge from '../../components/StatusBadge'
import Modal from '../../components/Modal'
import { formatDateTime, roleLabels } from '../../utils/format'

const STATUS: Record<DeletionRequestStatus, { label: string; color: string }> = {
  BEKLEMEDE: { label: 'Beklemede', color: 'warning' },
  TAMAMLANDI: { label: 'Anonimleştirildi', color: 'success' },
  REDDEDILDI: { label: 'Reddedildi', color: 'secondary' },
}

export default function PrivacyAdminPage() {
  const list = useApi(() => adminApi.deletionRequests(), [])
  const [deciding, setDeciding] = useState<{ request: DeletionRequest; approve: boolean } | null>(null)

  // İşlenen talebi listede yerinde güncelle (tüm listeyi yeniden çekmeden)
  function replace(updated: DeletionRequest) {
    list.setData((d) => d?.map((r) => (r.id === updated.id ? updated : r)) ?? null)
  }

  const pending = list.data?.filter((r) => r.status === 'BEKLEMEDE').length ?? 0

  return (
    <>
      <PageHeader title="KVKK ve yedekleme" subtitle={pending ? `${pending} bekleyen silme talebi` : 'Bekleyen silme talebi yok'} />

      <div className="card mb-4">
        <div className="card-header bg-white fw-semibold">
          <i className="bi bi-shield-lock me-1" />
          Veri silme talepleri (NFR-03)
        </div>
        {list.loading && <Loading />}
        <div className="card-body pb-0">
          <ErrorAlert message={list.error} />
        </div>
        {list.data?.length === 0 && <EmptyState icon="shield-check" title="Henüz talep yok" />}
        {list.data && list.data.length > 0 && (
          <div className="table-responsive">
            <table className="table align-middle mb-0">
              <thead>
                <tr>
                  <th>Kullanıcı</th>
                  <th>Rol</th>
                  <th>Talep</th>
                  <th>Durum</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.data.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="fw-semibold">{r.userName}</div>
                      <div className="small text-secondary">{r.userEmail}</div>
                    </td>
                    <td className="small">{roleLabels[r.userRole]}</td>
                    <td className="small">{formatDateTime(r.requestedAt)}</td>
                    <td className="small">
                      <StatusBadge badge={STATUS[r.status]} />
                      {r.processedAt && (
                        <div className="text-secondary mt-1">
                          {formatDateTime(r.processedAt)} · {r.processedByName}
                          {r.adminNote && <div>Not: {r.adminNote}</div>}
                        </div>
                      )}
                    </td>
                    <td className="text-end text-nowrap">
                      {r.status === 'BEKLEMEDE' && (
                        <>
                          <button className="btn btn-sm btn-danger me-1" onClick={() => setDeciding({ request: r, approve: true })}>
                            Onayla ve anonimleştir
                          </button>
                          <button className="btn btn-sm btn-outline-secondary" onClick={() => setDeciding({ request: r, approve: false })}>
                            Reddet
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <BackupCard />

      {deciding && (
        <DecisionModal
          request={deciding.request}
          approve={deciding.approve}
          onClose={() => setDeciding(null)}
          onDone={(r) => {
            replace(r)
            setDeciding(null)
          }}
        />
      )}
    </>
  )
}

function DecisionModal({
  request,
  approve,
  onClose,
  onDone,
}: {
  request: DeletionRequest
  approve: boolean
  onClose: () => void
  onDone: (r: DeletionRequest) => void
}) {
  const action = useAction()
  const [note, setNote] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    const updated = await action.run(() => adminApi.processDeletionRequest(request.id, approve, note))
    if (updated) onDone(updated)
  }

  return (
    <Modal title={approve ? 'Talebi onayla' : 'Talebi reddet'} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorAlert message={action.error} />
        {approve ? (
          <div className="alert alert-danger small">
            <strong>{request.userName}</strong> ({request.userEmail}) anonimleştirilecek. Adı, e-postası, şifresi,
            bildirimleri ve grup üyeliği silinir; bu hesapla bir daha giriş yapılamaz. <strong>Bu işlem geri alınamaz.</strong>
          </div>
        ) : (
          <p className="small">Gerekçe kullanıcıya bildirim olarak gönderilir.</p>
        )}
        <label className="form-label" htmlFor="ddrNote">{approve ? 'Not (isteğe bağlı)' : 'Ret gerekçesi'}</label>
        <textarea id="ddrNote" className="form-control mb-3" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} required={!approve} />
        <div className="d-flex justify-content-end gap-2">
          <button type="button" className="btn btn-light" onClick={onClose}>Vazgeç</button>
          <button className={`btn ${approve ? 'btn-danger' : 'btn-primary'}`} disabled={action.busy || (!approve && !note.trim())}>
            {approve ? 'Anonimleştir' : 'Reddet'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

/** NFR-06: her gece otomatik yedek alınır; burada istendiğinde hemen yedek alınabilir. */
function BackupCard() {
  const action = useAction()
  const [file, setFile] = useState<string | null>(null)

  async function backup() {
    const res = await action.run(() => adminApi.backupNow())
    if (res) setFile(res.file)
  }

  return (
    <div className="card">
      <div className="card-header bg-white fw-semibold">
        <i className="bi bi-database-check me-1" />
        Veritabanı yedeği (NFR-06)
      </div>
      <div className="card-body">
        <p className="small text-secondary">
          Uygulama açıkken her gece 02:00'de otomatik yedek alınır; son 7 günün yedeği SQL Server'ın yedek klasöründe
          tutulur (OGVPTS_1.bak = Pazartesi … OGVPTS_7.bak = Pazar). Geri yükleme adımları: docs/kurulum.md.
        </p>
        <ErrorAlert message={action.error} onClose={() => action.setError(null)} />
        {file && <div className="alert alert-success py-2 small">Yedek alındı: <code>{file}</code></div>}
        <button className="btn btn-outline-primary" disabled={action.busy} onClick={backup}>
          {action.busy ? <span className="spinner-border spinner-border-sm me-1" /> : <i className="bi bi-cloud-arrow-down me-1" />}
          Şimdi yedekle
        </button>
      </div>
    </div>
  )
}
