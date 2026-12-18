package com.example.backend.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import com.example.backend.entity.ServerPlatform;

public interface ServerPlatformRepository
        extends JpaRepository<ServerPlatform, Long> {

    Optional<ServerPlatform> findByNameIgnoreCase(String name);

    boolean existsByNameIgnoreCase(String name);

    boolean existsByNameIgnoreCaseAndIdNot(String name, Long id);

    @EntityGraph(attributePaths = {"gpu"})
    List<ServerPlatform> findAllByOrderByNameAsc();

    @EntityGraph(attributePaths = {"gpu"})
    List<ServerPlatform>
    findByNameContainingIgnoreCaseOrManufacturerContainingIgnoreCaseOrderByNameAsc(
            String name,
            String manufacturer
    );
}