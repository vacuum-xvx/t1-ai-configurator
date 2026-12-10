import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Icon } from '@iconify/react';
import { toast } from 'sonner';
import { api, getApiError } from '@/api';
import type {
  StandEngineImage,
  StandEngineImageInput,
  StandEngineImageKind,
  StandRegistry,
  StandRegistryInput,
} from '@/api-types';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { InfoHint } from '@/components/ui/info-hint';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import ImageCheckDot from './ImageCheckDot';
import { isDockerHub, looksLikeImageRef, parseImageRef } from './imageRef';
import { forgetImageChecks, useImageCheck } from './useImageCheck';

const IMAGE_KIND_VIEW: Record<StandEngineImageKind, { label: string; className: string }> = {
  GPU: { label: 'GPU-движок', className: 'border-sky-200 bg-sky-50 text-sky-900' },
  SIMULATOR: { label: 'Симулятор', className: 'border-gray-200 bg-gray-100 text-gray-700' },
  AGENT: { label: 'Агент', className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
};

const DIALOG_CLASS = 'max-h-[90vh] overflow-y-auto [--dialog-pad:2rem] sm:max-w-2xl';

function errorText(cause: unknown, fallback: string): string {
  const apiError = getApiError(cause);
  const details = Object.values(apiError.fieldErrors ?? {}).join(' · ');
  const message = apiError.message || fallback;
  return details ? `${message}: ${details}` : message;
}

function sameDomain(first: string, second: string): boolean {
  return (
    first.toLowerCase() === second.toLowerCase() || (isDockerHub(first) && isDockerHub(second))
  );
}

/* ---------- Registry ---------- */

function RegistryForm({
  registry,
  onClose,
  onSaved,
}: {
  registry: StandRegistry | null;
  onClose: () => void;
  onSaved: (registry: StandRegistry) => void;
}) {
  const [name, setName] = useState(registry?.name ?? '');
  const [domain, setDomain] = useState(registry?.domain ?? '');
  const [username, setUsername] = useState(registry?.username ?? '');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    // Форма может быть в окне поверх формы стенда – submit не должен уйти наверх
    event.stopPropagation();
    if (saving) return;
    // Домен вставили ссылкой – убираем схему и путь
    const cleanDomain = domain
      .trim()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '');
    if (!cleanDomain) return setError('Укажите домен Registry');

    const payload: StandRegistryInput = {
      name: name.trim() || cleanDomain,
      domain: cleanDomain,
      username: username.trim() || null,
      password: password.trim() || null,
    };
    setError('');
    setSaving(true);
    try {
      const saved = registry
        ? await api.updateStandRegistry(registry.id, payload)
        : await api.createStandRegistry(payload);
      forgetImageChecks();
      toast.success(registry ? 'Registry сохранён' : `Registry «${saved.name}» добавлен`);
      onSaved(saved);
    } catch (cause) {
      setError(errorText(cause, 'Не удалось сохранить Registry'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="reg-domain">Домен</FieldLabel>
          <Input
            id="reg-domain"
            value={domain}
            onChange={(event) => setDomain(event.target.value)}
            placeholder="registry.example.com"
            maxLength={255}
            autoFocus={!registry}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="reg-name">Название</FieldLabel>
          <Input
            id="reg-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={domain.trim() || 'как домен'}
            maxLength={255}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="reg-username">Логин</FieldLabel>
          <Input
            id="reg-username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="пусто – публичный"
            maxLength={255}
            autoComplete="off"
          />
        </Field>
        <Field>
          <span className="flex items-center gap-1.5">
            <FieldLabel htmlFor="reg-password">Пароль или токен</FieldLabel>
            <InfoHint>Хранится зашифрованным. Стенд получает его только для docker pull.</InfoHint>
          </span>
          <PasswordInput
            id="reg-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={registry?.hasPassword ? 'сохранён – пусто, чтобы не менять' : ''}
            autoComplete="new-password"
            disabled={!username.trim()}
          />
        </Field>
      </div>

      {error && <FieldError>{error}</FieldError>}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          Отмена
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? 'Сохраняем…' : registry ? 'Сохранить' : 'Добавить'}
        </Button>
      </DialogFooter>
    </form>
  );
}

/* ---------- Образ ---------- */

/**
 * Тег с пробелом или переносом строки – след копирования: перенос съел символ между частями.
 * Варианты склейки, первый – самый вероятный (так обычно собирают теги).
 */
function tagVariants(parts: string[]): string[] {
  return [...new Set([parts.join('-'), parts.join(''), parts.join('_'), parts.join('.')])];
}

/** Невидимая проверка варианта тега: нашёлся в Registry – подставляем его сами. */
function TagProbe({
  refBase,
  tag,
  onFound,
}: {
  refBase: string;
  tag: string;
  onFound: () => void;
}) {
  const check = useImageCheck({ ref: `${refBase}:${tag}` }, 0);
  const found = check.result?.ok === true;
  useEffect(() => {
    if (found) onFound();
    // onFound новый на каждый рендер, важен только факт находки
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found]);
  return null;
}

export function ImageForm({
  registries,
  image,
  initialRef,
  onClose,
  onSaved,
  onRegistryCreated,
}: {
  registries: StandRegistry[];
  image: StandEngineImage | null;
  /** Ссылка, с которой открыли форму (например, из поля образа у стенда). */
  initialRef?: string;
  onClose: () => void;
  onSaved: (image: StandEngineImage) => void;
  onRegistryCreated?: (registry: StandRegistry) => void;
}) {
  const initialParsed = initialRef ? parseImageRef(initialRef) : null;
  const parsedInitial = initialParsed && 'ref' in initialParsed ? initialParsed.ref : null;
  const initialRegistry = parsedInitial
    ? registries.find((item) => sameDomain(item.domain, parsedInitial.domain))
    : null;

  const [registryId, setRegistryId] = useState(() =>
    image
      ? String(image.registryId)
      : parsedInitial
        ? initialRegistry
          ? String(initialRegistry.id)
          : 'new'
        : registries[0]?.id != null
          ? String(registries[0].id)
          : 'new'
  );
  const [newDomain, setNewDomain] = useState(
    parsedInitial && !initialRegistry ? parsedInitial.domain : ''
  );
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [name, setName] = useState(image?.name ?? parsedInitial?.repository ?? '');
  const [tag, setTag] = useState(image?.tag ?? parsedInitial?.tag ?? 'latest');
  // Части тега, если в нём был пробел или перенос строки: склеиваем сами, без вопросов
  const [tagFix, setTagFix] = useState<{ parts: string[]; found: boolean } | null>(null);

  function fixTag(raw: string) {
    const parts = raw.trim().split(/\s+/).filter(Boolean);
    if (parts.length > 1) {
      setTagFix({ parts, found: false });
      setTag(parts.join('-'));
      return;
    }
    setTagFix(null);
    setTag(raw);
  }
  const [kind, setKind] = useState<StandEngineImageKind>(image?.kind ?? 'GPU');
  const [arch, setArch] = useState(image?.arch ?? '');
  const [summary, setSummary] = useState(image?.summary ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const isNewRegistry = registryId === 'new';
  const registry = registries.find((item) => String(item.id) === registryId) ?? null;
  const domain = isNewRegistry ? newDomain.trim() : (registry?.domain ?? '');

  // Вставили полную ссылку в любое поле – раскладываем по Registry, имени образа и тегу
  function applyFullRef(raw: string): boolean {
    const value = raw.trim();
    if (!looksLikeImageRef(value)) return false;
    const firstSegment = value.split('/')[0];
    const hasDomain = value.includes('/') && /[.:]|^localhost$/.test(firstSegment);
    const hasTag = value.slice(value.lastIndexOf('/') + 1).includes(':');
    // «team/vllm» без домена и тега – обычный ввод имени образа, не раскладываем
    if (!hasDomain && !hasTag) return false;
    const parsed = parseImageRef(value);
    if (!('ref' in parsed)) {
      // Тег с пробелом: имя и домен всё равно разложим, тег оставим как есть – покажем ошибку
      const spaceIndex = value.search(/\s/);
      if (spaceIndex > 0 && value.slice(0, spaceIndex).includes(':')) {
        const head = parseImageRef(value.slice(0, spaceIndex));
        if ('ref' in head) {
          applyParts(head.ref.domain, head.ref.repository, value.slice(value.lastIndexOf(':') + 1));
          return true;
        }
      }
      return false;
    }
    const { ref } = parsed;
    // Без домена в ссылке Registry не трогаем: это может быть «repo:tag» в выбранном Registry
    const repository =
      !hasDomain && ref.repository.startsWith('library/') && !value.startsWith('library/')
        ? ref.repository.slice('library/'.length)
        : ref.repository;
    applyParts(hasDomain ? ref.domain : null, repository, hasTag ? ref.tag : tag);
    return true;
  }

  function applyParts(nextDomain: string | null, repository: string, nextTag: string) {
    if (nextDomain) {
      const known = registries.find((item) => sameDomain(item.domain, nextDomain));
      if (known) {
        setRegistryId(String(known.id));
      } else {
        setRegistryId('new');
        setNewDomain(nextDomain);
      }
    }
    setName(repository);
    fixTag(nextTag);
  }

  const composedRef =
    domain && name.trim() ? `${domain}/${name.trim()}:${tag.trim() || 'latest'}` : '';
  const parsed = composedRef ? parseImageRef(composedRef) : null;
  const parseError = parsed && 'error' in parsed ? parsed.error : '';
  // Новый Registry с логином проверим после сохранения – пока у сервиса нет его пароля
  const canCheckNow = Boolean(composedRef) && !parseError && !(isNewRegistry && newUsername.trim());
  const check = useImageCheck(canCheckNow ? { ref: composedRef } : null, 700);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    // Форма может быть в окне поверх формы стенда – submit не должен уйти наверх
    event.stopPropagation();
    if (saving) return;
    if (isNewRegistry && !newDomain.trim()) return setError('Укажите домен Registry');
    if (!name.trim()) return setError('Укажите имя образа');
    if (parseError) return setError(parseError);

    setError('');
    setSaving(true);
    try {
      let targetRegistryId = registry?.id ?? null;
      if (isNewRegistry) {
        const created = await api.createStandRegistry({
          name: newDomain.trim(),
          domain: newDomain.trim(),
          username: newUsername.trim() || null,
          password: newPassword.trim() || null,
        });
        onRegistryCreated?.(created);
        targetRegistryId = created.id;
        setRegistryId(String(created.id));
      }
      if (targetRegistryId == null) {
        setError('Выберите Registry');
        return;
      }
      const payload: StandEngineImageInput = {
        registryId: targetRegistryId,
        name: name.trim(),
        tag: tag.trim() || 'latest',
        kind,
        arch: arch.trim() || null,
        summary: summary.trim() || null,
      };
      const saved = image
        ? await api.updateStandImage(image.id, payload)
        : await api.createStandImage(payload);
      forgetImageChecks();
      toast.success(image ? 'Образ сохранён' : `Образ ${saved.name}:${saved.tag} добавлен`);
      onSaved(saved);
    } catch (cause) {
      setError(errorText(cause, 'Не удалось сохранить образ'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_2fr]">
        <Field>
          <FieldLabel htmlFor="img-registry">Registry</FieldLabel>
          <Select value={registryId} onValueChange={setRegistryId}>
            <SelectTrigger id="img-registry">
              <SelectValue placeholder="Выберите" />
            </SelectTrigger>
            <SelectContent>
              {registries.map((item) => (
                <SelectItem key={item.id} value={String(item.id)}>
                  {item.domain}
                </SelectItem>
              ))}
              <SelectItem value="new">Новый Registry…</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <span className="flex items-center gap-1.5">
            <FieldLabel htmlFor="img-name">Имя образа</FieldLabel>
            <InfoHint>
              Можно вставить образ целиком, например registry.example.com/team/vllm:0.9.1 – он сам
              разложится на Registry, имя и тег.
            </InfoHint>
          </span>
          <Input
            id="img-name"
            value={name}
            onChange={(event) => {
              if (!applyFullRef(event.target.value)) setName(event.target.value);
            }}
            placeholder="vllm/vllm-openai или образ целиком"
            maxLength={500}
            className="font-mono text-sm"
            autoFocus={!image}
          />
        </Field>
      </div>

      {isNewRegistry && (
        <div className="grid grid-cols-1 gap-4 rounded-xl border border-dashed border-border p-4 sm:grid-cols-[2fr_1fr_1fr]">
          <Field>
            <FieldLabel htmlFor="img-new-domain">Домен Registry</FieldLabel>
            <Input
              id="img-new-domain"
              value={newDomain}
              onChange={(event) => setNewDomain(event.target.value)}
              placeholder="registry.example.com"
              className="font-mono text-sm"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="img-new-user">Логин</FieldLabel>
            <Input
              id="img-new-user"
              value={newUsername}
              onChange={(event) => setNewUsername(event.target.value)}
              placeholder="пусто – публичный"
              autoComplete="off"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="img-new-password">Пароль или токен</FieldLabel>
            <PasswordInput
              id="img-new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
              disabled={!newUsername.trim()}
            />
          </Field>
        </div>
      )}

      <Field>
        <FieldLabel htmlFor="img-tag">Тег</FieldLabel>
        <Input
          id="img-tag"
          value={tag}
          onChange={(event) => {
            if (!applyFullRef(event.target.value)) fixTag(event.target.value);
          }}
          placeholder="latest"
          maxLength={128}
          className="font-mono text-sm"
        />
      </Field>

      {/* Тег склеили сами; если такого нет в Registry – тихо пробуем другие варианты */}
      {tagFix && (
        <p className="-mt-3 text-xs text-muted-foreground">
          {tagFix.found
            ? 'В теге был перенос строки – подобрали вариант, который есть в Registry.'
            : 'В теге был перенос строки – склеили через «-».'}{' '}
          Автоматический разбор может ошибаться – сверьте тег.
        </p>
      )}
      {tagFix &&
        !tagFix.found &&
        canCheckNow &&
        check.result?.code === 'NOT_FOUND' &&
        tagVariants(tagFix.parts)
          .filter((variant) => variant !== tag)
          .map((variant) => (
            <TagProbe
              key={variant}
              refBase={`${domain}/${name.trim()}`}
              tag={variant}
              onFound={() => {
                setTag(variant);
                setTagFix({ parts: tagFix.parts, found: true });
              }}
            />
          ))}

      {/* Проверка доступа */}
      {composedRef && (
        <div className="flex items-start gap-2.5 rounded-lg bg-muted/50 px-3.5 py-2.5 text-sm">
          {parseError ? (
            <span className="text-destructive-text">{parseError}</span>
          ) : !canCheckNow ? (
            <span className="text-muted-foreground">
              Доступ проверим после сохранения – нужен пароль нового Registry.
            </span>
          ) : (
            <>
              <span className="mt-1.5">
                <ImageCheckDot checking={check.checking} result={check.result} />
              </span>
              <span className="min-w-0 flex-1 break-all">
                <span className="font-mono text-xs text-muted-foreground">{composedRef}</span>
                <span
                  className={`block ${
                    check.checking
                      ? 'text-muted-foreground'
                      : check.result?.ok
                        ? 'text-emerald-700'
                        : 'text-destructive-text'
                  }`}
                >
                  {check.checking
                    ? 'Проверяем доступ…'
                    : check.result?.ok
                      ? 'Образ доступен – стенд его скачает'
                      : check.result?.message}
                </span>
              </span>
              {!check.checking && check.result && !check.result.ok && (
                <Button type="button" size="xs" variant="ghost" onClick={check.recheck}>
                  Ещё раз
                </Button>
              )}
            </>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="img-kind">Тип</FieldLabel>
          <Select value={kind} onValueChange={(value) => setKind(value as StandEngineImageKind)}>
            <SelectTrigger id="img-kind">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="GPU">GPU-движок</SelectItem>
              <SelectItem value="SIMULATOR">Симулятор</SelectItem>
              <SelectItem value="AGENT">Агент стенда</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="img-arch">Под какие GPU</FieldLabel>
          <Input
            id="img-arch"
            value={arch}
            onChange={(event) => setArch(event.target.value)}
            placeholder="CUDA 12.x, ROCm, MetaX…"
            maxLength={100}
          />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="img-summary">Описание</FieldLabel>
        <Input
          id="img-summary"
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          placeholder="необязательно"
        />
      </Field>

      {error && <FieldError>{error}</FieldError>}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          Отмена
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? 'Сохраняем…' : image ? 'Сохранить' : 'Добавить'}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Окно добавления или правки образа – используется и в каталоге, и в поле образа у стенда. */
export function ImageFormDialog({
  open,
  registries,
  image,
  initialRef,
  onClose,
  onSaved,
  onRegistryCreated,
}: {
  open: boolean;
  registries: StandRegistry[];
  image: StandEngineImage | null;
  initialRef?: string;
  onClose: () => void;
  onSaved: (image: StandEngineImage) => void;
  onRegistryCreated?: (registry: StandRegistry) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={DIALOG_CLASS}>
        <DialogHeader>
          <DialogTitle>{image ? 'Образ движка' : 'Добавить образ движка'}</DialogTitle>
          <DialogDescription>
            {image
              ? image.fullImage
              : 'Вставьте образ целиком – Registry, имя и тег заполнятся сами.'}
          </DialogDescription>
        </DialogHeader>
        {open && (
          <ImageForm
            registries={registries}
            image={image}
            initialRef={initialRef}
            onClose={onClose}
            onSaved={onSaved}
            onRegistryCreated={onRegistryCreated}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ImageRowDot({ image }: { image: StandEngineImage }) {
  const check = useImageCheck({ ref: image.fullImage }, 0);
  return <ImageCheckDot checking={check.checking} result={check.result} />;
}

/* ---------- Вкладка ---------- */

export interface StandRegistryTabProps {
  registries: StandRegistry[];
  images: StandEngineImage[];
  canManage?: boolean;
  onChanged: () => void;
}

export default function StandRegistryTab({
  registries,
  images,
  canManage = true,
  onChanged,
}: StandRegistryTabProps) {
  const [regSearch, setRegSearch] = useState('');
  const [imgSearch, setImgSearch] = useState('');

  // null – закрыто, 'new' – добавление, объект – правка
  const [regForm, setRegForm] = useState<StandRegistry | 'new' | null>(null);
  const [imgForm, setImgForm] = useState<StandEngineImage | 'new' | null>(null);

  const [regToDelete, setRegToDelete] = useState<StandRegistry | null>(null);
  const [imgToDelete, setImgToDelete] = useState<StandEngineImage | null>(null);
  const [deleting, setDeleting] = useState(false);

  const imagesByRegistry = useMemo(() => {
    const counts = new Map<number, number>();
    images.forEach((image) =>
      counts.set(image.registryId, (counts.get(image.registryId) ?? 0) + 1)
    );
    return counts;
  }, [images]);

  const filteredRegistries = useMemo(() => {
    const query = regSearch.trim().toLowerCase();
    if (!query) return registries;
    return registries.filter(
      (registry) =>
        registry.name.toLowerCase().includes(query) ||
        registry.domain.toLowerCase().includes(query) ||
        (registry.username ?? '').toLowerCase().includes(query)
    );
  }, [registries, regSearch]);

  const filteredImages = useMemo(() => {
    const query = imgSearch.trim().toLowerCase();
    if (!query) return images;
    return images.filter(
      (image) =>
        image.fullImage.toLowerCase().includes(query) ||
        image.registryName.toLowerCase().includes(query) ||
        (image.arch ?? '').toLowerCase().includes(query) ||
        (image.summary ?? '').toLowerCase().includes(query)
    );
  }, [images, imgSearch]);

  async function confirmDeleteRegistry() {
    if (!regToDelete || deleting) return;
    setDeleting(true);
    try {
      await api.deleteStandRegistry(regToDelete.id);
      toast.success(`Registry «${regToDelete.name}» удалён`);
      setRegToDelete(null);
      onChanged();
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось удалить Registry');
    } finally {
      setDeleting(false);
    }
  }

  async function confirmDeleteImage() {
    if (!imgToDelete || deleting) return;
    setDeleting(true);
    try {
      await api.deleteStandImage(imgToDelete.id);
      toast.success('Образ удалён');
      setImgToDelete(null);
      onChanged();
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось удалить образ');
    } finally {
      setDeleting(false);
    }
  }

  const linkedImagesCount = regToDelete ? (imagesByRegistry.get(regToDelete.id) ?? 0) : 0;

  return (
    <div className="space-y-6">
      {/* Образы – чаще нужны, поэтому первыми */}
      <section className="space-y-4 rounded-xl border border-border bg-background p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-1.5 text-base font-bold text-foreground">
              Образы движков{' '}
              <span className="font-normal text-muted-foreground">({images.length})</span>
              <InfoHint>
                Из них выбирают образ при настройке стенда. Точка у образа – проверка доступа:
                зелёная значит, что образ есть в Registry и стенд его скачает.
              </InfoHint>
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {images.length > 5 && (
              <div className="relative w-56">
                <Icon
                  icon="solar:magnifier-linear"
                  className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  aria-label="Поиск образа"
                  placeholder="Поиск образа…"
                  value={imgSearch}
                  onChange={(event) => setImgSearch(event.target.value)}
                  className="h-9 pl-8 text-sm"
                />
              </div>
            )}
            <Button type="button" size="sm" onClick={() => setImgForm('new')}>
              <Icon icon="solar:add-circle-linear" aria-hidden="true" />
              Добавить образ
            </Button>
          </div>
        </div>

        <div className="min-w-0 overflow-hidden rounded-xl border border-border">
          <Table aria-label="Образы движков">
            <TableHeader>
              <TableRow className="border-b border-navy hover:bg-transparent">
                <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                  Образ
                </TableHead>
                <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                  Тип
                </TableHead>
                <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                  Под какие GPU
                </TableHead>
                <TableHead scope="col" className="w-24 px-3 py-2.5">
                  <span className="sr-only">Действия</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredImages.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                    {images.length === 0 ? 'Образов пока нет' : 'Ничего не найдено'}
                  </TableCell>
                </TableRow>
              ) : (
                filteredImages.map((image) => {
                  const kindView = IMAGE_KIND_VIEW[image.kind];
                  return (
                    <TableRow
                      key={image.id}
                      className={canManage ? 'cursor-pointer' : undefined}
                      onClick={canManage ? () => setImgForm(image) : undefined}
                    >
                      <TableCell className="min-w-52 px-3 py-2.5 whitespace-normal">
                        <div className="flex items-center gap-2">
                          <span onClick={(event) => event.stopPropagation()}>
                            <ImageRowDot image={image} />
                          </span>
                          <span className="font-mono text-sm [overflow-wrap:anywhere] text-foreground">
                            {image.name}:{image.tag}
                          </span>
                        </div>
                        <div className="mt-0.5 pl-4 text-xs text-muted-foreground">
                          {image.registryDomain}
                          {image.summary ? ` · ${image.summary}` : ''}
                        </div>
                      </TableCell>
                      <TableCell className="px-3 py-2.5">
                        <Badge variant="outline" className={kindView?.className}>
                          {kindView?.label ?? image.kind}
                        </Badge>
                      </TableCell>
                      <TableCell className="px-3 py-2.5 whitespace-normal text-muted-foreground">
                        {image.arch || '–'}
                      </TableCell>
                      <TableCell className="px-2 py-2.5 text-right whitespace-nowrap">
                        {canManage && (
                          <>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              className="text-muted-foreground"
                              aria-label={`Изменить образ ${image.name}:${image.tag}`}
                              onClick={(event) => {
                                event.stopPropagation();
                                setImgForm(image);
                              }}
                            >
                              <Icon icon="solar:pen-linear" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              className="text-muted-foreground hover:text-destructive-text"
                              aria-label={`Удалить образ ${image.name}:${image.tag}`}
                              onClick={(event) => {
                                event.stopPropagation();
                                setImgToDelete(image);
                              }}
                            >
                              <Icon icon="solar:trash-bin-trash-linear" aria-hidden="true" />
                            </Button>
                          </>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      {/* Registry */}
      <section className="space-y-4 rounded-xl border border-border bg-background p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-1.5 text-base font-bold text-foreground">
            Docker Registry{' '}
            <span className="font-normal text-muted-foreground">({registries.length})</span>
            <InfoHint>
              Откуда стенды скачивают образы. Для закрытого Registry укажите логин и пароль или
              токен – они хранятся зашифрованными.
            </InfoHint>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {registries.length > 5 && (
              <div className="relative w-56">
                <Icon
                  icon="solar:magnifier-linear"
                  className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  aria-label="Поиск Registry"
                  placeholder="Поиск Registry…"
                  value={regSearch}
                  onChange={(event) => setRegSearch(event.target.value)}
                  className="h-9 pl-8 text-sm"
                />
              </div>
            )}
            <Button type="button" size="sm" variant="outline" onClick={() => setRegForm('new')}>
              <Icon icon="solar:add-circle-linear" aria-hidden="true" />
              Добавить Registry
            </Button>
          </div>
        </div>

        <div className="min-w-0 overflow-hidden rounded-xl border border-border">
          <Table aria-label="Docker Registry">
            <TableHeader>
              <TableRow className="border-b border-navy hover:bg-transparent">
                <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                  Домен
                </TableHead>
                <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                  Доступ
                </TableHead>
                <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                  Образов
                </TableHead>
                <TableHead scope="col" className="w-24 px-3 py-2.5">
                  <span className="sr-only">Действия</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRegistries.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                    {registries.length === 0 ? 'Registry пока нет' : 'Ничего не найдено'}
                  </TableCell>
                </TableRow>
              ) : (
                filteredRegistries.map((registry) => (
                  <TableRow
                    key={registry.id}
                    className={canManage ? 'cursor-pointer' : undefined}
                    onClick={canManage ? () => setRegForm(registry) : undefined}
                  >
                    <TableCell className="px-3 py-2.5 whitespace-normal">
                      <div className="font-mono text-sm text-foreground">{registry.domain}</div>
                      {registry.name !== registry.domain && (
                        <div className="text-xs text-muted-foreground">{registry.name}</div>
                      )}
                    </TableCell>
                    <TableCell className="px-3 py-2.5">
                      {registry.username ? (
                        <span className="text-sm">
                          <span className="font-mono">{registry.username}</span>
                          <span className="text-muted-foreground">
                            {registry.hasPassword ? ' · пароль сохранён' : ' · без пароля'}
                          </span>
                        </span>
                      ) : (
                        <span className="text-sm text-muted-foreground">Публичный</span>
                      )}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 tabular-nums">
                      {imagesByRegistry.get(registry.id) ?? 0}
                    </TableCell>
                    <TableCell className="px-2 py-2.5 text-right whitespace-nowrap">
                      {canManage && (
                        <>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            className="text-muted-foreground"
                            aria-label={`Изменить Registry ${registry.domain}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              setRegForm(registry);
                            }}
                          >
                            <Icon icon="solar:pen-linear" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            className="text-muted-foreground hover:text-destructive-text"
                            aria-label={`Удалить Registry ${registry.domain}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              setRegToDelete(registry);
                            }}
                          >
                            <Icon icon="solar:trash-bin-trash-linear" aria-hidden="true" />
                          </Button>
                        </>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      <Dialog open={regForm != null} onOpenChange={(open) => !open && setRegForm(null)}>
        <DialogContent className={DIALOG_CLASS}>
          <DialogHeader>
            <DialogTitle>
              {regForm === 'new' ? 'Добавить Docker Registry' : 'Docker Registry'}
            </DialogTitle>
            <DialogDescription>Для публичного Registry логин и пароль не нужны.</DialogDescription>
          </DialogHeader>
          {regForm != null && (
            <RegistryForm
              registry={regForm === 'new' ? null : regForm}
              onClose={() => setRegForm(null)}
              onSaved={() => {
                setRegForm(null);
                onChanged();
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <ImageFormDialog
        open={imgForm != null}
        registries={registries}
        image={imgForm === 'new' ? null : imgForm}
        onClose={() => setImgForm(null)}
        onRegistryCreated={() => onChanged()}
        onSaved={() => {
          setImgForm(null);
          onChanged();
        }}
      />

      <AlertDialog
        open={Boolean(regToDelete)}
        onOpenChange={(open) => !open && !deleting && setRegToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить Registry?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p className="font-mono break-all text-foreground">{regToDelete?.domain}</p>
                {linkedImagesCount > 0 && (
                  <p>
                    Вместе с ним удалятся его образы: {linkedImagesCount}. Стенды, где они выбраны,
                    продолжат работать – ссылка на образ у них сохранится.
                  </p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Отмена</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault();
                confirmDeleteRegistry();
              }}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {deleting ? 'Удаляем…' : 'Удалить'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(imgToDelete)}
        onOpenChange={(open) => !open && !deleting && setImgToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить образ?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p className="font-mono text-xs break-all text-foreground">
                  {imgToDelete?.fullImage}
                </p>
                <p>Стенды, где он выбран, продолжат работать – ссылка на образ у них сохранится.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Отмена</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault();
                confirmDeleteImage();
              }}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {deleting ? 'Удаляем…' : 'Удалить'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
