package com.example.backend.service;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Ссылка на Docker-образ, разобранная на части: домен Registry, репозиторий, тег.
 * Правила те же, что у docker: первый сегмент – домен, если в нём есть точка, двоеточие
 * или это localhost; иначе образ с Docker Hub.
 */
public record ImageRef(String domain, String repository, String tag) {

    public static final String DOCKER_HUB = "docker.io";

    private static final Pattern REPOSITORY = Pattern.compile(
            "^[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*(?:/[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*)*$");
    private static final Pattern TAG = Pattern.compile("^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$");
    private static final Pattern DIGEST = Pattern.compile("^[a-z0-9]+:[a-f0-9]{32,}$");

    public static ImageRef parse(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException("Укажите образ, например vllm/vllm-openai:latest");
        }
        String value = raw.trim();
        if (value.chars().anyMatch(Character::isWhitespace)) {
            throw new IllegalArgumentException(
                    "В ссылке на образ не может быть пробелов и переносов строки – проверьте тег");
        }
        String reference = null;
        int at = value.indexOf('@');
        if (at >= 0) {
            reference = value.substring(at + 1);
            value = value.substring(0, at);
            if (!DIGEST.matcher(reference).matches()) {
                throw new IllegalArgumentException("Некорректный digest образа: " + reference);
            }
        }

        String domain = DOCKER_HUB;
        String rest = value;
        int slash = value.indexOf('/');
        if (slash > 0) {
            String first = value.substring(0, slash);
            if (first.contains(".") || first.contains(":") || first.equals("localhost")) {
                domain = first.toLowerCase(Locale.ROOT);
                rest = value.substring(slash + 1);
            }
        }

        String repository = rest;
        String tag = "latest";
        int lastSlash = rest.lastIndexOf('/');
        int colon = rest.lastIndexOf(':');
        if (colon > lastSlash) {
            repository = rest.substring(0, colon);
            tag = rest.substring(colon + 1);
        }
        if (reference != null) {
            tag = reference;
        } else if (!TAG.matcher(tag).matches()) {
            throw new IllegalArgumentException(
                    "Недопустимый тег «" + tag + "»: только латиница, цифры, точка, дефис и подчёркивание");
        }
        if (isDockerHub(domain) && !repository.contains("/")) {
            repository = "library/" + repository;
        }
        if (!REPOSITORY.matcher(repository).matches()) {
            throw new IllegalArgumentException(
                    "Недопустимое имя репозитория «" + repository + "»: только строчные буквы, цифры, «.», «_», «-» и «/»");
        }
        return new ImageRef(domain, repository, tag);
    }

    public static boolean isDockerHub(String domain) {
        String d = domain == null ? "" : domain.toLowerCase(Locale.ROOT);
        return d.equals(DOCKER_HUB) || d.equals("index.docker.io") || d.equals("registry-1.docker.io")
                || d.equals("hub.docker.com");
    }

    /** Хост, куда реально ходить за манифестом. */
    public String apiHost() {
        return isDockerHub(domain) ? "registry-1.docker.io" : domain;
    }

    public boolean isDigest() {
        return tag.contains(":");
    }

    public String display() {
        return domain + "/" + repository + (isDigest() ? "@" : ":") + tag;
    }
}
