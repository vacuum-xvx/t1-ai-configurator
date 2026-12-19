package com.example.backend.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.CalculationComparisonRequestDto;
import com.example.backend.dto.CalculationComparisonResponseDto;
import com.example.backend.entity.Calculation;
import com.example.backend.entity.CalculationComparison;
import com.example.backend.repository.CalculationComparisonRepository;
import com.example.backend.repository.CalculationCandidateStore;
import com.example.backend.repository.CalculationRepository;
import com.example.backend.security.DemoMasking;

import lombok.RequiredArgsConstructor;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Service
@RequiredArgsConstructor
@Transactional
public class CalculationComparisonService {

    private final CalculationRepository calculationRepository;
    private final CalculationComparisonRepository comparisonRepository;
    private final ObjectMapper objectMapper;
    private final CalculationCandidateStore candidateStore;

    public CalculationComparisonResponseDto create(CalculationComparisonRequestDto request) {
        validateVariantRequest(request.variantA(), "A");
        validateVariantRequest(request.variantB(), "B");

        Calculation calculationA = findCalculation(request.variantA().calculationId());
        Calculation calculationB = findCalculation(request.variantB().calculationId());
        var variantA = buildVariant(calculationA, request.variantA().candidateIndex(), "A");
        var variantB = buildVariant(calculationB, request.variantB().candidateIndex(), "B");
        List<CalculationComparisonResponseDto.MetricDifferenceDto> differences = buildDifferences(variantA, variantB);
        LocalDateTime createdAt = LocalDateTime.now();
        CalculationComparisonResponseDto snapshot =
                new CalculationComparisonResponseDto(
                        null,
                        request.name().trim(),
                        request.author().trim(),
                        createdAt,
                        variantA,
                        variantB,
                        differences,
                        null
                );

        CalculationComparison entity = new CalculationComparison();
        entity.setName(request.name().trim());
        entity.setAuthor(request.author().trim());
        entity.setCreatedAt(createdAt);
        entity.setSnapshot(writeJson(snapshot));

        CalculationComparison saved = comparisonRepository.save(entity);

        return new CalculationComparisonResponseDto(
                saved.getId(),
                saved.getName(),
                saved.getAuthor(),
                saved.getCreatedAt(),
                variantA,
                variantB,
                differences,
                null
        );
    }

    @Transactional(readOnly = true)
    public CalculationComparisonResponseDto getById(Long id) {
        return readResponse(findComparison(id));
    }

    private static final String DISABLED_PREFIX = "off:";

    private static String activeToken(String raw) {
        return raw == null || raw.startsWith(DISABLED_PREFIX) ? null : raw;
    }

    /** Включает доступ по ссылке: токен статичен на сравнение (при повторном открытии возвращается прежний). */
    public CalculationComparisonResponseDto share(Long id) {
        CalculationComparison comparison = findComparison(id);
        String existing = comparison.getShareToken();
        if (existing != null && existing.startsWith(DISABLED_PREFIX)) {
            comparison.setShareToken(existing.substring(DISABLED_PREFIX.length()));
            comparisonRepository.save(comparison);
        } else if (existing == null) {
            byte[] bytes = new byte[24];
            SHARE_RANDOM.nextBytes(bytes);
            comparison.setShareToken(java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(bytes));
            comparisonRepository.save(comparison);
        }
        return readResponse(comparison);
    }

    /** Закрывает доступ: ссылка временно не открывается, но при повторном включении вернётся тот же токен и QR. */
    public void unshare(Long id) {
        CalculationComparison comparison = findComparison(id);
        String existing = comparison.getShareToken();
        if (existing != null && !existing.startsWith(DISABLED_PREFIX)) {
            comparison.setShareToken(DISABLED_PREFIX + existing);
            comparisonRepository.save(comparison);
        }
    }

    @Transactional(readOnly = true)
    public CalculationComparisonResponseDto getByShareToken(String token) {
        if (token == null || token.isBlank() || token.length() > 64 || token.startsWith(DISABLED_PREFIX)) {
            throw PublicComparisonService.linkNotWorking();
        }
        return comparisonRepository.findByShareToken(token)
                .map(this::readResponse)
                .orElseThrow(PublicComparisonService::linkNotWorking);
    }

