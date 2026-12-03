// Оригинальные векторные иконки моделей ИИ из @lobehub/icons (Qwen, DeepSeek, Meta, OpenAI, Mistral, Gemma, NVIDIA).
// Подключаются как изолированные SVG-ассеты, чтобы градиенты внутри SVG не конфликтовали по ID.
import { Icon } from '@iconify/react';
import qwenSvg from '../assets/lobe-icons/qwen-color.svg';
import deepseekSvg from '../assets/lobe-icons/deepseek-color.svg';
import metaSvg from '../assets/lobe-icons/meta-color.svg';
import openaiSvg from '../assets/lobe-icons/openai.svg';
import mistralSvg from '../assets/lobe-icons/mistral-color.svg';
import gemmaSvg from '../assets/lobe-icons/gemma-color.svg';
import googleSvg from '../assets/lobe-icons/google-color.svg';
import hfSvg from '../assets/lobe-icons/huggingface-color.svg';
import nvidiaSvg from '../assets/lobe-icons/nvidia-color.svg';

function resolveIcon(name = '') {
  const s = name.toLowerCase();
  if (s.includes('qwen')) return { src: qwenSvg, alt: 'Qwen' };
  if (s.includes('deepseek')) return { src: deepseekSvg, alt: 'DeepSeek' };
  if (s.includes('llama') || s.includes('meta')) return { src: metaSvg, alt: 'Meta' };
  if (s.includes('gpt') || s.includes('openai') || s.includes('o1') || s.includes('o3'))
    return { src: openaiSvg, alt: 'OpenAI' };
  if (s.includes('mistral') || s.includes('mixtral')) return { src: mistralSvg, alt: 'Mistral' };
  if (s.includes('gemma')) return { src: gemmaSvg, alt: 'Gemma' };
  if (s.includes('gemini') || s.includes('google')) return { src: googleSvg, alt: 'Google' };
  if (s.includes('nvidia') || s.includes('nemotron')) return { src: nvidiaSvg, alt: 'NVIDIA' };
  if (s.includes('вручную') || s.includes('своя')) return { custom: true, alt: 'Вручную' };
  if (s.includes('t-pro') || s.includes('t-lite') || s.includes('т1'))
    return { t1: true, alt: 'Т1' };
  return { src: hfSvg, alt: 'LLM' };
}

export function ModelLogo({ name = '', size = 24, className = '' }) {
  const info = resolveIcon(name);
  const px = `${size}px`;
  const innerPx = `${Math.round(size * 0.72)}px`;

  return (
    <span
      style={{ width: px, height: px }}
      className={`inline-grid place-items-center rounded-md bg-background border border-border/70 shrink-0 select-none ${className}`}
    >
      {info.src && (
        <img
          src={info.src}
          alt={info.alt}
          style={{ width: innerPx, height: innerPx }}
          className="object-contain"
        />
      )}
      {info.t1 && (
        <svg
          viewBox="0 0 182.35 130"
          style={{ width: innerPx }}
          className="h-auto"
          aria-hidden="true"
        >
          <path
            fill="#1DAFF7"
            d="M78.05 51.89H129.78V78.24H78.05V130H51.73V78.24H0V51.89H51.73V0.13H78.05V51.89ZM156.03 0H182.35V130H156.03V0Z"
          />
        </svg>
      )}
      {info.custom && (
        <Icon
          icon="solar:tuning-2-linear"
          className="text-muted-foreground"
          style={{ fontSize: innerPx }}
        />
      )}
    </span>
  );
}
