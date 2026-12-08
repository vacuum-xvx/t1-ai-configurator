import { Controller, useWatch, type UseFormReturn } from 'react-hook-form';
import { Link } from 'react-router';
import type { Gpu, GpuConfiguration, ServerPlatform } from '@/api-types';
import type { CalculationForm } from '@/calculation-form';
import GpuPicker from '@/components/catalog/GpuPicker';
import { Card } from '@/components/ui/card';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

const selectClass =
  'h-10 w-full rounded-lg border border-input bg-background px-2.5 aria-invalid:border-destructive';

export default function OwnEquipmentFields({
  form,
  builds,
  gpus,
  platforms,
  loading,
  onGpuAdded,
}: {
  form: UseFormReturn<CalculationForm>;
  builds: GpuConfiguration[];
  gpus: Gpu[];
  platforms: ServerPlatform[];
  loading: boolean;
  /** GPU найден в gpu-specs и добавлен в каталог. */
  onGpuAdded?: (gpu: Gpu) => void;
}) {
  const [mode, configuration, platform] = useWatch({
    control: form.control,
    name: ['equipment_mode', 'configuration', 'server_platform'],
  });
  const { errors } = form.formState;
  const build = builds.find((item) => String(item.id) === configuration);
  const maxCards = platforms.find(({ id }) => String(id) === platform)?.gpuSlots ?? 4000;

  return (
    <Card className="gap-4 overflow-visible rounded-xl border-border bg-background p-5 shadow-none">
      <h3 className="text-lg font-bold">Своё оборудование</h3>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field>
          <FieldLabel htmlFor="equipment-mode">Источник оборудования</FieldLabel>
          <select id="equipment-mode" className={selectClass} {...form.register('equipment_mode')}>
            <option value="manual">Ввести вручную</option>
            <option value="catalog">Сборка из каталога</option>
          </select>
        </Field>
        {mode === 'catalog' ? (
          <Field data-invalid={!!errors.configuration} className="lg:col-span-2">
            <FieldLabel htmlFor="configuration">Сборка</FieldLabel>
            <select
              id="configuration"
              value={configuration}
              className={selectClass}
              disabled={loading}
              aria-invalid={!!errors.configuration}
              aria-describedby={errors.configuration ? 'configuration-error' : undefined}
              {...form.register('configuration', {
                validate: (value) =>
                  form.getValues('equipment_mode') !== 'catalog' ||
                  builds.some(({ id }) => String(id) === value) ||
                  'Выберите сборку из каталога',
                onChange: (event) => {
                  const selected = builds.find(({ id }) => String(id) === event.target.value);
                  if (selected?.modelId != null) form.setValue('model', String(selected.modelId));
                  if (selected?.weightsPrecision)
                    form.setValue('weight_precision', selected.weightsPrecision);
                  if (selected?.kvPrecision) form.setValue('kv_precision', selected.kvPrecision);
                },
              })}
            >
              <option value="">{loading ? 'Загрузка…' : 'Выберите сборку'}</option>
              {builds.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <FieldError id="configuration-error">{errors.configuration?.message}</FieldError>
            {!loading && !builds.length && (
              <FieldDescription>
                В каталоге пока нет сборок. Можно ввести оборудование вручную.
              </FieldDescription>
            )}
            {build && (
              <FieldDescription>
                {[
                  build.gpuName,
                  build.platformName,
                  build.cardsPerServer != null ? 'GPU на сервер: ' + build.cardsPerServer : null,
                  build.servers != null ? 'Серверов: ' + build.servers : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                {Array.isArray(build.testIds) && build.testIds.length > 0 && (
                  <span className="mt-1 flex flex-wrap gap-2">
                    {build.testIds.map((id) => (
                      <Link key={id} to={'/tests/' + id} className="text-link hover:underline">
                        Тест № {id}
                      </Link>
                    ))}
                  </span>
                )}
              </FieldDescription>
            )}
          </Field>
        ) : (
          <>
            <Field data-invalid={!!errors.gpu}>
              <FieldLabel htmlFor="own-gpu">GPU</FieldLabel>
              <Controller
                name="gpu"
                control={form.control}
                rules={{
                  validate: (value) =>
                    form.getValues('equipment_mode') !== 'manual' ||
                    gpus.some(({ id }) => String(id) === value) ||
                    'Выберите GPU',
                }}
                render={({ field }) => (
                  <GpuPicker
                    id="own-gpu"
                    gpus={gpus}
                    value={field.value && field.value !== 'auto' ? Number(field.value) : null}
                    onChange={(gpuId) => field.onChange(gpuId == null ? 'auto' : String(gpuId))}
                    onGpuAdded={onGpuAdded}
                    invalid={!!errors.gpu}
                    describedBy={errors.gpu ? 'own-gpu-error' : undefined}
                  />
                )}
              />
              <FieldError id="own-gpu-error">{errors.gpu?.message}</FieldError>
            </Field>
            <Field data-invalid={!!errors.server_platform}>
              <FieldLabel htmlFor="own-platform">Серверная платформа</FieldLabel>
              <select
                id="own-platform"
                value={platform}
                className={selectClass}
                aria-invalid={!!errors.server_platform}
                aria-describedby={errors.server_platform ? 'own-platform-error' : undefined}
                {...form.register('server_platform')}
              >
                <option value="auto">Без платформы</option>
                {platforms.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
              <FieldError id="own-platform-error">{errors.server_platform?.message}</FieldError>
              {platform === 'auto' && (
                <FieldDescription>В мощности сервера учитываются только GPU.</FieldDescription>
              )}
            </Field>
            <Field data-invalid={!!errors.cards_per_server}>
              <FieldLabel htmlFor="own-cards">GPU на сервер</FieldLabel>
              <Input
                id="own-cards"
                type="number"
                step="any"
                inputMode="numeric"
                aria-invalid={!!errors.cards_per_server}
                aria-describedby={errors.cards_per_server ? 'own-cards-error' : undefined}
                {...form.register('cards_per_server', {
                  validate: (value) =>
                    form.getValues('equipment_mode') !== 'manual' ||
                    (Number.isInteger(Number(value)) &&
                      Number(value) >= 1 &&
                      Number(value) <= maxCards) ||
                    'Введите целое число от 1 до ' + maxCards,
                })}
              />
              <FieldError id="own-cards-error">{errors.cards_per_server?.message}</FieldError>
            </Field>
            <Field data-invalid={!!errors.existing_servers}>
              <FieldLabel htmlFor="own-servers">Имеющихся серверов</FieldLabel>
              <Input
                id="own-servers"
                type="number"
                step="any"
                inputMode="numeric"
                aria-invalid={!!errors.existing_servers}
                aria-describedby={errors.existing_servers ? 'own-servers-error' : undefined}
                {...form.register('existing_servers', {
                  validate: (value) =>
                    form.getValues('equipment_mode') !== 'manual' ||
                    (Number.isInteger(Number(value)) &&
                      Number(value) >= 1 &&
                      Number(value) <= 500) ||
                    'Введите целое число от 1 до 500',
                })}
              />
              <FieldError id="own-servers-error">{errors.existing_servers?.message}</FieldError>
            </Field>
          </>
        )}
        <Field data-invalid={!!errors.existing_racks}>
          <FieldLabel htmlFor="own-racks">Имеющихся стоек</FieldLabel>
          <Input
            id="own-racks"
            type="number"
            step="any"
            inputMode="numeric"
            placeholder="Необязательно"
            aria-invalid={!!errors.existing_racks}
            aria-describedby={errors.existing_racks ? 'own-racks-error' : undefined}
            {...form.register('existing_racks', {
              validate: (value) =>
                value === '' ||
                (Number.isInteger(Number(value)) &&
                  Number(value) >= 1 &&
                  Number(value) <= 2147483647) ||
                'Введите положительное целое число',
            })}
          />
          <FieldError id="own-racks-error">{errors.existing_racks?.message}</FieldError>
        </Field>
      </div>
    </Card>
  );
}
