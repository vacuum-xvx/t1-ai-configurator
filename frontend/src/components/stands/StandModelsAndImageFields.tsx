import { useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import type { AiModel, StandEngineImage } from '@/api-types';
import { Field, FieldLabel } from '@/components/ui/field';
import { InfoHint } from '@/components/ui/info-hint';
import ModelScopeField from './ModelScopeField';
import type { ModelScope } from './modelScope';
import { Input } from '@/components/ui/input';

function ImageSearchField({
  id,
  images,
  imageChoice,
  customImageRef,
  onImageChoiceChange,
  onCustomImageRefChange,
}: {
  id: string;
  images: StandEngineImage[];
  imageChoice: string;
  customImageRef: string;
  onImageChoiceChange: (value: string) => void;
  onCustomImageRefChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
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
      onImageChoiceChange('custom');
      onCustomImageRefChange(nextValue);
    }
  }

  function handleSelectImage(image: StandEngineImage) {
    onImageChoiceChange(`img:${image.id}`);
    onCustomImageRefChange('');
    setDraft(null);
    setOpen(false);
  }

  function handleClear() {
    onImageChoiceChange('none');
    onCustomImageRefChange('');
    setDraft('');
    setOpen(true);
    inputRef.current?.focus();
  }

  return (
    <Field>
      <span className="flex items-center gap-1.5">
        <FieldLabel htmlFor={id}>Образ движка</FieldLabel>
        <InfoHint>
          Какой движок поднимать на стенде (только для серверов с Docker). По умолчанию – vLLM. Свой
          образ, в том числе из закрытого реестра, добавляется во вкладке «Образы движков».
        </InfoHint>
      </span>
      <div className="relative">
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
          placeholder="Поиск образа или свой Docker-образ…"
          className="pr-8 pl-9 font-mono text-sm"
          onFocus={() => setOpen(true)}
          onBlur={() => {
            setOpen(false);
            setDraft(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setOpen(false);
              setDraft(null);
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

        {open && (
          <div
            role="listbox"
            className="absolute right-0 left-0 z-50 mt-1 max-h-56 overflow-y-auto rounded-xl border border-border bg-popover p-1 shadow-md"
          >
            {filteredImages.length > 0 ? (
              filteredImages.map((image) => {
                const active = selectedImage?.id === image.id;
                return (
                  <button
                    key={image.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => handleSelectImage(image)}
                    className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                      active
                        ? 'bg-primary/10 font-medium text-foreground'
                        : 'text-foreground hover:bg-muted/70'
                    }`}
                  >
                    <span className="truncate font-mono text-xs sm:text-sm">
                      {image.name}:{image.tag}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {image.registryDomain}
                    </span>
                  </button>
                );
              })
            ) : (
              <div className="px-2.5 py-2 text-xs text-muted-foreground">
                {inputValue.trim()
                  ? `Будет использован свой образ: ${inputValue.trim()}`
                  : 'В каталоге пока нет образов – введите ссылку вручную'}
              </div>
            )}
          </div>
        )}
      </div>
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
        />
      )}
    </div>
  );
}
