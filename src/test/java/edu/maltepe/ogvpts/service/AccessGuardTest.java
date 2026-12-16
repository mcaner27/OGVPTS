package edu.maltepe.ogvpts.service;

import edu.maltepe.ogvpts.common.ApiException;
import edu.maltepe.ogvpts.model.GroupMember;
import edu.maltepe.ogvpts.model.ProjectGroup;
import edu.maltepe.ogvpts.model.User;
import edu.maltepe.ogvpts.model.enums.UserRole;
import edu.maltepe.ogvpts.repository.GroupMemberRepository;
import edu.maltepe.ogvpts.security.CurrentUser;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * FR-16 ve NFR-02 (rol bazlı yetkilendirme) için yetki senaryoları.
 * Veritabanı gerekmez: grup üyelikleri Mockito ile taklit edilir.
 *
 * Senaryo düzeni (her rol için):
 *   Grup A: öğrenci Ali (id 10) üye, danışman Ayşe (id 2) sorumlu
 *   Grup B: öğrenci Can (id 11) üye, danışman Emre (id 3) sorumlu
 *   Yönetici (id 1), grubu olmayan öğrenci Elif (id 12)
 */
class AccessGuardTest {

    private final CurrentUser ali = new CurrentUser(10, UserRole.OGRENCI, "Ali");
    private final CurrentUser can = new CurrentUser(11, UserRole.OGRENCI, "Can");
    private final CurrentUser elif = new CurrentUser(12, UserRole.OGRENCI, "Elif");
    private final CurrentUser ayse = new CurrentUser(2, UserRole.DANISMAN, "Ayşe");
    private final CurrentUser emre = new CurrentUser(3, UserRole.DANISMAN, "Emre");
    private final CurrentUser admin = new CurrentUser(1, UserRole.YONETICI, "Yönetici");

    private ProjectGroup groupA;
    private ProjectGroup groupB;
    private AccessGuard guard;

    @BeforeEach
    void setUp() {
        groupA = group(100, user(2, UserRole.DANISMAN));
        groupB = group(200, user(3, UserRole.DANISMAN));

        GroupMemberRepository members = mock(GroupMemberRepository.class);
        when(members.findByUser(anyInt())).thenReturn(Optional.empty());
        when(members.findByUser(10)).thenReturn(Optional.of(new GroupMember(groupA, user(10, UserRole.OGRENCI))));
        when(members.findByUser(11)).thenReturn(Optional.of(new GroupMember(groupB, user(11, UserRole.OGRENCI))));
        guard = new AccessGuard(members);
    }

    @Nested
    @DisplayName("Öğrenci")
    class Student {

        @Test
        void kendiGrubununKayitlariniGorurVeDuzenler() {
            assertDoesNotThrow(() -> guard.requireCanView(groupA, ali));
            assertDoesNotThrow(() -> guard.requireMember(groupA, ali));
            assertEquals(groupA, guard.requireOwnGroup(ali));
        }

        @Test
        void baskaGrubunKayitlarinaErisemez() {
            assertForbidden(() -> guard.requireCanView(groupB, ali));
            assertForbidden(() -> guard.requireMember(groupB, ali));
        }

        @Test
        void danismanIslemiYapamaz() {
            assertForbidden(() -> guard.requireGroupAdvisor(groupA, ali));
            assertForbidden(() -> guard.requireAdvisor(ali));
        }

        @Test
        void grubuYoksaAnlasilirHataAlir() {
            ApiException e = assertThrows(ApiException.class, () -> guard.requireOwnGroup(elif));
            assertEquals(HttpStatus.CONFLICT, e.getStatus());
            assertEquals("NO_GROUP", e.getCode());
        }
    }

    @Nested
    @DisplayName("Danışman")
    class Advisor {

        @Test
        void sorumluOlduguGrubuGorurVeYonetir() {
            assertDoesNotThrow(() -> guard.requireCanView(groupA, ayse));
            assertDoesNotThrow(() -> guard.requireGroupAdvisor(groupA, ayse));
        }

        @Test
        void baskaDanismaninGrubunaErisemez() {
            assertForbidden(() -> guard.requireCanView(groupA, emre));
            assertForbidden(() -> guard.requireGroupAdvisor(groupA, emre));
        }

        @Test
        void ogrenciIslemiYapamaz() {
            assertForbidden(() -> guard.requireMember(groupA, ayse));
            assertForbidden(() -> guard.requireStudent(ayse));
            assertForbidden(() -> guard.requireOwnGroup(ayse));
        }

        @Test
        void danismaniOlmayanGrubuYonetemez() {
            ProjectGroup orphan = group(300, null);
            assertForbidden(() -> guard.requireGroupAdvisor(orphan, ayse));
            assertFalse(guard.isGroupAdvisor(orphan, ayse));
        }
    }

    @Nested
    @DisplayName("Yönetici")
    class Admin {

        @Test
        void tumGruplariGoruntuleyebilir() {
            assertDoesNotThrow(() -> guard.requireCanView(groupA, admin));
            assertDoesNotThrow(() -> guard.requireCanView(groupB, admin));
        }

        @Test
        void ogrenciVeDanismanAdinaIslemYapamaz() {
            assertForbidden(() -> guard.requireMember(groupA, admin));
            assertForbidden(() -> guard.requireGroupAdvisor(groupA, admin));
        }
    }

    @Test
    void uyelikVeDanismanlikKontrolleriTutarli() {
        assertTrue(guard.isMember(groupA, ali));
        assertFalse(guard.isMember(groupA, can));
        assertTrue(guard.isGroupAdvisor(groupB, emre));
        assertFalse(guard.isGroupAdvisor(groupB, ayse));
    }

    // ---------------------------------------------------------------- yardımcılar

    private static void assertForbidden(org.junit.jupiter.api.function.Executable action) {
        ApiException e = assertThrows(ApiException.class, action);
        assertEquals(HttpStatus.FORBIDDEN, e.getStatus());
    }

    private static User user(int id, UserRole role) {
        User u = new User();
        u.setId(id);
        u.setRole(role);
        u.setFullName("Kullanıcı " + id);
        return u;
    }

    private static ProjectGroup group(int id, User advisor) {
        ProjectGroup g = new ProjectGroup();
        g.setId(id);
        g.setName("Grup " + id);
        g.setAdvisor(advisor);
        return g;
    }
}
