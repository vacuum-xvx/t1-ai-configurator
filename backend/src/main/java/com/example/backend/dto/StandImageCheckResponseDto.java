package com.example.backend.dto;

/**
 * Результат проверки образа.
 * code: OK, NOT_FOUND, UNAUTHORIZED, UNREACHABLE, INVALID.
 * registry, repository, tag – разобранная ссылка (для автозаполнения формы), null при INVALID.
 */
public record StandImageCheckResponseDto(
        boolean ok,
        String code,
        String message,
        String registry,
        String repository,
        String tag,
        Long registryId
) {
}
