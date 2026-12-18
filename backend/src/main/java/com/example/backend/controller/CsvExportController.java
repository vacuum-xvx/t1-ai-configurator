package com.example.backend.controller;

import java.nio.charset.StandardCharsets;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.service.csvservice.CsvExportService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

@RestController
@RequiredArgsConstructor
@Tag(name = "Экспорт CSV")
@SecurityRequirement(name = "sessionCookie")
public class CsvExportController {

    private final CsvExportService csvExportService;

    @GetMapping(value = "/calculations/{id}/export/csv", produces = "text/csv")
    @Operation(summary = "Экспортировать расчёт в CSV",
            description = """
                    Формирует CSV-файл с входными данными,
                    выбранной конфигурацией, кандидатами,
                    результатами, затратами и версией настроек.
                    Кодировка UTF-8 с BOM, разделитель – точка с запятой.
                    """
    )
    @ApiResponses({
            @ApiResponse(
                    responseCode = "200",
                    description = "CSV-файл сформирован"
            ),
            @ApiResponse(
                    responseCode = "404",
                    description = "Расчёт не найден"
            )
    })
    public ResponseEntity<byte[]> exportCalculation(
            @PathVariable Long id,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "true") boolean candidates) {
        // candidates=false – без тысяч вариантов: КП нужны только вход, снимок модели и версия настроек
        byte[] content = csvExportService.exportCalculation(id, candidates);
        return csvResponse(content, "calculation-" + id + ".csv");
    }

    @GetMapping(value = "/comparisons/{id}/export/csv", produces = "text/csv")
    @Operation(summary = "Экспортировать сравнение в CSV",
            description = """
                    Формирует CSV-файл с вариантами A и B,
                    абсолютными и процентными различиями,
                    а также версиями настроек обоих расчётов.
                    Кодировка UTF-8 с BOM, разделитель – точка с запятой.
                    """
    )
    @ApiResponses({
            @ApiResponse(
                    responseCode = "200",
                    description = "CSV-файл сформирован"
            ),
            @ApiResponse(
                    responseCode = "404",
                    description = "Сравнение не найдено"
            )
    })
    public ResponseEntity<byte[]> exportComparison(@PathVariable Long id) {
        byte[] content = csvExportService.exportComparison(id);
        return csvResponse(content, "comparison-" + id + ".csv");
    }

    private ResponseEntity<byte[]> csvResponse(byte[] content, String filename) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(new MediaType("text", "csv", StandardCharsets.UTF_8));
        headers.setContentLength(content.length);
        headers.set(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"");
        return new ResponseEntity<>(content, headers, HttpStatus.OK);
    }
}
