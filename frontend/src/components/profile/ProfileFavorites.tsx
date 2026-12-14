import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router';
import { api } from '@/api';
import type { AiModel, BenchmarkTest, Gpu, GpuConfiguration, ServerPlatform } from '@/api-types';
import type { CalculationForm } from '@/calculation-form';
import FavoriteButton from '@/components/profile/FavoriteButton';
import ModelLogo from '@/components/ModelLogo';
import GpuVendorLogo from '@/components/GpuVendorLogo';
import type { LayoutContext } from '@/components/ui/Layout';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatTestGpu, formatTestNumber } from '@/components/tests/testFields';
import type { FavoriteKind } from '@/lib/profilePreferences';

const groups = [
  { kind: 'model', label: 'Модели' },
  { kind: 'gpu', label: 'GPU' },
  { kind: 'platform', label: 'Платформы' },
  { kind: 'config', label: 'Сборки' },
  { kind: 'test', label: 'Тесты скорости' },
] as const;

const compareLimit = 4;
const number = formatTestNumber;
type Entry = {
  id: number;
  name: string;
  details: string;
  fields: Record<string, string>;
  copiedForm?: Partial<CalculationForm>;
};
type Catalog = {
  model: AiModel[];
  gpu: Gpu[];
  platform: ServerPlatform[];
  config: GpuConfiguration[];
  test: BenchmarkTest[];
};

function entriesFor(kind: FavoriteKind, catalog: Partial<Catalog>): Entry[] {
  switch (kind) {
    case 'model':
      return (catalog.model ?? []).map((row) => ({
        id: row.id,
        name: row.name,
        details:
          number(row.paramsMrd) + ' млрд параметров · контекст ' + number(row.maxContextTokens),
        fields: {
          'Параметров, млрд': number(row.paramsMrd),
          'Контекст, токенов': number(row.maxContextTokens),
          Слои: number(row.layersCount),
          'KV-головы': number(row.kvHeads),
        },
        copiedForm: { model: String(row.id) },
      }));
    case 'gpu':
      return (catalog.gpu ?? []).map((row) => ({
        id: row.id,
        name: row.name,
        details: [number(row.vramGb) + ' ГБ', row.formFactor].filter(Boolean).join(' · '),
        fields: {
          'Память, ГБ': number(row.vramGb),
          'Форм-фактор': row.formFactor || '–',
          'TDP, Вт': number(row.powerW),
          'Цена, ₽': number(row.priceRub),
        },
        copiedForm: { gpu: String(row.id) },
      }));
    case 'platform':
      return (catalog.platform ?? []).map((row) => ({
        id: row.id,
        name: row.name,
        details: [row.manufacturer, number(row.gpuSlots) + ' слотов GPU', row.gpuFormFactor]
          .filter(Boolean)
          .join(' · '),
        fields: {
          'Слоты GPU': number(row.gpuSlots),
          'Форм-фактор GPU': row.gpuFormFactor || '–',
          'Высота, U': number(row.heightU),
          'Цена без GPU, ₽': number(row.priceWithoutGpuRub),
        },
        copiedForm: { server_platform: String(row.id) },
      }));
    case 'config':
      return (catalog.config ?? []).map((row) => ({
        id: row.id,
        name: row.name,
        details: [row.gpuName, row.platformName, row.modelName].filter(Boolean).join(' · '),
        fields: {
          Модель: row.modelName || '–',
          GPU: row.gpuName || '–',
          Платформа: row.platformName || '–',
          'Карт на сервер': number(row.cardsPerServer),
          Серверов: number(row.servers),
        },
        copiedForm: { equipment_mode: 'catalog', configuration: String(row.id) },
      }));
    case 'test':
      return (catalog.test ?? []).map((row) => ({
        id: row.id,
        name: row.modelName || 'Тест № ' + row.id,
        details: formatTestGpu(row.gpuName, row.gpuCount),
        fields: {},
      }));
  }
}

const loaders: { [K in FavoriteKind]: (signal?: AbortSignal) => Promise<Catalog[K]> } = {
  model: api.getModels,
  gpu: api.getGpus,
  platform: api.getPlatforms,
  config: api.getConfigurations,
  test: api.getTests,
};

