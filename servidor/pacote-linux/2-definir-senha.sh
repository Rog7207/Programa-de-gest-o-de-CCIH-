#!/usr/bin/env bash
# Define (ou troca) a senha geral do servidor (usuario: ccih). Pede duas vezes, sem mostrar.
# Fica em aplicativo/servidor/dados/senha.txt, legivel so pelo dono. Reinicie o servico depois.
AQUI="$(cd "$(dirname "$0")" && pwd)"
cd "$AQUI/aplicativo/servidor" || exit 1
mkdir -p dados
read -rsp "Nova senha do servidor (usuario ccih): " s1; echo
read -rsp "Repita a senha: " s2; echo
if [ "$s1" != "$s2" ]; then echo "As senhas nao conferem. Nada mudou."
elif [ ${#s1} -lt 8 ]; then echo "A senha precisa ter pelo menos 8 caracteres. Nada mudou."
else ( umask 077 && printf '%s\n' "$s1" > dados/senha.txt ); echo "Senha gravada. Reinicie o servico."
fi
unset s1 s2
