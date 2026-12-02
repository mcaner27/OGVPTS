/**
 * Kayıt sayfası (FR-01): öğrenci kendi hesabını açar.
 *
 * Kurallar (asıl kontrol backend'de, burada kullanıcıya erken uyarı veriyoruz):
 * - Yalnızca okul e-postası (ör. @st.maltepe.edu.tr) kabul edilir.
 * - Kayıt olan herkes "öğrenci" rolündedir; danışman ve yönetici hesaplarını yönetici açar.
 * - Şifre en az 8 karakter; iki kez yazılır.
 * Kayıt başarılı olunca sunucu token döner, kullanıcı ayrıca giriş yapmadan panele geçer.
 *
 * React kavramları — useEffect ile sayfa açılınca veri çekme, türetilmiş değer
 * (domainOk gibi değerler state'te tutulmaz, her çizimde mevcut state'ten hesaplanır).
 */
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { authApi } from '../api/endpoints'
import { ApiError } from '../api/client'
import type { RegistrationInfo } from '../api/types'
import ErrorAlert from '../components/ErrorAlert'

export default function RegisterPage() {
  const { user, register } = useAuth()
  const navigate = useNavigate()
  const [info, setInfo] = useState<RegistrationInfo | null>(null)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [showKvkk, setShowKvkk] = useState(false) // aydınlatma metni açık mı?
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Sayfa açılınca sunucudan "kayıt açık mı, hangi alan adları geçerli" bilgisini al
  useEffect(() => {
    authApi
      .registrationInfo()
      .then(setInfo)
      .catch(() => setInfo({ enabled: true, allowedDomains: [] })) // bilgi alınamazsa formu yine göster
  }, [])

  if (user) return <Navigate to="/" replace />

  // Türetilmiş değerler: state'ten her çizimde yeniden hesaplanır
  const domains = info?.allowedDomains ?? []
  const typedDomain = email.includes('@') ? email.split('@')[1].trim().toLowerCase() : ''
  const domainOk = domains.length === 0 || !typedDomain || domains.includes(typedDomain)
  const passwordsMatch = repeat === '' || password === repeat
  const canSubmit =
    fullName.trim() !== '' && email.includes('@') && domainOk && password.length >= 8 && password === repeat && accepted

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!canSubmit) return
    setBusy(true)
    setError(null)
    try {
      await register(fullName, email, password)
      navigate('/', { replace: true }) // kayıt = giriş; doğrudan panele
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Kayıt yapılamadı.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-bg d-flex align-items-center justify-content-center p-3">
      <div className="card shadow-lg border-0" style={{ maxWidth: 460, width: '100%' }}>
        <div className="card-body p-4 p-md-5">
          <div className="text-center mb-4">
            <span className="brand-mark mb-3" style={{ width: '3rem', height: '3rem', fontSize: '1.5rem' }}>
              <i className="bi bi-person-plus-fill" />
            </span>
            <h1 className="h4 mb-1">Öğrenci kaydı</h1>
            <p className="text-secondary small mb-0">OGVPTS'ye okul e-postanla kayıt ol</p>
          </div>

          {info && !info.enabled ? (
            <div className="alert alert-warning">
              Kayıt şu an kapalı. Hesap açmak için bölüm sekreterliğine başvurun.
            </div>
          ) : (
            <>
              <ErrorAlert message={error} />
              <form onSubmit={handleSubmit} noValidate>
                <div className="mb-3">
                  <label htmlFor="fullName" className="form-label">Ad soyad</label>
                  <input id="fullName" className="form-control" autoComplete="name" maxLength={150} value={fullName} onChange={(e) => setFullName(e.target.value)} required autoFocus />
                </div>
                <div className="mb-3">
                  <label htmlFor="regEmail" className="form-label">Okul e-postası</label>
                  <input
                    id="regEmail"
                    type="email"
                    className={`form-control ${domainOk ? '' : 'is-invalid'}`}
                    autoComplete="email"
                    placeholder={domains[0] ? `ogrencino@${domains[0]}` : undefined}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                  {domainOk ? (
                    domains.length > 0 && <div className="form-text">Kabul edilen: {domains.map((d) => '@' + d).join(', ')}</div>
                  ) : (
                    <div className="invalid-feedback">Yalnızca okul e-postası: {domains.map((d) => '@' + d).join(', ')}</div>
                  )}
                </div>
                <div className="row g-3 mb-3">
                  <div className="col-sm-6">
                    <label htmlFor="regPw" className="form-label">Şifre</label>
                    <input id="regPw" type="password" className="form-control" autoComplete="new-password" minLength={8} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} required />
                    <div className="form-text">En az 8 karakter.</div>
                  </div>
                  <div className="col-sm-6">
                    <label htmlFor="regPw2" className="form-label">Şifre (tekrar)</label>
                    <input id="regPw2" type="password" className={`form-control ${passwordsMatch ? '' : 'is-invalid'}`} autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} required />
                    <div className="invalid-feedback">Şifreler aynı değil.</div>
                  </div>
                </div>
                <div className="form-check mb-4">
                  <input id="kvkk" type="checkbox" className="form-check-input" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
                  <label htmlFor="kvkk" className="form-check-label small">
                    Kişisel verilerimin{' '}
                    {/* DOM'a doğrudan dokunmak yerine state değiştiriyoruz; React metni kendisi gösterir/gizler */}
                    <button type="button" className="btn btn-link p-0 align-baseline small" onClick={() => setShowKvkk((v) => !v)}>
                      KVKK aydınlatma metninde
                    </button>{' '}
                    belirtilen amaçlarla işlenmesini okudum, kabul ediyorum.
                  </label>
                  {showKvkk && (
                  <div className="small text-secondary border rounded p-2 mt-2">
                    Ad soyad, okul e-postası, grup, proje, görüşme ve teslim bilgilerin yalnızca görüşme planlama ve
                    proje takibi için işlenir. Öğrenciler yalnızca kendi gruplarının, danışmanlar yalnızca sorumlu
                    oldukları grupların kayıtlarını görür. Şifren geri döndürülemez biçimde saklanır. Verilerinin
                    silinmesini giriş yaptıktan sonra “KVKK” sayfasından talep edebilirsin.
                  </div>
                  )}
                </div>
                <button type="submit" className="btn btn-primary w-100" disabled={busy || !canSubmit}>
                  {busy ? <span className="spinner-border spinner-border-sm me-2" /> : <i className="bi bi-person-check me-2" />}
                  Kayıt ol
                </button>
              </form>
            </>
          )}

          <p className="text-center small text-secondary mt-3 mb-0">
            Zaten hesabın var mı? <Link to="/giris">Giriş yap</Link>
          </p>
          <p className="text-center small text-secondary mt-2 mb-0">
            Danışman ve yönetici hesapları bölüm sekreterliği tarafından açılır.
          </p>
        </div>
      </div>
    </div>
  )
}
