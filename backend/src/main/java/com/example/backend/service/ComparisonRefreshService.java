package com.example.backend.service;

import java.util.Objects;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.CalculationComparisonRequestDto;
import com.example.backend.dto.CalculationComparisonResponseDto;
import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.dto.CalculationResponseDto;
import com.example.backend.entity.Calculation;
import com.example.backend.repository.CalculationCandidateStore;
import com.example.backend.repository.CalculationRepository;

import lombok.RequiredArgsConstructor;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Обновить сравнение под новые тесты: оба расчёта считаются заново по сохранённым входным данным –
 * уже с текущим каталогом и замерами со стендов, – в новых результатах находим те же варианты
 * (GPU, сервер, TP, карт на копию) и сохраняем новое сравнение. Старое остаётся как было:
 * на него могли уже дать ссылку заказчику.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class ComparisonRefreshService {

    private static final int MAX_NAME = 200;

    private final CalculationComparisonService comparisons;
    private final CalculationRepository calculations;
    private final CalculationExecutionService execution;
    private final ObjectMapper objectMapper;
    private final CalculationCandidateStore candidateStore;

    public CalculationComparisonResponseDto refresh(Long comparisonId, String username) {
        CalculationComparisonResponseDto old = comparisons.getById(comparisonId);
        CalculationComparisonResponseDto.VariantDto a = old.variantA();
        CalculationComparisonResponseDto.VariantDto b = old.variantB();

        Long newA = recalculate(a.calculationId(), username);
        Long newB = Objects.equals(a.calculationId(), b.calculationId())
                ? newA
                : recalculate(b.calculationId(), username);

        String suffix = " · обновлено";
        String name = old.name().length() + suffix.length() > MAX_NAME
                ? old.name().substring(0, MAX_NAME - suffix.length()) + suffix
                : old.name() + suffix;
        return comparisons.create(new CalculationComparisonRequestDto(
                name,
                username,
                new CalculationComparisonRequestDto.VariantRequest(newA, findSame(newA, a, "A")),
                new CalculationComparisonRequestDto.VariantRequest(newB, findSame(newB, b, "B"))));
    }

    private Long recalculate(Long calculationId, String username) {
        Calculation calculation = calculations.findById(calculationId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Расчёт " + calculationId + " не найден"));
        CalculationRequestDto request;
        try {
            request = objectMapper.readValue(calculation.getInputData(), CalculationRequestDto.class);
        } catch (RuntimeException e) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Не удалось прочитать входные данные расчёта " + calculationId);
        }
        CalculationResponseDto created = execution.create(request, username);
        return created.id();
    }

    /** Индекс того же варианта в новом расчёте; null – вариант был «выбранным» и остаётся им. */
    private Integer findSame(Long calculationId, CalculationComparisonResponseDto.VariantDto old, String label) {
        if (old.candidateIndex() == null) return null;
        Calculation calculation = calculations.findById(calculationId).orElseThrow();
        JsonNode candidates = candidateStore.fullResult(calculation).get("candidates");
        if (candidates != null && candidates.isArray()) {
            for (int i = 0; i < candidates.size(); i++) {
                JsonNode c = candidates.get(i);
                if (Objects.equals(text(c, "gpuName"), old.gpuName())
                        && Objects.equals(text(c, "platformName"), old.platformName())
                        && Objects.equals(integer(c, "tp"), old.tp())
                        && Objects.equals(integer(c, "gpuCount"), old.gpuCount())) {
                    return i;
                }
            }
        }
        throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Вариант " + label + " (" + old.gpuName() + ") больше не проходит по нагрузке – соберите сравнение заново из результата");
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.get(field);
        return value == null || value.isNull() ? null : value.asString();
    }

    private static Integer integer(JsonNode node, String field) {
        JsonNode value = node.get(field);
        return value == null || value.isNull() ? null : value.asInt();
    }
}
