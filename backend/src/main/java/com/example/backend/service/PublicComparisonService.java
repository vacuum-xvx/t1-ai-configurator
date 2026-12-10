package com.example.backend.service;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.CalculationComparisonResponseDto;
import com.example.backend.dto.CalculationResponseDto;
import com.example.backend.dto.PublicComparisonDto;
import com.example.backend.dto.SettingsVersionResponseDto;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class PublicComparisonService {

    private final CalculationComparisonService comparisonService;
    private final CalculationQueryService calculationQueryService;
    private final SettingsVersionService settingsVersionService;

    @Transactional(readOnly = true)
    public PublicComparisonDto getByToken(String token) {
        CalculationComparisonResponseDto comparison = comparisonService.getByShareToken(token);
        CalculationResponseDto a = calculationQueryService.getById(comparison.variantA().calculationId());
        CalculationResponseDto b = comparison.variantB().calculationId().equals(comparison.variantA().calculationId())
                ? a
                : calculationQueryService.getById(comparison.variantB().calculationId());
        return new PublicComparisonDto(
                comparison,
                a,
                b,
                settings(comparison.variantA().settingsVersionId()),
                settings(comparison.variantB().settingsVersionId())
        );
    }

    /** Версия настроек нужна только для подписи и доли гарантии – нет её, страница обойдётся. */
    private SettingsVersionResponseDto settings(Long id) {
        if (id == null) {
            return null;
        }
        try {
            return settingsVersionService.getById(id);
        } catch (ResponseStatusException notFound) {
            return null;
        }
    }

    public static ResponseStatusException linkNotWorking() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Ссылка не работает: доступ закрыт или ссылка неполная");
    }
}
