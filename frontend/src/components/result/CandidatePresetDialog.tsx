import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { api, getApiError } from '@/api';
import type { CatalogPayload, CatalogType, ServerPlatform } from '@/api-types';
import CatalogEntryDialog from '@/components/catalog/CatalogEntryDialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { archiveNumber, loadCalculationArchive } from './calculation-archive';
import { type CandidateRow } from './result-data';

interface PresetSource {
  candidate: CandidateRow;
  calculationId?: number | null;
  createdAt?: string | null;
  settingsVersionId?: number | null;
  ownEquipment: boolean;
  fromRerun: boolean;
  equipmentCards?: number | null;
}

async function preparePreset(
  {
    candidate,
    calculationId,
    createdAt,
    settingsVersionId,
    ownEquipment,
    fromRerun,
    equipmentCards,
  }: PresetSource,
  signal: AbortSignal
) {
  const savedEquipment =
    ownEquipment && equipmentCards == null && calculationId != null
      ? loadCalculationArchive(calculationId, signal).catch(() => null)
      : null;

  const [platforms, gpus, settings, archive] = await Promise.all([
    api.getPlatforms(signal),
    api.getGpus(signal).catch(() => null),
    settingsVersionId == null
      ? null
      : api.getSettingsVersion(settingsVersionId, signal).catch(() => null),
    savedEquipment,
  ]);

  const platform =
    platforms.find(({ id }) => id === candidate.platformId) ??
    platforms.find(({ name }) => name === candidate.platformName);
  const gpuName = gpus?.find(({ id }) => id === candidate.gpuId)?.name ?? candidate.gpuName;
  const cardsPerServer = ownEquipment
    ? (equipmentCards ?? (archive ? archiveNumber(archive, 'equipment.cardsPerServer') : null))
    : (platform?.gpuSlots ?? null);
  const rackLimitKw = settings
    ? (settings.settings.find(({ settingKey }) => settingKey === 'rack_power_limit_kw')?.value ?? 8)
    : null;
  const sourceDate = fromRerun ? null : createdAt?.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  const source = fromRerun ? 'Повторный расчёт' : 'Расчёт';

  return {
    platforms,
    preset: {
      name: [gpuName, platform?.name ?? candidate.platformName].filter(Boolean).join(' + '),
      gpuName,
      platformId: platform?.id ?? null,
      cardsPerServer,
      servers: candidate.servers ?? null,
      loadType: 'Инференс',
      rackLimitKw,
      source: calculationId != null ? source + ' № ' + calculationId : source,
      ...(sourceDate && { sourceDate }),
    },
  };
}

type LoadState = { platforms: ServerPlatform[]; preset: CatalogPayload } | { error: string };

export default function CandidatePresetDialog({
  candidate,
  calculationId,
  createdAt,
  settingsVersionId,
  ownEquipment,
  fromRerun,
  equipmentCards,
  onClose,
}: PresetSource & { onClose: () => void }) {
  const navigate = useNavigate();
  const [state, setState] = useState<LoadState | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    preparePreset(
      {
        candidate,
        calculationId,
        createdAt,
        settingsVersionId,
        ownEquipment,
        fromRerun,
        equipmentCards,
      },
      signal
    ).then(
      (prepared) => {
        if (!signal.aborted) setState(prepared);
      },
      (cause: unknown) => {
        if (!signal.aborted) {
          setState({ error: getApiError(cause).message || 'Не удалось подготовить пресет.' });
        }
      }
    );

    return () => controller.abort();
  }, [
    candidate,
    calculationId,
    createdAt,
    settingsVersionId,
    ownEquipment,
    fromRerun,
    equipmentCards,
    attempt,
  ]);

  async function savePreset(_type: CatalogType, payload: CatalogPayload) {
    await api.createItem('config', payload);
    onClose();
    toast.success('Пресет создан', {
      action: { label: 'В каталог', onClick: () => navigate('/catalog?tab=config') },
    });
  }

  if (state && !('error' in state)) {
    return (
      <CatalogEntryDialog
        preset={state.preset}
        platforms={state.platforms}
        onSave={savePreset}
        onClose={onClose}
      />
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="sm" aria-describedby={undefined}>
        <DialogTitle>Сохранить как пресет</DialogTitle>
        {state ? (
          <>
            <p role="alert" className="text-destructive-text">
              {state.error}
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setState(null);
                setAttempt((previous) => previous + 1);
              }}
            >
              Повторить загрузку
            </Button>
          </>
        ) : (
          <p role="status">Загружаем данные конфигурации…</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
