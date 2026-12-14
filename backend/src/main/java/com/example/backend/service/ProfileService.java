package com.example.backend.service;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.ProfileDto;
import com.example.backend.dto.StandJobResponseDto;
import com.example.backend.entity.AppUser;
import com.example.backend.entity.UserFavorite;
import com.example.backend.entity.UserSshKey;
import com.example.backend.repository.AiModelRepository;
import com.example.backend.repository.AppUserRepository;
import com.example.backend.repository.CalculationComparisonRepository;
import com.example.backend.repository.CalculationRepository;
import com.example.backend.repository.GpuConfigurationRepository;
import com.example.backend.repository.GpuRepository;
import com.example.backend.repository.ServerPlatformRepository;
import com.example.backend.repository.StandJobRepository;
import com.example.backend.repository.UserFavoriteRepository;
import com.example.backend.repository.UserSshKeyRepository;

import lombok.RequiredArgsConstructor;

@Service
@Transactional
@RequiredArgsConstructor
public class ProfileService {

    static final Set<String> FAVORITE_KINDS = Set.of("model", "gpu", "platform", "config", "calculation", "comparison");
    private static final int MAX_FAVORITES = 500;
    private static final int MAX_SSH_KEYS = 20;
    private static final int MAX_KEY_LENGTH = 16_384;
    private static final Pattern HF_TOKEN = Pattern.compile("hf_[A-Za-z0-9]{20,200}");
    private static final Pattern KEY_BLOCK = Pattern.compile(
            "-----BEGIN ((?:OPENSSH|RSA|EC|DSA) )?PRIVATE KEY-----\\s*(.+?)\\s*-----END \\1?PRIVATE KEY-----",
            Pattern.DOTALL);

    private final AppUserRepository users;
    private final UserFavoriteRepository favorites;
    private final UserSshKeyRepository sshKeys;
    private final CalculationRepository calculations;
    private final CalculationComparisonRepository comparisons;
    private final StandJobRepository jobs;
    private final StandJobService jobService;
    private final AiModelRepository models;
    private final GpuRepository gpus;
    private final ServerPlatformRepository platforms;
    private final GpuConfigurationRepository configurations;
    private final SecretCryptoService crypto;

    @Transactional(readOnly = true)
    public ProfileDto get(String username) {
        AppUser user = user(username);
        List<ProfileDto.SshKeyDto> keys = sshKeys.findByUserIdOrderByCreatedAtDesc(user.getId()).stream()
                .map(k -> new ProfileDto.SshKeyDto(k.getId(), k.getName(), k.getKeyType(), k.getCreatedAt()))
                .toList();
        return new ProfileDto(
                user.getUsername(),
                user.getRole().name(),
                user.getEmail(),
                user.getDepartment(),
                user.getLastLoginAt(),
                user.getHfTokenEnc() != null,
                user.getHfTokenUpdatedAt(),
                keys,
                new ProfileDto.Stats(
                        calculations.countByAuthorIgnoreCase(user.getUsername()),
                        comparisons.countByAuthorIgnoreCase(user.getUsername()),
                        jobs.countByAuthorId(user.getId()),
                        favorites.countByUserId(user.getId())));
    }

    // --- Токен Hugging Face ---

    public ProfileDto setHfToken(String username, String token) {
        String trimmed = token == null ? "" : token.trim();
        if (!HF_TOKEN.matcher(trimmed).matches()) {
            throw bad("Токен Hugging Face начинается с hf_ и состоит из латинских букв и цифр");
        }
        AppUser user = user(username);
        user.setHfTokenEnc(crypto.encrypt(trimmed));
        user.setHfTokenUpdatedAt(Instant.now());
        return get(username);
    }

    public ProfileDto clearHfToken(String username) {
        AppUser user = user(username);
        user.setHfTokenEnc(null);
        user.setHfTokenUpdatedAt(null);
        return get(username);
    }

    // --- SSH-ключи ---

    public ProfileDto addSshKey(String username, String name, String privateKey) {
        AppUser user = user(username);
        String title = name == null ? "" : name.trim();
        if (title.isEmpty() || title.length() > 100) throw bad("Назовите ключ: до 100 символов");
        if (sshKeys.existsByUserIdAndNameIgnoreCase(user.getId(), title)) throw bad("Ключ с таким названием уже есть");
        if (sshKeys.findByUserIdOrderByCreatedAtDesc(user.getId()).size() >= MAX_SSH_KEYS) {
            throw bad("Не больше " + MAX_SSH_KEYS + " ключей");
        }
        String key = privateKey == null ? "" : privateKey.replace("\r\n", "\n").trim();
        UserSshKey entity = new UserSshKey();
        entity.setUserId(user.getId());
        entity.setName(title);
        entity.setKeyType(keyType(key));
        entity.setPrivateKeyEnc(crypto.encrypt(key + "\n"));
        sshKeys.save(entity);
        return get(username);
    }

