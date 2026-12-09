import { useState, type FormEvent } from 'react';
import { api, getApiError } from '@/api';
import type { Gpu, GpuInput } from '@/api-types';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { InfoHint } from '@/components/ui/info-hint';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { gpuFormats } from './catalogFormats';

const FORM_FACTORS = ['PCIe', 'SXM', 'OAM', 'Другое'];
const DEFAULT_FORMATS = ['FP32', 'FP16', 'BF16'];

const today = () => new Date().toLocaleDateString('sv-SE');

function optionalNumber(raw: string): number | null {
  const value = Number(raw.replace(',', '.'));
  return raw.trim() && Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * Карта, которой нет ни в каталоге, ни в gpu-specs: добавляем по минимуму – название и память.
 * Остальные характеристики можно дописать позже в каталоге, для стенда они не обязательны.
 */
export default function GpuQuickAddDialog({
  open,
  initial,
  onClose,
  onAdded,
}: {
  open: boolean;
  /** Что уже известно: введённое название или найденное в gpu-specs – недостающее дописать. */
  initial: Partial<GpuInput>;
  onClose: () => void;
  onAdded: (gpu: Gpu) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto [--dialog-pad:2rem] sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Добавить карту вручную</DialogTitle>
          <DialogDescription>
            Нужны характеристики, без которых сервис не посчитает скорость и энергопотребление. Все
            они есть в спецификации карты.
          </DialogDescription>
        </DialogHeader>
        {open && <GpuQuickAddForm initial={initial} onClose={onClose} onAdded={onAdded} />}
      </DialogContent>
    </Dialog>
  );
}

const text = (value: number | null | undefined) => (value == null ? '' : String(value));

function GpuQuickAddForm({
  initial,
  onClose,
  onAdded,
}: {
  initial: Partial<GpuInput>;
  onClose: () => void;
  onAdded: (gpu: Gpu) => void;
}) {
  const [name, setName] = useState((initial.name ?? '').trim());
  const [vramGb, setVramGb] = useState(text(initial.vramGb));
  const [formFactor, setFormFactor] = useState(
    FORM_FACTORS.includes(initial.formFactor ?? '') ? (initial.formFactor as string) : 'PCIe'
  );
  const [bandwidth, setBandwidth] = useState(text(initial.memoryBandwidthTbS));
  const [powerW, setPowerW] = useState(text(initial.powerW));
  const [tflopsFp16, setTflopsFp16] = useState(text(initial.tflopsFp16));
  const [formats, setFormats] = useState<string[]>(() => {
    const known = (initial.supportedPrecisions ?? '')
      .split(/[;,\s]+/)
      .map((item) => item.trim().toUpperCase())
      .filter((item) => gpuFormats.includes(item));
    return known.length ? known : DEFAULT_FORMATS;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function toggleFormat(format: string) {
    setFormats((prev) =>
      prev.includes(format) ? prev.filter((item) => item !== format) : [...prev, format]
    );
  }

  async function handleSubmit(event: FormEvent) {
    // Окно открыто поверх формы стенда – не отправляем её
    event.preventDefault();
    event.stopPropagation();
    if (saving) return;
    const vram = optionalNumber(vramGb);
    const bandwidthTbS = optionalNumber(bandwidth);
    const power = optionalNumber(powerW);
    // Без этих полей расчёт по карте невозможен – не пускаем её в каталог
    if (!name.trim()) return setError('Укажите название карты');
    if (vram == null) return setError('Укажите объём памяти в ГБ');
    if (bandwidthTbS == null)
      return setError('Укажите скорость памяти в ТБ/с – без неё не посчитать скорость');
    if (power == null)
      return setError('Укажите мощность карты в Вт – без неё не посчитать энергопотребление');
    if (formats.length === 0) return setError('Отметьте хотя бы один формат');

    const payload: GpuInput = {
      name: name.trim(),
      vramGb: vram,
      memoryBandwidthTbS: bandwidthTbS,
      tflopsFp16: optionalNumber(tflopsFp16),
      tflopsFp8: initial.tflopsFp8 ?? null,
      tflopsFp4: initial.tflopsFp4 ?? null,
      topsInt8: initial.topsInt8 ?? null,
      powerW: power,
      formFactor,
      priceRub: null,
      supportedPrecisions: gpuFormats.filter((item) => formats.includes(item)).join(', '),
      source: initial.source ? `${initial.source} + дополнено вручную` : 'введено вручную',
      sourceDate: today(),
      priceSource: 'нет данных',
      priceDate: today(),
    };
    setError('');
    setSaving(true);
    try {
      onAdded(await api.createGpu(payload));
    } catch (cause) {
      const apiError = getApiError(cause);
      const details = Object.values(apiError.fieldErrors ?? {}).join(' · ');
      const message = apiError.message || 'Не удалось добавить карту';
      setError(details ? `${message}: ${details}` : message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[2fr_1fr]">
        <Field>
          <FieldLabel htmlFor="gpu-quick-name">Название</FieldLabel>
          <Input
            id="gpu-quick-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="MetaX C500"
            maxLength={255}
            autoFocus={!name}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="gpu-quick-vram">Память, ГБ</FieldLabel>
          <Input
            id="gpu-quick-vram"
            inputMode="decimal"
            value={vramGb}
            onChange={(event) => setVramGb(event.target.value)}
            placeholder="64"
            autoFocus={Boolean(name)}
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="gpu-quick-bw">Скорость памяти, ТБ/с</FieldLabel>
          <Input
            id="gpu-quick-bw"
            inputMode="decimal"
            value={bandwidth}
            onChange={(event) => setBandwidth(event.target.value)}
            placeholder="1,8"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="gpu-quick-power">Мощность (TDP), Вт</FieldLabel>
          <Input
            id="gpu-quick-power"
            inputMode="decimal"
            value={powerW}
            onChange={(event) => setPowerW(event.target.value)}
            placeholder="450"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="gpu-quick-form">Форм-фактор</FieldLabel>
          <Select value={formFactor} onValueChange={setFormFactor}>
            <SelectTrigger id="gpu-quick-form">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FORM_FACTORS.map((item) => (
                <SelectItem key={item} value={item}>
                  {item}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="gpu-quick-fp16">FP16, TFLOPS</FieldLabel>
          <Input
            id="gpu-quick-fp16"
            inputMode="decimal"
            value={tflopsFp16}
            onChange={(event) => setTflopsFp16(event.target.value)}
            placeholder="необязательно"
          />
        </Field>
      </div>

      <Field>
        <span className="flex items-center gap-1.5">
          <FieldLabel>Форматы, которые карта считает аппаратно</FieldLabel>
          <InfoHint>
            По ним в тесте предлагаются точности весов и KV-кэша. Если не уверены – оставьте FP16 и
            BF16.
          </InfoHint>
        </span>
        <div className="flex flex-wrap gap-1.5">
          {gpuFormats.map((format) => {
            const active = formats.includes(format);
            return (
              <button
                key={format}
                type="button"
                aria-pressed={active}
                onClick={() => toggleFormat(format)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'border-primary bg-primary/10 text-foreground'
                    : 'border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                {format}
              </button>
            );
          })}
        </div>
      </Field>

      {error && <FieldError>{error}</FieldError>}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          Отмена
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? 'Добавляем…' : 'Добавить и выбрать'}
        </Button>
      </DialogFooter>
    </form>
  );
}
