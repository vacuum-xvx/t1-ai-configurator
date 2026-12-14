package com.example.backend.controller;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.user.ChangeUserRoleRequest;
import com.example.backend.dto.user.CreateUserRequest;
import com.example.backend.dto.user.UpdateUserDepartmentRequest;
import com.example.backend.dto.user.UpdateUserEmailRequest;
import com.example.backend.dto.user.UserResponseDto;
import com.example.backend.service.UserManagementService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@Tag(name = "Пользователи", description = "Администрирование учётных записей")
@RestController
@RequestMapping("/users")
@RequiredArgsConstructor
public class UserController {

    private final UserManagementService userService;

    @Operation(summary = "Получение списка пользователей", security = { @SecurityRequirement(name = "sessionCookie"), @SecurityRequirement(name = "csrfToken") })
    @GetMapping
    public ResponseEntity<List<UserResponseDto>> getAll(Authentication authentication) {
        List<UserResponseDto> users = userService.getAll();
        boolean demo = authentication != null && authentication.getAuthorities().stream()
                .anyMatch(authority -> "ROLE_DEMO".equals(authority.getAuthority()));
        return ResponseEntity.ok(demo ? users.stream().map(UserController::masked).toList() : users);
    }

    /** Для жюри: логин и почта не раскрываются – «n•••», «a•••@•••». Роль и статус видны. */
    static UserResponseDto masked(UserResponseDto user) {
        return new UserResponseDto(
                user.id(),
                mask(user.username()),
                user.email() == null || user.email().isBlank() ? user.email() : mask(user.email().split("@")[0]) + "@•••",
                user.department(),
                user.role(),
                user.enabled(),
                user.createdAt(),
                user.lastLoginAt()
        );
    }

    private static String mask(String value) {
        return value == null || value.isEmpty() ? value : value.substring(0, 1) + "•••";
    }

    @Operation(summary = "Создание пользователя", description = "Создание новой учётной записи с ролью USER", security = { @SecurityRequirement(name = "sessionCookie"), @SecurityRequirement(name = "csrfToken")})
    @PostMapping
    public ResponseEntity<UserResponseDto> create(@Valid @RequestBody CreateUserRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(userService.create(request));
    }

    @Operation(summary = "Изменение роли пользователя", security = {@SecurityRequirement(name = "sessionCookie"), @SecurityRequirement(name = "csrfToken")})
    @PatchMapping("/{id}/role")
    public ResponseEntity<UserResponseDto> changeRole(@PathVariable Long id, @Valid @RequestBody ChangeUserRoleRequest request, Authentication authentication) {
        return ResponseEntity.ok(userService.changeRole(id, request.role(), authentication.getName()));
    }

    @Operation(summary = "Изменение электронной почты пользователя", description = "Изменение почты существующей учётной записи", security = {@SecurityRequirement(name = "sessionCookie"), @SecurityRequirement(name = "csrfToken")})
    @PatchMapping("/{id}/email")
    public ResponseEntity<UserResponseDto> updateEmail(@PathVariable Long id, @Valid @RequestBody UpdateUserEmailRequest request) {
        return ResponseEntity.ok(userService.updateEmail(id, request));
    }

    @Operation(summary = "Изменение отдела пользователя", security = { @SecurityRequirement(name = "sessionCookie"), @SecurityRequirement(name = "csrfToken") })
    @PatchMapping("/{id}/department")
    public ResponseEntity<UserResponseDto> updateDepartment(@PathVariable Long id, @Valid @RequestBody UpdateUserDepartmentRequest request) {
        return ResponseEntity.ok(userService.updateDepartment(id, request));
    }

    @Operation(summary = "Блокировка пользователя", security = { @SecurityRequirement(name = "sessionCookie"), @SecurityRequirement(name = "csrfToken")})
    @PostMapping("/{id}/block")
    public ResponseEntity<UserResponseDto> block(@PathVariable Long id, Authentication authentication) {
        return ResponseEntity.ok(userService.block(id, authentication.getName()));
    }
    
    @Operation(summary = "Разблокировка пользователя", security = { @SecurityRequirement(name = "sessionCookie"), @SecurityRequirement(name = "csrfToken") })
    @PostMapping("/{id}/unblock")
    public ResponseEntity<UserResponseDto> unblock(@PathVariable Long id) {
        return ResponseEntity.ok(userService.unblock(id));
    }

    @Operation(summary = "Удаление пользователя", security = { @SecurityRequirement(name = "sessionCookie"), @SecurityRequirement(name = "csrfToken") })
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id, Authentication authentication) {
        userService.delete(id, authentication.getName());
        return ResponseEntity.noContent().build();
    }
}
