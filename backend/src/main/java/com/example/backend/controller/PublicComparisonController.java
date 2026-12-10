package com.example.backend.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.PublicComparisonDto;
import com.example.backend.service.PublicComparisonService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/public/comparisons")
@RequiredArgsConstructor
@Tag(name = "Публичные ссылки", description = "Просмотр без входа по ссылке, которой поделился автор")
public class PublicComparisonController {

    private final PublicComparisonService publicComparisonService;

    @GetMapping("/{token}")
    @Operation(summary = "Сравнение по публичной ссылке",
            description = "Без входа. 404 – доступ закрыт или токен неверный.")
    public ResponseEntity<PublicComparisonDto> get(@PathVariable String token) {
        return ResponseEntity.ok(publicComparisonService.getByToken(token));
    }
}
