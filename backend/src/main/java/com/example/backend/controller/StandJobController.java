package com.example.backend.controller;

import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.StandAgentJobResponseDto;
import com.example.backend.dto.StandJobCreateRequestDto;
import com.example.backend.dto.StandJobFailRequestDto;
import com.example.backend.dto.StandJobResponseDto;
import com.example.backend.dto.StandJobResultRequestDto;
import com.example.backend.dto.StandJobResultResponseDto;
import com.example.backend.dto.StandJobRoutingResponseDto;
import com.example.backend.service.StandJobScheduler;
import com.example.backend.service.StandJobService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.Parameters;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/stand/jobs")
@Tag(name = "Заявки на тестирование стенда")
public class StandJobController {

    @GetMapping("/clusters")
    public List<com.example.backend.dto.ClusterPlan> clusters() {
        return jobService.clusters();
    }

    @PostMapping("/cluster-preview")
    public StandJobService.PipelineEstimate preview(@Valid @RequestBody StandJobCreateRequestDto dto) {
        return jobService.previewCluster(dto);
    }

    private final StandJobService jobService;
    private final StandJobScheduler scheduler;

    @Autowired
    public StandJobController(StandJobService jobService, StandJobScheduler scheduler) {
        this.jobService = jobService;
        this.scheduler = scheduler;
    }

    public StandJobController(StandJobService jobService) {
        this(jobService, null);
    }

    @PostMapping
    @Operation(
            summary = "Создать заявку на тестирование стенда",
            description = "Создаёт заявку со статусом QUEUED."
    )
    @io.swagger.v3.oas.annotations.parameters.RequestBody(
            required = true,
            content = @Content(
                    mediaType = "application/json",
                    examples = @ExampleObject(
                            name = "Новая заявка",
                            value = """
                                    {
                                      "calculationId": 1,
                                      "variant": {
                                        "model": {
                                          "id": 1
                                        },
                                        "gpu": {
                                          "id": 1
                                        },
                                        "gpuCount": 8,
                                        "platform": {
                                          "id": 1
                                        },
                                        "tp": 8,
                                        "weightsPrecision": "FP16",
                                        "kvPrecision": "FP16"
                                      },
                                      "load": {
                                        "inputTokens": 4096,
                                        "outputTokens": 1024,
                                        "concurrency": 16,
                                        "requestRate": 10.0
                                      }
                                    }
                                    """
                    )
            )
    )
    @ApiResponses({
            @ApiResponse(
                    responseCode = "201",
                    description = "Заявка успешно создана",
                    content = @Content(
                            mediaType = "application/json",
                            examples = @ExampleObject(
                                    value = """
                                            {
                                              "id": 1,
                                              "calculationId": 1,
                                              "status": "QUEUED",
                                              "createdAt": "2026-11-23T10:00:00Z",
                                              "startedAt": null,
                                              "finishedAt": null,
                                              "error": null,
                                              "testId": null,
                                              "variant": {
                                                "model": {
                                                  "id": 1,
                                                  "name": "Llama 3.3 70B",
                                                  "hfId": "meta-llama/Llama-3.3-70B-Instruct"
                                                },
                                                "gpu": {
                                                  "id": 1,
                                                  "name": "NVIDIA H100 SXM"
                                                },
                                                "gpuCount": 8,
                                                "platform": {
                                                  "id": 1,
                                                  "name": "HGX H100"
                                                },
                                                "tp": 8,
                                                "weightsPrecision": "FP16",
                                                "kvPrecision": "FP16"
                                              },
                                              "load": {
                                                "inputTokens": 4096,
                                                "outputTokens": 1024,
                                                "concurrency": 16,
                                                "requestRate": 10.0
                                              }
                                            }
                                            """
                            )
                    )
            ),
            @ApiResponse(responseCode = "400", description = "Некорректные параметры заявки"),
            @ApiResponse(responseCode = "404", description = "Расчёт, модель, GPU или платформа не найдены")
    })
    public ResponseEntity<StandJobResponseDto> create(
            @Valid @RequestBody StandJobCreateRequestDto dto) {

        StandJobResponseDto created = jobService.create(dto);
        if (scheduler != null) {
            scheduler.schedulePendingJobs();
            created = jobService.getById(created.id());
        }
        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(created);
    }

