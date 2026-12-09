-- INT8 считается на целочисленных тензорных ядрах, их скорость не всегда равна FP8:
-- у Ampere (A100) FP8 нет вовсе, у Blackwell Ultra INT8 урезан. Поэтому отдельное поле.
-- Старые карты не заполняем: TOPS INT8 берётся из даташита, а не копируется из FP8.
ALTER TABLE gpus ADD COLUMN tops_int8 DOUBLE PRECISION CHECK (tops_int8 IS NULL OR tops_int8 > 0);
