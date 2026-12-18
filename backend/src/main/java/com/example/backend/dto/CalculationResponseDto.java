package com.example.backend.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Результат расчёта конфигурации AI")
public record CalculationResponseDto(
        Long id,
        Instant createdAt,
        String author,
        String scenario,
        Long settingsVersionId,
        String applicationVersion,

        @Schema(description = "Выбранный вариант конфигурации")
        CandidateDto selected,

        @Schema(description = "Все подходящие варианты, отсортированные по TCO")
        List<CandidateDto> candidates,

        @Schema(description = "Отброшенные варианты")
        List<RejectedCandidateDto> rejectedCandidates,

        @Schema(description = "Итоговые показатели")
        ResultDto result,

        @Schema(description = "Исходные параметры расчёта для повторного открытия и редактирования")
        CalculationRequestDto request,

        @Schema(description = "Полное число подходящих вариантов до усечения выдачи")
        Integer totalCandidates,

        @Schema(description = "Полное число отброшенных вариантов до усечения выдачи")
        Integer totalRejectedCandidates
) {

    public CalculationResponseDto(
            Long id,
            Instant createdAt,
            String author,
            String scenario,
            Long settingsVersionId,
            String applicationVersion,
            CandidateDto selected,
            List<CandidateDto> candidates,
            List<RejectedCandidateDto> rejectedCandidates,
            ResultDto result,
            CalculationRequestDto request
    ) {
        this(
                id,
                createdAt,
                author,
                scenario,
                settingsVersionId,
                applicationVersion,
                selected,
                candidates,
                rejectedCandidates,
                result,
                request,
                candidates == null ? 0 : candidates.size(),
                rejectedCandidates == null ? 0 : rejectedCandidates.size()
        );
    }

    public CalculationResponseDto sliceCandidates(Integer limit) {
        if (limit == null || limit <= 0) {
            return this;
        }
        int fullCandidates = totalCandidates != null ? totalCandidates : (candidates == null ? 0 : candidates.size());
        int fullRejected = totalRejectedCandidates != null
                ? totalRejectedCandidates
                : (rejectedCandidates == null ? 0 : rejectedCandidates.size());

        List<CandidateDto> slicedCandidates;
        if (candidates == null || candidates.isEmpty()) {
            slicedCandidates = List.of();
        } else if (candidates.size() <= limit) {
            List<CandidateDto> indexed = new ArrayList<>(candidates.size());
            for (int i = 0; i < candidates.size(); i++) {
                CandidateDto c = candidates.get(i);
                indexed.add(c.candidateIndex() != null ? c : c.withCandidateIndex(i));
            }
            slicedCandidates = List.copyOf(indexed);
        } else {
            // Pass 1: первый (самый дешёвый по TCO) вариант каждой уникальной GPU, чтобы сразу показать все линейки карт
            Set<Integer> chosenIndices = new LinkedHashSet<>();
            Set<String> seenGpus = new HashSet<>();
            for (int i = 0; i < candidates.size() && chosenIndices.size() < limit; i++) {
                CandidateDto c = candidates.get(i);
                String gpuKey = gpuIdentityKey(c.gpuId(), c.gpuName(), i);
                if (seenGpus.add(gpuKey)) {
                    chosenIndices.add(i);
                }
            }
            // Pass 2: добираем оставшиеся лучшие по TCO строки до limit
            for (int i = 0; i < candidates.size() && chosenIndices.size() < limit; i++) {
                chosenIndices.add(i);
            }
            List<Integer> sortedIndices = new ArrayList<>(chosenIndices);
            Collections.sort(sortedIndices);
            List<CandidateDto> indexed = new ArrayList<>(sortedIndices.size());
            for (int idx : sortedIndices) {
                CandidateDto c = candidates.get(idx);
                indexed.add(c.candidateIndex() != null ? c : c.withCandidateIndex(idx));
            }
            slicedCandidates = List.copyOf(indexed);
        }

        List<RejectedCandidateDto> slicedRejected = rejectedCandidates == null || rejectedCandidates.size() <= limit
                ? rejectedCandidates
                : List.copyOf(rejectedCandidates.subList(0, limit));
        return new CalculationResponseDto(
                id,
                createdAt,
                author,
                scenario,
                settingsVersionId,
                applicationVersion,
                selected,
                slicedCandidates,
                slicedRejected,
                result,
                request,
                fullCandidates,
                fullRejected
        );
    }

    public static String gpuIdentityKey(Long gpuId, String gpuName, int fallbackIndex) {
        if (gpuId != null) {
            return "id:" + gpuId;
        }
        if (gpuName != null && !gpuName.isBlank()) {
            return "name:" + gpuName.trim().toLowerCase(Locale.ROOT);
        }
        return "idx:" + fallbackIndex;
    }

    public record CandidateDto(
            Long modelId,
            String modelName,
            Long gpuId,
            String gpuName,
            Long platformId,
            String platformName,
            Integer tp,
            Integer gpuCount,
            List<TestDto> tests,
            Integer totalCards,
            Integer servers,
            Integer racks,
            BigDecimal totalPowerKw,
            BigDecimal ttftP99Ms,
            BigDecimal tpotP99Ms,
            BigDecimal achievedRps,
            String speedLevel,
            String speedStatus,
            BigDecimal capexRub,
            BigDecimal totalTcoRub,
            MemoryDto memory,
            PerformanceDto performance,
            Integer sessionsPerCopy,
            /** Размещение и предупреждения этого кандидата – чтобы детали строки и плашки были у каждого. */
            PlacementDto placement,
            List<String> warnings,
            Integer candidateIndex
    ) {
        public CandidateDto(
                Long modelId,
                String modelName,
                Long gpuId,
                String gpuName,
                Long platformId,
                String platformName,
                Integer tp,
                Integer gpuCount,
                List<TestDto> tests,
                Integer totalCards,
                Integer servers,
                Integer racks,
                BigDecimal totalPowerKw,
                BigDecimal ttftP99Ms,
                BigDecimal tpotP99Ms,
                BigDecimal achievedRps,
                String speedLevel,
                String speedStatus,
                BigDecimal capexRub,
                BigDecimal totalTcoRub,
                MemoryDto memory,
                PerformanceDto performance,
                Integer sessionsPerCopy,
                PlacementDto placement,
                List<String> warnings
        ) {
            this(
                    modelId, modelName, gpuId, gpuName, platformId, platformName, tp, gpuCount, tests,
                    totalCards, servers, racks, totalPowerKw, ttftP99Ms, tpotP99Ms, achievedRps,
                    speedLevel, speedStatus, capexRub, totalTcoRub, memory, performance,
                    sessionsPerCopy, placement, warnings, null
            );
        }

        public CandidateDto withCandidateIndex(int index) {
            return new CandidateDto(
                    modelId, modelName, gpuId, gpuName, platformId, platformName, tp, gpuCount, tests,
                    totalCards, servers, racks, totalPowerKw, ttftP99Ms, tpotP99Ms, achievedRps,
                    speedLevel, speedStatus, capexRub, totalTcoRub, memory, performance,
                    sessionsPerCopy, placement, warnings, index
            );
        }
    }

    public record TestDto(
            Long id,
            String name,
            String sourceType,
            BigDecimal ttftP50Ms,
            BigDecimal ttftP90Ms,
            BigDecimal ttftP99Ms,
            BigDecimal tpotP50Ms,
            BigDecimal tpotP90Ms,
            BigDecimal tpotP99Ms,
            BigDecimal rps,
            BigDecimal throughput
    ) {}

    public record RejectedCandidateDto(
            Long gpuId,
            String gpuName,
            Long platformId,
            String platformName,
            Integer tp,
            String code,
            String reason,
            /** Сколько видеопамяти не хватает (ГБ) – для оценки выгрузки весов в ОЗУ; null – не про память. */
            java.math.BigDecimal missingMemoryGb,
            /** Вес модели при этой точности (ГБ) – выгрузка не поможет, если не хватает больше. */
            java.math.BigDecimal weightsGb
    ) {}

    public record ResultDto(
            MemoryDto memory,
            PerformanceDto performance,
            PlacementDto placement,
            CostDto cost,
            List<YearCostDto> yearlyCosts,
            List<String> warnings,
            MemoryAlternativesDto alternatives
    ) {
        public ResultDto(
                MemoryDto memory,
                PerformanceDto performance,
                PlacementDto placement,
                CostDto cost,
                List<YearCostDto> yearlyCosts,
                List<String> warnings
        ) {
            this(memory, performance, placement, cost, yearlyCosts, warnings, null);
        }

        public ResultDto(
                MemoryDto memory,
                PerformanceDto performance,
                PlacementDto placement,
                CostDto cost,
                List<YearCostDto> yearlyCosts
        ) {
            this(memory, performance, placement, cost, yearlyCosts, List.of(), null);
        }
    }

    @Schema(description = "Альтернативные варианты размещения модели")
    public record MemoryAlternativesDto(
            Fp8AlternativeDto fp8,
            Integer maxFittingContextTokens,
            Integer maxFittingInputTokens,
            Integer maxFittingOutputTokens,
            Integer recommendedCardsPerServer,
            Integer additionalCardsForMemory,
            Boolean fitsWithRecommendedCards,
            BigDecimal availableMemoryWithRecommendedCardsGb,
            BigDecimal missingMemoryWithRecommendedCardsGb,
            /** Более лёгкие точности весов: поместится ли модель и при скольких GPU в сервере. */
            List<QuantizationAlternativeDto> quantized,
            /** Своё оборудование не держит нагрузку: какие настройки помогут без докупки железа. */
            List<SettingAlternativeDto> settingChanges
    ) {
        public MemoryAlternativesDto withSettingChanges(List<SettingAlternativeDto> changes) {
            return new MemoryAlternativesDto(fp8, maxFittingContextTokens, maxFittingInputTokens,
                    maxFittingOutputTokens, recommendedCardsPerServer, additionalCardsForMemory,
                    fitsWithRecommendedCards, availableMemoryWithRecommendedCardsGb,
                    missingMemoryWithRecommendedCardsGb, quantized, changes);
        }

        public static MemoryAlternativesDto onlySettingChanges(List<SettingAlternativeDto> changes) {
            return new MemoryAlternativesDto(null, null, null, null, null, null, null, null, null, null, changes);
        }
    }

    @Schema(description = "Другие точности весов или KV-кэша на том же оборудовании: полный пересчёт")
    public record SettingAlternativeDto(
            String weightsPrecision,
            String kvPrecision,
            /** Оборудования хватает с этими настройками. */
            Boolean sufficient,
            /** Поток и сессии на имеющемся оборудовании. */
            BigDecimal rps,
            Integer sessions,
            /** Сколько серверов всё равно придётся докупить. */
            Integer additionalServers,
            BigDecimal ttftMs,
            BigDecimal tpotMs,
            /** У модели в каталоге есть такой вариант весов. */
            Boolean modelHasVariant
    ) {}

    @Schema(description = "Модель с весами в другой точности: сколько памяти и при скольких GPU помещается")
    public record QuantizationAlternativeDto(
            String weightsPrecision,
            String kvPrecision,
            BigDecimal totalGb,
            /** Помещается на текущем числе GPU в сервере. */
            Boolean fitsNow,
            /** Наименьшее число GPU в сервере, при котором помещается; null – не помещается и на максимуме. */
            Integer cardsPerServer,
            /** Карта считает эту точность (INT4 – в 16 битах). */
            Boolean gpuSupported,
            /** У модели в каталоге есть такой вариант весов. */
            Boolean modelHasVariant
    ) {}

    @Schema(description = "Результат перехода на FP8")
    public record Fp8AlternativeDto(
            String weightsPrecision,
            String kvPrecision,
            BigDecimal weightsGb,
            BigDecimal kvGb,
            BigDecimal totalGb,
            BigDecimal availableGb,
            BigDecimal missingGb,
            Boolean fits,
            BigDecimal ttftMs,
            BigDecimal tpotMs
    ) {}

    public record MemoryDto(
            BigDecimal weightsGb,
            BigDecimal kvGb,
            BigDecimal totalGb,
            BigDecimal availableGb
    ) {}

    public record PerformanceDto(
            BigDecimal ttftMs,
            BigDecimal tpotMs,
            String speedLevel,
            String speedStatus,
            BigDecimal rps,
            BigDecimal throughput,
            BigDecimal targetRps,
            BigDecimal achievedRps,
            List<TestDto> usedTests,
            BigDecimal ttftK,
            BigDecimal tpotK,

            String ttftLevel,
            String ttftStatus,
            String tpotLevel,
            String tpotStatus,
            boolean canSendToTest
    ) {}

    public record PlacementDto(
            Integer rpsCopies,
            Integer sessionCopies,
            Integer reserveCopies,
            Integer totalCopies,
            Integer cardsPerCopy,
            Integer totalCards,
            Integer copiesPerServer,
            Integer servers,
            BigDecimal serverPowerKw,
            Integer serversPerRack,
            Integer racks,
            BigDecimal totalPowerKw,
            Integer existingServers,
            Integer additionalServers,
            Integer additionalCards,
            Boolean equipmentSufficient,
            /** Серверов в стойке по питанию и по месту; в стойку идёт меньшее. */
            Integer serversPerRackByPower,
            Integer serversPerRackBySpace,
            Integer serverHeightU,
            /** Высота платформы не указана в каталоге – оценена по слотам и форм-фактору. */
            Boolean serverHeightEstimated,
            /** На скольких серверах одна копия (PP); 1 – копия в одном сервере. */
            Integer serversPerCopy
    ) {
        public PlacementDto(Integer rpsCopies, Integer sessionCopies, Integer reserveCopies, Integer totalCopies,
                Integer cardsPerCopy, Integer totalCards, Integer copiesPerServer, Integer servers,
                BigDecimal serverPowerKw, Integer serversPerRack, Integer racks, BigDecimal totalPowerKw,
                Integer existingServers, Integer additionalServers, Integer additionalCards,
                Boolean equipmentSufficient, Integer serversPerRackByPower, Integer serversPerRackBySpace,
                Integer serverHeightU, Boolean serverHeightEstimated) {
            this(rpsCopies, sessionCopies, reserveCopies, totalCopies, cardsPerCopy, totalCards, copiesPerServer,
                    servers, serverPowerKw, serversPerRack, racks, totalPowerKw, existingServers, additionalServers,
                    additionalCards, equipmentSufficient, serversPerRackByPower, serversPerRackBySpace,
                    serverHeightU, serverHeightEstimated, 1);
        }

        /** Сколько копий целиком встаёт на servers серверов. */
        public int copiesOn(int servers) {
            if (serversPerCopy != null && serversPerCopy > 1) {
                return servers / serversPerCopy;
            }
            return copiesPerServer == null ? 0 : servers * copiesPerServer;
        }
    }

    public record CostDto(
            BigDecimal capexRub,
            BigDecimal electricityPerYearRub,
            BigDecimal warrantyPerYearRub,
            BigDecimal otherCostsPerYearRub,
            Integer horizonYears,
            BigDecimal totalTcoRub,
            List<CostItemDto> costItems
    ) {}

    public record CostItemDto(
            String name,
            String calculationType,
            BigDecimal perYearRub,
            BigDecimal totalRub
    ) {}

    public record YearCostDto(
            Integer year,
            BigDecimal capexRub,
            BigDecimal electricityRub,
            BigDecimal warrantyRub,
            BigDecimal otherCostsRub,
            BigDecimal totalRub
    ) {}
}