package com.example.backend.controller;

import java.util.List;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.ProfileDto;
import com.example.backend.dto.StandJobResponseDto;
import com.example.backend.service.ProfileService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

/** Профиль вошедшего пользователя: всё только своё, чужие данные отсюда не достать. */
@Tag(name = "Профиль", description = "Избранное, SSH-ключи, токен Hugging Face, мои тесты")
@RestController
@RequestMapping("/profile")
@RequiredArgsConstructor
public class ProfileController {

    private final ProfileService profile;

    @Operation(summary = "Профиль: данные, ключи без содержимого, признак токена и счётчики")
    @GetMapping
    public ProfileDto get(Authentication auth) {
        return profile.get(auth.getName());
    }

    @Operation(summary = "Задать личный токен Hugging Face – тесты автора качают закрытые модели с ним")
    @PutMapping("/hf-token")
    public ProfileDto setHfToken(Authentication auth, @RequestBody ProfileDto.HfTokenRequest body) {
        return profile.setHfToken(auth.getName(), body.token());
    }

    @Operation(summary = "Удалить личный токен Hugging Face")
    @DeleteMapping("/hf-token")
    public ProfileDto clearHfToken(Authentication auth) {
        return profile.clearHfToken(auth.getName());
    }

    @Operation(summary = "Сохранить приватный SSH-ключ для подключения стендов (без пароля)")
    @PostMapping("/ssh-keys")
    public ProfileDto addSshKey(Authentication auth, @RequestBody ProfileDto.SshKeyRequest body) {
        return profile.addSshKey(auth.getName(), body.name(), body.privateKey());
    }

    @Operation(summary = "Удалить SSH-ключ. Стенды, куда он уже подставлен, продолжат работать")
    @DeleteMapping("/ssh-keys/{id}")
    public ProfileDto deleteSshKey(Authentication auth, @PathVariable Long id) {
        return profile.deleteSshKey(auth.getName(), id);
    }

    @Operation(summary = "Избранное с названиями записей")
    @GetMapping("/favorites")
    public List<ProfileDto.FavoriteDto> favorites(Authentication auth) {
        return profile.favorites(auth.getName());
    }

    @Operation(summary = "Добавить в избранное: kind – model, gpu, platform, config, calculation, comparison")
    @PutMapping("/favorites/{kind}/{itemId}")
    public ResponseEntity<Void> addFavorite(Authentication auth, @PathVariable String kind, @PathVariable Long itemId) {
        profile.addFavorite(auth.getName(), kind, itemId);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Убрать из избранного")
    @DeleteMapping("/favorites/{kind}/{itemId}")
    public ResponseEntity<Void> removeFavorite(Authentication auth, @PathVariable String kind, @PathVariable Long itemId) {
        profile.removeFavorite(auth.getName(), kind, itemId);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Мои заявки на стенд, новые сверху")
    @GetMapping("/tests")
    public List<StandJobResponseDto> tests(Authentication auth, @RequestParam(defaultValue = "50") int limit) {
        return profile.tests(auth.getName(), limit);
    }
}
