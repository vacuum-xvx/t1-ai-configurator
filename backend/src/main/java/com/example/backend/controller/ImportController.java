
package com.example.backend.controller;

import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.example.backend.dto.ImportReportDto;
import com.example.backend.service.csvservice.CsvImportService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/import")
@SecurityRequirement(name = "sessionCookie")
@RequiredArgsConstructor
@Tag(name = "Импорт CSV", description = "Импорт каталогов из CSV-файлов")
public class ImportController {

    private final CsvImportService csvImportService;

    @PostMapping(value = "/models", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(
        summary = "Импорт моделей из CSV",
        description = """
            Импортирует языковые модели из CSV-файла.

            Формат: CSV, UTF-8, разделитель — запятая.

            Поддерживаемые столбцы:
            - название_модели — название модели;
            - разработчик — разработчик модели;
            - параметры_млрд — количество параметров в миллиардах;
            - макс_контекст_токенов — максимальный размер контекста;
            - модальность — модальность модели;
            - модальность_входа — модальность входных данных;
            - модальность_выхода — модальность выходных данных;
            - варианты_точности — поддерживаемые варианты точности;
            - число_слоёв — количество слоёв;
            - число_голов_внимания — количество голов внимания;
            - число_kv_голов — количество KV-голов;
            - размер_головы — размер головы;
            - hf_id — идентификатор модели на Hugging Face;
            - activeParamsMrd — количество активных параметров в миллиардах;
            - источник — ссылка на источник характеристик;
            - дата_проверки — дата проверки данных.
            """,
        security = @SecurityRequirement(name = "sessionCookie")
    )
    public ResponseEntity<ImportReportDto> importModels(@RequestParam(value = "file", required = false) MultipartFile file) {
        return ResponseEntity.ok(
                csvImportService.importModels(file)
        );
    }

    @PostMapping(value = "/gpus", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(
            summary = "Импорт GPU из CSV",
            description = """
                    Импортирует видеокарты из CSV-файла.

                    Формат файла: CSV, кодировка UTF-8.
                    Разделитель колонок: запятая.

                    Колонки файла:

                    - название — название GPU.
                    - память_гб — объём видеопамяти в ГБ.
                    - пропускная_способность_тб_с — пропускная способность памяти в ТБ/с.
                    - tflops_fp16 — производительность FP16/BF16 в TFLOPS.
                    - tflops_fp8 — производительность FP8 в TFLOPS.
                    - tflops_fp4 — производительность FP4 в TFLOPS.
                    - мощность_вт — энергопотребление GPU в ваттах.
                    - форм_фактор — форм-фактор GPU.
                    - цена_руб — стоимость GPU в рублях.
                    - поддерживаемые_точности — поддерживаемые форматы точности.
                    - источник — ссылка на источник характеристик.
                    - дата — дата проверки характеристик.
                    - источник_цены — источник информации о цене.
                    - дата_цены — дата проверки цены.

                    При повторном импорте GPU с существующим названием
                    запись обновляется.

                    Строки с ошибками пропускаются и попадают в отчёт импорта.
                    """,
            security = @SecurityRequirement(name = "sessionCookie")
    )
    public ResponseEntity<ImportReportDto> importGpus(@RequestParam(value = "file", required = false) MultipartFile file) {
        return ResponseEntity.ok(
                csvImportService.importGpus(file)
        );
    }

    @PostMapping(value = "/configurations", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(
        summary = "Импорт конфигураций из CSV",
        description = """
            Импортирует GPU-конфигурации из CSV-файла.

            Формат: CSV, UTF-8, разделитель — запятая.

            Поддерживаемые столбцы:
            - название — название конфигурации;
            - тип_конфигурации — PRESET или BUILD;
            - тип_нагрузки — тип нагрузки;
            - gpu — название GPU;
            - карт_в_сервере — количество GPU в сервере;
            - серверов — количество серверов;
            - лимит_стойки_квт — лимит мощности стойки в кВт;
            - платформа_id — идентификатор платформы;
            - модель_id — идентификатор модели;
            - tp — Tensor Parallelism;
            - точность_весов — точность весов;
            - точность_kv — точность KV-кэша;
            - тесты_id — идентификаторы тестов через точку с запятой;
            - источник — ссылка на источник;
            - дата — дата проверки.

            Для BUILD обязательны модель, TP, точности и хотя бы один тест,
            содержащий значения TTFT p99 и TPOT p99.

            Для PRESET эти требования не применяются.
            """,
        security = @SecurityRequirement(name = "sessionCookie")
    )
    public ResponseEntity<ImportReportDto> importConfigurations(@RequestParam(value = "file", required = false) MultipartFile file) {
        return ResponseEntity.ok(
                csvImportService.importConfigurations(file)
        );
    }

    @PostMapping(value = "/platforms", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(
        summary = "Импорт платформ из CSV",
        description = """
            Импортирует серверные платформы из CSV-файла.

            Формат: CSV, UTF-8, разделитель — запятая.

            Поддерживаемые столбцы:
            - название — название платформы;
            - производитель — производитель;
            - gpuSlots — количество слотов для GPU;
            - gpuFormFactor — поддерживаемый форм-фактор GPU;
            - nvlink — есть ли быстрая связь между картами (NVLink, MetaXLink и аналоги);
            - высота_u — высота сервера в юнитах, необязательно (пусто – оценим по слотам);
            - cpuCount — количество процессоров;
            - cpuTdpW — суммарный TDP процессоров в ваттах;
            - otherPowerW — мощность остальных компонентов в ваттах;
            - priceWithoutGpuRub — стоимость платформы без GPU в рублях;
            - источник — ссылка на источник характеристик;
            - дата_проверки — дата проверки характеристик;
            - comment — комментарий.
            """,
        security = @SecurityRequirement(name = "sessionCookie")
    )
    public ResponseEntity<ImportReportDto> importPlatforms(@RequestParam(value = "file", required = false) MultipartFile file) {
        return ResponseEntity.ok(csvImportService.importPlatforms(file));
    }

    @PostMapping(value = "/tests", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(
        summary = "Импорт тестов производительности из CSV",
        description = """
            Импортирует результаты тестирования GPU-конфигураций из CSV-файла.

            Формат файла: CSV, кодировка UTF-8, разделитель колонок — запятая.

            Поддерживаемые столбцы:

            Идентификация оборудования:
            - id_модели — ID модели из каталога моделей;
            - id_gpu — ID видеокарты из каталога GPU;
            - id_платформы — ID платформы;
            - количество_gpu — количество используемых GPU;
            - tp — Tensor Parallelism.

            Параметры программного окружения:
            - среда_выполнения — название runtime;
            - версия_среды_выполнения — версия runtime;
            - точность_весов — точность весов модели;
            - точность_kv — точность KV-кэша.

            Параметры нагрузки:
            - входные_токены — количество входных токенов;
            - выходные_токены — количество выходных токенов;
            - конкурентность — количество одновременных запросов;
            - частота_запросов_запр_с — частота поступления запросов;
            - количество_запросов — общее количество запросов;
            - количество_прогревочных_запросов — количество прогревочных запросов.

            Метрики TTFT:
            - ttft_p50_мс — медианное время до первого токена;
            - ttft_p90_мс — 90-й перцентиль TTFT;
            - ttft_p99_мс — 99-й перцентиль TTFT.

            Метрики TPOT:
            - tpot_p50_мс — медианное время генерации токена;
            - tpot_p90_мс — 90-й перцентиль TPOT;
            - tpot_p99_мс — 99-й перцентиль TPOT.

            Дополнительные метрики:
            - itl_p99_мс — 99-й перцентиль времени между токенами;
            - e2e_p99_мс — 99-й перцентиль полного времени обработки запроса;
            - пропускная_способность_генерации_ток_с — скорость генерации токенов в секунду;
            - пропускная_способность_запросов_запр_с — количество обработанных запросов в секунду;
            - пиковая_vram_гб — пиковое использование видеопамяти в ГБ.

            Источник и дата:
            - тип_источника — тип источника теста (значение enum TestSourceType);
            - ссылка_на_источник — ссылка на источник результатов;
            - дата_замера — дата и время проведения теста в формате ISO 8601;
            - комментарий — дополнительная информация.

            Также поддерживаются английские названия столбцов.

            Данные каждой строки проверяются перед сохранением.
            Строки с ошибками пропускаются и попадают в отчёт импорта.
            """,
        security = @SecurityRequirement(name = "sessionCookie")
    )
    public ResponseEntity<ImportReportDto> importTests(@RequestParam("file") MultipartFile file) {
        return ResponseEntity.ok(csvImportService.importTests(file));
    }
}
