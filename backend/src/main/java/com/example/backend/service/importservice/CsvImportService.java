package com.example.backend.service.importservice;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.Reader;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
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
import com.example.backend.dto.GpuConfigurationRequestDto;
import com.example.backend.dto.GpuRequestDto;
import com.example.backend.dto.ImportReportDto;
import com.example.backend.service.AiModelService;
import com.example.backend.service.GpuConfigurationService;
import com.example.backend.service.GpuService;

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
                "варианты_точности", "вариант_точности",
                "число_слоёв", "число_слоев", "layersCount",
                "число_голов_внимания", "attentionHeads",
                "kv_голов", "число_kv_голов", "kvHeads",
                "размер_головы", "headSize",
                "источник", "source",
                "дата", "дата_проверки", "sourceDate"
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
            GpuConfigurationRequestDto dto =
                    mapConfiguration(record, headers);

            validate(dto);

            checkDuplicateName(dto.getName(), importedNames);

            boolean exists =
                    configurationService.existsByName(dto.getName());

            configurationService.saveOrUpdate(dto);

            return exists;
        }, Set.of(
                "название", "название_модели",
                "название_конфигурации", "name",
                "тип_нагрузки", "сценарий", "loadType",
                "gpu", "gpu_или_система", "gpuName",
                "карт_в_сервере", "gpu_в_сервере", "cardsPerServer",
                "серверов", "servers",
                "лимит_стойки_квт", "rackLimitKw",
                "источник", "source",
                "дата", "дата_проверки", "sourceDate"
        ));

        return report;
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

    private AiModelRequestDto mapModel(CSVRecord record, List<String> headers) {
        AiModelRequestDto dto = new AiModelRequestDto();

        dto.setName(value(record, headers,
                "название", "название_модели", "name"));

        dto.setDeveloper(value(record, headers,
                "разработчик", "developer"));

        dto.setParamsMrd(parseDouble(value(record, headers,
                "параметры_млрд", "paramsMrd")));

        dto.setMaxContextTokens(parseInteger(value(record, headers,
                "макс_контекст_токенов", "maxContextTokens")));

        String input = value(record, headers, "модальность_входа");
        String output = value(record, headers, "модальность_выхода");

        String modality = joinValues(input, output);

        if (modality.isBlank()) {
            modality = value(record, headers, "модальность");
        }

        dto.setModality(modality);

        dto.setPrecisions(collectValues(
                record,
                headers,
                "варианты_точности",
                "вариант_точности"
        ));

        dto.setLayersCount(parseInteger(
                value(record, headers, "число_слоёв", "число_слоев", "layersCount"),
                "Число слоёв"
        ));

        dto.setAttentionHeads(parseInteger(
                value(record, headers, "число_голов_внимания", "attentionHeads"),
                "Число голов внимания"
        ));

        dto.setKvHeads(parseInteger(
                value(record, headers, "kv_голов", "число_kv_голов", "kvHeads"),
                "Число KV-голов"
        ));

        dto.setHeadSize(parseInteger(
                value(record, headers, "размер_головы", "headSize"),
                "Размер головы"
        ));

        dto.setSource(collectSources(record, headers));

        dto.setSourceDate(parseDate(value(record, headers,
                "дата", "дата_проверки", "sourceDate")));

        return dto;
    }

    private GpuRequestDto mapGpu(CSVRecord record, List<String> headers) {
        GpuRequestDto dto = new GpuRequestDto();

        dto.setName(value(record, headers,
                "название", "gpu", "название_gpu", "name"));

        dto.setVramGb(parseInteger(
                value(record, headers, "память_гб", "vramGb"),
                "Объём видеопамяти"
        ));

        dto.setMemoryBandwidthTbS(parseDouble(value(record, headers,
                "пропускная_способность_тб_с",
                "пропускная_способность_памяти_тб_с",
                "memoryBandwidthTbS")));

        dto.setTflopsFp16(parseDouble(value(record, headers,
                "tflops_fp16", "fp16_bf16_tflops", "tflopsFp16")));

        dto.setTflopsFp8(parseDouble(value(record, headers,
                "tflops_fp8", "fp8_tflops", "tflopsFp8")));

        dto.setTflopsFp4(parseDouble(value(record, headers,
                "tflops_fp4", "fp4_tflops", "tflopsFp4")));

        dto.setPowerW(parseInteger(
                value(record, headers, "мощность_вт", "мощность_gpu_вт", "powerW"),
                "Мощность GPU"
        ));

        dto.setFormFactor(value(record, headers,
                "форм_фактор", "formFactor"));

        dto.setPriceRub(parseBigDecimal(value(record, headers,
                "цена_руб", "priceRub")));

        dto.setSupportedPrecisions(value(record, headers,
                "поддерживаемые_точности", "supportedPrecisions"));

        dto.setSource(value(record, headers,
                "источник", "источник_характеристик", "source"));

        LocalDate date = parseDate(value(record, headers,
                "дата", "дата_проверки", "sourceDate"));

        dto.setSourceDate(date);
        dto.setPriceSource(value(record, headers,
                "источник_цены", "priceSource"));
        dto.setPriceDate(parseDate(value(record, headers,
                "дата_цены",
                "дата_проверки_цены",
                "priceDate")));

        return dto;
    }

    private GpuConfigurationRequestDto mapConfiguration(CSVRecord record, List<String> headers) {

        GpuConfigurationRequestDto dto = new GpuConfigurationRequestDto();

        dto.setName(value(record, headers,
                "название", "название_модели",
                "название_конфигурации", "name"));

        dto.setLoadType(value(record, headers,
                "тип_нагрузки", "сценарий", "loadType"));

        dto.setGpuName(value(record, headers,
                "gpu", "gpu_или_система", "gpuName"));

        dto.setCardsPerServer(parseInteger(
                value(record, headers, "карт_в_сервере", "gpu_в_сервере", "cardsPerServer"),
                "Количество GPU в сервере"
        ));

        dto.setServers(parseInteger(
                value(record, headers, "серверов", "servers"),
                "Количество серверов"
        ));

        dto.setRackLimitKw(parseDouble(value(record, headers,
                "лимит_стойки_квт", "rackLimitKw")));

        dto.setSource(collectSources(record, headers));

        dto.setSourceDate(parseDate(value(record, headers,
                "дата", "дата_проверки", "sourceDate")));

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

            if (current instanceof IllegalArgumentException
                    && current.getMessage() != null
                    && !current.getMessage().isBlank()) {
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
