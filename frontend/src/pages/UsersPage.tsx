import { useEffect, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { useOutletContext } from 'react-router';
import { api, getApiError, type AuthUser, type CreateUserInput, type UserAccount } from '@/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PaginationBar } from '@/mockup/components/PaginationBar';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

type UsersList = { users: UserAccount[] } | { error: string } | null;

const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' });

function formatLastLogin(value?: string | null) {
  if (!value) return 'нет данных';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? dateFormat.format(date) : 'нет данных';
}

function CreateUserDialog({ onCreated }: { onCreated: (user: UserAccount) => void }) {
  const [open, setOpen] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CreateUserInput>({
    defaultValues: { username: '', email: '', password: '' },
    mode: 'onTouched',
  });

  function changeOpen(nextOpen: boolean) {
    if (isSubmitting) return;
    if (!nextOpen) reset();
    setOpen(nextOpen);
  }

  async function submit(credentials: CreateUserInput) {
    try {
      const account = await api.createUser(credentials);
      reset();
      setOpen(false);
      onCreated(account);
    } catch (cause) {
      const error = getApiError(cause);
      if (error.status === 409) {
        const field = error.message.includes('с такой почтой')
          ? 'email'
          : error.message.includes('с таким логином')
            ? 'username'
            : 'root';
        setError(field, { message: error.message }, { shouldFocus: field !== 'root' });
        return;
      }

      const usernameError = error.fieldErrors?.username;
      const emailError = error.fieldErrors?.email;
      const passwordError = error.fieldErrors?.password;
      if (usernameError) setError('username', { message: usernameError });
      if (emailError) setError('email', { message: emailError });
      if (passwordError) setError('password', { message: passwordError });
      if (!usernameError && !emailError && !passwordError) {
        setError('root', { message: error.message || 'Не удалось создать пользователя.' });
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" className="rounded-lg">
          <Icon icon="solar:add-circle-linear" aria-hidden="true" /> Добавить
        </Button>
      </DialogTrigger>
      <DialogContent className="rounded-2xl sm:max-w-[540px]" showCloseButton={!isSubmitting}>
        <DialogHeader>
          <DialogTitle>Новый пользователь</DialogTitle>
          <DialogDescription>Новая учётная запись получит роль USER.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" noValidate onSubmit={handleSubmit(submit)}>
          <Field data-invalid={!!errors.username}>
            <FieldLabel htmlFor="create-user-username">Логин</FieldLabel>
            <Input
              id="create-user-username"
              autoComplete="off"
              aria-invalid={!!errors.username}
              aria-describedby={errors.username ? 'create-user-username-error' : undefined}
              disabled={isSubmitting}
              {...register('username', {
                required: 'Введите логин.',
                minLength: { value: 3, message: 'Логин должен содержать не менее 3 символов.' },
                maxLength: { value: 100, message: 'Логин должен содержать не более 100 символов.' },
                pattern: {
                  value: /^[A-Za-z0-9._-]+$/,
                  message: 'Используйте латинские буквы, цифры, точку, дефис или подчёркивание.',
                },
              })}
            />
            <FieldError id="create-user-username-error">{errors.username?.message}</FieldError>
          </Field>
          <Field data-invalid={!!errors.email}>
            <FieldLabel htmlFor="create-user-email">Email</FieldLabel>
            <Input
              id="create-user-email"
              type="email"
              autoComplete="email"
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? 'create-user-email-error' : undefined}
              disabled={isSubmitting}
              {...register('email', {
                setValueAs: (value: string) => value.trim(),
                required: 'Введите email.',
                maxLength: { value: 255, message: 'Email должен содержать не более 255 символов.' },
                pattern: { value: /^[^\s@]+@[^\s@]+$/, message: 'Введите корректный email.' },
              })}
            />
            <FieldError id="create-user-email-error">{errors.email?.message}</FieldError>
          </Field>
          <Field data-invalid={!!errors.password}>
            <FieldLabel htmlFor="create-user-password">Пароль</FieldLabel>
            <Input
              id="create-user-password"
              type="password"
              autoComplete="new-password"
              aria-invalid={!!errors.password}
              aria-describedby={
                errors.password ? 'create-user-password-error' : 'create-user-password-hint'
              }
              disabled={isSubmitting}
              {...register('password', {
                required: 'Введите пароль.',
                minLength: { value: 12, message: 'Пароль должен содержать не менее 12 символов.' },
                maxLength: {
                  value: 128,
                  message: 'Пароль должен содержать не более 128 символов.',
                },
                validate: (value) =>
                  value.trim().length > 0 || 'Пароль не может состоять из пробелов.',
              })}
            />
            <FieldDescription id="create-user-password-hint">
              От 12 до 128 символов.
            </FieldDescription>
            <FieldError id="create-user-password-error">{errors.password?.message}</FieldError>
          </Field>
          <FieldError>{errors.root?.message}</FieldError>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={isSubmitting}>
                Отмена
              </Button>
            </DialogClose>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Создаём…' : 'Создать'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const roleFilters = [
  { value: 'ALL', label: 'Все' },
  { value: 'USER', label: 'User' },
  { value: 'ADMIN', label: 'Admin' },
] as const;
type RoleFilter = (typeof roleFilters)[number]['value'];

const permissions = [
  ['Просмотр каталога и тестов', true],
  ['Изменение каталога и импорт CSV', false],
  ['Создание и сравнение расчётов', true],
  ['Просмотр и создание заявок на тест', true],
  ['Отмена заявок на тест', false],
  ['Доступ к экрану настроек', false],
  ['Управление пользователями', false],
] as const;

const head = 'px-3 py-3 text-xs font-semibold text-muted-foreground';

function PermissionsMatrix() {
  return (
    <details className="group rounded-xl border border-border bg-background p-4">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold">
        <span className="inline-flex items-center gap-2">
          <Icon
            icon="solar:alt-arrow-right-linear"
            className="transition-transform group-open:rotate-90"
          />
          Матрица прав доступа
        </span>
        <span className="text-xs font-normal text-muted-foreground">User / Admin</span>
      </summary>
      <div className="mt-3 overflow-hidden rounded-xl border border-border">
        <Table aria-label="Матрица прав доступа">
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead scope="col" className={head}>
                Действие
              </TableHead>
              <TableHead scope="col" className={head + ' w-24 text-center'}>
                User
              </TableHead>
              <TableHead scope="col" className={head + ' w-24 text-center'}>
                Admin
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {permissions.map(([label, userAccess]) => (
              <TableRow key={label}>
                <TableCell className="px-3">{label}</TableCell>
                {[userAccess, true].map((allowed, index) => (
                  <TableCell key={index} className="px-3 text-center">
                    {allowed ? (
                      <span>
                        <Icon
                          icon="solar:check-circle-bold"
                          className="inline text-base text-emerald-600"
                          aria-hidden="true"
                        />
                        <span className="sr-only">Доступно</span>
                      </span>
                    ) : (
                      <span>
                        <span aria-hidden="true">—</span>
                        <span className="sr-only">Недоступно</span>
                      </span>
                    )}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </details>
  );
}

export default function UsersPage() {
  const currentUser = useOutletContext<AuthUser>();
  const [list, setList] = useState<UsersList>(null);
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [updating, setUpdating] = useState<number[]>([]);
  const pending = useRef(new Set<number>());

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    api.getUsers(signal).then(
      (users) => {
        if (!signal.aborted) setList({ users });
      },
      (cause) => {
        if (!signal.aborted) {
          setList({ error: getApiError(cause).message || 'Не удалось загрузить пользователей.' });
        }
      }
    );

    return () => controller.abort();
  }, [attempt]);

  function isCurrentUser(account: UserAccount) {
    return account.username.toLowerCase() === currentUser.username.toLowerCase();
  }

  function addUser(user: UserAccount) {
    setList((current) =>
      current && 'users' in current ? { users: [user, ...current.users] } : current
    );
    toast.success('Пользователь создан');
  }

  async function updateUser(
    account: UserAccount,
    send: () => Promise<UserAccount>,
    success: string
  ) {
    if (isCurrentUser(account) || pending.current.has(account.id)) return;

    pending.current.add(account.id);
    setUpdating((ids) => [...ids, account.id]);
    try {
      const updated = await send();
      setList((current) =>
        current && 'users' in current
          ? { users: current.users.map((user) => (user.id === updated.id ? updated : user)) }
          : current
      );
      toast.success(success);
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось обновить пользователя.');
    } finally {
      pending.current.delete(account.id);
      setUpdating((ids) => ids.filter((id) => id !== account.id));
    }
  }

  const users = list && 'users' in list ? list.users : null;
  const query = search.trim().toLowerCase();
  const filtered =
    users?.filter(
      (user) =>
        (roleFilter === 'ALL' || user.role === roleFilter) &&
        (user.username.toLowerCase().includes(query) || user.email?.toLowerCase().includes(query))
    ) ?? [];
  const visiblePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)));
  const rows = filtered.slice((visiblePage - 1) * pageSize, visiblePage * pageSize);

  return (
    <div className="grid min-w-0 gap-5 p-4 md:p-6">
      <section
        aria-labelledby="users-title"
        className="min-w-0 rounded-xl border border-border bg-background p-5"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h1 id="users-title" className="inline-flex items-center gap-2 text-lg font-bold">
            Пользователи
            {users && (
              <span className="text-sm font-normal text-muted-foreground tabular-nums">
                {users.length}
              </span>
            )}
          </h1>
          {users && <CreateUserDialog onCreated={addUser} />}
        </div>
        {!list ? (
          <p role="status" className="text-sm text-muted-foreground">
            Загружаем пользователей…
          </p>
        ) : 'error' in list ? (
          <div className="space-y-3">
            <p role="alert" className="text-sm text-destructive">
              {list.error}
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setList(null);
                setAttempt((previous) => previous + 1);
              }}
            >
              Повторить
            </Button>
          </div>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full sm:w-96">
                <Icon
                  icon="solar:magnifer-linear"
                  className="absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  aria-label="Поиск по имени, почте или отделу"
                  placeholder="Поиск по имени, почте или отделу"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  className="h-9 rounded-lg pl-9"
                />
              </div>
              <div
                role="group"
                aria-label="Фильтр по роли"
                className="inline-flex items-center gap-1 rounded-lg bg-muted p-[3px]"
              >
                {roleFilters.map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={roleFilter === value}
                    onClick={() => {
                      setRoleFilter(value);
                      setPage(1);
                    }}
                    className={
                      'rounded-md px-3 py-1 text-xs transition-colors ' +
                      (roleFilter === value
                        ? 'bg-background font-semibold text-foreground shadow-xs'
                        : 'font-medium text-muted-foreground hover:text-foreground')
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="min-w-0 overflow-hidden rounded-xl border border-border">
              <Table aria-labelledby="users-title">
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead scope="col" className={head}>
                      Сотрудник
                    </TableHead>
                    <TableHead scope="col" className={head}>
                      Роль
                    </TableHead>
                    <TableHead scope="col" className={head}>
                      Статус
                    </TableHead>
                    <TableHead scope="col" className={head}>
                      Последний вход
                    </TableHead>
                    <TableHead scope="col" className={head + ' text-right'}>
                      Действия
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.length ? (
                    rows.map((user) => {
                      const self = isCurrentUser(user);
                      const busy = updating.includes(user.id);
                      return (
                        <TableRow key={user.id} className={user.enabled ? undefined : 'opacity-65'}>
                          <TableCell className="max-w-64 px-3 py-2.5 whitespace-normal [overflow-wrap:anywhere]">
                            <div className="font-semibold">
                              {user.username}
                              {self && (
                                <span className="ml-1 text-xs font-normal text-muted-foreground">
                                  (вы)
                                </span>
                              )}
                            </div>
                            {user.email && (
                              <div className="text-xs text-muted-foreground">{user.email}</div>
                            )}
                          </TableCell>
                          <TableCell className="px-3 py-2.5">
                            <div
                              role="group"
                              aria-label={'Роль ' + user.username}
                              className="inline-grid grid-cols-2 gap-0.5 rounded-lg bg-muted p-0.5"
                            >
                              {(['USER', 'ADMIN'] as const).map((role) => (
                                <button
                                  key={role}
                                  type="button"
                                  aria-pressed={user.role === role}
                                  disabled={self || busy || user.role === role}
                                  onClick={() =>
                                    void updateUser(
                                      user,
                                      () => api.changeUserRole(user.id, role),
                                      'Роль изменена'
                                    )
                                  }
                                  className={
                                    'h-6 rounded-md px-2.5 text-xs font-medium transition-colors ' +
                                    (user.role === role
                                      ? 'bg-background font-semibold text-foreground shadow-xs'
                                      : 'text-muted-foreground enabled:hover:text-foreground')
                                  }
                                >
                                  {role === 'USER' ? 'User' : 'Admin'}
                                </button>
                              ))}
                            </div>
                          </TableCell>
                          <TableCell className="px-3 py-2.5">
                            <Badge
                              variant="outline"
                              className={
                                'rounded-md border px-2 py-0.5 text-[11px] font-medium ' +
                                (user.enabled
                                  ? 'border-emerald-200/80 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200'
                                  : 'border-red-200/80 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-200')
                              }
                            >
                              {user.enabled ? 'активен' : 'заблокирован'}
                            </Badge>
                          </TableCell>
                          <TableCell className="px-3 py-2.5 text-xs text-muted-foreground tabular-nums">
                            {formatLastLogin(user.lastLoginAt)}
                          </TableCell>
                          <TableCell className="px-3 py-2.5 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={self || busy}
                              className="h-8 min-w-[118px] rounded-lg px-2.5 text-xs"
                              onClick={() =>
                                void updateUser(
                                  user,
                                  () => api.setUserEnabled(user.id, !user.enabled),
                                  user.enabled
                                    ? 'Пользователь заблокирован'
                                    : 'Пользователь разблокирован'
                                )
                              }
                            >
                              {user.enabled ? 'Блокировать' : 'Разблокировать'}
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  ) : (
                    <TableRow>
                      <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                        {list.users.length ? 'Пользователи не найдены' : 'Пользователей пока нет'}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            <PaginationBar
              page={visiblePage}
              pageSize={pageSize}
              total={filtered.length}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </>
        )}
      </section>
      <PermissionsMatrix />
    </div>
  );
}
