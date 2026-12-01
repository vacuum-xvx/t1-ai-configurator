package com.example.backend.service;

import java.util.List;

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

    private final AiModelRepository aiModelRepository;

    @Transactional(readOnly = true)
    public List<AiModel> getAll(String search) {
        return aiModelRepository.search(search);
    }

    @Transactional(readOnly = true)
    public AiModel getById(Long id) {
        return aiModelRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Модель с ID " + id + " не найдена"
                ));
    }

    public AiModel create(AiModelRequestDto dto) {

        String name = dto.getName().trim();

        if (aiModelRepository.existsByNameIgnoreCase(name)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Модель с названием '" + name + "' уже существует"
            );
        }

        if (dto.getActiveParamsMrd() != null && dto.getActiveParamsMrd() > dto.getParamsMrd()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Активное число параметров не может превышать полное"
            );
        }

        AiModel model = new AiModel();

        model.setName(name);
        model.setDeveloper(dto.getDeveloper());
        model.setParamsMrd(dto.getParamsMrd());
        model.setMaxContextTokens(dto.getMaxContextTokens());
        model.setModality(dto.getModality());
        model.setPrecisions(dto.getPrecisions());
        model.setQuantizationMethod(
                dto.getQuantizationMethod() == null
                        || dto.getQuantizationMethod().isBlank()
                        ? null
                        : dto.getQuantizationMethod().trim()
        );
        model.setLayersCount(dto.getLayersCount());
        model.setAttentionHeads(dto.getAttentionHeads());
        model.setKvHeads(dto.getKvHeads());
        model.setHeadSize(dto.getHeadSize());
        model.setSource(dto.getSource());
        model.setSourceDate(dto.getSourceDate());

        model.setActiveParamsMrd(dto.getActiveParamsMrd());
        model.setHfId(
                dto.getHfId() == null || dto.getHfId().isBlank()
                        ? null
                        : dto.getHfId().trim()
        );
        return aiModelRepository.save(model);
    }

    public AiModel update(Long id, AiModelRequestDto dto) {

        AiModel model = getById(id);

        String name = dto.getName().trim();

        if (aiModelRepository.existsByNameIgnoreCaseAndIdNot(name, id)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Модель с названием '" + name + "' уже существует"
            );
        }

        if (dto.getActiveParamsMrd() != null && dto.getActiveParamsMrd() > dto.getParamsMrd()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Активное число параметров не может превышать полное"
            );
        }

        model.setName(name);
        model.setDeveloper(dto.getDeveloper());
        model.setParamsMrd(dto.getParamsMrd());
        model.setMaxContextTokens(dto.getMaxContextTokens());
        model.setModality(dto.getModality());
        model.setPrecisions(dto.getPrecisions());
        model.setQuantizationMethod(
        dto.getQuantizationMethod() == null
                        || dto.getQuantizationMethod().isBlank()
                        ? null
                        : dto.getQuantizationMethod().trim()
        );
        model.setLayersCount(dto.getLayersCount());
        model.setAttentionHeads(dto.getAttentionHeads());
        model.setKvHeads(dto.getKvHeads());
        model.setHeadSize(dto.getHeadSize());
        model.setSource(dto.getSource());
        model.setSourceDate(dto.getSourceDate());
        model.setActiveParamsMrd(dto.getActiveParamsMrd());
        model.setHfId(
                dto.getHfId() == null || dto.getHfId().isBlank()
                        ? null
                        : dto.getHfId().trim()
        );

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

        AiModel model = aiModelRepository
                .findByNameIgnoreCase(dto.getName())
                .orElseGet(AiModel::new);
        
        if (dto.getActiveParamsMrd() != null && dto.getActiveParamsMrd() > dto.getParamsMrd()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Активное число параметров не может превышать полное"
            );
        }

        model.setName(dto.getName());
        model.setDeveloper(dto.getDeveloper());
        model.setParamsMrd(dto.getParamsMrd());
        model.setMaxContextTokens(dto.getMaxContextTokens());
        model.setModality(dto.getModality());
        model.setPrecisions(dto.getPrecisions());
        model.setQuantizationMethod(
        dto.getQuantizationMethod() == null
                        || dto.getQuantizationMethod().isBlank()
                        ? null
                        : dto.getQuantizationMethod().trim()
        );
        model.setLayersCount(dto.getLayersCount());
        model.setAttentionHeads(dto.getAttentionHeads());
        model.setKvHeads(dto.getKvHeads());
        model.setHeadSize(dto.getHeadSize());
        model.setSource(dto.getSource());
        model.setSourceDate(dto.getSourceDate());
        model.setActiveParamsMrd(dto.getActiveParamsMrd());
        model.setHfId(
                dto.getHfId() == null || dto.getHfId().isBlank()
                        ? null
                        : dto.getHfId().trim()
        );

        return aiModelRepository.save(model);
    }

    public AiModel getByName(String name) {
        return aiModelRepository.findByNameIgnoreCase(name.trim())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Модель '" + name + "' не найдена"
                ));
    }
}
