"""Socorro da TI para as contas do aplicativo (17/12/2026). Roda no servidor, sem senha: quem
executa já é dono da pasta de dados.

    python administrador.py --listar
    python administrador.py --nomear "Nome da Pessoa"      # torna administrador (cria a conta se faltar)
    python administrador.py --redefinir "Nome da Pessoa"   # apaga a senha; a pessoa cria outra

Usar quando o único administrador saiu ou esqueceu a senha. Tudo fica no registro."""
import argparse
import os
import sqlite3
import time
import unicodedata
from pathlib import Path

DADOS = Path(os.environ.get("CCIH_DADOS") or (Path(__file__).resolve().parent / "dados"))


def chave(nome: str) -> str:
    t = unicodedata.normalize("NFD", str(nome or "")).encode("ascii", "ignore").decode()
    return " ".join(t.lower().split())


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--listar", action="store_true")
    ap.add_argument("--nomear", metavar="NOME")
    ap.add_argument("--redefinir", metavar="NOME")
    a = ap.parse_args()
    arq = DADOS / "usuarios.sqlite"
    if not arq.exists():
        raise SystemExit(f"{arq} não existe: o servidor ainda não foi usado por ninguém.")
    con = sqlite3.connect(arq)
    if "admin" not in {r[1] for r in con.execute("PRAGMA table_info(usuarios)")}:
        raise SystemExit("Banco de contas de versão anterior: suba o servidor novo uma vez e repita.")
    agora = time.strftime("%Y-%m-%d %H:%M:%S")
    with con:
        if a.nomear:
            nome = " ".join(a.nomear.split())
            if not con.execute("SELECT 1 FROM usuarios WHERE chave = ?", (chave(nome),)).fetchone():
                con.execute("INSERT INTO usuarios (chave, nome, sal, hash, criado, liberado_por) VALUES (?, ?, '', '', ?, '(TI)')",
                            (chave(nome), nome, agora[:16]))
            con.execute("UPDATE usuarios SET admin = 1, ativo = 1 WHERE chave = ?", (chave(nome),))
            con.execute("INSERT INTO registro VALUES (?, '(TI, no servidor)', 'nomeou administrador', ?, '')", (agora, nome))
            print(f"{nome} é administrador.")
        if a.redefinir:
            n = con.execute("UPDATE usuarios SET sal = '', hash = '', erros = 0, bloqueado_ate = 0, ativo = 1 WHERE chave = ?",
                            (chave(a.redefinir),)).rowcount
            con.execute("INSERT INTO registro VALUES (?, '(TI, no servidor)', 'redefiniu a senha', ?, '')", (agora, a.redefinir))
            print("Senha apagada: a pessoa cria outra no próximo acesso." if n else "Conta não encontrada.")
    if a.listar or not (a.nomear or a.redefinir):
        for r in con.execute("SELECT nome, perfil, admin, ativo, hash <> '' FROM usuarios ORDER BY chave"):
            print(f"{r[0]:<40} {r[1] or 'ccih':<10} {'administrador' if r[2] else '':<14} {'ativa' if r[3] else 'bloqueada':<10} {'' if r[4] else 'senha a criar'}")


if __name__ == "__main__":
    main()
