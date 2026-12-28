# Funciones comunes de backup.sh y restore.sh.
set -euo pipefail
umask 077
cd "$(dirname "${BASH_SOURCE[0]}")/.."

fail() {
  echo "Error: $*" >&2
  exit 1
}

# Elige el entorno: prod o dev.
use_environment() {
  case "$1" in
    prod) COMPOSE=(docker compose -f docker-compose.yml -f docker-compose.prod.yml) ;;
    dev) COMPOSE=(docker compose -f docker-compose.yml) ;;
    *) fail "el entorno debe ser prod o dev" ;;
  esac
  ENVIRONMENT=$1
  "${COMPOSE[@]}" exec -T db true </dev/null 2>/dev/null || fail "la base de datos de $1 no está encendida"
}

# Ejecuta un comando de shell en el contenedor de la base, con los argumentos como $1, $2…
in_db() {
  "${COMPOSE[@]}" exec -T db sh -euc "$1" sh "${@:2}"
}

# Respalda la base y deja la ruta en BACKUP_FILE. El archivo solo aparece si está completo.
create_backup() {
  mkdir -p backups
  BACKUP_FILE="backups/calendario-$ENVIRONMENT-$(date +%Y%m%d-%H%M%S)$1.dump"
  [[ ! -e $BACKUP_FILE ]] || fail "ya existe $BACKUP_FILE"
  local partial="$BACKUP_FILE.partial"
  if ! in_db 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' </dev/null >"$partial" ||
    ! in_db 'pg_restore --list >/dev/null' <"$partial"; then
    rm -f "$partial"
    fail "no se pudo crear el respaldo"
  fi
  mv "$partial" "$BACKUP_FILE"
}
