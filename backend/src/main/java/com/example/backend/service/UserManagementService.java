package com.example.backend.service;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.user.CreateUserRequest;
import com.example.backend.dto.user.UpdateUserDepartmentRequest;
import com.example.backend.dto.user.UpdateUserEmailRequest;
import com.example.backend.dto.user.UserResponseDto;
import com.example.backend.entity.AppUser;
import com.example.backend.repository.AppUserRepository;
import com.example.backend.security.UserRole;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
@Transactional
public class UserManagementService {

    private final AppUserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JdbcTemplate jdbcTemplate;

    @Transactional(readOnly = true)
    public List<UserResponseDto> getAll() {
        return userRepository.findAllByOrderByCreatedAtDesc()
                .stream()
                .map(this::toDto)
                .toList();
    }

    public UserResponseDto create(CreateUserRequest request) {

        String username = request.username().trim();
        String email = request.email().trim();
        String department = request.department().trim();

        if (userRepository.existsByUsernameIgnoreCase(username)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Пользователь с таким логином уже существует");
        }

        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Пользователь с такой почтой уже существует");
        }

        AppUser user = new AppUser();

        user.setUsername(username);
        user.setEmail(email);
        user.setDepartment(department);
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setRole(UserRole.USER);
        user.setEnabled(true);
        return toDto(userRepository.save(user));
    }

    public UserResponseDto updateEmail(Long id, UpdateUserEmailRequest request) {
        AppUser user = findUser(id);
        String email = request.email().trim();

        if (userRepository.existsByEmailIgnoreCaseAndIdNot(email, id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Пользователь с такой почтой уже существует");
        }
        user.setEmail(email);
        return toDto(userRepository.save(user));
    }
    
    public UserResponseDto updateDepartment(Long id, UpdateUserDepartmentRequest request) {
        AppUser user = findUser(id);
        user.setDepartment(request.department().trim());
        return toDto(userRepository.save(user));
    }

    public UserResponseDto changeRole(Long id, UserRole newRole, String currentUsername) {
        lockAdminChanges();
        AppUser user = findUser(id);

        if (user.getUsername().equalsIgnoreCase(currentUsername)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Нельзя изменять собственную роль");
        }

        if (user.getRole() == UserRole.ADMIN
                && user.getRole() != newRole
                && Boolean.TRUE.equals(user.getEnabled())
                && userRepository.countByRoleAndEnabledTrue(UserRole.ADMIN) <= 1) {

            throw new ResponseStatusException(HttpStatus.CONFLICT, "Нельзя изменить роль последнего активного администратора");
        }

        if (user.getRole() != newRole) {
            user.setRole(newRole);
            invalidateSessions(user.getUsername());
        }

        return toDto(userRepository.save(user));
    }

    public UserResponseDto block(Long id, String currentUsername) {
        lockAdminChanges();
        AppUser user = findUser(id);

        if (user.getUsername().equalsIgnoreCase(currentUsername)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Нельзя заблокировать собственную учётную запись");
        }

        ensureNotLastActiveAdmin(user);
        user.setEnabled(false);
        invalidateSessions(user.getUsername());
        return toDto(userRepository.save(user));
    }

    public UserResponseDto unblock(Long id) {
        AppUser user = findUser(id);
        user.setEnabled(true);
        return toDto(userRepository.save(user));
    }

    public void delete(Long id, String currentUsername) {
        
        lockAdminChanges();
        AppUser user = findUser(id);

        if (user.getUsername().equalsIgnoreCase(currentUsername)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Нельзя удалить собственную учётную запись");
        }

        ensureNotLastActiveAdmin(user);

        invalidateSessions(user.getUsername());
        userRepository.delete(user);
    }

    private void ensureNotLastActiveAdmin(AppUser user) {

        if (user.getRole() == UserRole.ADMIN
                && Boolean.TRUE.equals(user.getEnabled())
                && userRepository.countByRoleAndEnabledTrue(
                        UserRole.ADMIN
                ) <= 1) {

            throw new ResponseStatusException(HttpStatus.CONFLICT, "Нельзя заблокировать или удалить последнего активного администратора");
        }
    }

    private void invalidateSessions(String username) {
        jdbcTemplate.update("DELETE FROM SPRING_SESSION WHERE PRINCIPAL_NAME = ?", username);
    }

    private AppUser findUser(Long id) {
        return userRepository.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Пользователь с ID " + id + " не найден"));
    }

    private UserResponseDto toDto(AppUser user) {
        return new UserResponseDto(
                user.getId(),
                user.getUsername(),
                user.getEmail(),
                user.getDepartment(),
                user.getRole(),
                user.getEnabled(),
                user.getCreatedAt(),
                user.getLastLoginAt()
        );
    }

    private void lockAdminChanges() {
        jdbcTemplate.execute("SELECT pg_advisory_xact_lock(731942, 2)");
    }
}
