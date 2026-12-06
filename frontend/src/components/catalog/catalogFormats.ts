export const cacheFormats = ['FP16', 'BF16', 'FP8', 'INT8', 'FP4'];
export const weightFormats = [...cacheFormats, 'NVFP4', 'INT4'];
export const gpuFormats = ['FP32', ...weightFormats];
