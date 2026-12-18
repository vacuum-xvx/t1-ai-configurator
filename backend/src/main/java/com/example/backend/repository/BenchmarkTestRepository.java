package com.example.backend.repository;

import java.util.List;

import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import com.example.backend.entity.BenchmarkTest;

public interface BenchmarkTestRepository
        extends JpaRepository<BenchmarkTest, Long>,
                JpaSpecificationExecutor<BenchmarkTest> {

    @EntityGraph(attributePaths = {"model", "gpu", "platform"})
    java.util.Optional<BenchmarkTest> findByShareToken(String shareToken);

    @EntityGraph(attributePaths = {"model", "gpu", "platform"})
    List<BenchmarkTest> findAllByOrderByMeasuredAtDescIdDesc();

    @Override
    @EntityGraph(attributePaths = {"model", "gpu", "platform"})
    List<BenchmarkTest> findAll(Specification<BenchmarkTest> spec, Sort sort);
}
