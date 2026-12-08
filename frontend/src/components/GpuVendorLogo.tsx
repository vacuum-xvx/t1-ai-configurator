// Логотип производителя ускорителя (SVG из @lobehub/icons, как в мокапе).
import { Icon } from '@iconify/react';
import amd from '@/assets/model-logos/amd-color.svg';
import huawei from '@/assets/model-logos/huawei-color.svg';
import nvidia from '@/assets/model-logos/nvidia-color.svg';

function resolveVendor(text: string): string | null {
  const s = text.toLowerCase();
  if (/huawei|ascend|atlas/.test(s)) return huawei;
  if (/\bamd\b|instinct|\bmi\d{3}|radeon|rocm/.test(s)) return amd;
  if (
    /nvidia|geforce|\brtx\b|tesla|quadro|\b[abhlt]\d{1,3}\b|\bb[23]00\b|\bgb[23]00\b|\bgh200\b|\bl40/.test(
      s
    )
  )
    return nvidia;
  return null;
}

export default function GpuVendorLogo({ name, size = 20 }: { name: string; size?: number }) {
  const logo = resolveVendor(name);
  const inner = Math.round(size * 0.72);
  return (
    <span
      style={{ width: size, height: size }}
      className="inline-grid shrink-0 place-items-center rounded-md border border-border/70 bg-background select-none"
    >
      {logo ? (
        <img src={logo} alt="" style={{ width: inner, height: inner }} className="object-contain" />
      ) : (
        <Icon
          icon="solar:cpu-linear"
          className="text-muted-foreground"
          style={{ width: inner, height: inner }}
          aria-hidden="true"
        />
      )}
    </span>
  );
}
