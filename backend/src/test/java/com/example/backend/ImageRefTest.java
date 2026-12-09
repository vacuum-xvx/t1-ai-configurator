package com.example.backend;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;

import com.example.backend.service.ImageRef;

class ImageRefTest {

    @Test
    void parsesPrivateRegistryWithLongTag() {
        ImageRef ref = ImageRef.parse(
                "registry.t1gpu.eu.cc/t1camp/vllm-metax:0.28.0-maca.ai3.8.2.401-torch2.10-py310-ubuntu22.04-amd64");
        assertEquals("registry.t1gpu.eu.cc", ref.domain());
        assertEquals("t1camp/vllm-metax", ref.repository());
        assertEquals("0.28.0-maca.ai3.8.2.401-torch2.10-py310-ubuntu22.04-amd64", ref.tag());
    }

    @Test
    void dockerHubShortNameGetsLibraryAndLatest() {
        ImageRef ref = ImageRef.parse("ubuntu");
        assertEquals("docker.io", ref.domain());
        assertEquals("library/ubuntu", ref.repository());
        assertEquals("latest", ref.tag());
        assertEquals("registry-1.docker.io", ref.apiHost());
    }

    @Test
    void registryWithPortIsNotTakenAsTag() {
        ImageRef ref = ImageRef.parse("localhost:5000/team/engine");
        assertEquals("localhost:5000", ref.domain());
        assertEquals("team/engine", ref.repository());
        assertEquals("latest", ref.tag());
    }

    @Test
    void rejectsWhitespaceInTag() {
        assertThrows(IllegalArgumentException.class,
                () -> ImageRef.parse("registry.t1gpu.eu.cc/t1camp/vllm-metax:0.28.0 maca.ai3.8.2"));
    }
}
