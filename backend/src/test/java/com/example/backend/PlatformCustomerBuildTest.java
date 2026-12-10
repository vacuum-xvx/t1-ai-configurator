package com.example.backend;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.ServerPlatformRequestDto;
import com.example.backend.entity.ConfigurationType;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.GpuConfiguration;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.repository.GpuConfigurationRepository;
import com.example.backend.repository.GpuRepository;
import com.example.backend.repository.ServerPlatformRepository;
import com.example.backend.service.ServerPlatformService;

/** Сервер заказчика с картами сразу появляется в «Сборках» и ведётся вместе с платформой. */
class PlatformCustomerBuildTest {

    private final ServerPlatformRepository platforms = mock(ServerPlatformRepository.class);
    private final GpuRepository gpus = mock(GpuRepository.class);
    private final GpuConfigurationRepository builds = mock(GpuConfigurationRepository.class);
    private final ServerPlatformService service = new ServerPlatformService(platforms, gpus, builds);

    private ServerPlatformRequestDto request(Long gpuId, Integer gpuCount) {
        ServerPlatformRequestDto dto = new ServerPlatformRequestDto();
        dto.setName("Сервер ИИ");
        dto.setManufacturer("Supermicro");
        dto.setGpuSlots(8);
        dto.setGpuFormFactor("PCIe");
        dto.setNvlink(false);
        dto.setCpuCount(2);
        dto.setCpuTdpW(350);
        dto.setOtherPowerW(500);
        dto.setPriceWithoutGpuRub(new BigDecimal("1000000"));
        dto.setSource("со слов заказчика");
        dto.setSourceDate(LocalDate.of(2026, 12, 10));
        dto.setCustomer("ООО «Ромашка»");
        dto.setGpuId(gpuId);
        dto.setGpuCount(gpuCount);
        dto.setServerCount(3);
        return dto;
    }

    private void stubSave() {
        when(platforms.existsByNameIgnoreCase(any())).thenReturn(false);
        when(platforms.save(any(ServerPlatform.class))).thenAnswer(inv -> {
            ServerPlatform saved = inv.getArgument(0);
            saved.setId(5L);
            return saved;
        });
    }

    @Test
    void platformWithGpusCreatesCustomerBuild() {
        Gpu a100 = new Gpu();
        a100.setId(1L);
        a100.setName("NVIDIA A100");
        when(gpus.findById(1L)).thenReturn(Optional.of(a100));
        when(builds.findByFromPlatformId(5L)).thenReturn(Optional.empty());
        stubSave();

        service.create(request(1L, 4));

        ArgumentCaptor<GpuConfiguration> saved = ArgumentCaptor.forClass(GpuConfiguration.class);
        verify(builds).save(saved.capture());
        GpuConfiguration build = saved.getValue();
        assertEquals(ConfigurationType.PRESET, build.getConfigurationType());
        assertEquals(5L, build.getFromPlatformId());
        assertEquals(4, build.getCardsPerServer());
        assertEquals(3, build.getServers());
        assertEquals("ООО «Ромашка»: 4 × NVIDIA A100 · Сервер ИИ", build.getName());
    }

    @Test
    void removingGpusDeletesCustomerBuild() {
        GpuConfiguration old = new GpuConfiguration();
        when(builds.findByFromPlatformId(5L)).thenReturn(Optional.of(old));
        stubSave();

        service.create(request(null, null));

        verify(builds).delete(old);
        verify(builds, never()).save(any());
    }

    @Test
    void moreCardsThanSlotsIsRejected() {
        Gpu a100 = new Gpu();
        a100.setId(1L);
        a100.setName("NVIDIA A100");
        when(gpus.findById(1L)).thenReturn(Optional.of(a100));
        when(platforms.existsByNameIgnoreCase(any())).thenReturn(false);
        ServerPlatformRequestDto dto = request(1L, 8);
        dto.setGpuSlots(4);
        assertThrows(ResponseStatusException.class, () -> service.create(dto));
    }
}
