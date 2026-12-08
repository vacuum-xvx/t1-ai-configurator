// Поле «Варианты весов» в карточке модели: чипы «BF16», «FP8», «INT4 · AWQ» вместо двух полей
// «Точность весов» и «Метод квантования», которые на деле описывали одно и то же.
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { weightFormats } from '@/components/catalog/catalogFormats';
import { Button } from '@/components/ui/button';
import {
  decodeVariants,
  encodeVariants,
  methodsByPrecision,
  variantLabel,
  type WeightVariant,
} from '@/lib/weightVariants';

const selectClass = 'h-8 rounded-lg border border-input bg-transparent px-2 text-sm';

export default function WeightVariantsField({
  id,
  value,
  onChange,
  onBlur,
  invalid,
  describedBy,
}: {
  id: string;
  value: unknown;
  onChange: (value: string) => void;
  onBlur: () => void;
  invalid?: boolean;
  describedBy?: string;
}) {
  const variants = decodeVariants(value);
  const [precision, setPrecision] = useState('BF16');
  const [method, setMethod] = useState('');
  const methods = methodsByPrecision[precision] ?? [];
  const candidate = { precision, method: methods.includes(method) ? method : null };
  const exists = variants.some(
    (item) => item.precision === candidate.precision && item.method === candidate.method
  );

  const update = (next: WeightVariant[]) => {
    onChange(encodeVariants(next));
    onBlur();
  };

  return (
    <div
      className={`flex flex-col gap-2 rounded-lg border p-2 ${invalid ? 'border-destructive' : 'border-input'}`}
    >
      <div className="flex min-h-7 flex-wrap gap-1.5" aria-live="polite">
        {variants.length ? (
          variants.map((item) => (
            <span
              key={variantLabel(item)}
              className="inline-flex items-center gap-1 rounded-md bg-muted py-0.5 pr-1 pl-2 text-sm font-medium"
            >
              {variantLabel(item)}
              <button
                type="button"
                aria-label={'Убрать ' + variantLabel(item)}
                onClick={() => update(variants.filter((other) => other !== item))}
                className="grid size-5 place-items-center rounded text-muted-foreground hover:bg-background hover:text-foreground"
              >
                <Icon icon="solar:close-linear" className="size-4" aria-hidden="true" />
              </button>
            </span>
          ))
        ) : (
          <span className="py-0.5 text-sm text-muted-foreground">
            Добавьте хотя бы один вариант
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select
          id={id}
          aria-label="Разрядность весов"
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          value={precision}
          onChange={(event) => {
            setPrecision(event.target.value);
            setMethod('');
          }}
          className={selectClass}
        >
          {weightFormats.map((format) => (
            <option key={format} value={format}>
              {format}
            </option>
          ))}
        </select>
        {methods.length > 0 && (
          <select
            aria-label="Метод квантования"
            value={method}
            onChange={(event) => setMethod(event.target.value)}
            className={selectClass}
          >
            <option value="">Метод не указан</option>
            {methods.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        )}
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={exists}
          onClick={() => update([...variants, candidate])}
        >
          <Icon icon="solar:add-circle-linear" aria-hidden="true" />
          {exists ? 'Уже есть' : 'Добавить'}
        </Button>
      </div>
    </div>
  );
}
