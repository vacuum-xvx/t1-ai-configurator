package com.example.backend.repository;

import java.util.List;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import com.example.backend.entity.StandEngineImage;

public interface StandEngineImageRepository extends JpaRepository<StandEngineImage, Long> {
    @EntityGraph(attributePaths = {"registry"})
    List<StandEngineImage> findAllByOrderByCreatedAtDescIdDesc();
    boolean existsByRegistryId(Long registryId);
    boolean existsByRegistryIdAndNameIgnoreCaseAndTagIgnoreCase(Long registryId, String name, String tag);
}
