import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { useOutletContext } from 'react-router';
import { api, getApiError, type AuthUser, type LoginCredentials, type UserAccount } from '@/api';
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

function formatCreatedAt(value: string) {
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
  } = useForm<LoginCredentials>({
    defaultValues: { username: '', password: '' },
    mode: 'onTouched',
  });

  function changeOpen(nextOpen: boolean) {
    if (isSubmitting) return;
    if (!nextOpen) reset();
    setOpen(nextOpen);
  }

  async function submit(credentials: LoginCredentials) {
    try {
      const account = await api.createUser(credentials);
      reset();
      setOpen(false);
      onCreated(account);
    } catch (cause) {
      const error = getApiError(cause);
      if (error.status === 409) {
        setError('username', { message: error.message }, { shouldFocus: true });
        return;
      }

      const usernameError = error.fieldErrors?.username;
      const passwordError = error.fieldErrors?.password;
      if (usernameError) setError('username', { message: usernameError });
      if (passwordError) setError('password', { message: passwordError });
      if (!usernameError && !passwordError) {
        setError('root', { message: error.message || 'Не удалось создать пользователя.' });
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button">Добавить пользователя</Button>
      </DialogTrigger>
      <DialogContent showCloseButton={!isSubmitting}>
        <DialogHeader>
          <DialogTitle>Добавление пользователя</DialogTitle>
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

export default function UsersPage() {
  const currentUser = useOutletContext<AuthUser>();
  const [list, setList] = useState<UsersList>(null);
  const [attempt, setAttempt] = useState(0);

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

  function addUser(user: UserAccount) {
    setList((current) =>
      current && 'users' in current ? { users: [user, ...current.users] } : current
    );
    toast.success('Пользователь создан');
  }

  return (
    <section aria-labelledby="users-title" className="grid gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="users-title" className="text-xl font-bold">
          Пользователи
        </h1>
        {list && 'users' in list && <CreateUserDialog onCreated={addUser} />}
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
        <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-background">
          <Table aria-labelledby="users-title">
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead scope="col">Логин</TableHead>
                <TableHead scope="col">Роль</TableHead>
                <TableHead scope="col">Статус</TableHead>
                <TableHead scope="col">Дата создания</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.users.length ? (
                list.users.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell className="font-medium">
                      {user.username}
                      {user.username === currentUser.username && (
                        <span className="ml-1 text-xs font-normal text-muted-foreground">(вы)</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={user.role === 'ADMIN' ? 'default' : 'outline'}>
                        {user.role}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{user.enabled ? 'Активен' : 'Отключён'}</Badge>
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {formatCreatedAt(user.createdAt)}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                    Пользователей пока нет
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
