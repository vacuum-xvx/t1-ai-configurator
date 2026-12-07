# Stands Release (Backend, Agent & Frontend) Implementation Plan

**Goal:** Deliver a production-ready «Стенды» subsystem across Spring Boot backend, `tools/stand-agent`, and the real React/TypeScript frontend (`App.tsx` `/stands`), with smart pull-based job routing prioritizing real GPU stands over demo simulators.

**Architecture:** PostgreSQL stores `stand_registries`, `stand_engine_images`, `stands`, and `stand_models`, while `stand_jobs` gains `stand_id`, `target_stand_id`, and nullable `calculation_id`. Agents authenticate with per-stand Bearer tokens (SHA-256 hashed, with legacy fallback on `stand.agent.token`), report health/models via `POST /api/stands/agent/heartbeat`, and pull matched jobs via `GET /api/stand/jobs/next` using an atomic single-row `FOR UPDATE SKIP LOCKED` claim after pure Java routing evaluation (`StandRoutingEngine`). The frontend adds `/stands` with three tabs (Active Stands, Connect Wizard, Images & Registry) and upgrades `StandJobsList` with stand info and routing diagnostics.

**Tech Stack:** Java 21 / Spring Boot 4 (Spring Data JPA, Flyway, Jackson 3 `tools.jackson`, JUnit 5, Mockito, Gradle), Python 3 stdlib (`tools/stand-agent`), React 19 / TypeScript / Vite / Tailwind CSS / shadcn/ui / `@iconify/react` / Sonner.

**Spec:** `docs/stands/2026-12-06-stands-release-design.md`

## Global Constraints

- **Never `git push`** without explicit user approval.
- **Do not modify** `frontend/src/mockup/` or commit the user's pre-existing uncommitted changes in `frontend/src/mockup/` and `frontend/src/components/ui/select.tsx`.
- Backend uses `server.servlet.context-path: /api` and `spring.jpa.hibernate.ddl-auto: validate` — Flyway SQL and JPA entities must match strictly.
- Backend uses Jackson 3 (`tools.jackson.databind.ObjectMapper`), NOT `com.fasterxml.jackson`.
- Real GPU stands (`isSimulator = false`) record `TestSourceType.OUR_SERVICE`; simulators (`isSimulator = true`) and legacy tokens record `TestSourceType.SIMULATOR`.
- Stand `ONLINE` threshold is 30 seconds (`lastSeenAt > now - 30s`); `CONNECTING` when `lastSeenAt == null`; `OFFLINE` otherwise.
- Docker Registry passwords are stored server-side and NEVER returned in any API response (only `hasPassword: boolean`).

---

## File Map

**Backend (Create):**
- `backend/src/main/resources/db/migration/V14__create_stands.sql`
- `backend/src/main/java/com/example/backend/entity/StandRegistry.java`
- `backend/src/main/java/com/example/backend/entity/StandEngineImageKind.java`
- `backend/src/main/java/com/example/backend/entity/StandEngineImage.java`
- `backend/src/main/java/com/example/backend/entity/StandStatus.java`
- `backend/src/main/java/com/example/backend/entity/Stand.java`
- `backend/src/main/java/com/example/backend/repository/StandRegistryRepository.java`
- `backend/src/main/java/com/example/backend/repository/StandEngineImageRepository.java`
- `backend/src/main/java/com/example/backend/repository/StandRepository.java`
- `backend/src/main/java/com/example/backend/dto/StandRegistryRequestDto.java`
- `backend/src/main/java/com/example/backend/dto/StandRegistryResponseDto.java`
- `backend/src/main/java/com/example/backend/dto/StandEngineImageRequestDto.java`
- `backend/src/main/java/com/example/backend/dto/StandEngineImageResponseDto.java`
- `backend/src/main/java/com/example/backend/dto/StandRequestDto.java`
- `backend/src/main/java/com/example/backend/dto/StandResponseDto.java`
- `backend/src/main/java/com/example/backend/dto/StandCreatedResponseDto.java`
- `backend/src/main/java/com/example/backend/dto/StandAcceptingRequestDto.java`
- `backend/src/main/java/com/example/backend/dto/StandTokenResponseDto.java`
- `backend/src/main/java/com/example/backend/dto/StandHeartbeatRequestDto.java`
- `backend/src/main/java/com/example/backend/dto/StandHeartbeatResponseDto.java`
- `backend/src/main/java/com/example/backend/dto/StandJobRoutingResponseDto.java`
- `backend/src/main/java/com/example/backend/service/StandTokenUtil.java`
- `backend/src/main/java/com/example/backend/service/StandAgentAuthService.java`
- `backend/src/main/java/com/example/backend/service/StandRoutingEngine.java`
- `backend/src/main/java/com/example/backend/service/StandService.java`
- `backend/src/main/java/com/example/backend/controller/StandController.java`
- `backend/src/test/java/com/example/backend/StandServiceTest.java`
- `backend/src/test/java/com/example/backend/StandJobRoutingTest.java`

**Backend (Modify):**
- `backend/src/main/java/com/example/backend/entity/StandJob.java`
- `backend/src/main/java/com/example/backend/repository/AiModelRepository.java`
- `backend/src/main/java/com/example/backend/repository/StandJobRepository.java`
- `backend/src/main/java/com/example/backend/dto/StandJobCreateRequestDto.java`
- `backend/src/main/java/com/example/backend/dto/StandJobResponseDto.java`
- `backend/src/main/java/com/example/backend/config/StandAgentAuthInterceptor.java`
- `backend/src/main/java/com/example/backend/config/StandWebMvcConfig.java`
- `backend/src/main/java/com/example/backend/service/StandJobService.java`
- `backend/src/main/java/com/example/backend/controller/StandJobController.java`
- `backend/src/test/java/com/example/backend/StandJobServiceTest.java`

**Agent (Modify / Create):**
- `tools/stand-agent/agent.py`
- `tools/stand-agent/test_agent.py`

