import type { ReactNode } from 'react';
import { Controller, useWatch, type UseFormReturn } from 'react-hook-form';
import type { Gpu, GpuConfiguration, ServerPlatform } from '@/api-types';
import type { CalculationForm } from '@/calculation-form';
import { displayText } from '@/lib/utils';
import GpuPicker from '@/components/catalog/GpuPicker';
import ConfigurationTestLinks from '@/components/tests/ConfigurationTestLinks';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

const selectClass =
  'h-10 w-full rounded-lg border border-input bg-background px-2.5 aria-invalid:border-destructive';

export default function OwnEquipmentFields({
  form,
  builds,
  gpus,
  platforms,
  loading,
  modelField,
  weightPrecisionField,
  onGpuAdded,
}: {
  form: UseFormReturn<CalculationForm>;
  builds: GpuConfiguration[];
  gpus: Gpu[];
  platforms: ServerPlatform[];
  loading: boolean;
  modelField: ReactNode;
  weightPrecisionField: ReactNode;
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
    <>
      <div className="w-full max-w-80">
        <Controller
          name="equipment_mode"
          control={form.control}
          render={({ field }) => (
            <OwnEquipmentOptions
              label="Источник оборудования"
              options={[
                { value: 'catalog', label: 'Из каталога' },
                { value: 'manual', label: 'Вручную' },
              ]}
              value={field.value}
              onChange={(value) => {
                field.onChange(value);
                form.clearErrors([
                  'configuration',
                  'gpu',
                  'server_platform',
                  'cards_per_server',
                  'existing_servers',
                ]);
              }}
            />
          )}
        />
      </div>
      {modelField}
      {mode === 'catalog' ? (
        <Field data-invalid={!!errors.configuration}>
          <FieldLabel htmlFor="configuration">Сборка</FieldLabel>
          <Controller
            name="configuration"
            control={form.control}
            rules={{
              validate: (value) =>
                form.getValues('equipment_mode') !== 'catalog' ||
                builds.some(({ id }) => String(id) === value) ||
                'Выберите сборку из каталога',
            }}
            render={({ field }) => (
              <Select
                name={field.name}
                value={build ? field.value : ''}
                disabled={loading}
                onValueChange={(value) => {
                  const selected = builds.find(({ id }) => String(id) === value);
                  field.onChange(selected ? value : '');
                  if (selected?.modelId != null) {
                    form.setValue('model', String(selected.modelId), { shouldValidate: true });
                  }
                  form.setValue('weight_precision', selected?.weightsPrecision ?? '');
                  form.clearErrors('weight_precision');
                  if (selected?.kvPrecision) form.setValue('kv_precision', selected.kvPrecision);
                }}
              >
                <SelectTrigger
                  id="configuration"
                  ref={field.ref}
                  onBlur={field.onBlur}
                  aria-invalid={!!errors.configuration}
                  aria-describedby={errors.configuration ? 'configuration-error' : undefined}
                >
                  <SelectValue placeholder={loading ? 'Загрузка…' : 'Выберите сборку'} />
                </SelectTrigger>
                <SelectContent position="popper" align="start">
                  {builds.length === 0 && (
                    <SelectItem disabled value="empty">
                      Нет доступных сборок
                    </SelectItem>
                  )}
                  {builds.map(({ id, name }) => (
                    <SelectItem key={id} value={String(id)}>
                      {name}
                    </SelectItem>
                  ))}
                  {build && <SelectItem value="clear">Сбросить выбор</SelectItem>}
                </SelectContent>
              </Select>
            )}
          />
          <FieldError id="configuration-error">{errors.configuration?.message}</FieldError>
          {!loading && !builds.length && (
            <FieldDescription>
              В каталоге пока нет сборок. Можно ввести оборудование вручную.
            </FieldDescription>
          )}
          {build && (
            <FieldDescription>
              {[
                displayText(build.gpuName),
                displayText(build.platformName),
                build.cardsPerServer != null ? 'GPU на сервер: ' + build.cardsPerServer : null,
                build.servers != null ? 'Серверов: ' + build.servers : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              {Array.isArray(build.testIds) && build.testIds.length > 0 && (
                <span className="mt-1 flex">
                  <ConfigurationTestLinks key={build.id} ids={build.testIds} />
                </span>
              )}
            </FieldDescription>
          )}
        </Field>
      ) : (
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
      )}
      {weightPrecisionField}
      {mode !== 'catalog' && (
        <div className="grid grid-cols-2 gap-3 @max-[256px]/own-form:grid-cols-1">
          <Field data-invalid={!!errors.cards_per_server}>
            <FieldLabel htmlFor="own-cards">Карт в сервере</FieldLabel>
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
            <FieldLabel htmlFor="own-servers">Серверов</FieldLabel>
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
                  (Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 500) ||
                  'Введите целое число от 1 до 500',
              })}
            />
            <FieldError id="own-servers-error">{errors.existing_servers?.message}</FieldError>
          </Field>
        </div>
      )}
    </>
  );
}

