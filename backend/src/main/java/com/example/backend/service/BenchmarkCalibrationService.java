package com.example.backend.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;

import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.dto.CalculationResponseDto;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.BenchmarkTest;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.TestSourceType;

@Service
public class BenchmarkCalibrationService {

    private static final BigDecimal TWO = new BigDecimal("2");
    private static final BigDecimal BILLION = new BigDecimal("1000000000");
    private static final BigDecimal TRILLION = new BigDecimal("1000000000000");
    private static final BigDecimal THOUSAND = new BigDecimal("1000");
    private static final BigDecimal DEFAULT_K = BigDecimal.ONE;
    private static final String ESTIMATE_LEVEL = "Оценка";
    private static final int SCALE = 12;
    private static final Comparator<BenchmarkTest> LATEST_TEST_COMPARATOR = Comparator
            .comparing(BenchmarkTest::getMeasuredAt, Comparator.nullsFirst(Comparator.naturalOrder()))
            .thenComparing(BenchmarkTest::getId, Comparator.nullsFirst(Comparator.naturalOrder()));

    public record CalibrationResult(
            BigDecimal ttftMs,
            BigDecimal tpotMs,
            String ttftLevel,
            String ttftStatus,
            String tpotLevel,
            String tpotStatus,
            List<CalculationResponseDto.TestDto> usedTests,
            BigDecimal ttftK,
            BigDecimal tpotK,
            boolean canSendToTest
    ) {
        public String level() {
            if (ttftLevel.equals(tpotLevel)) {
                return ttftLevel;
            }
            return "TTFT: " + ttftLevel + "; TPOT: " + tpotLevel;
        }

        public String status() {
            return "TTFT: " + ttftStatus + "; TPOT: " + tpotStatus;
        }

        CalibrationResult withFormulaFallback(BigDecimal ttftFallback, BigDecimal tpotFallback,
                BigDecimal ttftFallbackK, BigDecimal tpotFallbackK) {
            boolean ttftEstimated = ESTIMATE_LEVEL.equals(ttftLevel);
            boolean tpotEstimated = ESTIMATE_LEVEL.equals(tpotLevel);
            return new CalibrationResult(ttftEstimated ? ttftFallback : ttftMs, tpotEstimated ? tpotFallback : tpotMs,
                    ttftLevel, ttftStatus, tpotLevel, tpotStatus, usedTests,
                    ttftEstimated ? ttftFallbackK : ttftK, tpotEstimated ? tpotFallbackK : tpotK, canSendToTest);
        }
    }

    public CalibrationResult calibrate(AiModel model, Gpu gpu, CalculationRequestDto request, int tp, List<BenchmarkTest> catalogTests, BigDecimal formulaTtftMs, BigDecimal formulaTpotMs ) {
        return calibrate(model, gpu, request, tp, 1, catalogTests, formulaTtftMs, formulaTpotMs);
    }

