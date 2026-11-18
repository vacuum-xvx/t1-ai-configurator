import { useEffect, useState, Fragment } from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
import { api } from '@/api';
import { toast } from 'sonner';
import { Icon } from '@iconify/react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';

const KEY_LABELS = {
  card_memory_share: 'Доля видеопамяти под модель',
  activation_runtime_reserve: 'Запас на активации',
  ttft_k: 'Поправка k для TTFT',
  tpot_k: 'Поправка k для TPOT',
  rps_reserve: 'Запас по RPS',
  n_plus_one: 'Запасной экземпляр (N+1)',
  rack_power_limit_kw: 'Лимит стойки',
  horizon_years: 'Горизонт TCO',
  pue: 'PUE',
  tariff: 'Тариф без НДС',
  warranty_share: 'Гарантия в год',
};

const GROUPS = {
  memory: { title: 'ПАМЯТЬ', keys: ['card_memory_share', 'activation_runtime_reserve'] },
  speed: { title: 'СКОРОСТЬ', keys: ['ttft_k', 'tpot_k'] },
  scaling: { title: 'МАСШТАБИРОВАНИЕ', keys: ['rps_reserve', 'n_plus_one', 'rack_power_limit_kw'] },
  cost: { title: 'СТОИМОСТЬ', keys: ['horizon_years', 'pue', 'tariff', 'warranty_share'] },
};

export default function SettingsPage() {
  const [versions, setVersions] = useState([]);
  const [originalSettings, setOriginalSettings] = useState({});
  const [currentSettings, setCurrentSettings] = useState(null);
  const [comment, setComment] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const form = useForm({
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

  const loadData = async () => {
    try {
      const [current, versList] = await Promise.all([api.getSettings(), api.getSettingsVersions()]);

      setCurrentSettings(current);
      setVersions([...versList].reverse());

      const orig = {};
      current.settings.forEach((s) => {
        orig[s.settingKey] = Number(s.value);
      });
      setOriginalSettings(orig);

      form.reset({
        settings: current.settings || [],
        costItems: current.costItems || [],
      });
    } catch {
      toast.error('Не удалось загрузить настройки');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSave = async () => {
    if (!comment.trim()) {
      toast.error('Введите комментарий к изменению');
      return;
    }

    setIsLoading(true);
    try {
      const data = form.getValues();

      const payload = {
        author: 'Вы',
        comment: comment,
        settings: data.settings.map((s) => ({
          settingKey: s.settingKey,
          value: Number(s.value),
          unit: s.unit,
          source: s.source || 'по умолчанию',
          sourceDate: s.sourceDate || new Date().toISOString().split('T')[0],
          comment: s.comment || '',
        })),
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
      loadData();
    } catch (error) {
      toast.error(error.message || 'Ошибка сохранения');
    } finally {
      setIsLoading(false);
    }
  };

  if (!currentSettings) return <div className="p-6">Загрузка...</div>;

  const nextVersionNum = (currentSettings.versionNumber || 0) + 1;

  return (
    <div className="flex flex-col gap-6 p-6 max-w-[1440px] mx-auto pb-20 bg-background min-h-screen">
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6 items-start">
        <div className="flex flex-col gap-6">
          <div className="p-6 rounded-xl border border-border bg-background">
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
                    const groupFields = settingFields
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

                          const value = form.watch(`settings.${index}.value`);

                          return (
                            <tr
                              key={field.id}
                              className="border-b border-border/50 hover:bg-muted/30"
                            >
                              <td className="py-3 px-2">
                                {KEY_LABELS[field.settingKey] || field.settingKey}
                              </td>
                              <td className="py-3 px-2">
                                {isSwitch ? (
                                  <Switch
                                    checked={value === 1 || value === true}
                                    onCheckedChange={(val) =>
                                      form.setValue(`settings.${index}.value`, val ? 1 : 0)
                                    }
                                  />
                                ) : (
                                  <div className="relative w-32">
                                    <Input
                                      className="h-9 pr-12 text-sm font-bold"
                                      {...form.register(`settings.${index}.value`)}
                                    />
                                    {field.unit && (
                                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">
                                        {field.unit}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-2">
                                {(() => {
                                  const isChanged =
                                    Number(value) !== Number(originalSettings[field.settingKey]);

                                  return (
                                    <Input
                                      className={`h-9 text-sm transition-colors ${
                                        isChanged
                                          ? 'bg-background'
                                          : 'bg-muted/30 text-muted-foreground border-transparent shadow-none'
                                      }`}
                                      placeholder="по умолчанию"
                                      readOnly={!isChanged}
                                      {...form.register(`settings.${index}.source`)}
                                    />
                                  );
                                })()}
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

          {/* Таблица статей затрат */}
          <div className="p-6 rounded-xl border border-border bg-background">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold">Статьи затрат TCO</h2>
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
            </div>

            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-navy text-brand font-bold">
                  <th className="pb-3 px-2">Статья</th>
                  <th className="pb-3 px-2">Как считается</th>
                  <th className="pb-3 px-2">Значение</th>
                  <th className="pb-3 px-2 text-center w-[60px]">Вкл.</th>
                  <th className="w-[40px]"></th>
                </tr>
              </thead>
              <tbody>
                {costFields.map((field, index) => {
                  const isEnabled = form.watch(`costItems.${index}.enabled`);
                  return (
                    <tr key={field.id} className="border-b border-border/50 hover:bg-muted/30">
                      <td className="py-3 px-2">
                        <Input
                          className="h-9 font-medium"
                          {...form.register(`costItems.${index}.name`)}
                        />
                      </td>
                      <td className="py-3 px-2 text-muted-foreground">
                        {field.calculationType === 'FIXED_PER_YEAR' && 'руб. в год'}
                        {field.calculationType === 'PERCENT_CAPEX' && '% от CAPEX'}
                        {field.calculationType === 'PERCENT_TCO' && '% от TCO'}
                      </td>
                      <td className="py-3 px-2">
                        <Input
                          type="number"
                          className="h-9 w-28"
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
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* ПРАВАЯ КОЛОНКА (САЙДБАР) */}
        <div className="p-6 rounded-xl border border-border bg-background sticky top-6">
          <h2 className="text-xl font-bold mb-6">Версии</h2>

          <div className="flex flex-col gap-2 mb-8 max-h-[400px] overflow-y-auto pr-2">
            {versions.map((v) => {
              const isCurrent = v.id === currentSettings.id;
              return (
                <div
                  key={v.id}
                  className={`p-3 rounded-lg border text-sm flex flex-col gap-1 transition-colors ${isCurrent ? 'bg-muted border-border' : 'border-transparent hover:bg-muted/50 cursor-pointer'}`}
                >
                  <div className="flex justify-between items-start gap-2">
                    <span className="font-bold leading-tight">
                      № {v.versionNumber} · {new Date(v.createdAt).toLocaleDateString('ru-RU')} ·{' '}
                      {v.author}
                    </span>
                    {isCurrent && (
                      <span className="bg-success text-foreground text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap mt-0.5">
                        текущая
                      </span>
                    )}
                  </div>
                  <span className="text-muted-foreground text-xs leading-snug">{v.comment}</span>
                </div>
              );
            })}
          </div>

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
        </div>
      </div>
    </div>
  );
}
