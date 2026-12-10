package com.example.backend.service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Service;

import com.example.backend.dto.WorkerStatusDto;

/**
 * Какие исполнители тестов на связи и задан ли у них токен Hugging Face. Исполнитель сообщает
 * это при каждом запросе заявки (раз в пару секунд) – только признак, сам токен не передаётся.
 * Хранится в памяти: после перезапуска бэкенда заполнится с первым же опросом.
 */
@Service
public class WorkerPresenceService {

    /** Исполнитель, не опрашивавший дольше этого, считается отключённым. */
    static final Duration ONLINE_WINDOW = Duration.ofMinutes(2);

    private record Seen(Boolean hfToken, Instant at) {
    }

    private final Map<String, Seen> workers = new ConcurrentHashMap<>();
    private final Clock clock;

    public WorkerPresenceService() {
        this(Clock.systemUTC());
    }

    WorkerPresenceService(Clock clock) {
        this.clock = clock;
    }

    /** hfToken – null, если исполнитель старой версии и признак не присылает. */
    public void seen(String workerId, Boolean hfToken) {
        if (workerId == null || workerId.isBlank()) {
            return;
        }
        workers.put(workerId, new Seen(hfToken, clock.instant()));
    }

    /**
     * hfTokenConfigured: true – токен есть у всех исполнителей на связи (заявку может взять любой),
     * false – хотя бы у одного нет, null – неизвестно (никого нет на связи или старые версии).
     */
    public WorkerStatusDto status() {
        Instant since = clock.instant().minus(ONLINE_WINDOW);
        workers.values().removeIf(seen -> seen.at().isBefore(since));
        List<Seen> online = List.copyOf(workers.values());
        Boolean token;
        if (online.stream().anyMatch(seen -> Boolean.FALSE.equals(seen.hfToken()))) {
            token = false;
        } else if (online.isEmpty() || online.stream().anyMatch(seen -> seen.hfToken() == null)) {
            token = null;
        } else {
            token = true;
        }
        return new WorkerStatusDto(online.size(), token);
    }
}
