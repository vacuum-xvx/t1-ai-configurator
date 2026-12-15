import { previewCatalogNotifications } from '@/lib/profileCatalogNotifications';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useOutletContext } from 'react-router';
import { Icon } from '@iconify/react';
import { toast } from 'sonner';
import { api, getApiError } from '@/api';
import type {
  CalculationComparison,
  CalculationHistoryItem,
  Favorite,
  FavoriteKind,
  Profile,
} from '@/api-types';
import ModelLogo from '@/components/ModelLogo';
import type { LayoutContext } from '@/components/ui/Layout';
import { Switch } from '@/components/ui/switch';
import { getOwnCalculations } from '@/lib/profileData';
import { notificationSettings } from '@/lib/profilePreferences';
import PaginationBar from '@/components/ui/pagination-bar';
import FavoriteStar from '@/components/FavoriteStar';
import StandJobsList from '@/components/tests/StandJobsList';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { InfoHint } from '@/components/ui/info-hint';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { useFavorites } from '@/lib/favorites';
import { cn } from '@/lib/utils';
import { roleLabels, useIsDemo } from '@/lib/role';

type Tab = 'tests' | 'calcs' | 'offers' | 'favorites' | 'notify' | 'access';

const tabs: { id: Tab; label: string; icon: string }[] = [
  { id: 'tests', label: 'Мои тесты', icon: 'solar:stopwatch-linear' },
  { id: 'calcs', label: 'Расчёты', icon: 'solar:calculator-linear' },
  { id: 'offers', label: 'КП и сравнения', icon: 'solar:document-text-linear' },
  { id: 'favorites', label: 'Избранное', icon: 'solar:star-linear' },
  { id: 'notify', label: 'Уведомления', icon: 'solar:bell-linear' },
  { id: 'access', label: 'Доступы', icon: 'solar:key-linear' },
];

const favoriteGroups: { kind: FavoriteKind; title: string; link: (f: Favorite) => string }[] = [
  { kind: 'model', title: 'Модели', link: (f) => '/catalog?q=' + encodeURIComponent(f.name) },
  {
    kind: 'gpu',
    title: 'GPU',
    link: (f) => '/catalog?tab=gpu&q=' + encodeURIComponent(f.name),
  },
  {
    kind: 'platform',
    title: 'Сборки',
    link: (f) => '/catalog?tab=platform&q=' + encodeURIComponent(f.name),
  },
  {
    kind: 'config',
    title: 'Конфигурации LLM',
    link: (f) => '/catalog?tab=config&build=' + f.itemId,
  },
  { kind: 'calculation', title: 'Расчёты', link: (f) => '/result?calculationId=' + f.itemId },
  { kind: 'comparison', title: 'Сравнения', link: (f) => '/compare/' + f.itemId },
];

