# Этап сборки
FROM node:24-alpine AS build

WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

COPY . .
# Права читать всем: файлы могли прийти с umask 077, а nginx в образе работает не от root
RUN npm run build && chmod -R a+rX dist

# Этап запуска
FROM nginxinc/nginx-unprivileged:stable-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080
