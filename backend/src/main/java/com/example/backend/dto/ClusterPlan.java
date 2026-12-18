package com.example.backend.dto;

import java.util.List;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

public record ClusterPlan(
        @NotBlank @Size(max = 80) String name,
        @NotNull @Size(min = 2, max = 16) List<@NotNull @Valid Node> nodes,
        /** Дробная: туннель между серверами бывает и 0,5 Гбит/с. */
        @Positive @DecimalMax("10000") double bandwidthGbps,
        @PositiveOrZero @Max(1000000) int latencyUs
) {
    public record Node(@Positive long standId, @NotBlank @Size(max = 15) String address) {}

    public List<Long> ids() {
        return nodes.stream().map(Node::standId).toList();
    }
}