    /**
     * stages – на скольких серверах копия (PP). Замеры берём только с тем же числом серверов:
     * копию на 2 серверах уточняют тесты на кластере из 2 узлов, обычную – тесты на одном сервере.
     */
    public CalibrationResult calibrate(AiModel model, Gpu gpu, CalculationRequestDto request, int tp, int stages,
            List<BenchmarkTest> catalogTests, BigDecimal formulaTtftMs, BigDecimal formulaTpotMs) {
        int pipelineStages = Math.max(1, stages);
        List<BenchmarkTest> available = catalogTests == null
                ? List.of()
                : catalogTests.stream()
                        .filter(Objects::nonNull)
                        .filter(test -> test.getSourceType() != null
                                && test.getSourceType() != TestSourceType.SIMULATOR
                                && test.getSourceType() != TestSourceType.UNVERIFIED_API)
                        .filter(test -> Math.max(1, test.getPipelineStages()) == pipelineStages)
                        // С выгрузкой в ОЗУ скорость ниже, чем у модели целиком в видеопамяти
                        .filter(test -> !test.isOffloaded())
                        .filter(test -> test.getModel() != null)
                        .filter(test -> test.getGpu() != null)
                        .toList();

        BenchmarkTest exact = available.stream()
                .filter(test -> isExact(test, model, gpu, request, tp))
                .filter(test -> validMeasurement(test.getTtftP99Ms()))
                .filter(test -> validMeasurement(test.getTpotP99Ms()))
                .max(LATEST_TEST_COMPARATOR)
                .orElse(null);

        if (exact != null) {
            return new CalibrationResult(
                    decimal(exact.getTtftP99Ms()),
                    decimal(exact.getTpotP99Ms()),
                    "Подтверждено тестом",
                    exactTestStatus(exact),
                    "Подтверждено тестом",
                    exactTestStatus(exact),
                    List.of(toDto(exact)),
                    coefficient(decimal(exact.getTtftP99Ms()), formulaTtftMs),
                    coefficient(decimal(exact.getTpotP99Ms()), formulaTpotMs),
                    // Перепроверить можно и измеренную конфигурацию; не даём только второй заявки (StandJobService)
                    true
            );
        }

        List<BenchmarkTest> gpuTests = available.stream()
                .filter(test -> Objects.equals(test.getGpu().getId(), gpu.getId()))
                .toList();
        List<BenchmarkTest> similar = gpuTests.stream().filter(test -> isSimilar(test, model, gpu, request, tp)).toList();
        boolean coarseCorrection = gpuTests.stream().filter(test -> isComparableByLoad(test, gpu, request))
                .anyMatch(test -> hasCoarseModelDifference(test.getModel(), model));
        String coarseWarning = coarseCorrection ? "Предупреждение: часть замеров исключена из-за другой архитектуры или различия в размере модели более чем в 2 раза." : "";
        List<BenchmarkTest> ttftTests = bestCohort(similar.stream()
                .filter(test -> validMeasurement(test.getTtftP99Ms()))
                .filter(test -> positiveFormula(formulaTtftForTest(test)))
                .toList());
        List<BenchmarkTest> tpotTests = bestCohort(similar.stream()
                .filter(test -> validMeasurement(test.getTpotP99Ms()))
                .filter(test -> positiveFormula(formulaTpotForTest(test)))
                .toList());
        BigDecimal ttftK = DEFAULT_K;
        BigDecimal tpotK = DEFAULT_K;
        BigDecimal ttft = formulaTtftMs;
        BigDecimal tpot = formulaTpotMs;
        String ttftLevel = ESTIMATE_LEVEL;
        String tpotLevel = ESTIMATE_LEVEL;
        String ttftStatus = explainEstimateReason(model, gpu, request, tp, gpuTests, ttftTests, "TTFT");
        String tpotStatus = explainEstimateReason(model, gpu, request, tp, gpuTests, tpotTests, "TPOT");

        List<BenchmarkTest> usedTests = new ArrayList<>();

        if (ttftTests.size() >= 3 && formulaTtftMs != null) {
            ttftK = median(ttftTests.stream().map(test -> coefficient(decimal(test.getTtftP99Ms()),formulaTtftForTest(test))).toList());
            ttft = formulaTtftMs.multiply(ttftK);
            ttftLevel = "С поправкой";
            ttftStatus = correctedStatus(ttftTests);
            usedTests.addAll(ttftTests);
        }

        if (tpotTests.size() >= 3 && formulaTpotMs != null) {
            tpotK = median(tpotTests.stream().map(test -> coefficient(decimal(test.getTpotP99Ms()),formulaTpotForTest(test))).toList());
            tpot = formulaTpotMs.multiply(tpotK);
            tpotLevel = "С поправкой";
            tpotStatus = correctedStatus(tpotTests);
            usedTests.addAll(tpotTests);
        }

        List<CalculationResponseDto.TestDto> usedDtos = usedTests.stream()
                .distinct()
                .sorted(Comparator.comparing(BenchmarkTest::getId, Comparator.nullsLast(Comparator.naturalOrder())))
                .map(this::toDto)
                .toList();

        if (!coarseWarning.isBlank()) {
            ttftStatus = ttftStatus + "; " + coarseWarning;
            tpotStatus = tpotStatus + "; " + coarseWarning;
        }

        return new CalibrationResult(
                ttft,
                tpot,
                ttftLevel,
                ttftStatus,
                tpotLevel,
                tpotStatus,
                usedDtos,
                ttftK,
                tpotK,
                // Отправить на тест можно всегда; не даём только второй заявки на ту же конфигурацию (StandJobService)
                true
        );
    }

