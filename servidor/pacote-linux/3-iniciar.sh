#!/usr/bin/env bash
# Sobe o servidor da CCIH. Padrao: todas as interfaces, porta 8090.
#   CCIH_HOST=10.0.0.5 CCIH_PORTA=8090 ./3-iniciar.sh     (para escolher endereco/porta)
# Liberar a porta SOMENTE na rede interna. Nunca publicar na internet.
AQUI="$(cd "$(dirname "$0")" && pwd)"
cd "$AQUI/aplicativo/servidor" || exit 1
if [ ! -f dados/ccih.sqlite ]; then
  echo "O banco ainda nao existe em aplicativo/servidor/dados/ccih.sqlite."
  echo "Descompacte o arquivo de dados da CCIH (ver LEIA-ME.txt) ou rode 1-montar-banco.sh"; exit 1
fi
umask 077
exec "$AQUI/python/bin/python3" -m uvicorn app:app --host "${CCIH_HOST:-0.0.0.0}" --port "${CCIH_PORTA:-8090}"
