package com.example.backend.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.HexFormat;

/**
 * Утилиты генерации, хэширования и маскирования токенов агентов стендов.
 */
public final class StandTokenUtil {

    private static final String TOKEN_PREFIX = "stnd_";
    private static final int TOKEN_BYTES = 32;
    private static final int DISPLAY_PREFIX_LENGTH = 10;
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final HexFormat HEX = HexFormat.of();

    private StandTokenUtil() {
    }

    public static String generateToken() {
        byte[] bytes = new byte[TOKEN_BYTES];
        SECURE_RANDOM.nextBytes(bytes);
        return TOKEN_PREFIX + HEX.formatHex(bytes);
    }

    public static String sha256Hex(String token) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(token.getBytes(StandardCharsets.UTF_8));
            return HEX.formatHex(hash);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("Алгоритм SHA-256 недоступен", exception);
        }
    }

    public static String prefix(String token) {
        if (token == null) {
            return "";
        }
        return token.length() <= DISPLAY_PREFIX_LENGTH
                ? token
                : token.substring(0, DISPLAY_PREFIX_LENGTH);
    }
}
