package com.example.backend.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Base64;

import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

/**
 * Какие ключи принимаем в профиль. Ключи собираются из байтов прямо в тесте:
 * настоящих приватных ключей в репозитории нет даже тестовых.
 */
class ProfileSshKeyTest {

    private static String openSsh(String cipher) {
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        body.writeBytes("openssh-key-v1\0".getBytes(StandardCharsets.US_ASCII));
        byte[] name = cipher.getBytes(StandardCharsets.US_ASCII);
        body.writeBytes(ByteBuffer.allocate(4).putInt(name.length).array());
        body.writeBytes(name);
        body.writeBytes(new byte[32]);
        return "-----BEGIN OPENSSH PRIVATE KEY-----\n"
                + Base64.getMimeEncoder(70, "\n".getBytes()).encodeToString(body.toByteArray())
                + "\n-----END OPENSSH PRIVATE KEY-----";
    }

    @Test
    void acceptsOpenSshWithoutPassword() {
        assertEquals("OpenSSH", ProfileService.keyType(openSsh("none")));
    }

    @Test
    void rejectsOpenSshWithPassword() {
        ResponseStatusException e = assertThrows(ResponseStatusException.class,
                () -> ProfileService.keyType(openSsh("aes256-ctr")));
        assertTrue(e.getReason().contains("паролем"));
    }

    @Test
    void acceptsPemAndPkcs8() {
        assertEquals("RSA", ProfileService.keyType("-----BEGIN RSA PRIVATE KEY-----\nAAAA\n-----END RSA PRIVATE KEY-----"));
        assertEquals("PKCS#8", ProfileService.keyType("-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----"));
    }

    @Test
    void rejectsPublicKeyAndEncryptedPem() {
        assertThrows(ResponseStatusException.class, () -> ProfileService.keyType("ssh-ed25519 AAAAC3Nz user@host"));
        assertThrows(ResponseStatusException.class, () -> ProfileService.keyType(
                "-----BEGIN RSA PRIVATE KEY-----\nProc-Type: 4,ENCRYPTED\nAAAA\n-----END RSA PRIVATE KEY-----"));
    }
}
