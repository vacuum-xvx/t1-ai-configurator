package com.example.backend.repository;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import com.example.backend.entity.SettingsVersion;

public interface SettingsVersionRepository
        extends JpaRepository<SettingsVersion, Long> {

    Optional<SettingsVersion> findTopByOrderByVersionNumberDesc();

    boolean existsByVersionNumber(Integer versionNumber);
}
