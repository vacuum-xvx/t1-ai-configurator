package com.example.backend.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.WorkerStatusDto;
import com.example.backend.service.WorkerPresenceService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/stand/workers")
@RequiredArgsConstructor
@Tag(name = "Заявки на тестирование стенда")
public class WorkerStatusController {

    private final WorkerPresenceService presenceService;

    @GetMapping
    @Operation(
            summary = "Исполнители тестов на связи",
            description = "Сколько исполнителей опрашивают очередь и задан ли у них токен Hugging Face. "
                    + "Нужно окну запуска теста: закрытую модель без токена не скачать."
    )
    public ResponseEntity<WorkerStatusDto> status() {
        return ResponseEntity.ok(presenceService.status());
    }
}
