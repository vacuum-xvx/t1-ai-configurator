package com.example.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class WorkerJobFailRequestDto {

    @Size(max = 128)
    private String workerId;

    @NotBlank(message = "Текст ошибки обязателен")
    @Size(max = 2000)
    private String error;

    @Size(max = 10000)
    private String log;

    private boolean cancelled;

    private boolean cleanupRequired;

    /** Воркер останавливается (деплой, перезапуск пода) — вернуть заявку в очередь, а не отменять. */
    private boolean requeue;

    /** Карта стенда занята чужой задачей: заявку вернуть в очередь, стенд на время не нагружать. */
    private boolean standBusy;
}
