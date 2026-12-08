// Открытые API для пополнения каталога. Каждый источник пополняет свой раздел:
//   GPU            ← gpu-specs (github.com/DarkStark9000/gpu-specs): паспорта ускорителей, у каждого значения –
//                    ссылка на документ производителя и цитата. Где в даташите пусто – «TBD», показываем «нет данных».
//   Модели         ← Hugging Face Hub (/api/models + config.json): слои, KV-головы, размер головы, контекст.
//                    OpenRouter – только список популярных моделей; архитектуру всё равно берём из config.json на HF.
//   Тесты скорости ← MLCommons, официальные результаты MLPerf Inference v5.1 (summary_results.json):
//                    токены/с системы при порогах TTFT/TPOT p99 из правил MLPerf.
//   Свой источник  ← любой JSON по ссылке (массив объектов с полями каталога).
// Значения, которых нет в источнике, НЕ подставляем: оставляем null и помечаем позицию как неполную.
export const API_ENDPOINTS = {
  huggingface: 'https://huggingface.co/api/models',
  gpuSpecs: 'https://raw.githubusercontent.com/DarkStark9000/gpu-specs/v0.1.0/data/gpus.json',
  openrouter: 'https://openrouter.ai/api/v1/models',
  mlperf:
    'https://raw.githubusercontent.com/mlcommons/inference_results_v5.1/main/summary_results.json',
};

const numOrNull = (v) => {
  const n = Number(v);
  return v == null || v === '' || Number.isNaN(n) ? null : n;
};
const ru = (n, d = 0) =>
  n == null ? 'нет данных' : n.toLocaleString('ru-RU', { maximumFractionDigits: d });

// Чтение config.json с HF (общий для Hugging Face и OpenRouter). Закрытые репозитории (Llama, Gemma) отдают 401.
async function readHfConfig(repoId) {
  try {
    const r = await fetch(`https://huggingface.co/${repoId}/raw/main/config.json`);
    if (r.status === 401 || r.status === 403) return { gated: true };
    if (!r.ok) return {};
    return await r.json();
  } catch {
    return {};
  }
}

function modelFromConfig({ repoId, name, cfg, totalParamsB, contextFallback, sourceLabel }) {
  const t = cfg.text_config || cfg;
  const layers = numOrNull(t.num_hidden_layers);
  const attnHeads = numOrNull(t.num_attention_heads);
  const kvHeads = numOrNull(t.num_key_value_heads) ?? attnHeads;
  const hidden = numOrNull(t.hidden_size);
  const headDim =
    numOrNull(t.head_dim) ?? (hidden && attnHeads ? Math.round(hidden / attnHeads) : null);
  const ctx = numOrNull(t.max_position_embeddings) ?? numOrNull(contextFallback);
  const sizeMatch = /(\d+(?:\.\d+)?)\s*[bB]\b/.exec(repoId);
  const total = totalParamsB ?? (sizeMatch ? Number(sizeMatch[1]) : null);
  // Активные параметры MoE пишутся как «-A3B» / «-A22B»; «llama3» сюда не попадает
  const activeMatch = /-A(\d+(?:\.\d+)?)B\b/i.exec(repoId);
  const active = activeMatch ? Number(activeMatch[1]) : total;
  const missing = [
    total == null && 'параметры',
    layers == null && 'слои',
    kvHeads == null && 'KV-головы',
    headDim == null && 'размер головы',
    ctx == null && 'контекст',
  ].filter(Boolean);
  const fmtB = (v) =>
    v == null
      ? null
      : v.toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return {
    uid: `hf-${repoId}`,
    category: 'models',
    categoryLabel: 'Модель',
    action: 'new',
    missing,
    gated: Boolean(cfg.gated),
    origin: `https://huggingface.co/${repoId}`,
    summary: [
      total != null
        ? `${ru(total, 1)}B${active !== total && active != null ? ` (акт. ${ru(active, 1)}B)` : ''}`
        : 'размер: нет данных',
      `слоёв ${ru(layers)}`,
      `KV ${ru(kvHeads)}`,
      `контекст ${ru(ctx)}`,
    ].join(' · '),
    payload: {
      name,
      hfId: repoId,
      n: fmtB(total),
      nAct: fmtB(active),
      layers,
      kvHeads,
      headDim,
      context: ctx != null ? ctx.toLocaleString('ru-RU') : null,
      precisions: String(t.torch_dtype || '')
        .toLowerCase()
        .includes('fp8')
        ? 'FP8, BF16'
        : 'BF16, FP8, INT4',
      source: `${sourceLabel} · ${new Date().toLocaleDateString('ru-RU')}`,
    },
  };
}

