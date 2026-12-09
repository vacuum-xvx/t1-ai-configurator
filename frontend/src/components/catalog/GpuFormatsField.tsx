// Поле «Форматы и производительность» в карточке GPU: по строке на разрядность – какие форматы карта
// умеет и её пиковую производительность (TFLOPS, для INT8 – TOPS). Раньше это были «Поддерживаемые форматы» и три поля «F FP16/FP8/FP4»,
// которые могли противоречить друг другу (FP8 отмечен, а TFLOPS FP8 пустые – карта отсеивается).
import {
  useController,
  type Control,
  type FieldValues,
  type RegisterOptions,
} from 'react-hook-form';
import { Input } from '@/components/ui/input';

/**
 * Группы совпадают с колонками производительности в каталоге и с тем, как их берёт расчёт.
 * INT8 – отдельно: целочисленные ядра считаются в TOPS, и их скорость не всегда равна FP8
 * (у A100 FP8 нет, у B300 INT8 в 30 раз медленнее).
 */
const GPU_FORMAT_GROUPS = [
  { title: '16 бит', formats: ['FP16', 'BF16'], perf: 'tflopsFp16', unit: 'TFLOPS' },
  { title: '8 бит', formats: ['FP8'], perf: 'tflopsFp8', unit: 'TFLOPS' },
  { title: '8 бит, целые', formats: ['INT8'], perf: 'topsInt8', unit: 'TOPS' },
  { title: '4 бита', formats: ['FP4', 'NVFP4'], perf: 'tflopsFp4', unit: 'TFLOPS' },
  { title: '32 бита', formats: ['FP32'], perf: null, unit: null },
] as const;

const splitFormats = (value: unknown) =>
  String(value ?? '')
    .split(/[;,/\s]+/)
    .map((format) => format.trim().toUpperCase())
    .filter(Boolean);

function PerformanceInput({
  name,
  control,
  rules,
  label,
  unit,
}: {
  name: string;
  control: Control<FieldValues>;
  rules: RegisterOptions<FieldValues>;
  label: string;
  unit: string;
}) {
  const { field, fieldState } = useController({ name, control, rules, defaultValue: '' });
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center gap-1.5">
        <Input
          {...field}
          value={field.value ?? ''}
          id={'catalog-' + name}
          type="number"
          step="any"
          inputMode="decimal"
          placeholder="–"
          aria-label={label}
          aria-invalid={!!fieldState.error}
          className="h-8 w-28"
        />
        <span className="w-11 text-xs text-muted-foreground">{unit}</span>
      </div>
      {fieldState.error && (
        <span className="text-xs text-destructive">{fieldState.error.message}</span>
      )}
    </div>
  );
}

export default function GpuFormatsField({
  control,
  formatsRules,
  tflopsRules,
}: {
  control: Control<FieldValues>;
  formatsRules: RegisterOptions<FieldValues>;
  tflopsRules: RegisterOptions<FieldValues>;
}) {
  const { field, fieldState } = useController({
    name: 'supportedPrecisions',
    control,
    rules: formatsRules,
    defaultValue: '',
  });
  const selected = splitFormats(field.value);
  const known = new Set<string>(GPU_FORMAT_GROUPS.flatMap(({ formats }) => [...formats]));
  // Форматы вне групп (например, INT4 из старых данных) не теряем
  const other = selected.filter((format) => !known.has(format));

  const toggle = (format: string) => {
    const next = selected.includes(format)
      ? selected.filter((item) => item !== format)
      : [...selected, format];
    field.onChange(next.join(';'));
    field.onBlur();
  };

  return (
    <div
      className={`flex flex-col divide-y divide-border rounded-lg border ${fieldState.error ? 'border-destructive' : 'border-input'}`}
    >
      {GPU_FORMAT_GROUPS.map((group) => (
        <div key={group.title} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2">
          <span className="w-24 text-sm text-muted-foreground">{group.title}</span>
          <div className="flex flex-1 flex-wrap gap-1.5">
            {group.formats.map((format) => {
              const on = selected.includes(format);
              return (
                <button
                  key={format}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(format)}
                  className={`rounded-md border px-2.5 py-1 text-sm font-medium transition-colors ${
                    on
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-input text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {format}
                </button>
              );
            })}
          </div>
          {group.perf && (
            <PerformanceInput
              name={group.perf}
              control={control}
              rules={tflopsRules}
              label={`Пиковая производительность ${group.title}, ${group.unit}`}
              unit={group.unit}
            />
          )}
        </div>
      ))}
      {other.length > 0 && (
        <p className="px-3 py-2 text-xs text-muted-foreground">Ещё указано: {other.join(', ')}</p>
      )}
      {fieldState.error && (
        <p className="px-3 py-1.5 text-xs text-destructive">{fieldState.error.message}</p>
      )}
    </div>
  );
}
