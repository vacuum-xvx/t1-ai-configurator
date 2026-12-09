import { useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import type { AiModel, StandEngineImage, StandImageOnStand, StandRegistry } from '@/api-types';
import { ComboboxList } from '@/components/ui/combobox-list';
import ImageCheckDot from './ImageCheckDot';
import { looksLikeImageRef } from './imageRef';
import { ImageFormDialog } from './StandRegistryTab';
import { imageVerdict, useImageCheck } from './useImageCheck';
import { Field, FieldLabel } from '@/components/ui/field';
import { InfoHint } from '@/components/ui/info-hint';
import ModelScopeField from './ModelScopeField';
import type { ModelScope } from './modelScope';
import { Input } from '@/components/ui/input';

const MAX_SHOWN = 6;

function ImageSearchField({
  id,
  images,
  registries,
  imageChoice,
  customImageRef,
  onImageChoiceChange,
  onCustomImageRefChange,
  onImageAdded,
  onRegistryAdded,
  imageOnStand,
  standChecking = false,
  onRecheckOnStand,
}: {
  id: string;
  images: StandEngineImage[];
  registries: StandRegistry[];
  imageChoice: string;
  customImageRef: string;
  onImageChoiceChange: (value: string) => void;
  onCustomImageRefChange: (value: string) => void;
  onImageAdded?: (image: StandEngineImage) => void;
  onRegistryAdded?: (registry: StandRegistry) => void;
  imageOnStand?: StandImageOnStand | null;
  standChecking?: boolean;
  onRecheckOnStand?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  // В ссылке был пробел или перенос строки – склеили сами
  const [autoFixed, setAutoFixed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedImage = useMemo(() => {
    if (!imageChoice.startsWith('img:')) return null;
    const selectedId = Number(imageChoice.slice(4));
    return images.find((image) => image.id === selectedId) ?? null;
  }, [images, imageChoice]);

  const committedValue = selectedImage
    ? `${selectedImage.name}:${selectedImage.tag}`
    : imageChoice === 'custom'
      ? customImageRef
      : '';

  const inputValue = draft ?? committedValue;
  const customRef = imageChoice === 'custom' ? customImageRef.trim() : '';

  const currentRef = selectedImage ? selectedImage.fullImage : customRef;
  const check = useImageCheck(currentRef ? { ref: currentRef } : null);
  const verdict = imageVerdict(currentRef, check, imageOnStand, standChecking);

  const filteredImages = useMemo(() => {
    const query = (draft ?? '').trim().toLowerCase();
    if (!query) return images;
    return images.filter(
      (image) =>
        `${image.name}:${image.tag}`.toLowerCase().includes(query) ||
        image.fullImage.toLowerCase().includes(query) ||
        image.registryDomain.toLowerCase().includes(query) ||
        (image.arch ?? '').toLowerCase().includes(query) ||
        (image.summary ?? '').toLowerCase().includes(query)
    );
  }, [images, draft]);
  const shown = filteredImages.slice(0, MAX_SHOWN);
  const hidden = filteredImages.length - shown.length;

  function close() {
    setOpen(false);
    setDraft(null);
  }

  function handleChange(nextValue: string) {
    setDraft(nextValue);
    setOpen(true);

    const trimmed = nextValue.trim();
    if (!trimmed) {
      onImageChoiceChange('none');
      onCustomImageRefChange('');
      return;
    }

    const matched = images.find(
      (image) =>
        image.fullImage.toLowerCase() === trimmed.toLowerCase() ||
        `${image.name}:${image.tag}`.toLowerCase() === trimmed.toLowerCase()
    );
    if (matched) {
      onImageChoiceChange(`img:${matched.id}`);
      onCustomImageRefChange('');
    } else {
      // Перенос строки в теге – след копирования: склеиваем через «-», как обычно собирают теги
      const fixed = looksLikeImageRef(trimmed) ? trimmed.replace(/\s+/g, '-') : trimmed;
      setAutoFixed(fixed !== trimmed);
      onImageChoiceChange('custom');
      onCustomImageRefChange(fixed);
    }
  }

  function handleSelectImage(image: StandEngineImage) {
    onImageChoiceChange(`img:${image.id}`);
    onCustomImageRefChange('');
    close();
  }

  function handleClear() {
    onImageChoiceChange('none');
    onCustomImageRefChange('');
    setDraft('');
    setOpen(true);
    inputRef.current?.focus();
  }

  const typed = (draft ?? '').trim();
  const typedIsRef = typed && looksLikeImageRef(typed) && shown.length === 0;

  return (
    <Field>
      <span className="flex items-center gap-1.5">
        <FieldLabel htmlFor={id}>Образ движка</FieldLabel>
        <InfoHint>
          Какой движок поднимать на стенде (для серверов с Docker). По умолчанию – vLLM. Можно
          вставить ссылку на любой образ – доступ к нему проверим сразу.
        </InfoHint>
      </span>
      <ComboboxList
        open={open}
        onClose={close}
        anchor={
          <>
            <Icon
              icon="solar:magnifier-linear"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              ref={inputRef}
              id={id}
              role="combobox"
              aria-expanded={open}
              aria-autocomplete="list"
              autoComplete="off"
              value={inputValue}
              placeholder="Поиск по каталогу или ссылка на образ…"
              className="pr-8 pl-9 font-mono text-sm"
              onClick={() => setOpen(true)}
              onBlur={close}
              onKeyDown={(event) => {
                if (event.key === 'Escape') close();
                if (event.key === 'Enter') {
                  event.preventDefault();
                  if (open && typed && shown.length === 1) handleSelectImage(shown[0]);
                  else close();
                }
              }}
              onChange={(event) => handleChange(event.target.value)}
            />
            {inputValue && (
              <button
                type="button"
                aria-label="Очистить образ"
                onMouseDown={(event) => event.preventDefault()}
                onClick={handleClear}
                className="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Icon icon="solar:close-circle-linear" className="size-4" aria-hidden="true" />
              </button>
            )}
          </>
        }
      >
        <div role="listbox">
          {shown.map((image) => {
            const active = selectedImage?.id === image.id;
            return (
              <button
                key={image.id}
                type="button"
                role="option"
                aria-selected={active}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => handleSelectImage(image)}
                className={`flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors ${
                  active
                    ? 'bg-primary/10 font-medium text-foreground'
                    : 'text-foreground hover:bg-muted/70'
                }`}
              >
                <span className="min-w-0 truncate font-mono text-xs sm:text-sm">
                  {image.name}:{image.tag}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {image.arch || image.registryDomain}
                </span>
              </button>
            );
          })}
          {hidden > 0 && (
            <p className="px-3 py-1.5 text-xs text-muted-foreground">
              Ещё {hidden} – уточните поиск
            </p>
          )}
          {typedIsRef ? (
            <p className="px-3 py-2 text-xs text-muted-foreground">
              Свой образ – доступ проверим сразу. Чтобы выбирать его в других стендах, добавьте в
              каталог.
            </p>
          ) : (
            shown.length === 0 && (
              <p className="px-3 py-2 text-xs text-muted-foreground">
                {images.length
                  ? 'В каталоге не нашли – вставьте ссылку на образ'
                  : 'Каталог пуст – вставьте ссылку на образ'}
              </p>
            )
          )}
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              close();
              setAddOpen(true);
            }}
            className="mt-1 flex w-full items-center gap-2 rounded-md border-t border-border px-3 py-2 text-left text-sm font-medium text-link hover:bg-muted/50"
          >
            <Icon icon="solar:add-circle-linear" className="size-4" aria-hidden="true" />
            {typedIsRef ? 'Добавить этот образ в каталог' : 'Добавить образ в каталог'}
          </button>
        </div>
      </ComboboxList>

      {autoFixed && customRef && (
        <p className="text-xs text-muted-foreground">
          В ссылке был перенос строки – склеили через «-». Автоматический разбор может ошибаться –
          сверьте тег.
        </p>
      )}

      {/* Доступ к образу: сразу с сервиса, а после проверки SSH – с самого стенда (его слово решающее) */}
      {(selectedImage || customRef) && verdict.state !== 'none' && (
        <div className="flex min-h-5 min-w-0 items-center gap-2 text-xs">
          <ImageCheckDot
            checking={verdict.state === 'checking'}
            result={
              verdict.state === 'checking'
                ? null
                : { ok: verdict.state === 'ok', code: 'OK', message: verdict.message }
            }
          />
          <span
            title={verdict.message}
            className={`min-w-0 truncate ${
              verdict.state === 'ok'
                ? 'text-emerald-700'
                : verdict.state === 'fail'
                  ? 'text-destructive-text'
                  : 'text-muted-foreground'
            }`}
          >
            {verdict.state !== 'checking' && (
              <span className="text-muted-foreground">
                {verdict.source === 'stand' ? 'С машины: ' : 'Предварительно, с сервиса: '}
              </span>
            )}
            {verdict.message}
          </span>
          {verdict.source === 'service' && verdict.state !== 'checking' && (
            <InfoHint>
              Пока проверено только с сервиса. Образ скачивает машина, а она может видеть Registry
              иначе (свой VPN, DNS, firewall) – как только подключение проверено, проверим с неё.
            </InfoHint>
          )}
          {verdict.source === 'stand' && verdict.state === 'fail' && onRecheckOnStand && (
            <button
              type="button"
              className="shrink-0 font-medium whitespace-nowrap text-link hover:underline"
              onClick={onRecheckOnStand}
            >
              Ещё раз
            </button>
          )}
          {verdict.source === 'service' && verdict.state === 'fail' && (
            <>
              {/* Сервис не достал образ – решает машина: проверяем с неё */}
              <button
                type="button"
                className="shrink-0 font-medium whitespace-nowrap text-link hover:underline"
                onClick={onRecheckOnStand ?? check.recheck}
              >
                {onRecheckOnStand ? 'Проверить с машины' : 'Ещё раз'}
              </button>
              {customRef && check.result?.code === 'UNAUTHORIZED' && (
                <button
                  type="button"
                  className="shrink-0 font-medium whitespace-nowrap text-link hover:underline"
                  onClick={() => setAddOpen(true)}
                >
                  Указать доступ
                </button>
              )}
            </>
          )}
        </div>
      )}

      <ImageFormDialog
        open={addOpen}
        registries={registries}
        image={null}
        initialRef={customRef || (typed && looksLikeImageRef(typed) ? typed : undefined)}
        onClose={() => setAddOpen(false)}
        onRegistryCreated={onRegistryAdded}
        onSaved={(image) => {
          setAddOpen(false);
          onImageAdded?.(image);
          onImageChoiceChange(`img:${image.id}`);
          onCustomImageRefChange('');
        }}
      />
    </Field>
  );
}

