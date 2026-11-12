package com.example.backend.serializer;

import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.deser.std.StdDeserializer;

public class StrictDoubleDeserializer extends StdDeserializer<Double> {

    public StrictDoubleDeserializer() {
        super(Double.class);
    }

    @Override
    public Double deserialize(
            JsonParser parser,
            DeserializationContext context
    ) {
        if (parser.currentToken() != JsonToken.VALUE_NUMBER_INT
                && parser.currentToken() != JsonToken.VALUE_NUMBER_FLOAT) {

            String fieldName = parser.currentName();

            throw new IllegalArgumentException(
                    "Поле '" + fieldName + "' должно быть числом"
            );
        }

        return parser.getDoubleValue();
    }
}
