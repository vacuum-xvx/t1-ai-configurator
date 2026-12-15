package com.example.backend;

import java.time.OffsetDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;

import com.example.backend.entity.Stand;
import com.example.backend.entity.StandExecutorType;
import com.example.backend.entity.StandJob;
import com.example.backend.entity.StandJobStatus;
import com.example.backend.repository.StandJobRepository;
import com.example.backend.repository.StandRepository;
import com.example.backend.repository.StandTaskRepository;
import com.example.backend.service.StandHealthScheduler;
import com.example.backend.service.StandJobScheduler;
import com.example.backend.service.StandRoutingEngine;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;

/** Стенд пропал посреди теста: заявка возвращается в очередь, но не бесконечно. */
class StandJobLostStandRequeueTest {

    private StandJob lostJob(int attempts) {
        Stand stand = new Stand();
        stand.setId(5L);
        stand.setName("gpu-1");
        stand.setSshEnabled(true);
        StandJob job = new StandJob();
        job.setId(7L);
        job.setStatus(StandJobStatus.RUNNING);
        job.setStand(stand);
        job.setAssignedExecutor(StandExecutorType.SSH);
        job.setWorkerId("worker-1");
        job.setStartedAt(OffsetDateTime.now().minusMinutes(5));
        // Последний сигнал от исполнителя – 3 минуты назад: связь потеряна
        job.setWorkerHeartbeatAt(OffsetDateTime.now().minusMinutes(3));
        job.setAttempts(attempts);
        return job;
    }

    private StandJobScheduler scheduler(StandJobRepository jobs) {
        StandJobScheduler scheduler = new StandJobScheduler(
                jobs, mock(StandRepository.class), mock(StandTaskRepository.class),
                mock(StandRoutingEngine.class), mock(StandHealthScheduler.class), mock(PlatformTransactionManager.class),
                new SimpleMeterRegistry());
        ReflectionTestUtils.setField(scheduler, "runningMaxDurationMinutes", 45L);
        return scheduler;
    }

    @Test
    void lostStandReturnsJobToQueue() {
        StandJobRepository jobs = mock(StandJobRepository.class);
        StandJob job = lostJob(0);
        when(jobs.findByStatusIn(any())).thenReturn(List.of(job));

        scheduler(jobs).recoverStaleAndTimedOutJobs();

        assertEquals(StandJobStatus.QUEUED, job.getStatus());
        assertEquals(1, job.getAttempts());
        assertNull(job.getStand());
        assertNull(job.getWorkerId());
        assertNull(job.getStartedAt());
        assertTrue(job.getRoutingReason().contains("вернулась в очередь"));
    }

    @Test
    void lostStandDuringCancellationDoesNotRetry() {
        StandJobRepository jobs = mock(StandJobRepository.class);
        StandJob job = lostJob(0);
        job.setStatus(StandJobStatus.CANCELLING);
        when(jobs.findByStatusIn(any())).thenReturn(List.of(job));

        scheduler(jobs).recoverStaleAndTimedOutJobs();

        assertEquals(StandJobStatus.CANCELLED, job.getStatus());
        assertEquals("Отменена", job.getProgressStage());
        assertEquals(0, job.getAttempts());
        assertTrue(job.getStand().isCleanupRequired());
    }

    @Test
    void afterRetriesJobFails() {
        StandJobRepository jobs = mock(StandJobRepository.class);
        StandJob job = lostJob(2);
        when(jobs.findByStatusIn(any())).thenReturn(List.of(job));

        scheduler(jobs).recoverStaleAndTimedOutJobs();

        assertEquals(StandJobStatus.FAILED, job.getStatus());
        assertTrue(job.getError().contains("уже повторяли"));
        assertTrue(job.getStand().isCleanupRequired());
    }
}
