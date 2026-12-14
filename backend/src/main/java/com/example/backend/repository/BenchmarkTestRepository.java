package com.example.backend.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import com.example.backend.entity.BenchmarkTest;

public interface BenchmarkTestRepository
        extends JpaRepository<BenchmarkTest, Long>,
                JpaSpecificationExecutor<BenchmarkTest> {

    java.util.Optional<BenchmarkTest> findByShareToken(String shareToken);


    List<BenchmarkTest> findAllByOrderByMeasuredAtDescIdDesc();
}
