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
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.StandJobCreateRequestDto;
import com.example.backend.dto.StandJobResponseDto;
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
}
