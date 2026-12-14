package com.example.backend.security;

public enum UserRole {
    USER,
    ADMIN,
    /** Жюри и показ заказчику: расчёты, каталог на чтение, сравнения и КП. Без стендов и настроек. */
    DEMO
}
