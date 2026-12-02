#!/usr/bin/env bash
# Define (ou troca) a senha do servidor de teste. Pede a senha duas vezes, sem mostrar na tela,
# e grava em servidor/dados/senha.txt (só o dono lê). Depois, reinicie o servidor.
cd "$(dirname "$0")" || exit 1
mkdir -p dados
read -rsp "Nova senha do servidor (usuário ccih): " s1; echo
read -rsp "Repita a senha: " s2; echo
if [ "$s1" != "$s2" ]; then
  echo "As senhas não conferem. Nada mudou."
elif [ ${#s1} -lt 8 ]; then
  echo "A senha precisa ter pelo menos 8 caracteres. Nada mudou."
else
  ( umask 077 && printf '%s\n' "$s1" > dados/senha.txt )
  echo "Senha gravada. Agora o servidor precisa ser reiniciado (avise no chat)."
fi
unset s1 s2
