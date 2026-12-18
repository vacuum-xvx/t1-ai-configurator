package com.example.backend.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import com.example.backend.entity.CalculationSummary;

public interface CalculationSummaryRepository
        extends JpaRepository<CalculationSummary, Long>, JpaSpecificationExecutor<CalculationSummary> {
}
