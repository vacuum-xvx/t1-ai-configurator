package com.example.backend;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import org.mockito.junit.jupiter.MockitoExtension;

import com.example.backend.service.StandJobService;
import com.example.backend.service.StandJobTimeoutScheduler;

@ExtendWith(MockitoExtension.class)
class StandJobTimeoutSchedulerTest {

    @Mock
    private StandJobService jobService;

    @InjectMocks
    private StandJobTimeoutScheduler scheduler;

    @Test
    void checkTimeoutsCallsJobService() {
        scheduler.checkTimeouts();

        verify(jobService, times(1)).failTimedOutJobs();
    }
}
