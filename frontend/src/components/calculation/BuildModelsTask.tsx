// «Что потянет сборка»: заказчик пришёл со своим сервером – показываем, какие LLM на нём
// запустятся и с какой скоростью. Сборка из каталога (с картами) или просто GPU × количество.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, getApiError } from '@/api';
import type { Gpu, ServerPlatform } from '@/api-types';
import { GpuModelsPanel } from '@/components/catalog/GpuModelsDialog';
import GpuPicker from '@/components/catalog/GpuPicker';
import { Field, FieldLabel } from '@/components/ui/field';
import { InfoHint } from '@/components/ui/info-hint';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

type Source = 'build' | 'gpu';

export default function BuildModelsTask({ taskPicker }: { taskPicker: React.ReactNode }) {
  const navigate = useNavigate();
  const [catalog, setCatalog] = useState<{ builds: ServerPlatform[]; gpus: Gpu[] } | null>(null);
  const [error, setError] = useState('');
  const [source, setSource] = useState<Source>('build');
  const [buildId, setBuildId] = useState('');
  const [gpuId, setGpuId] = useState('');
  const [cards, setCards] = useState('8');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let builds: ServerPlatform[] = [];
    let gpus: Gpu[] = [];
    let selectedDefault = false;

    const sync = () => {
      if (signal.aborted || (!builds.length && !gpus.length)) return;
      setCatalog({ builds, gpus });
      if (!selectedDefault && builds.length > 0) {
        selectedDefault = true;
        setBuildId(String(builds[0].id));
      }
    };

    const platformsPromise = api
      .loadProgressive<ServerPlatform>('platforms', '/platforms', {
        firstChunk: 48,
        nextChunk: 80,
        signal,
        onProgress: (platforms, done) => {
          builds = platforms.filter(({ gpuId }) => gpuId != null);
          if (done && !builds.length && !selectedDefault) {
            selectedDefault = true;
            setSource('gpu');
          }
          sync();
        },
      })
      .catch((cause) => {
        if (!signal.aborted) setError(getApiError(cause).message);
      });

    const gpusPromise = api
      .loadProgressive<Gpu>('gpus', '/gpus', {
        firstChunk: 48,
        nextChunk: 80,
        signal,
        onProgress: (items) => {
          gpus = items;
          sync();
        },
      })
      .catch((cause) => {
        if (!signal.aborted) setError(getApiError(cause).message);
      });

    void Promise.allSettled([platformsPromise, gpusPromise]).then(() => {
      if (!signal.aborted) sync();
    });
    return () => controller.abort();
  }, []);

  const build = catalog?.builds.find(({ id }) => String(id) === buildId);
  const gpu =
    source === 'build'
      ? catalog?.gpus.find(({ id }) => id === build?.gpuId)
      : catalog?.gpus.find(({ id }) => String(id) === gpuId);
  const cardCount =
    source === 'build' ? Math.max(1, build?.gpuCount ?? build?.gpuSlots ?? 1) : Number(cards);

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 p-4 sm:p-6">
      {taskPicker}
      <section className="grid gap-4 rounded-2xl border bg-background p-5 sm:p-6">
        <div>
          <h2 className="text-lg font-semibold">Что потянет сборка</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Какие модели каталога запустятся на оборудовании заказчика и с какой скоростью. Нажмите
            на модель – проверим её под нагрузку из ТЗ.
          </p>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive-text">
            {error}
          </p>
        ) : !catalog ? (
          <p className="text-sm text-muted-foreground">Загружаем каталог…</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-end">
            <ToggleGroup
              type="single"
              variant="outline"
              value={source}
              onValueChange={(value) => value && setSource(value as Source)}
              aria-label="Что указать"
            >
              <ToggleGroupItem value="build" disabled={!catalog.builds.length}>
                Сборка из каталога
              </ToggleGroupItem>
              <ToggleGroupItem value="gpu">Только GPU</ToggleGroupItem>
            </ToggleGroup>
            {source === 'build' ? (
              <Field>
                <FieldLabel htmlFor="build-models-build">Сборка с картами</FieldLabel>
                <select
                  id="build-models-build"
                  value={buildId}
                  onChange={(event) => setBuildId(event.target.value)}
                  className="h-9 rounded-md border bg-background px-3 text-sm"
                >
                  {catalog.builds.map(({ id, name, gpuName, gpuCount, gpuSlots, customer }) => (
                    <option key={id} value={id}>
                      {[name, `${gpuCount ?? gpuSlots} × ${gpuName ?? 'GPU'}`, customer]
                        .filter(Boolean)
                        .join(' · ')}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                <Field>
                  <FieldLabel htmlFor="build-models-gpu">GPU</FieldLabel>
                  <GpuPicker
                    id="build-models-gpu"
                    gpus={catalog.gpus}
                    value={gpuId ? Number(gpuId) : null}
                    onChange={(id) => setGpuId(id == null ? '' : String(id))}
                  />
                </Field>
                <Field>
                  <FieldLabel className="whitespace-nowrap">
                    Карт в сервере
                    <InfoHint label="Почему не больше 8">
                      Модель делится максимум на 8 карт одного сервера. Больше карт не даёт одной
                      копии больше памяти – только больше копий, а их считает полный расчёт.
                    </InfoHint>
                  </FieldLabel>
                  <ToggleGroup
                    type="single"
                    variant="outline"
                    value={cards}
                    onValueChange={(value) => value && setCards(value)}
                    aria-label="Карт в сервере"
                  >
                    {['1', '2', '4', '8'].map((value) => (
                      <ToggleGroupItem key={value} value={value} className="min-w-10">
                        {value}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </Field>
              </div>
            )}
          </div>
        )}
        {catalog && !catalog.builds.length && (
          <p className="text-sm text-muted-foreground">
            В каталоге нет сборок с картами.{' '}
            <Link to="/catalog?tab=platform" className="text-link hover:underline">
              Добавьте сборку заказчика
            </Link>{' '}
            или укажите только GPU.
          </p>
        )}
      </section>
      {gpu && gpu.id != null && (
        <section className="rounded-2xl border bg-background p-5 sm:p-6">
          <GpuModelsPanel
            key={`${gpu.id}-${cardCount}`}
            gpu={{ ...gpu, id: gpu.id }}
            cardsPerServer={cardCount}
            ramGb={source === 'build' ? build?.ramGb : undefined}
            platformName={source === 'build' ? build?.name : undefined}
            showHeader
            onSelectModel={(modelId, precision, load) =>
              navigate('/?task=check', {
                state: {
                  autoRun: true,
                  copiedForm: {
                    model: String(modelId),
                    ...load,
                    weight_precision: precision,
                    equipment_mode: 'manual',
                    server_platform: source === 'build' && build ? String(build.id) : 'auto',
                    gpu: String(gpu.id),
                    cards_per_server: String(cardCount),
                    existing_servers: String(
                      (source === 'build' ? build?.serverCount : undefined) ?? 1
                    ),
                  },
                },
              })
            }
          />
        </section>
      )}
    </div>
  );
}
