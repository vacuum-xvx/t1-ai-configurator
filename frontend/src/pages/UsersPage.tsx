import { useEffect, useRef, useState } from 'react';
import { roleLabels } from '@/lib/role';
import { Icon } from '@iconify/react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { useOutletContext } from 'react-router';
import {
  api,
  getApiError,
  type AuthRole,
  type AuthUser,
  type CreateUserInput,
  type UserAccount,
} from '@/api';
import { Badge } from '@/components/ui/badge';
import { displayText } from '@/lib/utils';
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
import { Field, FieldDescription, FieldError, FieldLabel, FieldTitle } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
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
  const [role, setRole] = useState<AuthRole>('USER');
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CreateUserInput>({
    defaultValues: { username: '', email: '', password: '', department: '' },
    mode: 'onTouched',
  });

  function resetForm() {
    reset();
    setRole('USER');
  }

  function changeOpen(nextOpen: boolean) {
    if (isSubmitting) return;
    if (!nextOpen) resetForm();
    setOpen(nextOpen);
  }

  async function submit(credentials: CreateUserInput) {
    let account: UserAccount;
    try {
      account = await api.createUser(credentials);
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
      const departmentError = error.fieldErrors?.department;
      if (usernameError) setError('username', { message: usernameError });
      if (emailError) setError('email', { message: emailError });
      if (passwordError) setError('password', { message: passwordError });
      if (departmentError) setError('department', { message: departmentError });
      if (!usernameError && !emailError && !passwordError && !departmentError) {
        setError('root', { message: error.message || 'Не удалось создать пользователя.' });
      }
      return;
    }

    const departmentNotStored = !account.department?.trim();
    let roleError: string | null = null;
    if (role !== account.role) {
      try {
        account = await api.changeUserRole(account.id, role);
      } catch (cause) {
        roleError = getApiError(cause).message;
      }
    }

    resetForm();
    setOpen(false);
    onCreated(account);
    if (roleError != null) {
      toast.error('Пользователь создан. Не удалось подтвердить роль Admin.', {
        description:
          [roleError, departmentNotStored ? 'Сервер не подтвердил сохранение отдела.' : null]
            .filter(Boolean)
            .join(' ') || undefined,
      });
    } else if (departmentNotStored) {
      toast.warning('Пользователь создан. Сервер не подтвердил сохранение отдела.');
    } else {
      toast.success('Пользователь создан');
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" className="rounded-lg">
          <Icon icon="solar:add-circle-linear" aria-hidden="true" /> Добавить
        </Button>
      </DialogTrigger>
      <DialogContent
        size="sm"
        onOpenAutoFocus={(event) => event.preventDefault()}
        showCloseButton={!isSubmitting}
      >
        <DialogHeader>
          <DialogTitle>Новый пользователь</DialogTitle>
          <DialogDescription className="sr-only">
            Укажите логин, email, отдел, пароль и роль новой учётной записи.
          </DialogDescription>
        </DialogHeader>
        <form
          id="create-user-form"
          className="flex flex-col gap-3.5"
          noValidate
          onSubmit={handleSubmit(submit)}
        >
          <Field data-invalid={!!errors.username} className="gap-2">
            <FieldLabel htmlFor="create-user-username">Логин</FieldLabel>
            <Input
              id="create-user-username"
              placeholder="ivan.petrov"
              className="rounded-lg focus-visible:border-foreground focus-visible:ring-0"
              autoComplete="off"
              aria-invalid={!!errors.username}
              aria-describedby={
                errors.username
                  ? 'create-user-username-hint create-user-username-error'
                  : 'create-user-username-hint'
              }
              disabled={isSubmitting}
              {...register('username', {
                required: 'Введите логин.',
                minLength: {
                  value: 3,
                  message: 'Логин должен содержать не менее 3 символов.',
                },
                maxLength: {
                  value: 100,
                  message: 'Логин должен содержать не более 100 символов.',
                },
                pattern: {
                  value: /^[A-Za-z0-9._-]+$/,
                  message:
                    'Используйте латинские буквы, цифры, точку, дефис или подчёркивание без пробелов.',
                },
              })}
            />
            <FieldDescription id="create-user-username-hint">
              Для входа в приложение. Латинские буквы, цифры и символы . - _ без пробелов.
            </FieldDescription>
            <FieldError id="create-user-username-error">{errors.username?.message}</FieldError>
          </Field>
          <Field data-invalid={!!errors.email} className="gap-2">
            <FieldLabel htmlFor="create-user-email">Email</FieldLabel>
            <Input
              id="create-user-email"
              placeholder="i.petrov@t1-configurator.ru"
              className="rounded-lg focus-visible:border-foreground focus-visible:ring-0"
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
          <Field data-invalid={!!errors.department} className="gap-2">
            <FieldLabel htmlFor="create-user-department">Отдел</FieldLabel>
            <Input
              id="create-user-department"
              placeholder="Пресейл ИИ-решений"
              className="rounded-lg focus-visible:border-foreground focus-visible:ring-0"
              aria-invalid={!!errors.department}
              aria-describedby={errors.department ? 'create-user-department-error' : undefined}
              disabled={isSubmitting}
              {...register('department', {
                setValueAs: (value: string) => value.trim(),
                required: 'Введите отдел.',
                maxLength: { value: 150, message: 'Отдел должен содержать не более 150 символов.' },
              })}
            />
            <FieldError id="create-user-department-error">{errors.department?.message}</FieldError>
          </Field>
          <Field data-invalid={!!errors.password} className="gap-2">
            <FieldLabel htmlFor="create-user-password">Пароль</FieldLabel>
            <PasswordInput
              id="create-user-password"
              className="rounded-lg focus-visible:border-foreground focus-visible:ring-0"
              autoComplete="new-password"
              aria-invalid={!!errors.password}
              aria-describedby={
                errors.password
                  ? 'create-user-password-hint create-user-password-error'
                  : 'create-user-password-hint'
              }
              disabled={isSubmitting}
              {...register('password', {
                required: 'Введите пароль.',
                minLength: { value: 12, message: 'Пароль должен содержать не менее 12 символов.' },
                maxLength: {
                  value: 128,
                  message: 'Пароль должен содержать не более 128 символов.',
                },
                validate: (value) => {
                  const trimmed = value.trim();
                  if (!trimmed) return 'Пароль не может состоять из пробелов.';
                  return new Set(trimmed).size > 1 || 'Используйте хотя бы два разных символа.';
                },
              })}
            />
            <FieldDescription id="create-user-password-hint">
              От 12 до 128 символов. Используйте хотя бы два разных символа.
            </FieldDescription>
            <FieldError id="create-user-password-error">{errors.password?.message}</FieldError>
          </Field>
          <Field className="gap-2">
            <FieldTitle id="create-user-role-label" className="gap-1">
              Роль
              <Tooltip>
                <TooltipTrigger
                  type="button"
                  aria-label="Что означают роли"
                  className="inline-flex cursor-help text-muted-foreground hover:text-foreground"
                >
                  <Icon
                    icon="solar:question-circle-linear"
                    className="text-[15px]"
                    aria-hidden="true"
                  />
                </TooltipTrigger>
                <TooltipContent className="max-w-64">
                  User может выполнять расчёты и запускать тесты. Admin также управляет каталогом,
                  настройками и пользователями.
                </TooltipContent>
              </Tooltip>
            </FieldTitle>
            <div
              role="group"
              aria-labelledby="create-user-role-label"
              className="grid grid-cols-3 gap-2"
            >
              {(['USER', 'ADMIN', 'DEMO'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  disabled={isSubmitting}
                  aria-pressed={role === option}
                  onClick={() => setRole(option)}
                  className={
                    'h-10 rounded-lg border text-sm font-semibold transition-colors disabled:opacity-60 ' +
                    (role === option
                      ? 'border-foreground bg-foreground text-background'
                      : 'border-border bg-background text-foreground hover:border-foreground/40')
                  }
                >
                  {roleLabels[option]}
                </button>
              ))}
            </div>
          </Field>
          <FieldError>{errors.root?.message}</FieldError>
        </form>
        <DialogFooter className="-mx-6 -mb-6 mt-1 rounded-b-2xl px-6">
          <DialogClose asChild>
            <Button type="button" variant="outline" className="rounded-lg" disabled={isSubmitting}>
              Отмена
            </Button>
          </DialogClose>
          <Button
            type="submit"
            form="create-user-form"
            className="rounded-lg"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Добавляем…' : 'Добавить'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const userRoles = ['USER', 'ADMIN', 'DEMO'] as const;

const roleFilters = [
  { value: 'ALL', label: 'Все' },
  { value: 'USER', label: 'Инженер' },
  { value: 'ADMIN', label: 'Администратор' },
  { value: 'DEMO', label: 'Жюри' },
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
                        <span aria-hidden="true">–</span>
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
  // Жюри видит список (логины и почты замаскированы на сервере), но ничего не меняет
  const readOnly = currentUser.role === 'DEMO';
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
        (user.username.toLowerCase().includes(query) ||
          user.email?.toLowerCase().includes(query) ||
          user.department?.toLowerCase().includes(query))
    ) ?? [];
  const visiblePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)));
  const rows = filtered.slice((visiblePage - 1) * pageSize, visiblePage * pageSize);

  return (
    <div className="grid min-w-0 gap-5 p-4 md:p-6">
      <section
        aria-labelledby="users-title"
        className="@container/users min-w-0 rounded-xl border border-border bg-background p-4 sm:p-5"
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
          {users && !readOnly && <CreateUserDialog onCreated={addUser} />}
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
                className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-muted p-[3px]"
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
              <Table aria-labelledby="users-title" className="min-w-[43rem]">
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead scope="col" className={head + ' min-w-28'}>
                      Сотрудник
                    </TableHead>
                    <TableHead scope="col" className={head + ' min-w-23'}>
                      Отдел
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
                      const roleDisabled = readOnly || self || busy;
                      const roleLabel = 'Роль ' + user.username;
                      const changeRole = (role: AuthRole) =>
                        void updateUser(
                          user,
                          () => api.changeUserRole(user.id, role),
                          'Роль изменена'
                        );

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
                            {displayText(user.email) && (
                              <div className="text-xs text-muted-foreground">{user.email}</div>
                            )}
                          </TableCell>
                          <TableCell className="max-w-64 px-3 py-2.5 whitespace-normal text-muted-foreground [overflow-wrap:anywhere]">
                            {displayText(user.department) ?? 'нет данных'}
                          </TableCell>
                          <TableCell className="px-2 py-2.5">
                            <div className="@min-[54rem]/users:hidden">
                              <Select
                                value={user.role}
                                disabled={roleDisabled}
                                onValueChange={(value) => {
                                  const role = userRoles.find((option) => option === value);
                                  if (role) changeRole(role);
                                }}
                              >
                                <SelectTrigger
                                  aria-label={roleLabel}
                                  size="sm"
                                  className="w-32 px-2 text-xs disabled:opacity-100"
                                >
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent position="popper" align="start">
                                  {userRoles.map((role) => (
                                    <SelectItem key={role} value={role}>
                                      {roleLabels[role]}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div
                              role="group"
                              aria-label={roleLabel}
                              className="hidden gap-0.5 rounded-lg bg-muted p-0.5 @min-[54rem]/users:inline-flex"
                            >
                              {userRoles.map((role) => (
                                <button
                                  key={role}
                                  type="button"
                                  aria-pressed={user.role === role}
                                  disabled={roleDisabled || user.role === role}
                                  onClick={() => changeRole(role)}
                                  className={
                                    'h-6 rounded-md px-2.5 text-xs font-medium transition-colors ' +
                                    (user.role === role
                                      ? 'bg-background font-semibold text-foreground shadow-xs'
                                      : 'text-muted-foreground enabled:hover:text-foreground')
                                  }
                                >
                                  {roleLabels[role]}
                                </button>
                              ))}
                            </div>
                          </TableCell>
                          <TableCell className="px-3 py-2.5">
                            <Badge
                              variant={user.enabled ? 'success' : 'outline'}
                              className={
                                'rounded-md text-[11px]' +
                                (user.enabled
                                  ? ''
                                  : ' border-red-200/80 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-200')
                              }
                            >
                              {user.enabled ? 'активен' : 'заблокирован'}
                            </Badge>
                          </TableCell>
                          <TableCell className="px-3 py-2.5 text-xs text-muted-foreground tabular-nums">
                            {formatLastLogin(user.lastLoginAt)}
                          </TableCell>
                          <TableCell className="px-3 py-2.5 text-right">
                            {!readOnly && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={self || busy}
                                className="h-8 rounded-lg px-2.5 text-xs @min-[54rem]/users:min-w-[118px]"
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
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  ) : (
                    <TableRow>
                      <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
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
