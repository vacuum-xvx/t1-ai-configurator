package com.example.backend.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.example.backend.entity.AiModel;

public interface AiModelRepository extends JpaRepository<AiModel, Long>{
    @Query("""
        SELECT m FROM AiModel m
        WHERE (:search IS NULL OR :search = ''
            OR LOWER(m.name) LIKE LOWER(CONCAT('%', :search, '%'))
            OR LOWER(m.developer) LIKE LOWER(CONCAT('%', :search, '%')))
        """)
    List<AiModel> search(@Param("search") String search);

    Optional<AiModel> findByNameIgnoreCase(String name);

    List<AiModel> findAllByHfIdIgnoreCase(String hfId);

    boolean existsByNameIgnoreCase(String name);

    boolean existsByNameIgnoreCaseAndIdNot(String name, Long id);
}
