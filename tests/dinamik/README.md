# Dinamik (kara kutu) sistem testleri

`dinamik-testler.mjs`, çalışan uygulamaya gerçek HTTP istekleri göndererek **92 test durumunu** otomatik koşturur. Gereksinimler: FR-01…FR-16, BR-01…BR-04, NFR-01/02/03.

Testler şu ISTQB tekniklerine göre tasarlandı:

| Kısaltma | Teknik | Örnek |
|---|---|---|
| DS | Denklik sınıfları | Geçerli/yanlış şifre, izin verilen/verilmeyen dosya türü |
| SDA | Sınır değer analizi | Şifre 7/8/72/73 karakter, grup 1/2/3 üye, dosya 20 MB / 20 MB + 1 bayt, müsaitlik 9/10/240/241 dk |
| KT | Karar tablosu | Rol × kayıt sahipliği → erişim (FR-16) |
| DG | Durum geçişi | Randevu, görev teslimi ve KVKK talebi durum makineleri; geçersiz geçişler |

## Çalıştırma

Backend açıkken proje klasöründe:

```
node tests/dinamik/dinamik-testler.mjs                         # https://localhost:8443
node tests/dinamik/dinamik-testler.mjs http://localhost:8080   # HTTP profiliyle
```

- Ek paket gerekmez; Node.js 18+ yeterli.
- Backend `demo` profiliyle açık olmalı, çünkü betik `yonetici@ogvpts.test` hesabıyla giriş yapar.
- Her çalıştırma, e-postasında çalıştırma numarası bulunan yeni test kullanıcıları açar. Bu yüzden betik tekrar tekrar çalıştırılabilir ve demo verisini bozmaz.
- Sonuçlar `tests/dinamik/sonuclar/` klasörüne yazılır: `sonuc-<tarih>.json` ve `sonuc-<tarih>.md`.
- Bütün testler geçerse betik 0 koduyla çıkar, en az biri kalırsa 1 koduyla.

**Otomatik koşturulmayan durumlar** (zaman gerektirdikleri için elle test edilir):
- FR-04: görüşme notu, başlangıç saati geçmiş görüşmeye girilir.
- FR-14: son tarihten sonra yapılan teslimin "geç" işaretlenmesi.
- FR-08: zamanlanmış hatırlatmalar.
