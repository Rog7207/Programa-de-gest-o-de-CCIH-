"""Funde internações repetidas no SQLite do servidor (16/12/2026).

O mesmo atendimento do mesmo paciente é UMA internação. Cargas antigas do censo gravaram a mesma
internação mais de uma vez (a data de entrada ou o leito vinham diferentes). O importador deixou de
duplicar em 16/12/2026; este reparo tira as repetidas que já estavam no banco.

Regra: grupo = mesmo Atendimento + mesmo Prontuario (chave do paciente) + mesmo _arquivo.
Fica a linha que tem NumeroProntuario (senão, a mais antiga); ela recebe dos irmãos o que estiver
vazio nela, a MENOR data de entrada e a alta preenchida; o rastro vai para HistoricoEdicao.
Nenhuma outra tabela cita ID_Internacao (conferido), então nada fica órfão.

Uso:  python reparar_internacoes_repetidas.py            # só conta, não altera
      python reparar_internacoes_repetidas.py --aplicar  # altera dados/ccih.sqlite
"""
import argparse
import sqlite3
from collections import defaultdict
from datetime import datetime
from pathlib import Path

T = "pacientes__internacoes"
NAO_COMPLETA = {"_id", "_arquivo", "ID_Internacao", "CriadoPor", "CriadoEm", "HistoricoEdicao"}


def fundir(grupo, cols):
    """grupo: lista de dicts. Devolve (linha que fica, _ids a remover, mudou?)."""
    ordem = sorted(grupo, key=lambda r: (0 if str(r.get("NumeroProntuario") or "").strip() else 1, r["_id"]))
    fica, resto = dict(ordem[0]), ordem[1:]
    for c in cols:
        if c in NAO_COMPLETA:
            continue
        if not str(fica.get(c) or "").strip():
            for r in resto:
                if str(r.get(c) or "").strip():
                    fica[c] = r[c]
                    break
    entradas = sorted(str(r.get("DataInternacao") or "") for r in grupo if str(r.get("DataInternacao") or "").strip())
    if entradas:
        fica["DataInternacao"] = entradas[0]
    ids = ", ".join(str(r.get("ID_Internacao") or "?") for r in resto)
    nota = f"[{datetime.now():%Y-%m-%d} — reparo] internação repetida fundida ({len(resto)} linha(s): {ids})"
    hist = str(fica.get("HistoricoEdicao") or "").strip()
    fica["HistoricoEdicao"] = (hist + "\n" + nota) if hist else nota
    return fica, [r["_id"] for r in resto]


def reparar(con, aplicar=False):
    con.row_factory = sqlite3.Row
    cols = [r[1] for r in con.execute(f'PRAGMA table_info("{T}")')]
    grupos = defaultdict(list)
    for r in con.execute(f'SELECT * FROM "{T}" WHERE trim(coalesce("Atendimento",\'\')) <> \'\' ORDER BY _id'):
        d = dict(r)
        grupos[(d["Atendimento"].strip(), str(d["Prontuario"] or "").strip(), d.get("_arquivo") or "")].append(d)
    repetidos = [g for g in grupos.values() if len(g) > 1]
    removidas = 0
    for g in repetidos:
        fica, fora = fundir(g, cols)
        removidas += len(fora)
        if aplicar:
            sets = ", ".join(f'"{c}" = ?' for c in cols if c != "_id")
            con.execute(f'UPDATE "{T}" SET {sets} WHERE _id = ?', [fica[c] for c in cols if c != "_id"] + [fica["_id"]])
            con.executemany(f'DELETE FROM "{T}" WHERE _id = ?', [(i,) for i in fora])
    if aplicar:
        con.commit()
    return len(repetidos), removidas


def _teste():
    con = sqlite3.connect(":memory:")
    con.execute(f'CREATE TABLE "{T}" (_id INTEGER PRIMARY KEY, _arquivo TEXT, ID_Internacao TEXT, Prontuario TEXT, Atendimento TEXT, DataInternacao TEXT, DataAlta TEXT, Leito TEXT, HistoricoEdicao TEXT, NumeroProntuario TEXT)')
    con.executemany(f'INSERT INTO "{T}" VALUES (?,?,?,?,?,?,?,?,?,?)', [
        (1, "", "INT-1", "700", "9001", "2026-01-05", "", "A1", "", ""),
        (2, "", "INT-2", "700", "9001", "2026-01-03", "2026-01-09", "", "", "55"),
        (3, "", "INT-3", "701", "9001", "2026-01-03", "", "", "", ""),      # outro paciente: não funde
        (4, "", "INT-4", "700", "9002", "2026-02-01", "", "", "", ""),      # sozinho
        (5, "lote", "INT-5", "700", "9001", "2026-01-03", "", "", "", ""),  # arquivo morto: não funde com o ativo
    ])
    assert reparar(con) == (1, 1) and con.execute(f'SELECT count(*) FROM "{T}"').fetchone()[0] == 5
    assert reparar(con, True) == (1, 1)
    linhas = [tuple(r) for r in con.execute(f'SELECT _id, DataInternacao, DataAlta, Leito, NumeroProntuario FROM "{T}" ORDER BY _id')]
    assert linhas[0] == (2, "2026-01-03", "2026-01-09", "A1", "55"), linhas
    assert [l[0] for l in linhas] == [2, 3, 4, 5]
    assert "INT-1" in con.execute(f'SELECT HistoricoEdicao FROM "{T}" WHERE _id=2').fetchone()[0]
    assert reparar(con) == (0, 0)
    print("reparo: testes ok")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--aplicar", action="store_true")
    ap.add_argument("--banco", default=str(Path(__file__).resolve().parent / "dados" / "ccih.sqlite"))
    ap.add_argument("--teste", action="store_true")
    a = ap.parse_args()
    if a.teste:
        _teste()
    else:
        con = sqlite3.connect(a.banco)
        g, r = reparar(con, a.aplicar)
        print(f"{g} internação(ões) repetida(s); {r} linha(s) {'removida(s)' if a.aplicar else 'a remover (nada alterado; use --aplicar)'}")
