package com.example.backend.util;

import java.util.List;

/** Безопасная нарезка списка для фоновой догрузки частями без изменения контракта без параметров. */
public final class PaginationSlice {

    private PaginationSlice() {
    }

    public static <T> List<T> slice(List<T> items, Integer offset, Integer limit) {
        if (items == null || items.isEmpty()) {
            return List.of();
        }
        int start = offset == null || offset < 0 ? 0 : offset;
        if (start >= items.size()) {
            return List.of();
        }
        if (limit == null) {
            return start == 0 ? items : List.copyOf(items.subList(start, items.size()));
        }
        if (limit <= 0) {
            return List.of();
        }
        int end = Math.min(items.size(), start + limit);
        return List.copyOf(items.subList(start, end));
    }
}
