-- OGVPTS – Göç betiği 002: eksik gereksinimler
-- FR-06  : aşamaya dosya ekleme            → milestone_files
-- NFR-03 : KVKK veri silme taleplerinin işlenmesi → data_deletion_requests
-- NFR-06 : günlük yedek için uygulama kullanıcısına yedek alma yetkisi
--
-- Kullanım: SSMS'te New Query → bu dosyanın tamamını yapıştır → F5.
-- Mevcut tablolara ve verilere dokunmaz; birden fazla çalıştırılırsa hata vermez.

USE OGVPTS;
GO

-- ---------- FR-06: Aşama dosyaları ----------
IF OBJECT_ID('dbo.milestone_files', 'U') IS NULL
BEGIN
    CREATE TABLE milestone_files (
        id           INT IDENTITY(1,1) PRIMARY KEY,
        milestone_id INT NOT NULL REFERENCES project_milestones(id) ON DELETE CASCADE,
        uploaded_by  INT NOT NULL REFERENCES users(id),
        file_name    NVARCHAR(255) NOT NULL,
        file_path    NVARCHAR(500) NOT NULL,
        file_size_kb INT NOT NULL CONSTRAINT ck_milestone_file_size CHECK (file_size_kb <= 20480),  -- FR-06: en fazla 20 MB
        uploaded_at  DATETIME2 NOT NULL DEFAULT SYSDATETIME()
    );
END
GO

-- ---------- NFR-03: KVKK veri silme talepleri ----------
IF OBJECT_ID('dbo.data_deletion_requests', 'U') IS NULL
BEGIN
    CREATE TABLE data_deletion_requests (
        id           INT IDENTITY(1,1) PRIMARY KEY,
        user_id      INT NOT NULL REFERENCES users(id),
        status       NVARCHAR(20) NOT NULL DEFAULT 'beklemede'
                     CONSTRAINT ck_ddr_status CHECK (status IN ('beklemede','tamamlandi','reddedildi')),
        requested_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        processed_at DATETIME2 NULL,
        processed_by INT NULL REFERENCES users(id),
        admin_note   NVARCHAR(500) NULL
    );
    -- Bir kullanıcının aynı anda yalnızca bir bekleyen talebi olabilir
    CREATE UNIQUE INDEX uq_ddr_pending ON data_deletion_requests(user_id) WHERE status = 'beklemede';
END
GO

-- ---------- NFR-06: Yedek alma yetkisi ----------
-- Uygulama her gece BACKUP DATABASE çalıştırır; bunun için db_backupoperator rolü gerekir.
IF DATABASE_PRINCIPAL_ID('ogvpts_app') IS NOT NULL
    ALTER ROLE db_backupoperator ADD MEMBER ogvpts_app;
GO

SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME;
GO
