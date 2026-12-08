import { useMemo, useState, type FormEvent } from 'react';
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
import { Input } from '@/components/ui/input';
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

const IMAGE_KIND_VIEW: Record<StandEngineImageKind, { label: string; className: string }> = {
  GPU: { label: 'GPU-движок', className: 'border-sky-200 bg-sky-50 text-sky-900' },
  SIMULATOR: { label: 'Симулятор', className: 'border-gray-200 bg-gray-100 text-gray-700' },
  AGENT: { label: 'Агент', className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
};

export interface StandRegistryTabProps {
  registries: StandRegistry[];
  images: StandEngineImage[];
  onChanged: () => void;
}

function AddRegistryForm({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;

    const trimmedName = name.trim();
    const trimmedDomain = domain.trim();
    if (!trimmedName || !trimmedDomain) {
      setError('Укажите название и домен Registry');
      return;
    }

    const payload: StandRegistryInput = {
      name: trimmedName,
      domain: trimmedDomain,
      username: username.trim() || null,
      password: password.trim() || null,
    };

    setError('');
    setSaving(true);
    try {
      const created = await api.createStandRegistry(payload);
      toast.success(`Registry «${created.name}» добавлен`);
      onCreated();
    } catch (cause) {
      const apiError = getApiError(cause);
      const details = Object.values(apiError.fieldErrors ?? {}).join(' · ');
      const message = apiError.message || 'Не удалось добавить Registry';
      setError(details ? `${message}: ${details}` : message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Field>
        <FieldLabel htmlFor="reg-name">Название</FieldLabel>
        <Input
          id="reg-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Например: Внутренний Registry Т1"
          maxLength={255}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="reg-domain">Домен</FieldLabel>
        <Input
          id="reg-domain"
          value={domain}
          onChange={(event) => setDomain(event.target.value)}
          placeholder="registry.example.com:5050"
          maxLength={255}
        />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="reg-username">Логин (опц.)</FieldLabel>
          <Input
            id="reg-username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="deploy-token"
            maxLength={255}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="reg-password">Пароль / токен (опц.)</FieldLabel>
          <Input
            id="reg-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="••••••••"
          />
        </Field>
      </div>

      {error && <FieldError>{error}</FieldError>}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          Отмена
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? 'Сохранение…' : 'Добавить Registry'}
        </Button>
      </DialogFooter>
    </form>
  );
}

function AddImageForm({
  registries,
  onClose,
  onCreated,
}: {
  registries: StandRegistry[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [registryId, setRegistryId] = useState(() =>
    registries[0]?.id != null ? String(registries[0].id) : ''
  );
  const [name, setName] = useState('');
  const [tag, setTag] = useState('latest');
  const [kind, setKind] = useState<StandEngineImageKind>('GPU');
  const [arch, setArch] = useState('CUDA 12.x (NVIDIA)');
  const [summary, setSummary] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;

    const parsedRegistryId = Number(registryId);
    const trimmedName = name.trim();
    if (!Number.isInteger(parsedRegistryId) || parsedRegistryId <= 0) {
      setError('Выберите Registry');
      return;
    }
    if (!trimmedName) {
      setError('Укажите имя репозитория образа');
      return;
    }

    const payload: StandEngineImageInput = {
      registryId: parsedRegistryId,
      name: trimmedName,
      tag: tag.trim() || 'latest',
      kind,
      arch: arch.trim() || null,
      summary: summary.trim() || null,
    };

    setError('');
    setSaving(true);
    try {
      const created = await api.createStandImage(payload);
      toast.success(`Образ «${created.name}:${created.tag}» добавлен`);
      onCreated();
    } catch (cause) {
      const apiError = getApiError(cause);
      const details = Object.values(apiError.fieldErrors ?? {}).join(' · ');
      const message = apiError.message || 'Не удалось добавить образ движка';
      setError(details ? `${message}: ${details}` : message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Field>
        <FieldLabel htmlFor="img-registry">Docker Registry</FieldLabel>
        <Select value={registryId} onValueChange={setRegistryId} disabled={registries.length === 0}>
          <SelectTrigger id="img-registry">
            <SelectValue placeholder="Выберите Registry" />
          </SelectTrigger>
          <SelectContent>
            {registries.map((registry) => (
              <SelectItem key={registry.id} value={String(registry.id)}>
                {registry.name} ({registry.domain})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field className="sm:col-span-2">
          <FieldLabel htmlFor="img-name">Репозиторий образа</FieldLabel>
          <Input
            id="img-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="vllm/vllm-openai"
            maxLength={255}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="img-tag">Тег</FieldLabel>
          <Input
            id="img-tag"
            value={tag}
            onChange={(event) => setTag(event.target.value)}
            placeholder="latest"
            maxLength={100}
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="img-kind">Тип образа</FieldLabel>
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
          <FieldLabel htmlFor="img-arch">Архитектура (опц.)</FieldLabel>
          <Input
            id="img-arch"
            value={arch}
            onChange={(event) => setArch(event.target.value)}
            placeholder="CUDA 12.x (NVIDIA)"
            maxLength={100}
          />
        </Field>
      </div>

      <Field>
        <FieldLabel htmlFor="img-summary">Описание (опц.)</FieldLabel>
        <Input
          id="img-summary"
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          placeholder="Например: OpenAI-совместимый сервер инференса vLLM"
        />
      </Field>

      {registries.length === 0 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Сначала добавьте хотя бы один Docker Registry в таблице выше.
        </p>
      )}

      {error && <FieldError>{error}</FieldError>}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          Отмена
        </Button>
        <Button type="submit" disabled={saving || registries.length === 0}>
          {saving ? 'Сохранение…' : 'Добавить образ'}
        </Button>
      </DialogFooter>
    </form>
  );
}

export default function StandRegistryTab({ registries, images, onChanged }: StandRegistryTabProps) {
  const [regSearch, setRegSearch] = useState('');
  const [imgSearch, setImgSearch] = useState('');

  const [addRegOpen, setAddRegOpen] = useState(false);
  const [addImgOpen, setAddImgOpen] = useState(false);

  const [regToDelete, setRegToDelete] = useState<StandRegistry | null>(null);
  const [deletingReg, setDeletingReg] = useState(false);

  const [imgToDelete, setImgToDelete] = useState<StandEngineImage | null>(null);
  const [deletingImg, setDeletingImg] = useState(false);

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
    if (!regToDelete || deletingReg || linkedImagesCount > 0) return;
    setDeletingReg(true);
    try {
      await api.deleteStandRegistry(regToDelete.id);
      toast.success(`Registry «${regToDelete.name}» удалён`);
      setRegToDelete(null);
      onChanged();
    } catch (cause) {
      const apiError = getApiError(cause);
      toast.error(apiError.message || 'Не удалось удалить Registry');
    } finally {
      setDeletingReg(false);
    }
  }

  async function confirmDeleteImage() {
    if (!imgToDelete || deletingImg) return;
    setDeletingImg(true);
    try {
      await api.deleteStandImage(imgToDelete.id);
      toast.success(`Образ «${imgToDelete.name}:${imgToDelete.tag}» удалён`);
      setImgToDelete(null);
      onChanged();
    } catch (cause) {
      const apiError = getApiError(cause);
      toast.error(apiError.message || 'Не удалось удалить образ');
    } finally {
      setDeletingImg(false);
    }
  }

  const linkedImagesCount = regToDelete
    ? images.filter((image) => image.registryId === regToDelete.id).length
    : 0;

  return (
    <div className="space-y-6">
      {/* Card 1: Docker Registry */}
      <section className="space-y-4 rounded-xl border border-border bg-background p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-foreground">
              Docker Registry{' '}
              <span className="font-normal text-muted-foreground">({registries.length})</span>
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Хранилища контейнеров, откуда берутся образы движков и агентов.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
            <Button type="button" size="sm" onClick={() => setAddRegOpen(true)}>
              <Icon icon="solar:add-circle-linear" aria-hidden="true" />
              Добавить Registry
            </Button>
          </div>
        </div>

        <div className="min-w-0 overflow-hidden rounded-xl border border-border">
          <Table aria-label="Список Docker Registry">
            <TableHeader>
              <TableRow className="border-b border-navy hover:bg-transparent">
                <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                  Название
                </TableHead>
                <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                  Домен
                </TableHead>
                <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                  Логин
                </TableHead>
                <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                  Авторизация
                </TableHead>
                <TableHead scope="col" className="w-14 px-3 py-2.5">
                  <span className="sr-only">Действия</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRegistries.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                    {registries.length === 0
                      ? 'Registry ещё не добавлены'
                      : 'По вашему запросу Registry не найдены'}
                  </TableCell>
                </TableRow>
              ) : (
                filteredRegistries.map((registry) => (
                  <TableRow key={registry.id}>
                    <TableCell className="px-3 py-2.5 font-medium whitespace-normal">
                      {registry.name}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 font-mono text-xs text-muted-foreground">
                      {registry.domain}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 font-mono text-xs">
                      {registry.username || '–'}
                    </TableCell>
                    <TableCell className="px-3 py-2.5">
                      {registry.hasPassword ? (
                        <Badge
                          variant="outline"
                          className="border-emerald-200 bg-emerald-50 text-emerald-800"
                        >
                          С паролем / токеном
                        </Badge>
                      ) : registry.username ? (
                        <Badge variant="outline">Только логин</Badge>
                      ) : (
                        <Badge variant="secondary">Публичный</Badge>
                      )}
                    </TableCell>
                    <TableCell className="px-2 py-2.5 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="text-muted-foreground hover:text-destructive-text"
                        aria-label={`Удалить Registry ${registry.name}`}
                        onClick={() => setRegToDelete(registry)}
                      >
                        <Icon icon="solar:trash-bin-trash-linear" aria-hidden="true" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      {/* Card 2: Engine Images Catalog */}
      <section className="space-y-4 rounded-xl border border-border bg-background p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-foreground">
              Каталог образов движков{' '}
              <span className="font-normal text-muted-foreground">({images.length})</span>
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Готовые образы инференс-движков и агентов, доступные при настройке стендов.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
            <Button type="button" size="sm" onClick={() => setAddImgOpen(true)}>
              <Icon icon="solar:add-circle-linear" aria-hidden="true" />
              Добавить образ
            </Button>
          </div>
        </div>

        <div className="min-w-0 overflow-hidden rounded-xl border border-border">
          <Table aria-label="Каталог образов движков">
            <TableHeader>
              <TableRow className="border-b border-navy hover:bg-transparent">
                <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                  Образ
                </TableHead>
                <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                  Тип
                </TableHead>
                <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                  Архитектура
                </TableHead>
                <TableHead scope="col" className="px-3 py-2.5 font-bold text-brand">
                  Описание
                </TableHead>
                <TableHead scope="col" className="w-14 px-3 py-2.5">
                  <span className="sr-only">Действия</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredImages.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                    {images.length === 0
                      ? 'Образы движков ещё не добавлены'
                      : 'По вашему запросу образы не найдены'}
                  </TableCell>
                </TableRow>
              ) : (
                filteredImages.map((image) => {
                  const kindView = IMAGE_KIND_VIEW[image.kind];
                  return (
                    <TableRow key={image.id}>
                      <TableCell className="min-w-52 px-3 py-2.5 whitespace-normal">
                        <div className="font-medium text-foreground">
                          {image.name}:{image.tag}
                        </div>
                        <div className="font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">
                          {image.fullImage}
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
                      <TableCell className="min-w-44 px-3 py-2.5 whitespace-normal text-muted-foreground [overflow-wrap:anywhere]">
                        {image.summary || '–'}
                      </TableCell>
                      <TableCell className="px-2 py-2.5 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="text-muted-foreground hover:text-destructive-text"
                          aria-label={`Удалить образ ${image.name}:${image.tag}`}
                          onClick={() => setImgToDelete(image)}
                        >
                          <Icon icon="solar:trash-bin-trash-linear" aria-hidden="true" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      {/* Modal: Add Registry */}
      <Dialog open={addRegOpen} onOpenChange={setAddRegOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto [--dialog-pad:2rem] sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Добавить Docker Registry</DialogTitle>
            <DialogDescription>
              Укажите адрес Registry и опциональные учётные данные для закрытых репозиториев.
            </DialogDescription>
          </DialogHeader>
          {addRegOpen && (
            <AddRegistryForm
              onClose={() => setAddRegOpen(false)}
              onCreated={() => {
                setAddRegOpen(false);
                onChanged();
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Modal: Add Image */}
      <Dialog open={addImgOpen} onOpenChange={setAddImgOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto [--dialog-pad:2rem] sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Добавить образ движка</DialogTitle>
            <DialogDescription>
              Зарегистрируйте Docker-образ в каталоге для быстрого выбора в мастере стендов.
            </DialogDescription>
          </DialogHeader>
          {addImgOpen && (
            <AddImageForm
              registries={registries}
              onClose={() => setAddImgOpen(false)}
              onCreated={() => {
                setAddImgOpen(false);
                onChanged();
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* AlertDialog: Delete Registry */}
      <AlertDialog
        open={Boolean(regToDelete)}
        onOpenChange={(open) => !open && !deletingReg && setRegToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить Registry «{regToDelete?.name}»?</AlertDialogTitle>
            <AlertDialogDescription>
              {linkedImagesCount > 0
                ? `К этому Registry привязано образов: ${linkedImagesCount}. Сначала удалите связанные образы.`
                : `Домен ${regToDelete?.domain} будет удалён из справочника.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingReg}>Отмена</AlertDialogCancel>
            <AlertDialogAction
              disabled={deletingReg || linkedImagesCount > 0}
              onClick={(event) => {
                event.preventDefault();
                confirmDeleteRegistry();
              }}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {deletingReg ? 'Удаление…' : 'Удалить'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* AlertDialog: Delete Image */}
      <AlertDialog
        open={Boolean(imgToDelete)}
        onOpenChange={(open) => !open && !deletingImg && setImgToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Удалить образ {imgToDelete?.name}:{imgToDelete?.tag}?
            </AlertDialogTitle>
            <AlertDialogDescription>{imgToDelete?.fullImage}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingImg}>Отмена</AlertDialogCancel>
            <AlertDialogAction
              disabled={deletingImg}
              onClick={(event) => {
                event.preventDefault();
                confirmDeleteImage();
              }}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {deletingImg ? 'Удаление…' : 'Удалить'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