**Frontend (Modify / Create):**
- `frontend/src/api-types.ts`
- `frontend/src/api.ts`
- `frontend/src/App.tsx`
- `frontend/src/pages/index.ts`
- `frontend/src/components/ui/Layout.tsx`
- `frontend/src/components/tests/StandJobsList.tsx`
- `frontend/src/components/stands/standUtils.ts`
- `frontend/src/components/stands/StandRoutingDialog.tsx`
- `frontend/src/components/stands/StandRunJobDialog.tsx`
- `frontend/src/components/stands/StandEditDialog.tsx`
- `frontend/src/components/stands/StandCard.tsx`
- `frontend/src/components/stands/StandConnectWizard.tsx`
- `frontend/src/components/stands/StandRegistryTab.tsx`
- `frontend/src/pages/StandsPage.tsx`

---

### Task 1: Flyway Migration, JPA Entities & Repositories

**Files:**
- Create: `backend/src/main/resources/db/migration/V14__create_stands.sql`
- Create: `backend/src/main/java/com/example/backend/entity/StandRegistry.java`
- Create: `backend/src/main/java/com/example/backend/entity/StandEngineImageKind.java`
- Create: `backend/src/main/java/com/example/backend/entity/StandEngineImage.java`
- Create: `backend/src/main/java/com/example/backend/entity/StandStatus.java`
- Create: `backend/src/main/java/com/example/backend/entity/Stand.java`
- Modify: `backend/src/main/java/com/example/backend/entity/StandJob.java`
- Create: `backend/src/main/java/com/example/backend/repository/StandRegistryRepository.java`
- Create: `backend/src/main/java/com/example/backend/repository/StandEngineImageRepository.java`
- Create: `backend/src/main/java/com/example/backend/repository/StandRepository.java`
- Modify: `backend/src/main/java/com/example/backend/repository/AiModelRepository.java`
- Modify: `backend/src/main/java/com/example/backend/repository/StandJobRepository.java`

**Interfaces:**
- Produces: Entities `Stand`, `StandRegistry`, `StandEngineImage`, `StandEngineImageKind`, `StandStatus`, updated `StandJob` (`calculation` nullable, `stand`, `targetStand`), and repositories with `StandRepository.findByTokenHash`, `StandJobRepository.findQueuedBatch`, `StandJobRepository.lockQueuedById`, `StandJobRepository.lockNextQueuedWithoutTarget`, `StandJobRepository.countByStandAndStatus`, `StandJobRepository.countRunningGroupedByStand`, `StandJobRepository.findAllForStand`, `AiModelRepository.findByHfIdIgnoreCase`.

- [ ] **Step 1: Create Flyway migration `V14__create_stands.sql`**

```sql
CREATE TABLE stand_registries (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    domain VARCHAR(255) NOT NULL UNIQUE,
    username VARCHAR(255),
    password TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE stand_engine_images (
    id BIGSERIAL PRIMARY KEY,
    registry_id BIGINT NOT NULL REFERENCES stand_registries(id) ON DELETE RESTRICT,
    name VARCHAR(255) NOT NULL,
    tag VARCHAR(100) NOT NULL DEFAULT 'latest',
    kind VARCHAR(20) NOT NULL CHECK (kind IN ('GPU', 'SIMULATOR', 'AGENT')),
    arch VARCHAR(100),
    summary TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_stand_engine_images_ref UNIQUE (registry_id, name, tag)
);

CREATE TABLE stands (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE,
    host VARCHAR(255) NOT NULL,
    gpu_id BIGINT REFERENCES gpus(id) ON DELETE RESTRICT,
    gpu_count INTEGER NOT NULL DEFAULT 1 CHECK (gpu_count >= 0),
    platform_id BIGINT REFERENCES server_platforms(id) ON DELETE RESTRICT,
    hardware_description VARCHAR(255),
    is_simulator BOOLEAN NOT NULL DEFAULT FALSE,
    accepting_jobs BOOLEAN NOT NULL DEFAULT TRUE,
    max_concurrent_jobs INTEGER NOT NULL DEFAULT 1 CHECK (max_concurrent_jobs >= 1),
    supports_all_models BOOLEAN NOT NULL DEFAULT FALSE,
    engine_image_id BIGINT REFERENCES stand_engine_images(id) ON DELETE SET NULL,
    engine_image_ref VARCHAR(500),
    runtime VARCHAR(100),
    runtime_version VARCHAR(100),
    agent_version VARCHAR(100),
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    token_prefix VARCHAR(16) NOT NULL,
    last_seen_at TIMESTAMP WITH TIME ZONE,
    comment TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_stands_gpu CHECK (is_simulator = TRUE OR (gpu_id IS NOT NULL AND gpu_count >= 1))
);

CREATE TABLE stand_models (
    stand_id BIGINT NOT NULL REFERENCES stands(id) ON DELETE CASCADE,
    model_id BIGINT NOT NULL REFERENCES models(id) ON DELETE CASCADE,
    PRIMARY KEY (stand_id, model_id)
);

ALTER TABLE stand_jobs
    ALTER COLUMN calculation_id DROP NOT NULL;

ALTER TABLE stand_jobs
    ADD COLUMN stand_id BIGINT REFERENCES stands(id) ON DELETE SET NULL,
    ADD COLUMN target_stand_id BIGINT REFERENCES stands(id) ON DELETE SET NULL;

CREATE INDEX idx_stand_jobs_stand_status
    ON stand_jobs(stand_id, status);

CREATE INDEX idx_stand_jobs_target_stand
    ON stand_jobs(target_stand_id);

-- Базовые записи Docker Hub и популярных движков
INSERT INTO stand_registries (name, domain)
VALUES ('Docker Hub', 'docker.io');

INSERT INTO stand_engine_images (registry_id, name, tag, kind, arch, summary)
SELECT r.id, v.name, v.tag, v.kind, v.arch, v.summary
FROM stand_registries r
JOIN (
    VALUES
        ('vllm/vllm-openai', 'latest', 'GPU', 'CUDA 12.x (NVIDIA)', 'Официальный OpenAI-совместимый сервер vLLM'),
        ('lmsysorg/sglang', 'latest', 'GPU', 'CUDA 12.x (NVIDIA)', 'Высокопроизводительный движок SGLang')
) AS v(name, tag, kind, arch, summary) ON TRUE
WHERE r.domain = 'docker.io';
```

- [ ] **Step 2: Create new JPA entities (`StandRegistry`, `StandEngineImageKind`, `StandEngineImage`, `StandStatus`, `Stand`)**

