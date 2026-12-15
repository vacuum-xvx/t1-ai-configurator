ALTER TABLE stand_jobs ADD COLUMN cluster_plan jsonb;
ALTER TABLE benchmark_tests ADD COLUMN pipeline_stages integer NOT NULL DEFAULT 1;

-- One reservation per physical stand, including single-server jobs and agent pulls.
CREATE TABLE stand_job_slots (
    stand_id bigint PRIMARY KEY REFERENCES stands(id),
    job_id bigint NOT NULL REFERENCES stand_jobs(id) ON DELETE CASCADE
);
CREATE INDEX ix_stand_job_slots_job ON stand_job_slots(job_id);
INSERT INTO stand_job_slots(stand_id, job_id)
SELECT stand_id, id FROM stand_jobs WHERE stand_id IS NOT NULL AND status IN ('ASSIGNED','RUNNING','CANCELLING');

CREATE FUNCTION sync_stand_job_slots() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM stand_job_slots WHERE job_id = NEW.id;
    IF NEW.stand_id IS NOT NULL AND NEW.status IN ('ASSIGNED','RUNNING','CANCELLING') THEN
        IF NEW.cluster_plan IS NULL THEN
            INSERT INTO stand_job_slots VALUES (NEW.stand_id, NEW.id);
        ELSE
            INSERT INTO stand_job_slots
            SELECT (node->>'standId')::bigint, NEW.id
            FROM jsonb_array_elements(NEW.cluster_plan->'nodes') AS node ORDER BY 1;
        END IF;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER reserve_job_stands AFTER INSERT OR UPDATE OF status, stand_id, cluster_plan ON stand_jobs
FOR EACH ROW EXECUTE FUNCTION sync_stand_job_slots();
