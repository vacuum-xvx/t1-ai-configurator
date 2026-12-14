package com.example.backend.dto;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;

/** Профиль: кто я, что у меня сохранено и задано. Секреты наружу не отдаются, только признаки. */
public record ProfileDto(
        String username,
        String role,
        String email,
        String department,
        Instant lastLoginAt,
        boolean hfTokenSet,
        Instant hfTokenUpdatedAt,
        List<SshKeyDto> sshKeys,
        Stats stats
) {
    public record SshKeyDto(Long id, String name, String keyType, OffsetDateTime createdAt) {
    }

    public record Stats(long calculations, long comparisons, long tests, long favorites) {
    }

    /** Избранное с названием записи; удалённые записи в список не попадают. */
    public record FavoriteDto(String kind, Long itemId, String name, OffsetDateTime createdAt) {
    }

    public record HfTokenRequest(String token) {
    }

    public record SshKeyRequest(String name, String privateKey) {
    }
}
