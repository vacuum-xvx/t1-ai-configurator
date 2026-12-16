import {
  engineCheckHint,
  enginePortHint,
  managementHint,
  platformHint,
  validEnginePort,
} from './standHints';
import { useState, type ClipboardEvent, type FormEvent, type ReactNode } from 'react';
import { Icon } from '@iconify/react';
import { toast } from 'sonner';
import { api, getApiError } from '@/api';
import type {
  AiModel,
  Gpu,
  ServerPlatform,
  Stand,
  StandEngineImage,
  StandInput,
  StandRegistry,
  StandSshAuthType,
  StandTokenResponse,
} from '@/api-types';
import ErrorText from '@/components/stands/ErrorText';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { InfoHint } from '@/components/ui/info-hint';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { normalizeEngineUrl, parseEngineAddress } from './engineAddress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import GpuPicker from '@/components/catalog/GpuPicker';
import { scopeOf, type ModelScope } from './modelScope';
import StandAgentCommands from './StandAgentCommands';
import StandModelsAndImageFields from './StandModelsAndImageFields';
import { initialImageChoice, resolveImageSelection } from './standImageHelpers';
import StatusDot from './StatusDot';
import { useImageCheckOnStand } from './useImageCheckOnStand';

export interface StandEditDialogProps {
  stand: Stand | null;
  models: AiModel[];
  gpus: Gpu[];
  platforms: ServerPlatform[];
  images: StandEngineImage[];
  onClose: () => void;
  onUpdated: (stand: Stand) => void;
  onTokenRotated: () => void;
  /** Стенд обновился после проверки – окно настроек остаётся открытым. */
  onRefreshed?: (stand: Stand) => void;
  onModelAdded?: (model: AiModel) => void;
  onGpuAdded?: (gpu: Gpu) => void;
  registries?: StandRegistry[];
  onImageAdded?: (image: StandEngineImage) => void;
  onRegistryAdded?: (registry: StandRegistry) => void;
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
        {title}
        {hint && <InfoHint>{hint}</InfoHint>}
      </h3>
      {children}
    </section>
  );
}

