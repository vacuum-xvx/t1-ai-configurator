package com.example.backend.service.csvservice;

import java.io.IOException;
import java.io.StringWriter;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.Iterator;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVPrinter;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.entity.Calculation;
import com.example.backend.entity.CalculationComparison;
import com.example.backend.repository.CalculationComparisonRepository;
import com.example.backend.repository.CalculationCandidateStore;
import com.example.backend.repository.CalculationRepository;
import com.example.backend.security.DemoMasking;

import lombok.RequiredArgsConstructor;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class CsvExportService {

    private static final String[] CSV_HEADERS = {
            "Тип",
            "Раздел",
            "Показатель",
            "Значение",
            "Единица измерения"
    };

    private static final ZoneId EXPORT_ZONE = ZoneId.of("Europe/Moscow");
    private static final DateTimeFormatter EXPORT_DATE_TIME = DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm");
    private static final DateTimeFormatter EXPORT_DATE = DateTimeFormatter.ofPattern("dd.MM.yyyy");
    private static final int DECIMAL_SCALE = 3;
    private static final Pattern PLAIN_DECIMAL_PATTERN = Pattern.compile("^-?\\d+(?:[.,]\\d+)?$");

    private static final Set<String> INTERNAL_FIELDS = Set.of(
            "scenario",
            "comment",
            "sourceType",
            "calculationType",
            "enabled",
            "equipmentSufficient",
            "canSendToTest",
            "included",
            "speedLevel",
            "ttftLevel",
            "tpotLevel"
    );

    private static final Map<String, String> FIELD_LABELS = Map.ofEntries(
            Map.entry("totalSessions", "Общее количество сессий"),
            Map.entry("targetTtftSeconds", "Целевое время до первого токена"),
            Map.entry("gpuId", "Идентификатор GPU"),
            Map.entry("modelId", "Идентификатор модели"),
            Map.entry("platformId", "Идентификатор платформы"),
            Map.entry("racks", "Количество стоек"),
            Map.entry("servers", "Количество серверов"),

            Map.entry("modality", "Модальность модели"),
            Map.entry("developer", "Разработчик модели"),
            Map.entry("precisions", "Поддерживаемые точности"),
            Map.entry("key", "Параметр настройки"),
            Map.entry("enabled", "Включено"),
            Map.entry("calculationType", "Тип расчёта"),

            Map.entry("tp", "Точность"),
            Map.entry("runtime", "Среда выполнения"),
            Map.entry("runtimeVersion", "Версия среды выполнения"),
            Map.entry("tpotP50Ms", "TPOT, 50-й перцентиль"),
            Map.entry("tpotP90Ms", "TPOT, 90-й перцентиль"),
            Map.entry("tpotP99Ms", "TPOT, 99-й перцентиль"),
            Map.entry("ttftP50Ms", "TTFT, 50-й перцентиль"),
            Map.entry("ttftP90Ms", "TTFT, 90-й перцентиль"),
            Map.entry("ttftP99Ms", "TTFT, 99-й перцентиль"),
            Map.entry("measuredAt", "Дата проведения замера"),
            Map.entry("sourceType", "Тип источника"),
            Map.entry("concurrency", "Уровень параллельности"),
            Map.entry("requestRate", "Частота запросов"),
            Map.entry("modelKvHeads", "Количество KV-голов модели"),
            Map.entry("modelHeadSize", "Размер головы внимания модели"),
            Map.entry("modelParamsMrd", "Количество параметров модели, млрд"),
            Map.entry("modelLayersCount", "Количество слоёв модели"),
            Map.entry("outputThroughput", "Скорость генерации токенов"),
            Map.entry("gpuName", "Модель GPU"),
            Map.entry("modelName", "Название модели"),
            Map.entry("speedLevel", "Уровень производительности"),
            Map.entry("totalCards", "Общее количество видеокарт"),
            Map.entry("achievedRps", "Достигнутая производительность"),
            Map.entry("speedStatus", "Статус производительности"),
            Map.entry("platformName", "Название серверной платформы"),
            Map.entry("totalRub", "Общая стоимость, руб."),
            Map.entry("perYearRub", "Стоимость за год, руб."),
            Map.entry("otherCostsPerYearRub", "Прочие расходы за год, руб."),
            Map.entry("kvGb", "Объём KV-кэша"),
            Map.entry("rpsCopies", "Количество копий по RPS"),
            Map.entry("totalCopies", "Общее количество копий"),
            Map.entry("cardsPerCopy", "Видеокарт на одну копию"),
            Map.entry("reserveCopies", "Резервные копии"),
            Map.entry("sessionCopies", "Копии по количеству сессий"),
            Map.entry("serversPerRack", "Серверов на одну стойку"),
            Map.entry("additionalCards", "Дополнительные видеокарты"),
            Map.entry("copiesPerServer", "Копий на сервер"),
            Map.entry("existingServers", "Имеющиеся серверы"),
            Map.entry("additionalServers", "Дополнительные серверы"),
            Map.entry("equipmentSufficient", "Достаточность имеющегося оборудования"),
            Map.entry("tpotK", "Коэффициент поправки TPOT"),
            Map.entry("ttftK", "Коэффициент поправки TTFT"),
            Map.entry("tpotLevel", "Уровень TPOT"),
            Map.entry("ttftLevel", "Уровень TTFT"),
            Map.entry("tpotStatus", "Статус TPOT"),
            Map.entry("ttftStatus", "Статус TTFT"),
            Map.entry("canSendToTest", "Возможность отправки на тестирование"),
            Map.entry("year", "Год"),
            Map.entry("warrantyRub", "Гарантийные расходы, руб."),
            Map.entry("otherCostsRub", "Прочие расходы, руб."),
            Map.entry("electricityRub", "Расходы на электроэнергию, руб."),

            Map.entry("targetRps", "Целевая производительность"),
            Map.entry("targetTtftMs", "Целевое время первого токена"),
            Map.entry("targetTpotMs", "Целевое время генерации токена"),
            Map.entry("inputTokens", "Входные токены"),
            Map.entry("outputTokens", "Выходные токены"),
            Map.entry("contextTokens", "Размер контекста"),
            Map.entry("sessions", "Количество одновременных сессий"),
            Map.entry("sessionsPerCopy", "Сессий на одну копию"),
            Map.entry("weightsPrecision", "Точность весов"),
            Map.entry("kvPrecision", "Точность KV-кэша"),
            Map.entry("layersCount", "Общее количество слоёв"),
            Map.entry("fullAttentionLayersCount", "Слои полного внимания"),
            Map.entry("linearAttentionLayersCount", "Слои линейного внимания"),
            Map.entry("attentionHeads", "Количество голов внимания"),
            Map.entry("kvHeads", "Количество KV-голов"),
            Map.entry("headSize", "Размер головы внимания"),
            Map.entry("paramsMrd", "Количество параметров модели, млрд"),
            Map.entry("activeParamsMrd", "Количество активных параметров, млрд"),
            Map.entry("maxContextTokens", "Максимальный размер контекста"),
            Map.entry("selectedGpuCount", "Количество выбранных GPU"),
            Map.entry("cardsPerServer", "Количество GPU на сервер"),
            Map.entry("gpuCount", "Количество GPU"),
            Map.entry("serverCount", "Количество серверов"),
            Map.entry("rackCount", "Количество стоек"),
            Map.entry("totalTcoRub", "Совокупная стоимость владения"),
            Map.entry("capexRub", "Капитальные затраты"),
            Map.entry("electricityPerYearRub", "Затраты на электричество в год"),
            Map.entry("warrantyPerYearRub", "Затраты на гарантию"),
            Map.entry("memoryGb", "Объём памяти"),
            Map.entry("totalGb", "Общий объём памяти"),
            Map.entry("availableGb", "Доступная память"),
            Map.entry("requiredMemoryGb", "Требуемая память"),
            Map.entry("weightsGb", "Память под веса"),
            Map.entry("kvCacheGb", "Память под KV-кэш"),
            Map.entry("throughput", "Пропускная способность"),
            Map.entry("ttftMs", "Время до первого токена"),
            Map.entry("tpotMs", "Время генерации токена"),
            Map.entry("tpotP50", "TPOT, 50-й перцентиль"),
            Map.entry("tpotP95", "TPOT, 95-й перцентиль"),
            Map.entry("tpotP99", "TPOT, 99-й перцентиль"),
            Map.entry("ttftP50", "TTFT, 50-й перцентиль"),
            Map.entry("ttftP95", "TTFT, 95-й перцентиль"),
            Map.entry("ttftP99", "TTFT, 99-й перцентиль"),
            Map.entry("rps", "Запросов в секунду"),
            Map.entry("rpsPerCopy", "Запросов в секунду на копию"),
            Map.entry("powerKw", "Потребляемая мощность"),
            Map.entry("serverPowerKw", "Мощность сервера"),
            Map.entry("totalPowerKw", "Общая потребляемая мощность"),
            Map.entry("pue", "Коэффициент энергоэффективности ЦОД"),
            Map.entry("electricityTariff", "Тариф на электроэнергию"),
            Map.entry("settingsVersionId", "ID версии настроек"),
            Map.entry("settingsVersionNumber", "Номер версии настроек"),
            Map.entry("applicationVersion", "Версия приложения"),
            Map.entry("calculationId", "ID расчёта"),
            Map.entry("scenario", "Сценарий расчёта"),
            Map.entry("author", "Автор"),
            Map.entry("name", "Название"),
            Map.entry("id", "Идентификатор"),
            Map.entry("model", "Модель"),
            Map.entry("gpu", "Графический процессор"),
            Map.entry("platform", "Серверная платформа"),
            Map.entry("compatible", "Совместимость"),
            Map.entry("reason", "Причина отклонения"),
            Map.entry("rejectionReasons", "Причины отклонения"),
            Map.entry("status", "Статус"),
            Map.entry("value", "Значение"),
            Map.entry("unit", "Единица измерения"),
            Map.entry("included", "Включено в расчёт"),
            Map.entry("comment", "Комментарий"),
            Map.entry("source", "Источник"),
            Map.entry("sourceDate", "Дата источника"),
            Map.entry("priceRub", "Стоимость, руб."),
            Map.entry("price", "Стоимость"),
            Map.entry("total", "Итого"),
            Map.entry("count", "Количество"),
            Map.entry("copies", "Количество копий"),
            Map.entry("horizonYears", "Горизонт расчёта, лет"),
            Map.entry("warrantyRate", "Доля гарантийных расходов"),
            Map.entry("createdAt", "Дата создания"),
            Map.entry("updatedAt", "Дата изменения"),
            Map.entry("date", "Дата"),
            Map.entry("load", "Профиль нагрузки"),
            Map.entry("target", "Целевое значение"),
            Map.entry("selected", "Выбранный вариант"),
            Map.entry("candidates", "Подходящие кандидаты"),
            Map.entry("rejectedCandidates", "Отклонённые кандидаты"),
            Map.entry("result", "Результат"),
            Map.entry("settings", "Настройки"),
            Map.entry("costItems", "Статьи расходов"),
            Map.entry("tests", "Тесты")
    );

    private static final Map<String, String> SETTING_LABELS = Map.ofEntries(
            Map.entry("memory_share", "Доля используемой памяти"),
            Map.entry("activation_reserve", "Резерв на активации"),
            Map.entry("activation_runtime_reserve", "Резерв времени на активации"),
            Map.entry("card_memory_share", "Доля доступной памяти видеокарты"),
            Map.entry("rps_reserve", "Резерв по производительности"),
            Map.entry("ttft_k", "Коэффициент поправки TTFT"),
            Map.entry("tpot_k", "Коэффициент поправки TPOT"),
            Map.entry("pue", "Коэффициент эффективности ЦОД"),
            Map.entry("electricity_tariff", "Тариф на электроэнергию"),
            Map.entry("n_plus_one", "Резервирование N+1"),
            Map.entry("warranty_rate", "Доля гарантийных расходов"),
            Map.entry("rack_power_limit_kw", "Ограничение мощности стойки"),
            Map.entry("horizon_years", "Горизонт расчёта TCO")
    );

    private final CalculationRepository calculationRepository;
    private final CalculationComparisonRepository comparisonRepository;
    private final ObjectMapper objectMapper;
    private final CalculationCandidateStore candidateStore;

    public byte[] exportCalculation(Long id) {
        return exportCalculation(id, true);
    }

    /** withCandidates=false – без списков вариантов (их тысячи): для КП, где нужны только вход и снимок. */
    public byte[] exportCalculation(Long id, boolean withCandidates) {
        Calculation calculation = calculationRepository.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Расчёт с ID " + id + " не найден"));
        try {
            JsonNode input = objectMapper.readTree(calculation.getInputData());
            if (DemoMasking.isDemo() && input instanceof ObjectNode inputObj) {
                JsonNode authorNode = inputObj.get("author");
                if (authorNode != null && !authorNode.isNull()) {
                    inputObj.put("author", DemoMasking.maskAuthor(authorNode.asString()));
                }
            }
            JsonNode catalog = objectMapper.readTree(calculation.getCatalogSnapshot());
            JsonNode result = withCandidates
                    ? candidateStore.fullResult(calculation)
                    : objectMapper.readTree(calculation.getResult());
            StringWriter writer = new StringWriter();

            try (CSVPrinter printer = createPrinter(writer)) {
                writeCalculationMetadata(printer, calculation, catalog);
                writeSection(printer, "Входные данные", input);

                if (catalog != null && !catalog.isNull()) {
                    writeSection(printer, "Снимок модели", catalog.get("model"));
                    writeSection(printer, "Настройки на момент расчёта", catalog.get("settings"));
                    writeSection(printer, "Статьи расходов на момент расчёта", catalog.get("costItems"));
                    writeSection(printer, "Тесты на момент расчёта", catalog.get("tests"));
                }
                if (result != null && !result.isNull()) {
                    writeSection(printer, "Выбранный вариант", result.get("selected"));
                    if (withCandidates) {
                        writeSection(printer, "Все подходящие кандидаты", result.get("candidates"));
                        writeSection(printer, "Отклонённые кандидаты", result.get("rejectedCandidates"));
                    }
                    writeSection(printer, "Итоговые показатели", result.get("result"));
                }
            }

            return toUtf8Csv(writer);

        } catch (Exception exception) {
            throw handleExportException("расчёта", id, exception);
        }
    }

    private void writeCalculationMetadata(CSVPrinter printer, Calculation calculation, JsonNode catalog) throws IOException {

        writeMetadata(printer, "Расчёт", "Дата создания", calculation.getCreatedAt());
        writeMetadata(printer, "Расчёт", "Автор", DemoMasking.maskAuthor(calculation.getAuthor()));
        writeMetadata(printer, "Расчёт", "ID версии настроек", calculation.getSettingsVersionId());
        writeMetadata(printer, "Расчёт", "Номер версии настроек", value(catalog, "settingsVersionNumber"));
        writeMetadata(printer, "Расчёт", "Версия приложения", calculation.getApplicationVersion());
    }

    public byte[] exportComparison(Long id) {
        CalculationComparison comparison = comparisonRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Сравнение с ID " + id + " не найдено"));

        try {
            JsonNode snapshot = objectMapper.readTree(comparison.getSnapshot());
            StringWriter writer = new StringWriter();

            try (CSVPrinter printer = createPrinter(writer)) {
                writeMetadata(printer, "Сравнение", "Название", comparison.getName());
                writeMetadata(printer, "Сравнение", "Автор", DemoMasking.maskAuthor(comparison.getAuthor()));
                writeMetadata(printer, "Сравнение", "Дата создания", comparison.getCreatedAt());

                JsonNode variantA = snapshot.get("variantA");
                JsonNode variantB = snapshot.get("variantB");

                writeSection(printer, "Вариант A", variantA);
                writeSection(printer, "Вариант B", variantB);
                writeSection(printer, "Различия B - A", snapshot.get("differences"));

                writeComparisonSettingsVersion(printer, "A", variantA);
                writeComparisonSettingsVersion(printer, "B", variantB);
            }

            return toUtf8Csv(writer);

        } catch (Exception exception) {
            throw handleExportException("сравнения", id, exception);
        }
    }

    private void writeComparisonSettingsVersion(CSVPrinter printer, String variantName, JsonNode variant) throws IOException {

        if (variant == null || variant.isNull()) {
            return;
        }

        JsonNode calculationIdNode = variant.get("calculationId");

        if (calculationIdNode == null || !calculationIdNode.canConvertToLong()) {
            return;
        }

        long calculationId = calculationIdNode.longValue();
        Calculation calculation = calculationRepository.findById(calculationId).orElse(null);

        if (calculation == null) {
            return;
        }

        JsonNode catalog = objectMapper.readTree(calculation.getCatalogSnapshot());
        String section = "Версия настроек варианта " + variantName;
        writeMetadata(printer, section, "ID версии настроек", calculation.getSettingsVersionId());
        writeMetadata(printer, section, "Номер версии настроек", value(catalog, "settingsVersionNumber"));
    }

    private CSVPrinter createPrinter(StringWriter writer) throws IOException {
        writer.write('\uFEFF');
        CSVFormat format = CSVFormat.DEFAULT.builder().setDelimiter(';').setRecordSeparator("\r\n").setHeader(CSV_HEADERS).build();
        return new CSVPrinter(writer, format);
    }

    private byte[] toUtf8Csv(StringWriter writer) {
        return writer.toString().getBytes(StandardCharsets.UTF_8);
    }

    private void writeMetadata(CSVPrinter printer, String section, String name, Object value) throws IOException {

        if (value == null) {
            return;
        }

        String formattedValue = formatObjectValue(name, value);

        if (formattedValue.isBlank()) {
            return;
        }
        printer.printRecord("Метаданные", sanitizeCsvCell(section), sanitizeCsvCell(name), sanitizeCsvCell(formattedValue), "");
    }

    private void writeSection(CSVPrinter printer, String section, JsonNode node) throws IOException {
        if (node == null || node.isNull()) {
            return;
        }
        writeNode(printer, section, "", node);
    }

    private void writeNode(CSVPrinter printer, String section, String path, JsonNode node) throws IOException {

        if (node == null || node.isNull()) {
            return;
        }
        
        String field = lastPathPart(path);
        if (INTERNAL_FIELDS.contains(field)) {
            return;
        }

        if (node.isBoolean()) {
            return;
        }

        if (node.isTextual()) {
            String value = node.asString();

            if (value.isBlank()) {
                return;
            }

            if (value.matches("[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+")) {
                return;
            }

            if ("Оценка".equalsIgnoreCase(value) && (field.equals("speedLevel") || field.equals("ttftLevel") || field.equals("tpotLevel"))) {
                return;
            }
        }

        if (node.isObject()) {
            Iterator<Map.Entry<String, JsonNode>> fields = node.properties().iterator();

            while (fields.hasNext()) {
                Map.Entry<String, JsonNode> entry = fields.next();
                String childPath = path.isBlank() ? entry.getKey() : path + "." + entry.getKey();
                writeNode(printer, section, childPath, entry.getValue());
            }
            return;
        }

        if (node.isArray()) {
            int index = 0;

            for (JsonNode item : node) {
                writeNode(printer, section, path + "[" + index + "]", item);
                index++;
            }
            return;
        }
        String formattedValue = formatNodeValue(path, node);

        if (formattedValue.isBlank()) {
            return;
        }
        printer.printRecord("Данные", sanitizeCsvCell(section), sanitizeCsvCell(displayLabel(path)), sanitizeCsvCell(formattedValue), unit(path));
    }

    private String formatNodeValue(String path, JsonNode node) {
        if (node.isNumber()) {
            return formatNumber(node.decimalValue());
        }

        if (node.isTextual()) {
            String value = node.asString();

            if ("key".equals(lastPathPart(path))) {
                return SETTING_LABELS.getOrDefault(value, value);
            }

            if (isDateField(path)) {
                return formatDate(value);
            }
            return value;
        }

        return node.toString();
    }

    private String formatObjectValue(String name, Object value) {
        if (value instanceof java.time.temporal.TemporalAccessor) {
            return formatDate(value.toString());
        }

        if (value instanceof Number number) {
            return formatNumber(new BigDecimal(number.toString()));
        }
        return value.toString();
    }

    public static String sanitizeCsvCell(String value) {
        if (value == null || value.isEmpty() || PLAIN_DECIMAL_PATTERN.matcher(value).matches()) {
            return value;
        }
        char first = value.charAt(0);
        if (first == '\t' || first == '\r') {
            return "'" + value;
        }
        String leading = value.stripLeading();
        if (!leading.isEmpty()) {
            char firstVisible = leading.charAt(0);
            if (firstVisible == '=' || firstVisible == '+' || firstVisible == '-' || firstVisible == '@') {
                return "'" + value;
            }
        }
        return value;
    }

    private String formatNumber(BigDecimal number) {
        return number.setScale(DECIMAL_SCALE, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString().replace('.', ',');
    }

    private boolean isDateField(String path) {
        if (path == null || path.isBlank()) {
            return false;
        }
        String field = lastPathPart(path);
        return field.endsWith("At") || field.endsWith("Date") || field.equals("date") || field.equals("measuredAt");
    }

    private String formatDate(String value) {
        if (value == null || value.isBlank()) {
            return "";
        }
        try {
            return OffsetDateTime.parse(value)
                    .atZoneSameInstant(EXPORT_ZONE)
                    .format(EXPORT_DATE_TIME);
        } catch (DateTimeParseException ignored) {
        }
        try {
            return LocalDateTime.parse(value)
                    .atZone(EXPORT_ZONE)
                    .format(EXPORT_DATE_TIME);
        } catch (DateTimeParseException ignored) {
        }
        try {
            return LocalDate.parse(value).format(EXPORT_DATE);
        } catch (DateTimeParseException ignored) {
            return value;
        }
    }

    private String displayLabel(String path) {
        if (path == null || path.isBlank()) {
            return "Показатель";
        }

        String field = lastPathPart(path);
        String label = FIELD_LABELS.get(field);

        if (label != null) {
            return label;
        }

        String readable = field.replaceAll("([a-z])([A-Z])", "$1 $2").replace('_', ' ');

        if (readable.isBlank()) {
            return path;
        }
        return readable.substring(0, 1).toUpperCase() + readable.substring(1);
    }

    private String lastPathPart(String path) {
        int dotIndex = path.lastIndexOf('.');
        String field = dotIndex >= 0 ? path.substring(dotIndex + 1) : path;
        int bracketIndex = field.indexOf('[');

        if (bracketIndex >= 0) {
            field = field.substring(0, bracketIndex);
        }
        return field;
    }

    private String unit(String path) {
        if (path == null || path.isBlank()) {
            return "";
        }

        String field = lastPathPart(path);

        if (field.endsWith("Ms")) {
            return "мс";
        }

        if (field.endsWith("Seconds")) {
            return "с";
        }

        if (field.endsWith("Rub")) {
            return "руб.";
        }

        if (field.endsWith("Gb")) {
            return "ГБ";
        }

        if (field.endsWith("Kw")) {
            return "кВт";
        }

        if (field.endsWith("Rps") || field.equals("targetRps")) {
            return "запросов/с";
        }

        if (field.endsWith("Tokens")) {
            return "токенов";
        }

        if (field.equals("paramsMrd") || field.equals("activeParamsMrd")) {
            return "млрд параметров";
        }

        if (field.equals("electricityTariff")) {
            return "руб./кВт·ч";
        }

        if (field.equals("pue")) {
            return "коэффициент";
        }
        return "";
    }

    private IllegalStateException handleExportException(String entityType, Long id, Exception exception) {
        if (exception instanceof ResponseStatusException responseException) {
            throw responseException;
        }
        return new IllegalStateException("Не удалось сформировать CSV " + entityType + " ID " + id, exception);
    }

    private String value(JsonNode node, String field) {
        if (node == null || node.isNull()) {
            return "";
        }
        JsonNode value = node.get(field);
        if (value == null || value.isNull()) {
            return "";
        }
        return value.isTextual() ? value.asString() : value.toString();
    }
}