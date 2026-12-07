package com.example.backend;

import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

import com.example.backend.entity.AiModel;
import com.example.backend.entity.Stand;
import com.example.backend.service.StandService;

class StandModelFamiliesTest {

    private static AiModel model(String name, String hfId) {
        AiModel model = new AiModel();
        model.setName(name);
        model.setHfId(hfId);
        return model;
    }

    private static Stand standWith(String... families) {
        Stand stand = new Stand();
        stand.setModelFamilies(StandService.joinModelFamilies(List.of(families)));
        return stand;
    }

    @Test
    void joinNormalizesAndDeduplicates() {
        assertEquals("qwen3,llama-3", StandService.joinModelFamilies(List.of(" Qwen3 ", "qwen3", "Llama-3", "")));
        assertNull(StandService.joinModelFamilies(List.of(" ", "")));
        assertNull(StandService.joinModelFamilies(Arrays.asList((String) null)));
    }

    @Test
    void matchesBySubstringIgnoringSeparators() {
        Stand stand = standWith("Qwen2.5", "Llama-3");
        assertTrue(StandService.matchesModelFamily(stand, model("Qwen2.5-7B-Instruct", "Qwen/Qwen2.5-7B-Instruct")));
        assertTrue(StandService.matchesModelFamily(stand, model("Llama 3.3 70B", "meta-llama/Llama-3.3-70B-Instruct")));
        assertFalse(StandService.matchesModelFamily(stand, model("Qwen3-8B", "Qwen/Qwen3-8B")));
        assertFalse(StandService.matchesModelFamily(stand, model("Mistral-7B", null)));
    }

    @Test
    void emptyFamiliesMatchNothing() {
        assertFalse(StandService.matchesModelFamily(new Stand(), model("Qwen3-8B", "Qwen/Qwen3-8B")));
    }
}
