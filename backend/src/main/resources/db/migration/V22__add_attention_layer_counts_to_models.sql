ALTER TABLE models
    ADD COLUMN full_attention_layers_count INT CHECK (full_attention_layers_count IS NULL OR full_attention_layers_count > 0),
    ADD COLUMN linear_attention_layers_count INT CHECK (linear_attention_layers_count IS NULL OR linear_attention_layers_count > 0);