package com.example.backend.dto;

import java.time.LocalDateTime;

public record SettingsVersionListDto(

        Long id,

        Integer versionNumber,

        LocalDateTime createdAt,

        String author,

        String comment

) {}
