"""Servidor de TESTE do banco da CCIH (fase 2, 02/12/2026) — FastAPI + SQLite.

Só lê/grava servidor/dados/ccih.sqlite (montado por importar.py a partir de uma CÓPIA dos Excel):
o aplicativo e a pasta de dados originais não são tocados. Escuta só em 127.0.0.1.

Contrato pensado para o aplicativo trocar a camada de dados sem mudar as telas:
  GET  /api/saude                         → situação do banco (tabelas, linhas)
  GET  /api/bancos/{banco}?comArquivo=1    → { aba: [linhas] }  (o mesmo que lerBanco)
  GET  /api/tabelas/{banco}/{aba}?Prontuario=…&Atendimento=…&campo_data=DataColeta&desde=…&ate=…&limite=…
                                           → linhas filtradas no banco (o ganho real: não trazer tudo)
  GET  /api/paciente/{prontuario}          → tudo do paciente, em todas as tabelas (a ficha)
  PUT  /api/tabelas/{banco}/{aba}/{id_col}/{id}  → altera UMA linha (o que o Excel não sabe fazer)

Uso:  servidor/.venv/bin/uvicorn app:app --app-dir servidor --host 127.0.0.1 --port 8090
"""
import re
import json
import sqlite3
import time
from pathlib import Path

import orjson
from fastapi import Body, FastAPI, HTTPException, Query
from fastapi.responses import Response

AQUI = Path(__file__).resolve().parent
# Pasta de dados: por padrão servidor/dados; CCIH_DADOS aponta outra (17/12/2026 — usada pelos
# testes automáticos, que não podem tocar no banco nem nas contas de verdade).
import os
DADOS = Path(os.environ.get("CCIH_DADOS") or (AQUI / "dados"))
DB = DADOS / "ccih.sqlite"
ESQUEMAS = json.loads((AQUI / "esquemas.json").read_text(encoding="utf-8"))

app = FastAPI(title="CCIH — servidor de teste", version="0.1")
# Compressão (06/12/2026): um banco inteiro em JSON tem 20–28 MB (pacientes, culturas, antibióticos,
# denominadores); pelo Tailscale isso levava segundos a cada primeira abertura de aba. Gzip reduz
# 6–8× e o navegador descompacta sem custo perceptível.
from fastapi.middleware.gzip import GZipMiddleware
app.add_middleware(GZipMiddleware, minimum_size=2048, compresslevel=5)   # nível 5: ~3× mais rápido que o 9, poucos % maior

# ---- Senha (02/12/2026): autenticação básica do navegador em TODAS as rotas, inclusive /docs.
# Usuário "ccih"; a senha fica em dados/senha.txt (fora do git, só o dono lê) — gerada na 1ª
# subida se não existir. Para trocar: apague o arquivo e reinicie o servidor.
import base64
import os
import secrets
from fastapi import Request
from fastapi.responses import PlainTextResponse

ARQ_SENHA = DADOS / "senha.txt"
if not ARQ_SENHA.exists():
    ARQ_SENHA.parent.mkdir(parents=True, exist_ok=True)
    ARQ_SENHA.write_text(secrets.token_urlsafe(18) + "\n", encoding="utf-8")
    os.chmod(ARQ_SENHA, 0o600)
USUARIO = "ccih"
SENHA = ARQ_SENHA.read_text(encoding="utf-8").strip()


# Só para teste automatizado numa instância em 127.0.0.1: CCIH_SEM_SENHA=1 dispensa a senha.
# NUNCA ligar na instância da rede Tailscale.
SEM_SENHA = os.environ.get("CCIH_SEM_SENHA") == "1"


# ---- Senha curta por pessoa (15/12/2026) ----
# A senha longa (acima) abre a porta do servidor e é a mesma para todos; o NOME que o aplicativo
# pede em "Quem está usando?" passa a valer só com a senha curta daquela pessoa. É o primeiro
# passo do controle de acesso por pessoa. Regras:
# - no primeiro acesso de um nome, a própria pessoa cria a senha (mínimo 4 caracteres);
# - 5 erros seguidos bloqueiam aquele nome por 15 minutos (senha curta não aguenta tentativa livre);
# - a senha fica em dados/usuarios.sqlite (fora do ccih.sqlite, que é refeito a cada importação),
#   só como PBKDF2-SHA256 com sal — nunca o texto;
# - a sessão é um cookie (12 h) guardado na memória do servidor: reiniciar o servidor pede a senha
#   de novo; toda rota /api/ exige sessão (menos /api/usuarios/ e /api/saude);
# - esqueceu: /api/usuarios/redefinir apaga a senha curta de um nome, exigindo a senha LONGA.
import hashlib
import unicodedata

ARQ_USUARIOS = DADOS / "usuarios.sqlite"
SESSOES: dict[str, tuple[str, float]] = {}      # token → (nome, validade)
SESSAO_HORAS, MAX_ERROS, BLOQUEIO_MIN, PBKDF2_VOLTAS = 12, 5, 15, 200_000


# ---- Contas, administrador e registro (17/12/2026) ----
# Primeiro passo do controle de acesso por perfil. Cada conta tem perfil, situação (ativa ou
# bloqueada) e a marca de administrador. Enquanto NÃO há administrador vale a regra de 15/12
# (qualquer nome cria a própria senha; "esqueci" pede a senha longa). Depois que o primeiro
# administrador é definido:
# - só entra quem o administrador liberou (a pessoa continua criando a PRÓPRIA senha no 1º acesso);
# - esqueceu a senha: o administrador redefine (a senha longa deixa de servir para isso);
# - bloquear ou remover derruba a sessão da pessoa na hora;
# - tudo o que o administrador faz fica na tabela `registro` (quem, quando, o quê, em quem).
# O primeiro administrador nasce de quem está logado E sabe a senha longa; se ele se perder, a TI
# roda administrador.py no servidor. Os perfis que restringem telas e bancos entram em PERFIS.
PERFIS = {"ccih": "Equipe da CCIH (acesso completo)"}
COLUNAS_NOVAS_USUARIOS = (("perfil", "TEXT DEFAULT 'ccih'"), ("ativo", "INTEGER DEFAULT 1"), ("admin", "INTEGER DEFAULT 0"),
                          ("ultimo_acesso", "TEXT DEFAULT ''"), ("liberado_por", "TEXT DEFAULT ''"))


def _con_usuarios() -> sqlite3.Connection:
    ARQ_USUARIOS.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(ARQ_USUARIOS)
    con.execute("CREATE TABLE IF NOT EXISTS usuarios (chave TEXT PRIMARY KEY, nome TEXT, sal TEXT, hash TEXT, "
                "criado TEXT, erros INTEGER DEFAULT 0, bloqueado_ate REAL DEFAULT 0)")
    tem = {r[1] for r in con.execute("PRAGMA table_info(usuarios)")}
    for col, tipo in COLUNAS_NOVAS_USUARIOS:
        if col not in tem:
            con.execute(f"ALTER TABLE usuarios ADD COLUMN {col} {tipo}")
    con.execute("CREATE TABLE IF NOT EXISTS registro (quando TEXT, quem TEXT, acao TEXT, alvo TEXT, detalhe TEXT)")
    return con


def _ha_admin(con) -> bool:
    return bool(con.execute("SELECT 1 FROM usuarios WHERE admin = 1 LIMIT 1").fetchone())


def _registrar(con, quem: str, acao: str, alvo: str = "", detalhe: str = ""):
    con.execute("INSERT INTO registro VALUES (?, ?, ?, ?, ?)", (time.strftime("%Y-%m-%d %H:%M:%S"), quem or "", acao, alvo or "", detalhe or ""))


def _derrubar_sessoes(chave: str):
    for token in [t for t, s in SESSOES.items() if chave_usuario(s[0]) == chave]:
        SESSOES.pop(token, None)


def chave_usuario(nome: str) -> str:
    """Mesmo nome com outra caixa, acento ou espaços é a mesma pessoa."""
    t = unicodedata.normalize("NFD", str(nome or "")).encode("ascii", "ignore").decode()
    return " ".join(t.lower().split())


