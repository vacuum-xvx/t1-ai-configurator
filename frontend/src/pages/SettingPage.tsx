import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Controller, useForm, useFieldArray, useWatch } from 'react-hook-form';
import { api, getApiError } from '@/api';
import type { CostItem, Setting, SettingsVersion, SettingsVersionSummary } from '@/api-types';
import { toast } from 'sonner';
import { Icon } from '@iconify/react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { FieldError } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import { formatTestDate, testSourceLabel } from '@/components/tests/testFields';
import { cn, displayText, safeExternalUrl } from '@/lib/utils';
import { useIsDemo } from '@/lib/role';

const KEY_LABELS: Record<string, string> = {
  card_memory_share: 'Доля видеопамяти под модель',
  activation_runtime_reserve: 'Запас на активации',
  ttft_k: 'Поправка k для TTFT',
  tpot_k: 'Поправка k для TPOT',
  rps_reserve: 'Запас по RPS',
  n_plus_one: 'Запасной экземпляр (N+1)',
  rack_power_limit_kw: 'Лимит стойки',
  rack_units: 'Высота стойки',
  rack_reserved_units: 'Место под сеть и питание',
  cluster_network_gbps: 'Сеть между серверами копии',
  cluster_network_latency_us: 'Задержка сети между серверами',
  horizon_years: 'Горизонт TCO',
  pue: 'PUE',
  electricity_tariff: 'Тариф на электроэнергию без НДС',
  warranty_rate: 'Доля затрат на гарантию в год',
};

const GROUPS = {
  memory: { title: 'ПАМЯТЬ', keys: ['card_memory_share', 'activation_runtime_reserve'] },
  speed: {
    title: 'СКОРОСТЬ',
    keys: ['ttft_k', 'tpot_k', 'cluster_network_gbps', 'cluster_network_latency_us'],
  },
  scaling: {
    title: 'МАСШТАБИРОВАНИЕ',
    keys: ['rps_reserve', 'n_plus_one', 'rack_power_limit_kw', 'rack_units', 'rack_reserved_units'],
  },
  cost: {
    title: 'СТОИМОСТЬ',
    keys: ['pue', 'warranty_rate', 'horizon_years', 'electricity_tariff'],
  },
};

const COEFFICIENT_GROUPS: (keyof typeof GROUPS)[] = ['memory', 'speed', 'scaling'];

const COST_TYPES: Record<string, string> = {
  FIXED_PER_YEAR: 'руб. в год',
  PER_SERVER_PER_YEAR: 'руб. за сервер в год',
  PER_RACK_PER_YEAR: 'руб. за стойку в год',
  CAPEX_PERCENT_PER_YEAR: '% от CAPEX в год',
};

function costNameKey(item: Pick<CostItem, 'name'>) {
  return item.name.trim().toLowerCase();
}

const defaultSource = 'по умолчанию';

function sourceText(source?: string | null) {
  return displayText(source) ?? defaultSource;
}

function sourceDateLabel(setting?: Pick<Setting, 'sourceDate'>) {
  const rawDate = displayText(setting?.sourceDate);
  return rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate.split('-').reverse().join('.')
    : null;
}

function settingSource(setting?: Pick<Setting, 'source' | 'sourceDate'>) {
  return [testSourceLabel(setting?.source) ?? defaultSource, sourceDateLabel(setting)]
    .filter(Boolean)
    .join(' · ');
}

