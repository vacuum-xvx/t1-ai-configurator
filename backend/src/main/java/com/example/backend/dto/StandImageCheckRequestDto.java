package com.example.backend.dto;

import lombok.Getter;
import lombok.Setter;

/** Что проверить: образ из каталога по ID или произвольную ссылку на образ. */
@Getter
@Setter
public class StandImageCheckRequestDto {

    private Long imageId;

    private String ref;
}
