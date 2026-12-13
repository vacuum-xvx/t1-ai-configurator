package com.example.backend.entity;

import java.time.OffsetDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

/** Приватный SSH-ключ пользователя для подключения стендов. Хранится только зашифрованным. */
@Getter
@Setter
@Entity
@Table(name = "user_ssh_keys")
public class UserSshKey {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(nullable = false, length = 100)
    private String name;

    /** Формат из заголовка ключа: OpenSSH, RSA, EC и т. п. Ключ в ответах не отдаём. */
    @Column(name = "key_type", nullable = false, length = 30)
    private String keyType;

    @Column(name = "private_key_enc", nullable = false, columnDefinition = "TEXT")
    private String privateKeyEnc;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) createdAt = OffsetDateTime.now();
    }
}
