package com.example.backend.config;

import java.util.Comparator;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.entity.AiModel;
import com.example.backend.repository.AiModelRepository;
import com.example.backend.service.CalculationExecutionService;

import lombok.RequiredArgsConstructor;
import tools.jackson.databind.ObjectMapper;

/**
 * Прогрев расчёта после старта. Java компилирует горячий код только по ходу работы, поэтому первый
 * «Подобрать» после деплоя шёл в 2-3 раза дольше. Делаем пару расчётов без сохранения в фоне,
 * пока на сайт никто не зашёл. Ошибка прогрева не мешает работе - только пишется в лог.
 */
@Component
@RequiredArgsConstructor
public class CalculationWarmup {

    private static final Logger log = LoggerFactory.getLogger(CalculationWarmup.class);

    private static final String REQUEST = """
            {"scenario":"NEW_SELECTION","model":{"modelId":%d,"maxContextTokens":32768},
             "weightsPrecision":"BF16","kvPrecision":"BF16",
             "load":{"profile":"CHAT","inputTokens":2000,"outputTokens":500,"contextTokens":2500,
                     "sessionsPerCopy":100,"totalSessions":100,"targetTtftSeconds":0.5,"targetTpotMs":50,
                     "targetRps":10,"rpsReservePercent":20,"nPlusOne":false,"rackPowerLimitKw":8,"autoBatch":true}}
            """;

    private final CalculationExecutionService calculationExecutionService;
    private final AiModelRepository modelRepository;
    private final ObjectMapper objectMapper;

    @Value("${app.calculation-warmup.enabled:true}")
    private boolean enabled;

    @Value("${app.calculation-warmup.runs:3}")
    private int runs;

    @EventListener(ApplicationReadyEvent.class)
    public void warmUp() {
        if (!enabled) {
            return;
        }
        Thread thread = new Thread(this::run, "calc-warmup");
        thread.setDaemon(true);
        thread.start();
    }

    private void run() {
        long started = System.currentTimeMillis();
        try {
            AiModel model = modelRepository.findAll().stream()
                    .min(Comparator.comparing(AiModel::getId))
                    .orElse(null);
            if (model == null) {
                return;
            }
            CalculationRequestDto request = objectMapper.readValue(
                    REQUEST.formatted(model.getId()), CalculationRequestDto.class);
            for (int i = 0; i < runs; i++) {
                // Полный расчёт без записи в историю: тот же путь, что у «Подобрать»
                calculationExecutionService.preview(request);
            }
            log.info("Прогрев расчёта: {} прогона за {} мс", runs, System.currentTimeMillis() - started);
        } catch (Exception exception) {
            log.warn("Прогрев расчёта не удался, это не мешает работе: {}", exception.getMessage());
        }
    }
}