// Модели ← Hugging Face Hub
export async function fetchHuggingFaceModels(searchQuery = 'Qwen2.5') {
  const q = searchQuery.trim() || 'Qwen2.5';
  const listUrl = `${API_ENDPOINTS.huggingface}?search=${encodeURIComponent(q)}&filter=text-generation&sort=downloads&direction=-1&limit=10`;
  const listResp = await fetch(listUrl);
  if (!listResp.ok) throw new Error(`HTTP ${listResp.status}`);
  // GGUF (llama.cpp) и MLX (Apple) vLLM на стенде не обслуживает – такие репозитории не показываем
  const models = (await listResp.json()).filter((m) => !/gguf|mlx/i.test(m.id));
  return Promise.all(
    models.map(async (m) => {
      const cfg = await readHfConfig(m.id);
      return modelFromConfig({
        repoId: m.id,
        name: m.id.split('/')[1] || m.id,
        cfg,
        totalParamsB: m.safetensors?.total
          ? Math.round((m.safetensors.total / 1e9) * 10) / 10
          : null,
        sourceLabel: 'huggingface.co',
      });
    })
  );
}

// 2. Живой запрос к Datacenter GPU Specs API (GitHub JSON) + платформы и сборки Т1
let cachedGpuSpecsJson = null;

