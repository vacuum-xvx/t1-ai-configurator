export { cn } from 'cn';

const missingDisplayValue = /^(?:null|none|undefined|nan|n\/a|unknown|[-–—])$/i;

export function displayText(value: string | number | null | undefined): string | null {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null;
  const text = value?.trim();
  return text && !missingDisplayValue.test(text) ? text : null;
}
