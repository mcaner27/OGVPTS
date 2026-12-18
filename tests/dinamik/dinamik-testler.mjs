/**
 * OGVPTS – Dinamik (kara kutu) sistem testleri
 * ------------------------------------------------------------------
 * Çalışan uygulamaya gerçek HTTP istekleri gönderir ve her test durumunun
 * beklenen sonucunu (HTTP durum kodu + hata kodu + iş kuralı) doğrular.
 *
 * Test tasarım teknikleri (ISTQB CTFL v4.0.1, Bölüm 4.2):
 *   DS  = Denklik sınıfları (equivalence partitioning)
 *   SDA = Sınır değer analizi (boundary value analysis)
 *   KT  = Karar tablosu (decision table)
 *   DG  = Durum geçişi (state transition)
 *
 * Çalıştırma (backend açıkken, proje klasöründe):
 *   node tests/dinamik/dinamik-testler.mjs                          → https://localhost:8443
 *   node tests/dinamik/dinamik-testler.mjs http://localhost:8080    → HTTP ile
 *
 * Gereken: Node.js 18+ (frontend için zaten kurulu). Ek paket gerekmez.
 * Her çalıştırma kendine özel test kullanıcıları açar (e-postada çalıştırma numarası var),
 * bu yüzden tekrar tekrar çalıştırılabilir ve demo verisini bozmaz.
 * Sonuçlar: tests/dinamik/sonuclar/sonuc-<tarih>.json ve .md
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = (process.argv[2] || 'https://localhost:8443').replace(/\/$/, '')
// Yerel geliştirme sertifikası kendinden imzalı; yalnızca bu test betiği için doğrulamayı kapat.
if (BASE.startsWith('https://localhost')) process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'

const _n = new Date()
const RUN = [_n.getFullYear() % 100, _n.getMonth() + 1, _n.getDate(), _n.getHours(), _n.getMinutes()]
  .map((x) => String(x).padStart(2, '0')).join('') // yerel saat, ör. 2612182330
const PW = 'Test1234!'
const ADMIN = { email: 'yonetici@ogvpts.test', password: 'Demo1234!' }
const results = []
const started = new Date()

// ------------------------------------------------------------------ yardımcılar

async function api(method, path, { token, body, form } = {}) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  let payload
  if (form) payload = form
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  const t0 = performance.now()
  let res
  try {
    res = await fetch(BASE + path, { method, headers, body: payload })
  } catch (e) {
    return { status: 0, json: null, ms: 0, error: String(e.cause?.code || e.message) }
  }
  const ms = Math.round(performance.now() - t0)
  const type = res.headers.get('content-type') || ''
  let json = null
  if (type.includes('json')) json = await res.json().catch(() => null)
  else await res.arrayBuffer()
  return { status: res.status, json, ms, type }
}

/** Bir test durumunu kaydeder. beklenen: { status: 200 | '2xx', code?, kosul?: (r)=>bool, kosulAciklama? } */
function kaydet(id, gereksinim, teknik, baslik, girdi, beklenen, r) {
  const statusOk = beklenen.status === '2xx' ? r.status >= 200 && r.status < 300 : r.status === beklenen.status
  const codeOk = !beklenen.code || r.json?.code === beklenen.code
  let kosulOk = true
  if (beklenen.kosul) {
    try { kosulOk = !!beklenen.kosul(r) } catch { kosulOk = false }
  }
  const gecti = statusOk && codeOk && kosulOk
  const bekl = [`HTTP ${beklenen.status}`, beklenen.code && `code=${beklenen.code}`, beklenen.kosulAciklama]
    .filter(Boolean).join(', ')
  const gercek = r.error ? `Bağlantı hatası: ${r.error}` :
    [`HTTP ${r.status}`, r.json?.code && `code=${r.json.code}`, beklenen.gercekAciklama?.(r)].filter(Boolean).join(', ')
  results.push({ id, gereksinim, teknik, baslik, girdi, beklenen: bekl, gercek, sonuc: gecti ? 'GEÇTİ' : 'KALDI', ms: r.ms })
  const isaret = gecti ? '\x1b[32m✓ GEÇTİ\x1b[0m' : '\x1b[31m✗ KALDI\x1b[0m'
  console.log(`${isaret}  ${id.padEnd(7)} ${gereksinim.padEnd(7)} ${baslik}${gecti ? '' : `\n          beklenen: ${bekl}\n          gerçek:   ${gercek}`}`)
  return gecti
}

const login = async (email, password = PW) => api('POST', '/api/auth/login', { body: { email, password } })
const tokenOf = async (email, password = PW) => (await login(email, password)).json?.token

async function kullaniciAc(adminToken, ad, rol) {
  const email = `dt${RUN}.${ad}@st.maltepe.edu.tr`
  const r = await api('POST', '/api/admin/users', {
    token: adminToken, body: { fullName: `Test ${ad} ${RUN}`, email, role: rol, password: PW },
  })
  if (r.status !== 201) throw new Error(`Test kullanıcısı açılamadı (${email}): HTTP ${r.status} ${JSON.stringify(r.json)}`)
  return { id: r.json.id, email, token: await tokenOf(email) }
}

