/**
 * KVKK aydınlatma metni ve veri silme talebi (NFR-03).
 * Not: Metin ders projesi için hazırlanmış örnektir; gerçek kullanımda üniversitenin
 * hukuk birimince onaylanmış metin konmalıdır.
 */
import { authApi } from '../../api/endpoints'
import { useAction, useApi } from '../../hooks/useApi'
import PageHeader from '../../components/PageHeader'
import ErrorAlert from '../../components/ErrorAlert'
import { formatDateTime } from '../../utils/format'

export default function PrivacyPage() {
  const action = useAction()
  // Son talebin durumu (hiç talep yoksa null). Talep gönderilince setData ile ekranı güncelliyoruz.
  const latest = useApi(() => authApi.myDeletionRequest(), [])
  const request = latest.data

  async function requestDeletion() {
    if (!window.confirm('Kişisel verilerinin silinmesi için yöneticiye talep gönderilecek. Devam edilsin mi?')) return
    const created = await action.run(() => authApi.requestDataDeletion())
    if (created) latest.setData(created)
  }

  return (
    <>
      <PageHeader title="KVKK aydınlatma metni" subtitle="6698 sayılı Kişisel Verilerin Korunması Kanunu kapsamında bilgilendirme" />
      <div className="card mb-3">
        <div className="card-body">
          <h2 className="h6">Hangi verileri işliyoruz?</h2>
          <p>Ad soyad, okul e-posta adresi, kullanıcı rolü; proje grubu, proje ve görev bilgileri; görüşme talepleri ve notları; yüklenen teslim dosyaları ve bildirimler.</p>
          <h2 className="h6">Hangi amaçla?</h2>
          <p>Öğrenci–danışman görüşmelerinin planlanması, projelerin ve görevlerin takibi, teslimlerin değerlendirilmesi ve bölüm raporlaması.</p>
          <h2 className="h6">Kimler erişebilir?</h2>
          <p>Öğrenciler yalnızca kendi gruplarının kayıtlarını, danışmanlar yalnızca sorumlu oldukları grupların kayıtlarını görür. Yöneticiler eşleştirme ve raporlama için gerekli bilgilere erişir. Şifreler geri döndürülemez biçimde (hash) saklanır.</p>
          <h2 className="h6 mb-2">Haklarınız</h2>
          <p className="mb-0">KVKK'nın 11. maddesi uyarınca verilerinize erişme, düzeltilmesini ve silinmesini talep etme hakkına sahipsiniz. Silme talebinizi aşağıdan iletebilirsiniz. Talep onaylanırsa hesabınız <strong>anonimleştirilir</strong>: adınız, e-postanız, şifreniz, bildirimleriniz ve grup üyeliğiniz silinir; hesabınızla bir daha giriş yapılamaz. Grubunuzun ortak kayıtları (görüşmeler, teslimler) diğer grup üyesinin ve danışmanın hakkı olduğu için "Silinmiş kullanıcı" adıyla kalır.</p>
        </div>
      </div>
      <ErrorAlert message={action.error ?? latest.error} />
      {request?.status === 'BEKLEMEDE' ? (
        <div className="alert alert-info">
          <i className="bi bi-hourglass-split me-1" />
          {formatDateTime(request.requestedAt)} tarihli silme talebin yönetici tarafından değerlendiriliyor. Sonuç sana bildirim olarak gelecek.
        </div>
      ) : (
        <>
          {request?.status === 'REDDEDILDI' && (
            <div className="alert alert-warning">
              {formatDateTime(request.requestedAt)} tarihli talebin reddedildi.
              {request.adminNote && <> Gerekçe: {request.adminNote}</>}
            </div>
          )}
          <button className="btn btn-outline-danger" disabled={action.busy || latest.loading} onClick={requestDeletion}>
            <i className="bi bi-shield-x me-1" />
            Verilerimin silinmesini talep et
          </button>
        </>
      )}
    </>
  )
}
