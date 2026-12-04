// Константы и чистые утилиты раздела «Стенды»
export const INSTALLER_API = 'http://127.0.0.1:8787';

export const AGENT_IMAGE_REF =
  'it-camp.innoca.local:5050/ai-configurator-t1/ai-configurator/stand-agent:9f3c2ab';

export const ARCH_OPTIONS = [
  'NVIDIA H200 / H100 / A100',
  'NVIDIA L40S / RTX 4090 / RTX 5090',
  'MetaX C500 / C550 64 ГБ',
  'Huawei Ascend 910B',
  'AMD Instinct MI300X',
  'CPU · x86_64 (без GPU)',
];

export const BENCH_MODEL_CATALOG = [
  { id: 'Qwen/Qwen2.5-72B-Instruct-AWQ', vram: 44, quant: 'awq', tag: '72B · AWQ (~44 ГБ)' },
  { id: 'Qwen/Qwen2.5-32B-Instruct-AWQ', vram: 20, quant: 'awq', tag: '32B · AWQ (~20 ГБ)' },
  {
    id: 'deepseek-ai/DeepSeek-R1-Distill-Qwen-32B',
    vram: 64,
    quant: 'bf16',
    tag: '32B · BF16 (~64 ГБ)',
  },
  { id: 'Qwen/Qwen2.5-14B-Instruct', vram: 28, quant: 'fp8', tag: '14B · FP8 (~16 ГБ)' },
  { id: 'Qwen/Qwen2.5-14B-Instruct-AWQ', vram: 10, quant: 'awq', tag: '14B · AWQ (~10 ГБ)' },
  {
    id: 'deepseek-ai/DeepSeek-R1-Distill-Llama-8B',
    vram: 16,
    quant: 'fp8',
    tag: '8B · FP8 (~10 ГБ)',
  },
  { id: 'unsloth/Llama-3.1-8B-Instruct', vram: 16, quant: 'fp8', tag: '8B · FP8 (~10 ГБ)' },
  { id: 'Qwen/Qwen2.5-7B-Instruct', vram: 15, quant: 'bf16', tag: '7B · BF16 (~15 ГБ)' },
  { id: 'Qwen/Qwen2.5-7B-Instruct-AWQ', vram: 6, quant: 'awq', tag: '7B · AWQ (~6 ГБ)' },
];

export function shortTag(tag = '') {
  return tag.split('-')[0];
}

export function createStandIdentity() {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const standId = `stand-${suffix}`;
  return {
    standId,
    agentId: `agent-${standId}`,
    token: `stnd_t1_${Math.random().toString(16).slice(2, 14)}`,
  };
}

export function parseLogEntry(raw = '') {
  const m = /^(\d{2}:\d{2}:\d{2})\s+([\s\S]+)$/.exec(raw.trim());
  const time = m ? m[1] : '—';
  const body = m ? m[2] : raw;
  const low = body.toLowerCase();
  let tone = 'info';
  if (
    low.includes('sigterm') ||
    low.includes('останов') ||
    low.includes('401') ||
    low.includes('409') ||
    low.includes('ошиб')
  ) {
    tone = 'warn';
  } else if (
    low.includes('200') ||
    low.includes('ready') ||
    low.includes('succeeded') ||
    low.includes(' ok') ||
    low.includes('подключился') ||
    low.includes('готов к')
  ) {
    tone = 'ok';
  }
  return { time, body, tone };
}

export function plural(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

export function standEnginesOf(stand) {
  return stand.engines?.length > 0
    ? stand.engines
    : [{ fullImage: stand.engineImage, short: stand.engineShort }];
}
