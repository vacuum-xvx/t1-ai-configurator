package com.example.backend.service;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.CostItemCreateRequest;
import com.example.backend.dto.SettingsVersionListDto;
import com.example.backend.dto.SettingsVersionRequestDto;
import com.example.backend.dto.SettingsVersionResponseDto;
import com.example.backend.entity.CostItem;
import com.example.backend.entity.SettingValue;
import com.example.backend.entity.SettingsVersion;
import com.example.backend.repository.SettingRepository;
import com.example.backend.repository.SettingsVersionRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
@Transactional
public class SettingsVersionService {

    private final SettingsVersionRepository versionRepository;
    private final SettingRepository settingRepository;

    @Transactional(readOnly = true)
    public SettingsVersionResponseDto getCurrent() {

        SettingsVersion version = versionRepository.findTopByOrderByVersionNumberDesc().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Версии настроек отсутствуют"));
        return toDto(version);
    }

    @Transactional(readOnly = true)
    public List<SettingsVersionListDto> getVersions() {

        return versionRepository.findAll()
                .stream()
                .sorted((a, b) ->
                        b.getVersionNumber().compareTo(a.getVersionNumber()))
                .map(version -> new SettingsVersionListDto(
                        version.getId(),
                        version.getVersionNumber(),
                        version.getCreatedAt(),
                        version.getAuthor(),
                        version.getComment()
                ))
                .toList();
    }

