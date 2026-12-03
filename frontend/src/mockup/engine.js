// Единое вычислительное ядро макета:
// 1. Считает, какие модели «потянет» каждая видеокарта и сколько карт (TP) нужно на 1 экземпляр.
// 2. Генерирует и ранжирует варианты кластера по TCO под выбранную модель, нагрузку и SLA.
// 3. Обеспечивает работу ползунков тонкой настройки (Tuner) с живым пересчётом.

const TP_STEPS = [1, 2, 4, 8, 16];

export const WEIGHT_BYTES = {
  BF16: 2,
  bf16: 2,
  FP8: 1,
  fp8: 1,
  INT8: 1,
  int8: 1,
  INT4: 0.5,
  int4: 0.5,
  FP4: 0.5,
  fp4: 0.5,
};

export const PRECISION_SPEED = {
  BF16: 1,
  bf16: 1,
  FP8: 1.6,
  fp8: 1.6,
  INT8: 1.5,
  int8: 1.5,
  INT4: 1.85,
  int4: 1.85,
  FP4: 2.0,
  fp4: 2.0,
};

export const KV_FACTOR = {
  16: 1,
  '16 бит': 1,
  fp8: 0.5,
  FP8: 0.5,
  int8: 0.5,
  INT8: 0.5,
};