export default function StandModelsAndImageFields({
  idPrefix,
  isSimulator,
  images,
  models,
  imageChoice,
  onImageChoiceChange,
  customImageRef,
  onCustomImageRefChange,
  scope,
  onScopeChange,
  families,
  onFamiliesChange,
  selectedModelIds,
  onSelectedModelIdsChange,
  hideImageField = false,
  onModelAdded,
  registries = [],
  onImageAdded,
  onRegistryAdded,
  imageOnStand,
  standChecking,
  onRecheckOnStand,
}: {
  idPrefix: string;
  isSimulator: boolean;
  images: StandEngineImage[];
  models: AiModel[];
  imageChoice: string;
  onImageChoiceChange: (value: string) => void;
  customImageRef: string;
  onCustomImageRefChange: (value: string) => void;
  scope: ModelScope;
  onScopeChange: (scope: ModelScope) => void;
  families: string[];
  onFamiliesChange: (families: string[]) => void;
  selectedModelIds: number[];
  onSelectedModelIdsChange: (ids: number[]) => void;
  hideImageField?: boolean;
  onModelAdded?: (model: AiModel) => void;
  registries?: StandRegistry[];
  onImageAdded?: (image: StandEngineImage) => void;
  onRegistryAdded?: (registry: StandRegistry) => void;
  /** Что ответил сам стенд по этому образу (проверка SSH). */
  imageOnStand?: StandImageOnStand | null;
  /** Идёт проверка образа с машины. */
  standChecking?: boolean;
  onRecheckOnStand?: () => void;
}) {
  const sortedImages = useMemo(() => {
    const preferredKind = isSimulator ? 'SIMULATOR' : 'GPU';
    return images
      .filter((image) => image.kind !== 'AGENT' || imageChoice === `img:${image.id}`)
      .sort((first, second) => {
        if (first.kind === preferredKind && second.kind !== preferredKind) return -1;
        if (second.kind === preferredKind && first.kind !== preferredKind) return 1;
        // vLLM – основной движок, показываем первым
        const firstVllm = /vllm/i.test(first.name) ? 0 : 1;
        const secondVllm = /vllm/i.test(second.name) ? 0 : 1;
        if (firstVllm !== secondVllm) return firstVllm - secondVllm;
        return first.fullImage.localeCompare(second.fullImage);
      });
  }, [images, isSimulator, imageChoice]);

  return (
    <div className="space-y-6">
      <ModelScopeField
        idPrefix={idPrefix}
        models={models}
        scope={scope}
        onScopeChange={onScopeChange}
        families={families}
        onFamiliesChange={onFamiliesChange}
        selectedModelIds={selectedModelIds}
        onSelectedModelIdsChange={onSelectedModelIdsChange}
        onModelAdded={onModelAdded}
      />
      {!hideImageField && (
        <ImageSearchField
          id={`${idPrefix}-image`}
          images={sortedImages}
          imageChoice={imageChoice}
          customImageRef={customImageRef}
          onImageChoiceChange={onImageChoiceChange}
          onCustomImageRefChange={onCustomImageRefChange}
          registries={registries}
          onImageAdded={onImageAdded}
          onRegistryAdded={onRegistryAdded}
          imageOnStand={imageOnStand}
          standChecking={standChecking}
          onRecheckOnStand={onRecheckOnStand}
        />
      )}
    </div>
  );
}
