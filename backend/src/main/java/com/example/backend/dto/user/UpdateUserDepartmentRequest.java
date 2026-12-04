package com.example.backend.dto.user;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record UpdateUserDepartmentRequest(

        @NotBlank
        @Size(max = 150)
        String department

) {}
