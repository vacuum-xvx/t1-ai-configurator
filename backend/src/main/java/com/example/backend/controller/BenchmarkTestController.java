package com.example.backend.controller;

import java.util.List;

import org.springdoc.core.annotations.ParameterObject;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.BenchmarkTestFilterDto;
import com.example.backend.dto.BenchmarkTestRequestDto;
import com.example.backend.dto.BenchmarkTestResponseDto;
import com.example.backend.service.BenchmarkTestService;
import com.example.backend.util.PaginationSlice;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/tests")
@SecurityRequirement(name = "sessionCookie")
@RequiredArgsConstructor
@Tag(name = "Benchmark тесты", description = "Каталог результатов тестирования моделей")
public class BenchmarkTestController {

    private final BenchmarkTestService testService;

    @PostMapping
    @Operation(
        summary = "Создать результат тестирования",
        description = "Добавляет результат тестирования в каталог"
    )
    @ApiResponses({
            @ApiResponse(
                    responseCode = "201",
                    description = "Тест успешно создан",
                    content = @Content(
                            mediaType = "application/json",
                            schema = @Schema(
                                    implementation = BenchmarkTestResponseDto.class
                            ),
                            examples = @ExampleObject(
                                    name = "Созданный тест",
                                    value = """
                                    {
                                    "id": 25,
                                    "modelId": 10,
                                    "modelName": "Llama 3.3 70B Instruct",
                                    "gpuId": 17,
                                    "gpuName": "NVIDIA H100 SXM",
                                    "platformId": 1,
                                    "platformName": "NVIDIA HGX H100 8-GPU",
                                    "gpuCount": 8,
                                    "tp": 8,
                                    "runtime": "vLLM",
                                    "runtimeVersion": "0.8.5",
                                    "weightsPrecision": "FP16",
                                    "kvPrecision": "FP16",
                                    "inputTokens": 4096,
                                    "outputTokens": 1024,
                                    "concurrency": 16,
                                    "requestRate": 10.0,
                                    "numRequests": 100,
                                    "numWarmups": 10,
                                    "ttftP50Ms": 120.5,
                                    "ttftP90Ms": 180.2,
                                    "ttftP99Ms": 250.8,
                                    "tpotP50Ms": 35.2,
                                    "tpotP90Ms": 45.1,
                                    "tpotP99Ms": 55.7,
                                    "itlP99Ms": 60.1,
                                    "e2eP99Ms": 58000.0,
                                    "outputThroughput": 1250.5,
                                    "requestThroughput": 10.0,
                                    "peakVramGb": 75.5,
                                    "sourceType": "OUR_SERVICE",
                                    "sourceUrl": "https://example.com/benchmark",
                                    "measuredAt": "2026-11-17T10:00:00Z",
                                    "rawJson": null,
                                    "comment": "Пример результата тестирования"
                                    }
                                    """
                            )
                    )
            ),
            @ApiResponse(
                    responseCode = "400",
                    description = "Некорректные данные или ошибки валидации"
            )
    })
    public ResponseEntity<BenchmarkTestResponseDto> create(
            @Valid @RequestBody BenchmarkTestRequestDto dto) {

        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(testService.create(dto));
    }

    @GetMapping
    @Operation(summary = "Получить список тестов с фильтрацией")
    public ResponseEntity<List<BenchmarkTestResponseDto>> getAll(
            @Valid @ParameterObject @ModelAttribute BenchmarkTestFilterDto filter,
            @RequestParam(required = false) Integer offset,
            @RequestParam(required = false) Integer limit
    ) {

        return ResponseEntity.ok(PaginationSlice.slice(testService.getAll(filter), offset, limit));
    }

    @GetMapping("/{id}")
    @Operation(
            summary = "Получить тест по ID",
            description = "Возвращает полную информацию о результате тестирования"
    )
    @ApiResponses({
            @ApiResponse(
                    responseCode = "200",
                    description = "Тест найден",
                    content = @Content(
                            mediaType = "application/json",
                            schema = @Schema(
                                    implementation = BenchmarkTestResponseDto.class
                            ),
                            examples = @ExampleObject(
                                    name = "Результат теста",
                                    value = """
                                    {
                                    "id": 25,
                                    "modelId": 10,
                                    "modelName": "Llama 3.3 70B Instruct",
                                    "gpuId": 17,
                                    "gpuName": "NVIDIA H100 SXM",
                                    "platformId": 1,
                                    "platformName": "NVIDIA HGX H100 8-GPU",
                                    "gpuCount": 8,
                                    "tp": 8,
                                    "runtime": "llm-d-inference-sim",
                                    "runtimeVersion": "v1.2.0",
                                    "weightsPrecision": "FP16",
                                    "kvPrecision": "FP16",
                                    "inputTokens": 2000,
                                    "outputTokens": 500,
                                    "concurrency": 16,
                                    "requestRate": null,
                                    "numRequests": 200,
                                    "numWarmups": 16,
                                    "ttftP50Ms": 52.1,
                                    "ttftP90Ms": 61.8,
                                    "ttftP99Ms": 74.3,
                                    "tpotP50Ms": 4.9,
                                    "tpotP90Ms": 5.6,
                                    "tpotP99Ms": 6.8,
                                    "itlP99Ms": 7.1,
                                    "e2eP99Ms": 3512.4,
                                    "outputThroughput": 2875.6,
                                    "requestThroughput": 5.75,
                                    "peakVramGb": null,
                                    "sourceType": "SIMULATOR",
                                    "sourceUrl": "stand://jobs/42",
                                    "measuredAt": "2026-11-22T10:15:38Z",
                                    "rawJson": null,
                                    "comment": "Инструмент: vllm bench serve 0.11.0"
                                    }
                                    """
                            )
                    )
            ),
            @ApiResponse(
                    responseCode = "404",
                    description = "Тест не найден"
            )
    })
    public ResponseEntity<BenchmarkTestResponseDto> getById(
            @PathVariable Long id) {

        return ResponseEntity.ok(testService.getById(id));
    }

    @PutMapping("/{id}")
    @Operation(
            summary = "Обновить результат тестирования",
            description = "Изменяет существующий результат тестирования"
    )
    @ApiResponses({
            @ApiResponse(
                    responseCode = "200",
                    description = "Тест успешно обновлён",
                    content = @Content(
                            mediaType = "application/json",
                            schema = @Schema(
                                    implementation = BenchmarkTestResponseDto.class
                            )
                    )
            ),
            @ApiResponse(
                    responseCode = "400",
                    description = "Некорректные данные"
            ),
            @ApiResponse(
                    responseCode = "404",
                    description = "Тест не найден"
            )
    })
    public ResponseEntity<BenchmarkTestResponseDto> update(
            @PathVariable Long id,
            @Valid @RequestBody BenchmarkTestRequestDto dto) {

        return ResponseEntity.ok(testService.update(id, dto));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Удалить результат тестирования")
    public ResponseEntity<Void> delete(@PathVariable Long id) {

        testService.delete(id);

        return ResponseEntity.noContent().build();
    }
}