export default function ProfileFavorites() {
  const {
    profilePreferences: { favorites },
  } = useOutletContext<LayoutContext>();
  const [data, setData] = useState<{ catalog: Partial<Catalog>; failed: FavoriteKind[] } | null>(
    null
  );
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<{ kind: FavoriteKind; ids: number[] } | null>(null);
  const [comparison, setComparison] = useState<{ label: string; rows: Entry[] } | null>(null);
  const favoriteTotal = Object.values(favorites).reduce((total, ids) => total + ids.length, 0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const catalog: Partial<Catalog> = {};
    const failed: FavoriteKind[] = [];

    async function load<K extends FavoriteKind>(kind: K) {
      try {
        const fetchEntries: (signal?: AbortSignal) => Promise<Catalog[K]> = loaders[kind];
        catalog[kind] = await fetchEntries(signal);
      } catch {
        failed.push(kind);
      }
    }

    void Promise.all(
      groups.filter(({ kind }) => favorites[kind].length).map(({ kind }) => load(kind))
    ).then(() => {
      if (!signal.aborted) setData({ catalog, failed });
    });
    return () => controller.abort();
  }, [favorites, attempt]);

  if (!favoriteTotal) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-background p-8 text-center sm:p-10">
        <h2 className="text-base font-semibold">В избранном пусто</h2>
        <p className="max-w-sm text-muted-foreground">
          Отмечайте звёздочкой позиции в каталоге и тесты скорости.
        </p>
        <Button asChild variant="outline" className="mt-1">
          <Link to="/catalog">Перейти в каталог</Link>
        </Button>
      </div>
    );
  }
  if (!data)
    return (
      <p role="status" className="text-muted-foreground">
        Загружаем избранное…
      </p>
    );

  return (
    <div className="flex flex-col gap-5">
      {data.failed.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3">
          <p role="alert">Не удалось загрузить часть избранного.</p>
          <Button variant="outline" size="sm" onClick={() => setAttempt((value) => value + 1)}>
            Повторить
          </Button>
        </div>
      )}
      {groups
        .filter(({ kind }) => favorites[kind].length && !data.failed.includes(kind))
        .map(({ kind, label }) => {
          const rows = entriesFor(kind, data.catalog).filter(({ id }) =>
            favorites[kind].includes(id)
          );
          const missing = favorites[kind].filter((id) => !rows.some((row) => row.id === id));
          const selected =
            picked?.kind === kind ? rows.filter(({ id }) => picked.ids.includes(id)) : [];
          return (
            <section key={kind} className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">
                  {label} · {rows.length}
                </h2>
                {kind !== 'test' && rows.length > 1 && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={selected.length === 1}
                    onClick={() =>
                      setComparison({
                        label,
                        rows: selected.length ? selected : rows.slice(0, compareLimit),
                      })
                    }
                  >
                    {selected.length
                      ? 'Сравнить · ' + selected.length
                      : 'Сравнить до ' + Math.min(rows.length, compareLimit)}
                  </Button>
                )}
              </div>
              <ul className="divide-y divide-border rounded-2xl border border-border bg-background">
                {rows.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                    {kind !== 'test' && rows.length > 1 && (
                      <input
                        type="checkbox"
                        aria-label={'Сравнить: ' + row.name}
                        className="size-4 accent-primary"
                        checked={selected.includes(row)}
                        onChange={() =>
                          setPicked((previous) => {
                            const ids = previous?.kind === kind ? previous.ids : [];
                            return {
                              kind,
                              ids: ids.includes(row.id)
                                ? ids.filter((id) => id !== row.id)
                                : [...ids, row.id].slice(-compareLimit),
                            };
                          })
                        }
                      />
                    )}
                    <FavoriteButton kind={kind} id={row.id} label={row.name} />
                    {(kind === 'model' || kind === 'test') && (
                      <ModelLogo name={row.name} size={28} />
                    )}
                    {kind === 'gpu' && <GpuVendorLogo name={row.name} size={28} />}
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-semibold">{row.name}</p>
                      {row.details && <p className="text-muted-foreground">{row.details}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button asChild variant="outline" size="sm">
                        <Link
                          to={
                            kind === 'test'
                              ? '/tests/' + row.id
                              : '/catalog?' + new URLSearchParams({ tab: kind, q: row.name })
                          }
                        >
                          {kind === 'test' ? 'Открыть' : 'В каталоге'}
                        </Link>
                      </Button>
                      {row.copiedForm && (
                        <Button asChild variant="outline" size="sm">
                          <Link
                            to={kind === 'config' ? '/own' : '/'}
                            state={{ copiedForm: row.copiedForm }}
                          >
                            Рассчитать
                          </Link>
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
                {missing.map((id) => (
                  <li key={id} className="flex items-center gap-3 px-4 py-3 text-muted-foreground">
                    <FavoriteButton kind={kind} id={id} label={'запись № ' + id} />
                    Запись № {id} недоступна
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      <Dialog
        open={Boolean(comparison)}
        onOpenChange={(open) => {
          if (!open) setComparison(null);
        }}
      >
        {comparison && (
          <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-4xl">
            <DialogHeader>
              <DialogTitle>Сравнение · {comparison.label}</DialogTitle>
            </DialogHeader>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Характеристика</TableHead>
                  {comparison.rows.map(({ id, name }) => (
                    <TableHead key={id} scope="col">
                      {name}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {Object.keys(comparison.rows[0].fields).map((field) => (
                  <TableRow key={field}>
                    <th scope="row" className="p-2 text-left font-medium">
                      {field}
                    </th>
                    {comparison.rows.map(({ id, fields }) => (
                      <TableCell key={id}>{fields[field]}</TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
