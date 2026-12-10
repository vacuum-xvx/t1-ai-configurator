package com.example.backend.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import org.junit.jupiter.api.Test;

class WorkerPresenceServiceTest {

    private static final class MovingClock extends Clock {
        private Instant now = Instant.parse("2026-12-10T10:00:00Z");

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public ZoneOffset getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }

    @Test
    void unknownWhenNobodyOnline() {
        WorkerPresenceService service = new WorkerPresenceService(new MovingClock());
        assertThat(service.status().online()).isZero();
        assertThat(service.status().hfTokenConfigured()).isNull();
    }

    @Test
    void trueOnlyWhenEveryOnlineWorkerHasToken() {
        WorkerPresenceService service = new WorkerPresenceService(new MovingClock());
        service.seen("a", true);
        assertThat(service.status().hfTokenConfigured()).isTrue();
        service.seen("b", false);
        assertThat(service.status().hfTokenConfigured()).isFalse();
    }

    @Test
    void oldWorkerWithoutFlagMakesItUnknown() {
        WorkerPresenceService service = new WorkerPresenceService(new MovingClock());
        service.seen("a", true);
        service.seen("old", null);
        assertThat(service.status().hfTokenConfigured()).isNull();
    }

    @Test
    void silentWorkerDropsOut() {
        MovingClock clock = new MovingClock();
        WorkerPresenceService service = new WorkerPresenceService(clock);
        service.seen("no-token", false);
        clock.advance(Duration.ofMinutes(3));
        service.seen("with-token", true);
        assertThat(service.status().online()).isEqualTo(1);
        assertThat(service.status().hfTokenConfigured()).isTrue();
    }
}
