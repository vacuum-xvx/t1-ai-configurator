package com.example.backend.service;

import java.net.InetAddress;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.UnknownHostException;
import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/**
 * Проверка URL Inference API и SSH-хостов на SSRF, запрещённые внутренние адреса и option injection.
 */
@Service
public class SsrfGuard {

    private static final Pattern SAFE_HOST_PATTERN = Pattern.compile("^[A-Za-z0-9._:\\[\\]-]{1,255}$");
    private static final Pattern SAFE_USER_PATTERN = Pattern.compile("^[A-Za-z0-9._-]{1,128}$");
    private static final Set<String> BLOCKED_INTERNAL_NAMES = Set.of(
            "localhost",
            "backend",
            "db",
            "postgres",
            "postgresql",
            "metadata",
            "metadata.google.internal"
    );

    private final Set<String> allowedInternalHosts;

    public SsrfGuard(
            @Value("${stand.security.allowed-internal-hosts:sim-llama-8b.stand,sim-qwen3-30b.stand,llm-sim,ssh-mock-stand}")
            String allowedHostsCsv
    ) {
        this.allowedInternalHosts = allowedHostsCsv == null || allowedHostsCsv.isBlank()
                ? Set.of()
                : Arrays.stream(allowedHostsCsv.split(","))
                        .map(String::trim)
                        .filter(s -> !s.isEmpty())
                        .map(s -> s.toLowerCase(Locale.ROOT))
                        .collect(Collectors.toSet());
    }

    public String validateSshHost(String rawHost) {
        if (rawHost == null || rawHost.isBlank()) {
            throw badRequest("SSH-хост обязателен");
        }
        String host = rawHost.trim();
        if (host.startsWith("-") || !SAFE_HOST_PATTERN.matcher(host).matches()) {
            throw badRequest("Недопустимый формат SSH-хоста");
        }
        checkHostAllowed(host, "SSH-хост");
        return host;
    }

    public String validateSshUser(String rawUser) {
        if (rawUser == null || rawUser.isBlank()) {
            throw badRequest("SSH-пользователь обязателен");
        }
        String user = rawUser.trim();
        if (user.startsWith("-") || !SAFE_USER_PATTERN.matcher(user).matches()) {
            throw badRequest("Недопустимое имя SSH-пользователя");
        }
        return user;
    }

    public String validateApiUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw badRequest("URL Inference API обязателен");
        }
        String trimmed = rawUrl.trim();
        URI uri;
        try {
            uri = new URI(trimmed);
        } catch (URISyntaxException e) {
            throw badRequest("Некорректный URL Inference API");
        }

        String scheme = uri.getScheme();
        if (scheme == null || (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme))) {
            throw badRequest("Inference API поддерживает только http:// и https://");
        }
        if (uri.getRawUserInfo() != null) {
            throw badRequest("Не передавайте логин/пароль в URL – используйте поле API-ключа");
        }

        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw badRequest("В URL Inference API не указан хост");
        }
        int port = uri.getPort();
        if (port != -1 && (port < 1 || port > 65535)) {
            throw badRequest("Некорректный порт в URL Inference API");
        }

        checkHostAllowed(host, "URL Inference API");
        return trimmed.replaceAll("/+$", "");
    }

    /** Домен Registry: host или host:port, без схемы и пути. */
    public String validateRegistryHost(String rawHost) {
        if (rawHost == null || rawHost.isBlank()) {
            throw badRequest("Домен Registry обязателен");
        }
        String host = rawHost.trim();
        if (host.startsWith("-") || !SAFE_HOST_PATTERN.matcher(host).matches()) {
            throw badRequest("Недопустимый домен Registry: " + rawHost);
        }
        String bare = host.startsWith("[") ? host : host.replaceFirst(":\\d+$", "");
        checkHostAllowed(bare, "Домен Registry");
        return host;
    }

    private void checkHostAllowed(String rawHost, String label) {
        String normalized = rawHost.toLowerCase(Locale.ROOT);
        if (normalized.startsWith("[") && normalized.endsWith("]")) {
            normalized = normalized.substring(1, normalized.length() - 1);
        }

        if (allowedInternalHosts.contains(normalized)) {
            return;
        }

        if (BLOCKED_INTERNAL_NAMES.contains(normalized)
                || normalized.endsWith(".svc")
                || normalized.endsWith(".svc.cluster.local")
                || normalized.endsWith(".localdomain")) {
            throw badRequest(label + " указывает на запрещённый внутренний адрес: " + rawHost);
        }

        if (isIpLiteral(normalized)) {
            try {
                InetAddress address = InetAddress.getByName(normalized);
                validateAddress(address, rawHost, label);
            } catch (UnknownHostException e) {
                throw badRequest("Некорректный IP-адрес в " + label);
            }
        }
    }

    private boolean isIpLiteral(String host) {
        return host.matches("^\\d{1,3}(\\.\\d{1,3}){3}$") || host.contains(":");
    }

    private void validateAddress(InetAddress address, String rawHost, String label) {
        if (address.isAnyLocalAddress()
                || address.isLoopbackAddress()
                || address.isLinkLocalAddress()
                || address.isMulticastAddress()) {
            throw badRequest(label + " указывает на запрещённый адрес (loopback/link-local/metadata): " + rawHost);
        }
        byte[] bytes = address.getAddress();
        if (bytes.length == 4) {
            int first = bytes[0] & 0xFF;
            int second = bytes[1] & 0xFF;
            // 169.254.0.0/16 cloud metadata
            if (first == 169 && second == 254) {
                throw badRequest(label + " указывает на запрещённый metadata-адрес: " + rawHost);
            }
            // 10.43.0.0/16 k3s default Service ClusterIP CIDR
            if (first == 10 && second == 43) {
                throw badRequest(label + " указывает на внутреннюю подсеть сервисов кластера: " + rawHost);
            }
        }
    }

    private ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