    @GetMapping
    @Operation(
            summary = "Получить список заявок стенда",
            description = "Возвращает все заявки на тестирование или фильтр по стенду (?standId=...)."
    )
    @ApiResponse(
            responseCode = "200",
            description = "Список заявок",
            content = @Content(
                    mediaType = "application/json",
                    examples = @ExampleObject(
                            value = """
                                    [
                                      {
                                        "id": 1,
                                        "calculationId": 1,
                                        "status": "QUEUED",
                                        "createdAt": "2026-11-23T10:00:00Z",
                                        "startedAt": null,
                                        "finishedAt": null,
                                        "error": null,
                                        "testId": null,
                                        "variant": {
                                          "model": {
                                            "id": 1,
                                            "name": "Llama 3.3 70B",
                                            "hfId": "meta-llama/Llama-3.3-70B-Instruct"
                                          },
                                          "gpu": {
                                            "id": 1,
                                            "name": "NVIDIA H100 SXM"
                                          },
                                          "gpuCount": 8,
                                          "platform": {
                                            "id": 1,
                                            "name": "HGX H100"
                                          },
                                          "tp": 8,
                                          "weightsPrecision": "FP16",
                                          "kvPrecision": "FP16"
                                        },
                                        "load": {
                                          "inputTokens": 4096,
                                          "outputTokens": 1024,
                                          "concurrency": 16,
                                          "requestRate": 10.0
                                        }
                                      }
                                    ]
                                    """
                    )
            )
    )
    public ResponseEntity<List<StandJobResponseDto>> getAll(
            @RequestParam(required = false) Long standId,
            @RequestParam(defaultValue = "" + StandJobService.DEFAULT_JOBS_LIMIT) int limit) {
        return ResponseEntity.ok(jobService.getAll(standId, limit));
    }

    @GetMapping("/{id}")
    @Operation(
            summary = "Получить заявку стенда по ID",
            description = "Пример запроса: GET /api/stand/jobs/1"
    )
    @ApiResponses({
            @ApiResponse(
                    responseCode = "200",
                    description = "Заявка найдена",
                    content = @Content(
                            mediaType = "application/json",
                            examples = @ExampleObject(
                                    value = """
                                            {
                                              "id": 1,
                                              "calculationId": 1,
                                              "status": "RUNNING",
                                              "createdAt": "2026-11-23T10:00:00Z",
                                              "startedAt": "2026-11-23T10:01:00Z",
                                              "finishedAt": null,
                                              "error": null,
                                              "testId": null,
                                              "variant": {
                                                "model": {
                                                  "id": 1,
                                                  "name": "Llama 3.3 70B",
                                                  "hfId": "meta-llama/Llama-3.3-70B-Instruct"
                                                },
                                                "gpu": {
                                                  "id": 1,
                                                  "name": "NVIDIA H100 SXM"
                                                },
                                                "gpuCount": 8,
                                                "platform": {
                                                  "id": 1,
                                                  "name": "HGX H100"
                                                },
                                                "tp": 8,
                                                "weightsPrecision": "FP16",
                                                "kvPrecision": "FP16"
                                              },
                                              "load": {
                                                "inputTokens": 4096,
                                                "outputTokens": 1024,
                                                "concurrency": 16,
                                                "requestRate": 10.0
                                              }
                                            }
                                            """
                            )
                    )
            ),
            @ApiResponse(responseCode = "404", description = "Заявка не найдена")
    })
    public ResponseEntity<StandJobResponseDto> getById(
            @PathVariable Long id) {

        return ResponseEntity.ok(jobService.getById(id));
    }

