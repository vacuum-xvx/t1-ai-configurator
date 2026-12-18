package com.example.backend.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.example.backend.entity.ConfigurationType;
import com.example.backend.entity.GpuConfiguration;

public interface GpuConfigurationRepository
        extends JpaRepository<GpuConfiguration, Long> {

    @EntityGraph(attributePaths = {"gpu", "platform", "model", "tests"})
    @Query("""
        SELECT c FROM GpuConfiguration c
        WHERE (:search IS NULL OR :search = ''
            OR LOWER(c.name) LIKE LOWER(CONCAT('%', :search, '%')))
        AND (:loadType IS NULL OR :loadType = ''
            OR LOWER(c.loadType) = LOWER(:loadType))
        AND (:gpuName IS NULL OR :gpuName = ''
            OR LOWER(c.gpu.name) LIKE LOWER(CONCAT('%', :gpuName, '%')))
        AND (:type IS NULL OR c.configurationType = :type)
        """)
    List<GpuConfiguration> search(
            @Param("search") String search,
            @Param("loadType") String loadType,
            @Param("gpuName") String gpuName,
            @Param("type") ConfigurationType type
    );

    @EntityGraph(attributePaths = {"gpu", "platform", "tests", "tests.model", "tests.gpu"})
    @Query("SELECT c FROM GpuConfiguration c WHERE c.id = :id")
    Optional<GpuConfiguration> findDetailedById(@Param("id") Long id);
    
    Optional<GpuConfiguration> findByNameIgnoreCase(String name);

    Optional<GpuConfiguration> findByFromPlatformId(Long platformId);

    List<GpuConfiguration>
    findAllByNameIgnoreCaseAndLoadTypeIgnoreCaseAndGpu_NameIgnoreCaseAndCardsPerServerAndServersAndRackLimitKw(
            String name,
            String loadType,
            String gpuName,
            Integer cardsPerServer,
            Integer servers,
            Double rackLimitKw
    );

    boolean existsByNameIgnoreCase(String name);

    boolean existsByNameIgnoreCaseAndIdNot(String name, Long id);
}