Create `StandRegistry.java`:
```java
package com.example.backend.entity;

import java.time.OffsetDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "stand_registries")
public class StandRegistry {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false, unique = true)
    private String domain;

    @Column
    private String username;

    @Column(columnDefinition = "TEXT")
    private String password;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;
}
```

Create `StandEngineImageKind.java`:
```java
package com.example.backend.entity;

public enum StandEngineImageKind {
    GPU,
    SIMULATOR,
    AGENT
}
```

Create `StandEngineImage.java`:
```java
package com.example.backend.entity;

import java.time.OffsetDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "stand_engine_images")
public class StandEngineImage {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "registry_id", nullable = false)
    private StandRegistry registry;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false, length = 100)
    private String tag = "latest";

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private StandEngineImageKind kind = StandEngineImageKind.GPU;

    @Column(length = 100)
    private String arch;

    @Column(columnDefinition = "TEXT")
    private String summary;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    public String getFullImage() {
        String prefix = registry != null && registry.getDomain() != null && !registry.getDomain().isBlank()
                ? registry.getDomain() + "/"
                : "";
        return prefix + name + ":" + (tag == null || tag.isBlank() ? "latest" : tag);
    }
}
```

Create `StandStatus.java`:
```java
package com.example.backend.entity;

public enum StandStatus {
    CONNECTING,
    ONLINE,
    OFFLINE
}
```

Create `Stand.java`:
```java
package com.example.backend.entity;

import java.time.OffsetDateTime;
import java.util.LinkedHashSet;
import java.util.Set;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "stands")
public class Stand {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String name;

    @Column(nullable = false)
    private String host;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "gpu_id")
    private Gpu gpu;

    @Column(name = "gpu_count", nullable = false)
    private Integer gpuCount = 1;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "platform_id")
    private ServerPlatform platform;

    @Column(name = "hardware_description")
    private String hardwareDescription;

    @Column(name = "is_simulator", nullable = false)
    private boolean simulator = false;

    @Column(name = "accepting_jobs", nullable = false)
    private boolean acceptingJobs = true;

    @Column(name = "max_concurrent_jobs", nullable = false)
    private Integer maxConcurrentJobs = 1;

    @Column(name = "supports_all_models", nullable = false)
    private boolean supportsAllModels = false;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "engine_image_id")
    private StandEngineImage engineImage;

    @Column(name = "engine_image_ref", length = 500)
    private String engineImageRef;

    @Column(length = 100)
    private String runtime;

    @Column(name = "runtime_version", length = 100)
    private String runtimeVersion;

    @Column(name = "agent_version", length = 100)
    private String agentVersion;

    @Column(name = "token_hash", nullable = false, unique = true, length = 64)
    private String tokenHash;

    @Column(name = "token_prefix", nullable = false, length = 16)
    private String tokenPrefix;

    @Column(name = "last_seen_at")
    private OffsetDateTime lastSeenAt;

    @Column(columnDefinition = "TEXT")
    private String comment;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(
            name = "stand_models",
            joinColumns = @JoinColumn(name = "stand_id"),
            inverseJoinColumns = @JoinColumn(name = "model_id")
    )
    private Set<AiModel> models = new LinkedHashSet<>();
}
```

- [ ] **Step 3: Update `StandJob.java` to add `stand`, `targetStand`, and nullable `calculation`**

In `StandJob.java`:
- Change `@ManyToOne(fetch = FetchType.LAZY, optional = false)` / `@JoinColumn(name = "calculation_id", nullable = false)` to `@ManyToOne(fetch = FetchType.LAZY)` / `@JoinColumn(name = "calculation_id")`.
- Add:
```java
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "stand_id")
    private Stand stand;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "target_stand_id")
    private Stand targetStand;
```

- [ ] **Step 4: Create new repositories & update `AiModelRepository` and `StandJobRepository`**

Create `StandRegistryRepository.java`:
```java
package com.example.backend.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.example.backend.entity.StandRegistry;

public interface StandRegistryRepository extends JpaRepository<StandRegistry, Long> {
    List<StandRegistry> findAllByOrderByCreatedAtAscIdAsc();
    boolean existsByDomainIgnoreCase(String domain);
}
```

Create `StandEngineImageRepository.java`:
```java
package com.example.backend.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.example.backend.entity.StandEngineImage;

public interface StandEngineImageRepository extends JpaRepository<StandEngineImage, Long> {
    List<StandEngineImage> findAllByOrderByCreatedAtDescIdDesc();
    boolean existsByRegistryId(Long registryId);
    boolean existsByRegistryIdAndNameIgnoreCaseAndTagIgnoreCase(Long registryId, String name, String tag);
}
```

Create `StandRepository.java`:
```java
package com.example.backend.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import com.example.backend.entity.Stand;

public interface StandRepository extends JpaRepository<Stand, Long> {

    @EntityGraph(attributePaths = {"gpu", "platform", "engineImage", "engineImage.registry", "models"})
    List<Stand> findAllByOrderByCreatedAtDescIdDesc();

    @EntityGraph(attributePaths = {"gpu", "platform", "engineImage", "engineImage.registry", "models"})
    Optional<Stand> findWithDetailsById(Long id);

    @EntityGraph(attributePaths = {"gpu", "platform", "engineImage", "engineImage.registry", "models"})
    Optional<Stand> findByTokenHash(String tokenHash);

    boolean existsByNameIgnoreCase(String name);

    boolean existsByNameIgnoreCaseAndIdNot(String name, Long id);
}
```

Update `AiModelRepository.java` to add:
```java
    Optional<AiModel> findByHfIdIgnoreCase(String hfId);
```

