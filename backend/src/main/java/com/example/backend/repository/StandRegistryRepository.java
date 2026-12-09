package com.example.backend.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.example.backend.entity.StandRegistry;

public interface StandRegistryRepository extends JpaRepository<StandRegistry, Long> {
    List<StandRegistry> findAllByOrderByCreatedAtAscIdAsc();
    boolean existsByDomainIgnoreCase(String domain);
    boolean existsByDomainIgnoreCaseAndIdNot(String domain, Long id);
    java.util.Optional<StandRegistry> findFirstByDomainIgnoreCase(String domain);
}
