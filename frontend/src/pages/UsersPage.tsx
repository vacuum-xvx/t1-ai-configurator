import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router';
import { api, getApiError, type AuthUser, type UserAccount } from '@/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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

  return (
    <section aria-labelledby="users-title" className="grid gap-4 p-4 md:p-6">
      <h1 id="users-title" className="text-xl font-bold">
        Пользователи
      </h1>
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
