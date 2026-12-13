// Логотипы семейств моделей (SVG из @lobehub/icons, как в мокапе).
import ai2 from '@/assets/model-logos/ai2-color.svg';
import baichuan from '@/assets/model-logos/baichuan-color.svg';
import bytedance from '@/assets/model-logos/bytedance-color.svg';
import cohere from '@/assets/model-logos/cohere-color.svg';
import deepseek from '@/assets/model-logos/deepseek-color.svg';
import gemma from '@/assets/model-logos/gemma-color.svg';
import google from '@/assets/model-logos/google-color.svg';
import hf from '@/assets/model-logos/huggingface-color.svg';
import ibm from '@/assets/model-logos/ibm.svg';
import internlm from '@/assets/model-logos/internlm-color.svg';
import kimi from '@/assets/model-logos/kimi-color.svg';
import lg from '@/assets/model-logos/lg-color.svg';
import meta from '@/assets/model-logos/meta-color.svg';
import microsoft from '@/assets/model-logos/microsoft-color.svg';
import minimax from '@/assets/model-logos/minimax-color.svg';
import mistral from '@/assets/model-logos/mistral-color.svg';
import nous from '@/assets/model-logos/nousresearch.svg';
import nvidia from '@/assets/model-logos/nvidia-color.svg';
import openai from '@/assets/model-logos/openai.svg';
import qwen from '@/assets/model-logos/qwen-color.svg';
import stepfun from '@/assets/model-logos/stepfun-color.svg';
import tii from '@/assets/model-logos/tii-color.svg';
import xai from '@/assets/model-logos/xai.svg';
import yandex from '@/assets/model-logos/yandex.svg';
import yi from '@/assets/model-logos/yi-color.svg';
import liquid from '@/assets/model-logos/liquid.svg';
import zai from '@/assets/model-logos/zai.svg';
import zhipu from '@/assets/model-logos/zhipu-color.svg';

function resolveLogo(name: string): string {
  const s = name.toLowerCase();
  if (s.includes('deepseek')) return deepseek;
  if (s.includes('qwen') || s.includes('qwq')) return qwen;
  if (s.includes('kimi') || s.includes('moonshot')) return kimi;
  // GLM с 2025 года выпускает Z.ai (zai-org) под своим знаком; старый логотип Zhipu – только для ChatGLM
  if (s.includes('chatglm')) return zhipu;
  if (s.includes('glm') || s.includes('zai-org') || s.includes('z.ai') || s.includes('thudm')) return zai;
  if (s.includes('zhipu')) return zhipu;
  if (/\blfm\d/.test(s) || s.includes('liquid')) return liquid;
  if (s.includes('minimax')) return minimax;
  if (/\bphi[-\s]?\d/.test(s) || s.includes('microsoft')) return microsoft;
  if (s.includes('yandex')) return yandex;
  if (s.includes('llama') || s.includes('meta')) return meta;
  if (s.includes('gpt-oss') || s.includes('openai')) return openai;
  if (s.includes('mistral') || s.includes('mixtral') || s.includes('magistral')) return mistral;
  if (s.includes('gemma')) return gemma;
  if (s.includes('gemini') || s.includes('google')) return google;
  if (s.includes('nvidia') || s.includes('nemotron')) return nvidia;
  if (s.includes('command-r') || s.includes('cohere') || s.includes('aya')) return cohere;
  if (s.includes('granite') || s.includes('ibm')) return ibm;
  if (s.includes('exaone') || s.includes('lgai')) return lg;
  if (s.includes('falcon') || s.includes('tiiuae')) return tii;
  if (s.includes('olmo') || s.includes('allenai') || s.includes('tulu')) return ai2;
  if (s.includes('internlm') || s.includes('intern-')) return internlm;
  if (s.includes('baichuan')) return baichuan;
  if (/\byi[-\s]/.test(s) || s.includes('01-ai')) return yi;
  if (s.includes('step-') || s.includes('stepfun')) return stepfun;
  if (s.includes('seed-') || s.includes('bytedance') || s.includes('doubao')) return bytedance;
  if (s.includes('hermes') || s.includes('nous')) return nous;
  if (s.includes('grok') || s.includes('x-ai') || s.includes('xai')) return xai;
  return hf;
}

export default function ModelLogo({ name, size = 20 }: { name: string; size?: number }) {
  const inner = Math.round(size * 0.72);
  return (
    <span
      style={{ width: size, height: size }}
      className="inline-grid shrink-0 place-items-center rounded-md border border-border/70 bg-background select-none"
    >
      <img
        src={resolveLogo(name)}
        alt=""
        style={{ width: inner, height: inner }}
        className="object-contain"
      />
    </span>
  );
}
