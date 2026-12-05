// Векторные логотипы производителей GPU и движков инференса (официальные SVG из @lobehub/icons, simple-icons и Wikimedia).
import { Icon } from '@iconify/react';
import nvidiaSvg from '../assets/lobe-icons/nvidia-color.svg';
import vllmSvg from '../assets/lobe-icons/vllm-color.svg';
import huaweiSvg from '../assets/lobe-icons/huawei-color.svg';
import amdSvg from '../assets/lobe-icons/amd-color.svg';

function resolveVendor(text = '') {
  const s = text.toLowerCase();
  if (s.includes('своя') || s.includes('custom')) return 'custom';
  if (s.includes('metax') || s.includes('maca') || s.includes('c500') || s.includes('c550'))
    return 'metax';
  if (s.includes('huawei') || s.includes('ascend') || s.includes('mindie') || s.includes('cann'))
    return 'huawei';
  if (s.includes('amd') || s.includes('mi300') || s.includes('rocm')) return 'amd';
  if (s.includes('vllm')) return 'vllm';
  if (
    s.includes('nvidia') ||
    s.includes('h200') ||
    s.includes('h100') ||
    s.includes('a100') ||
    s.includes('l40') ||
    s.includes('rtx') ||
    s.includes('b200') ||
    s.includes('cuda') ||
    s.includes('sglang')
  ) {
    return 'nvidia';
  }
  return 'cpu';
}

export function GpuVendorLogo({ vendorOrName = '', size = 22, className = '' }) {
  const vendor = resolveVendor(vendorOrName);
  const px = `${size}px`;
  const inner = Math.round(size * 0.72);

  return (
    <span
      style={{ width: px, height: px }}
      className={`inline-grid place-items-center rounded-md bg-background border border-border/80 shrink-0 select-none ${className}`}
    >
      {vendor === 'nvidia' && (
        <img
          src={nvidiaSvg}
          alt="NVIDIA"
          style={{ width: inner, height: inner }}
          className="object-contain"
        />
      )}
      {vendor === 'vllm' && (
        <img
          src={vllmSvg}
          alt="vLLM"
          style={{ width: inner, height: inner }}
          className="object-contain"
        />
      )}
      {vendor === 'huawei' && (
        <img
          src={huaweiSvg}
          alt="Huawei Ascend"
          style={{ width: inner, height: inner }}
          className="object-contain"
        />
      )}
      {vendor === 'metax' && (
        <svg viewBox="224 -6 113 100" style={{ width: inner, height: inner }} aria-label="MetaX">
          <polygon
            fill="#4ab134"
            points="239.42 25.88 264.23 50.77 227.25 87.74 245.81 87.74 282.79 50.77 257.97 25.88 239.42 25.88"
          />
          <polygon fill="#5c246a" points="315.01 0 278.65 36.36 287.93 45.64 333.57 0 315.01 0" />
          <polygon
            fill="#040000"
            points="301.27 87.74 278.65 65.2 287.93 55.92 319.83 87.74 301.27 87.74"
          />
        </svg>
      )}
      {vendor === 'amd' && (
        <img
          src={amdSvg}
          alt="AMD"
          style={{ width: inner, height: inner }}
          className="object-contain"
        />
      )}
      {vendor === 'custom' && (
        <Icon
          icon="solar:tuning-2-linear"
          className="text-muted-foreground"
          style={{ fontSize: inner }}
        />
      )}
      {vendor === 'cpu' && (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="#475569"
          strokeWidth="1.8"
          style={{ width: inner, height: inner }}
          aria-label="CPU"
        >
          <rect x="6" y="6" width="12" height="12" rx="2" />
          <rect x="9.5" y="9.5" width="5" height="5" rx="0.8" fill="#475569" stroke="none" />
          <path
            d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"
            strokeLinecap="round"
          />
        </svg>
      )}
    </span>
  );
}

export function EngineLogo({ name = '', arch = '', kind = 'gpu', size = 22, className = '' }) {
  if (kind === 'sim' || name.includes('sim')) {
    return <GpuVendorLogo vendorOrName="cpu" size={size} className={className} />;
  }
  if (name.includes('metax')) {
    return <GpuVendorLogo vendorOrName="metax" size={size} className={className} />;
  }
  if (name.includes('mindie')) {
    return <GpuVendorLogo vendorOrName="huawei" size={size} className={className} />;
  }
  if (name.includes('vllm')) {
    return <GpuVendorLogo vendorOrName="vllm" size={size} className={className} />;
  }
  return <GpuVendorLogo vendorOrName={`${name} ${arch}`} size={size} className={className} />;
}