function StandEditBody({
  stand,
  models,
  gpus,
  platforms,
  images,
  onClose,
  onUpdated,
  onTokenRotated,
  onRefreshed,
  onModelAdded,
  onGpuAdded,
  registries,
  onImageAdded,
  onRegistryAdded,
}: Omit<StandEditDialogProps, 'stand'> & { stand: Stand }) {
  // Свежее состояние стенда после «Проверить» – не закрываем окно
  const [live, setLive] = useState<Stand>(stand);
  const initialImg = initialImageChoice(stand.engineImage?.id, stand.engineImageRef);
  const viaApi = Boolean(stand.api?.enabled);
  const viaSsh = Boolean(stand.ssh?.enabled);

  const [name, setName] = useState(stand.name);
  const [gpuId, setGpuId] = useState<number | null>(stand.gpu?.id ?? null);
  const [gpuCount, setGpuCount] = useState(String(stand.gpuCount || 1));
  const [maxConcurrentJobs, setMaxConcurrentJobs] = useState(String(stand.maxConcurrentJobs));

  const [apiUrl, setApiUrl] = useState(stand.api?.url ?? '');
  const [apiKey, setApiKey] = useState('');

  // Вставили кусок инструкции («http://host:8000/v1» и ключ, curl с Bearer, OPENAI_API_KEY=…) –
  // раскладываем на адрес и ключ, как ссылку на образ в реестре
  function pasteEngineAddress(event: ClipboardEvent<HTMLInputElement>) {
    const parsed = parseEngineAddress(event.clipboardData.getData('text'));
    if (!parsed) return;
    event.preventDefault();
    setApiUrl(parsed.url);
    if (parsed.apiKey) setApiKey(parsed.apiKey);
  }
  const [sshHost, setSshHost] = useState(stand.ssh?.host ?? stand.host);
  const [enginePort, setEnginePort] = useState(String(stand.ssh?.enginePort ?? 8000));
  const [sshPort, setSshPort] = useState(String(stand.ssh?.port ?? 22));
  const [sshUser, setSshUser] = useState(stand.ssh?.user ?? 'root');
  const [sshAuthType, setSshAuthType] = useState<StandSshAuthType>(stand.ssh?.authType ?? 'KEY');
  const [sshSecret, setSshSecret] = useState('');
  const [sshAutoManage, setSshAutoManage] = useState(Boolean(stand.ssh?.autoManage));
  const [editingConnection, setEditingConnection] = useState(false);

  const [scope, setScope] = useState<ModelScope>(() =>
    scopeOf(stand.supportsAllModels, stand.modelFamilies ?? [])
  );
  const [families, setFamilies] = useState<string[]>(stand.modelFamilies ?? []);
  const [selectedModelIds, setSelectedModelIds] = useState<number[]>(() =>
    stand.models.map((item) => item.id)
  );
  const [imageChoice, setImageChoice] = useState(initialImg.imageChoice);
  const [customImageRef, setCustomImageRef] = useState(initialImg.customImageRef);

  const [platformId, setPlatformId] = useState(
    stand.platform?.id != null ? String(stand.platform.id) : 'none'
  );

  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [rotating, setRotating] = useState(false);
  const [rotatedToken, setRotatedToken] = useState<StandTokenResponse | null>(null);

  // Готовый движок сам сообщает модели – выбор нужен, когда тесты идут через SSH или агента
  const showModelScope = !viaApi || Boolean(stand.agentEnabled);
  const agentImage = images.find((image) => image.kind === 'AGENT')?.fullImage;

  const connectionSummary = viaApi
    ? stand.api?.url
    : viaSsh
      ? `${stand.ssh?.user ?? 'root'}@${stand.ssh?.host ?? stand.host}:${stand.ssh?.port ?? 22}`
      : stand.agentEnabled
        ? 'через агента'
        : 'не настроено';
  const channelState = viaApi ? live.api?.status : viaSsh ? live.ssh?.status : undefined;
  const channelError = viaApi ? live.api?.lastError : viaSsh ? live.ssh?.lastError : null;
  const showChannelError = Boolean(channelError) && channelState === 'ERROR';

  // Подключение поменяли, но ещё не сохранили – «Проверить» сначала сохранит,
  // иначе проверка идёт по старым данным и показывает старую ошибку
  const connectionDirty =
    (viaApi && (apiUrl.trim() !== (stand.api?.url ?? '') || Boolean(apiKey.trim()))) ||
    (viaSsh &&
      (sshHost.trim() !== (stand.ssh?.host ?? stand.host) ||
        enginePort !== String(stand.ssh?.enginePort ?? 8000) ||
        sshPort !== String(stand.ssh?.port ?? 22) ||
        sshUser.trim() !== (stand.ssh?.user ?? 'root') ||
        sshAuthType !== (stand.ssh?.authType ?? 'KEY') ||
        Boolean(sshSecret.trim()) ||
        sshAutoManage !== Boolean(stand.ssh?.autoManage)));

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    const updated = await persist();
    if (updated) {
      toast.success('Сохранено');
      onUpdated(updated);
    }
  }

  /** Сохраняет форму; при ошибке показывает её и возвращает null. */
  async function persist(): Promise<Stand | null> {
    const parsedGpuCount = Number(gpuCount);
    const parsedMaxJobs = Number(maxConcurrentJobs);
    const fail = (message: string) => {
      setError(message);
      return null;
    };
    if (viaSsh && !validEnginePort(enginePort))
      return fail('Порт движка должен быть целым числом от 1 до 65535');
    if (!name.trim()) return fail('Укажите название');
    if (!stand.isSimulator && !gpuId) return fail('Выберите GPU');
    if (!stand.isSimulator && (!Number.isInteger(parsedGpuCount) || parsedGpuCount < 1))
      return fail('Количество GPU – целое число от 1');
    if (!Number.isInteger(parsedMaxJobs) || parsedMaxJobs < 1)
      return fail('Одновременных тестов – от 1');
    if (showModelScope && scope === 'families' && families.length === 0)
      return fail('Выберите хотя бы одно семейство');
    if (showModelScope && scope === 'models' && selectedModelIds.length === 0)
      return fail('Добавьте хотя бы одну модель');

    const { engineImageId, engineImageRef } = viaApi
      ? {
          engineImageId: stand.engineImage?.id ?? null,
          engineImageRef: stand.engineImageRef ?? null,
        }
      : resolveImageSelection(imageChoice, customImageRef);
    const host = viaApi ? safeHost(apiUrl) || stand.host : viaSsh ? sshHost.trim() : stand.host;

    const payload: StandInput = {
      name: name.trim(),
      host,
      isSimulator: stand.isSimulator,
      // На чём гоняют тесты, известно всегда: реальный стенд – в расчёт, симулятор – демо
      verificationLevel: stand.isSimulator ? 'SIMULATOR' : 'VERIFIED_GPU',
      acceptingJobs: stand.acceptingJobs,
      maxConcurrentJobs: parsedMaxJobs,
      supportsAllModels: !showModelScope || scope === 'all',
      modelFamilies: showModelScope && scope === 'families' ? families : [],
      modelIds: showModelScope && scope === 'models' ? selectedModelIds : [],
      gpuId: stand.isSimulator ? null : gpuId,
      gpuCount: stand.isSimulator ? 0 : parsedGpuCount,
      platformId: !stand.isSimulator && platformId !== 'none' ? Number(platformId) : null,
      hardwareDescription: stand.hardwareDescription ?? null,
      engineImageId,
      engineImageRef,
      sshEnabled: viaSsh,
      sshHost: viaSsh ? sshHost.trim() : null,
      sshEnginePort: viaSsh ? Number(enginePort) : null,
      sshPort: viaSsh ? Number(sshPort) || 22 : null,
      sshUser: viaSsh ? sshUser.trim() || 'root' : null,
      sshAuthType: viaSsh ? sshAuthType : null,
      sshSecret: viaSsh && sshSecret.trim() ? sshSecret : null,
      sshAutoManage: viaSsh && sshAutoManage,
      apiEnabled: viaApi,
      apiUrl: viaApi ? apiUrl.trim() : null,
      apiKey: viaApi && apiKey.trim() ? apiKey.trim() : null,
      apiViaSshTunnel: Boolean(stand.api?.viaSshTunnel),
      apiRemotePort: stand.api?.remotePort ?? 8000,
      comment: stand.comment ?? null,
    };

    setError('');
    setSaving(true);
    try {
      return await api.updateStand(stand.id, payload);
    } catch (cause) {
      const apiError = getApiError(cause);
      const details = Object.values(apiError.fieldErrors ?? {}).join(' · ');
      setError(
        details ? `${apiError.message}: ${details}` : apiError.message || 'Не удалось сохранить'
      );
      return null;
    } finally {
      setSaving(false);
    }
  }

  // Выбранный образ проверяем с самой машины: качать его будет она
  const selectedImage = resolveImageSelection(imageChoice, customImageRef);
  const selectedImageRef =
    selectedImage.engineImageId != null
      ? (images.find((image) => image.id === selectedImage.engineImageId)?.fullImage ?? '')
      : (selectedImage.engineImageRef ?? '');
  const standImageCheck = useImageCheckOnStand({
    standId: stand.id,
    imageRef: viaSsh ? selectedImageRef : '',
    enabled: Boolean(viaSsh && live.ssh?.status === 'READY' && live.ssh?.hasKnownHostKey),
    checkedRef: live.imageOnStand?.image,
    onStand: applyRefreshed,
  });

  function applyRefreshed(updated: Stand) {
    setLive(updated);
    onRefreshed?.(updated);
  }

  async function handleCheck() {
    if (checking) return;
    setChecking(true);
    try {
      if (connectionDirty) {
        const saved = await persist();
        if (!saved) return;
        // Сохранённые значения стали исходными: поле секрета очищаем
        setSshSecret('');
        setApiKey('');
        applyRefreshed(saved);
      }
      if (viaApi) {
        applyRefreshed(await api.checkStandApi(stand.id));
      } else if (viaSsh) {
        // Проверку выполняет воркер: ждём результат задачи до минуты
        let task = await api.inspectStandSsh(stand.id, false);
        for (let i = 0; i < 40 && task.status !== 'DONE' && task.status !== 'FAILED'; i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          task = await api.getStandTask(task.id);
        }
        if (task.status !== 'DONE' && task.status !== 'FAILED') {
          toast.info('Проверка ещё идёт, статус обновится в списке стендов');
        }
        applyRefreshed(await api.getStand(stand.id));
      }
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось проверить');
    } finally {
      setChecking(false);
    }
  }

  async function handleRotateToken() {
    if (rotating) return;
    setRotating(true);
    try {
      setRotatedToken(await api.rotateStandToken(stand.id));
      onTokenRotated();
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось перевыпустить токен');
    } finally {
      setRotating(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-7">
      {/* Основное */}
      <Section title="Основное">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-[2fr_1fr]">
          <Field>
            <FieldLabel htmlFor="edit-name">Название</FieldLabel>
            <Input
              id="edit-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={255}
            />
          </Field>
          <Field>
            <span className="flex items-center gap-1.5">
              <FieldLabel htmlFor="edit-max-jobs">Тестов одновременно</FieldLabel>
              <InfoHint>
                Сколько заявок стенд выполняет параллельно. Для честных замеров скорости обычно 1.
              </InfoHint>
            </span>
            <Input
              id="edit-max-jobs"
              type="number"
              min={1}
              value={maxConcurrentJobs}
              onChange={(e) => setMaxConcurrentJobs(e.target.value)}
            />
          </Field>
        </div>
        {!stand.isSimulator && (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-[2fr_1fr]">
            <Field>
              <FieldLabel htmlFor="edit-gpu">GPU</FieldLabel>
              <GpuPicker
                id="edit-gpu"
                gpus={gpus}
                value={gpuId}
                onChange={setGpuId}
                onGpuAdded={onGpuAdded}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="edit-gpu-count">Сколько</FieldLabel>
              <Input
                id="edit-gpu-count"
                type="number"
                min={1}
                value={gpuCount}
                onChange={(e) => setGpuCount(e.target.value)}
              />
            </Field>
          </div>
        )}
        {/* У симулятора нет сервера – привязывать нечего */}
        {!stand.isSimulator && (
          <Field className="sm:max-w-md">
            <span className="flex items-center gap-1.5">
              <FieldLabel htmlFor="edit-platform">Сервер из каталога</FieldLabel>
              <InfoHint>{platformHint}</InfoHint>
            </span>
            <Select value={platformId} onValueChange={setPlatformId}>
              <SelectTrigger id="edit-platform">
                <SelectValue placeholder="Не выбрана" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Не выбрана</SelectItem>
                {platforms.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
      </Section>

      {/* Подключение */}
      <Section title="Подключение">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border px-4 py-3">
          <Icon
            icon={viaSsh ? 'solar:server-minimalistic-linear' : 'solar:link-round-angle-linear'}
            className="size-5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <div className="truncate font-mono text-sm text-foreground">{connectionSummary}</div>
            {showChannelError && channelError && (
              <ErrorText error={channelError} className="mt-0.5" />
            )}
          </div>
          {!showChannelError && <StatusDot stand={live} />}
          {(viaApi || viaSsh) && (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={checking}
                onClick={handleCheck}
              >
                {checking ? 'Проверяем…' : connectionDirty ? 'Сохранить и проверить' : 'Проверить'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setEditingConnection((v) => !v)}
              >
                {editingConnection ? 'Свернуть' : 'Изменить'}
              </Button>
            </>
          )}
        </div>

        {editingConnection && viaApi && (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-[2fr_1fr]">
            <Field>
              <FieldLabel htmlFor="edit-api-url">Адрес движка</FieldLabel>
              <Input
                id="edit-api-url"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                onPaste={pasteEngineAddress}
                onBlur={() => setApiUrl((value) => normalizeEngineUrl(value))}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="edit-api-key">API-ключ</FieldLabel>
              <PasswordInput
                id="edit-api-key"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  stand.api?.hasApiKey ? 'сохранён – пусто, чтобы не менять' : 'необязательно'
                }
              />
            </Field>
          </div>
        )}

        {editingConnection && viaSsh && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-[2fr_1fr_1fr]">
              <Field>
                <FieldLabel htmlFor="edit-ssh-host">IP или hostname</FieldLabel>
                <Input
                  id="edit-ssh-host"
                  value={sshHost}
                  onChange={(e) => setSshHost(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="edit-ssh-port">Порт</FieldLabel>
                <Input
                  id="edit-ssh-port"
                  type="number"
                  value={sshPort}
                  onChange={(e) => setSshPort(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="edit-ssh-user">Пользователь</FieldLabel>
                <Input
                  id="edit-ssh-user"
                  value={sshUser}
                  onChange={(e) => setSshUser(e.target.value)}
                />
              </Field>
            </div>
            <Field>
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="edit-ssh-secret">
                  {sshAuthType === 'KEY' ? 'Новый приватный ключ' : 'Новый пароль'}
                </FieldLabel>
                <button
                  type="button"
                  className="text-xs font-medium text-link hover:underline"
                  onClick={() => {
                    setSshAuthType(sshAuthType === 'KEY' ? 'PASSWORD' : 'KEY');
                    setSshSecret('');
                  }}
                >
                  {sshAuthType === 'KEY' ? 'Войти по паролю' : 'Войти по ключу'}
                </button>
              </div>
              {sshAuthType === 'KEY' ? (
                <textarea
                  id="edit-ssh-secret"
                  rows={3}
                  value={sshSecret}
                  onChange={(e) => setSshSecret(e.target.value)}
                  placeholder="Пусто – оставить текущий"
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs"
                />
              ) : (
                <PasswordInput
                  id="edit-ssh-secret"
                  value={sshSecret}
                  onChange={(e) => setSshSecret(e.target.value)}
                  placeholder="Пусто – оставить текущий"
                />
              )}
            </Field>
            <Field className="max-w-48">
              <span className="flex items-center gap-1.5">
                <FieldLabel htmlFor="edit-engine-port">Порт движка</FieldLabel>
                <InfoHint>{enginePortHint}</InfoHint>
              </span>
              <Input
                id="edit-engine-port"
                type="number"
                min={1}
                max={65535}
                value={enginePort}
                onChange={(e) => setEnginePort(e.target.value)}
              />
            </Field>
            <div className="flex flex-col gap-2.5">
              <label className="flex items-center gap-2.5 text-sm">
                <Switch checked={sshAutoManage} onCheckedChange={setSshAutoManage} />
                Сервис сам готовит стенд
                <InfoHint>{managementHint}</InfoHint>
              </label>
              {!sshAutoManage && (
                <p className="text-xs leading-5 text-muted-foreground break-words">
                  {engineCheckHint(enginePort)}
                </p>
              )}
            </div>
          </div>
        )}
      </Section>

      {/* Модели */}
      <Section title="Модели">
        {showModelScope ? (
          <StandModelsAndImageFields
            idPrefix="edit"
            isSimulator={stand.isSimulator}
            images={images}
            models={models}
            imageChoice={imageChoice}
            onImageChoiceChange={setImageChoice}
            customImageRef={customImageRef}
            onCustomImageRefChange={setCustomImageRef}
            scope={scope}
            onScopeChange={setScope}
            families={families}
            onFamiliesChange={setFamilies}
            selectedModelIds={selectedModelIds}
            onSelectedModelIdsChange={setSelectedModelIds}
            hideImageField={viaApi}
            onModelAdded={onModelAdded}
            registries={registries}
            onImageAdded={onImageAdded}
            onRegistryAdded={onRegistryAdded}
            imageOnStand={live.imageOnStand}
            standChecking={standImageCheck.checking}
            onRecheckOnStand={
              !viaSsh
                ? undefined
                : live.ssh?.status === 'READY' && live.ssh?.hasKnownHostKey
                  ? standImageCheck.recheck
                  : () => void handleCheck()
            }
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            {live.api?.discoveredModels.length
              ? `Движок отдаёт: ${live.api.discoveredModels.join(', ')}`
              : 'Модели определим при проверке движка.'}
          </p>
        )}
      </Section>

      {/* Агент */}
      {stand.agentEnabled && (
        <Section
          title="Агент"
          hint="Исполнитель, который сам забирает заявки из очереди сервиса и прогоняет их на движке. Распределяет заявки сервис."
        >
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border px-4 py-3">
            <span className="text-sm text-muted-foreground">
              Токен <span className="font-mono text-foreground">{stand.tokenPrefix ?? '–'}…</span>
              {stand.agentVersion ? ` · версия ${stand.agentVersion}` : ''}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={rotating}
              onClick={handleRotateToken}
            >
              {rotating ? 'Выпускаем…' : 'Новый токен и команда запуска'}
            </Button>
          </div>
          {rotatedToken && (
            <StandAgentCommands
              agentToken={rotatedToken.agentToken}
              runtime={stand.runtime}
              agentImage={agentImage}
              initialEngineUrl={stand.api?.url ?? undefined}
            />
          )}
        </Section>
      )}

      {error && <FieldError>{error}</FieldError>}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          Отмена
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? 'Сохраняем…' : 'Сохранить'}
        </Button>
      </DialogFooter>
    </form>
  );
}

function safeHost(raw: string): string {
  try {
    return new URL(raw.trim()).hostname;
  } catch {
    return '';
  }
}

export default function StandEditDialog({ stand, onClose, ...rest }: StandEditDialogProps) {
  return (
    <Dialog open={Boolean(stand)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{stand?.name}</DialogTitle>
        </DialogHeader>
        {stand && <StandEditBody key={stand.id} stand={stand} onClose={onClose} {...rest} />}
      </DialogContent>
    </Dialog>
  );
}
