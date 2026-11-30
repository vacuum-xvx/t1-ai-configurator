// Ручная настройка варианта: ползунки и переключатели, проверка и TCO пересчитываются сразу.
// Исходный вариант не меняется — результат сохраняется как новый вариант.
import { useState, type ReactNode } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Choice, Segmented } from './Fields';
import { calc, gpus, kvs, weights, type TuningConfig } from '../data/tuner';
import { diff, num } from '../format';

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  unit = '',
}: {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  unit?: string;
}) {
  return (
    <label className="grid grid-cols-[1fr_72px] items-center gap-x-4 gap-y-1">
      <span className="col-span-2 text-sm font-medium">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="accent-primary"
      />
      <span className="h-9 rounded-md border border-border grid place-items-center tabular font-bold">
        {value}
        {unit}
      </span>
    </label>
  );
}

function Check({ ok, label, value }: { ok: boolean; label: string; value: string }) {
  return (
    <li className="flex items-center justify-between gap-3">
      <span className="inline-flex items-center gap-2">
        <Icon
          icon={ok ? 'solar:check-circle-bold' : 'solar:close-circle-bold'}
          className={ok ? 'text-green-600' : 'text-destructive'}
        />
        {label}
      </span>
      <b className="tabular">{value}</b>
    </li>
  );
}

const options = <T extends string>(obj: Record<T, unknown>): [T, T][] =>
  (Object.keys(obj) as T[]).map((key) => [key, key]);
// Экземпляры по умолчанию считаются сами (null), ручной ползунок — переопределение
const TP: [string, string][] = [1, 2, 4, 8].map((n) => [String(n), String(n)]);

type OnTune = (config: TuningConfig, result: ReturnType<typeof calc>) => void;

export function Tuner({
  title,
  initial,
  baseTco,
  onClose,
  onSave,
  onTest,
}: {
  title: string;
  initial: TuningConfig;
  baseTco?: number | null;
  onClose: () => void;
  onSave: OnTune;
  onTest: OnTune;
}) {
  const [cfg, setCfg] = useState<TuningConfig>({ ...initial, instances: null });
  const set =
    <K extends keyof TuningConfig>(key: K) =>
    (value: TuningConfig[K]) =>
      setCfg((c) => ({ ...c, [key]: value }));
  const r = calc(cfg);
  const ok = r.canSave && r.holds >= r.target && r.tpot <= 50 && r.rackOk;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl gap-5">
        <DialogHeader>
          <DialogTitle className="text-xl">Ручная настройка: {title}</DialogTitle>
          <p className="text-sm text-muted-foreground">
            Двигайте ползунки — проверка и цена пересчитываются сразу
          </p>
        </DialogHeader>

        <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-x-4 gap-y-3">
          <span className="text-sm font-medium">GPU</span>
          <Choice
            id="tuner-gpu"
            search
            options={Object.entries(gpus).map(([k, g]) => ({ value: k, note: `${g.mem} ГБ` }))}
            value={cfg.gpu}
            onChange={(value) => set('gpu')(value as TuningConfig['gpu'])}
          />
          <span className="text-sm font-medium">Точность весов</span>
          <Segmented options={options(weights)} value={cfg.w} onChange={set('w')} />
          <span className="text-sm font-medium">KV-кэш</span>
          <Segmented options={options(kvs)} value={cfg.kv} onChange={set('kv')} />
          <span className="text-sm font-medium">Карт на модель</span>
          <Segmented options={TP} value={String(cfg.tp)} onChange={(v) => set('tp')(Number(v))} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <Slider
            label={
              <span className="inline-flex items-center gap-2">
                Экземпляров модели
                {cfg.instances === null ? (
                  <span className="text-xs text-muted-foreground font-normal">авто по запасу</span>
                ) : (
                  <button
                    type="button"
                    className="text-xs text-link font-normal hover:underline"
                    onClick={() => set('instances')(null)}
                  >
                    вернуть авто ({r.auto})
                  </button>
                )}
              </span>
            }
            value={r.instances}
            min={2}
            max={40}
            onChange={set('instances')}
          />
          <Slider
            label="Запас к пиковой нагрузке"
            value={cfg.margin}
            min={0}
            max={50}
            step={5}
            unit=" %"
            onChange={set('margin')}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 border-t border-border pt-4">
          <div>
            <div className="text-xs font-bold uppercase text-muted-foreground mb-2">Проверка</div>
            <ul className="flex flex-col gap-1.5 text-sm">
              <Check
                ok={r.fits}
                label="Память"
                value={`${num(r.need, 1)} / ${num(r.avail, 1)} ГБ`}
              />
              <Check
                ok={r.holds >= r.target}
                label="RPS"
                value={`${num(r.holds, 1)} / ${num(r.target, 1)}`}
              />
              <Check ok={r.tpot <= 50} label="TPOT" value={`≈ ${num(r.tpot)} мс`} />
              <Check
                ok={r.platformOk}
                label="Платформа"
                value={gpus[cfg.gpu].platform ?? 'нет в каталоге'}
              />
              <Check ok={r.rackOk} label="Сервер" value={`${num(r.serverKw, 1)} кВт`} />
            </ul>
          </div>
          <div>
            <div className="text-xs font-bold uppercase text-muted-foreground mb-2">
              TCO за 5 лет
            </div>
            <div className="text-3xl font-bold tabular">
              {r.tco === null ? 'нет цены' : `${num(r.tco, 1)} млн руб.`}
            </div>
            {baseTco && r.tco !== null && (
              <div
                className={`text-sm font-semibold mt-1 ${Math.abs(r.tco - baseTco) < 0.05 ? 'text-muted-foreground' : r.tco < baseTco ? 'text-green-700' : 'text-destructive-text'}`}
              >
                {Math.abs(r.tco - baseTco) < 0.05
                  ? 'как у исходного'
                  : `${diff(Math.round((r.tco - baseTco) * 10) / 10, 1)} млн к исходному`}
              </div>
            )}
            <div className="text-xs text-muted-foreground mt-1 tabular">
              {r.servers} серв. · карт {r.instances * cfg.tp} из {r.servers * 8} слотов · CAPEX{' '}
              {r.capex === null ? '—' : num(r.capex, 1)}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={!r.canSave} onClick={() => onSave(cfg, r)}>
            <Icon icon="solar:add-square-linear" />
            Сохранить как новый вариант
          </Button>
          <Button variant="outline" disabled={!r.canSave} onClick={() => onTest(cfg, r)}>
            <Icon icon="solar:test-tube-linear" />
            Тест
          </Button>
          <span className="text-xs text-muted-foreground ml-auto">
            {ok ? 'укладывается во все нормы' : 'есть красные пункты — вариант не пройдёт'} ·
            исходный не меняется
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
