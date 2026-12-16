package edu.maltepe.ogvpts.service;

import edu.maltepe.ogvpts.common.ApiException;
import edu.maltepe.ogvpts.dto.PrivacyDtos.DeletionRequestResponse;
import edu.maltepe.ogvpts.dto.PrivacyDtos.ProcessDeletionRequest;
import edu.maltepe.ogvpts.model.DataDeletionRequest;
import edu.maltepe.ogvpts.model.User;
import edu.maltepe.ogvpts.model.enums.DeletionRequestStatus;
import edu.maltepe.ogvpts.model.enums.UserRole;
import edu.maltepe.ogvpts.repository.DataDeletionRequestRepository;
import edu.maltepe.ogvpts.repository.GroupMemberRepository;
import edu.maltepe.ogvpts.repository.NotificationRepository;
import edu.maltepe.ogvpts.repository.ProjectGroupRepository;
import edu.maltepe.ogvpts.repository.UserRepository;
import edu.maltepe.ogvpts.security.CurrentUser;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * NFR-03 KVKK: kişisel veri silme talepleri.
 *
 * Akış: kullanıcı talep eder → talep kaydedilir ve yöneticilere bildirim gider →
 * yönetici "onayla" derse kullanıcı ANONİMLEŞTİRİLİR, "reddet" derse gerekçesiyle kapatılır.
 *
 * Neden silme değil anonimleştirme? Görüşme, teslim ve geri bildirim kayıtları grubun diğer
 * öğrencisine ve danışmana da aittir; bunları silmek başkalarının kayıtlarını bozar. Bu yüzden
 * kişiyi tanımlayan bilgiler (ad, e-posta, şifre, bildirimler, grup üyeliği) kaldırılır;
 * kayıtlar "Silinmiş kullanıcı #id" adıyla kalır ve artık kimseyle ilişkilendirilemez.
 */
@Service
public class PrivacyService {

    private final UserRepository users;
    private final NotificationService notifications;
    private final DataDeletionRequestRepository requests;
    private final GroupMemberRepository groupMembers;
    private final ProjectGroupRepository groups;
    private final NotificationRepository notificationRepository;
    private final PasswordEncoder passwordEncoder;

    public PrivacyService(UserRepository users, NotificationService notifications,
                          DataDeletionRequestRepository requests, GroupMemberRepository groupMembers,
                          ProjectGroupRepository groups, NotificationRepository notificationRepository,
                          PasswordEncoder passwordEncoder) {
        this.users = users;
        this.notifications = notifications;
        this.requests = requests;
        this.groupMembers = groupMembers;
        this.groups = groups;
        this.notificationRepository = notificationRepository;
        this.passwordEncoder = passwordEncoder;
    }

    /** Kullanıcı talep eder; bekleyen bir talebi varsa ikincisi açılmaz. */
    @Transactional
    public DeletionRequestResponse requestDataDeletion(CurrentUser cu) {
        User me = users.findById(cu.id()).orElseThrow(() -> ApiException.notFound("Kullanıcı"));
        if (requests.existsByUserAndStatus(me.getId(), DeletionRequestStatus.BEKLEMEDE)) {
            throw ApiException.conflict("DELETION_PENDING", "Zaten değerlendirilmeyi bekleyen bir talebiniz var.");
        }
        DataDeletionRequest r = new DataDeletionRequest();
        r.setUser(me);
        r.setStatus(DeletionRequestStatus.BEKLEMEDE);
        requests.saveAndFlush(r);

        String msg = "KVKK veri silme talebi: " + me.getFullName() + " (" + me.getEmail() + ")";
        for (User admin : users.findByRole(UserRole.YONETICI)) {
            notifications.notify(admin, "KVKK", msg);
        }
        notifications.notify(me, "KVKK", "Veri silme talebiniz yöneticiye iletildi.");
        return toResponse(r);
    }

    /** Kullanıcının en son talebi (KVKK sayfasında durumunu göstermek için). */
    @Transactional(readOnly = true)
    public Optional<DeletionRequestResponse> myLatest(CurrentUser cu) {
        return requests.findByUser(cu.id()).stream().findFirst().map(this::toResponse);
    }

    /** Yönetici listesi: bekleyenler en üstte, sonra en yeniler. */
    @Transactional(readOnly = true)
    public List<DeletionRequestResponse> listForAdmin() {
        return requests.findAllWithUsers().stream()
                .sorted(Comparator.comparing((DataDeletionRequest r) -> r.getStatus() != DeletionRequestStatus.BEKLEMEDE)
                        .thenComparing(DataDeletionRequest::getRequestedAt, Comparator.reverseOrder()))
                .map(this::toResponse)
                .toList();
    }

    /** Yönetici kararı: onay → anonimleştirme, ret → gerekçeyle kapatma. */
    @Transactional
    public DeletionRequestResponse process(CurrentUser admin, Integer requestId, ProcessDeletionRequest req) {
        DataDeletionRequest r = requests.findById(requestId).orElseThrow(() -> ApiException.notFound("Talep"));
        if (r.getStatus() != DeletionRequestStatus.BEKLEMEDE) {
            throw ApiException.conflict("INVALID_STATUS", "Bu talep zaten işlenmiş.");
        }
        User target = r.getUser();
        String note = req.note() == null || req.note().isBlank() ? null : req.note().trim();

        if (Boolean.TRUE.equals(req.approve())) {
            if (target.getRole() == UserRole.DANISMAN && groups.countByAdvisor(target.getId()) > 0) {
                throw ApiException.conflict("ADVISOR_HAS_GROUPS",
                        "Bu danışmanın sorumlu olduğu gruplar var. Önce grupları başka bir danışmana atayın.");
            }
            if (target.getRole() == UserRole.YONETICI && users.findByRole(UserRole.YONETICI).size() <= 1) {
                throw ApiException.conflict("LAST_ADMIN", "Sistemdeki son yönetici hesabı anonimleştirilemez.");
            }
            anonymize(target);
            r.setStatus(DeletionRequestStatus.TAMAMLANDI);
        } else {
            r.setStatus(DeletionRequestStatus.REDDEDILDI);
            notifications.notify(target, "KVKK", "Veri silme talebiniz reddedildi."
                    + (note == null ? "" : " Gerekçe: " + note));
        }
        r.setAdminNote(note);
        r.setProcessedAt(LocalDateTime.now());
        r.setProcessedBy(users.getReferenceById(admin.id()));
        requests.flush();
        return toResponse(r);
    }

    /**
     * Kişiyi tanımlayan verileri kaldırır. Hesap artık giriş yapamaz:
     * e-posta benzersiz ve sahte bir adrese, şifre kimsenin bilmediği rastgele bir değere çevrilir.
     */
    private void anonymize(User u) {
        Integer id = u.getId();
        groupMembers.findByUser(id).ifPresent(gm -> {
            groupMembers.delete(gm);
            groupMembers.flush();
        });
        notificationRepository.deleteByUser(id);
        u.setFullName("Silinmiş kullanıcı #" + id);
        u.setEmail("silinmis-" + id + "@anonim.ogvpts");
        u.setPasswordHash(passwordEncoder.encode(UUID.randomUUID().toString()));
        users.flush();
    }

    private DeletionRequestResponse toResponse(DataDeletionRequest r) {
        User u = r.getUser();
        return new DeletionRequestResponse(r.getId(), u.getId(), u.getFullName(), u.getEmail(), u.getRole(),
                r.getStatus(), r.getRequestedAt(), r.getProcessedAt(),
                r.getProcessedBy() == null ? null : r.getProcessedBy().getFullName(), r.getAdminNote());
    }
}
