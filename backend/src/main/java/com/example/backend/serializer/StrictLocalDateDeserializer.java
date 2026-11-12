package com.example.backend.serializer;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;

import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.deser.std.StdDeserializer;

public class StrictLocalDateDeserializer extends StdDeserializer<LocalDate> {

    public StrictLocalDateDeserializer() {
        super(LocalDate.class);
    }

    @Override
    public LocalDate deserialize(
            JsonParser parser,
            DeserializationContext context
    ) {
        String fieldName = parser.currentName();

        if (parser.currentToken() != JsonToken.VALUE_STRING) {
            throw new IllegalArgumentException(
                    "Поле '" + fieldName
                    + "' должно быть датой в формате YYYY-MM-DD"
            );
        }

        try {
            return LocalDate.parse(
                    parser.getString(),
                    DateTimeFormatter.ISO_LOCAL_DATE
            );
        } catch (DateTimeParseException exception) {
            throw new IllegalArgumentException(
                    "Поле '" + fieldName
                    + "' должно быть датой в формате YYYY-MM-DD"
            );
        }
    }
}