    @GetMapping("/{id}/routing")
    @Operation(
            summary = "Диагностика маршрутизации заявки по стендам",
            description = "Возвращает оценку совместимости и приоритета каждого стенда для выполнения заявки."
    )
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Диагностика маршрутизации"),
            @ApiResponse(responseCode = "404", description = "Заявка не найдена")
    })
    public ResponseEntity<StandJobRoutingResponseDto> getRouting(
            @PathVariable Long id) {

        return ResponseEntity.ok(jobService.getRouting(id));
    }

    @DeleteMapping("/{id}")
    @Operation(
            summary = "Отменить заявку в очереди",
            description = "Отменяет заявку со статусом QUEUED. Пример: DELETE /api/stand/jobs/1"
    )
    @ApiResponses({
            @ApiResponse(responseCode = "204", description = "Заявка успешно отменена"),
            @ApiResponse(responseCode = "404", description = "Заявка не найдена"),
            @ApiResponse(responseCode = "409", description = "Заявку нельзя отменить в текущем статусе")
    })
    public ResponseEntity<Void> cancel(@PathVariable Long id) {
        jobService.cancel(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/next")
    @Operation(
            summary = "Получить следующую заявку агентом стенда",
            description = "Получает старейшую заявку QUEUED и переводит её в RUNNING.",
            security = @SecurityRequirement(name = "bearerAuth")
    )
    @Parameters({
            @Parameter(
                    name = "Authorization",
                    description = "Токен агента стенда в формате Bearer <token>",
                    required = true,
                    example = "Bearer your-secret-agent-token"
            )
    })
    @ApiResponses({
            @ApiResponse(
                    responseCode = "200",
                    description = "Заявка получена",
                    content = @Content(
                            mediaType = "application/json",
                            examples = @ExampleObject(
                                    value = """
                                            {
                                              "id": 1,
                                              "createdAt": "2026-11-23T10:00:00Z",
                                              "startedAt": "2026-11-23T10:01:00Z",
                                              "variant": {
                                                "model": {
                                                  "id": 1,
                                                  "name": "Llama 3.3 70B",
                                                  "hfId": "meta-llama/Llama-3.3-70B-Instruct"
                                                },
                                                "gpu": {
                                                  "id": 1,
                                                  "name": "NVIDIA H100 SXM"
                                                },
                                                "gpuCount": 8,
                                                "platform": {
                                                  "id": 1,
                                                  "name": "HGX H100"
                                                },
                                                "tp": 8,
                                                "weightsPrecision": "FP16",
                                                "kvPrecision": "FP16"
                                              },
                                              "load": {
                                                "inputTokens": 4096,
                                                "outputTokens": 1024,
                                                "concurrency": 16,
                                                "requestRate": 10.0
                                              }
                                            }
                                            """
                            )
                    )
            ),
            @ApiResponse(responseCode = "204", description = "Очередь пуста"),
            @ApiResponse(responseCode = "401", description = "Отсутствует или неверен токен агента")
    })
    public ResponseEntity<StandAgentJobResponseDto> getNext(
            @RequestHeader(value = "Authorization", required = false)
            String authorization,
            @Parameter(description = "Модели (hfId), развёрнутые у агента; общий агент без стенда получает только заявки на них")
            @RequestParam(value = "model", required = false)
            java.util.List<String> models) {

        StandAgentJobResponseDto job = jobService.getNext(authorization, models);

        if (job == null) {
            return ResponseEntity.noContent().build();
        }

        return ResponseEntity.ok(job);
    }

    @PostMapping("/{id}/result")
    @Operation(
            summary = "Передать результат тестирования",
            description = "Сохраняет результат тестирования и создаёт тест с источником OUR_SERVICE или SIMULATOR.",
            security = @SecurityRequirement(name = "bearerAuth")
    )
    @Parameters({
            @Parameter(
                    name = "Authorization",
                    description = "Токен агента стенда",
                    required = true,
                    example = "Bearer your-secret-agent-token"
            )
    })
    @io.swagger.v3.oas.annotations.parameters.RequestBody(
            required = true,
            content = @Content(
                    mediaType = "application/json",
                    examples = @ExampleObject(
                            name = "Результат тестирования",
                            value = """
                                    {
                                      "metrics": {
                                        "ttftMs": {
                                          "p50": 52.1,
                                          "p90": 61.8,
                                          "p99": 74.3
                                        },
                                        "tpotMs": {
                                          "p50": 4.9,
                                          "p90": 5.6,
                                          "p99": 6.8
                                        },
                                        "itlP99Ms": 7.1,
                                        "e2eP99Ms": 3512.4,
                                        "outputThroughput": 2875.6,
                                        "requestThroughput": 5.75,
                                        "completedRequests": 200,
                                        "failedRequests": 0,
                                        "durationS": 60.0
                                      },
                                      "run": {
                                        "runtime": "vLLM",
                                        "runtimeVersion": "0.11.0",
                                        "tool": "vllm bench serve",
                                        "toolVersion": "0.11.0",
                                        "command": "vllm bench serve ...",
                                        "numPrompts": 200,
                                        "numWarmups": 16,
                                        "startedAt": "2026-11-23T10:00:00Z",
                                        "finishedAt": "2026-11-23T10:01:00Z"
                                      },
                                      "raw": {
                                        "example": "original vLLM result"
                                      }
                                    }
                                    """
                    )
            )
    )
    @ApiResponses({
            @ApiResponse(
                    responseCode = "200",
                    description = "Результат сохранён, тест создан",
                    content = @Content(
                            mediaType = "application/json",
                            examples = @ExampleObject(
                                    value = """
                                            {
                                              "testId": 123
                                            }
                                            """
                            )
                    )
            ),
            @ApiResponse(responseCode = "400", description = "Некорректный результат тестирования"),
            @ApiResponse(responseCode = "401", description = "Неверный токен агента"),
            @ApiResponse(responseCode = "403", description = "Заявка принадлежит другому стенду"),
            @ApiResponse(responseCode = "404", description = "Заявка не найдена"),
            @ApiResponse(responseCode = "409", description = "Заявка не находится в статусе RUNNING или истёк таймаут")
    })
    public ResponseEntity<StandJobResultResponseDto> complete(
            @PathVariable Long id,
            @RequestHeader(value = "Authorization", required = false)
            String authorization,
            @Valid @RequestBody StandJobResultRequestDto dto) {

        return ResponseEntity.ok(
                jobService.complete(id, authorization, dto)
        );
    }

    @PostMapping("/{id}/fail")
    @Operation(
            summary = "Передать информацию об ошибке тестирования",
            description = "Сохраняет ошибку выполнения заявки.",
            security = @SecurityRequirement(name = "bearerAuth")
    )
    @Parameters({
            @Parameter(
                    name = "Authorization",
                    description = "Токен агента стенда",
                    required = true,
                    example = "Bearer your-secret-agent-token"
            )
    })
    @io.swagger.v3.oas.annotations.parameters.RequestBody(
            required = true,
            content = @Content(
                    mediaType = "application/json",
                    examples = @ExampleObject(
                            name = "Ошибка выполнения",
                            value = """
                                    {
                                      "error": "модель не развёрнута на стенде",
                                      "log": "Model meta-llama/Llama-3.3-70B-Instruct was not found in deployed models"
                                    }
                                    """
                    )
            )
    )
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Ошибка выполнения сохранена"),
            @ApiResponse(responseCode = "400", description = "Некорректное описание ошибки"),
            @ApiResponse(responseCode = "401", description = "Неверный токен агента"),
            @ApiResponse(responseCode = "403", description = "Заявка принадлежит другому стенду"),
            @ApiResponse(responseCode = "404", description = "Заявка не найдена"),
            @ApiResponse(responseCode = "409", description = "Заявка не находится в статусе RUNNING")
    })
    public ResponseEntity<Void> fail(
            @PathVariable Long id,
            @RequestHeader(value = "Authorization", required = false)
            String authorization,
            @Valid @RequestBody StandJobFailRequestDto dto) {

        jobService.fail(id, authorization, dto);
        return ResponseEntity.ok().build();
    }
}