Update `StandJobRepository.java` to add:
```java
    @Query("""
            SELECT j FROM StandJob j
            WHERE j.stand.id = :standId OR j.targetStand.id = :standId
            ORDER BY j.createdAt DESC, j.id DESC
            """)
    List<StandJob> findAllForStand(@Param("standId") Long standId);

    @Query(value = """
            SELECT *
            FROM stand_jobs
            WHERE status = 'QUEUED'
            ORDER BY created_at, id
            LIMIT 100
            """, nativeQuery = true)
    List<StandJob> findQueuedBatch();

    @Query(value = """
            SELECT *
            FROM stand_jobs
            WHERE id = :id
              AND status = 'QUEUED'
            FOR UPDATE SKIP LOCKED
            """, nativeQuery = true)
    Optional<StandJob> lockQueuedById(@Param("id") Long id);

    @Query(value = """
            SELECT *
            FROM stand_jobs
            WHERE status = 'QUEUED'
              AND target_stand_id IS NULL
            ORDER BY created_at, id
            LIMIT 1
            FOR UPDATE SKIP LOCKED
            """, nativeQuery = true)
    Optional<StandJob> lockNextQueuedWithoutTarget();

    long countByStandIdAndStatus(Long standId, StandJobStatus status);

    @Query("""
            SELECT j.stand.id, COUNT(j)
            FROM StandJob j
            WHERE j.stand IS NOT NULL AND j.status = :status
            GROUP BY j.stand.id
            """)
    List<Object[]> countGroupedByStandAndStatus(@Param("status") StandJobStatus status);
```

- [ ] **Step 5: Verify compilation**

Run: `cd backend && ./gradlew compileJava compileTestJava`
Expected: BUILD SUCCESSFUL.

- [ ] **Step 6: Commit Task 1**

```bash
git add backend/src/main/resources/db/migration/V14__create_stands.sql \
        backend/src/main/java/com/example/backend/entity/ \
        backend/src/main/java/com/example/backend/repository/
git commit -m "feat(backend): add Flyway migration V14, Stand entities and repositories"
```

---

### Task 2: Agent Token Auth, Stand Service, Registries/Images & REST Controller

**Files:**
- Create: `backend/src/main/java/com/example/backend/service/StandTokenUtil.java`
- Create: `backend/src/main/java/com/example/backend/service/StandAgentAuthService.java`
- Create: `backend/src/main/java/com/example/backend/dto/StandRegistryRequestDto.java`
- Create: `backend/src/main/java/com/example/backend/dto/StandRegistryResponseDto.java`
- Create: `backend/src/main/java/com/example/backend/dto/StandEngineImageRequestDto.java`
- Create: `backend/src/main/java/com/example/backend/dto/StandEngineImageResponseDto.java`
- Create: `backend/src/main/java/com/example/backend/dto/StandRequestDto.java`
- Create: `backend/src/main/java/com/example/backend/dto/StandResponseDto.java`
- Create: `backend/src/main/java/com/example/backend/dto/StandCreatedResponseDto.java`
- Create: `backend/src/main/java/com/example/backend/dto/StandAcceptingRequestDto.java`
- Create: `backend/src/main/java/com/example/backend/dto/StandTokenResponseDto.java`
- Create: `backend/src/main/java/com/example/backend/dto/StandHeartbeatRequestDto.java`
- Create: `backend/src/main/java/com/example/backend/dto/StandHeartbeatResponseDto.java`
- Create: `backend/src/main/java/com/example/backend/service/StandService.java`
- Create: `backend/src/main/java/com/example/backend/controller/StandController.java`
- Modify: `backend/src/main/java/com/example/backend/config/StandAgentAuthInterceptor.java`
- Modify: `backend/src/main/java/com/example/backend/config/StandWebMvcConfig.java`
- Test: `backend/src/test/java/com/example/backend/StandServiceTest.java`

**Interfaces:**
- Consumes: Task 1 entities and repositories.
- Produces:
  - `StandAgentAuthService.authenticate(String authorization)` → `AgentPrincipal(Stand stand, boolean legacy)`
  - `StandService.computeStatus(Stand stand, OffsetDateTime now)` → `StandStatus`
  - REST endpoints under `/api/stands`, `/api/stands/registries`, `/api/stands/images`, `/api/stands/agent/heartbeat`.

- [ ] **Step 1: Write failing unit tests in `StandServiceTest.java`**