// Импорт каталога – серверные и рабочие станции от 24 ГБ (по умолчанию).
// Мастер стенда – ещё и настольные GeForce (RTX 4090/5090 на тестах) без порога памяти; ноутбучные – никогда.
export async function fetchHardwareCatalog(
  searchQuery = '',
  { segments = ['datacenter', 'workstation'], minMemoryGb = 24 } = {}
) {
  if (!cachedGpuSpecsJson) {
    const resp = await fetch(API_ENDPOINTS.gpuSpecs);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    cachedGpuSpecsJson = await resp.json();
  }

  const datacenterGpus = (cachedGpuSpecsJson.gpus || []).filter((g) =>
    segments.includes(g.segment)
  );

  const mappedGpus = datacenterGpus
    .filter(
      (g) =>
        numOrNull(g.memory?.capacity?.value) == null ||
        Number(g.memory.capacity.value) >= minMemoryGb
    )
    .map((g) => {
      const rawName = g.name?.value || g.id;
      const cleanName = rawName
        .replace(/^NVIDIA\s+/i, '')
        .replace(/^GeForce\s+/i, '')
        .replace(/^AMD\s+Instinct\s+/i, '')
        .replace(/\s+Tensor Core GPU$/i, '')
        .replace(/Blackwell GPU \(HGX B200 \/ DGX B200\)/i, 'B200 SXM')
        .replace(/Blackwell Ultra GPU \(HGX B300 \/ DGX B300\)/i, 'B300 SXM');

      // «TBD» в источнике = в даташите нет значения → null, ничего не придумываем
      const memGb = numOrNull(g.memory?.capacity?.value);
      const bwGbs = numOrNull(g.memory?.bandwidth?.value);
      const bwTbs = bwGbs != null ? Math.round((bwGbs / 1000) * 100) / 100 : null;
      const bf16Tflops =
        numOrNull(g.compute?.bf16Tensor?.value) ?? numOrNull(g.compute?.fp16Tensor?.value);
      const fp8Val = numOrNull(g.compute?.fp8Tensor?.value);
      const hasFp8 = fp8Val != null && fp8Val > 0;
      const tdp = numOrNull(g.maxPowerW?.value);
      const memType =
        g.memory?.type?.value && g.memory.type.value !== 'TBD' ? g.memory.type.value : '';
      const missing = [
        memGb == null && 'память',
        bwGbs == null && 'пропускная способность',
        bf16Tflops == null && 'TFLOPS',
        tdp == null && 'TDP',
      ].filter(Boolean);
      const evidence = [
        g.memory?.capacity?.quote && `Память: «${g.memory.capacity.quote}»`,
        g.memory?.bandwidth?.quote && `ПСП: «${g.memory.bandwidth.quote}»`,
        g.compute?.bf16Tensor?.quote &&
          `BF16: «${g.compute.bf16Tensor.quote}»${g.compute.bf16Tensor.derivedFromSparse ? ' (÷2 от значения со sparsity)' : ''}`,
      ].filter(Boolean);

      const rawForm = String(g.formFactor?.value || 'PCIe');
      const form = rawForm.includes('SXM') ? 'SXM' : rawForm.includes('OAM') ? 'OAM' : 'PCIe';

      const speedFactor =
        bwGbs != null ? Math.max(0.35, Math.round((bwGbs / 4800) * 100) / 100) : null;

      return {
        uid: `gpu-api-${g.id}`,
        category: 'gpus',
        categoryLabel: 'GPU',
        action: 'new',
        missing,
        evidence,
        summary: [
          memGb != null ? `${memGb} ГБ${memType ? ` ${memType}` : ''}` : 'память: нет данных',
          bwTbs != null ? `${bwTbs.toLocaleString('ru-RU')} ТБ/с` : 'ПСП: нет данных',
          bf16Tflops != null ? `${Math.round(bf16Tflops)} TFLOPS BF16` : 'TFLOPS: нет данных',
          form,
          tdp != null ? `${tdp} Вт` : 'TDP: нет данных',
        ].join(' · '),
        payload: {
          name: cleanName,
          vendor: g.vendor || 'NVIDIA',
          memory: memGb,
          fp8: hasFp8 ? 'да' : 'нет',
          form,
          tdp,
          price: null,
          speedFactor,
          tested: 'none',
          source: `gpu-specs API · ${cachedGpuSpecsJson.generated || '2026'}`,
        },
      };
    });

  const q = searchQuery.trim().toLowerCase();
  if (!q) return mappedGpus;
  return mappedGpus.filter(
    (item) => item.payload.name.toLowerCase().includes(q) || item.summary.toLowerCase().includes(q)
  );
}

// 3. Живой запрос к OpenRouter Models API (`https://openrouter.ai/api/v1/models`)
let cachedOpenRouterJson = null;

export async function fetchOpenRouterModels(searchQuery = '') {
  if (!cachedOpenRouterJson) {
    const resp = await fetch(API_ENDPOINTS.openrouter);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    cachedOpenRouterJson = await resp.json();
  }

  const allModels = (cachedOpenRouterJson.data || []).filter((m) => m.hugging_face_id);
  const q = searchQuery.trim().toLowerCase();
  const filtered = q
    ? allModels.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.id.toLowerCase().includes(q) ||
          String(m.hugging_face_id || '')
            .toLowerCase()
            .includes(q)
      )
    : allModels;

  // OpenRouter не знает архитектуру модели – читаем config.json с Hugging Face по hugging_face_id
  return Promise.all(
    filtered.slice(0, 10).map(async (m) => {
      const cfg = await readHfConfig(m.hugging_face_id);
      const item = modelFromConfig({
        repoId: m.hugging_face_id,
        name: m.name.replace(/^[^:]+:\s*/, ''),
        cfg,
        totalParamsB: null,
        contextFallback: m.context_length,
        sourceLabel: 'openrouter.ai + huggingface.co',
      });
      return { ...item, uid: `or-${m.id}` };
    })
  );
}

