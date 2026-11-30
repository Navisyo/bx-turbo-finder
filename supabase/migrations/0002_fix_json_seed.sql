-- Repara valores JSON que una versión anterior del controlador guardó doblemente codificados (cadena JSON dentro de jsonb).
update system_settings set value = (value #>> '{}')::jsonb where jsonb_typeof(value) = 'string' and left(value #>> '{}', 1) in ('{', '[');
update source_registry set config = (config #>> '{}')::jsonb where jsonb_typeof(config) = 'string';