const dateTime = (value: string | null) =>
  value
    ? new Date(value).toLocaleString('ru-RU', {
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

function Empty({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) {
  return (
    <div className="grid place-items-center gap-2 rounded-2xl border border-dashed px-6 py-14 text-center">
      <Icon icon={icon} className="size-9 text-muted-foreground/70" aria-hidden />
      <p className="font-semibold">{title}</p>
      {children && <div className="max-w-md text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}

const OFFERS_PAGE = 8;

/** Свои расчёты – открыть результат или скопировать ссылку на него. */
function Calculations({ username }: { username: string }) {
  const [state, setState] = useState<{ items?: CalculationHistoryItem[]; error?: string } | null>(
    null
  );
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    getOwnCalculations(username, controller.signal, 500).then(
      (items) => setState({ items }),
      (cause) =>
        !controller.signal.aborted &&
        setState({ error: getApiError(cause).message || 'Не удалось загрузить расчёты' })
    );
    return () => controller.abort();
  }, [username]);

  if (!state) return <p className="text-sm text-muted-foreground">Загружаем…</p>;
  if (state.error) return <p className="text-sm text-destructive-text">{state.error}</p>;
  if (!state.items?.length)
    return (
      <Empty icon="solar:calculator-linear" title="Расчётов пока нет">
        Сохранённые расчёты появятся здесь.
      </Empty>
    );
  const shown = state.items.slice((page - 1) * OFFERS_PAGE, page * OFFERS_PAGE);
  return (
    <section className="grid gap-3 rounded-2xl border bg-background p-5">
      <ul className="divide-y">
        {shown.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
            <ModelLogo name={item.modelName ?? ''} size={28} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{item.modelName || 'Расчёт №' + item.id}</p>
              <p className="text-sm text-muted-foreground">
                №{item.id} · {dateTime(item.createdAt)}
                {item.gpuName ? ' · ' + item.gpuName : ''}
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to={'/result?calculationId=' + item.id}>Открыть</Link>
            </Button>
          </li>
        ))}
      </ul>
      <PaginationBar
        page={page}
        pageSize={OFFERS_PAGE}
        total={state.items.length}
        onPageChange={setPage}
      />
    </section>
  );
}

/** Всплывающие уведомления внутри приложения – без почты и мессенджеров. */
function Notifications() {
  const { profilePreferences } = useOutletContext<LayoutContext>();
  return (
    <section className="divide-y rounded-2xl border bg-background">
      {notificationSettings.map(({ key, title, description }) => (
        <label key={key} className="flex cursor-pointer items-center gap-4 px-5 py-4">
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{title}</span>
            <span className="block text-sm text-muted-foreground">{description}</span>
          </span>
          <Switch
            checked={profilePreferences.notifications[key]}
            onCheckedChange={(checked) => profilePreferences.setNotification(key, checked)}
            aria-label={title}
          />
        </label>
      ))}
      <div className="flex flex-wrap gap-3 items-center px-5 py-4">
        <p className="flex-1 min-w-48 text-sm text-muted-foreground">
          Уведомления всплывают в открытом приложении. Если срок проверки прошёл, пока вы были вне
          сервиса, она пройдёт при следующем открытии. На почту сообщения не отправляются.
        </p>
        <Button variant="outline" size="sm" onClick={previewCatalogNotifications}>
          Показать тестовые уведомления
        </Button>
      </div>
    </section>
  );
}

/** Свои сравнения: открыть, сразу выгрузить КП, видно, открыта ли ссылка заказчику. */
function Offers({ username }: { username: string }) {
  const [state, setState] = useState<{ items?: CalculationComparison[]; error?: string } | null>(
    null
  );
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    api.getComparisonHistory(0, 100, controller.signal).then(
      (history) =>
        setState({
          items: history.items.filter(
            ({ author }) => author?.toLowerCase() === username.toLowerCase()
          ),
        }),
      (cause) =>
        !controller.signal.aborted &&
        setState({ error: getApiError(cause).message || 'Не удалось загрузить сравнения' })
    );
    return () => controller.abort();
  }, [username]);

  if (!state) return <p className="text-sm text-muted-foreground">Загружаем…</p>;
  if (state.error) return <p className="text-sm text-destructive-text">{state.error}</p>;
  const words = query.trim().toLowerCase();
  const found = (state.items ?? []).filter(
    (item) =>
      !words ||
      [item.name, item.variantA.modelName, item.variantA.gpuName, item.variantB.gpuName]
        .join(' ')
        .toLowerCase()
        .includes(words)
  );
  if (!state.items?.length)
    return (
      <Empty icon="solar:document-text-linear" title="Сравнений пока нет">
        Отметьте два варианта в результате расчёта и нажмите «Сравнить» – отсюда КП выгружается в
        один клик.
      </Empty>
    );
  const shown = found.slice((page - 1) * OFFERS_PAGE, page * OFFERS_PAGE);
  return (
    <section className="grid gap-3 rounded-2xl border bg-background p-5">
      <Input
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setPage(1);
        }}
        placeholder="Модель или видеокарта"
        className="max-w-sm"
        aria-label="Поиск по сравнениям"
      />
      <ul className="divide-y">
        {shown.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">
                {item.variantA.modelName ?? item.name}: {item.variantA.gpuName} или{' '}
                {item.variantB.gpuName}
              </p>
              <p className="text-sm text-muted-foreground">
                №{item.id} · {dateTime(item.createdAt)}
                {item.shareToken ? ' · ссылка открыта заказчику' : ''}
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to={'/compare/' + item.id}>Открыть</Link>
            </Button>
            <Button asChild size="sm">
              <Link to={'/compare/' + item.id + '?offer=1'}>
                <Icon icon="solar:printer-linear" className="size-4" aria-hidden />
                КП в PDF
              </Link>
            </Button>
          </li>
        ))}
        {!shown.length && <li className="py-3 text-sm text-muted-foreground">Ничего не нашлось</li>}
      </ul>
      <PaginationBar
        page={page}
        pageSize={OFFERS_PAGE}
        total={found.length}
        onPageChange={setPage}
      />
    </section>
  );
}