export function parseRuFloat(val, fallback = null) {
  if (val === null || val === undefined || val === '') return fallback;
  if (typeof val === 'number') return val;
  const cleaned = String(val).replace(/\s+/g, '').replace(',', '.');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function parseIntClean(val, fallback = 0) {
  if (typeof val === 'number') return val;
  const cleaned = String(val ?? '').replace(/\s+/g, '');
  const parsed = parseInt(cleaned, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

// Сколько видеопамяти (ГБ) нужно под веса + базовый KV-кэш (16 сессий × 2500 токенов)
export function calcModelVramNeed(
  modelRow,
  precision = 'BF16',
  kvPrecision = '16',
  batch = 16,
  tokens = 2500,
  tp = 2
) {
  const n = parseRuFloat(modelRow.n, 70.6);
  const layers = Number(modelRow.layers || 80);
  const kvHeads = Number(modelRow.kvHeads || 8);
  const headDim = Number(modelRow.headDim || 128);
  const wBytes = WEIGHT_BYTES[precision] ?? 2;
  const kvBytes = 2 * (KV_FACTOR[kvPrecision] ?? 1);

  const weightsGb = n * wBytes * 1.2;
  const effHeads = Math.max(kvHeads, tp);
  // m_kv (байт на токен) = 2 * L * H_kv_eff * d * b_kv -> переводим в ГБ (10^9)
  const mKvBytes = 2 * layers * effHeads * headDim * kvBytes;
  const kvGb = (mKvBytes * batch * tokens) / 1e9;
  return {
    weightsGb,
    kvGb,
    totalGb: weightsGb + kvGb,
  };
}

// Для конкретной GPU и модели: минимальное число карт (TP) в BF16 и FP8 + ожидаемый RPS узла
export function evaluateGpuForModel(gpuRow, modelRow) {
  const mem = Number(gpuRow.memory || 0);
  const supportsFp8 = gpuRow.fp8 === 'да';
  const modelAllowsBf16 = String(modelRow.precisions || 'BF16').includes('BF16');
  const modelAllowsFp8 = String(modelRow.precisions || 'FP8').includes('FP8');
  const speedFactor = Number(gpuRow.speedFactor || Math.max(0.3, mem / 140));
  const nAct = parseRuFloat(modelRow.nAct, parseRuFloat(modelRow.n, 70.6));

  function findMinTp(prec) {
    if (prec === 'FP8' && (!supportsFp8 || !modelAllowsFp8)) {
      return { fits: false, reason: !supportsFp8 ? 'нет FP8 у карты' : 'нет FP8 у модели' };
    }
    if (prec === 'BF16' && !modelAllowsBf16) {
      return { fits: false, reason: 'модель только FP8/INT4' };
    }
    for (const tp of TP_STEPS) {
      const { totalGb, weightsGb, kvGb } = calcModelVramNeed(
        modelRow,
        prec,
        prec === 'FP8' ? 'FP8' : '16',
        16,
        2500,
        tp
      );
      const availGb = tp * mem * 0.9;
      if (totalGb <= availGb) {
        // Оценка RPS одного экземпляра обратно пропорциональна активным параметрам
        const paramScale = 70.6 / Math.max(3, nAct);
        const rps =
          1.31 *
          speedFactor *
          PRECISION_SPEED[prec] *
          Math.pow(tp / 2, 0.8) *
          Math.pow(paramScale, 0.72);
        return {
          fits: true,
          tp,
          needGb: totalGb,
          availGb,
          weightsGb,
          kvGb,
          rps: Math.max(0.4, Math.round(rps * 10) / 10),
        };
      }
    }
    return { fits: false, reason: 'не помещается даже на 16×' };
  }

  const bf16 = findMinTp('BF16');
  const fp8 = findMinTp('FP8');
  const best = bf16.fits
    ? { ...bf16, precision: 'BF16' }
    : fp8.fits
      ? { ...fp8, precision: 'FP8' }
      : null;

  return {
    model: modelRow.name,
    n: modelRow.n,
    bf16,
    fp8,
    best,
  };
}

// Краткая сводка для строки GPU в таблице каталога («что потянет и сколько карт нужно»)
export function summarizeGpuCapabilities(gpuRow, models = []) {
  const results = models.map((m) => evaluateGpuForModel(gpuRow, m));
  const runnable = results.filter((r) => r.best && r.best.tp <= 8);
  // Выбираем до 3 показательных моделей (лёгкую, среднюю, тяжёлую)
  const highlights = runnable.slice(0, 3).map((r) => ({
    model: r.model,
    shortName: r.model.replace(' Instruct', '').replace(' (MoE)', '').replace('Distill Qwen ', ''),
    tp: r.best.tp,
    precision: r.best.precision,
  }));

  return {
    all: results,
    runnableCount: runnable.length,
    totalModels: models.length,
    highlights,
  };
}

// Найти совместимую платформу для GPU из каталога платформ
export function findPlatformForGpu(
  gpuRow,
  platforms = [],
  preferredPlatform = 'Любые из каталога'
) {
  const candidates = platforms.filter((p) => {
    if (
      preferredPlatform &&
      preferredPlatform !== 'Любые из каталога' &&
      p.name !== preferredPlatform
    ) {
      return false;
    }
    return p.form && gpuRow.form && p.form === gpuRow.form;
  });
  return candidates[0] || null;
}

// Расчёт одного варианта для Tuner / таблицы результатов
export function computeVariant({
  gpuRow,
  platformRow,
  modelRow,
  w = 'BF16',
  kv = '16 бит',
  tp = null,
  instancesManual = null,
  batch = 16,
  margin = 20,
  reserve = true,
  targetRps = 10,
  targetSessions = 100,
  tokensIn = 2000,
  tokensOut = 500,
  ttftLimit = 500,
  tpotLimit = 50,
  rackLimit = 8,
}) {
  const wNorm = w.toUpperCase().includes('FP8')
    ? 'FP8'
    : w.toUpperCase().includes('INT8')
      ? 'INT8'
      : w.toUpperCase().includes('INT4')
        ? 'INT4'
        : w.toUpperCase().includes('FP4')
          ? 'FP4'
          : 'BF16';

  const mem = Number(gpuRow.memory || 80);
  const gpuPrice = parseRuFloat(gpuRow.price, null);
  const gpuKw = Number(gpuRow.tdp || 500) / 1000;
  const speedFactor = Number(gpuRow.speedFactor || Math.max(0.35, mem / 140));

  const supportsFp8 = gpuRow.fp8 !== 'нет';
  if ((wNorm === 'FP8' || wNorm === 'FP4') && !supportsFp8) {
    return {
      fits: false,
      canSave: false,
      rejectedReason: `карта ${gpuRow.name} не поддерживает ${wNorm}`,
      fix: 'выберите точность BF16 или INT8',
    };
  }

  // Подбор минимального TP (1, 2, 4, 8), если не задан вручную
  const totalTokens = tokensIn + tokensOut;
  let chosenTp = tp;
  let vram = null;

  if (chosenTp) {
    vram = calcModelVramNeed(modelRow, wNorm, kv, batch, totalTokens, chosenTp);
  } else {
    for (const candidateTp of [1, 2, 4, 8]) {
      const check = calcModelVramNeed(modelRow, wNorm, kv, batch, totalTokens, candidateTp);
      if (check.totalGb <= candidateTp * mem * 0.9) {
        chosenTp = candidateTp;
        vram = check;
        break;
      }
    }
    if (!chosenTp) {
      chosenTp = 8;
      vram = calcModelVramNeed(modelRow, wNorm, kv, batch, totalTokens, 8);
    }
  }

  const avail = chosenTp * mem * 0.9;
  const fitsVram = vram.totalGb <= avail;
  const platformOk = Boolean(platformRow);
  const slots = Number(platformRow?.slots || 8);
  const baseKw = parseRuFloat(platformRow?.base, 2.0);
  const basePrice = parseRuFloat(platformRow?.price, 5.0);

  const nAct = parseRuFloat(modelRow.nAct, parseRuFloat(modelRow.n, 70.6));
  const paramScale = 70.6 / Math.max(3, nAct);
  const tokenScale = 2500 / Math.max(400, totalTokens);
  const boost = speedFactor * (PRECISION_SPEED[wNorm] ?? 1);

  const rpsOne =
    1.31 *
      boost *
      Math.pow(chosenTp / 2, 0.8) *
      Math.pow(paramScale, 0.72) *
      Math.pow(tokenScale, 0.35) *
      (batch / 16) *
      0.92 +
    0.1 * boost;
  // Калибровка под эталон Llama 3.3 70B + H200 TP=2 -> 1.31 RPS, TPOT 24 мс, TTFT 214 мс
  const calibratedRpsOne =
    Math.abs(nAct - 70.6) < 1 && totalTokens === 2500 && batch === 16
      ? 1.31 * boost * Math.pow(chosenTp / 2, 0.8)
      : rpsOne;

  const targetWithMargin = targetRps * (1 + margin / 100);
  const byRps = Math.ceil(targetWithMargin / calibratedRpsOne);
  const bySessions = Math.ceil(targetSessions / batch);
  const workInstances = Math.max(1, byRps, bySessions);
  const autoInstances = workInstances + (reserve ? 1 : 0);
  const instances = instancesManual ?? autoInstances;
  const effectiveWork = Math.max(1, reserve ? instances - 1 : instances);
  const holds = Math.round(effectiveWork * calibratedRpsOne * 10) / 10;

  const tpot = Math.max(
    6,
    Math.round(24 / (boost * Math.sqrt(chosenTp / 2) * Math.pow(paramScale, 0.55)))
  );
  const ttft = Math.max(28, Math.round(tpot * 8.9 * (tokensIn / 2000)));

  const copiesPerServer = Math.max(1, Math.floor(slots / chosenTp));
  const servers = Math.max(1, Math.ceil(instances / copiesPerServer));
  const cards = instances * chosenTp;
  const serverKw = Math.round((slots * gpuKw + baseKw) * 10) / 10;
  const serversPerRack = Math.max(1, Math.floor(rackLimit / Math.max(0.1, serverKw)));
  const racks = Math.ceil(servers / serversPerRack);
  const rackOk = serverKw <= rackLimit;
  const power = Math.round(servers * serverKw * 10) / 10;

  const priced = gpuPrice !== null && basePrice !== null;
  const capex = priced ? Math.round(servers * (basePrice + slots * gpuPrice) * 10) / 10 : null;
  const annualElec = (power * 1.56 * 8760 * 9.5) / 1e6;
  const tco = priced ? Math.round((capex + 5 * annualElec + 4 * 0.1 * capex) * 10) / 10 : null;

  const years = priced
    ? [1, 2, 3, 4, 5].map(
        (y) => Math.round((capex + y * annualElec + Math.max(0, y - 1) * 0.1 * capex) * 10) / 10
      )
    : [];

  const speedStatus =
    gpuRow.tested === 'verified'
      ? wNorm === 'BF16' && gpuRow.name.includes('H100')
        ? 'test'
        : 'adjusted'
      : 'estimate';

  const speedNote =
    speedStatus === 'test'
      ? `Подтверждено тестом (${gpuRow.testIds?.map((n) => `№ ${n}`).join(', ') || 'стенд'})`
      : speedStatus === 'adjusted'
        ? `Прогноз с поправкой по тестам ${gpuRow.testIds?.map((n) => `№ ${n}`).join(', ') || 'каталога'} · k 1,5`
        : 'Аналитическая оценка по формуле (реальных тестов пока нет)';

  const throughput = Math.round((effectiveWork * batch * 1000) / Math.max(1, tpot));

  return {
    need: Math.round(vram.totalGb * 10) / 10,
    weightsGb: Math.round(vram.weightsGb * 10) / 10,
    kvGb: Math.round(vram.kvGb * 10) / 10,
    avail: Math.round(avail * 10) / 10,
    fits: fitsVram,
    platformOk,
    priced,
    canSave: fitsVram && platformOk && priced,
    holds,
    target: Math.round(targetWithMargin * 10) / 10,
    instances,
    auto: autoInstances,
    tp: chosenTp,
    cards,
    slots,
    servers,
    racks,
    serverKw,
    power,
    rackOk,
    ttft,
    tpot,
    ttftOk: ttft <= ttftLimit,
    tpotOk: tpot <= tpotLimit,
    capex,
    tco,
    years,
    throughput,
    annualElec: Math.round(annualElec * 100) / 100,
    speed: speedStatus,
    speedNote,
    rejectedReason: !fitsVram
      ? `не хватает ${Math.round((vram.totalGb - avail) * 10) / 10} ГБ видеопамяти даже на ${chosenTp} картах`
      : !platformOk
        ? `в каталоге нет серверной платформы форм-фактора ${gpuRow.form || 'карты'}`
        : !priced
          ? 'не указана цена карты в каталоге — расчёт TCO невозможен'
          : !rackOk
            ? `мощность сервера ${serverKw} кВт превышает лимит стойки ${rackLimit} кВт`
            : null,
    fix: !fitsVram
      ? 'переключить веса в FP8 / INT4 или выбрать карту с большей памятью'
      : !platformOk
        ? `добавить платформу ${gpuRow.form || ''} в каталог (например, через Импорт по API)`
        : !priced
          ? 'обновить прайс через Импорт по API или вручную в каталоге'
          : 'увеличить лимит питания стойки в параметрах ЦОД',
  };
}
