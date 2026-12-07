package com.example.backend;

import java.time.OffsetDateTime;
import java.util.List;

import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;

import com.example.backend.service.StandHealthScheduler;
import com.example.backend.service.StandService;
import com.example.backend.service.StandService.HealthCandidate;

class StandHealthSchedulerTest {

    @Test
    void checksOnlyIdleStandsWhoseIntervalPassed() {
        StandService service = mock(StandService.class);
        OffsetDateTime now = OffsetDateTime.now();
        when(service.findHealthCandidates()).thenReturn(List.of(
                new HealthCandidate(1L, true, false, now.minusMinutes(5), false, false),   // API, давно — проверить
                new HealthCandidate(2L, true, false, now.minusSeconds(10), false, false),  // API, только что — пропустить
                new HealthCandidate(3L, true, false, null, true, false),                   // занят тестом — пропустить
                new HealthCandidate(4L, false, true, now.minusMinutes(10), false, false),  // SSH, давно — задача воркеру
                new HealthCandidate(5L, false, true, now.minusMinutes(1), false, false)    // SSH, недавно — пропустить
        ));

        new StandHealthScheduler(service).tick();

        verify(service).checkApiConnection(1L);
        verify(service, never()).checkApiConnection(2L);
        verify(service, never()).checkApiConnection(3L);
        verify(service).enqueueBackgroundSshCheck(4L);
        verify(service, never()).enqueueBackgroundSshCheck(5L);
    }

    @Test
    void cleanupIsRetriedInsteadOfHealthCheck() {
        StandService service = mock(StandService.class);
        when(service.findHealthCandidates()).thenReturn(List.of(
                new HealthCandidate(7L, false, true, null, false, true)
        ));

        new StandHealthScheduler(service).tick();

        verify(service).retryCleanup(7L);
        verify(service, never()).enqueueBackgroundSshCheck(7L);
    }

    @Test
    void oneFailingStandDoesNotStopOthers() {
        StandService service = mock(StandService.class);
        when(service.findHealthCandidates()).thenReturn(List.of(
                new HealthCandidate(1L, true, false, null, false, false),
                new HealthCandidate(2L, false, true, null, false, false)
        ));
        when(service.checkApiConnection(anyLong())).thenThrow(new IllegalStateException("boom"));

        new StandHealthScheduler(service).tick();

        verify(service).enqueueBackgroundSshCheck(2L);
    }
}
