#!/usr/bin/env bash
# Respalda la base de datos en backups/. Uso: scripts/backup.sh [prod|dev]
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

use_environment "${1:-prod}"
create_backup ""
echo "Respaldo creado: $BACKUP_FILE ($(du -h "$BACKUP_FILE" | cut -f1))"
