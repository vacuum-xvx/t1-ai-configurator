package com.example.backend.repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.example.backend.entity.StandTask;
import com.example.backend.entity.StandTaskStatus;
import com.example.backend.entity.StandTaskType;

public interface StandTaskRepository extends JpaRepository<StandTask, Long> {

    @Query(value = """
            SELECT *
            FROM stand_tasks
            WHERE status = 'PENDING'
            ORDER BY created_at, id
            LIMIT 1
            FOR UPDATE SKIP LOCKED
            """, nativeQuery = true)
    Optional<StandTask> lockNextPending();

    boolean existsByStandIdAndTaskTypeAndStatusIn(
            Long standId,
            StandTaskType taskType,
            Collection<StandTaskStatus> statuses
    );

    List<StandTask> findTop10ByStandIdOrderByCreatedAtDescIdDesc(@Param("standId") Long standId);
}