Cover:
1. `createGeneratesTokenHashesItAndReturnsPlaintextOnce` — creates a real GPU stand, verifies `tokenHash` is 64-char SHA-256 of returned `agentToken`, `tokenPrefix` starts with `stnd_`, `status == CONNECTING`.
2. `createRealStandWithoutGpuThrowsBadRequest` — `isSimulator = false` and `gpuId = null` → `400`.
3. `rotateTokenReplacesHashAndReturnsNewToken` — old hash differs from new hash, new `agentToken` returned.
4. `deleteStandWithRunningJobsThrowsConflict` — `countByStandIdAndStatus(id, RUNNING) == 1` → `409 Conflict`.
5. `heartbeatUpdatesLastSeenRuntimeAndSyncsModelsByHfId` — authenticates stand, sets `lastSeenAt`, `runtime`, `runtimeVersion`, `agentVersion`, matches `modelHfIds` via `modelRepository.findByHfIdIgnoreCase`, updates `stand.models`.
6. `deleteRegistryWithImagesThrowsConflict` — `imageRepository.existsByRegistryId(id) == true` → `409 Conflict`.
7. `agentAuthResolvesPersonalTokenAndFallsBackToLegacyToken` — verifies personal token lookup, legacy fallback, and invalid token `401`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && ./gradlew test --tests com.example.backend.StandServiceTest`
Expected: FAIL (classes not found).

- [ ] **Step 3: Implement `StandTokenUtil`, `StandAgentAuthService`, all DTOs, `StandService`, `StandController`, and update `StandAgentAuthInterceptor` + `StandWebMvcConfig`**

Key implementation details:
- `StandTokenUtil`:
  - `generateToken()`: `"stnd_" + HexFormat.of().formatHex(32 SecureRandom bytes)`.
  - `sha256Hex(String token)`: lowercase 64-char hex SHA-256.
  - `prefix(String token)`: first 10 chars (`stnd_xxxxx`).
- `StandAgentAuthService`:
  - `record AgentPrincipal(Stand stand, boolean legacy) {}`
  - Injects `StandRepository` and `@Value("${stand.agent.token:}") String legacyAgentToken`.
  - Checks `Authorization` starts with `"Bearer "` and non-blank token.
  - First searches `standRepository.findByTokenHash(StandTokenUtil.sha256Hex(provided))`.
  - If empty and `legacyAgentToken` is non-blank, compares with `MessageDigest.isEqual`.
  - Otherwise throws `ResponseStatusException(HttpStatus.UNAUTHORIZED, ...)`.
- `StandService`:
  - `public static final long ONLINE_THRESHOLD_SECONDS = 30L;`
  - `computeStatus(Stand stand, OffsetDateTime now)`: `CONNECTING` if `lastSeenAt == null`, `ONLINE` if `lastSeenAt.isAfter(now.minusSeconds(ONLINE_THRESHOLD_SECONDS))`, else `OFFLINE`.
  - `getAll()` fetches running/done job counts in 2 grouped queries (`countGroupedByStandAndStatus(RUNNING)` and `countGroupedByStandAndStatus(DONE)`) to avoid N+1 queries.
  - `create(StandRequestDto)` validates unique name, GPU required if `!isSimulator`, `gpuCount >= 1` if `!isSimulator`, resolves `gpu`, `platform`, `engineImage`, `models`, generates token, saves, returns `StandCreatedResponseDto`.
  - `update(Long id, StandRequestDto)` validates unique name (`existsByNameIgnoreCaseAndIdNot`), updates fields and models, returns `StandResponseDto`.
  - `setAccepting(Long id, boolean accepting)` updates `acceptingJobs`.
  - `rotateToken(Long id)` generates new token, saves new hash & prefix, returns `StandTokenResponseDto`.
  - `delete(Long id)` checks `jobRepository.countByStandIdAndStatus(id, StandJobStatus.RUNNING) > 0` → `409 Conflict`, then deletes.
  - `heartbeat(String authorization, StandHeartbeatRequestDto dto)` authenticates via `StandAgentAuthService`; for legacy returns `StandHeartbeatResponseDto(null, "ONLINE", true, 0)`; for stand updates `lastSeenAt`, non-blank `runtime`, `runtimeVersion`, `agentVersion`, and if `Boolean.TRUE.equals(dto.getSyncModels()) && dto.getModelHfIds() != null`, resolves matching `AiModel` entities by `findByHfIdIgnoreCase` and replaces `stand.getModels()`.
  - Registry & Engine Image CRUD with duplicate checks (`409 Conflict`) and delete protection (`409 Conflict`).
- `StandAgentAuthInterceptor` & `StandWebMvcConfig`:
  - Use `StandAgentAuthService.authenticate(auth)` for `/stand/jobs/next`, `/stand/jobs/*/result`, `/stand/jobs/*/fail`, and `/stands/agent/heartbeat`.

- [ ] **Step 4: Run tests to verify `StandServiceTest` passes**

Run: `cd backend && ./gradlew test --tests com.example.backend.StandServiceTest`
Expected: PASS.

- [ ] **Step 5: Commit Task 2**

```bash
git add backend/src/main/java/com/example/backend/dto/ \
        backend/src/main/java/com/example/backend/service/StandTokenUtil.java \
        backend/src/main/java/com/example/backend/service/StandAgentAuthService.java \
        backend/src/main/java/com/example/backend/service/StandService.java \
        backend/src/main/java/com/example/backend/controller/StandController.java \
        backend/src/main/java/com/example/backend/config/ \
        backend/src/test/java/com/example/backend/StandServiceTest.java
git commit -m "feat(backend): add stand management API, personal agent tokens, heartbeat and registry catalog"
```

---

### Task 3: Smart Job Routing (`StandRoutingEngine`), `StandJobService` & `StandJobController`

**Files:**
- Create: `backend/src/main/java/com/example/backend/service/StandRoutingEngine.java`
- Create: `backend/src/main/java/com/example/backend/dto/StandJobRoutingResponseDto.java`
- Modify: `backend/src/main/java/com/example/backend/dto/StandJobCreateRequestDto.java`
- Modify: `backend/src/main/java/com/example/backend/dto/StandJobResponseDto.java`
- Modify: `backend/src/main/java/com/example/backend/service/StandJobService.java`
- Modify: `backend/src/main/java/com/example/backend/controller/StandJobController.java`
- Modify: `backend/src/test/java/com/example/backend/StandJobServiceTest.java`
- Create: `backend/src/test/java/com/example/backend/StandJobRoutingTest.java`

**Interfaces:**
- Consumes: Task 1 repositories, Task 2 `StandAgentAuthService` & `StandService.computeStatus`.
- Produces:
  - `StandRoutingEngine.evaluate(Stand, StandJob, List<Stand>, Map<Long, Long>, OffsetDateTime)` → `RoutingDecision(boolean eligible, String reason)`
  - `StandRoutingEngine.rankStands(StandJob, List<Stand>, Map<Long, Long>, OffsetDateTime)` → `List<StandJobRoutingResponseDto.StandCandidateDto>`
  - Updated `/api/stand/jobs` (`POST` with optional `calculationId` & `targetStandId`, `GET ?standId=`, `GET /{id}/routing`, smart `GET /next`, owner-checked `POST /{id}/result` & `/fail`).

- [ ] **Step 1: Write failing tests in `StandJobRoutingTest.java` and update `StandJobServiceTest.java`**

Cover in `StandJobRoutingTest.java`:
1. `realGpuStandMatchesGpuCountAndModel` — real GPU stand claims matching job, sets `stand_id`, `status = RUNNING`.
2. `realGpuStandSkipsWrongGpuOrInsufficientCardsOrMissingModel` — skips incompatible jobs, picks compatible one later in FIFO queue.
3. `supportsAllModelsStandTakesAnyModelMatchingGpu` — stand with `supportsAllModels = true` and empty `models` takes matching GPU job.
4. `targetStandJobOnlyClaimedByTargetStand` — non-target stand skips it; target stand claims it.
5. `simulatorYieldsWhenOnlineRealGpuStandCanHandleJob` — online real GPU stand exists → simulator gets `null` (`204`); when real GPU stand is offline or paused → simulator claims job.
6. `busierStandYieldsToLessLoadedOnlineEligiblePeer` — stand A has 1 running job (max 2), stand B has 0 running jobs (max 2) → stand A yields, stand B claims.
7. `pausedStandUpdatesLastSeenAndReturnsNull` — `acceptingJobs = false` still updates `lastSeenAt` and returns `null`.
8. `completeFromRealStandCreatesOurServiceBenchmarkAndRejectsForeignStand` — `sourceType == OUR_SERVICE`; another stand's token gets `403 Forbidden`.
9. `completeFromSimulatorStandCreatesSimulatorBenchmark` — `sourceType == SIMULATOR`.
10. `routingDiagnosticRanksEligibleRealBeforeSimulatorAndExplainsRejections` — verifies `getRouting(jobId)` output order and Russian reasons.
11. `createJobWithoutCalculationIdAndWithTargetStandSucceeds` — nullable `calculationId` works cleanly.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && ./gradlew test --tests com.example.backend.StandJobRoutingTest`
Expected: FAIL.

