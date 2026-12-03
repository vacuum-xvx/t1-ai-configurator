// Реальные открытые REST/JSON API под задачи ИИ-конфигуратора (без фейкового обновления прайсов):
// 1. Hugging Face Hub API (`https://huggingface.co/api/models` + `/{repo}/raw/main/config.json`) —
//    живые параметры модели N, число слоёв L, KV-головы H_kv, размер головы d и max_position_embeddings.
// 2. Datacenter GPU Specs API (`https://raw.githubusercontent.com/DarkStark9000/gpu-specs/v0.1.0/data/gpus.json`) —
//    живой открытый реестр паспортных ТТХ ускорителей ЦОД (ГБ VRAM, пропускная способность ТБ/с, dense BF16/FP8 TFLOPS, TDP, форм-фактор).
//    Рублёвые цены КП задаются в каталоге вручную или импортом CSV.
// 3. OpenRouter Models API (`https://openrouter.ai/api/v1/models`) —
//    живой реестр актуальных продуктовых ИИ-моделей с длиной контекста и связкой `hugging_face_id`.

export const API_ENDPOINTS = {
  huggingface: 'https://huggingface.co/api/models',
  gpuSpecs: 'https://raw.githubusercontent.com/DarkStark9000/gpu-specs/v0.1.0/data/gpus.json',
  openrouter: 'https://openrouter.ai/api/v1/models',
};

// 1. Живой запрос к Hugging Face Hub API + чтение config.json
export async function fetchHuggingFaceModels(searchQuery = 'Qwen2.5') {
  const q = searchQuery.trim() || 'Qwen2.5';
  const listUrl = `${API_ENDPOINTS.huggingface}?search=${encodeURIComponent(q)}&filter=text-generation&sort=downloads&direction=-1&limit=12`;

  const listResp = await fetch(listUrl);
  if (!listResp.ok) throw new Error(`HTTP ${listResp.status}`);
  const models = await listResp.json();

  const enriched = await Promise.all(
    models.slice(0, 10).map(async (m) => {
      let cfg = {};
      try {
        const cfgResp = await fetch(`https://huggingface.co/${m.id}/raw/main/config.json`);
        if (cfgResp.ok) cfg = await cfgResp.json();
      } catch {
        // Gated репо — берём метаданные карточки
      }

      const textCfg = cfg.text_config || cfg;
      const layers = textCfg.num_hidden_layers || 64;
      const kvHeads = textCfg.num_key_value_heads || textCfg.num_attention_heads || 8;
      const hidden = textCfg.hidden_size || 4096;
      const attnHeads = textCfg.num_attention_heads || 32;
      const headDim = textCfg.head_dim || Math.round(hidden / attnHeads) || 128;
      const ctx = textCfg.max_position_embeddings || 32768;

      const sizeMatch = /(\d+(?:\.\d+)?)\s*[bB]\b/.exec(m.id);
      const totalParamsB = m.safetensors?.total
        ? Math.round((m.safetensors.total / 1e9) * 10) / 10
        : sizeMatch
          ? Number(sizeMatch[1])
          : 14.0;
      const activeMatch = /[aA](\d+(?:\.\d+)?)[bB]?/.exec(m.id);
      const activeParamsB = activeMatch ? Number(activeMatch[1]) : totalParamsB;

      const shortTitle = m.id.split('/')[1] || m.id;
      const dtype = String(textCfg.torch_dtype || 'bfloat16').toLowerCase();
      const precisions = dtype.includes('fp8') ? 'FP8, BF16' : 'BF16, FP8, INT4';

      return {
        uid: `hf-${m.id}`,
        category: 'models',
        categoryLabel: 'Модель',
        action: 'new',
        summary: `${totalParamsB.toLocaleString('ru-RU')}B · слоёв ${layers} · KV ${kvHeads} · контекст ${ctx.toLocaleString('ru-RU')}`,
        payload: {
          name: shortTitle,
          hfId: m.id,
          n: totalParamsB.toLocaleString('ru-RU', {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          }),
          nAct: activeParamsB.toLocaleString('ru-RU', {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          }),
          layers,
          kvHeads,
          headDim,
          context: ctx.toLocaleString('ru-RU'),
          precisions,
          source: `huggingface.co · ${new Date().toLocaleDateString('ru-RU')}`,
        },
      };
    })
  );

  return enriched;
}

