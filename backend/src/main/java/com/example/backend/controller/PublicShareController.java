package com.example.backend.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.BenchmarkTestResponseDto;
import com.example.backend.dto.CalculationResponseDto;
import com.example.backend.service.PublicShareService;
import com.example.backend.service.PublicShareService.ShareDto;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

@RestController
@RequiredArgsConstructor
@Tag(name = "Публичные ссылки", description = "Просмотр без входа по ссылке, которой поделился автор")
public class PublicShareController {

    private final PublicShareService shares;

    @Operation(summary = "Токен ссылки на расчёт (null – доступа по ссылке нет)")
    @GetMapping("/calculations/{id}/share")
    public ShareDto calculationShare(@PathVariable Long id) {
        return shares.calculationShare(id);
    }

    @Operation(summary = "Открыть расчёт по ссылке", description = "Ссылка – /shared/result/{shareToken}. Повторный вызов вернёт тот же токен.")
    @PostMapping("/calculations/{id}/share")
    public ShareDto shareCalculation(@PathVariable Long id) {
        return shares.shareCalculation(id);
    }

    @Operation(summary = "Закрыть доступ к расчёту по ссылке")
    @DeleteMapping("/calculations/{id}/share")
    public ResponseEntity<Void> unshareCalculation(@PathVariable Long id) {
        shares.unshareCalculation(id);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Расчёт по публичной ссылке", description = "Без входа. 404 – доступ закрыт или токен неверный.")
    @GetMapping("/public/calculations/{token}")
    public CalculationResponseDto publicCalculation(@PathVariable String token) {
        return shares.calculationByToken(token);
    }

    @Operation(summary = "Часть вариантов расчёта по публичной ссылке", description = "Без входа. Догрузка после первых вариантов.")
    @GetMapping("/public/calculations/{token}/candidates")
    public com.example.backend.dto.CalculationCandidatesPageDto publicCalculationCandidates(
            @PathVariable String token,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "0") int offset,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "1000") int limit) {
        return shares.calculationCandidatesByToken(token, offset, limit);
    }

    @Operation(summary = "Токен ссылки на бенчмарк (null – доступа по ссылке нет)")
    @GetMapping("/tests/{id}/share")
    public ShareDto testShare(@PathVariable Long id) {
        return shares.testShare(id);
    }

    @Operation(summary = "Открыть бенчмарк по ссылке", description = "Ссылка – /shared/test/{shareToken}.")
    @PostMapping("/tests/{id}/share")
    public ShareDto shareTest(@PathVariable Long id) {
        return shares.shareTest(id);
    }

    @Operation(summary = "Закрыть доступ к бенчмарку по ссылке")
    @DeleteMapping("/tests/{id}/share")
    public ResponseEntity<Void> unshareTest(@PathVariable Long id) {
        shares.unshareTest(id);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Бенчмарк по публичной ссылке", description = "Без входа. 404 – доступ закрыт или токен неверный.")
    @GetMapping("/public/tests/{token}")
    public BenchmarkTestResponseDto publicTest(@PathVariable String token) {
        return shares.testByToken(token);
    }
}
