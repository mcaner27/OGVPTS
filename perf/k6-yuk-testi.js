/**
 * NFR-01 Performans testi: 100 eşzamanlı kullanıcıda ortalama yanıt süresi 3 saniyenin altında olmalı.
 *
 * Araç: k6 (https://k6.io) — Windows: winget install k6 --source winget
 * Çalıştırma (backend demo profiliyle açıkken):
 *   k6 run perf/k6-yuk-testi.js
 *   k6 run -e BASE_URL=https://localhost:8443 --insecure-skip-tls-verify perf/k6-yuk-testi.js
 *
 * Senaryo: her sanal kullanıcı giriş yapar, sonra öğrencinin panelde açtığı sayfaların API'lerini
 * (bildirimler, proje, randevular, görevler) sırayla çağırır. 30 sn'de 100 kullanıcıya çıkar,
 * 1 dk 100 kullanıcıda kalır, 10 sn'de iner.
 * Eşikler NFR-01'i doğrudan kontrol eder; eşik aşılırsa k6 "✗" gösterir ve hata koduyla çıkar.
 */
import http from 'k6/http'
import { check, sleep } from 'k6'

const BASE = __ENV.BASE_URL || 'http://localhost:8080'
// Randevu ve görev sayfaları öğrenci ve danışmana açık (yönetici bu uç noktalarda 403 alır)
const USERS = ['ali.demir@ogvpts.test', 'zeynep.celik@ogvpts.test', 'ayse.yildiz@ogvpts.test']

export const options = {
  stages: [
    { duration: '30s', target: 100 },
    { duration: '1m', target: 100 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['avg<3000', 'p(95)<3000'], // NFR-01: ortalama ve %95'lik dilim 3 sn altında
    http_req_failed: ['rate<0.01'],                // isteklerin %1'inden azı hata verebilir
  },
}

export default function () {
  const email = USERS[__VU % USERS.length]
  const login = http.post(`${BASE}/api/auth/login`, JSON.stringify({ email, password: 'Demo1234!' }), {
    headers: { 'Content-Type': 'application/json' },
    tags: { name: 'giris' },
  })
  check(login, { 'giriş 200': (r) => r.status === 200 })
  if (login.status !== 200) {
    return
  }
  const auth = { headers: { Authorization: `Bearer ${login.json('token')}` } }

  for (let i = 0; i < 5; i++) {
    const pages = http.batch([
      ['GET', `${BASE}/api/auth/me`, null, { ...auth, tags: { name: 'me' } }],
      ['GET', `${BASE}/api/notifications/unread-count`, null, { ...auth, tags: { name: 'bildirim' } }],
      ['GET', `${BASE}/api/meetings`, null, { ...auth, tags: { name: 'randevular' } }],
      ['GET', `${BASE}/api/tasks`, null, { ...auth, tags: { name: 'gorevler' } }],
    ])
    pages.forEach((r) => check(r, { 'sayfa 2xx': (x) => x.status >= 200 && x.status < 300 }))
    sleep(1 + Math.random() * 2) // kullanıcı sayfayı okuyor
  }
}