    public ProfileDto deleteSshKey(String username, Long id) {
        AppUser user = user(username);
        sshKeys.delete(sshKeys.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Ключ не найден")));
        return get(username);
    }

    /** Ключ для стенда: только свой. Пустой Optional – пользователя нет (вызов вне сессии). */
    @Transactional(readOnly = true)
    public Optional<String> ownSshKey(String username, Long keyId) {
        return users.findByUsernameIgnoreCase(username).map(user -> sshKeys.findByIdAndUserId(keyId, user.getId())
                .map(k -> crypto.decrypt(k.getPrivateKeyEnc()))
                .orElseThrow(() -> bad("Сохранённый SSH-ключ не найден")));
    }

    /**
     * Формат ключа по заголовку. Ключ с паролем не принимаем: исполнитель подключается без вопросов,
     * пароль ему спросить негде.
     */
    static String keyType(String key) {
        if (key.length() > MAX_KEY_LENGTH) throw bad("Ключ слишком длинный");
        if (key.contains("BEGIN ENCRYPTED PRIVATE KEY") || key.contains("Proc-Type: 4,ENCRYPTED")) {
            throw bad("Ключ защищён паролем. Сохраните копию без пароля: ssh-keygen -p -N \"\" -f <файл>");
        }
        Matcher m = KEY_BLOCK.matcher(key);
        if (!m.find()) throw bad("Это не приватный ключ: нужен текст от BEGIN … PRIVATE KEY до END … PRIVATE KEY");
        String kind = m.group(1) == null ? "PKCS#8" : m.group(1).trim();
        if (!"OPENSSH".equals(kind)) return kind;
        // Новый формат OpenSSH: шифрование видно только внутри – поле ciphername после "openssh-key-v1\0"
        try {
            ByteBuffer body = ByteBuffer.wrap(Base64.getMimeDecoder().decode(m.group(2)));
            byte[] magic = new byte[15];
            body.get(magic);
            if (!"openssh-key-v1\0".equals(new String(magic, StandardCharsets.US_ASCII))) throw bad("Повреждённый ключ OpenSSH");
            byte[] cipher = new byte[body.getInt()];
            body.get(cipher);
            if (!"none".equals(new String(cipher, StandardCharsets.US_ASCII))) {
                throw bad("Ключ защищён паролем. Сохраните копию без пароля: ssh-keygen -p -N \"\" -f <файл>");
            }
        } catch (IllegalArgumentException | java.nio.BufferUnderflowException e) {
            throw bad("Повреждённый ключ OpenSSH");
        }
        return "OpenSSH";
    }

    // --- Избранное ---

    @Transactional(readOnly = true)
    public List<ProfileDto.FavoriteDto> favorites(String username) {
        AppUser user = user(username);
        return favorites.findByUserIdOrderByCreatedAtDesc(user.getId()).stream()
                .flatMap(f -> favoriteName(f).map(name ->
                        new ProfileDto.FavoriteDto(f.getKind(), f.getItemId(), name, f.getCreatedAt())).stream())
                .toList();
    }

    public void addFavorite(String username, String kind, Long itemId) {
        if (!FAVORITE_KINDS.contains(kind)) throw bad("Неизвестный раздел избранного: " + kind);
        AppUser user = user(username);
        if (favorites.findByUserIdAndKindAndItemId(user.getId(), kind, itemId).isPresent()) return;
        if (favorites.countByUserId(user.getId()) >= MAX_FAVORITES) throw bad("В избранном не больше " + MAX_FAVORITES + " записей");
        UserFavorite favorite = new UserFavorite();
        favorite.setUserId(user.getId());
        favorite.setKind(kind);
        favorite.setItemId(itemId);
        if (favoriteName(favorite).isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Запись не найдена");
        favorites.save(favorite);
    }

    public void removeFavorite(String username, String kind, Long itemId) {
        AppUser user = user(username);
        favorites.findByUserIdAndKindAndItemId(user.getId(), kind, itemId).ifPresent(favorites::delete);
    }

    private Optional<String> favoriteName(UserFavorite f) {
        Long id = f.getItemId();
        return switch (f.getKind()) {
            case "model" -> models.findById(id).map(m -> m.getName());
            case "gpu" -> gpus.findById(id).map(g -> g.getName());
            case "platform" -> platforms.findById(id).map(p -> p.getName());
            case "config" -> configurations.findById(id).map(c -> c.getName());
            case "calculation" -> calculations.findById(id).map(c -> "Расчёт №" + c.getId());
            case "comparison" -> comparisons.findById(id).map(c -> c.getName());
            default -> Optional.empty();
        };
    }

    // --- Мои тесты ---

    @Transactional(readOnly = true)
    public List<StandJobResponseDto> tests(String username, int limit) {
        return jobService.getForAuthor(user(username).getId(), limit);
    }

    private AppUser user(String username) {
        return users.findByUsernameIgnoreCase(username)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Войдите в систему"));
    }

    private static ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
