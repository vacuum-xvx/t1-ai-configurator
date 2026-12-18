package com.example.backend;

import java.time.LocalDateTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import org.junit.jupiter.api.Test;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.entity.CalculationComparison;
import com.example.backend.repository.CalculationComparisonRepository;
import com.example.backend.repository.CalculationRepository;
import com.example.backend.service.CalculationComparisonService;

import tools.jackson.databind.json.JsonMapper;

class ComparisonShareTest {

    private final CalculationComparisonRepository repository = mock(CalculationComparisonRepository.class);
    private final CalculationComparisonService service = new CalculationComparisonService(
            mock(CalculationRepository.class), repository, JsonMapper.builder().build(), null);

    private CalculationComparison saved() {
        CalculationComparison comparison = new CalculationComparison();
        comparison.setId(7L);
        comparison.setName("A против B");
        comparison.setAuthor("test");
        comparison.setCreatedAt(LocalDateTime.now());
        comparison.setSnapshot("{\"variantA\":null,\"variantB\":null,\"differences\":[]}");
        when(repository.findById(7L)).thenReturn(Optional.of(comparison));
        when(repository.save(any(CalculationComparison.class))).thenAnswer(inv -> inv.getArgument(0));
        return comparison;
    }

    @Test
    void shareGivesStableUnguessableTokenAndUnshareRevokesIt() {
        CalculationComparison comparison = saved();

        String token = service.share(7L).shareToken();
        assertNotNull(token);
        assertEquals(32, token.length());
        assertEquals(token, service.share(7L).shareToken());

        when(repository.findByShareToken(token)).thenReturn(Optional.of(comparison));
        assertEquals(7L, service.getByShareToken(token).id());

        service.unshare(7L);
        assertNull(comparison.getShareToken());
        when(repository.findByShareToken(token)).thenReturn(Optional.empty());
        ResponseStatusException gone = assertThrows(ResponseStatusException.class, () -> service.getByShareToken(token));
        assertEquals(HttpStatus.NOT_FOUND, gone.getStatusCode());
        assertNotNull(service.share(7L).shareToken());
    }

    @Test
    void brokenTokenIsNotFound() {
        assertThrows(ResponseStatusException.class, () -> service.getByShareToken(""));
        assertThrows(ResponseStatusException.class, () -> service.getByShareToken("x".repeat(65)));
    }
}