// Тесты скорости ← MLPerf Inference v5.1 (официальные результаты MLCommons)
// Пороги p99 из правил MLPerf (inference_rules.adoc, п. 4.1.1, loadgen/mlperf.conf)
const MLPERF_LIMITS = {
  'llama2-70b-99': { name: 'Llama 2 70B', Server: [2000, 200], Interactive: [450, 40] },
  'llama3.1-8b': { name: 'Llama 3.1 8B', Server: [2000, 100], Interactive: [500, 30] },
  'llama3.1-405b': { name: 'Llama 3.1 405B', Server: [6000, 175], Interactive: [4500, 80] },
  'deepseek-r1': { name: 'DeepSeek-R1', Server: [2000, 80], Interactive: [1500, 15] },
  'mixtral-8x7b': { name: 'Mixtral 8x7B', Server: [2000, 200] },
};
let cachedMlperf = null;

function shortAccelerator(acc = '') {
  return acc
    .replace(/^NVIDIA\s+/i, '')
    .replace(/^AMD\s+Instinct\s+/i, '')
    .replace(/\s+Tensor Core GPU/i, '')
    .replace(/-?(\d+)\s*GB.*$/i, ' $1 ГБ')
    .trim();
}

export async function fetchMlperfResults(searchQuery = '') {
  if (!cachedMlperf) {
    const r = await fetch(API_ENDPOINTS.mlperf);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    cachedMlperf = await r.json();
  }
  const q = searchQuery.trim().toLowerCase();
  return cachedMlperf
    .filter(
      (x) =>
        x.Suite === 'datacenter' &&
        x.Category === 'closed' &&
        x.Availability === 'available' &&
        MLPERF_LIMITS[x.Model] &&
        MLPERF_LIMITS[x.Model][x.Scenario] &&
        x.Performance_Units === 'Tokens/s'
    )
    .filter(
      (x) =>
        !q || `${x.Model} ${x.Accelerator} ${x.Submitter} ${x.System}`.toLowerCase().includes(q)
    )
    .map((x) => {
      const lim = MLPERF_LIMITS[x.Model];
      const [ttft, tpot] = lim[x.Scenario];
      const cards = (Number(x['a#']) || 0) * (Number(x.Nodes) || 1);
      const gpu = `${cards} ${cards === 1 ? 'карта' : cards < 5 ? 'карты' : 'карт'} ${shortAccelerator(x.Accelerator)}`;
      const tps = Math.round(x.Performance_Result);
      return {
        uid: `mlperf-${x.ID}-${x.Model}-${x.Scenario}`,
        category: 'tests',
        categoryLabel: 'Тест',
        action: 'new',
        missing: [],
        origin: x.Details,
        evidence: [`${x.Submitter} · ${x.System}`, `ПО: ${x.Software}`],
        summary: `${tps.toLocaleString('ru-RU')} ток/с на систему · TTFT ≤ ${ttft} мс, TPOT ≤ ${tpot} мс (p99) · ${String(x.weight_data_types || '').toUpperCase()} · ${x.System}`,
        payload: {
          name: `${lim.name} · ${x.Scenario} · ${gpu} · ${x.Submitter}`,
          model: lim.name,
          gpu,
          tp: cards,
          runtime: String(x.Software || '')
            .split(',')[0]
            .slice(0, 32),
          precision: String(x.weight_data_types || '').toUpperCase() || 'нет данных',
          tokens: 'датасет MLPerf',
          s: '–',
          ttft: `≤ ${ttft}`,
          tpot: `≤ ${tpot}`,
          throughput: tps,
          rps: null,
          source: 'open',
          date: 'MLPerf v5.1',
          origin: x.Details,
        },
      };
    });
}

