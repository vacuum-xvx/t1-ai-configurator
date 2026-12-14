package com.example.backend.repository;

import org.springframework.data.jpa.repository.JpaRepository;

import com.example.backend.entity.CalculationComparison;

public interface CalculationComparisonRepository extends JpaRepository<CalculationComparison, Long> {

    long countByAuthorIgnoreCase(String author);


    java.util.Optional<CalculationComparison> findByShareToken(String shareToken);
}
