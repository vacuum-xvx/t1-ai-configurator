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