    private boolean isExact(BenchmarkTest test, AiModel model, Gpu gpu, CalculationRequestDto request, int tp) {
        return Objects.equals(test.getModel().getId(), model.getId())
                && Objects.equals(test.getGpu().getId(), gpu.getId())
                && same(test.getWeightsPrecision(), request.weightsPrecision())
                && same(test.getKvPrecision(), request.kvPrecision())
                && Objects.equals(test.getTp(), tp)
                && withinTenPercent(test.getInputTokens(), request.load().inputTokens())
                && withinTenPercent(test.getOutputTokens(), request.load().outputTokens())
                && withinTenPercent(test.getConcurrency(), request.load().sessionsPerCopy());
    }

    private boolean isSimilar(BenchmarkTest test, AiModel model, Gpu gpu, CalculationRequestDto request, int tp) {
        return isComparableByLoad(test, gpu, request)
                && Objects.equals(test.getTp(), tp)
                && !hasCoarseModelDifference(test.getModel(), model);
    }

    private record BenchmarkConditions(String runtime, String version, Double requestRate) {
        static BenchmarkConditions from(BenchmarkTest test) {
            return new BenchmarkConditions(normalized(test.getRuntime()), normalized(test.getRuntimeVersion()),
                    test.getRequestRate());
        }

        private static String normalized(String text) {
            return text == null ? "" : text.trim().toLowerCase(Locale.ROOT);
        }
    }

    private List<BenchmarkTest> bestCohort(List<BenchmarkTest> similar) {
        return similar.stream().collect(Collectors.groupingBy(BenchmarkConditions::from)).values().stream()
                .max(Comparator.<List<BenchmarkTest>>comparingInt(List::size)
                        .thenComparing(tests -> tests.stream().max(LATEST_TEST_COMPARATOR).orElseThrow(), LATEST_TEST_COMPARATOR))
                .orElseGet(List::of);
    }

    private String exactTestStatus(BenchmarkTest test) {
        return "Измерено в тесте №" + test.getId() + " · " + describeConditions(test);
    }

    private String correctedStatus(List<BenchmarkTest> tests) {
        return "Медиана k по " + tests.size() + " похожим тестам · " + describeConditions(tests.getFirst());
    }

    private String describeConditions(BenchmarkTest test) {
        String rate = !validMeasurement(test.getRequestRate()) ? "RPS не задан"
                : decimal(test.getRequestRate()).stripTrailingZeros().toPlainString() + " заданных RPS";
        return test.getRuntime() + " " + test.getRuntimeVersion() + " · TP=" + test.getTp() + " · " + rate;
    }

    private boolean validMeasurement(Double ms) {
        return ms != null && Double.isFinite(ms) && ms > 0;
    }

    private boolean positiveFormula(BigDecimal value) {
        return value != null && value.signum() > 0;
    }

    private boolean isMoe(AiModel model) {
        return model.getActiveParamsMrd() != null && model.getParamsMrd() != null && model.getActiveParamsMrd() < model.getParamsMrd();
    }

    private boolean withinTenPercent(Integer actual, Integer expected) {
        if (actual == null || expected == null || expected <= 0) {
            return false;
        }

        BigDecimal difference = BigDecimal.valueOf(actual).subtract(BigDecimal.valueOf(expected)).abs();

        return difference.compareTo(BigDecimal.valueOf(expected).multiply(new BigDecimal("0.10"))) <= 0;
    }

    private boolean withinRange(Integer actual, Integer expected) {
        if (actual == null || expected == null || expected <= 0) {
            return false;
        }

        BigDecimal value = BigDecimal.valueOf(actual);
        BigDecimal min = BigDecimal.valueOf(expected).divide(TWO);
        BigDecimal max = BigDecimal.valueOf(expected).multiply(TWO);

        return value.compareTo(min) >= 0 && value.compareTo(max) <= 0;
    }

    private BigDecimal formulaTtftForTest(BenchmarkTest test) {
        AiModel model = test.getModel();
        Gpu gpu = test.getGpu();
        BigDecimal activeParams = activeParams(model);
        BigDecimal tflops = performanceForPrecision(gpu, test.getWeightsPrecision());

        if (activeParams == null
                || tflops == null
                || tflops.signum() <= 0
                || test.getTp() == null
                || test.getTp() <= 0
                || test.getInputTokens() == null) {
            return null;
        }

        return TWO
                .multiply(activeParams)
                .multiply(BILLION)
                .multiply(BigDecimal.valueOf(test.getInputTokens()))
                .divide(BigDecimal.valueOf(test.getTp()).multiply(tflops).multiply(TRILLION), SCALE, RoundingMode.HALF_UP)
                .multiply(THOUSAND);
    }

