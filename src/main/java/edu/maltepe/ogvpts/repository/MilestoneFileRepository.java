package edu.maltepe.ogvpts.repository;

import edu.maltepe.ogvpts.model.MilestoneFile;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface MilestoneFileRepository extends JpaRepository<MilestoneFile, Integer> {

    /** Projenin tüm aşamalarındaki dosyalar (en yeni üstte); proje ayrıntısında aşamalara dağıtılır. */
    @Query("select f from MilestoneFile f join fetch f.uploadedBy join fetch f.milestone m "
            + "where m.project.id = :projectId order by f.uploadedAt desc, f.id desc")
    List<MilestoneFile> findByProject(@Param("projectId") Integer projectId);
}
