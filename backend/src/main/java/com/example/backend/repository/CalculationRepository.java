package com.example.backend.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import com.example.backend.entity.Calculation;

public interface CalculationRepository extends JpaRepository<Calculation, Long>, JpaSpecificationExecutor<Calculation> {

    java.util.Optional<Calculation> findByShareToken(String shareToken);


    long countByAuthorIgnoreCase(String author);

}