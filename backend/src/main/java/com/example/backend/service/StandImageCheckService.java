package com.example.backend.service;

import java.util.Optional;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.StandImageCheckRequestDto;
import com.example.backend.dto.StandImageCheckResponseDto;
import com.example.backend.entity.StandEngineImage;
import com.example.backend.entity.StandRegistry;
import com.example.backend.repository.StandEngineImageRepository;
import com.example.backend.repository.StandRegistryRepository;

/** Проверка доступа к образу движка до того, как стенд попробует его скачать. */
@Service
public class StandImageCheckService {

    private final StandEngineImageRepository imageRepository;
    private final StandRegistryRepository registryRepository;
    private final SecretCryptoService cryptoService;
    private final RegistryImageChecker checker;

    public StandImageCheckService(
            StandEngineImageRepository imageRepository,
            StandRegistryRepository registryRepository,
            SecretCryptoService cryptoService,
            RegistryImageChecker checker
    ) {
        this.imageRepository = imageRepository;
        this.registryRepository = registryRepository;
        this.cryptoService = cryptoService;
        this.checker = checker;
    }

    public StandImageCheckResponseDto check(StandImageCheckRequestDto dto) {
        String raw;
        if (dto.getImageId() != null) {
            StandEngineImage image = imageRepository.findById(dto.getImageId())
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.NOT_FOUND, "Образ движка с ID " + dto.getImageId() + " не найден"));
            raw = image.getFullImage();
        } else {
            raw = dto.getRef();
        }

        ImageRef ref;
        try {
            ref = ImageRef.parse(raw);
        } catch (IllegalArgumentException e) {
            return new StandImageCheckResponseDto(false, "INVALID", e.getMessage(), null, null, null, null);
        }

        Optional<StandRegistry> registry = findRegistry(ref.domain());
        String username = registry.map(StandRegistry::getUsername).orElse(null);
        String password = registry.map(StandRegistry::getPassword)
                .filter(value -> !value.isBlank())
                .map(cryptoService::decrypt)
                .orElse(null);

        RegistryImageChecker.Result result;
        try {
            result = checker.check(ref, username, password);
        } catch (ResponseStatusException e) {
            result = new RegistryImageChecker.Result(RegistryImageChecker.Code.INVALID, e.getReason());
        }
        // Для Docker Hub в форме показываем короткое имя без library/
        String repository = ImageRef.isDockerHub(ref.domain()) && ref.repository().startsWith("library/")
                ? ref.repository().substring("library/".length())
                : ref.repository();
        return new StandImageCheckResponseDto(
                result.ok(),
                result.code().name(),
                result.message(),
                ref.domain(),
                repository,
                ref.tag(),
                registry.map(StandRegistry::getId).orElse(null)
        );
    }

    private Optional<StandRegistry> findRegistry(String domain) {
        Optional<StandRegistry> exact = registryRepository.findFirstByDomainIgnoreCase(domain);
        if (exact.isPresent() || !ImageRef.isDockerHub(domain)) {
            return exact;
        }
        return registryRepository.findAllByOrderByCreatedAtAscIdAsc().stream()
                .filter(item -> ImageRef.isDockerHub(item.getDomain()))
                .findFirst();
    }
}
