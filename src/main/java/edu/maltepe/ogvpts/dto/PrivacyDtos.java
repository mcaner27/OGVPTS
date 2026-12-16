package edu.maltepe.ogvpts.dto;

import edu.maltepe.ogvpts.model.enums.DeletionRequestStatus;
import edu.maltepe.ogvpts.model.enums.UserRole;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;

/** NFR-03 KVKK veri silme talepleri. */
public final class PrivacyDtos {

    private PrivacyDtos() {
    }

    public record DeletionRequestResponse(Integer id, Integer userId, String userName, String userEmail, UserRole userRole,
                                          DeletionRequestStatus status, LocalDateTime requestedAt,
                                          LocalDateTime processedAt, String processedByName, String adminNote) {
    }

    /**
     * Yöneticinin kararı: approve=true → kullanıcı anonimleştirilir (talep "tamamlandı"),
     * approve=false → talep reddedilir (gerekçe yazılması önerilir).
     */
    public record ProcessDeletionRequest(@NotNull(message = "Karar seçilmelidir.") Boolean approve,
                                         @Size(max = 500, message = "Not en fazla 500 karakter olabilir.") String note) {
    }
}
