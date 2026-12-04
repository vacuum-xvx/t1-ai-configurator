package com.example.backend.service.csvservice;

import java.io.IOException;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.Map;

import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVPrinter;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.entity.Calculation;
import com.example.backend.entity.CalculationComparison;
import com.example.backend.repository.CalculationComparisonRepository;
import com.example.backend.repository.CalculationRepository;

import lombok.RequiredArgsConstructor;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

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

    private final CalculationRepository calculationRepository;
    private final CalculationComparisonRepository comparisonRepository;
    private final ObjectMapper objectMapper;

    public byte[] exportCalculation(Long id) {
        Calculation calculation = calculationRepository.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Расчёт с ID " + id + " не найден"));

        try {
            JsonNode input = objectMapper.readTree(calculation.getInputData());
            JsonNode catalog = objectMapper.readTree(calculation.getCatalogSnapshot());
            JsonNode result = objectMapper.readTree(calculation.getResult());
            StringWriter writer = new StringWriter();
            writer.write('\uFEFF');

            try (CSVPrinter printer = new CSVPrinter(writer, CSVFormat.DEFAULT.builder().setDelimiter(';').setRecordSeparator("\r\n").setHeader(CSV_HEADERS).build())) {

                writeMetadata(printer, "Расчёт", "Дата создания", calculation.getCreatedAt());
                writeMetadata(printer, "Расчёт", "Автор", calculation.getAuthor());
                writeMetadata(printer, "Расчёт", "Сценарий", calculation.getScenario());
                writeMetadata(printer, "Расчёт", "Версия настроек ID", calculation.getSettingsVersionId());
                writeMetadata(printer, "Расчёт", "Номер версии настроек", value(catalog, "settingsVersionNumber"));
                writeMetadata(printer, "Расчёт","Версия приложения", calculation.getApplicationVersion());
                writeSection(printer, "Входные данные", input);

                if (catalog != null) {
                    writeSection(printer, "Снимок модели", catalog.get("model"));
                    writeSection(printer, "Настройки на момент расчёта", catalog.get("settings"));
                    writeSection(printer, "Статьи расходов на момент расчёта", catalog.get("costItems") );
                    writeSection(printer, "Тесты на момент расчёта", catalog.get("tests"));
                }

                if (result != null) {
                    writeSection(printer, "Выбранный вариант", result.get("selected"));
                    writeSection(printer, "Все подходящие кандидаты", result.get("candidates"));
                    writeSection(printer, "Отклонённые кандидаты", result.get("rejectedCandidates"));
                    writeSection(printer, "Итоговые показатели", result.get("result"));
                }
            }
            return writer.toString().getBytes(StandardCharsets.UTF_8);
        } catch (Exception exception) {
            if (exception instanceof ResponseStatusException responseException) {
                throw responseException;
            }
            throw new IllegalStateException("Не удалось сформировать CSV расчёта ID " + id, exception);
        }
    }

    public byte[] exportComparison(Long id) {
        CalculationComparison comparison = comparisonRepository.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Сравнение с ID " + id + " не найдено"));
        try {
            JsonNode snapshot = objectMapper.readTree(comparison.getSnapshot());
            StringWriter writer = new StringWriter();
            writer.write('\uFEFF');

            try (CSVPrinter printer = new CSVPrinter(writer, CSVFormat.DEFAULT.builder().setDelimiter(';').setRecordSeparator("\r\n").setHeader(CSV_HEADERS).build())) {
                writeMetadata(printer, "Сравнение", "Название", comparison.getName());
                writeMetadata(printer, "Сравнение", "Автор", comparison.getAuthor());
                writeMetadata(printer, "Сравнение", "Дата создания", comparison.getCreatedAt());
                JsonNode variantA = snapshot.get("variantA");
                JsonNode variantB = snapshot.get("variantB");
                writeSection(printer, "Вариант A", variantA);
                writeSection(printer, "Вариант B", variantB);
                writeSection(printer, "Различия B - A", snapshot.get("differences"));
                writeComparisonSettingsVersion(printer, "A", variantA);
                writeComparisonSettingsVersion(printer, "B", variantB);
            }
            return writer.toString().getBytes(StandardCharsets.UTF_8);
        } catch (Exception exception) {
            if (exception instanceof ResponseStatusException responseException) {
                throw responseException;
            }
            throw new IllegalStateException("Не удалось сформировать CSV сравнения ID " + id, exception);
        }
    }

    private void writeComparisonSettingsVersion(CSVPrinter printer, String variantName, JsonNode variant) throws IOException {

        if (variant == null || variant.isNull()) {
            return;
        }
        JsonNode calculationIdNode = variant.get("calculationId");
        if (calculationIdNode == null || calculationIdNode.isNull()) {
            return;
        }
        Long calculationId = calculationIdNode.longValue();
        Calculation calculation = calculationRepository.findById(calculationId).orElse(null);
        if (calculation == null) {
            return;
        }
        JsonNode catalog = objectMapper.readTree(calculation.getCatalogSnapshot());
        writeMetadata(
                printer,
                "Версия настроек варианта " + variantName,
                "ID версии настроек",
                calculation.getSettingsVersionId()
        );

        writeMetadata(
                printer,
                "Версия настроек варианта " + variantName,
                "Номер версии настроек",
                value(catalog, "settingsVersionNumber")
        );
    }

    private void writeMetadata(CSVPrinter printer, String section, String name, Object value) throws IOException {
        printer.printRecord("Метаданные", section, name, value == null ? "" : value, "");
    }

    private void writeSection(CSVPrinter printer, String section, JsonNode node) throws IOException {
        if (node == null || node.isNull()) {
            return;
        }
        writeNode(printer, section, "", node);
    }

    private void writeNode(CSVPrinter printer, String section, String path, JsonNode node) throws IOException {

        if (node == null || node.isNull()) {
            printer.printRecord("Данные", section, path, "", unit(path));
            return;
        }

        if (node.isObject()) {
            Iterator<Map.Entry<String, JsonNode>> fields = node.properties().iterator();
            while (fields.hasNext()) {
                Map.Entry<String, JsonNode> field = fields.next();
                String childPath = path.isBlank() ? field.getKey() : path + "." + field.getKey();
                writeNode(printer, section, childPath, field.getValue());
            }
            return;
        }

        if (node.isArray()) {
            int index = 0;

            for (JsonNode item : node) {
                String childPath = path + "[" + index + "]";
                writeNode(printer, section, childPath, item);
                index++;
            }

            if (index == 0) {
                printer.printRecord("Данные", section, path, "", "");
            }
            return;
        }
        String value = node.isTextual() ? node.asString() : node.toString();
        printer.printRecord("Данные", section, path, value, unit(path));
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

    private String unit(String path) {
        if (path == null) {
            return "";
        }
        if (path.endsWith("Ms") || path.endsWith("Ms]")) {
            return "мс";
        }
        if (path.endsWith("Rub") || path.endsWith("Rub]")) {
            return "руб.";
        }
        if (path.endsWith("Gb") || path.endsWith("Gb]")) {
            return "ГБ";
        }
        if (path.endsWith("Kw") || path.endsWith("Kw]")) {
            return "кВт";
        }
        if (path.endsWith("Rps") || path.endsWith("Rps]")) {
            return "запросов/с";
        }
        if (path.endsWith("Tokens") || path.endsWith("Tokens]")) {
            return "токенов";
        }
        return "";
    }
}