- [ ] **Step 3: Implement `StandRoutingEngine`, update DTOs, `StandJobService`, and `StandJobController`**

Key rules in `StandRoutingEngine`:
- Pure methods (no DB calls, takes `stands`, `runningCounts`, `now`):
  - `checkBaseCapability(Stand stand, StandJob job)`:
    1. If `job.getTargetStand() != null && !job.getTargetStand().getId().equals(stand.getId())` → `(false, "Назначена на стенд " + job.getTargetStand().getName())`.
    2. If `!stand.isAcceptingJobs()` → `(false, "Стенд на паузе (приём заявок выключен)")`.
    3. If `!stand.isSupportsAllModels()` and none of `stand.getModels()` has `id.equals(job.getModel().getId())` → `(false, "Нет модели " + job.getModel().getName())`.
    4. If `!stand.isSimulator()`:
       - If `stand.getGpu() == null || !stand.getGpu().getId().equals(job.getGpu().getId())` → `(false, "Другой GPU (" + (stand.getGpu() != null ? stand.getGpu().getName() : "не указан") + ")")`.
       - If `stand.getGpuCount() < job.getGpuCount()` → `(false, "Недостаточно карт: " + stand.getGpuCount() + " из " + job.getGpuCount())`.
    5. Otherwise base capability OK!
  - `canClaimNow(Stand stand, StandJob job, List<Stand> allStands, Map<Long, Long> runningCounts, OffsetDateTime now)`:
    - Checks `checkBaseCapability` + `running < maxConcurrentJobs`.
    - If `stand.isSimulator() && job.getTargetStand() == null`: if any `other` in `allStands` is `!other.isSimulator()`, `ONLINE`, `checkBaseCapability(other, job).ok()` → returns `(false, "Есть живой реальный GPU-стенд")`.
    - Least-loaded check: find all `other` in `allStands` with `other.isSimulator() == stand.isSimulator()`, `ONLINE`, `checkBaseCapability(other, job).ok()`, `running(other) < other.getMaxConcurrentJobs()`. If `minRunning < running(stand)` → returns `(false, "Есть менее загруженный подходящий стенд")`.
    - Returns `(true, stand.isSimulator() ? "Симулятор (резерв)" : stand.getGpuCount() + "× " + stand.getGpu().getName())`.
- Important transaction detail in `StandJobService.getNext`:
  - Persist `stand.setLastSeenAt(now); standRepository.saveAndFlush(stand);` even when returning `null` (204) — since `@Transactional` commits on normal return `null`, saving `stand` commits `lastSeenAt` cleanly!
- In `StandJobResponseDto`:
  - Keep existing fields intact; add `StandRefDto stand`, `StandRefDto targetStand`, `TestSourceType sourceType` (where `sourceType` is derived: if `stand != null` → `stand.isSimulator() ? SIMULATOR : OUR_SERVICE`; else if `testId != null` → `SIMULATOR`, else `null`).

- [ ] **Step 4: Run the entire backend test suite**

Run: `cd backend && ./gradlew test`
Expected: ALL backend tests PASS (including existing `StandJobServiceTest` and new `StandServiceTest` & `StandJobRoutingTest`).

- [ ] **Step 5: Commit Task 3**

```bash
git add backend/src/main/java/com/example/backend/dto/ \
        backend/src/main/java/com/example/backend/service/StandRoutingEngine.java \
        backend/src/main/java/com/example/backend/service/StandJobService.java \
        backend/src/main/java/com/example/backend/controller/StandJobController.java \
        backend/src/test/java/com/example/backend/
git commit -m "feat(backend): add smart stand job routing, ownership checks and routing diagnostics"
```

---

### Task 4: Update `tools/stand-agent/agent.py` for Real GPU (`ENGINE_URL`) & Heartbeat

**Files:**
- Modify: `tools/stand-agent/agent.py`
- Create: `tools/stand-agent/test_agent.py`

**Interfaces:**
- Consumes: `POST /api/stands/agent/heartbeat`, `GET /api/stand/jobs/next`, `POST /api/stand/jobs/{id}/result`, `POST /api/stand/jobs/{id}/fail`.
- Produces: Dual-mode `agent.py` supporting `ENGINE_URL` (auto-discovers `/v1/models` on real vLLM/SGLang GPU servers) and legacy `SIMULATORS_FILE`.

- [ ] **Step 1: Write failing Python unit tests in `tools/stand-agent/test_agent.py`**

Test:
1. `discover_engine_models` parses OpenAI `/v1/models` JSON `{"data": [{"id": "meta-llama/Llama-3.3-70B-Instruct"}]}` and returns `[]` on connection error without crashing.
2. `resolve_target` resolves `(base_url, tokenizer)` from `ENGINE_URL` (verifying model is in discovered models, or returning clear error) AND from `SIMULATORS_FILE` map.
3. `send_heartbeat` posts expected JSON `{runtime, runtimeVersion, agentVersion, modelHfIds, syncModels}` to `/stands/agent/heartbeat`.
4. `build_command` builds valid `vllm bench serve` args for both modes.

- [ ] **Step 2: Run tests to verify they fail**

Run: `python3 -m unittest tools/stand-agent/test_agent.py -v`
Expected: FAIL.

- [ ] **Step 3: Refactor `tools/stand-agent/agent.py` cleanly**

