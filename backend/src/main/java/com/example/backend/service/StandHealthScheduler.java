package com.example.backend.service;

import java.time.OffsetDateTime;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import lombok.RequiredArgsConstructor;

/**
 * Фоновая проверка связи со стендами. Без неё статус менялся только по кнопке «Проверить»:
 * выключенный стенд оставался «на связи», а поднявшийся — «не на связи», и очередь стояла.
 * Адрес движка проверяем запросом /v1/models, SSH — задачей воркеру (INSPECT_SSH).
 */
@Component
@RequiredArgsConstructor
public class StandHealthScheduler {

    private static final Logger log = LoggerFactory.getLogger(StandHealthScheduler.class);

    private final StandService standService;

    @Value("${stand.health.enabled:true}")
    private boolean enabled = true;

    @Value("${stand.health.api-interval-seconds:60}")
    private long apiIntervalSeconds = 60;

    @Value("${stand.health.ssh-interval-seconds:300}")
    private long sshIntervalSeconds = 300;

    @Scheduled(fixedDelayString = "${stand.health.tick-ms:15000}", initialDelayString = "${stand.health.initial-delay-ms:20000}")
    public void tick() {
        if (!enabled) {
            return;
        }
        OffsetDateTime now = OffsetDateTime.now();
        for (StandService.HealthCandidate stand : standService.findHealthCandidates()) {
            if (stand.busy()) {
                continue;
            }
            long interval = stand.api() ? apiIntervalSeconds : sshIntervalSeconds;
            if (stand.checkedAt() != null && stand.checkedAt().isAfter(now.minusSeconds(interval))) {
                continue;
            }
            try {
                if (stand.cleanupRequired()) {
                    // Прошлая очистка не удалась (стенд был недоступен) — повторяем, иначе стенд встанет навсегда
                    standService.retryCleanup(stand.id());
                } else if (stand.api()) {
                    standService.checkApiConnection(stand.id());
                } else if (stand.ssh()) {
                    standService.enqueueBackgroundSshCheck(stand.id());
                }
            } catch (Exception ex) {
                log.warn("Фоновая проверка стенда {} не удалась: {}", stand.id(), ex.getMessage());
            }
        }
    }
}
