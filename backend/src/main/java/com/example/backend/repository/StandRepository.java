package com.example.backend.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.example.backend.entity.Stand;

public interface StandRepository extends JpaRepository<Stand, Long> {

    @EntityGraph(attributePaths = {"gpu", "platform", "engineImage", "engineImage.registry", "models"})
    List<Stand> findAllByOrderByCreatedAtDescIdDesc();

    @EntityGraph(attributePaths = {"gpu", "platform", "engineImage", "engineImage.registry", "models"})
    Optional<Stand> findWithDetailsById(Long id);

    @EntityGraph(attributePaths = {"gpu", "platform", "engineImage", "engineImage.registry", "models"})
    Optional<Stand> findByTokenHash(String tokenHash);

    @Query(value = "SELECT * FROM stands WHERE id = :id FOR UPDATE SKIP LOCKED", nativeQuery = true)
    Optional<Stand> lockById(@Param("id") Long id);

    boolean existsByNameIgnoreCase(String name);

    List<Stand> findAllByEngineImageIdIn(java.util.Collection<Long> imageIds);

    boolean existsByNameIgnoreCaseAndIdNot(String name, Long id);
}