function SettingSource({
  setting,
  showDate = false,
}: {
  setting?: Pick<Setting, 'source' | 'sourceDate'>;
  showDate?: boolean;
}) {
  const label = testSourceLabel(setting?.source) ?? defaultSource;
  const href = safeExternalUrl(setting?.source);
  const date = sourceDateLabel(setting);

  return (
    <div className="min-w-0 text-xs leading-snug" title={settingSource(setting)}>
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className="inline-flex max-w-full items-center gap-1 rounded-full border border-primary/20 bg-primary/5 px-2 py-0.5 font-medium text-link hover:bg-primary/10 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span className="truncate">{new URL(href).hostname}</span>
          <Icon icon="solar:arrow-right-up-linear" className="size-3 shrink-0" aria-hidden="true" />
        </a>
      ) : (
        <span className={cn('wrap-break-word', label === defaultSource && 'text-muted-foreground')}>
          {label}
        </span>
      )}
      {showDate && date && <span className="mt-1 block text-muted-foreground">{date}</span>}
    </div>
  );
}

function VersionDiffCell({
  changed,
  className = '',
  children,
}: {
  changed: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <td
      className={cn(
        'px-1.5 py-2.5 align-middle',
        changed && 'bg-amber-100 text-amber-950 dark:bg-amber-900/50 dark:text-amber-100',
        className
      )}
    >
      {changed && <span className="sr-only">Отличается от текущей версии. </span>}
      {children}
    </td>
  );
}

