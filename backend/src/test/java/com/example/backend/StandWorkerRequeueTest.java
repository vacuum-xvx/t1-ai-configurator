package com.example.backend;

import java.time.OffsetDateTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;

import com.example.backend.dto.WorkerJobFailRequestDto;
import com.example.backend.entity.Stand;
import com.example.backend.entity.StandJob;
import com.example.backend.entity.StandJobStatus;
import com.example.backend.repository.StandJobRepository;
import com.example.backend.repository.StandRepository;
import com.example.backend.repository.StandTaskRepository;
import com.example.backend.service.SecretCryptoService;
import com.example.backend.service.StandJobScheduler;
import com.example.backend.service.StandJobService;
import com.example.backend.service.StandService;
import com.example.backend.service.StandWorkerService;

import tools.jackson.databind.json.JsonMapper;

/** Остановка воркера (деплой) возвращает идущий тест в очередь, а не отменяет его «пользователем». */
class StandWorkerRequeueTest {

    private StandJob runningJob(Stand stand) {
        StandJob job = new StandJob();
        job.setId(42L);
        job.setStatus(StandJobStatus.RUNNING);
        job.setStand(stand);
        job.setWorkerId("worker-1");
        job.setStartedAt(OffsetDateTime.now().minusMinutes(3));
        job.setProgressPct(70);
        return job;
    }

    private final StandService standService = mock(StandService.class);

    private StandWorkerService service(StandJobRepository jobs, StandRepository stands) {
        return new StandWorkerService(
                jobs, stands, mock(StandTaskRepository.class), standService,
                mock(StandJobService.class), mock(StandJobScheduler.class),
                new SecretCryptoService(""), JsonMapper.builder().build());
    }

    @Test
    void requeueReturnsJobToQueue() {
        StandJobRepository jobs = mock(StandJobRepository.class);
        StandRepository stands = mock(StandRepository.class);
        Stand stand = new Stand();
        StandJob job = runningJob(stand);
        when(jobs.findById(42L)).thenReturn(Optional.of(job));

        WorkerJobFailRequestDto dto = new WorkerJobFailRequestDto();
        dto.setWorkerId("worker-1");
        dto.setError("Исполнитель перезапускался");
        dto.setRequeue(true);
        dto.setCleanupRequired(true);
        service(jobs, stands).failJob(42L, dto);

        assertEquals(StandJobStatus.QUEUED, job.getStatus());
        assertNull(job.getStand());
        assertNull(job.getWorkerId());
        assertNull(job.getStartedAt());
        assertNull(job.getFinishedAt());
        assertEquals(0, job.getProgressPct());
        // Очистку ставит сервис стендов: флаг + задача воркеру
        verify(standService).requireCleanup(stand);
    }

    @Test
    void busyGpuRequeuesJobAndPausesStand() {
        StandJobRepository jobs = mock(StandJobRepository.class);
        StandRepository stands = mock(StandRepository.class);
        Stand stand = new Stand();
        StandJob job = runningJob(stand);
        when(jobs.findById(42L)).thenReturn(Optional.of(job));

        WorkerJobFailRequestDto dto = new WorkerJobFailRequestDto();
        dto.setWorkerId("worker-1");
        dto.setError("Карта занята другой задачей: python train.py (PID 4242, 41000 МБ)");
        dto.setRequeue(true);
        dto.setStandBusy(true);
        service(jobs, stands).failJob(42L, dto);

        assertEquals(StandJobStatus.QUEUED, job.getStatus());
        assertNull(job.getStand());
        org.junit.jupiter.api.Assertions.assertTrue(stand.isGpuBusy(OffsetDateTime.now()));
        assertEquals(dto.getError(), stand.getGpuBusyReason());
    }

    @Test
    void cancellingJobIsStillCancelledOnRequeue() {
        StandJobRepository jobs = mock(StandJobRepository.class);
        StandJob job = runningJob(new Stand());
        job.setStatus(StandJobStatus.CANCELLING);
        when(jobs.findById(42L)).thenReturn(Optional.of(job));

        WorkerJobFailRequestDto dto = new WorkerJobFailRequestDto();
        dto.setWorkerId("worker-1");
        dto.setError("Исполнитель перезапускался");
        dto.setRequeue(true);
        service(jobs, mock(StandRepository.class)).failJob(42L, dto);

        assertEquals(StandJobStatus.CANCELLED, job.getStatus());
    }
}
