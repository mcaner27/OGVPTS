package edu.maltepe.ogvpts.service;

import edu.maltepe.ogvpts.common.ApiException;
import edu.maltepe.ogvpts.dto.AuthDtos.ChangePasswordRequest;
import edu.maltepe.ogvpts.dto.AuthDtos.LoginRequest;
import edu.maltepe.ogvpts.dto.AuthDtos.LoginResponse;
import edu.maltepe.ogvpts.dto.AuthDtos.MeResponse;
import edu.maltepe.ogvpts.dto.AuthDtos.RegisterRequest;
import edu.maltepe.ogvpts.dto.AuthDtos.RegistrationInfo;
import edu.maltepe.ogvpts.model.ProjectGroup;
import edu.maltepe.ogvpts.model.User;
import edu.maltepe.ogvpts.model.enums.UserRole;
import edu.maltepe.ogvpts.repository.GroupMemberRepository;
import edu.maltepe.ogvpts.repository.UserRepository;
import edu.maltepe.ogvpts.security.CurrentUser;
import edu.maltepe.ogvpts.security.TokenService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/** FR-01: giriş, profil ve şifre değiştirme. */
@Service
public class AuthService {

    private final UserRepository users;
    private final GroupMemberRepository groupMembers;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokenService;

    /** Kayıt olunabilecek e-posta alan adları (ör. st.maltepe.edu.tr). Boşsa her alan adı kabul edilir. */
    private final List<String> allowedDomains;
    private final boolean registrationEnabled;

    public AuthService(UserRepository users, GroupMemberRepository groupMembers,
                       PasswordEncoder passwordEncoder, TokenService tokenService,
                       @Value("${ogvpts.registration.enabled:true}") boolean registrationEnabled,
                       @Value("${ogvpts.registration.allowed-domains:}") String allowedDomains) {
        this.users = users;
        this.groupMembers = groupMembers;
        this.passwordEncoder = passwordEncoder;
        this.tokenService = tokenService;
        this.registrationEnabled = registrationEnabled;
        // "st.maltepe.edu.tr, maltepe.edu.tr" → ["st.maltepe.edu.tr", "maltepe.edu.tr"]
        this.allowedDomains = Arrays.stream(allowedDomains.split(","))
                .map(d -> d.trim().toLowerCase(Locale.ROOT))
                .filter(d -> !d.isEmpty())
                .toList();
    }

    /**
     * Öğrenci kaydı (FR-01). Kurallar:
     * - Yalnızca izin verilen okul alan adlarından e-posta kabul edilir.
     * - Aynı e-postayla ikinci hesap açılamaz.
     * - Rol her zaman ÖĞRENCİ'dir; danışman/yönetici hesaplarını yönetici açar.
     * Başarılı kayıttan sonra kullanıcıya doğrudan token verilir, yani ayrıca giriş yapması gerekmez.
     */
    @Transactional
    public LoginResponse register(RegisterRequest req) {
        if (!registrationEnabled) {
            throw ApiException.forbidden("Kayıt şu an kapalı. Hesap açmak için bölüm sekreterliğine başvurun.");
        }
        String email = req.email().trim().toLowerCase(Locale.ROOT);
        String domain = email.substring(email.indexOf('@') + 1);
        if (!allowedDomains.isEmpty() && !allowedDomains.contains(domain)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "EMAIL_DOMAIN",
                    "Yalnızca okul e-postasıyla kayıt olunabilir (" + String.join(", ", allowedDomains.stream().map(d -> "@" + d).toList()) + ").");
        }
        if (users.findByEmail(email).isPresent()) {
            throw ApiException.conflict("EMAIL_EXISTS", "Bu e-posta adresiyle zaten bir hesap var. Giriş yapmayı deneyin.");
        }
        User user = new User();
        user.setFullName(req.fullName().trim());
        user.setEmail(email);
        user.setRole(UserRole.OGRENCI);
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        users.saveAndFlush(user);
        return new LoginResponse(tokenService.issue(user), tokenService.getExpirationHours(), toMe(user));
    }

    /** Arayüzün kayıt ekranında "hangi e-postalar kabul ediliyor" bilgisini göstermesi için. */
    public RegistrationInfo registrationInfo() {
        return new RegistrationInfo(registrationEnabled, allowedDomains);
    }

    @Transactional(readOnly = true)
    public LoginResponse login(LoginRequest req) {
        // Güvenlik notu: e-posta mı şifre mi yanlış, ayırt etmeden aynı mesajı veriyoruz.
        User user = users.findByEmail(req.email().trim())
                .filter(u -> passwordEncoder.matches(req.password(), u.getPasswordHash()))
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "BAD_CREDENTIALS",
                        "E-posta veya şifre hatalı."));
        return new LoginResponse(tokenService.issue(user), tokenService.getExpirationHours(), toMe(user));
    }

    @Transactional(readOnly = true)
    public MeResponse me(CurrentUser cu) {
        return toMe(users.findById(cu.id()).orElseThrow(() -> ApiException.notFound("Kullanıcı")));
    }

    @Transactional
    public void changePassword(CurrentUser cu, ChangePasswordRequest req) {
        User user = users.findById(cu.id()).orElseThrow(() -> ApiException.notFound("Kullanıcı"));
        if (!passwordEncoder.matches(req.currentPassword(), user.getPasswordHash())) {
            throw ApiException.badRequest("Mevcut şifre hatalı.");
        }
        user.setPasswordHash(passwordEncoder.encode(req.newPassword()));
    }

    private MeResponse toMe(User u) {
        ProjectGroup group = groupMembers.findByUser(u.getId()).map(gm -> gm.getGroup()).orElse(null);
        return new MeResponse(u.getId(), u.getFullName(), u.getEmail(), u.getRole(),
                group == null ? null : group.getId(),
                group == null ? null : group.getName(),
                group == null || group.getAdvisor() == null ? null : group.getAdvisor().getFullName());
    }
}