    @Transactional(readOnly = true)
    public SettingsVersionResponseDto getById(Long id) {

        SettingsVersion version = versionRepository.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,"Версия настроек с ID " + id + " не найдена"));
        return toDto(version);
    }

    public SettingsVersionResponseDto createVersion(SettingsVersionRequestDto request) {

        validateRequest(request);

        SettingsVersion previous = versionRepository.findTopByOrderByVersionNumberDesc().orElseThrow(() -> new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,"Начальная версия настроек не найдена"));
        SettingsVersion version = new SettingsVersion();
        version.setVersionNumber(previous.getVersionNumber() + 1);
        version.setAuthor(request.author());
        version.setComment(request.comment());

        for (SettingsVersionRequestDto.SettingInput input : request.settings()) {
            SettingValue value = new SettingValue();
            value.setSettingsVersion(version);
            value.setSettingKey(input.settingKey());
            value.setValue(input.value());
            value.setUnit(input.unit());
            value.setSource(input.source());
            value.setSourceDate(input.sourceDate());
            value.setComment(input.comment());
            version.getSettings().add(value);
        }

        if (request.costItems() != null) {
            for (SettingsVersionRequestDto.CostItemInput input : request.costItems()) {
                CostItem item = new CostItem();
                item.setSettingsVersion(version);
                item.setName(input.name());
                item.setCalculationType(input.calculationType());
                item.setValue(input.value());
                item.setEnabled(input.enabled());
                version.getCostItems().add(item);
            }
        }

        SettingsVersion saved = versionRepository.saveAndFlush(version);
        synchronizeLegacySettings(saved);

        return toDto(saved);
    }

    private void validateRequest(SettingsVersionRequestDto request) {

        Set<String> requiredKeys = Set.of(
                "card_memory_share",
                "activation_runtime_reserve",
                "rps_reserve",
                "n_plus_one",
                "rack_power_limit_kw",
                "pue",
                "warranty_rate",
                "horizon_years",
                "ttft_k",
                "tpot_k",
                "electricity_tariff"
        );

        Set<String> receivedKeys = new HashSet<>();

        for (SettingsVersionRequestDto.SettingInput setting : request.settings()) {

            String key = setting.settingKey();
            if (!receivedKeys.add(key)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Повторяется ключ настройки: " + key);
            }

            if (setting.value().signum() < 0) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Значение настройки не может быть отрицательным: " + key);
            }

            if ("rack_power_limit_kw".equals(key) && (setting.value().compareTo(new java.math.BigDecimal("8")) < 0 || setting.value().compareTo(new java.math.BigDecimal("20")) > 0)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Лимит мощности стойки должен быть от 8 до 20 кВт");
            }

            if ("rack_units".equals(key) && (setting.value().compareTo(new java.math.BigDecimal("10")) < 0 || setting.value().compareTo(new java.math.BigDecimal("60")) > 0)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Высота стойки должна быть от 10 до 60U");
            }

            if ("rack_reserved_units".equals(key) && setting.value().compareTo(new java.math.BigDecimal("10")) > 0) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Место под сеть и питание – не больше 10U");
            }

            if ("cluster_network_gbps".equals(key) && setting.value().signum() <= 0) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Скорость сети между серверами должна быть больше 0");
            }

            if ("n_plus_one".equals(key) && setting.value().compareTo(java.math.BigDecimal.ONE) > 0) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "N+1 должен иметь значение 0 или 1");
            }
        }

        if (!receivedKeys.containsAll(requiredKeys)) {
            Set<String> missing = new HashSet<>(requiredKeys);
            missing.removeAll(receivedKeys);

            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Не переданы обязательные настройки: " + missing);
        }

        Set<String> names = new HashSet<>();

        if (request.costItems() != null) {

            for (SettingsVersionRequestDto.CostItemInput item : request.costItems()) {
                if (!names.add(item.name().trim().toLowerCase())) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Повторяется статья затрат: " + item.name());
                }
            }
        }
    }

    private void synchronizeLegacySettings(SettingsVersion version) {

        for (SettingValue value : version.getSettings()) {

            String key = value.getSettingKey();

            if (!Set.of("activation_runtime_reserve", "card_memory_share", "rack_power_limit_kw").contains(key)) {
                continue;
            }

            settingRepository.findById(key).ifPresent(setting -> {
                setting.setSettingValue(value.getValue());
                settingRepository.save(setting);
            });
        }
    }

    private SettingsVersionResponseDto toDto(SettingsVersion version) {

        List<SettingsVersionResponseDto.SettingResponse> settings =
                version.getSettings().stream().map(value -> new SettingsVersionResponseDto.SettingResponse(
                                        value.getId(),
                                        value.getSettingKey(),
                                        value.getValue(),
                                        value.getUnit(),
                                        value.getSource(),
                                        value.getSourceDate(),
                                        value.getComment()
                                )).toList();

        List<SettingsVersionResponseDto.CostItemResponse> costs =
                version.getCostItems().stream().map(item -> new SettingsVersionResponseDto.CostItemResponse(
                                        item.getId(),
                                        item.getName(),
                                        item.getCalculationType().name(),
                                        item.getValue(),
                                        item.getEnabled()
                                )).toList();

        return new SettingsVersionResponseDto(
                version.getId(),
                version.getVersionNumber(),
                version.getCreatedAt(),
                version.getAuthor(),
                version.getComment(),
                settings,
                costs
        );
    }

    public SettingsVersionResponseDto addCostItem(CostItemCreateRequest request, String author) {

        SettingsVersion previous = versionRepository.findTopByOrderByVersionNumberDesc().orElseThrow(() -> new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Начальная версия настроек не найдена"));
        boolean duplicate = previous.getCostItems().stream().anyMatch(item -> item.getName().trim().equalsIgnoreCase(request.name().trim()));

        if (duplicate) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Статья затрат с таким названием уже существует"
            );
        }

        SettingsVersion version = new SettingsVersion();
        version.setVersionNumber(previous.getVersionNumber() + 1);
        version.setAuthor(author);
        version.setComment("Добавлена статья затрат: " + request.name());

        for (SettingValue oldValue : previous.getSettings()) {
            SettingValue value = new SettingValue();
            value.setSettingsVersion(version);
            value.setSettingKey(oldValue.getSettingKey());
            value.setValue(oldValue.getValue());
            value.setUnit(oldValue.getUnit());
            value.setSource(oldValue.getSource());
            value.setSourceDate(oldValue.getSourceDate());
            value.setComment(oldValue.getComment());
            version.getSettings().add(value);
        }

        for (CostItem oldItem : previous.getCostItems()) {
            CostItem item = new CostItem();
            item.setSettingsVersion(version);
            item.setName(oldItem.getName());
            item.setCalculationType(oldItem.getCalculationType());
            item.setValue(oldItem.getValue());
            item.setEnabled(oldItem.getEnabled());
            version.getCostItems().add(item);
        }

        CostItem newItem = new CostItem();
        newItem.setSettingsVersion(version);
        newItem.setName(request.name().trim());
        newItem.setCalculationType(request.calculationType());
        newItem.setValue(request.value());
        newItem.setEnabled(request.enabled());
        version.getCostItems().add(newItem);
        SettingsVersion saved = versionRepository.saveAndFlush(version);

        return toDto(saved);
    }
}