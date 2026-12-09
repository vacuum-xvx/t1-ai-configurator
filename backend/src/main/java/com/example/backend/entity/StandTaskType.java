package com.example.backend.entity;

public enum StandTaskType {
    INSPECT_SSH,
    PROVISION_SSH,
    CHECK_TUNNEL_API,
    CLEANUP_BENCH,
    /** Проверить доступ к образу движка с самого стенда (payload.imageRef). */
    CHECK_IMAGE
}