export default function SettingsPage() {
  // Жюри видит коэффициенты и версии, но не сохраняет
  const readOnly = useIsDemo();
  const [versions, setVersions] = useState<SettingsVersionSummary[]>([]);
  const [versionView, setVersionView] = useState<
    | (Pick<SettingsVersionSummary, 'id' | 'versionNumber'> & {
        snapshot?: SettingsVersion;
        error?: string;
      })
    | null
  >(null);
  const [currentSettings, setCurrentSettings] = useState<SettingsVersion | null>(null);
  const [comment, setComment] = useState('');
  const [newCostName, setNewCostName] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const form = useForm<{ settings: Omit<Setting, 'id'>[]; costItems: Omit<CostItem, 'id'>[] }>({
    defaultValues: {
      settings: [],
      costItems: [],
    },
  });

  const { fields: settingFields } = useFieldArray({
    control: form.control,
    name: 'settings',
  });

  const {
    fields: costFields,
    append: appendCost,
    remove: removeCost,
  } = useFieldArray({
    control: form.control,
    name: 'costItems',
  });

  const [formSettings, formCosts] = useWatch({
    control: form.control,
    name: ['settings', 'costItems'],
  });
  const costName = newCostName?.trim() ?? '';
  const duplicateCostName =
    costName !== '' &&
    costFields.some((item) => costNameKey(item) === costNameKey({ name: costName }));
  const { reset } = form;
  const loadData = useCallback(
    () =>
      Promise.all([api.getSettings(), api.getSettingsVersions()])
        .then(([current, versionList]) => {
          setCurrentSettings(current);
          setVersions([...versionList].sort((a, b) => b.versionNumber - a.versionNumber));
          reset({
            settings: current.settings ?? [],
            costItems: current.costItems ?? [],
          });
        })
        .catch(() => {
          toast.error('Не удалось загрузить настройки');
        }),
    [reset]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openVersion = async (version: SettingsVersionSummary) => {
    if (version.id === currentSettings?.id) {
      setVersionView(null);
      return;
    }

    const selection = { id: version.id, versionNumber: version.versionNumber };
    setVersionView(selection);
    try {
      const snapshot = await api.getSettingsVersion(version.id);
      setVersionView((active) => (active === selection ? { ...selection, snapshot } : active));
    } catch (cause) {
      const error = getApiError(cause);
      setVersionView((active) =>
        active === selection
          ? { ...selection, error: error.message || 'Не удалось открыть версию настроек' }
          : active
      );
    }
  };

  const currentCoefficients = new Map(
    (currentSettings?.settings ?? []).map((setting) => [setting.settingKey, setting])
  );

  const handleSave = form.handleSubmit(async (data) => {
    if (!comment.trim()) {
      toast.error('Введите комментарий к изменению');
      return;
    }

    setIsLoading(true);
    try {
      const today = new Date().toLocaleDateString('sv-SE');
      const payload = {
        author: 'Вы',
        comment: comment,
        settings: data.settings.map((setting) => {
          const source = sourceText(setting.source);
          const previous = currentCoefficients.get(setting.settingKey);
          return {
            settingKey: setting.settingKey,
            value: Number(setting.value),
            unit: setting.unit,
            source,
            sourceDate:
              source === sourceText(previous?.source) ? setting.sourceDate || today : today,
            comment: setting.comment || '',
          };
        }),
        costItems: data.costItems.map((c) => ({
          name: c.name,
          calculationType: c.calculationType,
          value: Number(c.value),
          enabled: c.enabled,
        })),
      };

      await api.updateSettings(payload);
      toast.success('Новая версия сохранена');
      setComment('');
      await loadData();
    } catch (cause) {
      const error = getApiError(cause);
      toast.error(error.message || 'Ошибка сохранения');
    } finally {
      setIsLoading(false);
    }
  });

  if (!currentSettings) return <div className="p-6">Загрузка...</div>;

  const nextVersionNum = (currentSettings.versionNumber || 0) + 1;
  const snapshot = versionView?.snapshot;
  const hideTables = Boolean(versionView && !snapshot);
  const currentCosts = new Map(
    (currentSettings.costItems ?? []).map((item) => [costNameKey(item), item])
  );
  const historicalCosts = snapshot?.costItems ?? [];
  const historicalCostNames = new Set(historicalCosts.map(costNameKey));
  const addedCostNames = [...currentCosts.values()]
    .filter((item) => !historicalCostNames.has(costNameKey(item)))
    .map((item) => item.name);
  const visibleSettings = versionView ? (snapshot?.settings ?? []) : settingFields;

  const currentVersion =
    versions.find((version) => version.id === currentSettings.id) ?? currentSettings;
  const [previousVersion, ...olderVersions] = versions.filter(
    (version) => version.id !== currentSettings.id
  );

  const renderCoefficients = (groups: (keyof typeof GROUPS)[], label: string) => (
    <table className="w-full table-fixed text-left text-sm" aria-label={label}>
      <colgroup>
        <col className="w-[42%]" />
        <col className="w-[30%]" />
        <col />
      </colgroup>
      <thead>
        <tr className="border-b border-border text-xs text-muted-foreground">
          <th scope="col" className="px-1.5 pb-3 font-medium">
            Параметр
          </th>
          <th scope="col" className="px-1.5 pb-3 font-medium">
            Значение
          </th>
          <th scope="col" className="px-1.5 pb-3 font-medium">
            Источник
          </th>
        </tr>
      </thead>
      {groups.map((groupKey) => {
        const group = GROUPS[groupKey];
        const groupFields = group.keys.flatMap((key) =>
          visibleSettings.flatMap((field, index) =>
            field.settingKey === key ? [{ field, index }] : []
          )
        );

        if (groupFields.length === 0) return null;

        return (
          <tbody key={groupKey}>
            <tr>
              <th
                scope="rowgroup"
                colSpan={3}
                className="px-1.5 pt-5 pb-1 text-xs font-medium text-muted-foreground"
              >
                {group.title}
              </th>
            </tr>
            {groupFields.map(({ field, index }) => {
              const isSwitch = field.settingKey === 'n_plus_one';
              const label = KEY_LABELS[field.settingKey] ?? field.settingKey;
              const unit = field.unit === 'коэффициент' ? 'коэф.' : field.unit;
              const saved = currentCoefficients.get(field.settingKey);

              if (versionView) {
                return (
                  <tr key={field.settingKey} className="border-b border-border/50">
                    <th scope="row" className="px-1.5 py-2.5 font-semibold">
                      {label}
                    </th>
                    <VersionDiffCell
                      changed={
                        Number(field.value) !== Number(saved?.value) || field.unit !== saved?.unit
                      }
                      className="font-semibold tabular-nums"
                    >
                      {isSwitch
                        ? Number(field.value) !== 0
                          ? 'Включён'
                          : 'Выключен'
                        : [field.value, unit].filter((part) => part != null).join(' ')}
                    </VersionDiffCell>
                    <VersionDiffCell changed={settingSource(field) !== settingSource(saved)}>
                      <SettingSource setting={field} showDate />
                    </VersionDiffCell>
                  </tr>
                );
              }

              const value = formSettings?.[index]?.value;
              const isChanged = Number(value) !== Number(saved?.value);
              const sourceError = isChanged && form.formState.errors.settings?.[index]?.source;
              const sourceErrorId = `setting-source-error-${field.settingKey}`;

              return (
                <tr key={field.id} className="border-b border-border/70 hover:bg-muted/20">
                  <th scope="row" className="px-1.5 py-2.5 font-semibold">
                    {label}
                  </th>
                  <td className="px-1.5 py-2.5">
                    {isSwitch ? (
                      <Switch
                        aria-label={label}
                        checked={Number(value) !== 0}
                        onCheckedChange={(val) =>
                          form.setValue(`settings.${index}.value`, val ? 1 : 0, {
                            shouldDirty: true,
                          })
                        }
                      />
                    ) : (
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                        <Input
                          aria-label={label}
                          inputMode="decimal"
                          className="h-8 w-16 max-w-full bg-background text-sm font-semibold tabular-nums"
                          {...form.register(`settings.${index}.value`)}
                        />
                        {unit && (
                          <span className="whitespace-nowrap text-xs text-muted-foreground">
                            {unit}
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-1.5 py-2.5">
                    <Controller
                      name={`settings.${index}.source`}
                      control={form.control}
                      rules={{
                        validate: (value, { settings }) => {
                          if (Number(settings[index]?.value) === Number(saved?.value)) {
                            return true;
                          }
                          const source = sourceText(value);
                          return (
                            (source.toLowerCase() !== defaultSource &&
                              testSourceLabel(source) !==
                                testSourceLabel(sourceText(saved?.source))) ||
                            'Укажите новый источник для изменённого значения'
                          );
                        },
                      }}
                      render={({ field: sourceField }) =>
                        isChanged ? (
                          <Input
                            {...sourceField}
                            value={
                              sourceField.value !== saved?.source
                                ? (sourceField.value ?? '')
                                : (testSourceLabel(sourceField.value) ?? '')
                            }
                            aria-label={`Источник для параметра «${label}»`}
                            className="h-8 bg-background text-xs"
                            placeholder="Источник"
                            aria-invalid={Boolean(sourceError)}
                            aria-describedby={sourceError ? sourceErrorId : undefined}
                          />
                        ) : (
                          <SettingSource setting={{ ...field, source: sourceField.value }} />
                        )
                      }
                    />
                    {sourceError && (
                      <FieldError id={sourceErrorId}>{sourceError.message}</FieldError>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        );
      })}
    </table>
  );

  const renderVersion = (version: SettingsVersionSummary) => {
    const isCurrent = version.id === currentSettings.id;
    const selected = version.id === (versionView?.id ?? currentSettings.id);
    return (
      <button
        type="button"
        key={version.id}
        aria-pressed={selected}
        onClick={() => openVersion(version)}
        disabled={isLoading}
        className={cn(
          'flex w-full flex-col items-start gap-1.5 rounded-lg border p-3 text-left text-sm leading-snug transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50',
          isCurrent
            ? 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100/65 dark:border-emerald-900 dark:bg-emerald-950/70'
            : 'border-border bg-background hover:bg-muted/45',
          selected && !isCurrent && 'border-primary/50 bg-primary/5'
        )}
      >
        {isCurrent && (
          <Badge className="mb-1 rounded-full bg-emerald-100 px-2 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100">
            Текущая
          </Badge>
        )}
        <span className="font-semibold">
          № {version.versionNumber} · {formatTestDate(version.createdAt)} ·{' '}
          {readOnly ? 'автор скрыт' : (displayText(version.author) ?? 'нет данных')}
        </span>
        {displayText(version.comment) && (
          <span className="wrap-anywhere text-muted-foreground">
            {displayText(version.comment)}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="@container/settings flex-1 bg-sidebar p-4 sm:p-5 lg:p-6">
      <div className="mx-auto grid max-w-[1680px] items-start gap-5 @min-[60rem]/settings:grid-cols-[minmax(0,1fr)_minmax(17.5rem,24%)]">
        <section
          aria-labelledby="settings-coefficients-title"
          className="@container/coefficients min-w-0 rounded-xl border border-border bg-background p-4 sm:p-5 lg:p-6"
        >
          <h2 id="settings-coefficients-title" className="mb-6 text-xl font-bold">
            Коэффициенты расчёта
          </h2>

          {versionView && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 p-3">
              <div aria-live="polite">
                <p className="font-semibold">Версия № {versionView.versionNumber}</p>
                {versionView.error ? (
                  <p role="alert" className="text-sm text-destructive-text">
                    {versionView.error}
                  </p>
                ) : snapshot ? (
                  <p className="text-sm text-muted-foreground">
                    Только чтение. Отличия от версии № {currentSettings.versionNumber} подсвечены.
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">Загружаем версию…</p>
                )}
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setVersionView(null)}
              >
                К текущей версии
              </Button>
            </div>
          )}

          <fieldset disabled={readOnly || isLoading} hidden={hideTables} className="min-w-0">
            <div className="grid gap-6 @min-[38rem]/coefficients:grid-cols-2 @min-[54rem]/coefficients:gap-8">
              {renderCoefficients(COEFFICIENT_GROUPS, 'Память, скорость и масштабирование')}
              <div className="min-w-0">
                {renderCoefficients(['cost'], 'Стоимость')}

                <section aria-labelledby="settings-cost-title" className="mt-7">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <h3 id="settings-cost-title" className="text-sm font-bold uppercase">
                      Статьи затрат TCO
                    </h3>
                    {!versionView && !readOnly && (
                      <Dialog
                        open={newCostName !== null}
                        onOpenChange={(open) => setNewCostName(open ? '' : null)}
                      >
                        <DialogTrigger asChild>
                          <Button type="button" variant="outline" size="sm" className="gap-1.5">
                            <Icon icon="solar:add-circle-linear" aria-hidden="true" />
                            Добавить статью
                          </Button>
                        </DialogTrigger>
                        <DialogContent
                          size="sm"
                          className="sm:max-w-md"
                          aria-describedby={undefined}
                        >
                          <DialogTitle>Добавить статью затрат</DialogTitle>
                          <form
                            className="grid gap-5"
                            onSubmit={(event) => {
                              event.preventDefault();
                              if (!costName || duplicateCostName) return;
                              appendCost(
                                {
                                  name: costName,
                                  calculationType: 'FIXED_PER_YEAR',
                                  value: 0,
                                  enabled: true,
                                },
                                { shouldFocus: false }
                              );
                              setNewCostName(null);
                            }}
                          >
                            <div className="grid gap-2">
                              <label htmlFor="new-cost-name" className="text-sm font-medium">
                                Название статьи
                              </label>
                              <Input
                                id="new-cost-name"
                                value={newCostName ?? ''}
                                onChange={(event) => setNewCostName(event.target.value)}
                                required
                                aria-invalid={duplicateCostName}
                                aria-describedby={
                                  duplicateCostName ? 'new-cost-name-error' : undefined
                                }
                              />
                              {duplicateCostName && (
                                <FieldError id="new-cost-name-error">
                                  Статья с таким названием уже есть
                                </FieldError>
                              )}
                            </div>
                            <DialogFooter>
                              <DialogClose asChild>
                                <Button type="button" variant="outline">
                                  Отменить
                                </Button>
                              </DialogClose>
                              <Button type="submit" disabled={!costName || duplicateCostName}>
                                Добавить
                              </Button>
                            </DialogFooter>
                          </form>
                        </DialogContent>
                      </Dialog>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table
                      className="w-full table-fixed text-left text-sm"
                      aria-label="Статьи затрат TCO"
                    >
                      <colgroup>
                        <col className="w-[25%]" />
                        <col />
                        <col className="w-[19%]" />
                        {/* Переключателю с отступами ячейки нужно 51 px – в w-12 он вылезал и давал прокрутку */}
                        <col className="w-14" />
                        {!versionView && !readOnly && <col className="w-8" />}
                      </colgroup>
                      <thead>
                        <tr className="border-b border-border text-xs text-muted-foreground">
                          <th scope="col" className="px-1 pb-3 font-medium">
                            Статья
                          </th>
                          <th scope="col" className="px-1 pb-3 font-medium">
                            Как считается
                          </th>
                          <th scope="col" className="px-1 pb-3 font-medium">
                            Значение
                          </th>
                          <th scope="col" className="px-1 pb-3 text-center font-medium">
                            Вкл.
                          </th>
                          {!versionView && !readOnly && (
                            <th scope="col">
                              <span className="sr-only">Действия</span>
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {versionView &&
                          historicalCosts.map((item) => {
                            const saved = currentCosts.get(costNameKey(item));
                            return (
                              <tr key={item.id} className="border-b border-border/50">
                                <VersionDiffCell changed={item.name !== saved?.name}>
                                  {item.name}
                                  {!saved && (
                                    <span className="block text-xs">Нет в текущей версии</span>
                                  )}
                                </VersionDiffCell>
                                <VersionDiffCell
                                  changed={item.calculationType !== saved?.calculationType}
                                >
                                  {COST_TYPES[item.calculationType] ?? 'нет данных'}
                                </VersionDiffCell>
                                <VersionDiffCell
                                  changed={Number(item.value) !== Number(saved?.value)}
                                >
                                  {item.value}
                                </VersionDiffCell>
                                <VersionDiffCell
                                  changed={item.enabled !== saved?.enabled}
                                  className="text-center"
                                >
                                  {item.enabled ? 'Да' : 'Нет'}
                                </VersionDiffCell>
                              </tr>
                            );
                          })}
                        {!versionView &&
                          costFields.map((field, index) => {
                            const isEnabled = formCosts?.[index]?.enabled ?? false;
                            const typeField = `costItems.${index}.calculationType` as const;
                            const calculationType = formCosts?.[index]?.calculationType;
                            return (
                              <tr
                                key={field.id}
                                className="border-b border-border/70 hover:bg-muted/20"
                              >
                                <th scope="row" className="wrap-anywhere px-1 py-2.5 font-semibold">
                                  {field.name}
                                </th>
                                <td className="px-1 py-2.5 text-muted-foreground">
                                  <Select
                                    value={calculationType}
                                    disabled={readOnly || isLoading}
                                    onValueChange={(value) =>
                                      form.setValue(typeField, value, { shouldDirty: true })
                                    }
                                  >
                                    <SelectTrigger
                                      aria-label={`Как считается статья ${index + 1}`}
                                      title={calculationType && COST_TYPES[calculationType]}
                                      className="h-8 w-full min-w-0 gap-0.5 bg-background px-1.5 text-xs"
                                    >
                                      <SelectValue placeholder="Выберите тип" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {Object.entries(COST_TYPES).map(([type, label]) => (
                                        <SelectItem key={type} value={type}>
                                          {label}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </td>
                                <td className="px-1 py-2.5">
                                  <Input
                                    type="number"
                                    step="any"
                                    aria-label={`Значение статьи ${index + 1}`}
                                    className="h-8 bg-background px-1.5 text-xs font-semibold tabular-nums"
                                    {...form.register(`costItems.${index}.value`)}
                                  />
                                </td>
                                <td className="px-1 py-2.5 text-center">
                                  <Switch
                                    aria-label={`Учитывать статью ${index + 1}`}
                                    checked={isEnabled}
                                    onCheckedChange={(val) =>
                                      form.setValue(`costItems.${index}.enabled`, val, {
                                        shouldDirty: true,
                                      })
                                    }
                                  />
                                </td>
                                {!readOnly && (
                                  <td className="py-2.5 text-right">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      aria-label={`Удалить статью ${index + 1}`}
                                      title="Удалить статью"
                                      onClick={() => removeCost(index)}
                                      className="text-muted-foreground hover:text-destructive-text"
                                    >
                                      <Icon
                                        icon="solar:trash-bin-trash-linear"
                                        aria-hidden="true"
                                      />
                                    </Button>
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                  {snapshot && addedCostNames.length > 0 && (
                    <p className="mt-3 rounded-md bg-amber-100 p-2 text-sm text-amber-950 dark:bg-amber-900/50 dark:text-amber-100">
                      В текущей версии добавлены статьи {addedCostNames.join(', ')}.
                    </p>
                  )}
                </section>
              </div>
            </div>
          </fieldset>
        </section>

        <aside
          aria-labelledby="settings-versions-title"
          className="min-w-0 rounded-xl border border-border bg-background p-4 sm:p-5"
        >
          <h2
            id="settings-versions-title"
            className="mb-5 flex items-center gap-2.5 text-xl font-bold"
          >
            <Icon
              icon="solar:history-linear"
              className="size-5 text-muted-foreground"
              aria-hidden="true"
            />
            Версии
          </h2>

          {renderVersion(currentVersion)}

          {previousVersion && (
            <div className="mt-4">
              <p className="mb-2 text-sm font-medium text-muted-foreground">Предыдущая версия</p>
              {renderVersion(previousVersion)}
            </div>
          )}

          {olderVersions.length > 0 && (
            <div className="mt-3">
              <Button
                type="button"
                variant="ghost"
                aria-expanded={historyOpen}
                aria-controls="settings-version-history"
                onClick={() => setHistoryOpen((open) => !open)}
                className="w-full gap-1.5 text-link hover:text-link"
              >
                {historyOpen ? 'Свернуть историю' : `История версий (+${olderVersions.length})`}
                <Icon
                  icon="solar:alt-arrow-down-linear"
                  className={cn('transition-transform', historyOpen && 'rotate-180')}
                  aria-hidden="true"
                />
              </Button>
              <div id="settings-version-history" hidden={!historyOpen}>
                <div className="mt-2 flex max-h-64 flex-col gap-2 overflow-y-auto p-0.5">
                  {olderVersions.map((version) => renderVersion(version))}
                </div>
              </div>
            </div>
          )}

          {!versionView && !readOnly && (
            <div className="mt-5 flex flex-col gap-2.5 border-t border-border pt-5">
              <label
                htmlFor="settings-change-comment"
                className="text-sm font-medium text-muted-foreground"
              >
                Комментарий к изменению
              </label>
              <textarea
                id="settings-change-comment"
                rows={4}
                placeholder="Что и почему"
                value={comment}
                disabled={isLoading}
                onChange={(event) => setComment(event.target.value)}
                className="min-h-20 w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50"
              />
              <div className="mt-1.5 flex flex-wrap gap-2">
                <Button
                  type="button"
                  className="h-9 grow gap-2"
                  onClick={handleSave}
                  disabled={isLoading || !comment.trim()}
                >
                  <Icon icon="solar:diskette-linear" aria-hidden="true" />
                  {isLoading ? 'Сохранение…' : `Сохранить как № ${nextVersionNum}`}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-9"
                  onClick={() => {
                    setComment('');
                    loadData();
                  }}
                  disabled={isLoading}
                >
                  Отменить
                </Button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
