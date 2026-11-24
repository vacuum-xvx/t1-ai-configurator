const storageKey = 'ai-configurator:demo-stand-jobs';

export function getMockStandJobs() {
  return JSON.parse(sessionStorage.getItem(storageKey) ?? '[]');
}

export function createMockStandJob(payload, names) {
  const jobs = getMockStandJobs();
  const { variant } = payload;
  const job = {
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
  sessionStorage.setItem(storageKey, JSON.stringify([job, ...jobs]));
  return job;
}
