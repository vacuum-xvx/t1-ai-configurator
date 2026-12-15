package com.example.backend.controller;

import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.StandAcceptingRequestDto;
import com.example.backend.dto.StandCreatedResponseDto;
import com.example.backend.dto.StandEngineImageRequestDto;
import com.example.backend.dto.StandEngineImageResponseDto;
import com.example.backend.dto.StandHeartbeatRequestDto;
import com.example.backend.dto.StandHeartbeatResponseDto;
import com.example.backend.dto.StandImageCheckRequestDto;
import com.example.backend.dto.StandImageCheckResponseDto;
import com.example.backend.dto.StandRegistryRequestDto;
import com.example.backend.dto.StandRegistryResponseDto;
import com.example.backend.dto.StandRequestDto;
import com.example.backend.dto.StandResponseDto;
import com.example.backend.dto.StandTaskResponseDto;
import com.example.backend.dto.StandTokenResponseDto;
import com.example.backend.dto.StandTrustHostKeyRequestDto;
import com.example.backend.entity.StandTaskType;
import com.example.backend.service.StandImageCheckService;
import com.example.backend.service.StandService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/stands")
@RequiredArgsConstructor
@Tag(name = "Стенды", description = "Управление GPU-стендами, токенами агентов и каталогом образов")
public class StandController {

    private final StandService standService;
    private final StandImageCheckService imageCheckService;

    @GetMapping
    @Operation(summary = "Получить список стендов")
    @ApiResponse(responseCode = "200", description = "Список стендов")
    public ResponseEntity<List<StandResponseDto>> getAll() {
        return ResponseEntity.ok(standService.getAll());
    }

