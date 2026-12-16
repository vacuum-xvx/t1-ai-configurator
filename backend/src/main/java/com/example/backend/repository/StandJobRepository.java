package com.example.backend.repository;

import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.example.backend.entity.StandJob;
import com.example.backend.entity.StandJobStatus;

public interface StandJobRepository extends JpaRepository<StandJob, Long> {

    List<StandJob> findAllByOrderByCreatedAtDescIdDesc();

    @Query(value = """
            SELECT DISTINCT ON (lower(cluster_plan->>'name')) * FROM stand_jobs
            WHERE cluster_plan IS NOT NULL
            ORDER BY lower(cluster_plan->>'name'), id DESC
            """, nativeQuery = true)
    List<StandJob> latestClusters();

    /** Незавершённые заявки на ту же конфигурацию: вторую такую не создаём. */
    @Query("""
            SELECT j FROM StandJob j
            WHERE j.model.id = :modelId AND j.gpu.id = :gpuId AND j.tp = :tp
              AND UPPER(j.weightsPrecision) = UPPER(:weightsPrecision)
              AND UPPER(j.kvPrecision) = UPPER(:kvPrecision)
              AND j.status IN :statuses
            ORDER BY j.id
            """)
    List<StandJob> findActiveSameVariant(
            @Param("modelId") Long modelId,
            @Param("gpuId") Long gpuId,
            @Param("tp") Integer tp,
            @Param("weightsPrecision") String weightsPrecision,
            @Param("kvPrecision") String kvPrecision,
            @Param("statuses") Collection<StandJobStatus> statuses);

    /** Последние заявки для списков: связи подгружаются одним запросом, а не по запросу на заявку. */
    @EntityGraph(attributePaths = {"calculation", "stand", "targetStand", "model", "gpu", "platform"})
    @Query("SELECT j FROM StandJob j ORDER BY j.createdAt DESC, j.id DESC")
    List<StandJob> findRecent(Pageable page);

    @EntityGraph(attributePaths = {"calculation", "stand", "targetStand", "model", "gpu", "platform"})
    @Query("SELECT j FROM StandJob j WHERE j.author.id = :authorId ORDER BY j.createdAt DESC, j.id DESC")
    List<StandJob> findRecentForAuthor(@Param("authorId") Long authorId, Pageable page);

    long countByAuthorId(Long authorId);

    @Query(value = """
            SELECT j.* FROM stand_jobs j
            WHERE j.stand_id = :standId OR j.target_stand_id = :standId OR EXISTS (
                SELECT 1 FROM jsonb_array_elements(j.cluster_plan->'nodes') AS node
                WHERE CAST(node->>'standId' AS bigint) = :standId)
            ORDER BY j.created_at DESC, j.id DESC
            """, nativeQuery = true)
    List<StandJob> findRecentForStand(@Param("standId") Long standId, Pageable page);

    @Query("""
            SELECT j FROM StandJob j
            WHERE j.stand.id = :standId OR j.targetStand.id = :standId
            ORDER BY j.createdAt DESC, j.id DESC
            """)
    List<StandJob> findAllForStand(@Param("standId") Long standId);

    @Query(value = """
            SELECT *
            FROM stand_jobs
            WHERE status = 'QUEUED'
            ORDER BY created_at, id
            LIMIT 100
            """, nativeQuery = true)
    List<StandJob> findQueuedBatch();

    @Query(value = """
            SELECT *
            FROM stand_jobs
            WHERE id = :id
              AND status = 'QUEUED'
            FOR UPDATE SKIP LOCKED
            """, nativeQuery = true)
    Optional<StandJob> lockQueuedById(@Param("id") Long id);

    @Query(value = """
            SELECT *
            FROM stand_jobs
            WHERE stand_id = :standId
              AND status = 'ASSIGNED'
              AND assigned_executor = 'AGENT'
            ORDER BY assigned_at, id
            LIMIT 1
            FOR UPDATE SKIP LOCKED
            """, nativeQuery = true)
    Optional<StandJob> lockNextAssignedForAgent(@Param("standId") Long standId);

    @Query(value = """
            SELECT *
            FROM stand_jobs
            WHERE status = 'ASSIGNED'
              AND assigned_executor IN ('SSH', 'HTTP_API')
              AND (cluster_plan IS NULL OR :clusterCapable)
            ORDER BY assigned_at, id
            LIMIT 1
            FOR UPDATE SKIP LOCKED
            """, nativeQuery = true)
    Optional<StandJob> lockNextAssignedForWorker(@Param("clusterCapable") boolean clusterCapable);

    @Query(value = """
            SELECT *
            FROM stand_jobs
            WHERE status = 'QUEUED'
              AND target_stand_id IS NULL
            ORDER BY created_at, id
            LIMIT 1
            FOR UPDATE SKIP LOCKED
            """, nativeQuery = true)
    Optional<StandJob> lockNextQueuedWithoutTarget();

    long countByStandIdAndStatus(Long standId, StandJobStatus status);

    @Query("select count(j) from StandJob j join j.reservedStands s where s.id = :standId and j.status in :statuses")
    long countByStandIdAndStatusIn(Long standId, Collection<StandJobStatus> statuses);

    List<StandJob> findByStandIdAndStatusIn(Long standId, Collection<StandJobStatus> statuses);

    List<StandJob> findByStatusIn(Collection<StandJobStatus> statuses);

    long countByStatus(StandJobStatus status);

    long countByStatusIn(Collection<StandJobStatus> statuses);

    @Query("""
            SELECT j.stand.id, COUNT(j)
            FROM StandJob j
            WHERE j.stand IS NOT NULL AND j.status = :status
            GROUP BY j.stand.id
            """)
    List<Object[]> countGroupedByStandAndStatus(@Param("status") StandJobStatus status);

    @Query("""
            SELECT s.id, COUNT(j) FROM StandJob j JOIN j.reservedStands s
            WHERE j.status IN :statuses GROUP BY s.id
            """)
    List<Object[]> countGroupedByStandAndStatuses(@Param("statuses") Collection<StandJobStatus> statuses);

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
            WHERE j.status = :running AND j.clusterPlan IS NULL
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
