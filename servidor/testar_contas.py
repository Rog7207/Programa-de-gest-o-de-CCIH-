"""Testes das contas, do administrador e do registro (17/12/2026).
Sobe o servidor numa pasta de dados TEMPORÁRIA (CCIH_DADOS) em 127.0.0.1, sem tocar no banco
nem nas contas de verdade.   .venv/bin/python testar_contas.py"""
import http.cookiejar
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

AQUI = Path(__file__).resolve().parent
PORTA = 8097
falhas = 0


def confere(cond, texto):
    global falhas
    if not cond:
        falhas += 1
    print(("  ok  " if cond else "FALHA ") + texto)


class Navegador:
    def __init__(self):
        self.abre = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def pede(self, rota, corpo=None):
        req = urllib.request.Request(f"http://127.0.0.1:{PORTA}{rota}", data=None if corpo is None else json.dumps(corpo).encode(),
                                     headers={"Content-Type": "application/json"})
        try:
            with self.abre.open(req) as r:
                return r.status, json.loads(r.read() or b"{}")
        except urllib.error.HTTPError as e:
            try:
                return e.code, json.loads(e.read() or b"{}")
            except Exception:
                return e.code, {}


with tempfile.TemporaryDirectory() as pasta:
    amb = dict(os.environ, CCIH_DADOS=pasta, CCIH_SEM_SENHA="1")
    proc = subprocess.Popen([sys.executable, "-m", "uvicorn", "app:app", "--host", "127.0.0.1", "--port", str(PORTA), "--log-level", "warning"],
                            cwd=AQUI, env=amb)
    try:
        ana, bia, caio, estranho = Navegador(), Navegador(), Navegador(), Navegador()
        for _ in range(50):
            try:
                if ana.pede("/api/usuarios/situacao?nome=x")[0] == 200:
                    break
            except Exception:
                time.sleep(0.2)
        longa = (Path(pasta) / "senha.txt").read_text().strip()

        print("Sem administrador: vale a regra antiga")
        confere(ana.pede("/api/usuarios/criar", {"nome": "Ana Teste", "senha": "1234"})[0] == 200, "qualquer nome cria a própria senha")
        confere(bia.pede("/api/usuarios/criar", {"nome": "Bia Teste", "senha": "abcd"})[0] == 200, "segunda pessoa também")
        confere(ana.pede("/api/admin/contas")[0] == 403, "sem administrador ninguém lê a lista de contas")
        confere(estranho.pede("/api/admin/contas")[0] == 401, "sem sessão: 401")
        confere(ana.pede("/api/usuarios/primeiro-admin", {"senhaServidor": "errada"})[0] == 403, "primeiro administrador exige a senha do servidor")
        confere(estranho.pede("/api/usuarios/primeiro-admin", {"senhaServidor": longa})[0] == 401, "e exige estar logado")
        confere(ana.pede("/api/usuarios/primeiro-admin", {"senhaServidor": longa})[0] == 200, "Ana vira a primeira administradora")
        confere(bia.pede("/api/usuarios/primeiro-admin", {"senhaServidor": longa})[0] == 409, "não há segundo 'primeiro administrador'")

        print("Com administrador")
        eu = ana.pede("/api/usuarios/eu")[1]
        confere(eu.get("admin") is True and eu.get("perfil") == "ccih" and eu.get("haAdmin") is True, "/eu informa perfil e administração")
        confere(bia.pede("/api/admin/contas")[0] == 403, "quem não é administrador não lê as contas")
        confere(caio.pede("/api/usuarios/criar", {"nome": "Caio Teste", "senha": "zzzz"})[0] == 403, "nome não liberado não cria senha")
        confere(caio.pede("/api/usuarios/situacao?nome=Caio%20Teste")[1].get("liberado") is False, "situação diz que não está liberado")
        confere(bia.pede("/api/admin/contas", {"acao": "liberar", "nome": "Caio Teste"})[0] == 403, "não administrador não libera ninguém")
        confere(ana.pede("/api/admin/contas", {"acao": "liberar", "nome": "Caio Teste", "perfil": "inventado"})[0] == 400, "perfil desconhecido é recusado")
        confere(ana.pede("/api/admin/contas", {"acao": "liberar", "nome": "Caio Teste", "perfil": "ccih"})[0] == 200, "administradora libera Caio")
        confere(caio.pede("/api/usuarios/criar", {"nome": "caio teste", "senha": "zzzz"})[0] == 200, "liberado, Caio cria a própria senha (nome sem maiúsculas é o mesmo)")
        confere(caio.pede("/api/usuarios/eu")[1].get("nome") == "Caio Teste", "o nome fica como o administrador escreveu")
        confere(estranho.pede("/api/usuarios/redefinir", {"nome": "Bia Teste", "senhaServidor": longa})[0] == 403, "senha do servidor não redefine mais ninguém")

        print("Redefinir, bloquear, remover")
        confere(ana.pede("/api/admin/contas", {"acao": "redefinir", "nome": "Bia Teste"})[0] == 200, "administradora redefine a senha da Bia")
        confere(bia.pede("/api/usuarios/eu")[1].get("nome") is None, "a sessão da Bia cai na hora")
        confere(bia.pede("/api/usuarios/entrar", {"nome": "Bia Teste", "senha": "abcd"})[0] == 404, "a senha antiga não vale mais")
        confere(bia.pede("/api/usuarios/criar", {"nome": "Bia Teste", "senha": "nova1"})[0] == 200, "Bia cria outra senha")
        confere(ana.pede("/api/admin/contas", {"acao": "bloquear", "nome": "Caio Teste"})[0] == 200, "bloquear Caio")
        confere(caio.pede("/api/usuarios/eu")[1].get("nome") is None, "a sessão do Caio cai")
        confere(caio.pede("/api/usuarios/entrar", {"nome": "Caio Teste", "senha": "zzzz"})[0] == 403, "bloqueado não entra nem com a senha certa")
        confere(ana.pede("/api/admin/contas", {"acao": "desbloquear", "nome": "Caio Teste"})[0] == 200, "desbloquear")
        confere(caio.pede("/api/usuarios/entrar", {"nome": "Caio Teste", "senha": "zzzz"})[0] == 200, "desbloqueado entra com a mesma senha")
        confere(ana.pede("/api/admin/contas", {"acao": "remover", "nome": "Caio Teste"})[0] == 200, "remover Caio")
        confere(caio.pede("/api/usuarios/criar", {"nome": "Caio Teste", "senha": "zzzz"})[0] == 403, "removido precisa ser liberado de novo")

        print("Proteções do administrador")
        confere(ana.pede("/api/admin/contas", {"acao": "bloquear", "nome": "Ana Teste"})[0] == 400, "não bloqueia a própria conta")
        confere(ana.pede("/api/admin/contas", {"acao": "remover", "nome": "Ana Teste"})[0] == 400, "não remove a própria conta")
        confere(ana.pede("/api/admin/contas", {"acao": "dar_admin", "nome": "Bia Teste"})[0] == 200, "nomeia a Bia administradora")
        confere(bia.pede("/api/admin/contas")[0] == 200, "Bia passa a ler as contas")
        confere(bia.pede("/api/admin/contas", {"acao": "tirar_admin", "nome": "Ana Teste"})[0] == 200, "Bia retira a administração da Ana")
        confere(ana.pede("/api/admin/contas")[0] == 403, "Ana deixa de ler as contas")
        confere(bia.pede("/api/admin/contas", {"acao": "tirar_admin", "nome": "Bia Teste"})[0] == 400, "a única administradora não se retira")

        print("Trocar a própria senha e registro")
        confere(ana.pede("/api/usuarios/trocar-senha", {"senhaAtual": "errada", "senhaNova": "5678"})[0] == 403, "trocar senha confere a atual")
        confere(ana.pede("/api/usuarios/trocar-senha", {"senhaAtual": "1234", "senhaNova": "5678"})[0] == 200, "troca com a atual certa")
        confere(Navegador().pede("/api/usuarios/entrar", {"nome": "Ana Teste", "senha": "5678"})[0] == 200, "entra com a nova")
        lista = bia.pede("/api/admin/contas")[1]
        acoes = [l["acao"] for l in lista["registro"]]
        confere(all(a in acoes for a in ("liberou o acesso", "redefiniu a senha", "bloqueou a conta", "removeu a conta", "nomeou administrador")), "o registro guarda as ações")
        confere('"hash"' not in json.dumps(lista) and '"sal"' not in json.dumps(lista), "a lista não devolve hash nem sal")

        print("Socorro da TI (administrador.py)")
        r = subprocess.run([sys.executable, "administrador.py", "--nomear", "Dora Teste"], cwd=AQUI, env=amb, capture_output=True, text=True)
        confere(r.returncode == 0, "nomeia administradora uma pessoa ainda sem conta")
        dora = Navegador()
        confere(dora.pede("/api/usuarios/criar", {"nome": "Dora Teste", "senha": "dddd"})[0] == 200 and dora.pede("/api/admin/contas")[0] == 200, "ela cria a senha e já administra")
    finally:
        proc.terminate()
        proc.wait(timeout=10)

print("\nTudo certo." if not falhas else f"\n{falhas} FALHA(S).")
sys.exit(1 if falhas else 0)
