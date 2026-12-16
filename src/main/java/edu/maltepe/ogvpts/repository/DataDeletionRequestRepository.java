package edu.maltepe.ogvpts.repository;

import edu.maltepe.ogvpts.model.DataDeletionRequest;
import edu.maltepe.ogvpts.model.enums.DeletionRequestStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface DataDeletionRequestRepository extends JpaRepository<DataDeletionRequest, Integer> {

    /** Tüm talepler, en yeni üstte (bekleyenleri öne almayı servis yapar). */
    @Query("select r from DataDeletionRequest r join fetch r.user left join fetch r.processedBy "
            + "order by r.requestedAt desc, r.id desc")
    List<DataDeletionRequest> findAllWithUsers();

    /** Kullanıcının talepleri, en yeni üstte (KVKK sayfasında son talebin durumunu göstermek için). */
    @Query("select r from DataDeletionRequest r where r.user.id = :userId order by r.requestedAt desc, r.id desc")
    List<DataDeletionRequest> findByUser(@Param("userId") Integer userId);

    @Query("select case when count(r) > 0 then true else false end from DataDeletionRequest r "
            + "where r.user.id = :userId and r.status = :status")
    boolean existsByUserAndStatus(@Param("userId") Integer userId, @Param("status") DeletionRequestStatus status);
}
