package com.example.backend.controller;

import java.time.Instant;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.auth.AuthResponseDto;
import com.example.backend.entity.AppUser;
import com.example.backend.repository.AppUserRepository;
import com.example.backend.security.AppUserDetailsService;
import com.example.backend.security.UserRole;

import io.swagger.v3.oas.annotations.Operation;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;

/**
 * Вход для жюри одной кнопкой: пароль не уходит в браузер, сервис сам открывает сессию
 * демо-пользователя. Работает, только если задан BOOTSTRAP_DEMO_USERNAME и у этого
 * пользователя роль DEMO – войти так под инженером или админом нельзя.
 */
@RestController
@RequestMapping("/auth/demo")
@RequiredArgsConstructor
public class DemoLoginController {

    private final AppUserRepository userRepository;
    private final AppUserDetailsService userDetailsService;
    private final SecurityContextRepository securityContextRepository;
    private final SessionAuthenticationStrategy sessionAuthenticationStrategy;

    @Value("${app.security.bootstrap-demo.username:}")
    private String demoUsername;

    @Operation(summary = "Доступен ли демо-вход для жюри")
    @GetMapping
    public Map<String, Boolean> available() {
        return Map.of("available", demoUser() != null);
    }

    @Operation(summary = "Войти как жюри (роль DEMO), без пароля")
    @PostMapping
    public ResponseEntity<AuthResponseDto> login(HttpServletRequest request, HttpServletResponse response) {
        AppUser user = demoUser();
        if (user == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Демо-вход не включён");
        }
        UserDetails details = userDetailsService.loadUserByUsername(user.getUsername());
        Authentication authentication =
                UsernamePasswordAuthenticationToken.authenticated(details, null, details.getAuthorities());

        user.setLastLoginAt(Instant.now());
        userRepository.save(user);

        request.getSession(true);
        sessionAuthenticationStrategy.onAuthentication(authentication, request, response);
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        securityContextRepository.saveContext(context, request, response);

        return ResponseEntity.ok(new AuthResponseDto(
                user.getUsername(), user.getRole().name(), user.getEmail(), user.getDepartment(), user.getLastLoginAt()));
    }

    private AppUser demoUser() {
        if (demoUsername == null || demoUsername.isBlank()) return null;
        return userRepository.findByUsernameIgnoreCase(demoUsername.trim())
                .filter(user -> user.getRole() == UserRole.DEMO && Boolean.TRUE.equals(user.getEnabled()))
                .orElse(null);
    }
}
