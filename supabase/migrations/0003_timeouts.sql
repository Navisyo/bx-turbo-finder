-- Límites de seguridad para el usuario de la aplicación: ninguna sesión puede retener bloqueos indefinidamente
-- (p. ej. una función serverless suspendida a mitad de una consulta).
do $$
begin
  execute format('alter role %I set idle_in_transaction_session_timeout = %L', current_user, '15s');
  execute format('alter role %I set lock_timeout = %L', current_user, '10s');
  execute format('alter role %I set statement_timeout = %L', current_user, '30s');
exception when others then
  raise notice 'No se pudieron fijar los límites de sesión: %', sqlerrm;
end $$;
