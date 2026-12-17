#!/usr/bin/env bash
# Socorro das contas do aplicativo (quando o unico administrador saiu ou esqueceu a senha).
#   ./5-administrador.sh --listar
#   ./5-administrador.sh --nomear "Nome da Pessoa"
#   ./5-administrador.sh --redefinir "Nome da Pessoa"
# Rodar como o usuario do servico (sudo -u ccih ...). Nao precisa parar o servico.
AQUI="$(cd "$(dirname "$0")" && pwd)"
cd "$AQUI/aplicativo/servidor" || exit 1
exec "$AQUI/python/bin/python3" administrador.py "$@"
