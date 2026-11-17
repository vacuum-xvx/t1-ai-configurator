
package com.example.backend.controller;

import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.example.backend.dto.ImportReportDto;
import com.example.backend.service.importservice.CsvImportService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/import")
@RequiredArgsConstructor
@Tag(name = "Импорт CSV", description = "Импорт каталогов из CSV-файлов")
public class ImportController {

    private final CsvImportService csvImportService;

    @PostMapping(value = "/models", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Импорт моделей ИИ из CSV")
    public ResponseEntity<ImportReportDto> importModels(@RequestParam(value = "file", required = false) MultipartFile file) {
        return ResponseEntity.ok(
                csvImportService.importModels(file)
        );
    }

    @PostMapping(value = "/gpus", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Импорт GPU из CSV")
    public ResponseEntity<ImportReportDto> importGpus(@RequestParam(value = "file", required = false) MultipartFile file) {
        return ResponseEntity.ok(
                csvImportService.importGpus(file)
        );
    }

    @PostMapping(value = "/configurations", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Импорт конфигураций из CSV")
    public ResponseEntity<ImportReportDto> importConfigurations(@RequestParam(value = "file", required = false) MultipartFile file) {
        return ResponseEntity.ok(
                csvImportService.importConfigurations(file)
        );
    }

    @PostMapping(value = "/platforms", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Импорт серверных платформ из CSV")
    public ResponseEntity<ImportReportDto> importPlatforms(@RequestParam(value = "file", required = false) MultipartFile file) {
        return ResponseEntity.ok(csvImportService.importPlatforms(file));
    }

    @PostMapping(value = "/tests", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Импорт результатов тестирования из CSV")
    public ResponseEntity<ImportReportDto> importTests(@RequestParam("file") MultipartFile file) {
        return ResponseEntity.ok(csvImportService.importTests(file));
    }
}