    private BigDecimal formulaTpotForTest(BenchmarkTest test) {
        AiModel model = test.getModel();
        Gpu gpu = test.getGpu();

        BigDecimal activeParams = activeParams(model);
        BigDecimal bandwidth = decimal(gpu.getMemoryBandwidthTbS());
        BigDecimal weightBytes = bytesPerElement(test.getWeightsPrecision());
        BigDecimal kvBytes = bytesPerElement(test.getKvPrecision());

        Integer kvLayersCount = model.getFullAttentionLayersCount() != null ? model.getFullAttentionLayersCount() : model.getLayersCount();

        if (activeParams == null
                || bandwidth == null
                || bandwidth.signum() <= 0
                || weightBytes == null
                || kvBytes == null
                || test.getTp() == null
                || test.getTp() <= 0
                || test.getConcurrency() == null
                || test.getInputTokens() == null
                || test.getOutputTokens() == null
                || kvLayersCount == null
                || model.getKvHeads() == null
                || model.getHeadSize() == null) {
            return null;
        }

        int effectiveKvHeads = Math.max(model.getKvHeads(), test.getTp());

        BigDecimal kvPerToken = TWO
                .multiply(BigDecimal.valueOf(kvLayersCount))
                .multiply(BigDecimal.valueOf(effectiveKvHeads))
                .multiply(BigDecimal.valueOf(model.getHeadSize()))
                .multiply(kvBytes);

        BigDecimal kvTotal = kvPerToken.multiply(BigDecimal.valueOf(test.getConcurrency())).multiply(BigDecimal.valueOf((long) test.getInputTokens() + test.getOutputTokens()));

        BigDecimal memoryWork = activeParams.multiply(BILLION).multiply(weightBytes).add(kvTotal);

        return memoryWork.divide(BigDecimal.valueOf(test.getTp()).multiply(bandwidth).multiply(TRILLION), SCALE, RoundingMode.HALF_UP).multiply(THOUSAND);
    }

    private BigDecimal activeParams(AiModel model) {
        Double active = model.getActiveParamsMrd() == null ? model.getParamsMrd() : model.getActiveParamsMrd();

        return active == null ? null : BigDecimal.valueOf(active);
    }

    private BigDecimal performanceForPrecision(Gpu gpu, String precision) {
        if (precision == null) {
            return null;
        }

        return switch (precision.trim().toUpperCase()) {
            case "FP8" -> decimal(gpu.getTflopsFp8());
            // INT8 – целочисленные ядра, скорость своя (у A100 FP8 нет, у Blackwell Ultra INT8 медленнее)
            case "INT8" -> decimal(gpu.getTopsInt8());
            case "FP4", "NVFP4" -> decimal(gpu.getTflopsFp4());
            // AWQ и GPTQ сжимают только веса, умножение идёт в FP16
            case "FP16", "BF16", "INT4" -> decimal(gpu.getTflopsFp16());
            default -> null;
        };
    }

    private BigDecimal bytesPerElement(String precision) {
        if (precision == null) {
            return null;
        }

        return switch (precision.trim().toUpperCase()) {
            case "FP16", "BF16" -> new BigDecimal("2");
            case "FP8", "INT8" -> BigDecimal.ONE;
            case "FP4", "NVFP4", "INT4" -> new BigDecimal("0.5");
            default -> null;
        };
    }

    private BigDecimal coefficient(BigDecimal measured, BigDecimal formula) {
        if (measured == null || formula == null || formula.signum() <= 0) {
            return null;
        }
        return measured.divide(formula, SCALE, RoundingMode.HALF_UP);
    }

    private BigDecimal median(List<BigDecimal> values) {
        List<BigDecimal> sorted = values.stream().filter(Objects::nonNull).sorted().toList();

        if (sorted.isEmpty()) {
            return DEFAULT_K;
        }

        int size = sorted.size();

        if (size % 2 == 1) {
            return sorted.get(size / 2);
        }

        return sorted.get(size / 2 - 1).add(sorted.get(size / 2)).divide(TWO, SCALE, RoundingMode.HALF_UP);
    }

    private BigDecimal decimal(Double value) {
        return value == null ? null : BigDecimal.valueOf(value);
    }

    private boolean same(String first, String second) {
        return first != null && second != null && first.trim().equalsIgnoreCase(second.trim());
    }

