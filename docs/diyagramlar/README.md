# Tasarım diyagramları

`OGVPTS_Diyagramlar.drawio` dosyası [draw.io](https://app.diagrams.net) ile açılır. İçindeki sayfalar:

1. High Level Diagram
2. Context Diagram
3. Use Case Diagram
4. Randevu State Diagram
5. ERD

## Değişiklik geçmişi

| Sürüm | Tarih | Değişiklik |
|---|---|---|
| Sprint 2 | 2026-10 | İlk sürüm |
| REV-01 düzeltmesi | 18.12.2026 | Informal review bulgusu [OGVPTS-76](https://mcaner27.atlassian.net/browse/OGVPTS-76) giderildi: danışman eşleştirmesi ve proje sahipliği "öğrenci" yerine **proje grubu** düzeyine taşındı (FR-12 ile tutarlı). |

**REV-01 düzeltmesinin ayrıntıları**

- **Use Case:** "FR-10 Öğrenci–Danışman Eşleştir" → "FR-10 Grup–Danışman Eşleştir". Öğrenci aktörüne "FR-12 Proje Grubu Oluştur" eklendi.
- **ERD:**
  - `DANISMAN_ATAMASI` kaldırıldı. Yerine `PROJE_GRUBU (id, ad, danisman_id, olusturma_tarihi)` ve `GRUP_UYESI (grup_id, ogrenci_id)` geldi. `ogrenci_id` tekildir, yani bir öğrenci yalnızca tek grupta olabilir.
  - `PROJE.ogrenci_id` → `PROJE.grup_id` (tekil, her grubun bir projesi olur).
  - `RANDEVU.ogrenci_id` → `RANDEVU.grup_id` + `talep_eden_id`.
- **Gereksinim metinleri (Jira):** FR-10 (OGVPTS-15), FR-07 (OGVPTS-12) ve BR-01 (OGVPTS-23) "proje grubu" düzeyinde yeniden yazıldı.

ERD artık uygulanan şemayla (`ogvpts_schema_sqlserver.sql`) eşleşiyor:

| ERD | Şema |
|---|---|
| `PROJE_GRUBU` | `project_groups` |
| `GRUP_UYESI` | `group_members` |
| `PROJE.grup_id` | `projects.group_id` |
