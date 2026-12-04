// Ручная установка стенда. Три варианта:
// 1) «Скрипт» (по умолчанию): скачать install.sh → bash install.sh → «Проверить связь»;
// 2) «По шагам»: те же команды блоками, у каждого — короткое пояснение и копирование;
// 3) «k3s»: для стенда внутри кластера.
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Hint } from '../../components/Hint';
import { CopyButton } from './shared';
import { AGENT_IMAGE_REF } from './utils';

// ---------- Генерация команд ----------

function gpuFlags({ isMetaX, isCpuOnly }) {
  if (isMetaX) {
    return [
      '--device=/dev/dri --device=/dev/mxcd --group-add video',
      '--security-opt seccomp=unconfined --security-opt apparmor=unconfined',
      '--shm-size=32gb',
    ];
  }
  if (isCpuOnly) return [];
  return ['--gpus all --shm-size=16g'];
}

function engineName(idx, total) {
  return `llm-engine${total > 1 ? `-${idx + 1}` : ''}`;
}

function buildDockerSteps(cfg) {
  const {
    privateRegistries,
    resolvedImages,
    includeAgent,
    simulatorsJsonPretty,
    wizardStandId,
    wizardAgentId,
    effectiveApiUrl,
    generatedToken,
    selectedModels,
  } = cfg;
  const flags = gpuFlags(cfg);
  const steps = [];

  if (privateRegistries.length > 0) {
    steps.push({
      id: 'login',
      title: 'Войдите в Registry',
      desc: 'Docker спросит пароль — вставьте deploy-токен.',
      code: privateRegistries.map((r) => `docker login ${r.domain} -u ${r.user}`).join('\n'),
    });
  }

  steps.push({
    id: 'engine',
    title: resolvedImages.length > 1 ? 'Запустите движки' : 'Запустите движок',
    desc: resolvedImages.map((img, idx) => `${img.name} на порту ${8000 + idx}`).join(', '),
    hint: 'Контейнер ждёт команды: модель в нём поднимает агент под конкретную заявку на тест.',
    code:
      'mkdir -p ~/hf_cache\n' +
      resolvedImages
        .map((img, idx) => {
          const name = engineName(idx, resolvedImages.length);
          return [
            `docker rm -f ${name} 2>/dev/null || true`,
            [
              `docker run -d --name ${name} --restart unless-stopped --entrypoint ""`,
              ...flags,
              `-p ${8000 + idx}:8000 -v ~/hf_cache:/root/.cache/huggingface`,
              `${img.fullImage} sleep infinity`,
            ].join(' \\\n  '),
          ].join('\n');
        })
        .join('\n\n'),
  });

  if (includeAgent) {
    steps.push({
      id: 'agent',
      title: 'Запустите агент',
      desc: `Он будет забирать заявки на тесты: ${selectedModels.join(', ')}.`,
      hint: 'Токен в команде показан один раз. Потеряли — подключите стенд заново.',
      code: [
        'mkdir -p ~/stand-agent',
        `cat > ~/stand-agent/simulators.json <<'EOF'\n${simulatorsJsonPretty}\nEOF`,
        'docker rm -f stand-agent 2>/dev/null || true',
        [
          'docker run -d --name stand-agent --restart unless-stopped --network host',
          '-v ~/stand-agent/simulators.json:/config/simulators.json:ro',
          `-e STAND_ID="${wizardStandId}"`,
          `-e AGENT_ID="${wizardAgentId}"`,
          `-e API_URL="${effectiveApiUrl}"`,
          `-e AGENT_TOKEN="${generatedToken}"`,
          `-e MODELS_JSON='${JSON.stringify(selectedModels)}'`,
          AGENT_IMAGE_REF,
        ].join(' \\\n  '),
      ].join('\n'),
    });
  }

  steps.push({
    id: 'check',
    title: 'Проверьте',
    desc: 'Все контейнеры в статусе Up — можно возвращаться и нажимать «Проверить связь».',
    code: `docker ps --format "table {{.Names}}\\t{{.Status}}\\t{{.Ports}}"${includeAgent ? '\ndocker logs --tail 20 stand-agent' : ''}`,
  });

  return steps;
}

