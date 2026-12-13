package com.example.backend.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.example.backend.entity.AppUser;
import com.example.backend.repository.AppUserRepository;

import lombok.RequiredArgsConstructor;

/**
 * Демо-вход для жюри: если заданы BOOTSTRAP_DEMO_USERNAME и BOOTSTRAP_DEMO_PASSWORD и такого
 * пользователя ещё нет – создаём его с ролью DEMO. Не задано – ничего не делаем.
 * Пароль потом меняют как обычно; повторный запуск существующего пользователя не трогает.
 */
@Component
@Order(10)
@RequiredArgsConstructor
public class BootstrapDemoInitializer implements ApplicationRunner {

    private final AppUserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${app.security.bootstrap-demo.username:}")
    private String username;

    @Value("${app.security.bootstrap-demo.password:}")
    private String password;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (username == null || username.isBlank() || password == null || password.isBlank()) return;
        if (userRepository.existsByUsernameIgnoreCase(username.trim())) return;
        AppUser demo = new AppUser();
        demo.setUsername(username.trim());
        demo.setPasswordHash(passwordEncoder.encode(password));
        demo.setRole(UserRole.DEMO);
        demo.setDepartment("Жюри");
        demo.setEnabled(true);
        userRepository.save(demo);
    }
}
