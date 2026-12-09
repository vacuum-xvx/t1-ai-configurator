package com.example.backend.controller;

import java.time.Instant;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.logout.CookieClearingLogoutHandler;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.auth.AuthLoginRequest;
import com.example.backend.dto.auth.AuthResponseDto;
import com.example.backend.dto.auth.CsrfResponseDto;
import com.example.backend.entity.AppUser;
import com.example.backend.repository.AppUserRepository;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@Tag(name = "Авторизация", description = "Вход, выход и текущая сессия")
@RestController
@RequestMapping("/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthenticationManager authenticationManager;
    private final SecurityContextRepository securityContextRepository;
    private final SessionAuthenticationStrategy sessionAuthenticationStrategy;
    private final AppUserRepository userRepository;

    @GetMapping("/csrf")
    public ResponseEntity<CsrfResponseDto> csrf(CsrfToken csrfToken) {
        return ResponseEntity.ok(new CsrfResponseDto(csrfToken.getHeaderName(), csrfToken.getToken()));
    }

    @Operation(summary = "Вход в систему", description = "Авторизация пользователя с использованием CSRF-токена", security = @SecurityRequirement(name = "csrfToken"))
    @PostMapping("/login")
    public ResponseEntity<AuthResponseDto> login(@Valid @RequestBody AuthLoginRequest request, HttpServletRequest servletRequest, HttpServletResponse servletResponse) {

        Authentication authentication;

        try {
            authentication = authenticationManager.authenticate(new UsernamePasswordAuthenticationToken(request.username(), request.password()));
        } catch (AuthenticationException exception) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Неверный логин или пароль");
        }

        AppUser user = findUser(authentication.getName());

        if (!Boolean.TRUE.equals(user.getEnabled())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Учётная запись заблокирована. Обратитесь к администратору");
        }
        
        user.setLastLoginAt(Instant.now());
        userRepository.save(user);

        servletRequest.getSession(true);
        sessionAuthenticationStrategy.onAuthentication(authentication, servletRequest, servletResponse);
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        securityContextRepository.saveContext(context, servletRequest, servletResponse);

        return ResponseEntity.ok(toResponse(authentication));
    }

    @GetMapping("/me")
    public ResponseEntity<AuthResponseDto> me(Authentication authentication) {
        return ResponseEntity.ok(toResponse(authentication));
    }

    @Operation(summary = "Выход из системы", description = "Завершение пользовательской сессии", security = {@SecurityRequirement(name = "sessionCookie"), @SecurityRequirement(name = "csrfToken")})
    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest request, HttpServletResponse response, Authentication authentication) {
        new SecurityContextLogoutHandler().logout(request, response, authentication);
        new CookieClearingLogoutHandler("XSRF-TOKEN").logout(request, response, authentication);
        return ResponseEntity.noContent().build();
    }

    private AppUser findUser(String username) {
        return userRepository.findByUsernameIgnoreCase(username).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Пользователь не найден"));
    }

    private AuthResponseDto toResponse(Authentication authentication) {
        AppUser user = findUser(authentication.getName());
        return new AuthResponseDto(
                user.getUsername(),
                user.getRole().name(),
                user.getEmail(),
                user.getDepartment(),
                user.getLastLoginAt()
        );
    }
}