function buildInstallScript(steps, cfg) {
  const header = [
    '#!/usr/bin/env bash',
    `# Стенд ${cfg.wizardStandId} · ${cfg.resolvedHardwareLabel}`,
    '# Запуск: bash install.sh — можно повторять, контейнеры пересоздаются',
    'set -euo pipefail',
  ].join('\n');
  const body = steps.map((s, i) => `# ${i + 1}. ${s.title}\n${s.code}`).join('\n\n');
  return `${header}\n\n${body}\n\necho "Готово. Вернитесь в конфигуратор и нажмите «Проверить связь»."\n`;
}

function buildK3sSteps(cfg) {
  const {
    privateRegistries,
    generatedToken,
    simulatorsJsonCompact,
    wizardStandId,
    wizardAgentId,
    effectiveApiUrl,
  } = cfg;
  // Namespace бэкенда — из адреса API: http://backend.dev:8080 → dev
  const backendNs = /backend\.([a-z0-9-]+)/.exec(effectiveApiUrl || '')?.[1] || 'dev';
  return [
    {
      id: 'token',
      title: 'На стенде: секрет с токеном агента',
      desc: 'Выполните в кластере стенда — там, где будет работать агент.',
      code: `kubectl -n stand create secret generic stand-agent-token \\\n  --from-literal=token="${generatedToken}"`,
    },
    {
      id: 'token-backend',
      title: 'На сервере конфигуратора: тот же токен',
      desc: `Выполните в кластере сервиса (namespace ${backendNs}). Токен должен совпадать, иначе агент получит 401. Стенд и сервис в одном кластере — обе команды там же.`,
      code: `kubectl -n ${backendNs} create secret generic stand-agent-token \\\n  --from-literal=token="${generatedToken}"`,
    },
    {
      id: 'registry',
      title: 'Дайте кластеру доступ к Registry',
      desc: privateRegistries.length
        ? 'Секрет для скачивания закрытых образов.'
        : 'Registry публичный — шаг можно пропустить.',
      code:
        privateRegistries
          .map(
            (r, idx) =>
              `kubectl -n stand create secret docker-registry registry${privateRegistries.length > 1 ? `-${idx + 1}` : ''} \\\n  --docker-server="${r.domain}" \\\n  --docker-username="${r.user}" \\\n  --docker-password="<ПАРОЛЬ_REGISTRY>"`
          )
          .join('\n\n') || '# Публичный Registry — секрет не нужен',
    },
    {
      id: 'bind',
      title: 'Передайте агенту модели и идентификаторы',
      desc: 'Под stand-agent перезапустится сам.',
      code: `kubectl -n stand create configmap stand-agent \\\n  --from-literal=simulators.json='${simulatorsJsonCompact}' \\\n  --dry-run=client -o yaml | kubectl apply -f -\n\nkubectl -n stand set env deploy/stand-agent \\\n  STAND_ID="${wizardStandId}" \\\n  AGENT_ID="${wizardAgentId}" \\\n  API_URL="${effectiveApiUrl}"`,
    },
  ];
}

// ---------- UI ----------

function downloadText(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function CodeBlock({ label, code, filename, maxH = 'max-h-72' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden min-w-0">
      <div className="px-3.5 h-10 bg-white border-b border-slate-200 flex items-center justify-between gap-2">
        <span className="text-xs font-mono text-slate-500 truncate">{label}</span>
        <div className="flex items-center gap-1.5 shrink-0">
          {filename && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs rounded-lg gap-1.5 bg-white"
              onClick={() => downloadText(filename, code)}
            >
              <Icon icon="solar:download-minimalistic-linear" className="text-sm" />
              Скачать
            </Button>
          )}
          <CopyButton text={code} />
        </div>
      </div>
      <pre
        className={`pleasant-code p-4 text-[12.5px] leading-relaxed text-slate-800 overflow-auto ${maxH} whitespace-pre`}
      >
        {code}
      </pre>
    </div>
  );
}

