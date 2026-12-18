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

    @org.springframework.data.jpa.repository.Query(
            "SELECT t.id FROM BenchmarkTest t "
                    + "WHERE t.sourceType NOT IN (com.example.backend.entity.TestSourceType.SIMULATOR, "
                    + "com.example.backend.entity.TestSourceType.UNVERIFIED_API) "
                    + "AND t.model.id IN :modelIds AND t.gpu.id IN :gpuIds "
                    + "ORDER BY t.id ASC"
    )
    List<Long> findEligibleIdsByModelIdInAndGpuIdIn(
            @org.springframework.data.repository.query.Param("modelIds") java.util.Collection<Long> modelIds,
            @org.springframework.data.repository.query.Param("gpuIds") java.util.Collection<Long> gpuIds
    );
}
