#!/usr/bin/env bash
# Monta o banco do servidor a partir de uma pasta de dados da CCIH (os arquivos .xlsx).
# A pasta informada so e lida. Se ja existir um banco do servidor, ele e guardado
# (ccih-antes-...sqlite), nao apagado.
# NAO e necessario quando a CCIH entrega o banco ja pronto (arquivo CCIH-Dados-...).
set -e
AQUI="$(cd "$(dirname "$0")" && pwd)"
PASTA="$1"
if [ -z "$PASTA" ] || [ ! -f "$PASTA/pacientes.xlsx" ]; then
  echo "Uso: $0 /caminho/da/pasta-de-dados   (a que contem pacientes.xlsx)"; exit 1
fi
cd "$AQUI/aplicativo/servidor"
"$AQUI/python/bin/python3" importar.py --pasta "$PASTA"
"$AQUI/python/bin/python3" reparar_internacoes_repetidas.py --aplicar
chmod -R go-rwx dados
echo "Pronto. Agora: 2-definir-senha.sh e depois 3-iniciar.sh"
