import react from '@vitejs/plugin-react';
import { randomUUID } from 'node:crypto';
import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';

const mockAccounts = [
  {
    id: 1,
    name: 'Тестовый администратор',
    email: 'admin@t1-configurator.ru',
    role: 'ADMIN',
    password: 'admin',
  },
  {
    id: 2,
    name: 'Тестовый пользователь',
    email: 'user@t1-configurator.ru',
    role: 'USER',
    password: 'user',
  },
];
const cookieName = 'configurator_dev_session';
const sessionDuration = 8 * 60 * 60;

function respond(response, status, body) {
  response.statusCode = status;
  response.setHeader('Cache-Control', 'no-store');
  if (body === undefined) return response.end();
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.end(JSON.stringify(body));
}

function mockAuth() {
  const sessions = new Map();

  return {
    name: 'configurator-mock-auth',
    configureServer(server) {
      server.middlewares.use('/api/auth', async (request, response, next) => {
        if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress)) {
          return next();
        }

        const pathname = request.url.split('?')[0];
        const route = request.method + ' ' + pathname;
        if (!['GET /me', 'POST /login', 'POST /logout'].includes(route)) return next();

        const cookie = (request.headers.cookie ?? '')
          .split(/;\s*/)
          .find((item) => item.startsWith(cookieName + '='));
        const sessionId = cookie?.slice(cookieName.length + 1);
        const session = sessions.get(sessionId);

        if (route === 'GET /me') {
          if (session?.expiresAt > Date.now()) return respond(response, 200, session.user);
          sessions.delete(sessionId);
          return respond(response, 401, { code: 'UNAUTHENTICATED', message: 'Требуется вход.' });
        }

        const origin = request.headers.origin;
        if (origin && origin !== 'http://' + request.headers.host) {
          return respond(response, 403, {
            code: 'CSRF_INVALID',
            message: 'Источник запроса не совпадает с адресом приложения.',
          });
        }

        if (route === 'POST /logout') {
          sessions.delete(sessionId);
          response.setHeader(
            'Set-Cookie',
            cookieName + '=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'
          );
          return respond(response, 204);
        }

        let input;
        try {
          request.setEncoding('utf8');
          let body = '';
          for await (const chunk of request) {
            body += chunk;
            if (body.length > 4096)
              return respond(response, 413, { message: 'Запрос слишком большой.' });
          }
          input = JSON.parse(body);
        } catch {
          return respond(response, 400, { message: 'Не удалось прочитать данные входа.' });
        }

        const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
        const account = mockAccounts.find(
          (user) => user.email === email && user.password === input?.password
        );
        if (!account) {
          return respond(response, 401, {
            code: 'BAD_CREDENTIALS',
            message: 'Неверный email или пароль.',
          });
        }

        const user = {
          id: account.id,
          name: account.name,
          email: account.email,
          role: account.role,
        };
        const token = randomUUID();
        sessions.delete(sessionId);
        sessions.set(token, { user, expiresAt: Date.now() + sessionDuration * 1000 });
        response.setHeader(
          'Set-Cookie',
          cookieName +
            '=' +
            token +
            '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' +
            sessionDuration
        );
        return respond(response, 200, user);
      });
    },
  };
}

const frontendRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig(({ command, mode, isPreview }) => {
  const env = loadEnv(mode, frontendRoot);
  const useMockAuth = command === 'serve' && !isPreview && env.VITE_AUTH_MODE !== 'api';

  return {
    plugins: [react(), tailwindcss(), ...(useMockAuth ? [mockAuth()] : [])],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
      dedupe: ['react', 'react-dom'],
    },
    server: {
      proxy: {
        '/api': {
          target: 'http://localhost:8080',
          changeOrigin: true,
        },
      },
    },
  };
});
