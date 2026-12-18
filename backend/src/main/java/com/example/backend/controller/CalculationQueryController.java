package com.example.backend.controller;

import java.time.Instant;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.CalculationCandidatesPageDto;
import com.example.backend.dto.CalculationHistoryResponseDto;
import com.example.backend.dto.CalculationResponseDto;
import com.example.backend.service.CalculationQueryService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/calculations")
@SecurityRequirement(name = "sessionCookie")
@RequiredArgsConstructor
@Tag(name = "Расчёты")
public class CalculationQueryController {

    private final CalculationQueryService calculationQueryService;

    @GetMapping
    @Operation(summary = "Получить историю расчётов", security = @SecurityRequirement(name = "sessionCookie"))
    @ApiResponses({
            @ApiResponse(
                    responseCode = "200",
                    description = "История расчётов получена"
            ),
            @ApiResponse(
                    responseCode = "400",
                    description = "Некорректные параметры"
            ),
            @ApiResponse(
                    responseCode = "401",
                    description = "Пользователь не авторизован"
            )
    })
    public ResponseEntity<CalculationHistoryResponseDto> getHistory(

            @Parameter(description = "Фильтр по автору")
            @RequestParam(required = false)
            String author,

            @Parameter(description = "NEW_SELECTION или OWN_EQUIPMENT")
            @RequestParam(required = false)
            String scenario,

            @Parameter(description = "ID версии настроек")
            @RequestParam(required = false)
            Long settingsVersionId,

            @Parameter(description = "Начальная дата и время с часовым поясом")
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
            Instant from,

            @Parameter(description = "Конечная дата и время с часовым поясом")
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
            Instant to,

            @Parameter(description = "Номер страницы, начиная с 0")
            @RequestParam(defaultValue = "0")
            int page,

            @Parameter(description = "Количество записей на странице, от 1 до 100")
            @RequestParam(defaultValue = "20")
            int size
    ) {
        return ResponseEntity.ok(calculationQueryService.getHistory(
                        author,
                        scenario,
                        settingsVersionId,
                        from,
                        to,
                        page,
                        size)
        );
    }

    @GetMapping("/{id}")
    @Operation(
            summary = "Получить сохранённый расчёт",
            description = """
                    Возвращает сохранённый результат расчёта,
                    включая выбранную конфигурацию, показатели,
                    затраты и использованную версию настроек.
                    """
    )
    @ApiResponses({
                @ApiResponse(
                        responseCode = "200",
                        description = "Расчёт найден"
                ),
                @ApiResponse(
                        responseCode = "404",
                        description = "Расчёт не найден"
                )
        })
        
        
        public ResponseEntity<CalculationResponseDto> getById(
                @PathVariable Long id,
                @Parameter(description = "Сколько вариантов каждого вида отдать сразу; без параметра – все. "
                        + "Остальные – через /calculations/{id}/candidates")
                @RequestParam(required = false) Integer candidateLimit,
                @Parameter(description = "Только эти варианты (номера в полном списке) - для сравнения и КП")
                @RequestParam(required = false) java.util.List<Integer> candidateIndex) {
                if (candidateIndex != null && !candidateIndex.isEmpty()) {
                    return ResponseEntity.ok(calculationQueryService.getWithCandidates(id, candidateIndex));
                }
                return ResponseEntity.ok(calculationQueryService.getById(id, candidateLimit));
    }

    @GetMapping("/{id}/candidates")
    @Operation(summary = "Часть вариантов расчёта",
            description = "Догрузка вариантов после первого ответа: подходящие с offset, "
                    + "отброшенные (includeRejected=true) – с rejectedOffset. По порядку, лучшие по TCO – первыми.")
    public ResponseEntity<CalculationCandidatesPageDto> getCandidates(
            @PathVariable Long id,
            @RequestParam(defaultValue = "0") int offset,
            @Parameter(description = "Размер части, от 1 до 1000")
            @RequestParam(defaultValue = "300") int limit,
            @RequestParam(defaultValue = "false") boolean includeRejected,
            @RequestParam(defaultValue = "0") int rejectedOffset) {
        return ResponseEntity.ok(calculationQueryService.getCandidates(id, offset, limit, includeRejected, rejectedOffset));
    }

    @GetMapping("/{id}/new-tests")
    @Operation(summary = "Тесты, появившиеся после расчёта",
            description = "Тесты той же модели на тех же картах, которых не было в каталоге на момент расчёта. Есть – стоит посчитать заново.")
    public ResponseEntity<CalculationQueryService.NewTestsDto> getNewTests(@PathVariable Long id) {
        return ResponseEntity.ok(calculationQueryService.getNewTests(id));
    }
}
