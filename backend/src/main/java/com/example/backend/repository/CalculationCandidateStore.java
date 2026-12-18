package com.example.backend.repository;

import java.io.BufferedWriter;
import java.io.IOException;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.util.List;

import org.postgresql.PGConnection;
import org.postgresql.copy.PGCopyOutputStream;

import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import com.example.backend.entity.Calculation;

import lombok.RequiredArgsConstructor;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * Сборки расчёта (подошедшие и отсеянные) – по строке на сборку в calculation_candidates.
 * В calculations.result остаются выбранный вариант, итоги и первые {@link #INLINE} сборок каждого вида:
 * этого хватает, чтобы сразу показать результат, а остальное догружается страницами.
 */
@Repository
@RequiredArgsConstructor
public class CalculationCandidateStore {

    /** Сколько сборок каждого вида лежит прямо в result и уходит в первом ответе. */
    public static final int INLINE = 50;

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public void save(long calculationId, List<?> candidates, List<?> rejected) {
        insert(calculationId, false, candidates);
        insert(calculationId, true, rejected);
    }

    /**
     * Запись через COPY: один поток данных вместо тысяч INSERT. JSON вариантов готовим в несколько
     * потоков, порядок при этом сохраняется - по нему считается позиция.
     */
    private void insert(long calculationId, boolean rejected, List<?> items) {
        if (items == null || items.isEmpty()) {
            return;
        }
        List<String> json = items.parallelStream().map(objectMapper::writeValueAsString).toList();
        String flag = rejected ? "t" : "f";
        jdbc.execute((ConnectionCallback<Void>) connection -> {
            PGConnection pg = connection.unwrap(PGConnection.class);
            try (Writer out = new BufferedWriter(new OutputStreamWriter(
                    new PGCopyOutputStream(pg, "COPY calculation_candidates (calculation_id, rejected, position, data) "
                            + "FROM STDIN (FORMAT csv)"), StandardCharsets.UTF_8), 1 << 16)) {
                for (int position = 0; position < json.size(); position++) {
                    out.write(calculationId + "," + flag + "," + position + ",\""
                            + json.get(position).replace("\"", "\"\"") + "\"\n");
                }
            } catch (IOException exception) {
                throw new SQLException("Не удалось записать варианты расчёта", exception);
            }
            return null;
        });
    }

    /** Сколько ждать фоновой записи сборок, прежде чем отдать то, что есть. */
    private static final long READY_TIMEOUT_MS = 60_000;

    public boolean isReady(long calculationId) {
        Boolean ready = jdbc.query(
                "SELECT candidates_ready FROM calculations WHERE id = ?",
                rs -> rs.next() ? rs.getBoolean(1) : Boolean.TRUE,
                calculationId);
        return ready == null || ready;
    }

    /** Ждёт, пока фон допишет сборки расчёта. Обычно 1-3 с; дольше минуты не ждём. */
    public void awaitReady(long calculationId) {
        long deadline = System.currentTimeMillis() + READY_TIMEOUT_MS;
        while (!isReady(calculationId) && System.currentTimeMillis() < deadline) {
            try {
                Thread.sleep(100);
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
                return;
            }
        }
    }

    public void markReady(long calculationId) {
        jdbc.update("UPDATE calculations SET candidates_ready = TRUE WHERE id = ?", calculationId);
    }

    /**
     * После перезапуска фоновая запись не продолжится: такие расчёты остаются с первыми вариантами
     * из result, а число вариантов считаем по таблице. Возвращает, сколько расчётов поправили.
     */
    public int releaseUnfinished() {
        return jdbc.update("UPDATE calculations SET candidates_ready = TRUE, total_candidates = NULL, "
                + "total_rejected = NULL WHERE NOT candidates_ready");
    }

    /** Один подходящий вариант по позиции; null – такого нет (или расчёт до переноса в таблицу). */
    public JsonNode candidateAt(long calculationId, int position) {
        awaitReady(calculationId);
        List<JsonNode> rows = jdbc.query(
                "SELECT data::text FROM calculation_candidates WHERE calculation_id = ? AND NOT rejected AND position = ?",
                (rs, row) -> objectMapper.readTree(rs.getString(1)),
                calculationId, position);
        return rows.isEmpty() ? null : rows.get(0);
    }

    public int count(long calculationId, boolean rejected) {
        Integer count = jdbc.queryForObject(
                "SELECT count(*) FROM calculation_candidates WHERE calculation_id = ? AND rejected = ?",
                Integer.class, calculationId, rejected);
        return count == null ? 0 : count;
    }

    /** Сборки с позиции offset, не больше limit, по порядку (лучшие по TCO – первыми). */
    public <T> List<T> page(long calculationId, boolean rejected, int offset, int limit, Class<T> type) {
        if (limit <= 0) {
            return List.of();
        }
        return jdbc.query(
                "SELECT data::text FROM calculation_candidates "
                        + "WHERE calculation_id = ? AND rejected = ? AND position >= ? ORDER BY position LIMIT ?",
                (rs, row) -> objectMapper.readValue(rs.getString(1), type),
                calculationId, rejected, offset, limit);
    }

    /**
     * Позиции для первой порции подходящих вариантов: сначала лучший вариант каждой GPU, чтобы сразу
     * были видны все линейки карт, затем самые дешёвые по TCO. По возрастанию позиции.
     */
    public List<Integer> firstPositionsPerGpu(long calculationId, int limit) {
        List<Integer> perGpu = jdbc.queryForList(
                "SELECT position FROM (SELECT position, row_number() OVER ("
                        + "PARTITION BY coalesce(data->>'gpuId', data->>'gpuName', position::text) ORDER BY position) AS n "
                        + "FROM calculation_candidates WHERE calculation_id = ? AND NOT rejected) t "
                        + "WHERE n = 1 ORDER BY position LIMIT ?",
                Integer.class, calculationId, limit);
        java.util.TreeSet<Integer> chosen = new java.util.TreeSet<>(perGpu);
        int total = count(calculationId, false);
        for (int position = 0; chosen.size() < limit && position < total; position++) {
            chosen.add(position);
        }
        return List.copyOf(chosen);
    }

    public <T> List<T> byPositions(long calculationId, boolean rejected, List<Integer> positions, Class<T> type) {
        if (positions.isEmpty()) {
            return List.of();
        }
        return jdbc.query(
                "SELECT data::text FROM calculation_candidates "
                        + "WHERE calculation_id = ? AND rejected = ? AND position = ANY (?) ORDER BY position",
                (rs, row) -> objectMapper.readValue(rs.getString(1), type),
                calculationId, rejected, positions.toArray(new Integer[0]));
    }

    /** Номера GPU и моделей во всех вариантах расчёта – без разбора самих вариантов. */
    public record CandidateIds(java.util.Set<Long> gpuIds, java.util.Set<Long> modelIds) {
    }

    public CandidateIds distinctIds(long calculationId) {
        awaitReady(calculationId);
        java.util.Set<Long> gpuIds = new java.util.HashSet<>();
        java.util.Set<Long> modelIds = new java.util.HashSet<>();
        jdbc.query(
                "SELECT DISTINCT (data->>'gpuId')::bigint, (data->>'modelId')::bigint "
                        + "FROM calculation_candidates WHERE calculation_id = ?",
                rs -> {
                    long gpuId = rs.getLong(1);
                    if (!rs.wasNull()) {
                        gpuIds.add(gpuId);
                    }
                    long modelId = rs.getLong(2);
                    if (!rs.wasNull()) {
                        modelIds.add(modelId);
                    }
                },
                calculationId);
        return new CandidateIds(gpuIds, modelIds);
    }

    /**
     * Result в прежнем виде – со всеми сборками. Для редких операций, которым нужен весь список:
     * CSV, проверка воспроизводимости, обновление сравнения.
     */
    public JsonNode fullResult(Calculation calculation) {
        awaitReady(calculation.getId());
        JsonNode result = objectMapper.readTree(calculation.getResult());
        if (!(result instanceof ObjectNode object)) {
            return result;
        }
        object.set("candidates", all(calculation.getId(), false, object.get("candidates")));
        object.set("rejectedCandidates", all(calculation.getId(), true, object.get("rejectedCandidates")));
        return object;
    }

    private JsonNode all(long calculationId, boolean rejected, JsonNode inline) {
        ArrayNode array = objectMapper.createArrayNode();
        jdbc.query(
                "SELECT data::text FROM calculation_candidates WHERE calculation_id = ? AND rejected = ? ORDER BY position",
                rs -> {
                    array.add(objectMapper.readTree(rs.getString(1)));
                },
                calculationId, rejected);
        // Строк нет – расчёт сохранён до переноса в таблицу: всё лежит в result
        return array.isEmpty() && inline != null && inline.isArray() ? inline : array;
    }
}
