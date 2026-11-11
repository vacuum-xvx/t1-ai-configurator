package com.example.backend.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.example.backend.entity.Gpu;

public interface GpuRepository extends JpaRepository<Gpu, Long> {
    Optional<Gpu> findByName(String name);
    Optional<Gpu> findByNameIgnoreCase(String name);

    @Query("""
        SELECT g FROM Gpu g
        WHERE (:search IS NULL OR :search = ''
            OR LOWER(g.name) LIKE LOWER(CONCAT('%', :search, '%')))
        AND (:minVramGb IS NULL OR g.vramGb >= :minVramGb)
        AND (:maxVramGb IS NULL OR g.vramGb <= :maxVramGb)
        """)
    List<Gpu> search(
            @Param("search") String search,
            @Param("minVramGb") Integer minVramGb,
            @Param("maxVramGb") Integer maxVramGb
    );
}
