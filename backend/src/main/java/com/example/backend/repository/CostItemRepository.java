package com.example.backend.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.example.backend.entity.CostItem;

public interface CostItemRepository
        extends JpaRepository<CostItem, Long> {

    List<CostItem> findAllBySettingsVersionId(Long versionId);
}