    @GetMapping("/{id}")
    @Operation(summary = "Получить стенд по ID")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Стенд найден"),
            @ApiResponse(responseCode = "404", description = "Стенд не найден")
    })
    public ResponseEntity<StandResponseDto> getById(@PathVariable Long id) {
        return ResponseEntity.ok(standService.getById(id));
    }

    @PostMapping
    @Operation(
            summary = "Зарегистрировать новый стенд",
            description = "Создаёт стенд и однократно возвращает персональный токен агента."
    )
    @ApiResponses({
            @ApiResponse(responseCode = "201", description = "Стенд успешно создан"),
            @ApiResponse(responseCode = "400", description = "Некорректные параметры стенда"),
            @ApiResponse(responseCode = "409", description = "Стенд с таким названием уже существует")
    })
    public ResponseEntity<StandCreatedResponseDto> create(@Valid @RequestBody StandRequestDto dto) {
        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(standService.create(dto));
    }

    @PutMapping("/{id}")
    @Operation(summary = "Обновить параметры стенда")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Стенд обновлён"),
            @ApiResponse(responseCode = "400", description = "Некорректные параметры стенда"),
            @ApiResponse(responseCode = "404", description = "Стенд не найден"),
            @ApiResponse(responseCode = "409", description = "Стенд с таким названием уже существует")
    })
    public ResponseEntity<StandResponseDto> update(
            @PathVariable Long id,
            @Valid @RequestBody StandRequestDto dto) {
        return ResponseEntity.ok(standService.update(id, dto));
    }

    @PatchMapping("/{id}/accepting")
    @Operation(summary = "Включить или приостановить приём заявок стендом")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Состояние приёма заявок обновлено"),
            @ApiResponse(responseCode = "400", description = "Некорректное тело запроса"),
            @ApiResponse(responseCode = "404", description = "Стенд не найден")
    })
    public ResponseEntity<StandResponseDto> setAccepting(
            @PathVariable Long id,
            @Valid @RequestBody StandAcceptingRequestDto dto) {
        return ResponseEntity.ok(
                standService.setAccepting(id, Boolean.TRUE.equals(dto.getAcceptingJobs()))
        );
    }

    @PostMapping("/{id}/rotate-token")
    @Operation(
            summary = "Перевыпустить токен агента стенда",
            description = "Аннулирует предыдущий токен и однократно возвращает новый."
    )
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Токен успешно перевыпущен"),
            @ApiResponse(responseCode = "404", description = "Стенд не найден")
    })
    public ResponseEntity<StandTokenResponseDto> rotateToken(@PathVariable Long id) {
        return ResponseEntity.ok(standService.rotateToken(id));
    }

    @PostMapping("/{id}/check-api")
    @Operation(summary = "Проверить доступность Inference API и загрузить список моделей")
    public ResponseEntity<StandResponseDto> checkApi(@PathVariable Long id) {
        return ResponseEntity.ok(standService.checkApiConnection(id));
    }

    @PostMapping("/{id}/check-image")
    @Operation(
            summary = "Проверить доступ к образу с самого стенда",
            description = "Задача воркеру: по SSH смотрит, скачан ли образ на стенде или виден ли он в Registry. "
                    + "Образ не обязательно сохранять у стенда – передаётся в теле."
    )
    public ResponseEntity<StandTaskResponseDto> checkImageOnStand(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body
    ) {
        Object ref = body != null ? body.get("imageRef") : null;
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(standService.enqueueStandTask(id, StandTaskType.CHECK_IMAGE,
                        Map.of("imageRef", ref == null ? "" : String.valueOf(ref).trim())));
    }

    @DeleteMapping("/{id}/cached-models")
    @Operation(
            summary = "Удалить скачанную модель со стенда",
            description = "Задача воркеру: по SSH удаляет папку models--org--name из кэша Hugging Face на стенде. "
                    + "Только для стендов, которыми управляет сервис, и не во время теста."
    )
    public ResponseEntity<StandTaskResponseDto> deleteCachedModel(
            @PathVariable Long id,
            @RequestParam String hfId
    ) {
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(standService.enqueueStandTask(id, StandTaskType.DELETE_MODEL, Map.of("hfId", hfId.trim())));
    }

    @PostMapping("/{id}/recovery/retry")
    @Operation(summary = "Повторить восстановление стенда после сбоя прямо сейчас")
    public ResponseEntity<StandResponseDto> retryRecovery(@PathVariable Long id) {
        return ResponseEntity.ok(standService.retryRecovery(id));
    }

    @PostMapping("/{id}/recovery/release")
    @Operation(
            summary = "Снять блокировку после сбоя вручную",
            description = "Для случая, когда человек сам убедился, что стенд готов к новым тестам."
    )
    public ResponseEntity<StandResponseDto> releaseRecovery(@PathVariable Long id) {
        return ResponseEntity.ok(standService.releaseRecovery(id));
    }

    @PostMapping("/{id}/trust-host-key")
    @Operation(summary = "Закрепить проверенный SSH host key стенда")
    public ResponseEntity<StandResponseDto> trustHostKey(
            @PathVariable Long id,
            @Valid @RequestBody StandTrustHostKeyRequestDto dto
    ) {
        return ResponseEntity.ok(standService.trustHostKey(id, dto));
    }

    @PostMapping("/{id}/inspect-ssh")
    @Operation(summary = "Поставить задачу инспекции SSH-окружения стенда через Benchmark Worker")
    public ResponseEntity<StandTaskResponseDto> inspectSsh(
            @PathVariable Long id,
            @RequestParam(defaultValue = "false") boolean trustHostKey,
            @Parameter(description = "Отпечаток, который человек сверил; обязателен вместе с trustHostKey=true")
            @RequestParam(required = false) String fingerprint
    ) {
        if (trustHostKey && (fingerprint == null || fingerprint.isBlank())) {
            throw new org.springframework.web.server.ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Чтобы доверять ключу сервера, передайте отпечаток, который вы сверили");
        }
        Map<String, Object> payload = trustHostKey
                ? Map.of("trustHostKey", true, "expectedFingerprint", fingerprint.trim())
                : Map.of("trustHostKey", false);
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(standService.enqueueStandTask(id, StandTaskType.INSPECT_SSH, payload));
    }

    @PostMapping("/{id}/provision-ssh")
    @Operation(summary = "Поставить задачу настройки окружения стенда по SSH через Benchmark Worker")
    public ResponseEntity<StandTaskResponseDto> provisionSsh(
            @PathVariable Long id,
            @RequestBody(required = false) Map<String, Object> options
    ) {
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(standService.enqueueStandTask(id, StandTaskType.PROVISION_SSH, options));
    }

    @PostMapping("/{id}/check-tunnel-api")
    @Operation(summary = "Проверить закрытый Inference API стенда через SSH-туннель")
    public ResponseEntity<StandTaskResponseDto> checkTunnelApi(@PathVariable Long id) {
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(standService.enqueueStandTask(id, StandTaskType.CHECK_TUNNEL_API, null));
    }

    @GetMapping("/{id}/tasks")
    @Operation(summary = "Получить последние задачи проверки/настройки стенда")
    public ResponseEntity<List<StandTaskResponseDto>> getStandTasks(@PathVariable Long id) {
        return ResponseEntity.ok(standService.getTasksForStand(id));
    }

    @GetMapping("/tasks/{taskId}")
    @Operation(summary = "Получить статус задачи проверки/настройки стенда")
    public ResponseEntity<StandTaskResponseDto> getTask(@PathVariable Long taskId) {
        return ResponseEntity.ok(standService.getTask(taskId));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Удалить стенд")
    @ApiResponses({
            @ApiResponse(responseCode = "204", description = "Стенд удалён"),
            @ApiResponse(responseCode = "404", description = "Стенд не найден"),
            @ApiResponse(responseCode = "409", description = "На стенде есть выполняющиеся заявки")
    })
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        standService.delete(id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/agent/heartbeat")
    @Operation(
            summary = "Heartbeat агента стенда",
            description = "Обновляет время последней активности, версии рантайма и список моделей стенда.",
            security = @SecurityRequirement(name = "bearerAuth")
    )
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Heartbeat принят"),
            @ApiResponse(responseCode = "401", description = "Отсутствует или неверен токен агента")
    })
    public ResponseEntity<StandHeartbeatResponseDto> heartbeat(
            @Parameter(description = "Токен агента в формате Bearer <token>", required = true)
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @Valid @RequestBody(required = false) StandHeartbeatRequestDto dto) {
        return ResponseEntity.ok(standService.heartbeat(authorization, dto));
    }

    @GetMapping("/registries")
    @Operation(summary = "Получить список Docker Registry")
    @ApiResponse(responseCode = "200", description = "Список Registry")
    public ResponseEntity<List<StandRegistryResponseDto>> getRegistries() {
        return ResponseEntity.ok(standService.getRegistries());
    }

    @PostMapping("/registries")
    @Operation(summary = "Добавить Docker Registry")
    @ApiResponses({
            @ApiResponse(responseCode = "201", description = "Registry создан"),
            @ApiResponse(responseCode = "400", description = "Некорректные данные Registry"),
            @ApiResponse(responseCode = "409", description = "Registry с таким доменом уже существует")
    })
    public ResponseEntity<StandRegistryResponseDto> createRegistry(
            @Valid @RequestBody StandRegistryRequestDto dto) {
        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(standService.createRegistry(dto));
    }

    @PutMapping("/registries/{id}")
    @Operation(summary = "Изменить Docker Registry", description = "Пустой пароль – оставить сохранённый.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Registry обновлён"),
            @ApiResponse(responseCode = "404", description = "Registry не найден"),
            @ApiResponse(responseCode = "409", description = "Registry с таким доменом уже существует")
    })
    public ResponseEntity<StandRegistryResponseDto> updateRegistry(
            @PathVariable Long id,
            @Valid @RequestBody StandRegistryRequestDto dto) {
        return ResponseEntity.ok(standService.updateRegistry(id, dto));
    }

    @DeleteMapping("/registries/{id}")
    @Operation(
            summary = "Удалить Docker Registry вместе с его образами",
            description = "Стенды, где выбран образ из этого Registry, сохраняют ссылку на образ строкой."
    )
    @ApiResponses({
            @ApiResponse(responseCode = "204", description = "Registry удалён"),
            @ApiResponse(responseCode = "404", description = "Registry не найден")
    })
    public ResponseEntity<Void> deleteRegistry(@PathVariable Long id) {
        standService.deleteRegistry(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/images")
    @Operation(summary = "Получить список образов движков")
    @ApiResponse(responseCode = "200", description = "Список образов")
    public ResponseEntity<List<StandEngineImageResponseDto>> getImages() {
        return ResponseEntity.ok(standService.getImages());
    }

    @PostMapping("/images")
    @Operation(summary = "Добавить образ движка")
    @ApiResponses({
            @ApiResponse(responseCode = "201", description = "Образ создан"),
            @ApiResponse(responseCode = "400", description = "Некорректные данные образа"),
            @ApiResponse(responseCode = "409", description = "Такой образ уже существует в Registry")
    })
    public ResponseEntity<StandEngineImageResponseDto> createImage(
            @Valid @RequestBody StandEngineImageRequestDto dto) {
        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(standService.createImage(dto));
    }

    @PutMapping("/images/{id}")
    @Operation(summary = "Изменить образ движка")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Образ обновлён"),
            @ApiResponse(responseCode = "400", description = "Некорректные данные образа"),
            @ApiResponse(responseCode = "404", description = "Образ не найден"),
            @ApiResponse(responseCode = "409", description = "Такой образ уже есть в Registry")
    })
    public ResponseEntity<StandEngineImageResponseDto> updateImage(
            @PathVariable Long id,
            @Valid @RequestBody StandEngineImageRequestDto dto) {
        return ResponseEntity.ok(standService.updateImage(id, dto));
    }

    @PostMapping("/images/check")
    @Operation(
            summary = "Проверить доступ к образу",
            description = "Запрашивает манифест образа в Registry с сохранёнными учётными данными. "
                    + "Заодно разбирает ссылку на Registry, репозиторий и тег."
    )
    public ResponseEntity<StandImageCheckResponseDto> checkImage(@RequestBody StandImageCheckRequestDto dto) {
        return ResponseEntity.ok(imageCheckService.check(dto));
    }

    @DeleteMapping("/images/{id}")
    @Operation(summary = "Удалить образ движка")
    @ApiResponses({
            @ApiResponse(responseCode = "204", description = "Образ удалён"),
            @ApiResponse(responseCode = "404", description = "Образ не найден")
    })
    public ResponseEntity<Void> deleteImage(@PathVariable Long id) {
        standService.deleteImage(id);
        return ResponseEntity.noContent().build();
    }
}
