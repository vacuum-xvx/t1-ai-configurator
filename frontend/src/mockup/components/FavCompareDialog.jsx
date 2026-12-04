// Быстрое сравнение избранного одного типа (модели, GPU, платформы, сборки) — характеристики рядом.
// Лучшее значение в строке подсвечено зелёным: для «больше — лучше» максимум, для «меньше — лучше» минимум.
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { ModelLogo } from './ModelLogo';
import { GpuVendorLogo } from './VendorLogo';

// [подпись, поле или функция, лучше: 'max' | 'min' | null, единица]
const SPECS = {
  models: [
    ['Параметров, млрд', 'n', null],
    ['Активных, млрд', 'nAct', 'min'],
    ['Слоёв', 'layers', null],
    ['KV-голов', 'kvHeads', 'min'],
    ['Контекст, ток.', 'context', 'max'],
    ['Точности', 'precisions', null],
  ],
  gpus: [
    ['Производитель', 'vendor', null],
    ['Память, ГБ', 'memory', 'max'],
    ['Скорость (H200 = 1)', 'speedFactor', 'max'],
    ['FP8', 'fp8', null],
    ['Форм-фактор', 'form', null],
    ['TDP, Вт', 'tdp', 'min'],
    ['Цена, млн ₽', 'price', 'min'],
    [
      'Тесты',
      (r) => (r.tested === 'verified' ? 'есть' : r.tested === 'sim' ? 'симулятор' : 'нет'),
      null,
    ],
  ],
  platforms: [
    ['Слотов под GPU', 'slots', 'max'],
    ['Форм-фактор', 'form', null],
    ['NVLink', 'nvlink', null],
    ['Цена, млн ₽', 'price', 'min'],
    ['CPU и память', 'cpuInfo', null],
  ],
  builds: [
    ['GPU', 'gpu', null],
    ['Платформа', 'platform', null],
    ['Карт в сервере', 'cardsPerServer', null],
    ['Серверов', 'servers', 'min'],
    ['Карт всего', (r) => (r.cardsPerServer || 0) * (r.servers || 0), null],
    ['Тесты', (r) => r.tests || 'нет', null],
  ],
};

// «70,6», «128 000» → число; пусто или не число → NaN
function toNum(v) {
  if (typeof v === 'number') return v;
  return (
    Number(
      String(v ?? '')
        .replace(/\s/g, '')
        .replace(',', '.')
    ) || NaN
  );
}

export function FavCompareDialog({ kind, title, rows, onClose }) {
  const specs = SPECS[kind] || [];
  return (
    <Dialog open={Boolean(rows)} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="dialog-flush sm:max-w-[min(920px,calc(100vw-2rem))] p-0 gap-0 overflow-hidden">
        <DialogTitle className="px-5 pt-5 pb-3 text-base">Сравнение · {title}</DialogTitle>
        {rows && (
          <div className="overflow-x-auto px-5 pb-5">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr>
                  <th className="w-[180px]" />
                  {rows.map((r) => (
                    <th key={r.name} className="p-2.5 text-left align-bottom min-w-[150px]">
                      <span className="flex items-center gap-2">
                        {kind === 'models' ? (
                          <ModelLogo name={r.name} size={24} />
                        ) : (
                          <GpuVendorLogo
                            vendorOrName={
                              kind === 'gpus' ? `${r.vendor} ${r.name}` : r.gpu || r.name
                            }
                            size={24}
                          />
                        )}
                        <span className="font-semibold text-slate-900 leading-tight">{r.name}</span>
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {specs.map(([label, field, best]) => {
                  const values = rows.map((r) =>
                    typeof field === 'function' ? field(r) : r[field]
                  );
                  const nums = values.map(toNum);
                  const valid = nums.filter((n) => !Number.isNaN(n));
                  const target =
                    best && valid.length > 1 && new Set(valid).size > 1
                      ? best === 'max'
                        ? Math.max(...valid)
                        : Math.min(...valid)
                      : null;
                  return (
                    <tr key={label} className="border-t border-slate-100">
                      <td className="py-2.5 pr-3 text-slate-500">{label}</td>
                      {values.map((v, i) => (
                        <td
                          key={rows[i].name}
                          className={`p-2.5 tabular-nums ${
                            target !== null && nums[i] === target
                              ? 'bg-emerald-50 text-emerald-800 font-semibold rounded-md'
                              : 'text-slate-900'
                          }`}
                        >
                          {v === '' || v == null ? (
                            <span className="text-slate-400">нет данных</span>
                          ) : typeof v === 'number' ? (
                            v.toLocaleString('ru-RU')
                          ) : (
                            v
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
