package com.example.backend.serializer;

import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.deser.std.StdDeserializer;


public class StrictLongDeserializer extends StdDeserializer<Long> {

    public StrictLongDeserializer() {
        super(Long.class);
    }

    @Override
    public Long deserialize(
            JsonParser parser,
            DeserializationContext context
    ) {
        if (parser.currentToken() != JsonToken.VALUE_NUMBER_INT) {
            String fieldName = parser.currentName();

            throw new IllegalArgumentException(
                    "Поле '" + fieldName + "' должно быть целым числом"
            );
        }

        return parser.getLongValue();
    }
}