/** Yerel saatle ISO (sunucu LocalDateTime bekliyor, saat dilimi eki yok). */
function yerel(d) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:00`
}
function gunSonra(gun, saat, dakika = 0) {
  const d = new Date()
  d.setDate(d.getDate() + gun)
  d.setHours(saat, dakika, 0, 0)
  return d
}
const dk = (d, n) => new Date(d.getTime() + n * 60000)
const tarih = (gun) => yerel(gunSonra(gun, 12)).slice(0, 10)

function dosya(ad, bayt, tur = 'application/pdf') {
  const f = new FormData()
  f.append('file', new Blob([new Uint8Array(bayt)], { type: tur }), ad)
  return f
}
const MB20 = 20 * 1024 * 1024

// ------------------------------------------------------------------ testler

async function main() {
  console.log(`\nOGVPTS dinamik testleri  ·  hedef: ${BASE}  ·  çalıştırma: ${RUN}\n`)

  const saglik = await api('GET', '/api/health/db')
  if (saglik.status !== 200) {
    console.error(`Backend'e ulaşılamadı (${BASE}): ${saglik.error || 'HTTP ' + saglik.status}. Backend açık mı?`)
    process.exit(2)
  }
  const adminToken = await tokenOf(ADMIN.email, ADMIN.password)
  if (!adminToken) {
    console.error('Yönetici girişi başarısız (yonetici@ogvpts.test / Demo1234!). Backend demo profiliyle mi açık?')
    process.exit(2)
  }

  // Test verisi: her çalıştırmaya özel kullanıcılar
  const s1 = await kullaniciAc(adminToken, 'ogr1', 'OGRENCI')
  const s2 = await kullaniciAc(adminToken, 'ogr2', 'OGRENCI')
  const s3 = await kullaniciAc(adminToken, 'ogr3', 'OGRENCI')
  const s4 = await kullaniciAc(adminToken, 'ogr4', 'OGRENCI')
  const s5 = await kullaniciAc(adminToken, 'ogr5', 'OGRENCI')
  const d1 = await kullaniciAc(adminToken, 'dan1', 'DANISMAN')
  const d2 = await kullaniciAc(adminToken, 'dan2', 'DANISMAN')

  // ================================================================ FR-01 Giriş (DS)
  console.log('— FR-01 Giriş ve kayıt')
  let r = await login(s1.email)
  kaydet('TC-01', 'FR-01', 'DS', 'Geçerli e-posta ve şifreyle giriş', `${s1.email} / doğru şifre`,
    { status: 200, kosul: (x) => !!x.json.token && x.json.user.role === 'OGRENCI', kosulAciklama: 'JWT döner, rol OGRENCI' }, r)
  r = await login(s1.email, 'YanlisSifre1!')
  kaydet('TC-02', 'FR-01', 'DS', 'Yanlış şifreyle giriş reddedilir', 'kayıtlı e-posta / yanlış şifre', { status: 401, code: 'BAD_CREDENTIALS' }, r)
  r = await login(`yok${RUN}@st.maltepe.edu.tr`)
  kaydet('TC-03', 'FR-01', 'DS', 'Kayıtlı olmayan e-postayla giriş reddedilir', 'kayıtsız e-posta', { status: 401, code: 'BAD_CREDENTIALS' }, r)
  r = await api('POST', '/api/auth/login', { body: { email: '', password: '' } })
  kaydet('TC-04', 'FR-01', 'DS', 'Boş alanlarla giriş doğrulama hatası verir', 'e-posta="" şifre=""', { status: 400, code: 'VALIDATION' }, r)
  r = await api('POST', '/api/auth/login', { body: { email: 'gecersiz-eposta', password: PW } })
  kaydet('TC-05', 'FR-01', 'DS', 'Biçimi hatalı e-posta reddedilir', 'e-posta="gecersiz-eposta"', { status: 400, code: 'VALIDATION' }, r)

  // Kayıt (DS + SDA: şifre uzunluğu 8–72)
  const kayit = (ek, password) => api('POST', '/api/auth/register', {
    body: { fullName: `Kayıt ${ek}`, email: `dt${RUN}.kayit${ek}@st.maltepe.edu.tr`, password },
  })
  r = await kayit('a', 'A'.repeat(7))
  kaydet('TC-06', 'FR-01', 'SDA', 'Kayıt: 7 karakter şifre (alt sınır − 1) reddedilir', 'şifre uzunluğu 7', { status: 400, code: 'VALIDATION' }, r)
  r = await kayit('b', 'A'.repeat(8))
  kaydet('TC-07', 'FR-01', 'SDA', 'Kayıt: 8 karakter şifre (alt sınır) kabul edilir', 'şifre uzunluğu 8',
    { status: 201, kosul: (x) => x.json.user.role === 'OGRENCI', kosulAciklama: 'rol her zaman OGRENCI' }, r)
  r = await kayit('c', 'A'.repeat(72))
  kaydet('TC-08', 'FR-01', 'SDA', 'Kayıt: 72 karakter şifre (üst sınır) kabul edilir', 'şifre uzunluğu 72', { status: 201 }, r)
  r = await kayit('d', 'A'.repeat(73))
  kaydet('TC-09', 'FR-01', 'SDA', 'Kayıt: 73 karakter şifre (üst sınır + 1) reddedilir', 'şifre uzunluğu 73', { status: 400, code: 'VALIDATION' }, r)
  r = await api('POST', '/api/auth/register', { body: { fullName: 'Dış', email: `dt${RUN}@gmail.com`, password: PW } })
  kaydet('TC-10', 'FR-01', 'DS', 'Kayıt: okul dışı e-posta alan adı reddedilir', '@gmail.com', { status: 400, code: 'EMAIL_DOMAIN' }, r)
  r = await kayit('b', PW)
  kaydet('TC-11', 'FR-01', 'DS', 'Kayıt: aynı e-postayla ikinci kayıt reddedilir', 'TC-07 ile aynı e-posta', { status: 409, code: 'EMAIL_EXISTS' }, r)

  // ================================================================ FR-12 Grup (SDA: üye sayısı 1–2)
  console.log('— FR-12 / BR-01 Proje grubu')
  r = await api('POST', '/api/groups', { token: s1.token, body: { name: `DT Grup A ${RUN}` } })
  const grupA = r.json?.id
  kaydet('TC-12', 'FR-12', 'SDA', 'Grup kurulur, kuran öğrenci otomatik üye (1 üye)', 'öğrenci 1 grup kurar',
    { status: 201, kosul: (x) => x.json.members.length === 1, kosulAciklama: 'üye sayısı 1' }, r)
  r = await api('POST', `/api/groups/${grupA}/members`, { token: s1.token, body: { email: s2.email } })
  kaydet('TC-13', 'FR-12', 'SDA', 'Gruba 2. öğrenci eklenir (üst sınır)', 'öğrenci 2 eklenir',
    { status: '2xx', kosul: (x) => x.json.members.length === 2, kosulAciklama: 'üye sayısı 2' }, r)
  r = await api('POST', `/api/groups/${grupA}/members`, { token: s1.token, body: { email: s3.email } })
  kaydet('TC-14', 'FR-12', 'SDA', 'Gruba 3. öğrenci eklenemez (üst sınır + 1)', 'öğrenci 3 eklenir', { status: 409, code: 'GROUP_FULL' }, r)
  r = await api('POST', '/api/groups', { token: s2.token, body: { name: `DT İkinci ${RUN}` } })
  kaydet('TC-15', 'BR-01', 'DS', 'Grubu olan öğrenci ikinci grup kuramaz', 'öğrenci 2 yeni grup kurar', { status: 409, code: 'ALREADY_IN_GROUP' }, r)
  r = await api('POST', '/api/groups', { token: s3.token, body: { name: `DT Grup B ${RUN}` } })
  const grupB = r.json?.id
  r = await api('POST', `/api/groups/${grupB}/members`, { token: s3.token, body: { email: s1.email } })
  kaydet('TC-16', 'BR-01', 'DS', 'Başka grupta olan öğrenci gruba eklenemez', 'öğrenci 1, B grubuna eklenir', { status: 409, code: 'ALREADY_IN_GROUP' }, r)
  r = await api('POST', `/api/groups/${grupB}/members`, { token: s3.token, body: { email: d1.email } })
  kaydet('TC-17', 'FR-12', 'DS', 'Gruba öğrenci olmayan kullanıcı eklenemez', 'danışman e-postası', { status: 400 }, r)

  // ================================================================ FR-10 Eşleştirme
  console.log('— FR-10 Grup–danışman eşleştirme')
  r = await api('POST', '/api/meetings', { token: s1.token, body: { slotId: 1, topic: 'Danışmansız' } })
  kaydet('TC-18', 'FR-10', 'DS', 'Danışmanı atanmamış grup randevu isteyemez', 'danışmansız grup', { status: 409, code: 'NO_ADVISOR' }, r)
  r = await api('PUT', `/api/admin/groups/${grupA}/advisor`, { token: adminToken, body: { advisorId: d1.id, force: false } })
  kaydet('TC-19', 'FR-10', 'DS', 'Yönetici gruba danışman atar', 'A grubu → danışman 1',
    { status: '2xx', kosul: (x) => x.json.advisor.id === d1.id, kosulAciklama: 'grubun danışmanı danışman 1' }, r)
  r = await api('PUT', `/api/admin/groups/${grupB}/advisor`, { token: adminToken, body: { advisorId: d2.id, force: false } })
  r = await api('PUT', `/api/admin/groups/${grupA}/advisor`, { token: s1.token, body: { advisorId: d1.id, force: false } })
  kaydet('TC-20', 'FR-10', 'KT', 'Öğrenci danışman ataması yapamaz', 'öğrenci tokenı ile atama', { status: 403 }, r)
  s1.token = await tokenOf(s1.email)

  // ================================================================ FR-05 / FR-06 Proje ve dosya
  console.log('— FR-05 / FR-06 Proje, aşama ve dosya')
  r = await api('POST', '/api/projects', { token: s1.token, body: { title: 'DT Proje', description: 'x', milestones: [] } })
  kaydet('TC-21', 'FR-05', 'SDA', 'Aşamasız proje oluşturulamaz (0 aşama)', 'milestones=[]', { status: 400, code: 'VALIDATION' }, r)
  r = await api('POST', '/api/projects', {
    token: s1.token,
    body: { title: `DT Proje ${RUN}`, description: 'Dinamik test projesi', milestones: [{ title: 'Analiz', dueDate: tarih(7) }, { title: 'Tasarım', dueDate: tarih(14) }] },
  })
  const projeA = r.json?.id
  const asama1 = r.json?.milestones?.[0]?.id
  kaydet('TC-22', 'FR-05', 'DS', 'Proje 2 aşamayla oluşturulur', 'başlık + 2 aşama',
    { status: 201, kosul: (x) => x.json.milestones.length === 2, kosulAciklama: '2 aşama kaydedilir' }, r)
  r = await api('POST', '/api/projects', { token: s2.token, body: { title: 'İkinci', milestones: [{ title: 'a', dueDate: tarih(3) }] } })
  kaydet('TC-23', 'FR-05', 'DS', 'Grubun ikinci projesi oluşturulamaz', 'aynı gruptan 2. proje', { status: 409, code: 'PROJECT_EXISTS' }, r)
  r = await api('PATCH', `/api/milestones/${asama1}/status`, { token: s1.token, body: { status: 'TAMAMLANDI' } })
  r = await api('GET', `/api/projects/${projeA}`, { token: s1.token })
  kaydet('TC-24', 'FR-06', 'DS', 'Aşama tamamlanınca ilerleme yüzdesi güncellenir', '2 aşamadan 1i TAMAMLANDI',
    { status: 200, kosul: (x) => x.json.progressPercent === 50, kosulAciklama: 'ilerleme %50', gercekAciklama: (x) => `ilerleme %${x.json?.progressPercent}` }, r)

  r = await api('POST', `/api/milestones/${asama1}/files`, { token: s1.token, form: dosya('rapor.pdf', 1024) })
  const dosyaA = r.json?.milestones?.find((m) => m.id === asama1)?.files?.[0]?.id
  kaydet('TC-25', 'FR-06', 'DS', 'İzin verilen türde (pdf) dosya yüklenir', 'rapor.pdf, 1 KB', { status: '2xx' }, r)
  r = await api('POST', `/api/milestones/${asama1}/files`, { token: s1.token, form: dosya('virus.exe', 1024, 'application/octet-stream') })
  kaydet('TC-26', 'FR-06', 'DS', 'İzin verilmeyen türde (exe) dosya reddedilir', 'virus.exe', { status: 400, code: 'BAD_REQUEST' }, r)
  r = await api('POST', `/api/milestones/${asama1}/files`, { token: s1.token, form: dosya('bos.pdf', 0) })
  kaydet('TC-27', 'FR-06', 'SDA', 'Boş (0 bayt) dosya reddedilir', 'bos.pdf, 0 bayt', { status: 400 }, r)
  r = await api('POST', `/api/milestones/${asama1}/files`, { token: s1.token, form: dosya('sinir.pdf', MB20) })
  kaydet('TC-28', 'FR-06', 'SDA', 'Tam 20 MB dosya kabul edilir (üst sınır)', 'sinir.pdf, 20 971 520 bayt', { status: '2xx' }, r)
  r = await api('POST', `/api/milestones/${asama1}/files`, { token: s1.token, form: dosya('buyuk.pdf', MB20 + 1) })
  kaydet('TC-29', 'FR-06', 'SDA', '20 MB + 1 bayt dosya reddedilir (üst sınır + 1)', 'buyuk.pdf, 20 971 521 bayt', { status: 413, code: 'FILE_TOO_LARGE' }, r)

  // ================================================================ FR-07 / FR-08 Yorum ve bildirim
  console.log('— FR-07 / FR-08 Danışman yorumu ve bildirim')
  const once = (await api('GET', '/api/notifications/unread-count', { token: s2.token })).json?.count ?? 0
  r = await api('POST', `/api/projects/${projeA}/comments`, { token: d1.token, body: { body: 'Analiz bölümü güzel olmuş.' } })
  kaydet('TC-30', 'FR-07', 'DS', 'Danışman kendi grubunun projesine yorum yazar', 'danışman 1 → A projesi', { status: '2xx' }, r)
  r = await api('GET', '/api/notifications/unread-count', { token: s2.token })
  kaydet('TC-31', 'FR-08', 'DS', 'Yorum sonrası gruptaki öğrenciye bildirim gider', 'öğrenci 2 okunmamış bildirim sayısı',
    { status: 200, kosul: (x) => x.json.count > once, kosulAciklama: `sayı ${once}'dan fazla`, gercekAciklama: (x) => `sayı ${x.json?.count}` }, r)
  r = await api('POST', `/api/projects/${projeA}/comments`, { token: d1.token, body: { body: '   ' } })
  kaydet('TC-32', 'FR-07', 'DS', 'Boş yorum reddedilir', 'yorum="   "', { status: 400, code: 'VALIDATION' }, r)
  r = await api('GET', '/api/projects', { token: d1.token })
  kaydet('TC-33', 'FR-07', 'DS', 'Danışman yalnızca kendi gruplarının projelerini listeler', 'danışman 1 proje listesi',
    { status: 200, kosul: (x) => x.json.length === 1 && x.json[0].id === projeA, kosulAciklama: 'yalnızca A projesi' }, r)

  // ================================================================ FR-16 Yetki (Karar tablosu)
  console.log('— FR-16 Yetkilendirme (karar tablosu)')
  r = await api('GET', '/api/auth/me')
  kaydet('TC-34', 'FR-16', 'KT', 'Token olmadan korumalı uç noktaya erişilemez', 'token yok', { status: 401 }, r)
  r = await api('GET', '/api/auth/me', { token: 'gecersiz.token.degeri' })
  kaydet('TC-35', 'FR-16', 'KT', 'Geçersiz tokenla erişilemez', 'bozuk JWT', { status: 401 }, r)
  r = await api('GET', '/api/admin/users', { token: s1.token })
  kaydet('TC-36', 'FR-16', 'KT', 'Öğrenci yönetici uç noktasına erişemez', 'öğrenci → /api/admin/users', { status: 403 }, r)
  r = await api('GET', '/api/admin/users', { token: d1.token })
  kaydet('TC-37', 'FR-16', 'KT', 'Danışman yönetici uç noktasına erişemez', 'danışman → /api/admin/users', { status: 403 }, r)
  r = await api('GET', '/api/admin/users', { token: adminToken })
  kaydet('TC-38', 'FR-16', 'KT', 'Yönetici yönetici uç noktasına erişir', 'yönetici → /api/admin/users', { status: 200 }, r)
  r = await api('GET', `/api/projects/${projeA}`, { token: s3.token })
  kaydet('TC-39', 'FR-16', 'KT', 'Öğrenci başka grubun projesini göremez', 'B grubu öğrencisi → A projesi', { status: 403 }, r)
  r = await api('GET', `/api/groups/${grupA}`, { token: s3.token })
  kaydet('TC-40', 'FR-16', 'KT', 'Öğrenci başka grubun bilgisini göremez', 'B grubu öğrencisi → A grubu', { status: 403 }, r)
  r = await api('GET', `/api/projects/${projeA}`, { token: d2.token })
  kaydet('TC-41', 'FR-16', 'KT', 'Danışman sorumlu olmadığı grubun projesini göremez', 'danışman 2 → A projesi', { status: 403 }, r)
  r = await api('GET', `/api/projects/${projeA}`, { token: d1.token })
  kaydet('TC-42', 'FR-16', 'KT', 'Danışman sorumlu olduğu grubun projesini görür', 'danışman 1 → A projesi', { status: 200 }, r)
  r = await api('GET', `/api/projects/${projeA}`, { token: adminToken })
  kaydet('TC-43', 'FR-16', 'KT', 'Yönetici her projeyi görür', 'yönetici → A projesi', { status: 200 }, r)
  if (dosyaA) {
    r = await api('GET', `/api/milestone-files/${dosyaA}`, { token: s3.token })
    kaydet('TC-44', 'FR-16', 'KT', 'Başka grubun aşama dosyası indirilemez', 'B grubu öğrencisi → A dosyası', { status: 403 }, r)
  }
  r = await api('POST', `/api/projects/${projeA}/comments`, { token: d2.token, body: { body: 'Yetkisiz yorum' } })
  kaydet('TC-45', 'FR-16', 'KT', 'Sorumlu olmayan danışman yorum yazamaz', 'danışman 2 → A projesine yorum', { status: 403 }, r)

  // ================================================================ FR-02 / FR-03 Müsaitlik (SDA)
  console.log('— FR-02 / FR-03 Müsaitlik saatleri (sınır değer)')
  const g = gunSonra(5, 10)
  const slot = async (bas, dakika) => api('POST', '/api/slots', { token: d1.token, body: { start: yerel(bas), end: yerel(dk(bas, dakika)) } })
  r = await slot(gunSonra(6, 9), 9)
  kaydet('TC-46', 'FR-02', 'SDA', 'Müsaitlik: 9 dakika (alt sınır − 1) reddedilir', 'süre 9 dk', { status: 400 }, r)
  r = await slot(gunSonra(6, 10), 10)
  kaydet('TC-47', 'FR-02', 'SDA', 'Müsaitlik: 10 dakika (alt sınır) kabul edilir', 'süre 10 dk', { status: 201 }, r)
  r = await slot(gunSonra(7, 9), 240)
  kaydet('TC-48', 'FR-02', 'SDA', 'Müsaitlik: 240 dakika (üst sınır) kabul edilir', 'süre 4 saat', { status: 201 }, r)
  r = await slot(gunSonra(8, 9), 241)
  kaydet('TC-49', 'FR-02', 'SDA', 'Müsaitlik: 241 dakika (üst sınır + 1) reddedilir', 'süre 4 sa 1 dk', { status: 400 }, r)
  r = await slot(gunSonra(7, 10), 30)
  kaydet('TC-50', 'FR-02', 'DS', 'Çakışan müsaitlik saati eklenemez', 'TC-48 aralığıyla çakışan saat', { status: 409, code: 'SLOT_OVERLAP' }, r)
  r = await slot(gunSonra(-1, 10), 30)
  kaydet('TC-51', 'FR-02', 'DS', 'Geçmiş bir zamana müsaitlik eklenemez', 'dünkü saat', { status: 400 }, r)
  const slot1 = (await slot(g, 30)).json?.id
  const slot2 = (await slot(dk(g, 60), 30)).json?.id
  const slot3 = (await slot(dk(g, 120), 30)).json?.id
  const slot4 = (await slot(dk(g, 180), 30)).json?.id
  const slotYakin = (await slot(dk(new Date(), 180), 30)).json?.id // 3 saat sonra (24 saatten az)
  const slotD2 = (await api('POST', '/api/slots', { token: d2.token, body: { start: yerel(g), end: yerel(dk(g, 30)) } })).json?.id

  // ================================================================ Randevu durum makinesi (DG)
  console.log('— FR-02 / FR-03 / BR-02 / BR-03 Randevu durum geçişleri')
  r = await api('POST', '/api/meetings', { token: s1.token, body: { slotId: slotD2, topic: 'Başka danışman' } })
  kaydet('TC-52', 'FR-10', 'DS', 'Öğrenci başka danışmanın saatine randevu isteyemez', 'A grubu → danışman 2 saati', { status: 403 }, r)
  r = await api('POST', '/api/meetings', { token: s1.token, body: { slotId: slot1, topic: 'Analiz değerlendirme' } })
  const m1 = r.json?.id
  kaydet('TC-53', 'FR-02', 'DG', '— → BEKLEMEDE: randevu talebi oluşturulur', 'boş saat + konu',
    { status: 201, kosul: (x) => x.json.status === 'BEKLEMEDE', kosulAciklama: 'durum BEKLEMEDE' }, r)
  r = await api('POST', '/api/meetings', { token: s2.token, body: { slotId: slot1, topic: 'Aynı saat' } })
  kaydet('TC-54', 'FR-02', 'DS', 'Talep bekleyen saate ikinci talep gönderilemez', 'aynı saat', { status: 409, code: 'SLOT_TAKEN' }, r)
  r = await api('POST', `/api/meetings/${m1}/approve`, { token: d2.token })
  kaydet('TC-55', 'FR-16', 'KT', 'Başka danışman randevuyu onaylayamaz', 'danışman 2 → A randevusu', { status: 403 }, r)
  r = await api('POST', `/api/meetings/${m1}/approve`, { token: d1.token })
  kaydet('TC-56', 'FR-03', 'DG', 'BEKLEMEDE → ONAYLANDI: danışman onaylar', 'approve',
    { status: '2xx', kosul: (x) => x.json.status === 'ONAYLANDI', kosulAciklama: 'durum ONAYLANDI' }, r)
  r = await api('POST', `/api/meetings/${m1}/reject`, { token: d1.token })
  kaydet('TC-57', 'FR-03', 'DG', 'ONAYLANDI → REDDEDILDI geçersiz geçiş engellenir', 'onaylıya reject', { status: 409, code: 'INVALID_STATUS' }, r)
  r = await api('POST', `/api/meetings/${m1}/complete`, { token: d1.token })
  kaydet('TC-58', 'FR-04', 'DG', 'Başlamamış görüşme tamamlanamaz', 'gelecekteki görüşmeye complete', { status: 409, code: 'NOT_STARTED' }, r)
  r = await api('PUT', `/api/meetings/${m1}/note`, { token: d1.token, body: { note: 'Not' } })
  kaydet('TC-59', 'BR-04', 'DG', 'Tamamlanmamış görüşmeye not girilemez', 'ONAYLANDI durumda not', { status: 409 }, r)
  r = await api('POST', `/api/meetings/${m1}/cancel`, { token: s1.token })
  kaydet('TC-60', 'BR-03', 'DG', 'ONAYLANDI → IPTAL: 24 saatten fazla kala iptal edilir', 'görüşmeye 5 gün var',
    { status: '2xx', kosul: (x) => x.json.status === 'IPTAL', kosulAciklama: 'durum IPTAL' }, r)
  r = await api('POST', `/api/meetings/${m1}/approve`, { token: d1.token })
  kaydet('TC-61', 'FR-03', 'DG', 'IPTAL → ONAYLANDI geçersiz geçiş engellenir', 'iptal edilene approve', { status: 409, code: 'INVALID_STATUS' }, r)

  r = await api('POST', '/api/meetings', { token: s1.token, body: { slotId: slot2, topic: 'Öneri akışı' } })
  const m2 = r.json?.id
  r = await api('POST', `/api/meetings/${m2}/propose`, { token: d1.token, body: { slotId: slot3 } })
  kaydet('TC-62', 'FR-03', 'DG', 'BEKLEMEDE → YENI_SAAT_ONERILDI: danışman başka saat önerir', 'propose',
    { status: '2xx', kosul: (x) => x.json.status === 'YENI_SAAT_ONERILDI', kosulAciklama: 'durum YENI_SAAT_ONERILDI' }, r)
  r = await api('POST', `/api/meetings/${m2}/accept-proposal`, { token: s1.token })
  kaydet('TC-63', 'FR-03', 'DG', 'YENI_SAAT_ONERILDI → ONAYLANDI: öğrenci öneriyi kabul eder', 'accept-proposal',
    { status: '2xx', kosul: (x) => x.json.status === 'ONAYLANDI', kosulAciklama: 'durum ONAYLANDI' }, r)

  r = await api('POST', '/api/meetings', { token: s1.token, body: { slotId: slot4, topic: 'Red akışı' } })
  const m3 = r.json?.id
  r = await api('POST', `/api/meetings/${m3}/reject`, { token: d1.token })
  kaydet('TC-64', 'FR-03', 'DG', 'BEKLEMEDE → REDDEDILDI: danışman reddeder', 'reject',
    { status: '2xx', kosul: (x) => x.json.status === 'REDDEDILDI', kosulAciklama: 'durum REDDEDILDI' }, r)
  r = await api('POST', `/api/meetings/${m3}/accept-proposal`, { token: s1.token })
  kaydet('TC-65', 'FR-03', 'DG', 'REDDEDILDI → ONAYLANDI geçersiz geçiş engellenir', 'reddedilene accept-proposal', { status: 409, code: 'INVALID_STATUS' }, r)

  if (slotYakin) {
    r = await api('POST', '/api/meetings', { token: s1.token, body: { slotId: slotYakin, topic: 'Geç iptal' } })
    const m4 = r.json?.id
    await api('POST', `/api/meetings/${m4}/approve`, { token: d1.token })
    r = await api('POST', `/api/meetings/${m4}/cancel`, { token: s1.token })
    kaydet('TC-66', 'BR-03', 'SDA', 'Onaylı görüşme 24 saatten az kala iptal edilemez', 'görüşmeye 3 saat var', { status: 409, code: 'CANCEL_TOO_LATE' }, r)
  }

  r = await api('GET', '/api/meetings?status=IPTAL', { token: s1.token })
  kaydet('TC-67', 'FR-09', 'DS', 'Geçmiş görüşmeler duruma göre filtrelenir', 'status=IPTAL',
    { status: 200, kosul: (x) => x.json.length >= 1 && x.json.every((m) => m.status === 'IPTAL'), kosulAciklama: 'yalnızca IPTAL kayıtlar' }, r)

  // ================================================================ FR-13 / FR-14 / FR-15 Görev (DG)
  console.log('— FR-13 / FR-14 / FR-15 Görev, teslim ve geri bildirim')
  r = await api('POST', '/api/tasks', { token: d1.token, body: { groupId: grupA, title: 'Geçmiş', dueDate: tarih(-1) } })
  kaydet('TC-68', 'FR-13', 'SDA', 'Son tarihi geçmişte olan görev atanamaz', 'dueDate = dün', { status: 400 }, r)
  r = await api('POST', '/api/tasks', { token: d1.token, body: { groupId: grupA, title: `DT Görev ${RUN}`, description: 'Literatür özeti', dueDate: tarih(0) } })
  const gorev = r.json?.id
  kaydet('TC-69', 'FR-13', 'SDA', 'Son tarihi bugün olan görev atanır (sınır)', 'dueDate = bugün',
    { status: 201, kosul: (x) => x.json.status === 'ATANDI', kosulAciklama: 'durum ATANDI' }, r)
  r = await api('POST', '/api/tasks', { token: d2.token, body: { groupId: grupA, title: 'Yetkisiz', dueDate: tarih(3) } })
  kaydet('TC-70', 'FR-16', 'KT', 'Sorumlu olmayan danışman gruba görev atayamaz', 'danışman 2 → A grubu', { status: 403 }, r)
  r = await api('POST', `/api/tasks/${gorev}/submissions`, { token: s1.token, form: dosya('teslim-v1.pdf', 2048) })
  const tes1 = r.json?.submissions?.[0]?.id
  kaydet('TC-71', 'FR-14', 'DS', 'Öğrenci teslim yükler (1. sürüm, zamanında)', 'teslim-v1.pdf',
    { status: '2xx', kosul: (x) => x.json.submissions[0].versionNo === 1 && x.json.submissions[0].late === false && x.json.task.status === 'TESLIM_EDILDI',
      kosulAciklama: 'sürüm 1, late=false, görev TESLIM_EDILDI' }, r)
  r = await api('POST', `/api/submissions/${tes1}/feedback`, { token: d1.token, body: { decision: 'DUZELTME', comment: '' } })
  kaydet('TC-72', 'FR-15', 'DS', 'Açıklamasız düzeltme isteği reddedilir', 'DUZELTME, yorum boş', { status: 400 }, r)
  r = await api('POST', `/api/submissions/${tes1}/feedback`, { token: d1.token, body: { decision: 'DUZELTME', comment: 'Kaynakça eksik.' } })
  kaydet('TC-73', 'FR-15', 'DG', 'TESLIM_EDILDI → DUZELTME_ISTENDI', 'DUZELTME + yorum',
    { status: '2xx', kosul: (x) => x.json.task.status === 'DUZELTME_ISTENDI', kosulAciklama: 'görev DUZELTME_ISTENDI' }, r)
  r = await api('POST', `/api/submissions/${tes1}/feedback`, { token: d1.token, body: { decision: 'ONAY' } })
  kaydet('TC-74', 'FR-15', 'DS', 'Aynı teslime ikinci geri bildirim verilemez', '2. geri bildirim', { status: 409, code: 'ALREADY_REVIEWED' }, r)
  r = await api('POST', `/api/tasks/${gorev}/submissions`, { token: s2.token, form: dosya('teslim-v2.pdf', 2048) })
  const tes2 = r.json?.submissions?.[0]?.id
  kaydet('TC-75', 'FR-14', 'DS', 'Yeni teslim yeni sürüm olur, eski sürüm silinmez', 'teslim-v2.pdf',
    { status: '2xx', kosul: (x) => x.json.submissions[0].versionNo === 2 && x.json.submissions.length === 2, kosulAciklama: 'sürüm 2, toplam 2 sürüm' }, r)
  r = await api('GET', `/api/tasks/${gorev}`, { token: s1.token })
  kaydet('TC-76', 'FR-14', 'DS', 'Görev ayrıntısında bütün sürümler listelenir', 'görev ayrıntısı',
    { status: 200, kosul: (x) => x.json.submissions.length === 2, kosulAciklama: '2 teslim sürümü' }, r)
  r = await api('POST', `/api/submissions/${tes1}/feedback`, { token: d1.token, body: { decision: 'ONAY' } })
  kaydet('TC-77', 'FR-15', 'DS', 'Eski sürüme geri bildirim verilemez', 'sürüm 1e ONAY', { status: 409, code: 'NOT_LATEST' }, r)
  r = await api('POST', `/api/submissions/${tes2}/feedback`, { token: d1.token, body: { decision: 'ONAY' } })
  kaydet('TC-78', 'FR-15', 'DG', 'TESLIM_EDILDI → ONAYLANDI', 'sürüm 2ye ONAY',
    { status: '2xx', kosul: (x) => x.json.task.status === 'ONAYLANDI', kosulAciklama: 'görev ONAYLANDI' }, r)
  r = await api('POST', `/api/tasks/${gorev}/submissions`, { token: s1.token, form: dosya('teslim-v3.pdf', 2048) })
  kaydet('TC-79', 'FR-14', 'DG', 'Onaylanmış göreve yeni teslim yapılamaz', 'ONAYLANDI göreve teslim', { status: 409, code: 'TASK_APPROVED' }, r)
  r = await api('GET', `/api/tasks/${gorev}`, { token: s3.token })
  kaydet('TC-80', 'FR-16', 'KT', 'Başka grubun görevi görüntülenemez', 'B grubu öğrencisi → A görevi', { status: 403 }, r)

  // BUG-01 (OGVPTS-87) regresyon: geçersiz istekler 500 değil 400 dönmeli
  r = await api('POST', '/api/submissions/abc/feedback', { token: d1.token, body: { decision: 'ONAY' } })
  kaydet('TC-91', 'FR-15', 'DS', 'Sayı olmayan teslim numarası 400 döner (BUG-01)', '/api/submissions/abc/feedback', { status: 400, code: 'BAD_REQUEST' }, r)
  r = await api('POST', `/api/submissions/${tes2}/feedback`, { token: d1.token, body: { decision: 'BELKI' } })
  kaydet('TC-92', 'FR-15', 'DS', 'Tanımsız karar değeri 400 döner (BUG-01)', 'decision="BELKI"', { status: 400, code: 'BAD_REQUEST' }, r)

  // ================================================================ FR-11 Rapor
  console.log('— FR-11 Raporlama')
  r = await api('GET', `/api/admin/reports?from=${tarih(-30)}&to=${tarih(30)}`, { token: adminToken })
  kaydet('TC-81', 'FR-11', 'DS', 'Yönetici dönem raporunu alır', 'son 30 gün – gelecek 30 gün', { status: 200 }, r)
  r = await api('GET', `/api/admin/reports/excel?from=${tarih(-30)}&to=${tarih(30)}`, { token: adminToken })
  kaydet('TC-82', 'FR-11', 'DS', 'Rapor Excel olarak indirilir', 'excel uç noktası',
    { status: 200, kosul: (x) => x.type.includes('spreadsheet'), kosulAciklama: '.xlsx içerik türü', gercekAciklama: (x) => x.type }, r)

  // ================================================================ NFR-03 KVKK (DG)
  console.log('— NFR-03 KVKK veri silme talebi')
  r = await api('POST', '/api/me/data-deletion-request', { token: s5.token })
  const talep1 = r.json?.id
  kaydet('TC-83', 'NFR-03', 'DG', '— → BEKLEMEDE: kullanıcı silme talebi oluşturur', 'öğrenci 5 talep',
    { status: 201, kosul: (x) => x.json.status === 'BEKLEMEDE', kosulAciklama: 'durum BEKLEMEDE' }, r)
  r = await api('POST', '/api/me/data-deletion-request', { token: s5.token })
  kaydet('TC-84', 'NFR-03', 'DG', 'Bekleyen talep varken ikinci talep oluşturulamaz', '2. talep', { status: 409, code: 'DELETION_PENDING' }, r)
  r = await api('POST', `/api/admin/data-deletion-requests/${talep1}/process`, { token: adminToken, body: { approve: false, note: 'Test: reddedildi' } })
  kaydet('TC-85', 'NFR-03', 'DG', 'BEKLEMEDE → REDDEDILDI: yönetici reddeder', 'approve=false',
    { status: '2xx', kosul: (x) => x.json.status === 'REDDEDILDI', kosulAciklama: 'durum REDDEDILDI' }, r)
  r = await api('POST', '/api/me/data-deletion-request', { token: s5.token })
  const talep2 = r.json?.id
  r = await api('POST', `/api/admin/data-deletion-requests/${talep2}/process`, { token: adminToken, body: { approve: true } })
  kaydet('TC-86', 'NFR-03', 'DG', 'BEKLEMEDE → TAMAMLANDI: yönetici onaylar, hesap anonimleşir', 'approve=true',
    { status: '2xx', kosul: (x) => x.json.status === 'TAMAMLANDI', kosulAciklama: 'durum TAMAMLANDI' }, r)
  r = await login(s5.email)
  kaydet('TC-87', 'NFR-03', 'DG', 'Anonimleştirilen hesapla giriş yapılamaz', 'öğrenci 5 eski e-posta ile giriş', { status: 401 }, r)
  r = await api('POST', '/api/me/data-deletion-request', { token: d1.token })
  const talepD = r.json?.id
  r = await api('POST', `/api/admin/data-deletion-requests/${talepD}/process`, { token: adminToken, body: { approve: true } })
  kaydet('TC-88', 'NFR-03', 'KT', 'Grubu olan danışman anonimleştirilemez', 'danışman 1 talebine onay', { status: 409, code: 'ADVISOR_HAS_GROUPS' }, r)
  // temizlik: danışmanın bekleyen talebini kapat (yönetici panelinde bekleyen talep kalmasın)
  await api('POST', `/api/admin/data-deletion-requests/${talepD}/process`, { token: adminToken, body: { approve: false, note: 'Dinamik test temizliği' } })

  // ================================================================ NFR-02 / NFR-01 (gözlem)
  console.log('— NFR-01 / NFR-02 Gözlem')
  kaydet('TC-89', 'NFR-02', 'DS', 'API HTTPS üzerinden yanıt verir', BASE,
    { status: 200, kosul: () => BASE.startsWith('https://'), kosulAciklama: 'https bağlantısı' }, saglik)
  const sureler = results.map((x) => x.ms).filter((x) => x > 0)
  const ort = Math.round(sureler.reduce((a, b) => a + b, 0) / sureler.length)
  const enUzun = Math.max(...sureler)
  kaydet('TC-90', 'NFR-01', 'SDA', 'Test boyunca ortalama yanıt süresi 3 sn altında', `${sureler.length} istek`,
    { status: 200, kosul: () => ort < 3000, kosulAciklama: 'ortalama < 3000 ms', gercekAciklama: () => `ortalama ${ort} ms, en uzun ${enUzun} ms` }, { status: 200, ms: 0 })

  // ------------------------------------------------------------------ özet ve dosyalar
  const gecen = results.filter((x) => x.sonuc === 'GEÇTİ').length
  const kalan = results.length - gecen
  console.log(`\nToplam ${results.length} test  ·  \x1b[32m${gecen} geçti\x1b[0m  ·  ${kalan ? '\x1b[31m' : ''}${kalan} kaldı\x1b[0m`)

  const klasor = join(dirname(fileURLToPath(import.meta.url)), 'sonuclar')
  mkdirSync(klasor, { recursive: true })
  const ozet = {
    calistirma: RUN, hedef: BASE, baslangic: started.toISOString(), bitis: new Date().toISOString(),
    node: process.version, toplam: results.length, gecen, kalan, testler: results,
  }
  writeFileSync(join(klasor, `sonuc-${RUN}.json`), JSON.stringify(ozet, null, 2))
  const md = [
    `# Dinamik test sonuçları – ${RUN}`, '',
    `Hedef: ${BASE} · Toplam: ${results.length} · Geçti: ${gecen} · Kaldı: ${kalan}`, '',
    '| ID | Gereksinim | Teknik | Test | Girdi | Beklenen | Gerçekleşen | Sonuç |', '|---|---|---|---|---|---|---|---|',
    ...results.map((x) => `| ${x.id} | ${x.gereksinim} | ${x.teknik} | ${x.baslik} | ${x.girdi} | ${x.beklenen} | ${x.gercek} | ${x.sonuc} |`),
  ].join('\n')
  writeFileSync(join(klasor, `sonuc-${RUN}.md`), md)
  console.log(`Sonuç dosyaları: tests/dinamik/sonuclar/sonuc-${RUN}.json ve .md\n`)
  process.exit(kalan ? 1 : 0)
}

main().catch((e) => {
  console.error('\nBetik beklenmedik şekilde durdu:', e.message)
  process.exit(2)
})
