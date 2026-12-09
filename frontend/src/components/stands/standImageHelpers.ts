import type { StandEngineImage } from '@/api-types';

export function resolveImageSelection(
  imageChoice: string,
  customImageRef: string
): { engineImageId: number | null; engineImageRef: string | null } {
  if (imageChoice === 'custom') {
    return {
      engineImageId: null,
      engineImageRef: customImageRef.trim() || null,
    };
  }
  if (imageChoice.startsWith('img:')) {
    const id = Number(imageChoice.slice(4));
    return {
      engineImageId: Number.isInteger(id) && id > 0 ? id : null,
      engineImageRef: null,
    };
  }
  return { engineImageId: null, engineImageRef: null };
}

export function initialImageChoice(
  engineImageId?: number | null,
  engineImageRef?: string | null
): { imageChoice: string; customImageRef: string } {
  if (engineImageId != null) {
    return { imageChoice: `img:${engineImageId}`, customImageRef: engineImageRef ?? '' };
  }
  if (engineImageRef?.trim()) {
    return { imageChoice: 'custom', customImageRef: engineImageRef };
  }
  return { imageChoice: 'none', customImageRef: '' };
}

/** Семейство ускорителя: под него собирают образы движков. */
export type AcceleratorFamily = 'nvidia' | 'amd' | 'metax' | 'intel';

export function gpuFamily(gpuName: string | null | undefined): AcceleratorFamily | null {
  const name = (gpuName ?? '').toLowerCase();
  if (!name) return null;
  if (/metax|\bc5[05]0\b|\bn260\b/.test(name)) return 'metax';
  if (/\bamd\b|instinct|\bmi\d{3}|radeon/.test(name)) return 'amd';
  if (/intel|gaudi|\barc\b|\bmax\s?1[15]50\b/.test(name)) return 'intel';
  if (
    /nvidia|geforce|\brtx\b|tesla|quadro|\b[abhlv]\d{2,3}\b|\bgh200\b|\bgb\d{3}\b|\bb200\b/.test(
      name
    )
  ) {
    return 'nvidia';
  }
  return null;
}

/** Под какое семейство собран образ – по имени, тегу и полю «Под какие GPU». */
export function imageFamily(image: StandEngineImage): AcceleratorFamily | null {
  const text = `${image.name} ${image.tag} ${image.arch ?? ''}`.toLowerCase();
  if (/metax|maca/.test(text)) return 'metax';
  if (/rocm|\bamd\b/.test(text)) return 'amd';
  if (/gaudi|habana|\bintel\b|\bxpu\b/.test(text)) return 'intel';
  if (/cuda|nvidia/.test(text)) return 'nvidia';
  // Официальные образы vLLM и SGLang без пометок собраны под CUDA
  if (/^(vllm\/vllm-openai|lmsysorg\/sglang)$/.test(image.name.toLowerCase())) return 'nvidia';
  return null;
}

/**
 * Образ по умолчанию под выбранную карту: тот же тип (GPU или симулятор), собран под это
 * семейство ускорителей, при прочих равных – vLLM. Образ под чужое семейство не предлагаем:
 * CUDA-образ на MetaX не заведётся.
 */
export function pickDefaultImage(
  images: StandEngineImage[],
  options: { isSimulator: boolean; gpuName?: string | null }
): StandEngineImage | null {
  const wantedKind = options.isSimulator ? 'SIMULATOR' : 'GPU';
  const family = options.isSimulator ? null : gpuFamily(options.gpuName);
  let best: { image: StandEngineImage; score: number } | null = null;
  for (const image of images) {
    if (image.kind === 'AGENT') continue;
    const imageFam = imageFamily(image);
    if (family && imageFam && imageFam !== family) continue;
    let score = 0;
    if (image.kind === wantedKind) score += 4;
    if (family && imageFam === family) score += 8;
    // Карта неизвестна – безопаснее всего CUDA, самый частый случай
    if (!family && imageFam === 'nvidia') score += 2;
    if (/vllm/i.test(image.name)) score += 1;
    if (!best || score > best.score) best = { image, score };
  }
  return best?.image ?? null;
}
