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
import json
import sqlite3
import time
from pathlib import Path

import orjson
from fastapi import Body, FastAPI, HTTPException, Query
from fastapi.responses import Response

AQUI = Path(__file__).resolve().parent
DB = AQUI / "dados" / "ccih.sqlite"
ESQUEMAS = json.loads((AQUI / "esquemas.json").read_text(encoding="utf-8"))

app = FastAPI(title="CCIH — servidor de teste", version="0.1")


def conexao() -> sqlite3.Connection:
    if not DB.exists():
        raise HTTPException(503, "Banco de teste não montado — rode importar.py primeiro.")
    con = sqlite3.connect(DB, check_same_thread=False)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA journal_mode=WAL")
    return con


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
def ler_banco(banco: str, comArquivo: int = 0):
    if banco not in ESQUEMAS:
        raise HTTPException(404, f"banco {banco} não existe")
    con = conexao()
    saida = {}
    for aba in ESQUEMAS[banco]["abas"]:
        filtro = "" if comArquivo else " WHERE _arquivo = ''"
        saida[aba] = linhas(con.execute(f'SELECT * FROM "{banco}__{aba}"{filtro} ORDER BY _id'))
    return json_rapido(saida)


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
    if not n:
        raise HTTPException(404, "linha não encontrada (ou é do arquivo morto, só leitura)")
    return {"alteradas": n}
