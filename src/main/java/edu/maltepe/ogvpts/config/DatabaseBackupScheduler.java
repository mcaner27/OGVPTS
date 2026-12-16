package edu.maltepe.ogvpts.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.ZoneId;

/**
 * NFR-06: günlük otomatik veritabanı yedeği.
 *
 * Her gece (varsayılan 02:00, İstanbul saati) SQL Server'a BACKUP DATABASE komutu gönderilir.
 * Dosya adı haftanın gününe göredir (OGVPTS_1.bak = Pazartesi … OGVPTS_7.bak = Pazar);
 * böylece son 7 günün yedeği tutulur ve disk dolmaz (WITH INIT eski haftanın dosyasının üzerine yazar).
 *
 * Gereksinimler:
 * - Uygulama kullanıcısına yedek alma yetkisi: db/002_eksik_gereksinimler.sql (db_backupoperator rolü).
 * - ogvpts.backup.directory boşsa SQL Server'ın varsayılan yedek klasörü kullanılır
 *   (ör. C:\Program Files\Microsoft SQL Server\MSSQL17.MSSQLSERVER\MSSQL\Backup).
 *   Başka bir klasör verilirse SQL Server hizmet hesabının oraya yazma izni olmalıdır.
 * - Geri yükleme adımları: docs/kurulum.md → "Yedekleme ve geri yükleme".
 */
@Component
public class DatabaseBackupScheduler {

    private static final Logger log = LoggerFactory.getLogger(DatabaseBackupScheduler.class);
    private static final ZoneId ZONE = ZoneId.of("Europe/Istanbul");

    private final JdbcTemplate jdbc;
    private final boolean enabled;
    private final String directory;

    public DatabaseBackupScheduler(JdbcTemplate jdbc,
                                   @Value("${ogvpts.backup.enabled:true}") boolean enabled,
                                   @Value("${ogvpts.backup.directory:}") String directory) {
        this.jdbc = jdbc;
        this.enabled = enabled;
        this.directory = directory == null ? "" : directory.trim();
    }

    @Scheduled(cron = "${ogvpts.backup.cron:0 0 2 * * *}", zone = "Europe/Istanbul")
    public void nightly() {
        if (!enabled) {
            return;
        }
        try {
            backupNow();
        } catch (RuntimeException e) {
            log.error("Günlük yedek alınamadı (NFR-06). Yetki için db/002 göç betiğini çalıştırdığınızdan emin olun. Ayrıntı: {}",
                    e.getMessage());
        }
    }

    /** Yedeği hemen alır ve oluşturulan dosyanın adını döner (yönetici "Şimdi yedekle" ile de çağırır). */
    public String backupNow() {
        String db = jdbc.queryForObject("SELECT DB_NAME()", String.class);
        String fileName = db + "_" + LocalDate.now(ZONE).getDayOfWeek().getValue() + ".bak";
        String target = directory.isEmpty() ? fileName
                : directory + (directory.endsWith("\\") || directory.endsWith("/") ? "" : "\\") + fileName;
        // Veritabanı adı tanımlayıcı olduğu için parametre olamaz; köşeli parantez kaçışıyla güvenli hale getirilir.
        // Dosya yolu ise parametre olarak gönderilir. BACKUP bir işlem (transaction) içinde çalışamaz;
        // JdbcTemplate burada otomatik commit modunda çalışır.
        jdbc.update("BACKUP DATABASE [" + db.replace("]", "]]") + "] TO DISK = ? WITH INIT, CHECKSUM, NAME = ?",
                target, db + " günlük yedek");
        log.info("Veritabanı yedeği alındı: {}", target);
        return target;
    }
}
