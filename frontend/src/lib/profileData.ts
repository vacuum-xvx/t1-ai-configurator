import { api } from '@/api';
import type { CalculationHistoryItem, StandBenchTool, StandJob, StandJobInput } from '@/api-types';

const normalize = (value?: string | null) => value?.trim().toLowerCase();

export async function getOwnCalculations(
  username: string,
  signal?: AbortSignal,
  limit: number = Infinity
): Promise<CalculationHistoryItem[]> {
  const author = normalize(username);
  const items = new Map<number, CalculationHistoryItem>();

  for (let page = 0; ; page++) {
    const query = new URLSearchParams({ author: username, size: '100', page: String(page) });
    const result = await api.getCalculationHistory(query.toString(), signal);
    for (const item of result.content) {
      if (normalize(item.author) === author) items.set(item.id, item);
      if (items.size === limit) return [...items.values()];
    }
    if (result.last || page + 1 >= result.totalPages) return [...items.values()];
  }
}

type RecordedJob = { createdAt: string; benchTool?: StandBenchTool };
type RecordedJobs = Record<number, RecordedJob>;

function jobStorageKey(username: string) {
  return 'configurator.profile-jobs.' + encodeURIComponent(normalize(username) ?? '');
}

function readRecordedJobs(key: string): RecordedJobs {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

export async function submitProfileJob(username: string | undefined, payload: StandJobInput) {
  const job = await api.createStandJob(payload);
  if (username) {
    try {
      const key = jobStorageKey(username);
      const records = readRecordedJobs(key);
      records[job.id] = { createdAt: job.createdAt, benchTool: payload.benchTool };
      localStorage.setItem(key, JSON.stringify(records));
    } catch {
      // Заявка уже создана. Хранилище браузера нужно только для истории профиля.
    }
  }
  return job;
}

export async function getOwnStandJobs(
  username: string,
  calculationOwnership: Map<number, boolean>,
  signal?: AbortSignal
): Promise<StandJob[]> {
  const jobs = await api.getStandJobs(signal);
  const records = readRecordedJobs(jobStorageKey(username));
  const recorded = (job: StandJob) => {
    const entry = records[job.id];
    return entry?.createdAt === job.createdAt ? entry : undefined;
  };

  const unknownCalculations = new Set<number>();
  for (const job of jobs) {
    if (
      !job.author &&
      !recorded(job) &&
      job.calculationId != null &&
      !calculationOwnership.has(job.calculationId)
    ) {
      unknownCalculations.add(job.calculationId);
    }
  }
  if (unknownCalculations.size) {
    const mine = new Set((await getOwnCalculations(username, signal)).map(({ id }) => id));
    for (const id of unknownCalculations) calculationOwnership.set(id, mine.has(id));
  }

  return jobs.flatMap((job) => {
    const entry = recorded(job);
    const mine = job.author
      ? normalize(job.author) === normalize(username)
      : Boolean(entry) ||
        (job.calculationId != null && calculationOwnership.get(job.calculationId));
    return mine ? [{ ...job, benchTool: job.benchTool ?? entry?.benchTool }] : [];
  });
}
