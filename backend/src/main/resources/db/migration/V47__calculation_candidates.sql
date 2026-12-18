-- Сборки расчёта – отдельными строками. Раньше все 3–5 тыс. сборок лежали в одном result
-- (15–20 МБ JSON): открыть расчёт = прочитать и разобрать всё целиком, а браузер получал всё сразу.
-- Теперь в result – выбранный вариант, итоги и первые 50 сборок, остальное – страницами отсюда.
CREATE TABLE calculation_candidates (
    calculation_id BIGINT NOT NULL REFERENCES calculations (id) ON DELETE CASCADE,
    -- false – подошла, true – отсеяна
    rejected BOOLEAN NOT NULL,
    -- место в списке с нуля: по нему сравнение находит вариант (candidateIndex)
    position INTEGER NOT NULL,
    data JSONB NOT NULL,
    PRIMARY KEY (calculation_id, rejected, position)
);

-- Переносим сборки сохранённых расчётов
INSERT INTO calculation_candidates (calculation_id, rejected, position, data)
SELECT c.id, false, item.ordinality - 1, item.value
FROM calculations c,
     jsonb_array_elements(CASE WHEN jsonb_typeof(c.result -> 'candidates') = 'array'
                               THEN c.result -> 'candidates' ELSE '[]'::jsonb END)
         WITH ORDINALITY AS item(value, ordinality);

INSERT INTO calculation_candidates (calculation_id, rejected, position, data)
SELECT c.id, true, item.ordinality - 1, item.value
FROM calculations c,
     jsonb_array_elements(CASE WHEN jsonb_typeof(c.result -> 'rejectedCandidates') = 'array'
                               THEN c.result -> 'rejectedCandidates' ELSE '[]'::jsonb END)
         WITH ORDINALITY AS item(value, ordinality);

-- И оставляем в result только первые 50 каждого вида – как у новых расчётов
UPDATE calculations c
SET result = c.result
    || jsonb_build_object('candidates', COALESCE((
           SELECT jsonb_agg(data ORDER BY position) FROM calculation_candidates
           WHERE calculation_id = c.id AND NOT rejected AND position < 50), '[]'::jsonb))
    || jsonb_build_object('rejectedCandidates', COALESCE((
           SELECT jsonb_agg(data ORDER BY position) FROM calculation_candidates
           WHERE calculation_id = c.id AND rejected AND position < 50), '[]'::jsonb));
