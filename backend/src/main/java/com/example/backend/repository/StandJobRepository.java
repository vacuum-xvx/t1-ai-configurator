package com.example.backend.repository;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.example.backend.entity.StandJob;
import com.example.backend.entity.StandJobStatus;

public interface StandJobRepository extends JpaRepository<StandJob, Long> {

    List<StandJob> findAllByOrderByCreatedAtDescIdDesc();

    @Query(value = """
            SELECT *
            FROM stand_jobs
            WHERE status = 'QUEUED'
            ORDER BY created_at, id
            LIMIT 1
            FOR UPDATE SKIP LOCKED
            """, nativeQuery = true)
    Optional<StandJob> lockNextQueued();

    @Modifying
    @Query("""
            UPDATE StandJob j
            SET j.status = :failed,
                j.finishedAt = :finishedAt,
                j.error = :error
            WHERE j.status = :running
              AND j.startedAt < :timeout
            """)
    int failTimedOutJobs(
            @Param("running") StandJobStatus running,
            @Param("failed") StandJobStatus failed,
            @Param("timeout") OffsetDateTime timeout,
            @Param("finishedAt") OffsetDateTime finishedAt,
            @Param("error") String error
    );
}
