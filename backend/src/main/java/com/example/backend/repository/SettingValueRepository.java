package com.example.backend.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.example.backend.entity.SettingValue;

public interface SettingValueRepository
        extends JpaRepository<SettingValue, Long> {

    List<SettingValue> findAllBySettingsVersionId(Long versionId);
}