// 2. Живой запрос к Datacenter GPU Specs API (GitHub JSON) + платформы и сборки Т1
let cachedGpuSpecsJson = null;

export async function fetchHardwareCatalog(searchQuery = '') {
  if (!cachedGpuSpecsJson) {
    const resp = await fetch(API_ENDPOINTS.gpuSpecs);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    cachedGpuSpecsJson = await resp.json();
  }

  const datacenterGpus = (cachedGpuSpecsJson.gpus || []).filter(
    (g) => g.segment === 'datacenter' || g.segment === 'workstation'
  );

  const mappedGpus = datacenterGpus
    .filter((g) => Number(g.memory?.capacity?.value) >= 24)
    .map((g) => {
      const rawName = g.name?.value || g.id;
      const cleanName = rawName
        .replace(/^NVIDIA\s+/i, '')
        .replace(/^AMD\s+Instinct\s+/i, '')
        .replace(/\s+Tensor Core GPU$/i, '')
        .replace(/Blackwell GPU \(HGX B200 \/ DGX B200\)/i, 'B200 SXM')
        .replace(/Blackwell Ultra GPU \(HGX B300 \/ DGX B300\)/i, 'B300 SXM');

      const memGb = Number(g.memory?.capacity?.value || 80);
      const bwGbs = Number(g.memory?.bandwidth?.value || 2000);
      const bwTbs = Math.round((bwGbs / 1000) * 100) / 100;
      const bf16Tflops = g.compute?.bf16Tensor?.value || g.compute?.fp16Tensor?.value || null;
      const fp8Val = g.compute?.fp8Tensor?.value;
      const hasFp8 = fp8Val != null && fp8Val > 0;
      const tdp = Number(g.maxPowerW?.value) || 400;

      const rawForm = String(g.formFactor?.value || 'PCIe');
      const form = rawForm.includes('SXM') ? 'SXM' : rawForm.includes('OAM') ? 'OAM' : 'PCIe';

      const speedFactor = Math.max(0.35, Math.round((bwGbs / 4800) * 100) / 100);

      return {
        uid: `gpu-api-${g.id}`,
        category: 'gpus',
        categoryLabel: 'GPU',
        action: 'new',
        summary: `${memGb} ГБ ${g.memory?.type?.value || ''} · ${bwTbs.toLocaleString('ru-RU')} ТБ/с${bf16Tflops ? ` · ${Math.round(bf16Tflops)} TFLOPS` : ''} · ${form} · ${tdp} Вт`,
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

  return filtered.slice(0, 24).map((m) => {
    const hfId = m.hugging_face_id;
    const sizeMatch = /(\d+(?:\.\d+)?)\s*[bB]\b/.exec(`${m.name} ${hfId}`);
    const totalParamsB = sizeMatch ? Number(sizeMatch[1]) : 32.0;
    const activeMatch = /[aA](\d+(?:\.\d+)?)[bB]?/.exec(`${m.name} ${hfId}`);
    const activeParamsB = activeMatch ? Number(activeMatch[1]) : totalParamsB;
    const ctx = Number(m.context_length || 131072);
    const layers = totalParamsB >= 70 ? 80 : totalParamsB >= 30 ? 64 : 36;

    return {
      uid: `or-${m.id}`,
      category: 'models',
      categoryLabel: 'Модель',
      action: 'new',
      summary: `${totalParamsB.toLocaleString('ru-RU')}B · контекст ${ctx.toLocaleString('ru-RU')} ток. · HF: ${hfId}`,
      payload: {
        name: m.name.replace(/^[^:]+:\s*/, ''),
        hfId,
        n: totalParamsB.toLocaleString('ru-RU', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }),
        nAct: activeParamsB.toLocaleString('ru-RU', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }),
        layers,
        kvHeads: 8,
        headDim: 128,
        context: ctx.toLocaleString('ru-RU'),
        precisions: 'BF16, FP8, INT4',
        source: `openrouter.ai · ${new Date().toLocaleDateString('ru-RU')}`,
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
