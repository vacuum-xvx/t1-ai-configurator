package com.example.backend.dto;

/**
 * Сравнение по публичной ссылке: снимок сравнения и оба расчёта с версиями настроек –
 * всё, что нужно странице сравнения, без входа. Только чтение, ничего не пересчитывается.
 */
public record PublicComparisonDto(
        CalculationComparisonResponseDto comparison,
        CalculationResponseDto calculationA,
        CalculationResponseDto calculationB,
        SettingsVersionResponseDto settingsA,
        SettingsVersionResponseDto settingsB
) {
}
