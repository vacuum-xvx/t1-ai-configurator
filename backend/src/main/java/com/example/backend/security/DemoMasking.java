package com.example.backend.security;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

/** Маскировка данных других пользователей при доступе под ролью DEMO (жюри). */
public final class DemoMasking {

    private DemoMasking() {
    }

    public static boolean isDemo() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> "ROLE_DEMO".equals(a.getAuthority()));
    }

    public static String maskAuthor(String author) {
        if (author == null || author.isBlank()) {
            return author;
        }
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || auth.getAuthorities().stream()
                .noneMatch(a -> "ROLE_DEMO".equals(a.getAuthority()))) {
            return author;
        }
        if (author.equals(auth.getName())) {
            return author;
        }
        return "автор скрыт";
    }
}
