package com.example.backend.controller;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.ServerPlatformRequestDto;
import com.example.backend.dto.ServerPlatformResponseDto;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.service.ServerPlatformService;
import com.example.backend.util.PaginationSlice;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/platforms")
@SecurityRequirement(name = "sessionCookie")
@RequiredArgsConstructor
@Tag(
        name = "Серверные платформы",
        description = "Управление справочником серверных платформ"
)
public class ServerPlatformController {

    private final ServerPlatformService service;

    @GetMapping
    @Operation(summary = "Получить список серверных платформ")
    public ResponseEntity<List<ServerPlatformResponseDto>> getAll(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) Integer offset,
            @RequestParam(required = false) Integer limit
    ) {
        return ResponseEntity.ok(
                PaginationSlice.slice(service.getAll(search), offset, limit).stream()
                        .map(this::toDto)
                        .toList()
        );
    }

    @GetMapping("/{id}")
    @Operation(summary = "Получить платформу по ID")
    public ResponseEntity<ServerPlatformResponseDto> getById(
            @PathVariable Long id
    ) {
        return ResponseEntity.ok(toDto(service.getById(id)));
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Создать серверную платформу")
    public ResponseEntity<ServerPlatformResponseDto> create(
            @Valid @RequestBody ServerPlatformRequestDto dto
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(toDto(service.create(dto)));
    }

    @PutMapping(
            value = "/{id}",
            consumes = MediaType.APPLICATION_JSON_VALUE
    )
    @Operation(summary = "Изменить серверную платформу")
    public ResponseEntity<ServerPlatformResponseDto> update(
            @PathVariable Long id,
            @Valid @RequestBody ServerPlatformRequestDto dto
    ) {
        return ResponseEntity.ok(toDto(service.update(id, dto)));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Удалить серверную платформу")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        service.delete(id);
        return ResponseEntity.noContent().build();
    }

    private static boolean isDemoRole() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> "ROLE_DEMO".equals(a.getAuthority()));
    }

    private ServerPlatformResponseDto toDto(ServerPlatform platform) {
        boolean hidePrices = isDemoRole();
        return new ServerPlatformResponseDto(
                platform.getId(),
                platform.getName(),
                platform.getManufacturer(),
                platform.getGpuSlots(),
                platform.getGpuFormFactor(),
                platform.getNvlink(),
                platform.getHeightU(),
                platform.getCpuModel(),
                platform.getRamGb(),
                platform.getStorage(),
                platform.getStorageTb(),
                platform.getNetwork(),
                platform.getInterconnect(),
                platform.getCustomer(),
                platform.getGpu() != null ? platform.getGpu().getId() : null,
                platform.getGpu() != null ? platform.getGpu().getName() : null,
                !hidePrices && platform.getGpu() != null ? platform.getGpu().getPriceRub() : null,
                platform.getGpuCount(),
                platform.getServerCount(),
                platform.getCpuCount(),
                platform.getCpuTdpW(),
                platform.getOtherPowerW(),
                hidePrices ? null : platform.getPriceWithoutGpuRub(),
                platform.getSource(),
                platform.getSourceDate(),
                platform.getComment()
        );
    }
}
