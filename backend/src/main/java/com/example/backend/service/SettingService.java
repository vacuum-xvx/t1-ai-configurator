package com.example.backend.service;

import com.example.backend.dto.SettingDto;
import com.example.backend.dto.SettingUpdateRequestDto;
import com.example.backend.entity.Setting;
import com.example.backend.repository.SettingRepository;

import lombok.RequiredArgsConstructor;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
@Transactional
public class SettingService {

    private final SettingRepository settingRepository;

    @Transactional(readOnly = true)
    public List<SettingDto> getAll() {

        return settingRepository.findAll()
                .stream()
                .map(setting -> new SettingDto(
                        setting.getSettingKey(),
                        setting.getSettingValue(),
                        setting.getDescription()
                ))
                .toList();
    }

    public List<SettingDto> update(SettingUpdateRequestDto dto) {

        Map<String, java.math.BigDecimal> newSettings =
                dto.getSettings();

        for (Map.Entry<String, java.math.BigDecimal> entry
                : newSettings.entrySet()) {

            String key = entry.getKey();
            java.math.BigDecimal value = entry.getValue();

            Setting setting = settingRepository.findById(key)
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.BAD_REQUEST,
                            "Настройка с ключом '" + key
                                    + "' не существует"
                    ));

            setting.setSettingValue(value);

            settingRepository.save(setting);
        }

        return getAll();
    }
}
