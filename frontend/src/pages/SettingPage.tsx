import { Fragment, useCallback, useEffect, useState, type ReactNode } from 'react';
import { Controller, useForm, useFieldArray, useWatch } from 'react-hook-form';
import { api, getApiError } from '@/api';
import type { CostItem, Setting, SettingsVersion, SettingsVersionSummary } from '@/api-types';
import { toast } from 'sonner';
import { Icon } from '@iconify/react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { displayText } from '@/lib/utils';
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
    keys: ['horizon_years', 'pue', 'electricity_tariff', 'warranty_rate'],
  },
};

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

function settingSource(setting?: Pick<Setting, 'source' | 'sourceDate'>) {
  const rawDate = displayText(setting?.sourceDate);
  const date =
    rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate.split('-').reverse().join('.') : null;
  return [testSourceLabel(setting?.source) ?? defaultSource, date].filter(Boolean).join(' · ');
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
      className={`py-3 px-2 ${className} ${changed ? 'bg-amber-100 text-amber-950 dark:bg-amber-900/50 dark:text-amber-100' : ''}`}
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

  return (
    <div className="flex flex-col gap-6 p-6 max-w-[1440px] mx-auto pb-20 bg-background min-h-screen">
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6 items-start">
        <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-6">
          {versionView && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/50 p-4">
              <div aria-live="polite">
                <p className="font-semibold">Версия № {versionView.versionNumber}</p>
                {versionView.error ? (
                  <p role="alert" className="text-sm text-destructive">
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
          <div hidden={hideTables} className="p-6 rounded-xl border border-border bg-background">
            <h2 className="text-xl font-bold mb-6">Коэффициенты расчёта</h2>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-navy text-brand font-bold">
                    <th className="pb-3 px-2 w-[40%]">Параметр</th>
                    <th className="pb-3 px-2 w-[20%]">Значение</th>
                    <th className="pb-3 px-2 w-[40%]">Источник</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(GROUPS).map(([groupKey, group]) => {
                    const groupFields = visibleSettings
                      .map((f, i) => ({ field: f, index: i }))
                      .filter((item) => group.keys.includes(item.field.settingKey));

                    if (groupFields.length === 0) return null;

                    return (
                      <Fragment key={groupKey}>
                        <tr>
                          <td
                            colSpan={3}
                            className="pt-6 pb-2 px-2 text-xs font-bold text-muted-foreground uppercase tracking-wider"
                          >
                            {group.title}
                          </td>
                        </tr>
                        {groupFields.map(({ field, index }) => {
                          const isSwitch = field.settingKey === 'n_plus_one';
                          const label = KEY_LABELS[field.settingKey] ?? field.settingKey;
                          const unit = field.unit === 'коэффициент' ? 'коэф.' : field.unit;
                          const saved = currentCoefficients.get(field.settingKey);

                          if (versionView) {
                            return (
                              <tr key={field.settingKey} className="border-b border-border/50">
                                <td className="py-3 px-2">{label}</td>
                                <VersionDiffCell
                                  changed={
                                    Number(field.value) !== Number(saved?.value) ||
                                    field.unit !== saved?.unit
                                  }
                                  className="font-bold tabular-nums whitespace-nowrap"
                                >
                                  {isSwitch
                                    ? Number(field.value) !== 0
                                      ? 'Включён'
                                      : 'Выключен'
                                    : [field.value, unit].filter((part) => part != null).join(' ')}
                                </VersionDiffCell>
                                <VersionDiffCell
                                  changed={settingSource(field) !== settingSource(saved)}
                                >
                                  {settingSource(field)}
                                </VersionDiffCell>
                              </tr>
                            );
                          }

                          const value = formSettings?.[index]?.value;
                          const isChanged = Number(value) !== Number(saved?.value);
                          const sourceError =
                            isChanged && form.formState.errors.settings?.[index]?.source;
                          const sourceErrorId = `setting-source-error-${field.settingKey}`;

                          return (
                            <tr
                              key={field.id}
                              className="border-b border-border/50 hover:bg-muted/30"
                            >
                              <td className="py-3 px-2">{label}</td>
                              <td className="py-3 px-2">
                                {isSwitch ? (
                                  <Switch
                                    aria-label={label}
                                    checked={Number(value) !== 0}
                                    onCheckedChange={(val) =>
                                      form.setValue(`settings.${index}.value`, val ? 1 : 0)
                                    }
                                  />
                                ) : (
                                  <div className="flex items-center gap-2">
                                    <Input
                                      aria-label={label}
                                      className="h-9 w-24 text-sm font-bold"
                                      {...form.register(`settings.${index}.value`)}
                                    />
                                    {unit && (
                                      <span className="shrink-0 whitespace-nowrap text-xs text-muted-foreground">
                                        {unit}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-2">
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
                                  render={({ field: sourceField }) => (
                                    <Input
                                      {...sourceField}
                                      value={
                                        isChanged && sourceField.value !== saved?.source
                                          ? (sourceField.value ?? '')
                                          : (testSourceLabel(sourceField.value) ?? '')
                                      }
                                      aria-label={`Источник: ${label}`}
                                      className={`h-9 text-sm transition-colors ${
                                        isChanged
                                          ? 'bg-background'
                                          : 'bg-muted/30 text-muted-foreground border-transparent shadow-none'
                                      }`}
                                      placeholder={defaultSource}
                                      readOnly={!isChanged}
                                      aria-invalid={Boolean(sourceError)}
                                      aria-describedby={sourceError ? sourceErrorId : undefined}
                                    />
                                  )}
                                />
                                {sourceError && (
                                  <FieldError id={sourceErrorId}>{sourceError.message}</FieldError>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div hidden={hideTables} className="p-6 rounded-xl border border-border bg-background">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold">Статьи затрат TCO</h2>
              {!versionView && !readOnly && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    appendCost({
                      name: 'Новая статья',
                      calculationType: 'FIXED_PER_YEAR',
                      value: 0,
                      enabled: true,
                    })
                  }
                >
                  <Icon icon="solar:add-circle-linear" className="mr-2" /> Добавить статью
                </Button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-navy text-brand font-bold">
                    <th className="pb-3 px-2">Статья</th>
                    <th className="pb-3 px-2">Как считается</th>
                    <th className="pb-3 px-2">Значение</th>
                    <th className="pb-3 px-2 text-center w-[60px]">Вкл.</th>
                    {/* Удалять статьи можно только при редактировании – иначе колонка лишь растягивает таблицу */}
                    {!versionView && !readOnly && <th className="w-[40px]"></th>}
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
                            {!saved && <span className="block text-xs">Нет в текущей версии</span>}
                          </VersionDiffCell>
                          <VersionDiffCell
                            changed={item.calculationType !== saved?.calculationType}
                          >
                            {COST_TYPES[item.calculationType] ?? 'нет данных'}
                          </VersionDiffCell>
                          <VersionDiffCell changed={Number(item.value) !== Number(saved?.value)}>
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
                        <tr key={field.id} className="border-b border-border/50 hover:bg-muted/30">
                          <td className="py-3 px-2">
                            <Input
                              className="h-9 font-medium"
                              {...form.register(`costItems.${index}.name`)}
                            />
                          </td>
                          <td className="py-3 px-2 text-muted-foreground">
                            <Select
                              value={calculationType}
                              onValueChange={(value) => form.setValue(typeField, value)}
                            >
                              <SelectTrigger
                                aria-label={`Как считается: ${field.name}`}
                                className="h-9 w-full min-w-0"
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
                          <td className="py-3 px-2">
                            <Input
                              type="number"
                              step="any"
                              className="h-9 w-24"
                              {...form.register(`costItems.${index}.value`)}
                            />
                          </td>
                          <td className="py-3 px-2 text-center">
                            <Switch
                              checked={isEnabled}
                              onCheckedChange={(val) =>
                                form.setValue(`costItems.${index}.enabled`, val)
                              }
                            />
                          </td>
                          {!readOnly && (
                            <td className="py-3 px-2">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => removeCost(index)}
                                className="h-8 w-8 text-destructive hover:bg-destructive/10"
                              >
                                <Icon icon="solar:trash-bin-trash-linear" />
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
          </div>
        </fieldset>

        <div className="p-6 rounded-xl border border-border bg-background sticky top-6">
          <h2 className="text-xl font-bold mb-6">Версии</h2>

          <div className="flex flex-col gap-2 mb-8 max-h-[400px] overflow-y-auto pr-2">
            {versions.map((v) => {
              const isCurrent = v.id === currentSettings.id;
              const isSelected = v.id === (versionView?.id ?? currentSettings.id);
              return (
                <button
                  type="button"
                  key={v.id}
                  aria-pressed={isSelected}
                  onClick={() => openVersion(v)}
                  disabled={isLoading}
                  className={`flex flex-col gap-1 rounded-lg border p-3 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${isCurrent ? (isSelected ? 'border-emerald-300 bg-emerald-50 ring-1 ring-emerald-300/30 dark:border-emerald-800 dark:bg-emerald-950' : 'cursor-pointer border-emerald-200/80 bg-emerald-50/60 hover:bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/50 dark:hover:bg-emerald-950') : isSelected ? 'bg-muted border-border' : 'border-transparent hover:bg-muted/50 cursor-pointer'}`}
                >
                  <div className="flex justify-between items-start gap-2">
                    <span className="font-bold leading-tight">
                      № {v.versionNumber} · {formatTestDate(v.createdAt)} ·{' '}
                      {readOnly ? 'автор скрыт' : (displayText(v.author) ?? 'нет данных')}
                    </span>
                    {isCurrent && (
                      <Badge variant="success" className="mt-0.5 rounded-md text-[11px]">
                        текущая
                      </Badge>
                    )}
                  </div>
                  <span className="text-muted-foreground text-xs leading-snug">
                    {displayText(v.comment)}
                  </span>
                </button>
              );
            })}
          </div>

          {!versionView && !readOnly && (
            <div className="flex flex-col gap-3 pt-4 border-t border-border">
              <label className="text-sm font-medium">Комментарий к изменению</label>
              <Input
                placeholder="Что и почему"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
              <div className="flex gap-2 mt-2">
                <Button
                  className="flex-1"
                  onClick={handleSave}
                  disabled={isLoading || !comment.trim()}
                >
                  <Icon icon="solar:diskette-linear" className="mr-2 text-lg" />
                  {isLoading ? 'Сохранение...' : `Сохранить как № ${nextVersionNum}`}
                </Button>
                <Button
                  variant="outline"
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
        </div>
      </div>
    </div>
  );
}
