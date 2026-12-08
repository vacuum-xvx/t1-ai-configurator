// Логотип производителя ускорителя. Знаки из @lobehub/icons и Simple Icons (CC0),
// MetaX и Biren – с официальных сайтов, обрезаны до знака (слово на 20 px не читается).
import { Icon } from '@iconify/react';
import alibaba from '@/assets/model-logos/alibaba-color.svg';
import amd from '@/assets/model-logos/amd-color.svg';
import aws from '@/assets/model-logos/aws-color.svg';
import baidu from '@/assets/model-logos/baidu-color.svg';
import biren from '@/assets/model-logos/biren-color.svg';
import cerebras from '@/assets/model-logos/cerebras-color.svg';
import google from '@/assets/model-logos/google-color.svg';
import groq from '@/assets/model-logos/groq.svg';
import huawei from '@/assets/model-logos/huawei-color.svg';
import intel from '@/assets/model-logos/intel-color.svg';
import metax from '@/assets/model-logos/metax-color.svg';
import nvidia from '@/assets/model-logos/nvidia-color.svg';
import qualcomm from '@/assets/model-logos/qualcomm-color.svg';
import sambanova from '@/assets/model-logos/sambanova-color.svg';

/** Производитель по названию карты. Порядок важен: сначала однозначные бренды, NVIDIA – последней. */
const VENDORS: [RegExp, string][] = [
  [/metax|沐曦|\bc5[05]0\b/, metax],
  [/t-?head|zhenwu|hanguang|alibaba|平头哥/, alibaba],
  [/biren|壁仞|\bbr1\d\d\b/, biren],
  [/huawei|ascend|atlas/, huawei],
  [/intel|gaudi|habana|xeon|data center gpu max/, intel],
  [/\btpu\b|google/, google],
  [/trainium|inferentia|\baws\b/, aws],
  [/kunlun|baidu|昆仑/, baidu],
  [/qualcomm|cloud ai 100/, qualcomm],
  [/cerebras|\bwse-?\d/, cerebras],
  [/groq|\blpu\b/, groq],
  [/sambanova|\bsn\d0l\b/, sambanova],
  [/\bamd\b|instinct|\bmi\d{3}|radeon|rocm/, amd],
  [
    /nvidia|geforce|\brtx\b|tesla|quadro|\b[abhlt]\d{1,3}\b|\bb[23]00\b|\bgb[23]00\b|\bgh200\b|\bl40/,
    nvidia,
  ],
];

function resolveVendor(text: string): string | null {
  const s = text.toLowerCase();
  return VENDORS.find(([pattern]) => pattern.test(s))?.[1] ?? null;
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
