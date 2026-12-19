package com.example.backend.service;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.function.Consumer;
import java.util.function.Supplier;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.BenchmarkTestResponseDto;
import com.example.backend.dto.CalculationResponseDto;
import com.example.backend.entity.BenchmarkTest;
import com.example.backend.entity.Calculation;
import com.example.backend.repository.BenchmarkTestRepository;
import com.example.backend.repository.CalculationCandidateStore;
import com.example.backend.repository.CalculationRepository;

import lombok.RequiredArgsConstructor;

/**
 * Публичные ссылки на результат расчёта и на бенчмарк (ТЗ 4.3): как у сравнения – случайный
 * токен, открывается без входа только на чтение, автор может закрыть доступ.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class PublicShareService {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String DISABLED_PREFIX = "off:";

    private final CalculationRepository calculations;
    private final BenchmarkTestRepository tests;
    private final CalculationQueryService calculationQueryService;
    private final BenchmarkTestService benchmarkTestService;

    public record ShareDto(String shareToken) {
    }

    // --- расчёт

    @Transactional(readOnly = true)
    public ShareDto calculationShare(Long id) {
        return new ShareDto(activeToken(calculation(id).getShareToken()));
    }

    public ShareDto shareCalculation(Long id) {
        Calculation c = calculation(id);
        return new ShareDto(ensureToken(c::getShareToken, c::setShareToken));
    }

    public void unshareCalculation(Long id) {
        Calculation c = calculation(id);
        disableToken(c::getShareToken, c::setShareToken);
    }

    @Transactional(readOnly = true)
    public CalculationResponseDto calculationByToken(String token) {
        Calculation c = calculations.findByShareToken(valid(token)).orElseThrow(PublicComparisonService::linkNotWorking);
        // Сразу – первые варианты (по одному на GPU), остальные страница догружает частями
        return calculationQueryService.getById(c.getId(), CalculationCandidateStore.INLINE);
    }

    /** Следующая часть подходящих вариантов по публичной ссылке. Отброшенные публичной странице не нужны. */
    @Transactional(readOnly = true)
    public com.example.backend.dto.CalculationCandidatesPageDto calculationCandidatesByToken(String token, int offset, int limit) {
        Calculation c = calculations.findByShareToken(valid(token)).orElseThrow(PublicComparisonService::linkNotWorking);
        return calculationQueryService.getCandidates(c.getId(), offset, limit, false, 0);
    }

    // --- бенчмарк

    @Transactional(readOnly = true)
    public ShareDto testShare(Long id) {
        return new ShareDto(activeToken(test(id).getShareToken()));
    }

    public ShareDto shareTest(Long id) {
        BenchmarkTest t = test(id);
        return new ShareDto(ensureToken(t::getShareToken, t::setShareToken));
    }

    public void unshareTest(Long id) {
        BenchmarkTest t = test(id);
        disableToken(t::getShareToken, t::setShareToken);
    }

    @Transactional(readOnly = true)
    public BenchmarkTestResponseDto testByToken(String token) {
        BenchmarkTest t = tests.findByShareToken(valid(token)).orElseThrow(PublicComparisonService::linkNotWorking);
        return benchmarkTestService.getById(t.getId());
    }

    private static String activeToken(String raw) {
        return raw == null || raw.startsWith(DISABLED_PREFIX) ? null : raw;
    }

    private static void disableToken(Supplier<String> get, Consumer<String> set) {
        String raw = get.get();
        if (raw != null && !raw.startsWith(DISABLED_PREFIX)) {
            set.accept(DISABLED_PREFIX + raw);
        }
    }

    private static String ensureToken(Supplier<String> get, Consumer<String> set) {
        String raw = get.get();
        if (raw != null && raw.startsWith(DISABLED_PREFIX)) {
            set.accept(raw.substring(DISABLED_PREFIX.length()));
        } else if (raw == null) {
            byte[] bytes = new byte[24];
            RANDOM.nextBytes(bytes);
            set.accept(Base64.getUrlEncoder().withoutPadding().encodeToString(bytes));
        }
        return get.get();
    }

    private static String valid(String token) {
        if (token == null || token.isBlank() || token.length() > 64 || token.startsWith(DISABLED_PREFIX)) {
            throw PublicComparisonService.linkNotWorking();
        }
        return token;
    }

    private Calculation calculation(Long id) {
        return calculations.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Расчёт не найден"));
    }

    private BenchmarkTest test(Long id) {
        return tests.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Тест не найден"));
    }
}