function StepList({ steps }) {
  return (
    <ol className="flex flex-col">
      {steps.map((s, i) => (
        <li key={s.id} className="grid grid-cols-[32px_minmax(0,1fr)] gap-x-3.5">
          <div className="flex flex-col items-center">
            <span className="size-8 rounded-full bg-slate-900 text-white text-sm font-semibold grid place-items-center tabular-nums">
              {i + 1}
            </span>
            {i < steps.length - 1 && <span className="w-px flex-1 bg-slate-200 my-1.5" />}
          </div>
          <div className={`min-w-0 flex flex-col gap-2.5 ${i < steps.length - 1 ? 'pb-6' : ''}`}>
            <div className="pt-1">
              <div className="flex items-center gap-1.5 text-[15px] font-semibold text-slate-900">
                {s.title}
                {s.hint && <Hint>{s.hint}</Hint>}
              </div>
              {s.desc && <p className="text-[13px] text-slate-500 mt-0.5">{s.desc}</p>}
            </div>
            <CodeBlock label="bash" code={s.code} maxH="max-h-56" />
          </div>
        </li>
      ))}
    </ol>
  );
}

const FORMATS = [
  { id: 'script', label: 'Скрипт', icon: 'solar:document-text-linear' },
  { id: 'steps', label: 'По шагам', icon: 'solar:list-check-linear' },
  { id: 'k3s', label: 'k3s', icon: 'solar:server-path-linear' },
];

export function ManualInstall({ cfg }) {
  const [format, setFormat] = useState('script');
  const [showScript, setShowScript] = useState(false);
  const steps = buildDockerSteps(cfg);
  const script = buildInstallScript(steps, cfg);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex flex-wrap gap-1 p-1 rounded-xl border border-slate-200 bg-white"
          role="tablist"
        >
          {FORMATS.map((f) => {
            const active = format === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFormat(f.id)}
                className={`h-8 px-3 rounded-lg text-sm inline-flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-slate-900 text-white font-semibold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <Icon icon={f.icon} className="text-base" />
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {format === 'script' && (
        <div className="flex flex-col gap-3">
          <ol className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
            <li className="p-4 flex flex-wrap items-center gap-3">
              <span className="size-7 rounded-full bg-slate-900 text-white text-sm font-semibold grid place-items-center">
                1
              </span>
              <span className="flex-1 min-w-[200px] text-[15px] text-slate-900">
                Скачайте <b>install.sh</b> и положите на сервер
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  className="h-9 rounded-lg gap-1.5 bg-slate-900 text-white hover:bg-slate-800"
                  onClick={() => downloadText('install.sh', script)}
                >
                  <Icon icon="solar:download-minimalistic-linear" className="text-base" />
                  Скачать
                </Button>
                <CopyButton text={script} label="Копировать" className="h-9 px-3 text-sm" />
              </div>
            </li>
            <li className="p-4 flex flex-wrap items-center gap-3">
              <span className="size-7 rounded-full bg-slate-900 text-white text-sm font-semibold grid place-items-center">
                2
              </span>
              <span className="flex-1 min-w-[200px] text-[15px] text-slate-900">
                Выполните на сервере
              </span>
              <span className="flex items-center gap-1 rounded-lg bg-slate-50 border border-slate-200 pl-3 pr-1 h-9">
                <code className="font-mono text-sm text-slate-900">bash install.sh</code>
                <CopyButton
                  text="bash install.sh"
                  label=""
                  className="h-7 w-7 px-0 justify-center"
                />
              </span>
            </li>
            <li className="p-4 flex flex-wrap items-center gap-3">
              <span className="size-7 rounded-full bg-slate-900 text-white text-sm font-semibold grid place-items-center">
                3
              </span>
              <span className="flex-1 min-w-[200px] text-[15px] text-slate-900">
                Вернитесь сюда и нажмите <b>«Проверить связь»</b>
              </span>
            </li>
          </ol>

          <button
            type="button"
            onClick={() => setShowScript((v) => !v)}
            aria-expanded={showScript}
            className="self-start inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <Icon
              icon="solar:alt-arrow-right-linear"
              className={`text-sm transition-transform ${showScript ? 'rotate-90' : ''}`}
            />
            Что внутри скрипта
          </button>
          {showScript && (
            <CodeBlock label="install.sh" code={script} filename="install.sh" maxH="max-h-96" />
          )}
        </div>
      )}

      {format === 'steps' && <StepList steps={steps} />}

      {format === 'k3s' && <StepList steps={buildK3sSteps(cfg)} />}
    </div>
  );
}