export function OwnEquipmentOptions({
  label,
  options,
  value,
  onChange,
  describedBy,
}: {
  label: string;
  options: { value: string; label: string; title?: string }[];
  value: string;
  onChange: (value: string) => void;
  describedBy?: string;
}) {
  return (
    <ToggleGroup
      type="single"
      value={value}
      onValueChange={(next) => next && onChange(next)}
      aria-label={label}
      aria-describedby={describedBy}
      className="w-full flex-wrap items-stretch justify-start gap-1 bg-muted p-1"
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          title={option.title}
          aria-label={option.title}
          className="h-8 flex-auto rounded-md px-2 text-xs data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-xs"
        >
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Конфигурация сервера одной строкой: «2 × Xeon 6430 · 1 024 ГБ ОЗУ · 2 × 3,84 ТБ NVMe · 2 × 100 GbE». */
function platformSummary(platform?: ServerPlatform) {
  if (!platform) return '';
  return [
    platform.cpuModel &&
      (platform.cpuCount != null ? platform.cpuCount + ' × ' : '') + platform.cpuModel,
    platform.ramGb != null && platform.ramGb.toLocaleString('ru-RU') + ' ГБ ОЗУ',
    platform.storage,
    platform.network,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function OwnEquipmentPlacementFields({
  form,
  platforms,
}: {
  form: UseFormReturn<CalculationForm>;
  platforms: ServerPlatform[];
}) {
  const [mode, platform] = useWatch({
    control: form.control,
    name: ['equipment_mode', 'server_platform'],
  });
  const { errors } = form.formState;

  return (
    <>
      {mode === 'manual' && (
        <Field className="col-span-full" data-invalid={!!errors.server_platform}>
          <FieldLabel htmlFor="own-platform">Серверная платформа</FieldLabel>
          <select
            id="own-platform"
            value={platform}
            className={selectClass}
            aria-invalid={!!errors.server_platform}
            aria-describedby={errors.server_platform ? 'own-platform-error' : undefined}
            {...form.register('server_platform', {
              // Сервер заказчика уже с картами – подставляем их, менять можно вручную
              onChange: (event: { target: { value: string } }) => {
                const server = platforms.find(({ id }) => String(id) === event.target.value);
                if (server?.gpuId == null) return;
                form.setValue('gpu', String(server.gpuId), { shouldValidate: true });
                form.setValue(
                  'cards_per_server',
                  String(server.gpuCount ?? server.gpuSlots ?? ''),
                  { shouldValidate: true }
                );
                if (server.serverCount != null) {
                  form.setValue('existing_servers', String(server.serverCount), {
                    shouldValidate: true,
                  });
                }
              },
            })}
          >
            <option value="auto">Без платформы</option>
            {platforms.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <FieldError id="own-platform-error">{errors.server_platform?.message}</FieldError>
          {platform === 'auto' ? (
            <FieldDescription>В мощности сервера учитываются только GPU.</FieldDescription>
          ) : (
            platformSummary(platforms.find(({ id }) => String(id) === platform)) && (
              <FieldDescription>
                {platformSummary(platforms.find(({ id }) => String(id) === platform))}
              </FieldDescription>
            )
          )}
        </Field>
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
    </>
  );
}