function Favorites() {
  const favorites = useFavorites();
  if (favorites == null) return <p role="status">Загружаем избранное…</p>;
  if (favorites.length === 0) {
    return (
      <Empty icon="solar:star-linear" title="В избранном пусто">
        Отмечайте звёздочкой модели, GPU, сборки, расчёты и сравнения – они соберутся здесь.
      </Empty>
    );
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {favoriteGroups.map(({ kind, title, link }) => {
        const rows = favorites.filter((f) => f.kind === kind);
        if (rows.length === 0) return null;
        return (
          <section key={kind} className="rounded-2xl border bg-background p-5">
            <h3 className="mb-3 text-sm font-semibold">
              {title} <span className="font-normal text-muted-foreground">{rows.length}</span>
            </h3>
            <ul className="divide-y">
              {rows.map((f) => (
                <li key={f.itemId} className="flex items-center gap-2 py-2">
                  <Link to={link(f)} className="min-w-0 flex-1 truncate hover:text-link">
                    {f.name}
                  </Link>
                  <FavoriteStar kind={f.kind} id={f.itemId} name={f.name} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function SshKeyDialog({
  onSaved,
  onClose,
}: {
  onSaved: (profile: Profile) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      onSaved(await api.addSshKey(name, key));
      toast.success('Ключ сохранён');
    } catch (cause) {
      setError(getApiError(cause).message || 'Не удалось сохранить ключ');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>Новый SSH-ключ</DialogTitle>
          <DialogDescription>
            Приватный ключ без пароля. Хранится зашифрованным, обратно в браузер не отдаётся.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <Field>
            <FieldLabel htmlFor="ssh-key-name">Название</FieldLabel>
            <Input
              id="ssh-key-name"
              value={name}
              maxLength={100}
              placeholder="Например, стенды лаборатории"
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="ssh-key-body">Приватный ключ</FieldLabel>
            <textarea
              id="ssh-key-body"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              rows={9}
              spellCheck={false}
              placeholder={
                '-----BEGIN OPENSSH PRIVATE KEY-----\n…\n-----END OPENSSH PRIVATE KEY-----'
              }
              className="min-h-40 w-full rounded-lg border bg-background px-3 py-2 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </Field>
          {error && <FieldError>{error}</FieldError>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              Отмена
            </Button>
            <Button type="submit" disabled={saving || !name.trim() || !key.trim()}>
              Сохранить ключ
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Access({ profile, onChange }: { profile: Profile; onChange: (p: Profile) => void }) {
  const [token, setToken] = useState('');
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [addingKey, setAddingKey] = useState(false);

  async function run(action: () => Promise<Profile>, done: string) {
    setBusy(true);
    try {
      onChange(await action());
      toast.success(done);
      return true;
    } catch (cause) {
      const message = getApiError(cause).message || 'Не получилось';
      setTokenError(message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-2xl border bg-background p-6">
        <div className="mb-1 flex items-center gap-2">
          <h3 className="font-semibold">Токен Hugging Face</h3>
          <InfoHint>
            Нужен для закрытых моделей (Llama, Gemma и т. п.). Ваши тесты на стендах качают модели с
            этим токеном, без него – с общим токеном сервиса.
          </InfoHint>
          <span
            className={cn(
              'ml-auto size-2.5 rounded-full',
              profile.hfTokenSet ? 'bg-emerald-500' : 'bg-slate-300'
            )}
            title={profile.hfTokenSet ? 'Задан' : 'Не задан'}
            aria-label={profile.hfTokenSet ? 'Токен задан' : 'Токен не задан'}
          />
        </div>
        <p className="mb-4 text-sm text-muted-foreground">
          {profile.hfTokenSet
            ? 'Задан ' + dateTime(profile.hfTokenUpdatedAt) + '. Чтобы заменить, вставьте новый.'
            : 'Не задан: закрытые модели скачаются, только если общий токен сервиса имеет к ним доступ.'}
        </p>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setTokenError(null);
            void run(() => api.setHfToken(token), 'Токен сохранён').then(
              (ok) => ok && setToken('')
            );
          }}
        >
          <PasswordInput
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder="hf_…"
            autoComplete="off"
            aria-label="Токен Hugging Face"
            className="min-w-56 flex-1"
          />
          <Button type="submit" disabled={busy || !token.trim()}>
            Сохранить
          </Button>
          {profile.hfTokenSet && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void run(api.clearHfToken, 'Токен удалён')}
            >
              Удалить
            </Button>
          )}
        </form>
        {tokenError && <FieldError className="mt-2">{tokenError}</FieldError>}
      </section>

      <section className="rounded-2xl border bg-background p-6">
        <div className="mb-1 flex items-center gap-2">
          <h3 className="font-semibold">SSH-ключи</h3>
          <InfoHint>
            При подключении стенда выберите ключ из списка – вставлять его каждый раз не нужно.
            Удаление ключа не отключает стенды, куда он уже подставлен.
          </InfoHint>
          <Button size="sm" className="ml-auto" onClick={() => setAddingKey(true)}>
            <Icon icon="solar:add-circle-linear" className="size-4" aria-hidden />
            Добавить
          </Button>
        </div>
        {profile.sshKeys.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Ключей пока нет.</p>
        ) : (
          <ul className="mt-3 divide-y">
            {profile.sshKeys.map((key) => (
              <li key={key.id} className="flex items-center gap-3 py-2.5">
                <Icon
                  icon="solar:key-minimalistic-linear"
                  className="size-5 text-muted-foreground"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{key.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {key.keyType} · добавлен {dateTime(key.createdAt)}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={'Удалить ключ ' + key.name}
                  disabled={busy}
                  onClick={() => void run(() => api.deleteSshKey(key.id), 'Ключ удалён')}
                >
                  <Icon icon="solar:trash-bin-minimalistic-linear" className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {addingKey && (
        <SshKeyDialog
          onClose={() => setAddingKey(false)}
          onSaved={(next) => {
            onChange(next);
            setAddingKey(false);
          }}
        />
      )}
    </div>
  );
}

export default function ProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const demo = useIsDemo();
  const [tab, setTab] = useState<Tab>(demo ? 'favorites' : 'tests');
  const favorites = useFavorites();
  const loadMine = useCallback((signal: AbortSignal) => api.getMyStandJobs(signal), []);

  useEffect(() => {
    const controller = new AbortController();
    api.getProfile(controller.signal).then(
      (next) => !controller.signal.aborted && setProfile(next),
      (cause) =>
        !controller.signal.aborted &&
        setError(getApiError(cause).message || 'Не удалось загрузить профиль')
    );
    return () => controller.abort();
  }, []);

  if (error)
    return (
      <p role="alert" className="p-6 text-destructive-text">
        {error}
      </p>
    );
  if (!profile)
    return (
      <p role="status" className="p-6">
        Загружаем профиль…
      </p>
    );

  const admin = profile.role === 'ADMIN';
  const initials = profile.username.slice(0, 2).toUpperCase();
  const tiles: { label: string; value: number; to?: string; tab?: Tab }[] = [
    {
      label: 'Расчётов',
      value: profile.stats.calculations,
      tab: 'calcs',
    },
    { label: 'Сравнений', value: profile.stats.comparisons, to: '/compare' },
    ...(demo ? [] : [{ label: 'Заявок на тест', value: profile.stats.tests, tab: 'tests' as Tab }]),
    { label: 'В избранном', value: favorites?.length ?? profile.stats.favorites, tab: 'favorites' },
  ];

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 p-4 sm:p-6">
      <section className="flex flex-wrap items-center gap-5 rounded-2xl border bg-background p-6">
        <div className="grid size-16 place-items-center rounded-2xl bg-primary/10 text-xl font-bold text-primary">
          {initials}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">{profile.username}</h1>
            <span
              className={cn(
                'rounded-md px-2 py-0.5 text-xs font-medium',
                admin ? 'bg-foreground text-background' : 'bg-muted'
              )}
            >
              {roleLabels[profile.role as keyof typeof roleLabels] ?? profile.role}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {[
              profile.department,
              profile.email,
              profile.lastLoginAt && 'вход ' + dateTime(profile.lastLoginAt),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <Button asChild>
          <Link to="/">
            <Icon icon="solar:calculator-linear" className="size-4" aria-hidden />
            Новый расчёт
          </Link>
        </Button>
      </section>

      <div className={cn('grid grid-cols-2 gap-3', demo ? 'lg:grid-cols-3' : 'lg:grid-cols-4')}>
        {tiles.map(({ label, value, to, tab: target }) => {
          const body = (
            <>
              <span className="text-sm text-muted-foreground">{label}</span>
              <span className="text-3xl leading-none font-bold tabular-nums">{value}</span>
            </>
          );
          const style =
            'flex flex-col gap-3 rounded-2xl border bg-background p-5 text-left transition-colors hover:border-primary/40';
          return to ? (
            <Link key={label} to={to} className={style}>
              {body}
            </Link>
          ) : (
            <button key={label} type="button" className={style} onClick={() => setTab(target!)}>
              {body}
            </button>
          );
        })}
      </div>

      <div role="tablist" className="inline-flex w-fit gap-1 rounded-xl border bg-background p-1">
        {tabs
          .filter(({ id }) => !demo || id === 'favorites' || id === 'offers' || id === 'calcs')
          .map(({ id, label, icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-sm transition-colors',
                tab === id
                  ? 'bg-foreground font-semibold text-background'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Icon icon={icon} className="size-4" aria-hidden />
              {label}
            </button>
          ))}
      </div>

      {tab === 'tests' &&
        (profile.stats.tests === 0 ? (
          <Empty icon="solar:stopwatch-linear" title="Заявок на тест пока нет">
            Отправьте вариант из результата расчёта на стенд – заявка и её результат появятся здесь.
          </Empty>
        ) : (
          <StandJobsList load={loadMine} canRepeat />
        ))}
      {tab === 'calcs' && <Calculations username={profile.username} />}
      {tab === 'offers' && <Offers username={profile.username} />}
      {tab === 'notify' && <Notifications />}
      {tab === 'favorites' && <Favorites />}
      {tab === 'access' && <Access profile={profile} onChange={setProfile} />}
    </div>
  );
}
