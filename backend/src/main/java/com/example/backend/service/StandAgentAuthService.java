package com.example.backend.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.entity.Stand;
import com.example.backend.repository.StandRepository;

import lombok.RequiredArgsConstructor;

/**
 * Аутентификация агентов стендов по персональным токенам (SHA-256)
 * с обратной совместимостью для глобального токена stand.agent.token.
 */
@Service
@RequiredArgsConstructor
public class StandAgentAuthService {

    private final StandRepository standRepository;

    @Value("${stand.agent.token:}")
    private String legacyAgentToken;

    public record AgentPrincipal(Stand stand, boolean legacy) {
        public static AgentPrincipal ofStand(Stand stand) {
            return new AgentPrincipal(stand, false);
        }

        public static AgentPrincipal legacyPrincipal() {
            return new AgentPrincipal(null, true);
        }
    }

    @Transactional(readOnly = true)
    public AgentPrincipal authenticate(String authorization) {
        if (authorization == null || !authorization.startsWith("Bearer ")) {
            throw unauthorized("Отсутствует Bearer-токен");
        }

        String provided = authorization.substring(7).trim();
        if (provided.isBlank()) {
            throw unauthorized("Отсутствует Bearer-токен");
        }

        String tokenHash = StandTokenUtil.sha256Hex(provided);
        var standOpt = standRepository.findByTokenHash(tokenHash);
        if (standOpt.isPresent()) {
            return AgentPrincipal.ofStand(standOpt.get());
        }

        if (legacyAgentToken != null && !legacyAgentToken.isBlank()) {
            boolean matchesLegacy = MessageDigest.isEqual(
                    legacyAgentToken.getBytes(StandardCharsets.UTF_8),
                    provided.getBytes(StandardCharsets.UTF_8)
            );
            if (matchesLegacy) {
                return AgentPrincipal.legacyPrincipal();
            }
        }

        throw unauthorized("Недействительный токен агента");
    }

    private ResponseStatusException unauthorized(String message) {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, message);
    }
}
