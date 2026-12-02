// Модальное окно тонкой настройки варианта ползунками:
// открывается поверх экрана без сжатия таблицы результатов, с аккуратными контролами и чистой проверкой ограничений.
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Choice, Segmented } from './Fields';
import { GpuVendorLogo } from './VendorLogo';
import { useMockup } from '../store/MockupContext';
import { computeVariant, findPlatformForGpu } from '../engine';
import { diff, num } from '../format';

const WEIGHT_OPTS = [
  ['BF16', 'BF16'],
  ['FP8', 'FP8'],
  ['INT8', 'INT8'],
  ['INT4', 'INT4'],
];

const KV_OPTS = [
  ['16 бит', '16 бит'],
  ['FP8', 'FP8'],
];

const TP_OPTS = [1, 2, 4, 8].map((n) => [String(n), `${n}×`]);

function RangeControl({ label, rightNote, value, min, max, step = 1, unit = '', onChange }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="flex items-center gap-2">
          {rightNote}
          <b className="tabular bg-white border border-slate-200 px-2.5 py-0.5 rounded-md text-slate-900 min-w-[58px] text-center shadow-2xs">
            {value}
            {unit}
          </b>
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mockup-range w-full"
      />
    </div>
  );
}

function MeterBar({ label, used, limit, unit, ok }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <b className={`tabular ${ok ? 'text-foreground' : 'text-rose-700'}`}>
          {num(used, 1)} / {num(limit, 1)} {unit}
        </b>
      </div>
      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-200 ${
            ok ? 'bg-primary' : 'bg-rose-500'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function Tuner({ title, initial, baseTco, onClose, onSave, onTest }) {
  const { catalogData, calcParams } = useMockup();

  const firstGpu =
    catalogData.gpus.find(
      (g) => g.name === initial?.gpu || g.name.startsWith(initial?.gpu || '')
    )?.name || catalogData.gpus[0].name;

  const [cfg, setCfg] = useState({
    gpu: firstGpu,
    w: initial?.w || 'BF16',
    kv: initial?.kv || '16 бит',
    tp: initial?.tp || 2,
    instances: null,
    batch: initial?.batch || 16,
    margin: initial?.margin ?? 20,
    rackLimit: initial?.rackLimit ?? calcParams.rackLimit ?? 8,
  });

  const set = (key) => (val) => setCfg((prev) => ({ ...prev, [key]: val }));

  const gpuRow = catalogData.gpus.find((g) => g.name === cfg.gpu) || catalogData.gpus[0];
  const platformRow = findPlatformForGpu(gpuRow, catalogData.platforms);
  const modelRow =
    catalogData.models.find((m) => m.name === calcParams.model) || catalogData.models[0];

  // Сначала доступные GPU (есть совместимая платформа, цена и помещается модель), ниже — остальные
  const sortedTunerGpus = [...catalogData.gpus]
    .map((g) => {
      const plat = findPlatformForGpu(g, catalogData.platforms);
      const probe = computeVariant({
        gpuRow: g,
        platformRow: plat,
        modelRow,
        w: cfg.w,
        kv: cfg.kv,
        tp: cfg.tp,
        batch: cfg.batch,
        margin: cfg.margin,
        rackLimit: cfg.rackLimit,
      });
      const rank = probe.canSave ? 0 : plat && g.price ? 1 : 2;
      const note = !plat
        ? `${g.memory} ГБ · нет платформы ${g.form}`
        : !g.price
          ? `${g.memory} ГБ · без цены`
          : !probe.fits
            ? `${g.memory} ГБ · мало VRAM на ${cfg.tp}×`
            : `${g.memory} ГБ · ${g.price} млн`;
      return { value: g.name, note, rank };
    })
    .sort((a, b) => a.rank - b.rank);

  const r = {
    ...computeVariant({
      gpuRow,
      platformRow,
      modelRow,
      w: cfg.w,
      kv: cfg.kv,
      tp: cfg.tp,
      instancesManual: cfg.instances,
      batch: cfg.batch,
      margin: cfg.margin,
      reserve: calcParams.reserve,
      targetRps: calcParams.rps,
      targetSessions: calcParams.sessions,
      tokensIn: calcParams.tokensIn,
      tokensOut: calcParams.tokensOut,
      ttftLimit: calcParams.ttft,
      tpotLimit: calcParams.tpot,
      rackLimit: cfg.rackLimit,
    }),
    platformName: platformRow?.name,
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="sm:max-w-[960px] max-h-[92vh] overflow-y-auto gap-5"
      >
        <DialogHeader className="pr-8">
          <DialogTitle className="flex items-center gap-2.5 text-lg font-bold">
            <GpuVendorLogo vendorOrName={`${gpuRow?.vendor || ''} ${cfg.gpu}`} size={28} />
            <span className="truncate">Настройка · {title}</span>
          </DialogTitle>
        </DialogHeader>

        {/* Чистая сводка TCO и параметров кластера */}
        <div className="rounded-2xl bg-[#edf3fa] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs text-slate-500">TCO за 5 лет</div>
            <div className="flex items-baseline gap-3 mt-0.5">
              <span className="text-2xl font-bold tabular leading-tight text-slate-900">
                {r.tco === null ? 'нет цены' : `${num(r.tco, 1)} млн ₽`}
              </span>
              {baseTco && r.tco !== null && (
                <span
                  className={`text-xs font-medium tabular ${
                    Math.abs(r.tco - baseTco) < 0.1
                      ? 'text-slate-500'
                      : r.tco < baseTco
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                  }`}
                >
                  {Math.abs(r.tco - baseTco) < 0.1
                    ? 'совпадает с исходным'
                    : `${diff(Math.round((r.tco - baseTco) * 10) / 10, 1)} млн к исходному`}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-8 text-xs tabular">
            <div>
              <div className="text-slate-500">Кластер</div>
              <div className="font-semibold text-sm text-slate-900 mt-0.5">
                {r.servers ?? '—'} серв. · {r.cards ?? '—'} карт
              </div>
            </div>
            <div>
              <div className="text-slate-500">Поток</div>
              <div className="font-semibold text-sm text-slate-900 mt-0.5">
                {r.holds ? `${num(r.holds, 1)} RPS` : '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">TTFT / TPOT</div>
              <div className="font-semibold text-sm text-slate-900 mt-0.5">
                {r.ttft && r.tpot ? `${r.ttft} / ${r.tpot} мс` : '—'}
              </div>
            </div>
          </div>
        </div>

        {/* Две широкие симметричные колонки (по ~440px каждая) — ничего не зажимается */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          {/* Левая колонка: GPU, точность весов, KV-кэш и TP — каждый блок на всю ширину колонки */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 flex flex-col justify-between gap-4">
            <Choice
              id="tuner-gpu-select"
              iconKind="gpu"
              pageSize={5}
              label="Ускоритель GPU"
              options={sortedTunerGpus}
              value={cfg.gpu}
              onChange={set('gpu')}
            />

            <Segmented
              label="Точность весов"
              options={WEIGHT_OPTS}
              value={cfg.w}
              onChange={set('w')}
            />

            <Segmented
              label="Точность KV-кэша"
              options={KV_OPTS}
              value={cfg.kv}
              onChange={set('kv')}
            />

            <Segmented
              label="Карт на копию модели (TP)"
              options={TP_OPTS}
              value={String(cfg.tp)}
              onChange={(v) => set('tp')(Number(v))}
            />
          </div>

          {/* Правая колонка: ползунки нагрузки и полосы ограничений */}
          <div className="rounded-2xl border border-slate-200/90 bg-slate-50/55 p-5 flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-4">
              <RangeControl
                label="Копий модели"
                rightNote={
                  cfg.instances === null ? (
                    <span className="text-[11px] text-muted-foreground">авто</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => set('instances')(null)}
                      className="text-[11px] text-link hover:underline"
                    >
                      авто ({r.auto})
                    </button>
                  )
                }
                value={r.instances || 1}
                min={1}
                max={40}
                onChange={set('instances')}
              />

              <RangeControl
                label="Батч сессий на копию"
                value={cfg.batch}
                min={4}
                max={64}
                step={4}
                onChange={set('batch')}
              />

              <RangeControl
                label="Запас по RPS"
                value={cfg.margin}
                min={0}
                max={50}
                step={5}
                unit="%"
                onChange={set('margin')}
              />

              <RangeControl
                label="Лимит стойки"
                value={cfg.rackLimit}
                min={6}
                max={20}
                step={1}
                unit=" кВт"
                onChange={set('rackLimit')}
              />
            </div>

            {r.need !== undefined && (
              <div className="rounded-xl border border-slate-200/90 bg-white p-3.5 flex flex-col gap-2.5 pt-3">
                <MeterBar
                  label="Видеопамять копии"
                  used={r.need}
                  limit={r.avail}
                  unit="ГБ"
                  ok={r.fits}
                />
                <MeterBar
                  label="Питание сервера"
                  used={r.serverKw}
                  limit={cfg.rackLimit}
                  unit="кВт"
                  ok={r.rackOk}
                />
              </div>
            )}
          </div>
        </div>

        {!r.canSave && r.rejectedReason && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 font-medium">
            {r.rejectedReason}
          </div>
        )}

        <DialogFooter className="sm:justify-between">
          <Button variant="ghost" className="rounded-lg" onClick={onClose}>
            Отмена
          </Button>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              className="rounded-lg bg-white"
              disabled={!r.canSave}
              onClick={() => onTest(cfg, r)}
            >
              <Icon icon="solar:test-tube-linear" />
              На стенд
            </Button>
            <Button
              className="rounded-lg px-5"
              disabled={!r.canSave}
              onClick={() => onSave(cfg, r)}
            >
              Добавить в таблицу
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