def _hash_senha(senha: str, sal: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", senha.encode("utf-8"), bytes.fromhex(sal), PBKDF2_VOLTAS).hex()


def usuario_da_sessao(request: Request) -> str | None:
    s = SESSOES.get(request.cookies.get("ccih_sessao", ""))
    if not s:
        return None
    if s[1] < time.time():
        SESSOES.pop(request.cookies.get("ccih_sessao", ""), None)
        return None
    return s[0]


def _abrir_sessao(nome: str) -> Response:
    token = secrets.token_urlsafe(32)
    SESSOES[token] = (nome, time.time() + SESSAO_HORAS * 3600)
    r = Response(content=json.dumps({"nome": nome}), media_type="application/json")
    r.set_cookie("ccih_sessao", token, max_age=SESSAO_HORAS * 3600, httponly=True, samesite="strict")
    return r


ROTAS_SEM_LOGIN = ("/api/usuarios/", "/api/saude")


@app.middleware("http")
async def exigir_senha(request: Request, call_next):
    if SEM_SENHA and request.client and request.client.host == "127.0.0.1":
        if request.url.path.startswith("/api/") and not request.url.path.startswith(ROTAS_SEM_LOGIN) \
                and not usuario_da_sessao(request):
            return PlainTextResponse("Identifique-se com a sua senha.", status_code=401, headers={"X-CCIH-Login": "1"})
        return await call_next(request)
    cab = request.headers.get("authorization", "")
    ok = False
    if cab.lower().startswith("basic "):
        try:
            usuario, _, senha = base64.b64decode(cab[6:]).decode("utf-8").partition(":")
            ok = secrets.compare_digest(usuario, USUARIO) and secrets.compare_digest(senha, SENHA)
        except Exception:
            ok = False
    if not ok:
        return PlainTextResponse("Acesso restrito — informe usuário e senha.", status_code=401,
                                 headers={"WWW-Authenticate": 'Basic realm="CCIH servidor de teste", charset="UTF-8"'})
    if request.url.path.startswith("/api/") and not request.url.path.startswith(ROTAS_SEM_LOGIN) \
            and not usuario_da_sessao(request):
        return PlainTextResponse("Identifique-se com a sua senha.", status_code=401, headers={"X-CCIH-Login": "1"})
    return await call_next(request)


@app.get("/api/usuarios/eu")
def usuario_eu(request: Request):
    nome = usuario_da_sessao(request)
    con = _con_usuarios()
    l = con.execute("SELECT perfil, admin FROM usuarios WHERE chave = ?", (chave_usuario(nome),)).fetchone() if nome else None
    return {"nome": nome, "perfil": l[0] if l else None, "admin": bool(l and l[1]), "haAdmin": _ha_admin(con)}


@app.get("/api/usuarios/equipe")
def usuario_equipe():
    """Só os nomes da equipe cadastrada, para os botões de "Quem está usando?" (antes da senha)."""
    try:
        con = conexao()
        return {"nomes": sorted({str(r[0]).strip() for r in con.execute(
            'SELECT "Nome" FROM "config__profissionais" WHERE _arquivo = \'\'') if str(r[0] or "").strip()})}
    except Exception:
        return {"nomes": []}


@app.get("/api/usuarios/situacao")
def usuario_situacao(nome: str):
    con = _con_usuarios()
    l = con.execute("SELECT bloqueado_ate, hash, ativo FROM usuarios WHERE chave = ?", (chave_usuario(nome),)).fetchone()
    ha = _ha_admin(con)
    return {"existe": bool(l and l[1]), "haAdmin": ha, "liberado": bool(l and l[2]) if ha else not (l and not l[2]),
            "bloqueadoPorMin": max(0, round((l[0] - time.time()) / 60 + 0.5)) if l and l[0] > time.time() else 0}


@app.post("/api/usuarios/criar")
def usuario_criar(corpo: dict = Body(...)):
    nome, senha = " ".join(str(corpo.get("nome") or "").split()), str(corpo.get("senha") or "")
    chave = chave_usuario(nome)
    if not chave:
        raise HTTPException(400, "Informe o nome.")
    if len(senha) < 4:
        raise HTTPException(400, "A senha precisa ter pelo menos 4 caracteres.")
    con = _con_usuarios()
    with con:
        l = con.execute("SELECT nome, hash, ativo FROM usuarios WHERE chave = ?", (chave,)).fetchone()
        if l and l[1]:
            raise HTTPException(409, "Esse nome já tem senha.")
        if l and not l[2]:
            raise HTTPException(403, "Essa conta está bloqueada. Fale com o administrador.")
        if not l and _ha_admin(con):
            raise HTTPException(403, "Esse nome ainda não foi liberado. Peça ao administrador do aplicativo.")
        sal, agora = secrets.token_hex(16), time.strftime("%Y-%m-%d %H:%M")
        if l:      # liberado pelo administrador (ou senha redefinida): a pessoa cria a própria senha
            nome = l[0] or nome
            con.execute("UPDATE usuarios SET sal = ?, hash = ?, erros = 0, bloqueado_ate = 0, ultimo_acesso = ? WHERE chave = ?",
                        (sal, _hash_senha(senha, sal), agora, chave))
        else:
            con.execute("INSERT INTO usuarios (chave, nome, sal, hash, criado, ultimo_acesso) VALUES (?, ?, ?, ?, ?, ?)",
                        (chave, nome, sal, _hash_senha(senha, sal), agora, agora))
        _registrar(con, nome, "criou a própria senha", nome)
    return _abrir_sessao(nome)


@app.post("/api/usuarios/entrar")
def usuario_entrar(corpo: dict = Body(...)):
    nome, senha = " ".join(str(corpo.get("nome") or "").split()), str(corpo.get("senha") or "")
    chave = chave_usuario(nome)
    con = _con_usuarios()
    with con:
        l = con.execute("SELECT nome, sal, hash, erros, bloqueado_ate, ativo FROM usuarios WHERE chave = ?", (chave,)).fetchone()
        if not l or not l[2]:
            raise HTTPException(404, "Esse nome ainda não tem senha.")
        if not l[5]:
            raise HTTPException(403, "Essa conta está bloqueada. Fale com o administrador.")
        if l[4] > time.time():
            raise HTTPException(429, f"Muitas tentativas erradas. Tente de novo em {round((l[4] - time.time()) / 60 + 0.5)} min.")
        if not secrets.compare_digest(_hash_senha(senha, l[1]), l[2]):
            erros = l[3] + 1
            if erros >= MAX_ERROS:
                con.execute("UPDATE usuarios SET erros = 0, bloqueado_ate = ? WHERE chave = ?", (time.time() + BLOQUEIO_MIN * 60, chave))
                _registrar(con, l[0], f"errou a senha {MAX_ERROS} vezes (bloqueio de {BLOQUEIO_MIN} min)", l[0])
                con.commit()
                raise HTTPException(429, f"Senha errada {MAX_ERROS} vezes: esse nome fica bloqueado por {BLOQUEIO_MIN} minutos.")
            con.execute("UPDATE usuarios SET erros = ? WHERE chave = ?", (erros, chave))
            con.commit()
            raise HTTPException(403, f"Senha errada ({MAX_ERROS - erros} tentativa(s) antes do bloqueio).")
        con.execute("UPDATE usuarios SET erros = 0, bloqueado_ate = 0, ultimo_acesso = ? WHERE chave = ?", (time.strftime("%Y-%m-%d %H:%M"), chave))
    return _abrir_sessao(l[0])


@app.post("/api/usuarios/trocar-senha")
def usuario_trocar_senha(request: Request, corpo: dict = Body(...)):
    """A própria pessoa, já dentro, troca a senha curta (confere a atual)."""
    nome = usuario_da_sessao(request)
    if not nome:
        raise HTTPException(401, "Identifique-se com a sua senha.")
    atual, nova = str(corpo.get("senhaAtual") or ""), str(corpo.get("senhaNova") or "")
    if len(nova) < 4:
        raise HTTPException(400, "A senha precisa ter pelo menos 4 caracteres.")
    con = _con_usuarios()
    with con:
        l = con.execute("SELECT sal, hash FROM usuarios WHERE chave = ?", (chave_usuario(nome),)).fetchone()
        if not l or not l[1] or not secrets.compare_digest(_hash_senha(atual, l[0]), l[1]):
            time.sleep(1)
            raise HTTPException(403, "A senha atual não confere.")
        sal = secrets.token_hex(16)
        con.execute("UPDATE usuarios SET sal = ?, hash = ? WHERE chave = ?", (sal, _hash_senha(nova, sal), chave_usuario(nome)))
        _registrar(con, nome, "trocou a própria senha", nome)
    return {"ok": True}


@app.post("/api/usuarios/redefinir")
def usuario_redefinir(corpo: dict = Body(...)):
    """Esqueceu a senha curta, e AINDA não há administrador: quem sabe a senha LONGA do servidor
    apaga a senha daquele nome. Com administrador definido, só ele redefine (página /admin)."""
    con = _con_usuarios()
    if _ha_admin(con):
        raise HTTPException(403, "Quem redefine senhas agora é o administrador do aplicativo.")
    if not secrets.compare_digest(str(corpo.get("senhaServidor") or ""), SENHA):
        time.sleep(1)
        raise HTTPException(403, "A senha do servidor não confere.")
    with con:
        n = con.execute("DELETE FROM usuarios WHERE chave = ?", (chave_usuario(corpo.get("nome")),)).rowcount
        _registrar(con, "(senha do servidor)", "apagou a senha", str(corpo.get("nome") or ""))
    return {"apagado": bool(n)}


@app.post("/api/usuarios/primeiro-admin")
def usuario_primeiro_admin(request: Request, corpo: dict = Body(...)):
    """Define o PRIMEIRO administrador: a pessoa logada, se souber a senha longa do servidor.
    Só funciona enquanto não existe nenhum; os seguintes são nomeados por um administrador."""
    nome = usuario_da_sessao(request)
    if not nome:
        raise HTTPException(401, "Entre no aplicativo com o seu nome e a sua senha antes.")
    con = _con_usuarios()
    if _ha_admin(con):
        raise HTTPException(409, "Já existe administrador. Peça a ele.")
    if not secrets.compare_digest(str(corpo.get("senhaServidor") or ""), SENHA):
        time.sleep(1)
        raise HTTPException(403, "A senha do servidor não confere.")
    with con:
        con.execute("UPDATE usuarios SET admin = 1 WHERE chave = ?", (chave_usuario(nome),))
        _registrar(con, nome, "tornou-se o primeiro administrador", nome, "conferido pela senha do servidor")
    return {"ok": True}


def _administrador(request: Request) -> str:
    nome = usuario_da_sessao(request)
    if not nome:
        raise HTTPException(401, "Identifique-se com a sua senha.")
    con = _con_usuarios()
    l = con.execute("SELECT admin, ativo FROM usuarios WHERE chave = ?", (chave_usuario(nome),)).fetchone()
    if not l or not l[0] or not l[1]:
        raise HTTPException(403, "Só o administrador do aplicativo.")
    return nome


@app.get("/api/admin/contas")
def admin_contas(request: Request):
    _administrador(request)
    con = _con_usuarios()
    contas = [{"nome": r[0], "perfil": r[1] or "ccih", "admin": bool(r[2]), "ativa": bool(r[3]), "temSenha": bool(r[4]),
               "criada": r[5] or "", "ultimoAcesso": r[6] or "", "liberadaPor": r[7] or "",
               "bloqueioPorMin": max(0, round((r[8] - time.time()) / 60 + 0.5)) if r[8] and r[8] > time.time() else 0}
              for r in con.execute("SELECT nome, perfil, admin, ativo, hash, criado, ultimo_acesso, liberado_por, bloqueado_ate "
                                   "FROM usuarios ORDER BY chave")]
    com_conta = {chave_usuario(c["nome"]) for c in contas}
    sem_conta = [n for n in usuario_equipe()["nomes"] if chave_usuario(n) not in com_conta]
    registro = [dict(zip(("quando", "quem", "acao", "alvo", "detalhe"), r))
                for r in con.execute("SELECT * FROM registro ORDER BY rowid DESC LIMIT 200")]
    return {"contas": contas, "equipeSemConta": sem_conta, "perfis": PERFIS, "registro": registro}


@app.post("/api/admin/contas")
def admin_acao(request: Request, corpo: dict = Body(...)):
    """Ações do administrador numa conta: liberar, redefinir, bloquear, desbloquear, remover,
    perfil, dar_admin, tirar_admin. Cada uma vai para o registro."""
    quem = _administrador(request)
    acao, nome = str(corpo.get("acao") or ""), " ".join(str(corpo.get("nome") or "").split())
    chave = chave_usuario(nome)
    if not chave:
        raise HTTPException(400, "Informe o nome.")
    eu = chave == chave_usuario(quem)
    con = _con_usuarios()
    with con:
        l = con.execute("SELECT nome, admin FROM usuarios WHERE chave = ?", (chave,)).fetchone()
        if acao == "liberar":
            perfil = str(corpo.get("perfil") or "ccih")
            if perfil not in PERFIS:
                raise HTTPException(400, "Perfil desconhecido.")
            if l:
                raise HTTPException(409, "Esse nome já tem conta.")
            con.execute("INSERT INTO usuarios (chave, nome, sal, hash, criado, perfil, liberado_por) VALUES (?, ?, '', '', ?, ?, ?)",
                        (chave, nome, time.strftime("%Y-%m-%d %H:%M"), perfil, quem))
            _registrar(con, quem, "liberou o acesso", nome, PERFIS[perfil])
            return {"ok": True}
        if not l:
            raise HTTPException(404, "Conta não encontrada.")
        nome = l[0]
        outros_admins = con.execute("SELECT COUNT(*) FROM usuarios WHERE admin = 1 AND ativo = 1 AND chave <> ?", (chave,)).fetchone()[0]
        if acao == "redefinir":
            con.execute("UPDATE usuarios SET sal = '', hash = '', erros = 0, bloqueado_ate = 0 WHERE chave = ?", (chave,))
            _derrubar_sessoes(chave)
            _registrar(con, quem, "redefiniu a senha", nome, "a pessoa cria outra no próximo acesso")
        elif acao == "desbloquear":
            con.execute("UPDATE usuarios SET ativo = 1, erros = 0, bloqueado_ate = 0 WHERE chave = ?", (chave,))
            _registrar(con, quem, "desbloqueou a conta", nome)
        elif acao in ("bloquear", "remover", "tirar_admin"):
            if eu:
                raise HTTPException(400, "Isso não pode ser feito na própria conta: peça a outro administrador.")
            if l[1] and not outros_admins:
                raise HTTPException(400, "É o único administrador: nomeie outro antes.")
            if acao == "bloquear":
                con.execute("UPDATE usuarios SET ativo = 0 WHERE chave = ?", (chave,))
                _derrubar_sessoes(chave)
                _registrar(con, quem, "bloqueou a conta", nome)
            elif acao == "remover":
                con.execute("DELETE FROM usuarios WHERE chave = ?", (chave,))
                _derrubar_sessoes(chave)
                _registrar(con, quem, "removeu a conta", nome)
            else:
                con.execute("UPDATE usuarios SET admin = 0 WHERE chave = ?", (chave,))
                _registrar(con, quem, "retirou a administração", nome)
        elif acao == "dar_admin":
            con.execute("UPDATE usuarios SET admin = 1 WHERE chave = ?", (chave,))
            _registrar(con, quem, "nomeou administrador", nome)
        elif acao == "perfil":
            perfil = str(corpo.get("perfil") or "")
            if perfil not in PERFIS:
                raise HTTPException(400, "Perfil desconhecido.")
            con.execute("UPDATE usuarios SET perfil = ? WHERE chave = ?", (perfil, chave))
            _registrar(con, quem, "mudou o perfil", nome, PERFIS[perfil])
        else:
            raise HTTPException(400, "Ação desconhecida.")
    return {"ok": True}


@app.post("/api/usuarios/sair")
def usuario_sair(request: Request):
    SESSOES.pop(request.cookies.get("ccih_sessao", ""), None)
    r = Response(content="{}", media_type="application/json")
    r.delete_cookie("ccih_sessao")
    return r


def conexao() -> sqlite3.Connection:
    if not DB.exists():
        raise HTTPException(503, "Banco de teste não montado — rode importar.py primeiro.")
    con = sqlite3.connect(DB, check_same_thread=False)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA journal_mode=WAL")
    return con


def versao_do_banco(con, banco: str) -> int:
    """Versão de cada banco (sobe a cada gravação): o app guarda o banco na memória e só o baixa
    de novo se a versão mudou (resposta 304) — o equivalente da cache por assinatura do Excel."""
    con.execute("CREATE TABLE IF NOT EXISTS _versoes (banco TEXT PRIMARY KEY, versao INTEGER NOT NULL)")
    r = con.execute("SELECT versao FROM _versoes WHERE banco = ?", [banco]).fetchone()
    return r[0] if r else 0


def subir_versao(con, banco: str):
    con.execute("CREATE TABLE IF NOT EXISTS _versoes (banco TEXT PRIMARY KEY, versao INTEGER NOT NULL)")
    con.execute("INSERT INTO _versoes (banco, versao) VALUES (?, 1) ON CONFLICT(banco) DO UPDATE SET versao = versao + 1", [banco])


def json_rapido(obj) -> Response:
    return Response(orjson.dumps(obj), media_type="application/json")


def colunas_da(con, tabela: str) -> list[str]:
    return [r[1] for r in con.execute(f'PRAGMA table_info("{tabela}")')]


def tabela_valida(banco: str, aba: str) -> str:
    if banco not in ESQUEMAS or aba not in ESQUEMAS[banco]["abas"]:
        raise HTTPException(404, f"{banco}/{aba} não existe no esquema")
    return f"{banco}__{aba}"


def linhas(cur) -> list[dict]:
    """Linhas como dicionários sem as colunas internas (_id); _arquivo só quando preenchido."""
    saida = []
    for r in cur:
        d = dict(r)
        d.pop("_id", None)
        if not d.get("_arquivo"):
            d.pop("_arquivo", None)
        saida.append(d)
    return saida


@app.get("/api/saude")
def saude():
    con = conexao()
    t0 = time.perf_counter()
    tabelas = [r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")]
    contagem = {t: con.execute(f'SELECT COUNT(*) FROM "{t}"').fetchone()[0] for t in tabelas}
    return {"banco": str(DB.name), "tamanho_mb": round(DB.stat().st_size / 1e6), "tabelas": contagem,
            "ms": round((time.perf_counter() - t0) * 1000, 1)}


@app.get("/api/bancos/{banco}")
def ler_banco(banco: str, request: Request, comArquivo: int = 0):
    if banco not in ESQUEMAS:
        raise HTTPException(404, f"banco {banco} não existe")
    con = conexao()
    etag = f'"{banco}-{versao_do_banco(con, banco)}-{comArquivo}"'
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers={"ETag": etag})
    saida = {}
    for aba in ESQUEMAS[banco]["abas"]:
        filtro = "" if comArquivo else " WHERE _arquivo = ''"
        saida[aba] = linhas(con.execute(f'SELECT * FROM "{banco}__{aba}"{filtro} ORDER BY _id'))
    resp = json_rapido(saida)
    resp.headers["ETag"] = etag
    resp.headers["Cache-Control"] = "no-cache"
    return resp


@app.get("/api/tabelas/{banco}/{aba}")
def consultar(banco: str, aba: str, Prontuario: str | None = None, Atendimento: str | None = None,
              campo_data: str | None = None, desde: str | None = None, ate: str | None = None,
              comArquivo: int = 0, limite: int = Query(5000, le=200000)):
    t = tabela_valida(banco, aba)
    con = conexao()
    cols = set(colunas_da(con, t))
    onde, args = [], []
    if not comArquivo:
        onde.append("_arquivo = ''")
    for nome, valor in (("Prontuario", Prontuario), ("Atendimento", Atendimento)):
        if valor:
            if nome not in cols:
                raise HTTPException(400, f"{aba} não tem a coluna {nome}")
            onde.append(f'"{nome}" = ?'); args.append(valor)
    if campo_data and (desde or ate):
        if campo_data not in cols:
            raise HTTPException(400, f"{aba} não tem a coluna {campo_data}")
        if desde: onde.append(f'"{campo_data}" >= ?'); args.append(desde)
        if ate: onde.append(f'substr("{campo_data}", 1, 10) <= ?'); args.append(ate)
    sql = f'SELECT * FROM "{t}"' + (" WHERE " + " AND ".join(onde) if onde else "") + " ORDER BY _id LIMIT ?"
    return json_rapido(linhas(con.execute(sql, args + [limite])))


@app.get("/api/paciente/{prontuario}")
def paciente(prontuario: str):
    """Tudo do paciente: cada tabela que tem Prontuario, mais as que só têm Atendimento (pelos
    atendimentos das internações dele). Inclui o arquivo morto — é a ficha."""
    con = conexao()
    t0 = time.perf_counter()
    atendimentos = [r[0] for r in con.execute('SELECT DISTINCT "Atendimento" FROM "pacientes__internacoes" WHERE "Prontuario" = ? AND "Atendimento" != \'\'', [prontuario])]
    saida = {}
    for banco, e in ESQUEMAS.items():
        for aba in e["abas"]:
            t = f"{banco}__{aba}"
            try:
                cols = set(colunas_da(con, t))
            except sqlite3.Error:
                continue
            if not cols:
                continue
            if "Prontuario" in cols:
                achadas = linhas(con.execute(f'SELECT * FROM "{t}" WHERE "Prontuario" = ? ORDER BY _id', [prontuario]))
            elif "Atendimento" in cols and atendimentos:
                marc = ",".join("?" for _ in atendimentos)
                achadas = linhas(con.execute(f'SELECT * FROM "{t}" WHERE "Atendimento" IN ({marc}) ORDER BY _id', atendimentos))
            else:
                continue
            if achadas:
                saida[t] = achadas
    return json_rapido({"prontuario": prontuario, "atendimentos": atendimentos, "tabelas": saida,
                        "ms": round((time.perf_counter() - t0) * 1000, 1)})


@app.put("/api/tabelas/{banco}/{aba}/{id_col}/{id_valor}")
def alterar_linha(banco: str, aba: str, id_col: str, id_valor: str, mudancas: dict = Body(...)):
    """Altera UMA linha numa transação — sem regravar o arquivo inteiro e sem trava de arquivo.
    Só no banco de TESTE."""
    t = tabela_valida(banco, aba)
    con = conexao()
    cols = set(colunas_da(con, t))
    if id_col not in cols or any(k not in cols or k.startswith("_") for k in mudancas):
        raise HTTPException(400, "coluna inexistente")
    sets = ", ".join(f'"{k}" = ?' for k in mudancas)
    with con:
        n = con.execute(f'UPDATE "{t}" SET {sets} WHERE "{id_col}" = ? AND _arquivo = \'\'',
                        [str(v) for v in mudancas.values()] + [id_valor]).rowcount
        subir_versao(con, banco)
    if not n:
        raise HTTPException(404, "linha não encontrada (ou é do arquivo morto, só leitura)")
    return {"alteradas": n}


# ---- Gravação do banco inteiro (o mesmo contrato do gravarBanco do app, 02/12/2026) ----
# O app continua fazendo "ler → alterar → gravar o banco", mas a gravação vira UMA transação no
# SQLite (frações de segundo, sem regravar arquivo). Linhas do arquivo morto (_arquivo) nunca
# são tocadas; colunas novas que o app trouxer viram colunas da tabela.
@app.put("/api/bancos/{banco}")
def gravar_banco(banco: str, abas: dict = Body(...)):
    if banco not in ESQUEMAS:
        raise HTTPException(404, f"banco {banco} não existe")
    con = conexao()
    t0 = time.perf_counter()
    total = 0
    with con:
        for aba in ESQUEMAS[banco]["abas"]:
            if aba not in abas:
                continue
            t = f"{banco}__{aba}"
            linhas_novas = [l for l in (abas.get(aba) or []) if isinstance(l, dict) and not l.get("_arquivo")]
            cols = colunas_da(con, t)
            for l in linhas_novas:
                for k in l:
                    if not k.startswith("_") and k not in cols:
                        con.execute(f'ALTER TABLE "{t}" ADD COLUMN "{k}" TEXT')
                        cols.append(k)
            dados = [c for c in cols if not c.startswith("_")]
            con.execute(f'DELETE FROM "{t}" WHERE _arquivo = \'\'')
            marc = ", ".join("?" for _ in dados)
            con.executemany(f'INSERT INTO "{t}" ({", ".join(chr(34) + c + chr(34) for c in dados)}) VALUES ({marc})',
                            ([("" if l.get(c) is None else str(l.get(c))) for c in dados] for l in linhas_novas))
            total += len(linhas_novas)
        subir_versao(con, banco)
    return {"gravadas": total, "ms": round((time.perf_counter() - t0) * 1000)}


# ---- Pasta virtual (02/12/2026): os arquivos que o app grava na pasta de dados além dos bancos
# (travas, originais importados, fichas, anexos de surto, backups) ficam em dados/pasta/.
PASTA_VIRTUAL = DADOS / "pasta"


def caminho_seguro(rel: str) -> Path:
    alvo = (PASTA_VIRTUAL / rel).resolve()
    if PASTA_VIRTUAL.resolve() not in alvo.parents and alvo != PASTA_VIRTUAL.resolve():
        raise HTTPException(400, "caminho inválido")
    return alvo


@app.get("/api/arquivos")
def listar(dir: str = ""):
    d = caminho_seguro(dir)
    if not d.is_dir():
        raise HTTPException(404, "pasta não existe")
    return [{"nome": f.name, "tipo": "directory" if f.is_dir() else "file",
             "tamanho": f.stat().st_size, "modificado": int(f.stat().st_mtime * 1000)} for f in sorted(d.iterdir())]


@app.get("/api/arquivo/{rel:path}")
def ler_arquivo(rel: str):
    f = caminho_seguro(rel)
    if not f.is_file():
        raise HTTPException(404, "arquivo não existe")
    return Response(f.read_bytes(), media_type="application/octet-stream",
                    headers={"X-Modificado": str(int(f.stat().st_mtime * 1000))})


@app.put("/api/arquivo/{rel:path}")
async def gravar_arquivo(rel: str, request: Request):
    f = caminho_seguro(rel)
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_name(f.name + ".gravando")
    tmp.write_bytes(await request.body())
    tmp.replace(f)
    return {"ok": True, "tamanho": f.stat().st_size}


@app.post("/api/pasta/{rel:path}")
def criar_pasta(rel: str):
    caminho_seguro(rel).mkdir(parents=True, exist_ok=True)
    return {"ok": True}


@app.delete("/api/arquivo/{rel:path}")
def apagar_arquivo(rel: str):
    f = caminho_seguro(rel)
    if f.is_file():
        f.unlink()
    return {"ok": True}


# ---- As telas (02/12/2026): o servidor entrega o próprio aplicativo; o index.html ganha a
# marca window.CCIH_SERVIDOR, que liga js/dados-servidor.js (sem a marca, o app é o de sempre).
from fastapi.staticfiles import StaticFiles
from fastapi.responses import HTMLResponse

RAIZ_APP = AQUI.parent
for _sub in ("js", "css", "lib"):
    app.mount(f"/{_sub}", StaticFiles(directory=RAIZ_APP / _sub), name=_sub)


@app.get("/", response_class=HTMLResponse)
def telas():
    html = (RAIZ_APP / "index.html").read_text(encoding="utf-8")
    return html.replace("<head>", "<head><script>window.CCIH_SERVIDOR = true;</script>", 1)


# ---- IA local (03/12/2026): ponte para o Ollama DESTE computador (127.0.0.1:11434), que não
# fica exposto à rede — o navegador fala com o servidor (com senha) e o servidor com o modelo.
# Nenhum dado sai da máquina. Uma análise por vez (a GPU é uma só).
import threading
import urllib.request as _url

OLLAMA = "http://127.0.0.1:11434"
_trava_ia = threading.Lock()


@app.get("/api/ia/estado")
def ia_estado():
    try:
        with _url.urlopen(OLLAMA + "/api/tags", timeout=5) as r:
            modelos = [m["name"] for m in json.loads(r.read()).get("models", [])]
        return {"disponivel": True, "modelos": modelos, "ocupado": _trava_ia.locked()}
    except Exception as e:
        return {"disponivel": False, "erro": str(e)[:200]}


@app.post("/api/ia/chat")
def ia_chat(corpo: dict = Body(...)):
    corpo = {**corpo, "stream": False}
    if not _trava_ia.acquire(timeout=900):
        raise HTTPException(503, "A IA está ocupada com outra análise — tente de novo em alguns minutos.")
    try:
        req = _url.Request(OLLAMA + "/api/chat", data=json.dumps(corpo).encode("utf-8"),
                           headers={"Content-Type": "application/json"}, method="POST")
        t0 = time.perf_counter()
        with _url.urlopen(req, timeout=900) as r:
            resp = json.loads(r.read())
        return {"conteudo": (resp.get("message") or {}).get("content", ""), "segundos": round(time.perf_counter() - t0)}
    except Exception as e:
        raise HTTPException(502, f"Falha ao falar com o modelo local: {str(e)[:200]}")
    finally:
        _trava_ia.release()


# ---- Trocar a senha pelo navegador (02/12/2026): quem já entrou com a senha atual define outra.
# Grava em dados/senha.txt (só o dono lê) e passa a valer na hora, sem reiniciar.
PAGINA_SENHA = """<!doctype html><html lang=pt-BR><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>Trocar senha</title><style>body{font-family:system-ui,sans-serif;max-width:420px;margin:40px auto;padding:0 16px;color:#1f2933}
input{width:100%;padding:8px;margin:6px 0 14px;font-size:16px;box-sizing:border-box}button{padding:10px 18px;font-size:16px}
.msg{padding:10px;border-radius:6px;background:#eef6ee}.erro{background:#fbeaea}</style>
<h2>Servidor de teste — trocar senha</h2><p>Usuário: <b>ccih</b>. A nova senha vale imediatamente; o navegador vai pedi-la de novo.</p>
{msg}<form method=post><label>Nova senha (mínimo 10 caracteres)<input type=password name=s1 autocomplete=new-password required></label>
<label>Repita a nova senha<input type=password name=s2 autocomplete=new-password required></label><button>Gravar</button></form>
<p><a href="/">Voltar ao aplicativo</a></p>"""


# ---- Pasta de relatórios no servidor (18/12/2026) ----
# A TI (ou a CCIH) deixa os relatórios do Tasy numa pasta DO SERVIDOR; o importador do aplicativo
# lista o que há de novo e importa tudo de uma vez (a importação arquivo a arquivo continua).
# Cuidados, porque isto dá ao navegador leitura de uma pasta do servidor:
# - só o ADMINISTRADOR define a pasta (fica em dados/servidor.json e vai para o registro);
# - a pasta não pode ser a de dados do servidor (nem conter, nem estar dentro dela), nem a raiz;
# - só o primeiro nível, só arquivos comuns com extensão de relatório; o nome pedido não pode
#   ter barra, e o caminho resolvido tem de continuar dentro da pasta (atalho para fora é recusado);
# - o servidor SÓ LÊ a pasta: o que já foi importado fica anotado aqui (nome + tamanho + data),
#   os arquivos não são movidos nem apagados.
ARQ_CONFIG_SERVIDOR = DADOS / "servidor.json"
EXT_RELATORIOS = (".xlsx", ".xls", ".csv", ".txt", ".dbf", ".pdf")


def _config_servidor() -> dict:
    try:
        return json.loads(ARQ_CONFIG_SERVIDOR.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _pasta_relatorios() -> Path | None:
    p = str(_config_servidor().get("pasta_relatorios") or "").strip()
    return Path(p) if p else None


def _con_relatorios() -> sqlite3.Connection:
    con = _con_usuarios()
    con.execute("CREATE TABLE IF NOT EXISTS relatorios_importados (nome TEXT, tamanho INTEGER, modificado INTEGER, "
                "quando TEXT, quem TEXT, resultado TEXT, PRIMARY KEY (nome, tamanho, modificado))")
    return con


def _arquivo_de_relatorio(nome: str) -> Path:
    pasta = _pasta_relatorios()
    if not pasta or not pasta.is_dir():
        raise HTTPException(404, "A pasta de relatórios não está definida (Configurações) ou não existe no servidor.")
    if not nome or "/" in nome or "\\" in nome or nome in (".", "..") or not nome.lower().endswith(EXT_RELATORIOS):
        raise HTTPException(400, "Nome de arquivo inválido.")
    arq = (pasta / nome).resolve()
    if arq.parent != pasta.resolve() or not arq.is_file():
        raise HTTPException(404, "Arquivo não encontrado na pasta de relatórios.")
    return arq


@app.get("/api/relatorios/pasta")
def relatorios_pasta(request: Request):
    pasta = _pasta_relatorios()
    nome = usuario_da_sessao(request)
    l = _con_usuarios().execute("SELECT admin FROM usuarios WHERE chave = ?", (chave_usuario(nome),)).fetchone()
    return {"pasta": str(pasta) if pasta else "", "existe": bool(pasta and pasta.is_dir()), "admin": bool(l and l[0])}


@app.post("/api/relatorios/pasta")
def relatorios_definir_pasta(request: Request, corpo: dict = Body(...)):
    quem = _administrador(request)
    texto = str(corpo.get("pasta") or "").strip()
    if texto:
        pasta = Path(texto)
        if not pasta.is_absolute():
            raise HTTPException(400, "Informe o caminho completo da pasta no servidor (começando por /).")
        real, dados = pasta.resolve(), DADOS.resolve()
        if real == Path(real.anchor):
            raise HTTPException(400, "A raiz do servidor não pode ser a pasta de relatórios.")
        if real == dados or dados in real.parents or real in dados.parents:
            raise HTTPException(400, "Essa pasta se confunde com a pasta de dados do servidor. Use uma pasta só para os relatórios.")
        if not real.is_dir():
            raise HTTPException(400, "Essa pasta não existe no servidor (ou o serviço não tem permissão para vê-la).")
        try:
            next(os.scandir(real), None)
        except OSError:
            raise HTTPException(400, "O serviço não tem permissão de leitura nessa pasta. Peça à TI para liberar.")
        texto = str(real)
    cfg = _config_servidor()
    cfg["pasta_relatorios"] = texto
    tmp = ARQ_CONFIG_SERVIDOR.with_name("servidor.json.novo")
    tmp.write_text(json.dumps(cfg, ensure_ascii=False, indent=1), encoding="utf-8")
    os.chmod(tmp, 0o600)
    tmp.replace(ARQ_CONFIG_SERVIDOR)
    con = _con_usuarios()
    with con:
        _registrar(con, quem, "definiu a pasta de relatórios", "", texto or "(nenhuma)")
    return {"pasta": texto}


@app.get("/api/relatorios")
def relatorios_listar():
    pasta = _pasta_relatorios()
    if not pasta:
        return {"pasta": "", "existe": False, "arquivos": []}
    if not pasta.is_dir():
        return {"pasta": str(pasta), "existe": False, "arquivos": []}
    vistos = {(r[0], r[1], r[2]): (r[3], r[4], r[5]) for r in _con_relatorios().execute("SELECT * FROM relatorios_importados")}
    arquivos = []
    try:
        for e in os.scandir(pasta):
            if not e.name.lower().endswith(EXT_RELATORIOS) or e.name.startswith("~$") or not e.is_file(follow_symlinks=False):
                continue
            st = e.stat()
            v = vistos.get((e.name, st.st_size, int(st.st_mtime)))
            arquivos.append({"nome": e.name, "tamanho": st.st_size, "modificado": int(st.st_mtime),
                             "importadoEm": v[0] if v else "", "importadoPor": v[1] if v else "", "resultado": v[2] if v else ""})
    except OSError:
        raise HTTPException(500, "O serviço não conseguiu ler a pasta de relatórios (permissão?).")
    arquivos.sort(key=lambda a: a["nome"].lower())
    return {"pasta": str(pasta), "existe": True, "arquivos": arquivos}


@app.get("/api/relatorios/arquivo/{nome}")
def relatorios_baixar(nome: str):
    arq = _arquivo_de_relatorio(nome)
    return Response(arq.read_bytes(), media_type="application/octet-stream",
                    headers={"X-Modificado": str(int(arq.stat().st_mtime * 1000)), "Cache-Control": "no-store"})


@app.post("/api/relatorios/marcar")
def relatorios_marcar(request: Request, corpo: dict = Body(...)):
    """Anota que um arquivo da pasta já foi importado (ou desfaz a marca, com importado=false)."""
    arq = _arquivo_de_relatorio(str(corpo.get("nome") or ""))
    st = arq.stat()
    con = _con_relatorios()
    with con:
        con.execute("DELETE FROM relatorios_importados WHERE nome = ?", (arq.name,))
        if corpo.get("importado", True):
            con.execute("INSERT INTO relatorios_importados VALUES (?, ?, ?, ?, ?, ?)",
                        (arq.name, st.st_size, int(st.st_mtime), time.strftime("%Y-%m-%d %H:%M"), usuario_da_sessao(request) or "", str(corpo.get("resultado") or "")[:500]))
    return {"ok": True}


# ---- Página do administrador (17/12/2026): contas, perfis e registro. A página em si não traz
# dado nenhum; tudo vem de /api/admin/ (que exige sessão de administrador).
PAGINA_ADMIN = """<!doctype html><html lang=pt-BR><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>Contas e acessos</title><style>
body{font-family:system-ui,sans-serif;max-width:980px;margin:28px auto;padding:0 16px;color:#1f2933}
h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:26px 0 8px}.suave{color:#5b6875;font-size:14px}
table{border-collapse:collapse;width:100%;font-size:14px}th,td{text-align:left;padding:7px 8px;border-bottom:1px solid #e3e8ee;vertical-align:top}
th{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:#5b6875}.rolar{overflow-x:auto}
button,select,input{font:inherit;padding:5px 9px;border:1px solid #c0c9d3;border-radius:6px;background:#fff}
button{cursor:pointer;margin:0 4px 4px 0}button.perigo{border-color:#c9837f;color:#8c2f29}
.selo{display:inline-block;padding:1px 8px;border-radius:10px;font-size:12px;background:#e8eef5;margin-right:4px}
.selo.adm{background:#dcebdc}.selo.blq{background:#f6dedc}.selo.pend{background:#fbefcf}
.msg{padding:10px 12px;border-radius:6px;background:#eef6ee;margin:12px 0}.msg.erro{background:#fbeaea}
.linha{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
</style>
<h1>Contas e acessos</h1><p class=suave>Quem pode entrar no aplicativo, com qual perfil, e o que o administrador fez. <a href="/">Voltar ao aplicativo</a></p>
<div id=aviso></div><div id=corpo></div>
<script>
const $ = (t, a, ...f) => { const e = document.createElement(t); for (const k in (a || {})) { if (k === 'onclick') e.onclick = a[k]; else if (k === 'class') e.className = a[k]; else e[k] = a[k]; } for (const x of f) e.append(x); return e; };
const aviso = (texto, erro) => { const a = document.getElementById('aviso'); a.replaceChildren(texto ? $('p', { class: 'msg' + (erro ? ' erro' : '') }, texto) : ''); };
const pedir = async (rota, corpo) => { const r = await fetch(rota, corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) } : {}); let d = {}; try { d = await r.json(); } catch (e) {} return { ok: r.ok, status: r.status, d, erro: d.detail || '' }; };
const corpo = document.getElementById('corpo');
let confirmando = null;   /* confirmação dentro da página (segundo clique), sem caixas do navegador */

async function acao(tipo, nome, extra, pergunta) {
  const chave = tipo + '|' + nome;
  if (pergunta && confirmando !== chave) { confirmando = chave; aviso(pergunta + ' Clique de novo no mesmo botão para confirmar.'); return; }
  confirmando = null;
  const r = await pedir('/api/admin/contas', Object.assign({ acao: tipo, nome }, extra || {}));
  if (!r.ok) return aviso(r.erro || 'Não foi possível.', true);
  aviso('Feito.'); montar();
}

async function montar() {
  const eu = (await pedir('/api/usuarios/eu')).d;
  corpo.replaceChildren();
  if (!eu.nome) return corpo.append($('p', { class: 'msg erro' }, 'Entre primeiro no aplicativo com o seu nome e a sua senha, e volte a esta página.'));
  if (!eu.haAdmin) {
    const campo = $('input', { type: 'password', placeholder: 'senha geral do servidor', autocomplete: 'off' });
    return corpo.append(
      $('h2', {}, 'Ainda não há administrador'),
      $('p', {}, 'Você entrou como ', $('b', {}, eu.nome), '. Para se tornar o primeiro administrador, confirme com a senha geral do servidor (a longa, do usuário ccih). Depois disso só entra quem o administrador liberar, e é ele quem redefine senhas esquecidas.'),
      $('div', { class: 'linha' }, campo, $('button', { onclick: async () => { const r = await pedir('/api/usuarios/primeiro-admin', { senhaServidor: campo.value }); if (!r.ok) return aviso(r.erro, true); aviso('Você agora é o administrador.'); montar(); } }, 'Tornar-me administrador')));
  }
  if (!eu.admin) return corpo.append($('p', { class: 'msg erro' }, 'Esta página é só do administrador do aplicativo.'));
  const r = await pedir('/api/admin/contas');
  if (!r.ok) return aviso(r.erro || 'Não foi possível ler as contas.', true);
  const { contas, equipeSemConta, perfis, registro } = r.d;
  const escolha = (valor) => { const s = $('select'); for (const k in perfis) s.append($('option', { value: k, textContent: perfis[k], selected: k === valor })); return s; };
  corpo.append($('h2', {}, 'Contas'), $('div', { class: 'rolar' }, $('table', {},
    $('thead', {}, $('tr', {}, ...['Nome', 'Situação', 'Perfil', 'Último acesso', 'Ações'].map(t => $('th', {}, t)))),
    $('tbody', {}, ...contas.map(c => {
      const sel = escolha(c.perfil); sel.onchange = () => acao('perfil', c.nome, { perfil: sel.value });
      const selos = [];
      if (c.admin) selos.push($('span', { class: 'selo adm' }, 'administrador'));
      if (!c.ativa) selos.push($('span', { class: 'selo blq' }, 'bloqueada'));
      else if (!c.temSenha) selos.push($('span', { class: 'selo pend' }, 'liberada, senha a criar'));
      else selos.push($('span', { class: 'selo' }, 'ativa'));
      if (c.bloqueioPorMin) selos.push($('span', { class: 'selo blq' }, 'errou a senha: ' + c.bloqueioPorMin + ' min'));
      const eEu = c.nome === eu.nome;
      return $('tr', {}, $('td', {}, c.nome), $('td', {}, ...selos), $('td', {}, sel), $('td', {}, c.ultimoAcesso || '—'), $('td', {},
        $('button', { onclick: () => acao('redefinir', c.nome, null, 'Apagar a senha de ' + c.nome + '? A pessoa cria outra no próximo acesso.') }, 'Redefinir senha'),
        c.ativa ? (eEu ? '' : $('button', { onclick: () => acao('bloquear', c.nome, null, 'Bloquear ' + c.nome + '? A sessão dela cai na hora.') }, 'Bloquear'))
                : $('button', { onclick: () => acao('desbloquear', c.nome) }, 'Desbloquear'),
        c.admin ? (eEu ? '' : $('button', { onclick: () => acao('tirar_admin', c.nome, null, 'Retirar a administração de ' + c.nome + '?') }, 'Retirar administração'))
                : $('button', { onclick: () => acao('dar_admin', c.nome, null, 'Nomear ' + c.nome + ' administrador?') }, 'Tornar administrador'),
        eEu ? '' : $('button', { class: 'perigo', onclick: () => acao('remover', c.nome, null, 'Remover a conta de ' + c.nome + '? O nome deixa de entrar até ser liberado de novo.') }, 'Remover')));
    })))));
  const nomeNovo = $('input', { placeholder: 'nome como aparece no aplicativo', size: 34 }), perfilNovo = escolha('ccih');
  corpo.append($('h2', {}, 'Liberar acesso a mais alguém'),
    $('p', { class: 'suave' }, 'A pessoa liberada cria a própria senha no primeiro acesso. Você não fica sabendo a senha de ninguém.'),
    $('div', { class: 'linha' }, nomeNovo, perfilNovo, $('button', { onclick: () => acao('liberar', nomeNovo.value, { perfil: perfilNovo.value }) }, 'Liberar')));
  if (equipeSemConta.length) corpo.append($('p', { class: 'suave' }, 'Cadastrados na equipe e ainda sem acesso: '),
    $('div', { class: 'linha' }, ...equipeSemConta.map(n => $('button', { onclick: () => { nomeNovo.value = n; nomeNovo.focus(); } }, n))));
  corpo.append($('h2', {}, 'Registro'), $('div', { class: 'rolar' }, $('table', {},
    $('thead', {}, $('tr', {}, ...['Quando', 'Quem', 'O quê', 'Em quem', 'Detalhe'].map(t => $('th', {}, t)))),
    $('tbody', {}, ...registro.map(l => $('tr', {}, ...[l.quando, l.quem, l.acao, l.alvo, l.detalhe].map(t => $('td', {}, t || ''))))))));
}
montar();
</script>"""


@app.get("/admin", response_class=HTMLResponse)
def pagina_admin():
    return PAGINA_ADMIN


@app.get("/senha", response_class=HTMLResponse)
def pagina_senha():
    return PAGINA_SENHA.replace("{msg}", "")


@app.post("/senha", response_class=HTMLResponse)
async def trocar_senha(request: Request):
    global SENHA
    from urllib.parse import parse_qs
    campos = parse_qs((await request.body()).decode("utf-8"))
    s1, s2 = (campos.get("s1") or [""])[0], (campos.get("s2") or [""])[0]
    if s1 != s2:
        return PAGINA_SENHA.replace("{msg}", "<p class='msg erro'>As senhas não conferem. Nada mudou.</p>")
    if len(s1) < 10:
        return PAGINA_SENHA.replace("{msg}", "<p class='msg erro'>A senha precisa ter pelo menos 10 caracteres. Nada mudou.</p>")
    tmp = ARQ_SENHA.with_name("senha.txt.novo")
    tmp.write_text(s1 + "\n", encoding="utf-8")
    os.chmod(tmp, 0o600)
    tmp.replace(ARQ_SENHA)
    SENHA = s1
    return PAGINA_SENHA.replace("{msg}", "<p class='msg'>Senha trocada. Ao continuar, o navegador pedirá a nova senha.</p>")


@app.get("/{manual}.html", response_class=HTMLResponse)
def manual(manual: str):
    if manual not in ("MANUAL-DO-USUARIO",):
        raise HTTPException(404)
    return (RAIZ_APP / f"{manual}.html").read_text(encoding="utf-8")


# ---- Configurar a análise noturna pelo navegador (03/12/2026): URL do Apps Script, segredo e a
# FRASE do lote chegam pelo túnel Tailscale (com a senha do servidor) e vão direto para
# dados/ia-lote.env (só o dono lê) — sem passar por chat ou e-mail. A frase nunca é mostrada.
ARQ_LOTE_ENV = DADOS / "ia-lote.env"
PAGINA_LOTE = """<!doctype html><html lang=pt-BR><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>Análise noturna — consultório</title><style>body{font-family:system-ui,sans-serif;max-width:560px;margin:40px auto;padding:0 16px;color:#1f2933}
input{width:100%;padding:8px;margin:6px 0 14px;font-size:16px;box-sizing:border-box}button{padding:10px 18px;font-size:16px}
.msg{padding:10px;border-radius:6px;background:#eef6ee}.erro{background:#fbeaea}.suave{color:#666;font-size:0.9em}</style>
<h2>Análise noturna — configurar o consultório</h2>
<p class=suave>Os mesmos valores que estão no aplicativo da CCIH (Configurações → Análise noturna). A frase é a de "Definir senha do lote". Nada é mostrado de volta; o arquivo fica em servidor/dados/ia-lote.env.</p>
<p class=suave>{estado}</p>{msg}<form method=post>
<label>URL do app da Web (…/exec)<input name=url value="{url}" required></label>
<label>Segredo do script<input type=password name=segredo autocomplete=new-password></label>
<label>Frase do lote (a mesma do aplicativo)<input type=password name=senha autocomplete=new-password></label>
<label>Repita a frase<input type=password name=senha2 autocomplete=new-password></label>
<button>Gravar</button></form>
<p class=suave>Campos deixados em branco mantêm o valor que já está gravado.</p></html>"""


def _ler_lote_env():
    v = {}
    if ARQ_LOTE_ENV.exists():
        for linha in ARQ_LOTE_ENV.read_text(encoding="utf-8").splitlines():
            if "=" in linha and not linha.startswith("#"):
                k, _, val = linha.partition("=")
                v[k.strip()] = val.strip()
    return v


def _pagina_lote(msg=""):
    v = _ler_lote_env()
    estado = "Gravado: URL %s · segredo %s · frase %s." % (
        "sim" if v.get("IA_LOTE_URL") else "não", "sim" if v.get("IA_LOTE_SEGREDO") else "não",
        "sim" if (v.get("IA_LOTE_SENHA") or v.get("IA_LOTE_CHAVE")) else "não")
    return PAGINA_LOTE.replace("{msg}", msg).replace("{estado}", estado).replace("{url}", v.get("IA_LOTE_URL", "").replace('"', ""))


@app.get("/lote", response_class=HTMLResponse)
def pagina_lote():
    return _pagina_lote()


@app.post("/lote", response_class=HTMLResponse)
async def gravar_lote(request: Request):
    from urllib.parse import parse_qs
    campos = parse_qs((await request.body()).decode("utf-8"))
    campo = lambda n: (campos.get(n) or [""])[0].strip()
    url, segredo, senha, senha2 = campo("url"), campo("segredo"), campo("senha"), campo("senha2")
    if senha != senha2:
        return _pagina_lote("<p class='msg erro'>As frases não conferem. Nada mudou.</p>")
    if senha and len(senha) < 8:
        return _pagina_lote("<p class='msg erro'>A frase precisa ter pelo menos 8 caracteres. Nada mudou.</p>")
    if url and not url.startswith("https://script.google.com/macros/s/"):
        return _pagina_lote("<p class='msg erro'>A URL precisa ser a do app da Web do Apps Script (…/exec). Nada mudou.</p>")
    v = _ler_lote_env()
    if url:
        v["IA_LOTE_URL"] = url
    if segredo:
        v["IA_LOTE_SEGREDO"] = segredo
    if senha:
        v["IA_LOTE_SENHA"] = senha
        v.pop("IA_LOTE_CHAVE", None)
    v.setdefault("IA_LOTE_MODELO", "qwen3.5:9b")
    v.setdefault("IA_LOTE_HORA", "02:00")
    ARQ_LOTE_ENV.parent.mkdir(parents=True, exist_ok=True)
    tmp = ARQ_LOTE_ENV.with_name("ia-lote.env.novo")
    tmp.write_text("".join(f"{k}={val}\n" for k, val in v.items()), encoding="utf-8")
    os.chmod(tmp, 0o600)
    tmp.replace(ARQ_LOTE_ENV)
    return _pagina_lote("<p class='msg'>Gravado. O serviço noturno usa estes valores na próxima rodada.</p>")


# ---- Receber o banco do hospital pelo túnel Tailscale (04/12/2026): página /banco com um
# seletor de PASTA; o navegador manda os .xlsx dos esquemas, arquivo/*.xlsx e ia/*.json, um a um,
# por PUT, para dados/recebido-<lote>/. Depois: importar.py --pasta dados/recebido-<lote>.
PAGINA_BANCO = """<!doctype html><html lang=pt-BR><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>Enviar banco — consultório</title><style>body{font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px;color:#1f2933}
button{padding:10px 18px;font-size:16px}.suave{color:#666;font-size:0.9em}#log{white-space:pre-wrap;font-family:monospace;font-size:0.85em;background:#f3f5f7;padding:10px;border-radius:6px;max-height:360px;overflow:auto}
progress{width:100%}</style>
<h2>Enviar o banco para o servidor de teste</h2>
<p class=suave>Escolha a <b>pasta de dados</b> do aplicativo (a que tem os .xlsx). Vão só os Excel do banco, a pasta arquivo/ e ia/*.json; importados, backups e dossiês ficam de fora. Tudo pelo túnel Tailscale, direto para este computador.</p>
<input type=file id=pasta webkitdirectory directory multiple>
<p><button id=enviar disabled>Enviar</button> <span id=resumo class=suave></span></p>
<progress id=barra value=0 max=100 style="display:none"></progress>
<div id=log></div>
<script>
const $ = id => document.getElementById(id);
let arquivos = [];
$('pasta').onchange = () => {
  arquivos = [...$('pasta').files].filter(f => {
    const rel = f.webkitRelativePath.split('/').slice(1).join('/');
    return (/^[^/]+\\.xlsx$/i.test(rel) && !/^~\\$/.test(rel)) || /^arquivo\\/[^/]+\\.xlsx$/i.test(rel) || /^ia\\/[^/]+\\.json$/i.test(rel);
  }).map(f => ({ f, rel: f.webkitRelativePath.split('/').slice(1).join('/') }));
  const mb = Math.round(arquivos.reduce((s, a) => s + a.f.size, 0) / 1048576);
  $('resumo').textContent = arquivos.length ? `${arquivos.length} arquivo(s), ${mb} MB` : 'nenhum .xlsx na pasta escolhida';
  $('enviar').disabled = !arquivos.length;
};
$('enviar').onclick = async () => {
  $('enviar').disabled = true; $('barra').style.display = ''; $('log').textContent = '';
  const lote = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '').slice(0, 12);
  let feito = 0, bytes = 0;
  const total = arquivos.reduce((s, a) => s + a.f.size, 0);
  for (const a of arquivos) {
    try {
      const r = await fetch('/banco/' + encodeURIComponent(lote) + '/' + a.rel.split('/').map(encodeURIComponent).join('/'), { method: 'PUT', body: a.f });
      const j = await r.json();
      $('log').textContent += (j.ok ? '✓ ' : '✗ ') + a.rel + ' (' + Math.round(a.f.size / 1048576) + ' MB)' + (j.ok ? '' : ' ' + JSON.stringify(j)) + '\\n';
    } catch (e) { $('log').textContent += '✗ ' + a.rel + ': ' + e.message + '\\n'; }
    feito++; bytes += a.f.size; $('barra').value = Math.round(100 * bytes / total);
  }
  $('log').textContent += '\\nConcluído: lote ' + lote + ' — avise o consultório.';
};
</script></html>"""


@app.get("/banco", response_class=HTMLResponse)
def pagina_banco():
    return PAGINA_BANCO


@app.put("/banco/{lote}/{rel:path}")
async def receber_banco(lote: str, rel: str, request: Request):
    if not re.fullmatch(r"[0-9]{12}", lote) or ".." in rel or rel.startswith("/"):
        raise HTTPException(400, "lote ou caminho inválido")
    if not re.fullmatch(r"(?:[^/]+\.xlsx|arquivo/[^/]+\.xlsx|ia/[^/]+\.json)", rel, re.I):
        raise HTTPException(400, "só .xlsx do banco, arquivo/*.xlsx e ia/*.json")
    destino = DADOS / ("recebido-" + lote) / rel
    destino.parent.mkdir(parents=True, exist_ok=True)
    tmp = destino.with_name(destino.name + ".gravando")
    with open(tmp, "wb") as saida:
        async for pedaco in request.stream():
            saida.write(pedaco)
    tmp.replace(destino)
    return {"ok": True, "tamanho": destino.stat().st_size}
