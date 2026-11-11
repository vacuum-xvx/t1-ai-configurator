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
        Set<String> seenNames = new HashSet<>();

        processFile(file, report, (record, headers) -> {
            AiModelRequestDto dto = mapModel(record, headers);
            validate(dto);

            checkDuplicateName(dto.getName(), seenNames, "модели");

            boolean exists = aiModelService.existsByName(dto.getName());

            aiModelService.saveOrUpdate(dto);

            return exists;
        });

        return report;
    }

    public ImportReportDto importGpus(MultipartFile file) {
        ImportReportDto report = new ImportReportDto();
        Set<String> seenNames = new HashSet<>();

        processFile(file, report, (record, headers) -> {
            GpuRequestDto dto = mapGpu(record, headers);
            validate(dto);

            checkDuplicateName(dto.getName(), seenNames, "видеокарты");

            boolean exists = gpuService.existsByName(dto.getName());

            gpuService.saveOrUpdate(dto);

            return exists;
        });

        return report;
    }

    public ImportReportDto importConfigurations(MultipartFile file) {
        ImportReportDto report = new ImportReportDto();
        Set<String> seenNames = new HashSet<>();

        processFile(file, report, (record, headers) -> {
            GpuConfigurationRequestDto dto =
                    mapConfiguration(record, headers);

            validate(dto);

            checkDuplicateName(dto.getName(), seenNames, "конфигурации");

            boolean exists =
                    configurationService.existsByName(dto.getName());

            configurationService.saveOrUpdate(dto);

            return exists;
        });

        return report;
    }

    private void checkDuplicateName(String name, Set<String> seenNames, String entityName) {
        String normalizedName = name.trim().toLowerCase(Locale.ROOT);

        if (!seenNames.add(normalizedName)) {
            throw new IllegalArgumentException(
                    "Название " + entityName
                            + " '" + name + "' повторяется внутри CSV-файла"
            );
        }
    }

    private void processFile(MultipartFile file, ImportReportDto report, RowProcessor processor) {
        if (file == null) {
            throw new IllegalArgumentException("Файл не передан");
        }

        if (file.isEmpty()) {
            throw new IllegalArgumentException("CSV-файл пуст");
        }

        try (Reader reader = new BufferedReader(new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8));
                CSVParser parser = CSVFormat.DEFAULT.builder()
                        .setHeader()
                        .setSkipHeaderRecord(true)
                        .setTrim(true)
                        .setIgnoreEmptyLines(true)
                        .get()
                        .parse(reader)
        ) {
            List<String> headers = new ArrayList<>(parser.getHeaderNames());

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
                    report.addError(rowNumber, getErrorMessage(exception));
                }
            }

        } catch (Exception exception) {
            throw new IllegalArgumentException("Не удалось прочитать CSV-файл: " + getErrorMessage(exception), exception);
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

        dto.setLayersCount(parseInteger(value(record, headers,
                "число_слоёв", "число_слоев", "layersCount")));

        dto.setAttentionHeads(parseInteger(value(record, headers,
                "число_голов_внимания", "attentionHeads")));

        dto.setKvHeads(parseInteger(value(record, headers,
                "kv_голов", "число_kv_голов", "kvHeads")));

        dto.setHeadSize(parseInteger(value(record, headers,
                "размер_головы", "headSize")));

        dto.setSource(collectSources(record, headers));

        dto.setSourceDate(parseDate(value(record, headers,
                "дата", "дата_проверки", "sourceDate")));

        return dto;
    }

    private GpuRequestDto mapGpu(CSVRecord record, List<String> headers) {
        GpuRequestDto dto = new GpuRequestDto();

        dto.setName(value(record, headers,
                "название", "gpu", "название_gpu", "name"));

        dto.setVramGb(parseInteger(value(record, headers,
                "память_гб", "vramGb")));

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

        dto.setPowerW(parseInteger(value(record, headers,
                "мощность_вт", "мощность_gpu_вт", "powerW")));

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

        dto.setCardsPerServer(parseInteger(value(record, headers,
                "карт_в_сервере", "gpu_в_сервере", "cardsPerServer")));

        dto.setServers(parseInteger(value(record, headers,
                "серверов", "servers")));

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

            if (normalized.contains("источник")
                    || normalized.equals("source")) {

                String source = clean(record.get(header));

                if (!source.isBlank()
                        && !source.equalsIgnoreCase("нет данных")) {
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
        if (value == null || value.isBlank()) {
            return null;
        }

        return Integer.parseInt(value.replaceAll("\\s+", ""));
    }

    private Double parseDouble(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }

        String normalized = value.replaceAll("\\s+", "");

        if (normalized.contains(",")) {
            throw new IllegalArgumentException(
                    "Дробные числа должны записываться через точку: '" + value + "'"
            );
        }

        try {
            return Double.parseDouble(normalized);
        } catch (NumberFormatException exception) {
            throw new IllegalArgumentException(
                    "Значение '" + value + "' должно быть числом"
            );
        }
    }

    private BigDecimal parseBigDecimal(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }

        String normalized = value.replaceAll("\\s+", "");

        if (normalized.contains(",")) {
            throw new IllegalArgumentException(
                    "Дробные числа должны записываться через точку: '" + value + "'"
            );
        }

        try {
            return new BigDecimal(normalized);
        } catch (NumberFormatException exception) {
            throw new IllegalArgumentException(
                    "Значение '" + value + "' должно быть числом"
            );
        }
    }

    private LocalDate parseDate(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }

        try {
            return LocalDate.parse(
                    value,
                    DateTimeFormatter.ISO_LOCAL_DATE
            );
        } catch (DateTimeParseException exception) {
            throw new IllegalArgumentException(
                    "Дата '" + value
                            + "' должна быть в формате ГГГГ-ММ-ДД"
            );
        }
    }

    private String getErrorMessage(Exception exception) {

        String message = exception.getMessage();

        if (exception instanceof NumberFormatException) {
            return "Неверный числовой формат";
        }

        if (message == null || message.isBlank()) {
            return "Неизвестная ошибка обработки строки";
        }

        if (message.contains("For input string")) {
            return "Некорректное числовое значение";
        }

        return message;
    }

    @FunctionalInterface
    private interface RowProcessor {
        boolean process(CSVRecord record, List<String> headers) throws Exception;
    }
}