- Avoid reading `os.environ["API_URL"]` / `SIMULATORS_FILE` at import time (load in `load_config()` inside `main()` so the module is cleanly importable and testable!).
- Support `ENGINE_URL` (e.g. `http://127.0.0.1:8000`), `TOKENIZER` (optional override; defaults to job's `hfId`), `SYNC_MODELS` (`true` by default when `ENGINE_URL` is set, `false` otherwise unless set), `AGENT_VERSION` (`1.1.0`), `RUNTIME` (defaults to `vLLM` when `ENGINE_URL` is set, `llm-d-inference-sim` otherwise), `RUNTIME_VERSION`.
- Send `POST /stands/agent/heartbeat` on startup and every poll cycle.

- [ ] **Step 4: Run Python tests**

Run: `python3 -m unittest tools/stand-agent/test_agent.py -v`
Expected: PASS.

- [ ] **Step 5: Commit Task 4**

```bash
git add tools/stand-agent/agent.py tools/stand-agent/test_agent.py
git commit -m "feat(stand-agent): add ENGINE_URL auto-discovery and heartbeat protocol"
```

---

### Task 5: Frontend API Types, Client, Navigation & `StandJobsList` Enhancements

**Files:**
- Modify: `frontend/src/api-types.ts`
- Modify: `frontend/src/api.ts`
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/pages/index.ts`
- Modify: `frontend/src/components/ui/Layout.tsx`
- Create: `frontend/src/components/stands/standUtils.ts`
- Create: `frontend/src/components/stands/StandRoutingDialog.tsx`
- Modify: `frontend/src/components/tests/StandJobsList.tsx`

**Interfaces:**
- Consumes: Task 2 & Task 3 REST API contracts.
- Produces: Full TS types (`Stand`, `StandCreated`, `StandInput`, `StandRegistry`, `StandRegistryInput`, `StandEngineImage`, `StandEngineImageInput`, `StandJobRouting`, updated `StandJob` / `StandJobInput`), `api.*` methods, `/stands` sidebar link & route, `StandRoutingDialog`, and enhanced `StandJobsList`.

- [ ] **Step 1: Add TypeScript interfaces to `frontend/src/api-types.ts`**

Add:
- `StandStatus = 'CONNECTING' | 'ONLINE' | 'OFFLINE'`
- `StandEngineImageKind = 'GPU' | 'SIMULATOR' | 'AGENT'`
- `StandRegistry`, `StandRegistryInput`
- `StandEngineImage`, `StandEngineImageInput`
- `Stand`, `StandCreated`, `StandInput`, `StandTokenResponse`
- `StandJobRouting`, `StandRoutingCandidate`
- Update `StandJobInput` with optional `targetStandId?: number | null`, and `StandJob` with `stand?: { id: number; name: string } | null`, `targetStand?: { id: number; name: string } | null`, `sourceType?: TestSourceType | null`.

- [ ] **Step 2: Add API methods to `frontend/src/api.ts`**

- `getStands(signal?)`, `getStand(id, signal?)`, `createStand(payload)`, `updateStand(id, payload)`, `setStandAccepting(id, acceptingJobs)`, `rotateStandToken(id)`, `deleteStand(id)`
- `getStandRegistries()`, `createStandRegistry(payload)`, `deleteStandRegistry(id)`
- `getStandImages()`, `createStandImage(payload)`, `deleteStandImage(id)`
- Update `getStandJobs(signal?, standId?)` to append `?standId=...` when provided.
- Add `getStandJobRouting(id)`.

- [ ] **Step 3: Create `standUtils.ts` and `StandRoutingDialog.tsx`**

- `standUtils.ts`:
  - `formatRelativeSeen(iso: string | null)`: «только что», «12 сек назад», «3 мин назад», «никогда».
  - `standStatusMeta(stand: Stand)`: label + Tailwind badge classes for `ONLINE` (active / paused), `CONNECTING`, `OFFLINE`.
  - `buildDockerCommand(apiUrl: string, token: string, engineUrl: string, runtime?: string | null)`: copyable `docker run` snippet for `stand-agent`.
  - `buildPythonCommand(apiUrl: string, token: string, engineUrl: string, runtime?: string | null)`: copyable `python3 agent.py` snippet.
  - `defaultApiUrl()`: `${window.location.origin}/api`.
- `StandRoutingDialog.tsx`:
  - Fetches `api.getStandJobRouting(jobId)` when opened.
  - Renders clean table of all stands: name, status, real GPU vs Simulator badge, current load (`running / max`), verdict (`Подходит` / `Отклонён`), and exact reason from backend.

- [ ] **Step 4: Update `StandJobsList.tsx`, `Layout.tsx`, `pages/index.ts`, and wire placeholder/import in `App.tsx` (completed in Task 6)**

- In `StandJobsList.tsx`:
  - Add column «Стенд» showing `job.stand?.name` (or `цель: ${job.targetStand.name}` if `QUEUED` and targeted, or «Общий пул»).
  - For `QUEUED` jobs add compact button «Почему ждёт?» opening `StandRoutingDialog`.
  - For `DONE` jobs pick `testSources[job.sourceType ?? 'SIMULATOR']`.
- In `pages/index.ts`: add `'/stands': { section: 'Справочники', title: 'Стенды' }`.
- In `Layout.tsx`: add `<NavLink to="/stands">` with `solar:server-minimalistic-linear` right after `/tests`.

- [ ] **Step 5: Commit Task 5 (after Task 6 wires `StandsPage` into `App.tsx`, or commit foundation now without broken import)**

Note: Keep `App.tsx` clean by either adding `StandsPage` in Task 6 or wiring it together. Let's commit Task 5 (`api-types.ts`, `api.ts`, `standUtils.ts`, `StandRoutingDialog.tsx`, `StandJobsList.tsx`, `pages/index.ts`, `Layout.tsx`) and verify `npm run typecheck`.

Run: `cd frontend && npm run typecheck`
Expected: PASS.

```bash
git add frontend/src/api-types.ts frontend/src/api.ts \
        frontend/src/pages/index.ts frontend/src/components/ui/Layout.tsx \
        frontend/src/components/stands/standUtils.ts \
        frontend/src/components/stands/StandRoutingDialog.tsx \
        frontend/src/components/tests/StandJobsList.tsx
git commit -m "feat(frontend): add stands API client, navigation, routing diagnostics and StandJobsList updates"
```

---

### Task 6: Frontend `/stands` Page — Pool, Connect Wizard & Registry/Images

**Files:**
- Create: `frontend/src/components/stands/StandRunJobDialog.tsx`
- Create: `frontend/src/components/stands/StandEditDialog.tsx`
- Create: `frontend/src/components/stands/StandCard.tsx`
- Create: `frontend/src/components/stands/StandConnectWizard.tsx`
- Create: `frontend/src/components/stands/StandRegistryTab.tsx`
- Create: `frontend/src/pages/StandsPage.tsx`
- Modify: `frontend/src/App.tsx`

**Interfaces:**
- Consumes: Task 5 API methods, types, `standUtils`, `StandRoutingDialog`.
- Produces: Complete `/stands` page with all user scenarios working end-to-end against Spring Boot API.

- [ ] **Step 1: Create `StandRunJobDialog.tsx`**

- Lets user launch a benchmark job right from a stand card:
  - Model select (prioritizes stand's deployed models at the top, plus all catalog models).
  - GPU (pre-filled from stand; editable if simulator), GPU count (pre-filled from stand), TP (auto-clamped `<= gpuCount`), weights/KV precision (`FP16`, `BF16`, `FP8`).
  - Load: `inputTokens` (default 1024), `outputTokens` (default 256), `concurrency` (default 8), `requestRate` (optional).
  - Switch: «Направить только на этот стенд» (default `true` → sets `targetStandId = stand.id`; `false` → `targetStandId = null` to test pool routing).
  - Calls `api.createStandJob(payload)` → toast success + calls `onCreated()`.

- [ ] **Step 2: Create `StandEditDialog.tsx`**

- Dialog with 2 clean tabs:
  - **Параметры стенда:** name, host, mode (Real GPU / Simulator), GPU, gpuCount, platform, hardwareDescription, engine image (from catalog or custom ref), maxConcurrentJobs, `supportsAllModels` toggle + multi-select checkboxes for catalog models, comment → `api.updateStand(stand.id, payload)`.
  - **Подключение агента:** shows `tokenPrefix`, current `runtime`/`agentVersion`/`lastSeenAt`, button «Перевыпустить токен» (`api.rotateStandToken(stand.id)`), and once rotated displays the one-time token + copyable `docker run` and `python3 agent.py` commands (with customizable `ENGINE_URL`, default `http://127.0.0.1:8000`).

- [ ] **Step 3: Create `StandCard.tsx`**

- Clean expandable card styled consistently with the app's design tokens and inspired by mockup `StandCard`:
  - Header: status dot + name + host + status badge (`Онлайн` / `Ожидание агента` / `Офлайн` / `На паузе`) + optional `Симулятор` badge + chevron toggle.
  - Compact 4-column metrics strip: GPU (`4× H100 SXM` or `CPU-симулятор`), Движок (`engineImageRef` / `runtime`), Модели (count or «Все модели»), Заявки (`running / max · готово: N` + relative heartbeat time).
  - Action bar: «Запустить тест», «Пауза / Включить приём», «Настройки и агент», «Удалить» (with confirmation `AlertDialog`, disabled when `runningJobsCount > 0`).
  - Expanded body:
    - Deployed models chips (or badge «Поддерживает любые модели каталога»).
    - Recent jobs table for this stand (filtered from loaded jobs by `stand?.id === stand.id || targetStand?.id === stand.id`) with status badge, link to `/tests/{testId}`, error message, cancel button for `QUEUED`, and «Почему ждёт?» routing button.

- [ ] **Step 4: Create `StandConnectWizard.tsx`**

- Clean 3-step wizard:
  - **Step 1 (Сервер и оборудование):** name, host, mode toggle («Реальный GPU-стенд» default / «Симулятор»), GPU select, gpuCount, optional platform select, hardwareDescription, maxConcurrentJobs.
  - **Step 2 (Движок и модели):** select from `standImages` or custom image string; `supportsAllModels` toggle + searchable checkboxes for catalog models.
  - **Step 3 (Запуск агента):** submits `api.createStand(payload)` → stores created stand + one-time `agentToken` → displays `ENGINE_URL` input (default `http://127.0.0.1:8000`) + copyable `docker run` and `python3 agent.py` commands + live connection checker polling `api.getStand(created.id)` every 3 seconds until `status === 'ONLINE'`, with button «Перейти к списку стендов».

- [ ] **Step 5: Create `StandRegistryTab.tsx`**

- Two stacked clean cards:
  - **Docker Registry:** table (`Название`, `Домен`, `Логин`, `Авторизация`, delete button) + modal «Добавить Registry» (`name`, `domain`, optional `username`/`password`).
  - **Каталог образов движков:** table (`Образ`, `Тип`, `Архитектура`, `Описание`, delete button) + modal «Добавить образ» (`registryId`, `name`, `tag`, `kind`, `arch`, `summary`).

- [ ] **Step 6: Create `StandsPage.tsx` and register `/stands` in `App.tsx`**

- `StandsPage.tsx`:
  - Loads stands, jobs, models, gpus, platforms, registries, images in parallel; polls stands & jobs every 8 seconds.
  - Top summary strip (Всего стендов / Онлайн / Выполняется / В очереди) + «Обновить» button + «Подключить стенд» CTA.
  - 3 tabs (`pool`, `connect`, `registry`) using shadcn `Tabs`.
  - Search input + status filter (`ALL`, `ONLINE`, `CONNECTING`, `OFFLINE`) on `pool` tab.
  - Queued jobs banner at top of `pool` tab if there are `QUEUED` jobs, with quick button to inspect routing (`StandRoutingDialog`).
- `App.tsx`: import `StandsPage` and add `<Route path="stands" element={<StandsPage />} />`.

- [ ] **Step 7: Verify frontend typecheck, lint & production build**

Run: `cd frontend && npm run typecheck && npm run lint && npm run build`
Expected: ZERO errors, build succeeds.

- [ ] **Step 8: Commit Task 6**

```bash
git add frontend/src/components/stands/ frontend/src/pages/StandsPage.tsx frontend/src/App.tsx
git commit -m "feat(frontend): implement /stands page with pool, connect wizard and registry catalog"
```

---

### Task 7: Final End-to-End Verification

- [ ] **Step 1: Run all automated test suites**
  - Backend: `cd backend && ./gradlew test`
  - Agent: `python3 -m unittest tools/stand-agent/test_agent.py -v`
  - Frontend: `cd frontend && npm run typecheck && npm run lint && npm run build`
- [ ] **Step 2: Verify git status**
  - Confirm NO `git push` was run.
  - Confirm user's pre-existing uncommitted files in `frontend/src/mockup/` and `frontend/src/components/ui/select.tsx` remain untouched.
  - Report local preview instructions so the user can inspect everything on the local demo before any push.
