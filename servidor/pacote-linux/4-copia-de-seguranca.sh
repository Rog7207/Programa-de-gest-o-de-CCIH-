#!/usr/bin/env bash
# Copia consistente do banco com o servico no ar (pode ir no cron diario).
#   ./4-copia-de-seguranca.sh /caminho/do/backup
AQUI="$(cd "$(dirname "$0")" && pwd)"
DEST="${1:?Uso: $0 /caminho/do/backup}"
mkdir -p "$DEST" && umask 077
"$AQUI/python/bin/python3" - "$AQUI/aplicativo/servidor/dados" "$DEST" <<'PY'
import sqlite3, sys, datetime, pathlib
dados, dest = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
carimbo = datetime.datetime.now().strftime("%Y%m%d-%H%M")
for nome in ("ccih.sqlite", "usuarios.sqlite"):
    if (dados / nome).exists():
        a = sqlite3.connect(dados / nome); b = sqlite3.connect(dest / f"{pathlib.Path(nome).stem}-{carimbo}.sqlite")
        a.backup(b); b.close(); a.close()
        print("copiado:", nome)
PY
echo "Copie tambem a pasta aplicativo/servidor/dados/pasta (arquivos anexos) no backup de arquivos."
