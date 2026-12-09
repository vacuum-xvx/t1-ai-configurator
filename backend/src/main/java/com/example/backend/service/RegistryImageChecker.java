package com.example.backend.service;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.stereotype.Service;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Проверяет, что образ есть в Registry и доступен с сохранёнными учётными данными:
 * запрашивает манифест по Registry HTTP API v2. Сам образ не скачивается.
 * TLS проверяется всегда.
 */
@Service
public class RegistryImageChecker {

    public enum Code { OK, NOT_FOUND, UNAUTHORIZED, UNREACHABLE, INVALID }

    public record Result(Code code, String message) {
        public boolean ok() {
            return code == Code.OK;
        }
    }

    private static final String ACCEPT = String.join(", ",
            "application/vnd.oci.image.index.v1+json",
            "application/vnd.docker.distribution.manifest.list.v2+json",
            "application/vnd.oci.image.manifest.v1+json",
            "application/vnd.docker.distribution.manifest.v2+json");
    private static final Pattern AUTH_PARAM = Pattern.compile("(\\w+)=\"([^\"]*)\"");
    private static final Duration TIMEOUT = Duration.ofSeconds(8);

    private final SsrfGuard ssrfGuard;
    private final ObjectMapper objectMapper;
    private final HttpClient client = HttpClient.newBuilder()
            .connectTimeout(TIMEOUT)
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

    public RegistryImageChecker(SsrfGuard ssrfGuard, ObjectMapper objectMapper) {
        this.ssrfGuard = ssrfGuard;
        this.objectMapper = objectMapper;
    }

    public Result check(ImageRef ref, String username, String password) {
        String host = ssrfGuard.validateRegistryHost(ref.apiHost());
        URI manifest = URI.create("https://" + host + "/v2/" + ref.repository() + "/manifests/" + ref.tag());
        try {
            HttpResponse<Void> first = head(manifest, null);
            int status = first.statusCode();
            if (status == 401) {
                String challenge = first.headers().firstValue("WWW-Authenticate").orElse("");
                String auth = authorize(challenge, ref, username, password);
                if (auth == null) {
                    return unauthorized(username);
                }
                status = head(manifest, auth).statusCode();
            }
            return byStatus(status, ref, username);
        } catch (AuthFailed e) {
            return new Result(Code.UNAUTHORIZED, e.getMessage());
        } catch (IOException e) {
            return new Result(Code.UNREACHABLE,
                    "Registry недоступен: " + describe(e));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return new Result(Code.UNREACHABLE, "Проверка прервана");
        }
    }

    private Result byStatus(int status, ImageRef ref, String username) {
        if (status >= 200 && status < 300) {
            return new Result(Code.OK, "Образ доступен");
        }
        if (status == 404) {
            return new Result(Code.NOT_FOUND,
                    "В Registry нет образа " + ref.repository() + " с тегом " + ref.tag());
        }
        if (status == 401 || status == 403) {
            return unauthorized(username);
        }
        return new Result(Code.UNREACHABLE, "Registry ответил HTTP " + status);
    }

    private Result unauthorized(String username) {
        return new Result(Code.UNAUTHORIZED, username == null || username.isBlank()
                ? "Registry требует вход – укажите логин и пароль в Docker Registry"
                : "Registry отклонил логин или пароль, либо у пользователя нет доступа к образу");
    }

    private HttpResponse<Void> head(URI uri, String authorization) throws IOException, InterruptedException {
        HttpRequest.Builder builder = HttpRequest.newBuilder(uri)
                .timeout(TIMEOUT)
                .header("Accept", ACCEPT)
                .method("HEAD", HttpRequest.BodyPublishers.noBody());
        if (authorization != null) {
            builder.header("Authorization", authorization);
        }
        return client.send(builder.build(), HttpResponse.BodyHandlers.discarding());
    }

    /** Заголовок Authorization по вызову из WWW-Authenticate: Basic или токен Bearer. */
    private String authorize(String challenge, ImageRef ref, String username, String password)
            throws IOException, InterruptedException {
        String lower = challenge.toLowerCase(Locale.ROOT);
        String basic = username != null && !username.isBlank()
                ? "Basic " + Base64.getEncoder().encodeToString(
                        (username + ":" + (password == null ? "" : password)).getBytes(StandardCharsets.UTF_8))
                : null;
        if (lower.startsWith("basic")) {
            return basic;
        }
        if (!lower.startsWith("bearer")) {
            return basic;
        }

        Map<String, String> params = new HashMap<>();
        Matcher matcher = AUTH_PARAM.matcher(challenge);
        while (matcher.find()) {
            params.put(matcher.group(1).toLowerCase(Locale.ROOT), matcher.group(2));
        }
        String realm = params.get("realm");
        if (realm == null || realm.isBlank()) {
            return basic;
        }
        String realmUrl = ssrfGuard.validateApiUrl(realm);
        StringBuilder url = new StringBuilder(realmUrl).append(realmUrl.contains("?") ? "&" : "?");
        if (params.containsKey("service")) {
            url.append("service=").append(enc(params.get("service"))).append('&');
        }
        url.append("scope=").append(enc("repository:" + ref.repository() + ":pull"));

        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(url.toString())).timeout(TIMEOUT).GET();
        if (basic != null) {
            builder.header("Authorization", basic);
        }
        HttpResponse<String> response = client.send(builder.build(), HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() == 401 || response.statusCode() == 403) {
            throw new AuthFailed("Registry отклонил логин или пароль");
        }
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new IOException("сервер авторизации ответил HTTP " + response.statusCode());
        }
        JsonNode body = objectMapper.readTree(response.body());
        String token = body.path("token").asText("");
        if (token.isBlank()) {
            token = body.path("access_token").asText("");
        }
        return token.isBlank() ? basic : "Bearer " + token;
    }

    private static String enc(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    /** Частые сетевые ошибки – понятным текстом, остальное как есть. */
    private static String describe(IOException e) {
        if (e instanceof javax.net.ssl.SSLException) {
            return "соединение оборвалось, возможно нужен VPN";
        }
        if (e instanceof java.net.http.HttpConnectTimeoutException
                || e instanceof java.net.http.HttpTimeoutException) {
            return "не ответил за " + TIMEOUT.toSeconds() + " с";
        }
        if (e instanceof java.net.ConnectException) {
            return "соединение отклонено, проверьте домен";
        }
        if (e.getCause() instanceof java.nio.channels.UnresolvedAddressException
                || e instanceof java.net.UnknownHostException) {
            return "домен не найден";
        }
        String message = e.getMessage();
        if (message == null || message.isBlank()) {
            return e.getClass().getSimpleName();
        }
        return message.length() > 200 ? message.substring(0, 200) : message;
    }

    private static final class AuthFailed extends IOException {
        AuthFailed(String message) {
            super(message);
        }
    }
}
