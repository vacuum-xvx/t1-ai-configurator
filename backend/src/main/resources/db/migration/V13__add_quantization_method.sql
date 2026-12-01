ALTER TABLE models ADD COLUMN quantization_method VARCHAR(50);

ALTER TABLE gpu_configurations ADD COLUMN quantization_method VARCHAR(50);