    private CalculationResponseDto.TestDto toDto(BenchmarkTest test) {
        return new CalculationResponseDto.TestDto(
                test.getId(),
                test.getRuntime() + " " + test.getRuntimeVersion(),
                test.getSourceType().name(),
                decimal(test.getTtftP50Ms()),
                decimal(test.getTtftP90Ms()),
                decimal(test.getTtftP99Ms()),
                decimal(test.getTpotP50Ms()),
                decimal(test.getTpotP90Ms()),
                decimal(test.getTpotP99Ms()),
                decimal(test.getRequestRate()),
                decimal(test.getOutputThroughput())
        );
    }

    private boolean isComparableByLoad(BenchmarkTest test, Gpu gpu, CalculationRequestDto request) {
        return Objects.equals(test.getGpu().getId(), gpu.getId())
                && same(test.getWeightsPrecision(), request.weightsPrecision())
                && same(test.getKvPrecision(), request.kvPrecision())
                && withinRange(test.getInputTokens(), request.load().inputTokens())
                && withinRange(test.getOutputTokens(), request.load().outputTokens())
                && withinRange(test.getConcurrency(), request.load().sessionsPerCopy());
    }

    private boolean hasCoarseModelDifference(AiModel testModel, AiModel targetModel) {
        if (isMoe(testModel) != isMoe(targetModel)) {
            return true;
        }

        if (testModel.getParamsMrd() == null || targetModel.getParamsMrd() == null
                || testModel.getParamsMrd() <= 0 || targetModel.getParamsMrd() <= 0) {
            return false;
        }

        BigDecimal testSize = BigDecimal.valueOf(testModel.getParamsMrd());
        BigDecimal targetSize = BigDecimal.valueOf(targetModel.getParamsMrd());

        BigDecimal ratio = testSize.divide(targetSize, SCALE, RoundingMode.HALF_UP);

        return ratio.compareTo(TWO) > 0 || ratio.compareTo(BigDecimal.ONE.divide(TWO, SCALE, RoundingMode.HALF_UP)) < 0;
    }

    private String explainEstimateReason(
            AiModel model,
            Gpu gpu,
            CalculationRequestDto request,
            int tp,
            List<BenchmarkTest> gpuTests,
            List<BenchmarkTest> metricTests,
            String metricName
    ) {
        String gpuName = gpu.getName() != null && !gpu.getName().isBlank() ? gpu.getName() : "этой GPU";
        if (gpuTests.isEmpty()) {
            return "Для " + gpuName + " нет эталонных тестов в каталоге – используется формула";
        }
        if (metricTests.size() >= 3) {
            return "Найдены похожие тесты (" + metricTests.size() + "), но для расчёта формулы " + metricName + " не хватает характеристик GPU";
        }

        StringBuilder similarPart = new StringBuilder("подходящих похожих тестов: ")
                .append(metricTests.size())
                .append(" из 3");
        if (metricTests.size() < gpuTests.size()) {
            List<String> rejectReasons = collectSimilarRejectReasons(model, request, tp, gpuTests, metricTests, metricName);
            if (!rejectReasons.isEmpty()) {
                similarPart.append(" (остальные отсеяны: ").append(String.join(", ", rejectReasons)).append(")");
            }
        }

        BenchmarkTest sameModelTest = gpuTests.stream()
                .filter(test -> Objects.equals(test.getModel().getId(), model.getId()))
                .max(LATEST_TEST_COMPARATOR)
                .orElse(null);

        if (sameModelTest != null) {
            List<String> diffs = collectExactMismatches(sameModelTest, request, tp, metricName);
            if (!diffs.isEmpty()) {
                return "На " + gpuName + " есть тест этой модели (№" + sameModelTest.getId()
                        + "), но для точного совпадения не подходит: " + String.join("; ", diffs)
                        + ". Поправка не применена (" + similarPart + "); используется формула";
            }
        }

        return "На " + gpuName + " есть тесты (" + gpuTests.size()
                + "), но точного теста этой модели нет; " + similarPart + "; используется формула";
    }

