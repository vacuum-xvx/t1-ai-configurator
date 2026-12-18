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
        // Странице сравнения нужны только два варианта, а не все тысячи сборок расчётов
        Long idA = comparison.variantA().calculationId();
        Long idB = comparison.variantB().calculationId();
        CalculationResponseDto a;
        CalculationResponseDto b;
        if (idA.equals(idB)) {
            a = calculationQueryService.getWithCandidates(idA, java.util.Arrays.asList(
                    comparison.variantA().candidateIndex(), comparison.variantB().candidateIndex()));
            b = a;
        } else {
            a = calculationQueryService.getWithCandidates(idA, java.util.Collections.singletonList(comparison.variantA().candidateIndex()));
            b = calculationQueryService.getWithCandidates(idB, java.util.Collections.singletonList(comparison.variantB().candidateIndex()));
        }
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