// Свой источник ← любой JSON: массив объектов или { data | items | results: [...] }
export async function fetchCustomJson(url, category) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const json = await r.json();
  const list = Array.isArray(json)
    ? json
    : json.data || json.items || json.results || json.gpus || json.models || [];
  if (!Array.isArray(list)) throw new Error('В ответе нет массива объектов');
  const required = category === 'gpus' ? ['name', 'memory'] : ['name', 'layers', 'kvHeads'];
  return list.slice(0, 200).map((row, i) => {
    const name = row.name || row.id || row.title || `запись ${i + 1}`;
    const missing = required.filter((f) => row[f] == null || row[f] === '');
    return {
      uid: `custom-${i}-${name}`,
      category,
      categoryLabel: category === 'gpus' ? 'GPU' : 'Модель',
      action: 'new',
      missing,
      origin: url,
      summary: Object.entries(row)
        .filter(([k, v]) => k !== 'name' && (typeof v === 'number' || typeof v === 'string'))
        .slice(0, 5)
        .map(([k, v]) => `${k}: ${v}`)
        .join(' · '),
      payload: {
        ...row,
        name: String(name),
        source: `${new URL(url).host} · ${new Date().toLocaleDateString('ru-RU')}`,
      },
    };
  });
}

export const HF_FALLBACK_ITEMS = [
  {
    uid: 'hf-fallback-qwen3-235b',
    category: 'models',
    categoryLabel: 'Модель',
    action: 'new',
    summary: '235,1B (акт. 22B) · слоёв 94 · KV 4 · контекст 131 072',
    payload: {
      name: 'Qwen3-235B-A22B',
      hfId: 'Qwen/Qwen3-235B-A22B',
      n: '235,1',
      nAct: '22,0',
      layers: 94,
      kvHeads: 4,
      headDim: 128,
      context: '131 072',
      precisions: 'BF16, FP8, INT4',
      source: 'huggingface.co · кэш',
    },
  },
  {
    uid: 'hf-fallback-openai-oss',
    category: 'models',
    categoryLabel: 'Модель',
    action: 'new',
    summary: '120,0B (акт. 5,1B) · слоёв 36 · KV 8 · контекст 131 072',
    payload: {
      name: 'OpenAI gpt-oss-120b',
      hfId: 'openai/gpt-oss-120b',
      n: '120,0',
      nAct: '5,1',
      layers: 36,
      kvHeads: 8,
      headDim: 128,
      context: '131 072',
      precisions: 'FP8, BF16, INT4',
      source: 'huggingface.co · кэш',
    },
  },
];

export const HARDWARE_FALLBACK_ITEMS = [
  {
    uid: 'hw-fallback-b200',
    category: 'gpus',
    categoryLabel: 'GPU',
    action: 'new',
    summary: '180 ГБ HBM3e · 8,0 ТБ/с · FP8/FP4 · SXM · 1 000 Вт · 5,85 млн ₽',
    payload: {
      name: 'B200 SXM',
      vendor: 'NVIDIA',
      memory: 180,
      fp8: 'да',
      form: 'SXM',
      tdp: 1000,
      price: '5,85',
      speedFactor: 1.85,
      tested: 'verified',
      testIds: [1],
      source: 'Sky-Space / MinerWorld · 15.11.2026',
    },
  },
  {
    uid: 'hw-fallback-h100-pcie',
    category: 'gpus',
    categoryLabel: 'GPU',
    action: 'new',
    summary: '80 ГБ HBM2e · 2,0 ТБ/с · FP8 · PCIe · 350 Вт · 1,92 млн ₽',
    payload: {
      name: 'H100 PCIe',
      vendor: 'NVIDIA',
      memory: 80,
      fp8: 'да',
      form: 'PCIe',
      tdp: 350,
      price: '1,92',
      speedFactor: 0.68,
      tested: 'verified',
      testIds: [1, 3],
      source: 'ServerMall / CashesGreen · 15.11.2026',
    },
  },
];
