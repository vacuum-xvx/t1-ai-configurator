package com.example.backend.service;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import lombok.RequiredArgsConstructor;

@Component
@RequiredArgsConstructor
public class StandJobTimeoutScheduler {

    private final StandJobService jobService;

    @Scheduled(fixedDelay = 60000)
    public void checkTimeouts() {
        jobService.failTimedOutJobs();
    }
}
