import type { BenchmarkTest, StandJob, StandJobInput } from '@/api-types';

const storageKey = 'ai-configurator:demo-stand-jobs';
const queuedMs = 20_000;
const runningMs = 10_000;

function saveJobs(jobs: StandJob[]) {
  sessionStorage.setItem(storageKey, JSON.stringify(jobs));
}

function advanceJob(job: StandJob, now: number): StandJob {
  if (job.status !== 'QUEUED' && job.status !== 'RUNNING') return job;

  const start = Date.parse(job.createdAt) + queuedMs;
  if (!Number.isFinite(start) || now < start) return job;

  const startedAt = new Date(start).toISOString();
  const finish = start + runningMs;
  if (now < finish)
    return job.status === 'RUNNING' ? job : { ...job, status: 'RUNNING', startedAt };

  const error = job.variant.gpu.name === 'MetaX C500' ? 'Демонстрационная ошибка симулятора' : null;
  return {
    ...job,
    status: error ? 'FAILED' : 'DONE',
    startedAt,
    finishedAt: new Date(finish).toISOString(),
    error,
    testId: error ? null : job.id,
  };
}

export function getMockStandJobs() {
  const jobs: StandJob[] = JSON.parse(sessionStorage.getItem(storageKey) ?? '[]');
  const now = Date.now();
  const updated = jobs.map((job) => advanceJob(job, now));
  if (updated.some((job, index) => job !== jobs[index])) saveJobs(updated);
  return updated;
}

export function createMockStandJob(
  payload: StandJobInput,
  names: { model: string; gpu: string; platform?: string | null }
): StandJob {
  const jobs = getMockStandJobs();
  const { variant } = payload;
  const job: StandJob = {
    ...payload,
    id: (jobs[0]?.id ?? 0) + 1,
    status: 'QUEUED',
    createdAt: new Date().toISOString(),
    startedAt: null,
    finishedAt: null,
    error: null,
    testId: null,
    variant: {
      ...variant,
      model: { ...variant.model, name: names.model, hfId: null },
      gpu: { ...variant.gpu, name: names.gpu },
      platform: variant.platform ? { ...variant.platform, name: names.platform } : null,
    },
  };
  saveJobs([job, ...jobs]);
  return job;
}

export function cancelMockStandJob(id: number) {
  const jobs = getMockStandJobs();
  const job = jobs.find((item) => item.id === id);
  if (!job) throw new Error('Заявка не найдена');
  if (job.status !== 'QUEUED') throw new Error('Отменить можно только заявку в очереди');

  const cancelled: StandJob = { ...job, status: 'CANCELLED', finishedAt: new Date().toISOString() };
  saveJobs(jobs.map((item) => (item.id === id ? cancelled : item)));
}

export function getMockStandTest(id: string | number): BenchmarkTest {
  const job = getMockStandJobs().find(
    (item) => item.status === 'DONE' && String(item.testId) === String(id)
  );
  if (!job || job.testId == null) throw new Error('Демо-тест не найден');

  const { model, gpu, platform, gpuCount, tp, weightsPrecision, kvPrecision } = job.variant;
  return {
    id: job.testId,
    modelId: model.id,
    modelName: model.name,
    gpuId: gpu.id,
    gpuName: gpu.name,
    platformId: platform?.id,
    platformName: platform?.name,
    gpuCount,
    tp,
    weightsPrecision,
    kvPrecision,
    ...job.load,
    runtime: 'vLLM',
    ttftP50Ms: 120,
    ttftP90Ms: 180,
    ttftP99Ms: 250,
    tpotP50Ms: 35,
    tpotP90Ms: 45,
    tpotP99Ms: 60,
    outputThroughput: 125,
    requestThroughput: 2.5,
    sourceType: 'SIMULATOR',
    measuredAt: job.finishedAt,
    comment: 'Демонстрационные показатели прогона.',
  };
}
