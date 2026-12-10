package com.example.backend.service;

import java.util.List;
import java.util.regex.Pattern;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.AiModelRequestDto;
import com.example.backend.entity.AiModel;
import com.example.backend.repository.AiModelRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
@Transactional
public class AiModelService {

    private static final Pattern HF_ID_PATTERN =
            Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._-]*/[A-Za-z0-9._-]+$");

    private final AiModelRepository aiModelRepository;

    public static String normalizeAndValidateHfId(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String trimmed = raw.trim();
        if (trimmed.startsWith("https://huggingface.co/")) {
            trimmed = trimmed.substring("https://huggingface.co/".length());
        } else if (trimmed.startsWith("http://huggingface.co/")) {
            trimmed = trimmed.substring("http://huggingface.co/".length());
        }
        while (trimmed.endsWith("/")) {
            trimmed = trimmed.substring(0, trimmed.length() - 1);
        }
        if (trimmed.isEmpty()) {
            return null;
        }
        String[] parts = trimmed.split("/", -1);
        if (parts.length != 2
                || !HF_ID_PATTERN.matcher(trimmed).matches()
                || ".".equals(parts[0]) || "..".equals(parts[0])
                || ".".equals(parts[1]) || "..".equals(parts[1])) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Некорректный Hugging Face ID модели: ожидается формат org/repo"
            );
        }
        return trimmed;
    }

    @Transactional(readOnly = true)
    public List<AiModel> getAll(String search) {
        return aiModelRepository.search(search);
    }

    @Transactional(readOnly = true)
    public AiModel getById(Long id) {
        return aiModelRepository.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Модель с ID " + id + " не найдена"));
    }

    public AiModel create(AiModelRequestDto dto) {

        String name = dto.getName().trim();

        if (aiModelRepository.existsByNameIgnoreCase(name)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Модель с названием '" + name + "' уже существует");
        }

        if (dto.getActiveParamsMrd() != null && dto.getActiveParamsMrd() > dto.getParamsMrd()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Активное число параметров не может превышать полное");
        }

        AiModel model = new AiModel();

        model.setName(name);
        model.setDeveloper(dto.getDeveloper());
        model.setParamsMrd(dto.getParamsMrd());
        model.setMaxContextTokens(dto.getMaxContextTokens());
        model.setModality(dto.getModality());
        model.setPrecisions(dto.getPrecisions());
        model.setQuantizationMethod(dto.getQuantizationMethod() == null || dto.getQuantizationMethod().isBlank() ? null : dto.getQuantizationMethod().trim());
        model.setLayersCount(dto.getLayersCount());
        model.setFullAttentionLayersCount(dto.getFullAttentionLayersCount());
        model.setLinearAttentionLayersCount(dto.getLinearAttentionLayersCount());
        model.setAttentionHeads(dto.getAttentionHeads());
        model.setKvHeads(dto.getKvHeads());
        model.setHeadSize(dto.getHeadSize());
        model.setSource(dto.getSource());
        model.setSourceDate(dto.getSourceDate());

        model.setActiveParamsMrd(dto.getActiveParamsMrd());
        model.setHfId(normalizeAndValidateHfId(dto.getHfId()));
        return aiModelRepository.save(model);
    }

    public AiModel update(Long id, AiModelRequestDto dto) {

        AiModel model = getById(id);
        String name = dto.getName().trim();

        if (aiModelRepository.existsByNameIgnoreCaseAndIdNot(name, id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Модель с названием '" + name + "' уже существует");
        }

        if (dto.getActiveParamsMrd() != null && dto.getActiveParamsMrd() > dto.getParamsMrd()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Активное число параметров не может превышать полное");
        }

        model.setName(name);
        model.setDeveloper(dto.getDeveloper());
        model.setParamsMrd(dto.getParamsMrd());
        model.setMaxContextTokens(dto.getMaxContextTokens());
        model.setModality(dto.getModality());
        model.setPrecisions(dto.getPrecisions());
        model.setQuantizationMethod(
        dto.getQuantizationMethod() == null || dto.getQuantizationMethod().isBlank() ? null : dto.getQuantizationMethod().trim());
        model.setLayersCount(dto.getLayersCount());
        model.setFullAttentionLayersCount(dto.getFullAttentionLayersCount());
        model.setLinearAttentionLayersCount(dto.getLinearAttentionLayersCount());
        model.setAttentionHeads(dto.getAttentionHeads());
        model.setKvHeads(dto.getKvHeads());
        model.setHeadSize(dto.getHeadSize());
        model.setSource(dto.getSource());
        model.setSourceDate(dto.getSourceDate());
        model.setActiveParamsMrd(dto.getActiveParamsMrd());
        model.setHfId(normalizeAndValidateHfId(dto.getHfId()));

        return aiModelRepository.save(model);
    }

    public void delete(Long id) {
        AiModel model = getById(id);
        aiModelRepository.delete(model);
    }

    public boolean existsByName(String name) {
        return aiModelRepository.findByNameIgnoreCase(name).isPresent();
    }

    public AiModel saveOrUpdate(AiModelRequestDto dto) {
        AiModel model = aiModelRepository.findByNameIgnoreCase(dto.getName()).orElseGet(AiModel::new);

        if (dto.getActiveParamsMrd() != null && dto.getActiveParamsMrd() > dto.getParamsMrd()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Активное число параметров не может превышать полное");
        }

        model.setName(dto.getName());
        model.setDeveloper(dto.getDeveloper());
        model.setParamsMrd(dto.getParamsMrd());
        model.setMaxContextTokens(dto.getMaxContextTokens());
        model.setModality(dto.getModality());
        model.setPrecisions(dto.getPrecisions());
        model.setQuantizationMethod(dto.getQuantizationMethod() == null || dto.getQuantizationMethod().isBlank() ? null : dto.getQuantizationMethod().trim());
        model.setLayersCount(dto.getLayersCount());
        model.setFullAttentionLayersCount(dto.getFullAttentionLayersCount());
        model.setLinearAttentionLayersCount(dto.getLinearAttentionLayersCount());
        model.setAttentionHeads(dto.getAttentionHeads());
        model.setKvHeads(dto.getKvHeads());
        model.setHeadSize(dto.getHeadSize());
        model.setSource(dto.getSource());
        model.setSourceDate(dto.getSourceDate());
        model.setActiveParamsMrd(dto.getActiveParamsMrd());

        if (dto.getHfId() != null && !dto.getHfId().isBlank()) {
            model.setHfId(normalizeAndValidateHfId(dto.getHfId()));
        }
        return aiModelRepository.save(model);
    }

    public AiModel getByName(String name) {
        return aiModelRepository.findByNameIgnoreCase(name.trim())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Модель '" + name + "' не найдена"));
    }
}