    private static final java.security.SecureRandom SHARE_RANDOM = new java.security.SecureRandom();

    @Transactional(readOnly = true)
    public HistoryDto getHistory(int page, int size) {
        validatePage(page, size);
        Page<CalculationComparison> result = comparisonRepository.findAll(PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "createdAt")));
        List<CalculationComparisonResponseDto> items =result.getContent().stream().map(this::readResponse).toList();

        return new HistoryDto(
                items,
                result.getNumber(),
                result.getSize(),
                result.getTotalElements(),
                result.getTotalPages(),
                result.isFirst(),
                result.isLast()
        );
    }

    private CalculationComparisonResponseDto.VariantDto buildVariant(Calculation calculation, Integer candidateIndex, String label) {
        try {
            JsonNode savedResult = objectMapper.readTree(calculation.getResult());
            if (savedResult == null || !savedResult.isObject()) {
                throw badRequest("В расчёте " + calculation.getId() + "отсутствует сохранённый результат"
                );
            }
            JsonNode candidate;
            if (candidateIndex != null) {
                // Номер варианта - позиция в полном списке, а в result лежат не обязательно первые по порядку
                candidate = candidateStore.candidateAt(calculation.getId(), candidateIndex);
                if (candidate == null) {
                    // Расчёт до переноса сборок в таблицу - весь список в result
                    JsonNode candidates = candidateStore.fullResult(calculation).get("candidates");
                    if (candidates == null || !candidates.isArray() || candidateIndex >= candidates.size()) {
                        throw badRequest("В расчёте " + calculation.getId() + " нет кандидата с индексом " + candidateIndex + " (вариант " + label + ")");
                    }
                    candidate = candidates.get(candidateIndex);
                }
            } else {
                candidate = savedResult.get("selected");
                if (candidate == null || candidate.isNull()) {
                    JsonNode candidates = savedResult.get("candidates");
                    if (candidates != null && candidates.isArray() && !candidates.isEmpty()) {
                        candidate = candidates.get(0);
                    }
                }
            }
            if (candidate == null || candidate.isNull() || !candidate.isObject()) {
                throw badRequest("В расчёте " + calculation.getId() + " нет выбранного подходящего варианта " + "(вариант " + label + ")");
            }
            return new CalculationComparisonResponseDto.VariantDto(
                    calculation.getId(),
                    candidateIndex,
                    calculation.getScenario(),
                    calculation.getSettingsVersionId(),
                    text(candidate, "modelName"),
                    text(candidate, "gpuName"),
                    text(candidate, "platformName"),
                    integer(candidate, "tp"),
                    integer(candidate, "gpuCount"),
                    integer(candidate, "totalCards"),
                    integer(candidate, "servers"),
                    integer(candidate, "racks"),
                    decimal(candidate, "totalPowerKw"),
                    decimal(candidate, "ttftP99Ms"),
                    decimal(candidate, "tpotP99Ms"),
                    decimal(candidate, "achievedRps"),
                    decimal(candidate, "capexRub"),
                    decimal(candidate, "totalTcoRub")
            );

        } catch (ResponseStatusException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalStateException("Не удалось прочитать сохранённый результат расчёта ID " + calculation.getId(), ex);
        }
    }

    private List<CalculationComparisonResponseDto.MetricDifferenceDto> buildDifferences(CalculationComparisonResponseDto.VariantDto a, CalculationComparisonResponseDto.VariantDto b) {
        List<CalculationComparisonResponseDto.MetricDifferenceDto> result = new ArrayList<>();
        addDifference(result, "ttftP99Ms", "TTFT p99", "мс", a.ttftP99Ms(), b.ttftP99Ms());
        addDifference(result, "tpotP99Ms", "TPOT p99", "мс", a.tpotP99Ms(), b.tpotP99Ms());
        addDifference(result, "achievedRps", "Достигнутый RPS", "запросов/с", a.achievedRps(), b.achievedRps());
        addDifference(result, "capexRub", "CAPEX", "руб.", a.capexRub(), b.capexRub());
        addDifference(result, "totalTcoRub", "TCO", "руб.", a.totalTcoRub(), b.totalTcoRub());
        addDifference(result, "gpuCount", "Количество GPU", "шт.", number(a.gpuCount()), number(b.gpuCount()));
        addDifference(result, "totalCards", "Всего карт", "шт.", number(a.totalCards()), number(b.totalCards()));
        addDifference(result, "servers", "Количество серверов", "шт.", number(a.servers()), number(b.servers()));
        addDifference(result, "racks", "Количество стоек", "шт.", number(a.racks()), number(b.racks()));
        addDifference(result, "totalPowerKw", "Общая мощность", "кВт", a.totalPowerKw(), b.totalPowerKw());

        return result;
    }

    private void addDifference(List<CalculationComparisonResponseDto.MetricDifferenceDto> target, String code, String name, String unit, BigDecimal valueA, BigDecimal valueB) {
        BigDecimal difference = null;
        BigDecimal percentage = null;
        if (valueA != null && valueB != null) {
            difference = valueB.subtract(valueA);
            if (valueA.compareTo(BigDecimal.ZERO) != 0) {
                percentage = difference.multiply(BigDecimal.valueOf(100)).divide(valueA.abs(), 4, RoundingMode.HALF_UP);
            }
        }
        target.add(new CalculationComparisonResponseDto.MetricDifferenceDto(
                        code,
                        name,
                        unit,
                        valueA,
                        valueB,
                        difference,
                        percentage
                )
        );
    }

    private CalculationComparisonResponseDto readResponse(CalculationComparison entity) {
        try {
            JsonNode node = objectMapper.readTree(entity.getSnapshot());
            CalculationComparisonResponseDto saved = objectMapper.treeToValue(node, CalculationComparisonResponseDto.class);

            return new CalculationComparisonResponseDto(
                    entity.getId(),
                    entity.getName(),
                    DemoMasking.maskAuthor(entity.getAuthor()),
                    entity.getCreatedAt(),
                    saved.variantA(),
                    saved.variantB(),
                    saved.differences(),
                    activeToken(entity.getShareToken())
            );

        } catch (Exception ex) {
            throw new IllegalStateException("Не удалось прочитать сохранённое сравнение ID " + entity.getId(), ex);
        }
    }

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception ex) {
            throw new IllegalStateException("Не удалось сохранить снимок сравнения", ex);
        }
    }

    private Calculation findCalculation(Long id) {
        return calculationRepository.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Расчёт с ID " + id + " не найден"));
    }

    private CalculationComparison findComparison(Long id) {
        return comparisonRepository.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Сравнение с ID " + id + " не найдено"));
    }

    private void validateVariantRequest(CalculationComparisonRequestDto.VariantRequest variant, String label) {
        if (variant.candidateIndex() != null && variant.candidateIndex() < 0) {
            throw badRequest("candidateIndex варианта " + label + " не может быть отрицательным");
        }
    }

    private void validatePage(int page, int size) {
        if (page < 0) {
            throw badRequest("Номер страницы не может быть отрицательным");
        }
        if (size < 1 || size > 100) {
            throw badRequest("Размер страницы должен быть от 1 до 100");
        }
    }

    private ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private String text(JsonNode node, String field) {
        JsonNode value = node.get(field);
        return value == null || value.isNull() ? null : value.asString();
    }

    private Integer integer(JsonNode node, String field) {
        JsonNode value = node.get(field);
        return value == null || value.isNull() ? null : value.intValue();
    }

    private BigDecimal decimal(JsonNode node, String field) {
        JsonNode value = node.get(field);
        return value == null || value.isNull() ? null : value.decimalValue();
    }

    private BigDecimal number(Integer value) {
        return value == null ? null : BigDecimal.valueOf(value);
    }

    public record HistoryDto(
            List<CalculationComparisonResponseDto> items,
            int page,
            int size,
            long totalElements,
            int totalPages,
            boolean first,
            boolean last
    ) {}
}
