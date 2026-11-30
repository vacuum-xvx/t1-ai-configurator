import type { AiModel, CalculationTest } from '@/api-types';
import type { ResultInput, ResultState } from '@/calculation-form';

const model = { modelId: 1, modelName: 'Llama 3.3 70B Instruct' };

export const demoModel: AiModel = {
  id: model.modelId,
  name: model.modelName,
  maxContextTokens: 131072,
  precisions: 'BF16;FP16;FP8',
};
const horizonYears = 5;

function candidate({
  gpuId,
  gpuName,
  platformId,
  platformName,
  tp,
  totalCards,
  servers,
  racks,
  copiesPerServer,
  rpsCopies,
  sessionCopies,
  reserveCopies,
  serverPowerKw,
  availableGb,
  ttftMs,
  tpotMs,
  achievedRps,
  throughput,
  capexRub,
  electricityPerYearRub,
  speedLevel,
  tests = [],
}: {
  gpuId: number;
  gpuName: string;
  platformId: number;
  platformName: string;
  tp: number;
  totalCards: number;
  servers: number;
  racks: number;
  copiesPerServer: number;
  rpsCopies: number;
  sessionCopies: number;
  reserveCopies: number;
  serverPowerKw: number;
  availableGb: number;
  ttftMs: number;
  tpotMs: number;
  achievedRps: number;
  throughput: number;
  capexRub: number;
  electricityPerYearRub: number;
  speedLevel: string;
  tests?: CalculationTest[];
}) {
  const totalCopies = Math.max(rpsCopies, sessionCopies) + reserveCopies;
  const warrantyPerYearRub = capexRub * 0.1;
  const yearlyCosts = Array.from({ length: horizonYears }, (_, index) => {
    const capex = index === 0 ? capexRub : 0;
    const warranty = index === 0 ? 0 : warrantyPerYearRub;
    return {
      year: index + 1,
      capexRub: capex,
      electricityRub: electricityPerYearRub,
      warrantyRub: warranty,
      otherCostsRub: 0,
      totalRub: capex + electricityPerYearRub + warranty,
    };
  });
  const totalTcoRub = yearlyCosts.reduce((sum, year) => sum + year.totalRub, 0);
  return {
    ...model,
    gpuId,
    gpuName,
    platformId,
    platformName,
    tp,
    gpuCount: tp,
    tests,
    servers,
    capexRub,
    totalTcoRub,
    result: {
      memory: { weightsGb: 169.4, kvGb: 13.1, totalGb: 182.5, availableGb },
      performance: {
        ttftMs,
        tpotMs,
        achievedRps,
        speedLevel,
        throughput,
        targetRps: 10,
        usedTests: tests,
      },
      placement: {
        rpsCopies,
        sessionCopies,
        reserveCopies,
        totalCopies,
        cardsPerCopy: tp,
        totalCards,
        copiesPerServer,
        servers,
        serverPowerKw,
        serversPerRack: Math.floor(8 / serverPowerKw),
        racks,
        totalPowerKw: serverPowerKw * servers,
      },
      cost: {
        capexRub,
        electricityPerYearRub,
        warrantyPerYearRub,
        otherCostsPerYearRub: 0,
        horizonYears,
        totalTcoRub,
        costItems: [],
      },
      yearlyCosts,
    },
  };
}

const selected = candidate({
  gpuId: 5,
  gpuName: 'NVIDIA H200 SXM',
  platformId: 1,
  platformName: 'HGX, 8 карт SXM',
  tp: 2,
  totalCards: 22,
  servers: 3,
  racks: 3,
  copiesPerServer: 4,
  rpsCopies: 10,
  sessionCopies: 7,
  reserveCopies: 1,
  serverPowerKw: 7.8,
  availableGb: 253.8,
  ttftMs: 214,
  tpotMs: 24,
  achievedRps: 13,
  throughput: 6636,
  capexRub: 95_700_000,
  electricityPerYearRub: 3_040_000,
  speedLevel: 'adjusted',
  tests: [{ id: 2, name: 'Llama 3.3 70B на двух H200' }],
});

const demoCalculation: ResultState = {
  demo: true,
  formData: {
    model: '1',
    rps: '10',
    sessions: '100',
    request: '2000',
    response: '500',
    ttft_ms: '500',
    tpot_ms: '50',
  },
  calculationInput: {
    model,
    load: { inputTokens: 2000, outputTokens: 500, sessionsPerCopy: 16, targetRps: 10 },
    weightsPrecision: 'BF16',
    kvPrecision: 'BF16',
  },
  modelName: model.modelName,
  result: {
    id: 128,
    createdAt: '2026-11-14T12:40:00',
    settingsVersionNumber: 3,
    selected,
    result: selected.result,
    candidates: [
      selected,
      candidate({
        gpuId: 7,
        gpuName: 'MetaX C500',
        platformId: 3,
        platformName: 'MetaX, 8 карт',
        tp: 4,
        totalCards: 56,
        servers: 7,
        racks: 7,
        copiesPerServer: 2,
        rpsCopies: 13,
        sessionCopies: 7,
        reserveCopies: 1,
        serverPowerKw: 5,
        availableGb: 230.4,
        ttftMs: 378,
        tpotMs: 32,
        achievedRps: 12.6,
        throughput: 5280,
        capexRub: 98_700_000,
        electricityPerYearRub: 4_550_000,
        speedLevel: 'estimate',
      }),
      candidate({
        gpuId: 6,
        gpuName: 'NVIDIA H100 SXM',
        platformId: 1,
        platformName: 'HGX, 8 карт SXM',
        tp: 4,
        totalCards: 32,
        servers: 4,
        racks: 4,
        copiesPerServer: 2,
        rpsCopies: 7,
        sessionCopies: 7,
        reserveCopies: 1,
        serverPowerKw: 7.8,
        availableGb: 288,
        ttftMs: 107,
        tpotMs: 17,
        achievedRps: 12.8,
        throughput: 6588,
        capexRub: 121_200_000,
        electricityPerYearRub: 4_050_000,
        speedLevel: 'confirmed',
        tests: [{ id: 1, name: 'Llama 3.3 70B на четырёх H100' }],
      }),
    ],
    rejectedCandidates: [
      {
        gpuId: 8,
        gpuName: 'RTX 4090',
        platformId: 2,
        platformName: 'PCIe-сервер',
        reason: 'Недостаточно видеопамяти',
        code: 'MEMORY_NOT_FIT',
      },
      {
        gpuId: 9,
        gpuName: 'MI300X',
        platformName: 'HGX',
        reason: 'Платформа не поддерживает форм-фактор OAM',
        code: 'PLATFORM_NOT_FOUND',
      },
    ],
  },
};

export function createDemoCalculation(input: ResultInput): ResultState {
  return {
    ...input,
    demo: true,
    result: {
      ...demoCalculation.result,
      id: null,
      createdAt: new Date().toISOString(),
    },
  };
}

export default demoCalculation;
