package com.example.backend.dto;

import java.util.ArrayList;
import java.util.List;

import lombok.Getter;

@Getter
public class ImportReportDto {

    private int totalRows;
    private int created;
    private int updated;
    private int skipped;

    private final List<ImportErrorDto> errors = new ArrayList<>();

    public void incrementTotalRows() {
        totalRows++;
    }

    public void incrementCreated() {
        created++;
    }

    public void incrementUpdated() {
        updated++;
    }

    public void addError(long row, String message) {
        skipped++;
        errors.add(new ImportErrorDto(row, message));
    }
}
