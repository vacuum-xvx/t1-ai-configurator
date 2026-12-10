package com.example.backend.service.csvservice;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.Reader;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.AiModelRequestDto;
import com.example.backend.dto.BenchmarkTestRequestDto;
import com.example.backend.dto.ConfigurationBenchmarkTestDto;
import com.example.backend.dto.GpuConfigurationRequestDto;
import com.example.backend.dto.GpuRequestDto;
import com.example.backend.dto.ImportReportDto;
import com.example.backend.dto.ServerPlatformRequestDto;
import com.example.backend.entity.ConfigurationType;
import com.example.backend.entity.TestSourceType;
import com.example.backend.service.AiModelService;
import com.example.backend.service.BenchmarkTestService;
import com.example.backend.service.GpuConfigurationService;
import com.example.backend.service.GpuService;
import com.example.backend.service.ServerPlatformService;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class CsvImportService {

    private final AiModelService aiModelService;
    private final GpuService gpuService;
    private final GpuConfigurationService configurationService;
    private final Validator validator;
    private final ServerPlatformService platformService;
    private final AiModelService modelService;
    private final BenchmarkTestService benchmarkTestService;

    public ImportReportDto importModels(MultipartFile file) {
        ImportReportDto report = new ImportReportDto();
        Set<String> importedNames = new HashSet<>();

        processFile(file, report, (record, headers) -> {
            AiModelRequestDto dto = mapModel(record, headers);
            validate(dto);
            checkDuplicateName(dto.getName(), importedNames);
            boolean exists = aiModelService.existsByName(dto.getName());
            aiModelService.saveOrUpdate(dto);
            return exists;
        }, Set.of(
                "название", "название_модели", "name",
                "разработчик", "developer",
                "параметры_млрд", "paramsMrd",
                "макс_контекст_токенов", "maxContextTokens",
                "модальность", "модальность_входа", "модальность_выхода",
                // «точность_весов» – старое название колонки, так подписаны data/1models.csv и выгрузки до переименования
                "варианты_точности", "вариант_точности", "точность_весов", "precisions",
                "число_слоёв", "число_слоев", "layersCount",
                "число_слоёв_полным_вниманием",
                "число_слоев_полным_вниманием",
                "fullAttentionLayersCount",
                "число_слоёв_линейным_вниманием",
                "число_слоев_линейным_вниманием",
                "linearAttentionLayersCount",
                "число_голов_внимания", "attentionHeads",
                "kv_голов", "число_kv_голов", "kvHeads",
                "размер_головы", "headSize",
                "источник", "source",
                "дата", "дата_проверки", "sourceDate",
                "hfId", "hf_id",
                "активные_параметры_млрд", "activeParamsMrd",
                "метод_квантования", "quantization_method", "quantizationMethod"
        ));
        return report;
    }

    public ImportReportDto importGpus(MultipartFile file) {
        ImportReportDto report = new ImportReportDto();
        Set<String> importedNames = new HashSet<>();

        processFile(file, report, (record, headers) -> {
            GpuRequestDto dto = mapGpu(record, headers);
            validate(dto);
            checkDuplicateName(dto.getName(), importedNames);
            boolean exists = gpuService.existsByName(dto.getName());
            gpuService.saveOrUpdate(dto);
            return exists;
        }, Set.of(
                "название", "gpu", "название_gpu", "name",
                "память_гб", "vramGb",
                "пропускная_способность_тб_с",
                "пропускная_способность_памяти_тб_с",
                "memoryBandwidthTbS",
                "tflops_fp16", "fp16_bf16_tflops", "tflopsFp16",
                "tflops_fp8", "fp8_tflops", "tflopsFp8",
                "tflops_fp4", "fp4_tflops", "tflopsFp4",
                "tops_int8", "int8_tops", "topsInt8",
                "мощность_вт", "мощность_gpu_вт", "powerW",
                "форм_фактор", "formFactor",
                "цена_руб", "priceRub",
                "поддерживаемые_точности", "supportedPrecisions",
                "источник", "источник_характеристик", "source",
                "дата", "дата_проверки", "sourceDate",
                "источник_цены", "priceSource",
                "дата_цены", "дата_проверки_цены", "priceDate"
        ));

        return report;
    }

    public ImportReportDto importConfigurations(MultipartFile file) {
        ImportReportDto report = new ImportReportDto();
        Set<String> importedNames = new HashSet<>();

        processFile(file, report, (record, headers) -> {
                GpuConfigurationRequestDto dto = mapConfiguration(record, headers);
                validate(dto);
                checkDuplicateName(dto.getName(), importedNames);
                boolean exists = configurationService.existsByName(dto.getName());
                configurationService.saveOrUpdate(dto);
                return exists;
        }, Set.of(
                "название", "название_модели", "модель",
                "название_конфигурации", "name",
                "тип_конфигурации", "configurationType",
                "тип_нагрузки", "сценарий", "loadType",
                "gpu", "gpu_или_система", "gpuName",
                "карт_в_сервере", "gpu_в_сервере", "cardsPerServer",
                "серверов", "servers",
                "лимит_стойки_квт", "rackLimitKw",
                "платформа_id", "platformId",
                "платформа", "серверная_платформа", "platformName",
                "модель_id", "modelId",
                "tp",
                "точность_весов", "weightsPrecision",
                "точность_kv", "kvPrecision",
                "тесты_id", "testIds",
                "источник", "source",
                "дата", "дата_проверки", "sourceDate",
                "метод_квантования", "quantization_method", "quantizationMethod",
                "количество_gpu",
                "среда_выполнения",
                "версия_среды_выполнения",
                "входные_токены",
                "выходные_токены",
                "конкурентность",
                "частота_запросов_запр_с",
                "количество_запросов",
                "количество_прогревочных_запросов",
                "ttft_p50_мс",
                "ttft_p90_мс",
                "ttft_p99_мс",
                "tpot_p50_мс",
                "tpot_p90_мс",
                "tpot_p99_мс",
                "itl_p99_мс",
                "e2e_p99_мс",
                "пропускная_способность_генерации_ток_с",
                "пропускная_способность_запросов_запр_с",
                "пиковая_vram_гб",
                "тип_источника",
                "ссылка_на_источник",
                "дата_замера",
                "комментарий"
        ));

        return report;
    }

    public ImportReportDto importPlatforms(MultipartFile file) {
        ImportReportDto report = new ImportReportDto();
        Set<String> importedNames = new HashSet<>();

        processFile(file, report, (record, headers) -> {
            ServerPlatformRequestDto dto = mapPlatform(record, headers);
            validate(dto);
            checkDuplicateName(dto.getName(), importedNames);
            boolean exists = platformService.existsByName(dto.getName());
            platformService.saveOrUpdate(dto);
            return exists;
        }, Set.of(
                "название", "name",
                "производитель", "manufacturer",
                "слотов_gpu", "gpuSlots",
                "форм_фактор_gpu", "gpuFormFactor",
                "nvlink",
                "высота_u", "heightU",
                "модель_cpu", "cpuModel",
                "озу_гб", "ramGb",
                "накопители", "storage",
                "объём_дисков_тб", "объем_дисков_тб", "storageTb",
                "сеть", "network",
                "связь_карт", "interconnect",
                "заказчик", "customer",
                "gpu", "gpu_в_сервере", "gpuName",
                "карт_в_сервере", "gpuCount",
                "серверов_у_заказчика", "serverCount",
                "число_cpu", "cpuCount",
                "tdp_cpu_вт", "cpuTdpW",
                "прочая_мощность_вт", "otherPowerW",
                "цена_без_gpu_руб", "priceWithoutGpuRub",
                "источник", "source",
                "дата_источника", "sourceDate",
                "комментарий", "comment"
        ));
        return report;
    }

    public ImportReportDto importTests(MultipartFile file) {
        ImportReportDto report = new ImportReportDto();

        processFile(file, report, (record, headers) -> {
            BenchmarkTestRequestDto dto = mapTest(record, headers);
            validate(dto);
            benchmarkTestService.create(dto);
            return false;
        }, Set.of(
                "название_модели",
                "название_gpu",
                "название_платформы",
                "id_модели",
                "id_gpu",
                "id_платформы",
                "количество_gpu",
                "карт_в_сервере",
                "tp",
                "среда_выполнения",
                "версия_среды_выполнения",
                "точность_весов",
                "точность_kv",
                "входные_токены",
                "выходные_токены",
                "конкурентность",
                "частота_запросов_запр_с",
                "количество_запросов",
                "количество_прогревочных_запросов",
                "ttft_p50_мс",
                "ttft_p90_мс",
                "ttft_p99_мс",
                "tpot_p50_мс",
                "tpot_p90_мс",
                "tpot_p99_мс",
                "itl_p99_мс",
                "e2e_p99_мс",
                "пропускная_способность_генерации_ток_с",
                "пропускная_способность_запросов_запр_с",
                "пиковая_vram_гб",
                "тип_источника",
                "ссылка_на_источник",
                "дата_замера",
                "комментарий"
        ));

        return report;
    }

    private Long parseLong(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }

        try {
            return Long.parseLong(value.trim());
        } catch (NumberFormatException exception) {
            throw new IllegalArgumentException(
                    "ID должен быть целым числом"
            );
        }
    }

        private List<Long> parseLongList(String value) {
        List<Long> result = new ArrayList<>();

        if (value == null || value.isBlank()) {
                return result;
        }

        for (String item : value.split(";")) {
                if (item.isBlank()) {
                continue;
                }

                Long id = parseLong(item.trim());

                if (id == null || id <= 0) {
                throw new IllegalArgumentException(
                        "ID теста должен быть положительным числом"
                );
                }

                result.add(id);
        }

        return result;
        }

        private boolean hasHeader(List<String> headers, String... aliases) {
        for (String header : headers) {
                for (String alias : aliases) {
                if (normalize(header).equals(normalize(alias))) {
                        return true;
                }
                }
        }

        return false;
    }

    private void checkDuplicateName(String name, Set<String> importedNames) {
        String normalizedName = name.trim().toLowerCase(Locale.ROOT);

        if (!importedNames.add(normalizedName)) {
            throw new IllegalArgumentException(
                    "Название '" + name + "' повторяется в файле"
            );
        }
    }

    private void processFile(MultipartFile file, ImportReportDto report, RowProcessor processor, Set<String> allowedHeaders) {
        if (file == null) {
            throw new IllegalArgumentException("Файл не передан");
        }

        if (file.isEmpty()) {
            throw new IllegalArgumentException("CSV-файл пуст");
        }

        try (Reader reader = new BufferedReader(
                new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8));
                CSVParser parser = CSVFormat.DEFAULT.builder()
                        .setHeader()
                        .setSkipHeaderRecord(true)
                        .setTrim(true)
                        .setIgnoreEmptyLines(true)
                        .get()
                        .parse(reader)) {

            List<String> headers = new ArrayList<>(parser.getHeaderNames());

            validateHeaders(headers, allowedHeaders);

            for (CSVRecord record : parser) {
                report.incrementTotalRows();

                long rowNumber = record.getRecordNumber() + 1;

                try {
                    boolean updated = processor.process(record, headers);

                    if (updated) {
                        report.incrementUpdated();
                    } else {
                        report.incrementCreated();
                    }

                } catch (Exception exception) {
                    report.addError(
                            rowNumber,
                            "Строка " + rowNumber + ": " + getErrorMessage(exception)
                    );
                }
            }

        } catch (IllegalArgumentException exception) {
            throw exception;

        } catch (Exception exception) {
            throw new IllegalArgumentException("Не удалось прочитать CSV-файл: " + getErrorMessage(exception), exception);
        }
    }

    private void validateHeaders(List<String> headers, Set<String> allowedHeaders) {
        Set<String> actualHeaders = new HashSet<>();
        Set<String> normalizedAllowedHeaders = new HashSet<>();

        for (String allowedHeader : allowedHeaders) {
            normalizedAllowedHeaders.add(normalize(allowedHeader));
        }

        for (String header : headers) {
            String normalizedHeader = normalize(header);

            if (!actualHeaders.add(normalizedHeader)) {
                throw new IllegalArgumentException("Повторяющаяся колонка CSV: " + header);
            }

            if (!normalizedAllowedHeaders.contains(normalizedHeader)) {
                throw new IllegalArgumentException("Неизвестная колонка CSV: " + header);
            }
        }
    }

    private BenchmarkTestRequestDto mapTest(CSVRecord record, List<String> headers) {
        BenchmarkTestRequestDto dto = new BenchmarkTestRequestDto();

        String modelName = value(record, headers, "название_модели");
        String gpuName = value(record, headers, "название_gpu");
        String platformName = value(record, headers, "название_платформы");

        String modelId = value(record, headers, "id_модели");
        String gpuId = value(record, headers, "id_gpu");
        String platformId = value(record, headers, "id_платформы");

        if (!modelName.isBlank()) {
            dto.setModelId(aiModelService.getByName(modelName).getId());
        } else {
            dto.setModelId(parseLong(modelId));
        }

        if (!gpuName.isBlank()) {
            dto.setGpuId(gpuService.getByName(gpuName).getId());
        } else {
            dto.setGpuId(parseLong(gpuId));
        }

        if (!platformName.isBlank()) {
            dto.setPlatformId(platformService.getByName(platformName).getId());
        } else {
            dto.setPlatformId(parseLong(platformId));
        }

        // dto.setModelId(parseLong(value(
        //         record, headers, "id_модели", "modelId"
        // )));

        // dto.setGpuId(parseLong(value(
        //         record, headers, "id_gpu", "gpuId"
        // )));

        // dto.setPlatformId(parseLong(value(
        //         record, headers, "id_платформы", "platformId"
        // )));

        dto.setGpuCount(parseInteger(value(record, headers, "количество_gpu", "карт_в_сервере", "gpuCount"), "Количество GPU"));
        dto.setTp(parseInteger(value(record, headers, "tp"), "TP"));
        dto.setRuntime(value(record, headers, "среда_выполнения", "runtime"));
        dto.setRuntimeVersion(value(record, headers, "версия_среды_выполнения", "runtimeVersion"));
        dto.setWeightsPrecision(value(record, headers, "точность_весов", "weightsPrecision"));
        dto.setKvPrecision(value(record, headers, "точность_kv", "kvPrecision"));
        dto.setInputTokens(parseInteger(value(record, headers, "входные_токены", "inputTokens"), "Входные токены"));
        dto.setOutputTokens(parseInteger(value(record, headers, "выходные_токены", "outputTokens"), "Выходные токены"));
        dto.setConcurrency(parseInteger(value(record, headers, "конкурентность", "concurrency"), "Конкурентность"));
        dto.setRequestRate(parseDouble(value(record, headers, "частота_запросов_запр_с", "requestRate")));
        dto.setNumRequests(parseInteger(value(record, headers, "количество_запросов", "numRequests"), "Количество запросов"));
        dto.setNumWarmups(parseInteger(value(record, headers,"количество_прогревочных_запросов", "numWarmups"), "Количество прогревочных запросов"));
        dto.setTtftP50Ms(parseDouble(value(record, headers, "ttft_p50_мс", "ttftP50Ms")));
        dto.setTtftP90Ms(parseDouble(value(record, headers, "ttft_p90_мс", "ttftP90Ms")));
        dto.setTtftP99Ms(parseDouble(value(record, headers, "ttft_p99_мс", "ttftP99Ms")));
        dto.setTpotP50Ms(parseDouble(value(record, headers, "tpot_p50_мс", "tpotP50Ms")));
        dto.setTpotP90Ms(parseDouble(value(record, headers, "tpot_p90_мс", "tpotP90Ms")));
        dto.setTpotP99Ms(parseDouble(value(record, headers, "tpot_p99_мс", "tpotP99Ms")));
        dto.setItlP99Ms(parseDouble(value(record, headers, "itl_p99_мс", "itlP99Ms")));
        dto.setE2eP99Ms(parseDouble(value(record, headers, "e2e_p99_мс", "e2eP99Ms")));
        dto.setOutputThroughput(parseDouble(value(record, headers, "пропускная_способность_генерации_ток_с", "outputThroughput")));
        dto.setRequestThroughput(parseDouble(value(record, headers,"пропускная_способность_запросов_запр_с","requestThroughput")));
        dto.setPeakVramGb(parseDouble(value(record, headers, "пиковая_vram_гб", "peakVramGb")));

        String sourceType = value(record, headers, "тип_источника", "sourceType");

        if (!sourceType.isBlank()) {
            try {
                dto.setSourceType(TestSourceType.valueOf(sourceType.trim().toUpperCase(Locale.ROOT)));
            } catch (IllegalArgumentException exception) {
                throw new IllegalArgumentException("Неизвестный тип источника: " + sourceType);
            }
        }

        dto.setSourceUrl(value(record, headers, "ссылка_на_источник", "sourceUrl"));
        String measuredAt = value(record, headers, "дата_замера", "measuredAt");

        if (!measuredAt.isBlank()) {
            try {
                if (measuredAt.matches("\\d{4}-\\d{2}-\\d{2}")) {
                    dto.setMeasuredAt(LocalDate.parse(measuredAt).atTime(12, 0).atOffset(ZoneOffset.UTC));
                } else {
                    dto.setMeasuredAt(OffsetDateTime.parse(measuredAt));
                }
            } catch (DateTimeParseException exception) {
                throw new IllegalArgumentException("Некорректная дата замера. Используйте YYYY-MM-DD или ISO 8601, например 2026-11-24");
            }
        }
        dto.setComment(value(record, headers, "комментарий", "comment"));

        return dto;
    }

    private ServerPlatformRequestDto mapPlatform(CSVRecord record, List<String> headers) {
        ServerPlatformRequestDto dto = new ServerPlatformRequestDto();

        dto.setName(value(record, headers, "название", "name"));
        dto.setManufacturer(value(record, headers, "производитель", "manufacturer"));
        dto.setGpuSlots(parseInteger(value(record, headers, "слотов_gpu", "gpuSlots"), "Количество слотов GPU"));
        dto.setGpuFormFactor(value(record, headers, "форм_фактор_gpu", "gpuFormFactor"));

        String nvlink = value(record, headers, "nvlink");
        if (!nvlink.isBlank()) {
            if (nvlink.equalsIgnoreCase("да") || nvlink.equalsIgnoreCase("true")) {
                dto.setNvlink(true);
            } else if (nvlink.equalsIgnoreCase("нет") || nvlink.equalsIgnoreCase("false")) {
                dto.setNvlink(false);
            } else {
                throw new IllegalArgumentException("Быстрая связь карт (nvlink) должна иметь значение да/нет");
            }
        }

        String heightU = value(record, headers, "высота_u", "heightU");
        if (!heightU.isBlank()) {
            dto.setHeightU(parseInteger(heightU, "Высота сервера, U"));
        }
        dto.setCpuModel(value(record, headers, "модель_cpu", "cpuModel"));
        String ramGb = value(record, headers, "озу_гб", "ramGb");
        if (!ramGb.isBlank()) {
            dto.setRamGb(parseInteger(ramGb, "ОЗУ, ГБ"));
        }
        dto.setStorage(value(record, headers, "накопители", "storage"));
        String storageTb = value(record, headers, "объём_дисков_тб", "объем_дисков_тб", "storageTb");
        if (!storageTb.isBlank()) {
            dto.setStorageTb(parseBigDecimal(storageTb));
        }
        dto.setNetwork(value(record, headers, "сеть", "network"));
        dto.setInterconnect(value(record, headers, "связь_карт", "interconnect"));
        dto.setCustomer(value(record, headers, "заказчик", "customer"));
        String gpuName = value(record, headers, "gpu", "gpu_в_сервере", "gpuName");
        if (!gpuName.isBlank()) {
            dto.setGpuId(gpuService.getByName(gpuName.trim()).getId());
            String gpuCount = value(record, headers, "карт_в_сервере", "gpuCount");
            if (!gpuCount.isBlank()) {
                dto.setGpuCount(parseInteger(gpuCount, "Карт в сервере"));
            }
        }
        String serverCount = value(record, headers, "серверов_у_заказчика", "serverCount");
        if (!serverCount.isBlank()) {
            dto.setServerCount(parseInteger(serverCount, "Серверов у заказчика"));
        }
        dto.setCpuCount(parseInteger(value(record, headers, "число_cpu", "cpuCount"), "Количество CPU"));
        dto.setCpuTdpW(parseInteger(value(record, headers, "tdp_cpu_вт", "cpuTdpW"), "TDP CPU"));
        dto.setOtherPowerW(parseInteger(value(record, headers, "прочая_мощность_вт", "otherPowerW"), "Прочая мощность"));
        dto.setPriceWithoutGpuRub(parseBigDecimal(value(record, headers, "цена_без_gpu_руб", "priceWithoutGpuRub")));
        dto.setSource(value(record, headers, "источник", "source"));
        dto.setSourceDate(parseDate(value(record, headers, "дата_источника", "sourceDate")));
        dto.setComment(value(record, headers, "комментарий", "comment"));

        return dto;
    }

    private AiModelRequestDto mapModel(CSVRecord record, List<String> headers) {
        AiModelRequestDto dto = new AiModelRequestDto();

        dto.setName(value(record, headers, "название", "название_модели", "name"));
        dto.setDeveloper(value(record, headers, "разработчик", "developer"));
        dto.setParamsMrd(parseDouble(value(record, headers, "параметры_млрд", "paramsMrd")));
        dto.setMaxContextTokens(parseInteger(value(record, headers, "макс_контекст_токенов", "maxContextTokens")));

        String input = value(record, headers, "модальность_входа");
        String output = value(record, headers, "модальность_выхода");
        String modality = joinValues(input, output);

        if (modality.isBlank()) {
            modality = value(record, headers, "модальность");
        }

        dto.setModality(modality);
        dto.setPrecisions(collectValues(record, headers, "варианты_точности", "вариант_точности", "точность_весов", "precisions"));
        dto.setQuantizationMethod(value(record, headers, "метод_квантования", "quantization_method", "quantizationMethod"));
        dto.setLayersCount(parseInteger(value(record, headers, "число_слоёв", "число_слоев", "layersCount"), "Число слоёв"));
        dto.setFullAttentionLayersCount(parseInteger(value(record, headers, "число_слоёв_полным_вниманием", "число_слоев_полным_вниманием", "fullAttentionLayersCount"), "Число слоёв полного внимания"));
        dto.setLinearAttentionLayersCount(parseInteger(value(record, headers, "число_слоёв_линейным_вниманием", "число_слоев_линейным_вниманием", "linearAttentionLayersCount"), "Число слоёв линейного внимания"));
        dto.setAttentionHeads(parseInteger(value(record, headers, "число_голов_внимания", "attentionHeads"), "Число голов внимания"));
        dto.setKvHeads(parseInteger(value(record, headers, "kv_голов", "число_kv_голов", "kvHeads"), "Число KV-голов"));
        dto.setHeadSize(parseInteger(value(record, headers, "размер_головы", "headSize"), "Размер головы"));
        dto.setSource(collectSources(record, headers));
        dto.setSourceDate(parseDate(value(record, headers, "дата", "дата_проверки", "sourceDate")));
        dto.setHfId(value(record, headers, "hfId", "hf_id"));
        dto.setActiveParamsMrd(parseDouble(value(record, headers, "активные_параметры_млрд", "activeParamsMrd")));

        return dto;
    }

    private GpuRequestDto mapGpu(CSVRecord record, List<String> headers) {
        GpuRequestDto dto = new GpuRequestDto();

        dto.setName(value(record, headers,"название", "gpu", "название_gpu", "name"));
        dto.setVramGb(parseInteger(value(record, headers, "память_гб", "vramGb"), "Объём видеопамяти"));
        dto.setMemoryBandwidthTbS(parseDouble(value(record, headers,"пропускная_способность_тб_с", "пропускная_способность_памяти_тб_с", "memoryBandwidthTbS")));
        dto.setTflopsFp16(parseDouble(value(record, headers, "tflops_fp16", "fp16_bf16_tflops", "tflopsFp16")));
        dto.setTflopsFp8(parseDouble(value(record, headers, "tflops_fp8", "fp8_tflops", "tflopsFp8")));
        dto.setTflopsFp4(parseDouble(value(record, headers, "tflops_fp4", "fp4_tflops", "tflopsFp4")));
        dto.setTopsInt8(parseDouble(value(record, headers, "tops_int8", "int8_tops", "topsInt8")));
        dto.setPowerW(parseInteger(value(record, headers, "мощность_вт", "мощность_gpu_вт", "powerW"), "Мощность GPU"));
        dto.setFormFactor(value(record, headers, "форм_фактор", "formFactor"));
        dto.setPriceRub(parseBigDecimal(value(record, headers, "цена_руб", "priceRub")));
        dto.setSupportedPrecisions(value(record, headers, "поддерживаемые_точности", "supportedPrecisions"));
        dto.setSource(value(record, headers, "источник", "источник_характеристик", "source"));
        LocalDate date = parseDate(value(record, headers, "дата", "дата_проверки", "sourceDate"));
        dto.setSourceDate(date);
        dto.setPriceSource(value(record, headers, "источник_цены", "priceSource"));
        dto.setPriceDate(parseDate(value(record, headers, "дата_цены", "дата_проверки_цены", "priceDate")));

        return dto;
    }

    private GpuConfigurationRequestDto mapConfiguration(CSVRecord record, List<String> headers) {
        GpuConfigurationRequestDto dto = new GpuConfigurationRequestDto();

        dto.setName(value(record, headers, "название", "название_конфигурации", "name"));
        dto.setLoadType(value(record, headers, "тип_нагрузки", "сценарий", "loadType"));
        dto.setGpuName(value(record, headers, "gpu", "gpu_или_система", "gpuName"));
        dto.setCardsPerServer(parseInteger(value(record, headers, "карт_в_сервере", "gpu_в_сервере", "cardsPerServer"), "Количество GPU в сервере"));
        dto.setServers(parseInteger(value(record, headers, "серверов", "servers"), "Количество серверов"));
        dto.setRackLimitKw(parseDouble(value(record, headers, "лимит_стойки_квт", "rackLimitKw")));
        String configurationType = value(record, headers, "тип_конфигурации", "configurationType");
        if (!configurationType.isBlank()) {
                try {
                    dto.setConfigurationType(ConfigurationType.valueOf(configurationType.trim().toUpperCase(Locale.ROOT)));
                } catch (IllegalArgumentException exception) {
                    throw new IllegalArgumentException( "Неизвестный тип конфигурации: " + configurationType + ". Допустимые значения: PRESET, BUILD");
                }
        } else {
                dto.setConfigurationType(ConfigurationType.PRESET);
        }

        String platformId = value(record, headers , "платформа_id", "platformId");
        String platformName = value(record, headers, "платформа", "серверная_платформа", "platformName");

        if (!platformId.isBlank()) {
            dto.setPlatformId(parseLong(platformId));
        } else if (!platformName.isBlank()) {
            dto.setPlatformId(platformService.getByName(platformName).getId());
        }

        String modelId = value (record, headers, "модель_id", "modelId");
        String modelName = value (record, headers, "модель", "название_модели");

        if (!modelId.isBlank()) {
            dto.setModelId(parseLong(modelId));
        } else if (!modelName.isBlank()) {
            dto.setModelId(modelService.getByName(modelName).getId());
        }

        dto.setTp(parseInteger(value(record, headers, "tp"), "TP"));
        dto.setWeightsPrecision(value(record, headers, "точность_весов", "weightsPrecision"));
        dto.setKvPrecision(value(record, headers, "точность_kv", "kvPrecision"));
        dto.setQuantizationMethod(value(record, headers, "метод_квантования", "quantization_method", "quantizationMethod"));

        if (hasHeader(headers, "тесты_id", "testIds")) {
            dto.setTestIds(parseLongList(value(record, headers, "тесты_id", "testIds")));
        }

        if (hasConfigurationTestData(record, headers)) {
            if (dto.getConfigurationType() != ConfigurationType.BUILD) {
                throw new IllegalArgumentException("Встроенные тесты можно добавлять только для конфигурации BUILD");
            }

            ConfigurationBenchmarkTestDto test = mapConfigurationTest(record, headers);

            if (dto.getCardsPerServer() != null && dto.getCardsPerServer() > 0
                    && dto.getServers() != null && dto.getServers() > 0) {
                try {
                    test.setGpuCount(Math.multiplyExact(dto.getCardsPerServer(), dto.getServers()));
                } catch (ArithmeticException exception) {
                    throw new IllegalArgumentException("Общее количество GPU слишком велико");
                }
            }

            dto.setTests(List.of(test));
        }

        dto.setSource(collectSources(record, headers));
        dto.setSourceDate(parseDate(value(record, headers, "дата", "дата_проверки", "sourceDate")));

        return dto;
    }

    private boolean hasConfigurationTestData(CSVRecord record, List<String> headers) {
        return !value(record, headers, "среда_выполнения").isBlank()
                || !value(record, headers, "версия_среды_выполнения").isBlank()
                || !value(record, headers, "входные_токены").isBlank()
                || !value(record, headers, "выходные_токены").isBlank()
                || !value(record, headers, "конкурентность").isBlank()
                || !value(record, headers, "частота_запросов_запр_с").isBlank()
                || !value(record, headers, "количество_запросов").isBlank()
                || !value(record, headers, "количество_прогревочных_запросов").isBlank()
                || !value(record, headers, "ttft_p50_мс").isBlank()
                || !value(record, headers, "ttft_p90_мс").isBlank()
                || !value(record, headers, "ttft_p99_мс").isBlank()
                || !value(record, headers, "tpot_p50_мс").isBlank()
                || !value(record, headers, "tpot_p90_мс").isBlank()
                || !value(record, headers, "tpot_p99_мс").isBlank()
                || !value(record, headers, "itl_p99_мс").isBlank()
                || !value(record, headers, "e2e_p99_мс").isBlank()
                || !value(record, headers, "пропускная_способность_генерации_ток_с").isBlank()
                || !value(record, headers, "пропускная_способность_запросов_запр_с").isBlank()
                || !value(record, headers, "пиковая_vram_гб").isBlank()
                || !value(record, headers, "тип_источника").isBlank()
                || !value(record, headers, "ссылка_на_источник").isBlank()
                || !value(record, headers, "дата_замера").isBlank()
                || !value(record, headers, "комментарий").isBlank();
    }

    private ConfigurationBenchmarkTestDto mapConfigurationTest(CSVRecord record, List<String> headers) {
        ConfigurationBenchmarkTestDto dto = new ConfigurationBenchmarkTestDto();
        dto.setRuntime(value(record, headers, "среда_выполнения"));
        dto.setRuntimeVersion(value(record, headers, "версия_среды_выполнения"));
        dto.setInputTokens(parseInteger(value(record, headers, "входные_токены"), "Входные токены"));
        dto.setOutputTokens(parseInteger(value(record, headers, "выходные_токены"), "Выходные токены"));
        dto.setConcurrency(parseInteger(value(record, headers, "конкурентность"), "Конкурентность"));
        dto.setRequestRate(parseDouble(value(record, headers, "частота_запросов_запр_с")));
        dto.setNumRequests(parseInteger(value(record, headers, "количество_запросов"), "Количество запросов"));
        dto.setNumWarmups(parseInteger(value(record, headers, "количество_прогревочных_запросов"), "Количество прогревочных запросов"));
        dto.setTtftP50Ms(parseDouble(value(record, headers, "ttft_p50_мс")));
        dto.setTtftP90Ms(parseDouble(value(record, headers, "ttft_p90_мс")));
        dto.setTtftP99Ms(parseDouble(value(record, headers, "ttft_p99_мс")));
        dto.setTpotP50Ms(parseDouble(value(record, headers, "tpot_p50_мс")));
        dto.setTpotP90Ms(parseDouble(value(record, headers, "tpot_p90_мс")));
        dto.setTpotP99Ms(parseDouble(value(record, headers, "tpot_p99_мс")));
        dto.setItlP99Ms(parseDouble(value(record, headers, "itl_p99_мс")));
        dto.setE2eP99Ms(parseDouble(value(record, headers, "e2e_p99_мс")));
        dto.setOutputThroughput(parseDouble(value(record, headers, "пропускная_способность_генерации_ток_с")));
        dto.setRequestThroughput(parseDouble(value(record, headers, "пропускная_способность_запросов_запр_с")));
        dto.setPeakVramGb(parseDouble(value(record, headers, "пиковая_vram_гб")));

        String sourceType = value(record, headers, "тип_источника");
        if (!sourceType.isBlank()) {
            try {
                dto.setSourceType(TestSourceType.valueOf(sourceType.trim().toUpperCase(Locale.ROOT)));
            } catch (IllegalArgumentException exception) {
                throw new IllegalArgumentException("Неизвестный тип источника теста: " + sourceType);
            }
        }

        dto.setSourceUrl(value(record, headers, "ссылка_на_источник"));

        String measuredAt = value(record, headers, "дата_замера");
        if (!measuredAt.isBlank()) {
            try {
                dto.setMeasuredAt(measuredAt.matches("\\d{4}-\\d{2}-\\d{2}")
                        ? LocalDate.parse(measuredAt).atTime(12, 0).atOffset(ZoneOffset.UTC)
                        : OffsetDateTime.parse(measuredAt));
            } catch (DateTimeParseException exception) {
                throw new IllegalArgumentException("Некорректная дата замера");
            }
        }

        dto.setComment(value(record, headers, "комментарий"));
        return dto;
    }

    private void validate(Object dto) {
        Set<ConstraintViolation<Object>> violations = validator.validate(dto);

        if (!violations.isEmpty()) {
            String message = violations.stream()
                    .map(ConstraintViolation::getMessage)
                    .sorted()
                    .reduce((a, b) -> a + "; " + b)
                    .orElse("Ошибка проверки данных");

            throw new IllegalArgumentException(message);
        }
    }

    private String value(CSVRecord record, List<String> headers, String... aliases) {
        for (String alias : aliases) {
            String expected = normalize(alias);

            for (String header : headers) {
                if (normalize(header).equals(expected)) {
                    String result = record.get(header);

                    return clean(result);
                }
            }
        }

        return "";
    }

    private String collectValues(CSVRecord record, List<String> headers, String... prefixes) {
        List<String> values = new ArrayList<>();

        for (String header : headers) {
            String normalized = normalize(header);

            boolean matches = false;

            for (String prefix : prefixes) {
                if (normalized.startsWith(normalize(prefix))) {
                    matches = true;
                    break;
                }
            }

            if (matches) {
                String value = clean(record.get(header));

                if (!value.isBlank()) {
                    values.add(value);
                }
            }
        }

        return String.join(";", values);
    }

    private String collectSources(CSVRecord record, List<String> headers) {
        List<String> sources = new ArrayList<>();

        for (String header : headers) {
            String normalized = normalize(header);

            if (normalized.contains("источник") || normalized.equals("source")) {

                String source = clean(record.get(header));

                if (!source.isBlank() && !source.equalsIgnoreCase("нет данных")) {
                    sources.add(source);
                }
            }
        }

        return String.join("; ", sources);
    }

    private String collectGpuPrecisions(CSVRecord record, List<String> headers) {
        List<String> precisions = new ArrayList<>();

        addPrecision(record, headers, precisions,
                "fp16_bf16_tflops", "FP16/BF16");

        addPrecision(record, headers, precisions,
                "fp8_tflops", "FP8");

        addPrecision(record, headers, precisions,
                "fp4_tflops", "FP4");

        addPrecision(record, headers, precisions,
                "int8_tops", "INT8");

        return String.join(";", precisions);
    }

    private void addPrecision(CSVRecord record, List<String> headers, List<String> result, String column, String precision) {
        String value = value(record, headers, column);

        if (!value.isBlank()) {
            result.add(precision);
        }
    }

    private String joinValues(String first, String second) {
        if (first.isBlank()) return second;
        if (second.isBlank()) return first;

        return first + " / " + second;
    }

    private String normalize(String value) {
        return value == null
                ? ""
                : value.toLowerCase(Locale.ROOT)
                        .replaceAll("[^\\p{L}\\p{N}]", "");
    }

    private String clean(String value) {
        if (value == null) {
            return "";
        }

        String result = value.trim();

        if (result.isBlank()
                || result.equalsIgnoreCase("нет данных")
                || result.equalsIgnoreCase("n/a")
                || result.equalsIgnoreCase("null")) {
            return "";
        }

        return result;
    }

    private Integer parseInteger(String value) {
        return parseInteger(value, "Значение");
    }

    private Integer parseInteger(String value, String fieldName) {
        if (value == null || value.isBlank()) {
            return null;
        }

        try {
            return Integer.parseInt(value.replaceAll("\\s+", ""));
        } catch (NumberFormatException exception) {
            throw new IllegalArgumentException(
                    fieldName + " должен быть целым числом"
            );
        }
    }

    private Double parseDouble(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }

        String normalized = value.replace(" ", "");

        if (normalized.contains(",")) {
            throw new IllegalArgumentException(
                    "Некорректный формат числа: '" + value
                    + "'. Используйте точку в качестве десятичного разделителя."
            );
        }

        return Double.parseDouble(normalized);
    }

    private BigDecimal parseBigDecimal(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }

        return new BigDecimal(value.replace(" ", "").replace(",", "."));
    }

    private LocalDate parseDate(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }

        try {
            return LocalDate.parse(value, DateTimeFormatter.ISO_LOCAL_DATE
            );
        } catch (DateTimeParseException exception) {
            throw new IllegalArgumentException(
                    "Некорректный формат даты: '" + value
                    + "'. Используйте формат YYYY-MM-DD."
            );
        }
    }

    private String getErrorMessage(Exception exception) {
        Throwable current = exception;
        while (current != null) {
            if (current instanceof ResponseStatusException statusException) {
                if (statusException.getReason() != null) {
                    return statusException.getReason();
                }
            }

            if (current instanceof IllegalArgumentException && current.getMessage() != null && !current.getMessage().isBlank()) {
                return current.getMessage();
            }
            current = current.getCause();
        }
        return "Не удалось обработать строку CSV. Проверьте корректность данных.";
    }

    @FunctionalInterface
    private interface RowProcessor {
        boolean process(CSVRecord record, List<String> headers) throws Exception;
    }
}
