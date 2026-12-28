#!/usr/bin/env bash
# Reemplaza la base de datos con un respaldo. Uso: scripts/restore.sh prod|dev <archivo> [--yes]
#
# Restaura en una base aparte y solo la intercambia si todo salió bien.
# Antes guarda un respaldo de los datos actuales.
[[ $# -ge 2 ]] || { echo "Uso: scripts/restore.sh prod|dev <archivo> [--yes]" >&2; exit 1; }
file=$(realpath -- "$2")
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

[[ -f $file ]] || fail "no existe $file"
use_environment "$1"
in_db 'pg_restore --list >/dev/null' <"$file" 2>/dev/null || fail "$file no es un respaldo válido"

echo "Se reemplazarán TODOS los datos de $ENVIRONMENT con los de $file."
if [[ ${3:-} != --yes ]]; then
  read -rp 'Escribe "restaurar" para continuar: ' answer
  [[ $answer == restaurar ]] || fail "cancelado; no se cambió nada"
fi

in_db 'dropdb -U "$POSTGRES_USER" --if-exists "${POSTGRES_DB}_restore"
  createdb -U "$POSTGRES_USER" -T template0 "${POSTGRES_DB}_restore"' </dev/null
if ! in_db 'pg_restore -U "$POSTGRES_USER" -d "${POSTGRES_DB}_restore" --no-owner --exit-on-error' <"$file"; then
  in_db 'dropdb -U "$POSTGRES_USER" --if-exists "${POSTGRES_DB}_restore"' </dev/null
  fail "la restauración falló; los datos actuales siguen intactos"
fi

# Con la API detenida, el respaldo previo incluye hasta el último cambio.
start_api() { "${COMPOSE[@]}" up -d --no-build --wait api; }
trap 'echo "Algo falló; se vuelve a encender la API." >&2; start_api' EXIT
"${COMPOSE[@]}" stop api
create_backup "-antes-de-restaurar"
echo "Datos anteriores guardados en $BACKUP_FILE"

# El intercambio es una sola transacción: o se hace completo o no se hace.
in_db 'psql -qU "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -v db="$POSTGRES_DB"' <<'SQL'
select pg_terminate_backend(pid) from pg_stat_activity where datname = :'db' \g /dev/null
begin;
alter database :"db" rename to calendario_replaced;
select :'db' || '_restore' as restored \gset
alter database :"restored" rename to :"db";
commit;
drop database calendario_replaced;
SQL

trap - EXIT
# Al encender la API se aplican las migraciones posteriores al respaldo.
start_api
echo "Restauración terminada."