    private List<String> collectExactMismatches(
            BenchmarkTest test,
            CalculationRequestDto request,
            int tp,
            String metricName
    ) {
        List<String> diffs = new ArrayList<>();
        boolean missingMetric = "TTFT".equals(metricName)
                ? !validMeasurement(test.getTtftP99Ms())
                : !validMeasurement(test.getTpotP99Ms());
        if (missingMetric) {
            diffs.add("нет значения " + metricName + " p99");
        }
        if (!Objects.equals(test.getTp(), tp)) {
            diffs.add("TP " + valueOrMissing(test.getTp()) + " вместо " + tp);
        }
        if (!same(test.getWeightsPrecision(), request.weightsPrecision())
                || !same(test.getKvPrecision(), request.kvPrecision())) {
            diffs.add("точность " + precisionPair(test.getWeightsPrecision(), test.getKvPrecision())
                    + " вместо " + precisionPair(request.weightsPrecision(), request.kvPrecision()));
        }
        if (!withinTenPercent(test.getInputTokens(), request.load().inputTokens())
                || !withinTenPercent(test.getOutputTokens(), request.load().outputTokens())) {
            diffs.add("запрос/ответ " + tokensPair(test.getInputTokens(), test.getOutputTokens())
                    + " вместо " + tokensPair(request.load().inputTokens(), request.load().outputTokens()) + " (±10%)");
        }
        if (!withinTenPercent(test.getConcurrency(), request.load().sessionsPerCopy())) {
            diffs.add("параллельность " + valueOrMissing(test.getConcurrency())
                    + " вместо " + valueOrMissing(request.load().sessionsPerCopy()) + " (±10%)");
        }
        return diffs;
    }

    private List<String> collectSimilarRejectReasons(
            AiModel model,
            CalculationRequestDto request,
            int tp,
            List<BenchmarkTest> gpuTests,
            List<BenchmarkTest> metricTests,
            String metricName
    ) {
        java.util.Set<BenchmarkTest> acceptedSet = new java.util.HashSet<>(metricTests);
        java.util.LinkedHashMap<String, Integer> counts = new java.util.LinkedHashMap<>();
        for (BenchmarkTest test : gpuTests) {
            if (acceptedSet.contains(test)) {
                continue;
            }
            String reason;
            if (!same(test.getWeightsPrecision(), request.weightsPrecision())
                    || !same(test.getKvPrecision(), request.kvPrecision())) {
                reason = "другая точность";
            } else if (isMoe(test.getModel()) != isMoe(model)) {
                reason = "другая архитектура (MoE/Dense)";
            } else if (hasCoarseModelDifference(test.getModel(), model)) {
                reason = "размер модели отличается более чем в 2 раза";
            } else if (!withinRange(test.getInputTokens(), request.load().inputTokens())
                    || !withinRange(test.getOutputTokens(), request.load().outputTokens())) {
                reason = "длина запроса/ответа вне диапазона 0,5×–2×";
            } else if (!withinRange(test.getConcurrency(), request.load().sessionsPerCopy())) {
                reason = "параллельность вне диапазона " + halfToDoubleRange(request.load().sessionsPerCopy());
            } else if (!Objects.equals(test.getTp(), tp)) {
                reason = "другое число GPU на копию (TP)";
            } else if ("TTFT".equals(metricName)
                    ? (!validMeasurement(test.getTtftP99Ms()) || !positiveFormula(formulaTtftForTest(test)))
                    : (!validMeasurement(test.getTpotP99Ms()) || !positiveFormula(formulaTpotForTest(test)))) {
                reason = "нет " + metricName + " p99 или данных для формулы";
            } else {
                reason = "другой движок, версия или заданный RPS";
            }
            counts.merge(reason, 1, Integer::sum);
        }
        return counts.entrySet().stream()
                .sorted(java.util.Map.Entry.<String, Integer>comparingByValue().reversed())
                .limit(3)
                .map(java.util.Map.Entry::getKey)
                .toList();
    }

    private static String valueOrMissing(Integer value) {
        return value == null ? "нет данных" : String.valueOf(value);
    }

    private static String precisionPair(String weights, String kv) {
        return (weights == null ? "?" : weights) + "/" + (kv == null ? "?" : kv);
    }

    private static String tokensPair(Integer in, Integer out) {
        return valueOrMissing(in) + "/" + valueOrMissing(out);
    }

    private static String halfToDoubleRange(Integer expected) {
        if (expected == null || expected <= 0) {
            return "0,5×–2×";
        }
        BigDecimal min = BigDecimal.valueOf(expected).divide(TWO).stripTrailingZeros();
        BigDecimal max = BigDecimal.valueOf(expected).multiply(TWO).stripTrailingZeros();
        return min.toPlainString() + "–" + max.toPlainString();
    }
}
