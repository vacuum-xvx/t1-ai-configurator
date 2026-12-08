package com.example.backend.config;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.HandlerInterceptor;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Component
public class StandWorkerAuthInterceptor implements HandlerInterceptor {

    @Value("${stand.worker.token:}")
    private String workerToken;

    @Override
    public boolean preHandle(
            HttpServletRequest request,
            HttpServletResponse response,
            Object handler
    ) {
        if (workerToken == null || workerToken.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "STAND_WORKER_TOKEN не настроен на сервере");
        }
        String auth = request.getHeader("Authorization");
        if (auth == null || !auth.startsWith("Bearer ")) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Отсутствует токен Benchmark Worker");
        }
        String provided = auth.substring(7).trim();
        boolean matches = MessageDigest.isEqual(
                workerToken.getBytes(StandardCharsets.UTF_8),
                provided.getBytes(StandardCharsets.UTF_8)
        );
        if (!matches) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Неверный токен Benchmark Worker");
        }
        return true;
    }
}
