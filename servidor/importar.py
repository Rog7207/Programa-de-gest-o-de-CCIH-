"""Importa os Excel do banco da CCIH para um SQLite de TESTE (fase 2, 02/12/2026).

Regra do teste: nunca toca no original.
  1. Copia os .xlsx da pasta de dados (e de arquivo/) para servidor/dados/copia-<carimbo>/;
  2. lê SÓ a cópia e monta servidor/dados/ccih.sqlite (apagado e refeito a cada importação);
  3. uma tabela por banco + aba ("pacientes__internacoes"), colunas de esquemas.json + as que
     alguém criou pelo Excel, tudo TEXTO (como o app trata), índices em Prontuario, Atendimento,
     colunas ID_* e Data*. Linhas do arquivo morto entram com _arquivo = nome do lote.

Uso:  servidor/.venv/bin/python servidor/importar.py --pasta "/caminho/Dados CCIH HNSC"
"""
import argparse
import json
import shutil
import sqlite3
import time
from datetime import datetime
from pathlib import Path

from python_calamine import CalamineWorkbook

AQUI = Path(__file__).resolve().parent
import os
DADOS = Path(os.environ.get("CCIH_DADOS") or (AQUI / "dados"))   # CCIH_DADOS: pasta alternativa (testes)


def _texto(v) -> str:
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    if hasattr(v, "isoformat"):
        return v.isoformat(sep=" ")[:19] if hasattr(v, "hour") else v.isoformat()
    return str(v)


def ler_planilha(caminho: Path) -> dict[str, list[dict]]:
    """Todas as abas → lista de dicionários (cabeçalho na 1ª linha), valores como texto."""
    wb = CalamineWorkbook.from_path(str(caminho))
    saida = {}
    for nome in wb.sheet_names:
        linhas = wb.get_sheet_by_name(nome).to_python(skip_empty_area=False)
        if not linhas:
            saida[nome] = []
            continue
        cab = [str(c).strip() for c in linhas[0]]
        objs = []
        for l in linhas[1:]:
            if not any(str(v).strip() for v in l):
                continue
            objs.append({cab[i]: (_texto(l[i]) if i < len(l) else "") for i in range(len(cab)) if cab[i]})
        saida[nome] = objs
    return saida


def indexaveis(colunas: list[str]) -> list[str]:
    return [c for c in colunas if c in ("Prontuario", "Atendimento") or c.startswith("ID_") or c.startswith("Data")]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pasta", required=True, help="pasta de dados ORIGINAL (só é lida, para a cópia)")
    args = ap.parse_args()
    origem = Path(args.pasta)
    esquemas = json.loads((AQUI / "esquemas.json").read_text(encoding="utf-8"))

    carimbo = datetime.now().strftime("%Y%m%d-%H%M")
    copia = DADOS / f"copia-{carimbo}"
    (copia / "arquivo").mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    for e in esquemas.values():
        if (origem / e["arquivo"]).exists():
            shutil.copy2(origem / e["arquivo"], copia / e["arquivo"])
    if (origem / "arquivo").is_dir():
        for f in (origem / "arquivo").glob("*.xlsx"):
            shutil.copy2(f, copia / "arquivo" / f.name)
    print(f"cópia em {copia.name} ({time.time() - t0:.1f} s)")

    db = DADOS / "ccih.sqlite"
    # 15/12/2026: o banco anterior NÃO é apagado — o que foi gravado pelo servidor (avaliações,
    # atas, edições) só existe nele. Fica guardado como ccih-antes-<carimbo>.sqlite.
    if db.exists():
        con_velho = sqlite3.connect(db)
        con_velho.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        con_velho.close()
        guardado = DADOS / f"ccih-antes-{carimbo}.sqlite"
        db.replace(guardado)
        print(f"banco anterior guardado em {guardado.name}")
    for sufixo in ("-wal", "-shm"):
        Path(str(db) + sufixo).unlink(missing_ok=True)
    con = sqlite3.connect(db)
    con.execute("PRAGMA journal_mode=WAL")
    con.execute("PRAGMA synchronous=NORMAL")
    resumo = []
    for banco, e in esquemas.items():
        arq = copia / e["arquivo"]
        t1 = time.time()
        # arquivo que ainda não existe na pasta (ex.: atas.xlsx): as tabelas nascem vazias, senão
        # o servidor responde erro ao abrir a aba
        abas = ler_planilha(arq) if arq.exists() else {}
        lotes = []
        if e.get("arquivoMorto"):
            base = e["arquivo"].removesuffix(".xlsx")
            for f in sorted((copia / "arquivo").glob(f"{base}-*.xlsx")):
                lotes.append((f.stem, ler_planilha(f)))
        for aba, colunas_esq in e["abas"].items():
            linhas = abas.get(aba, [])
            mortas = [(lote, l) for lote, a in lotes for l in a.get(aba, [])]
            extras = []
            for l in linhas + [l for _, l in mortas]:
                for k in l:
                    if k not in colunas_esq and k not in extras and not k.startswith("_"):
                        extras.append(k)
            colunas = list(colunas_esq) + extras
            t = f"{banco}__{aba}"
            defs = ", ".join(f'"{c}" TEXT' for c in colunas)
            con.execute(f'CREATE TABLE "{t}" (_id INTEGER PRIMARY KEY, _arquivo TEXT DEFAULT \'\', {defs})')
            marc = ", ".join("?" for _ in range(len(colunas) + 1))
            cols = ", ".join(f'"{c}"' for c in ["_arquivo"] + colunas)
            con.executemany(f'INSERT INTO "{t}" ({cols}) VALUES ({marc})',
                            ([""] + [l.get(c, "") for c in colunas] for l in linhas))
            con.executemany(f'INSERT INTO "{t}" ({cols}) VALUES ({marc})',
                            ([lote] + [l.get(c, "") for c in colunas] for lote, l in mortas))
            for c in indexaveis(colunas):
                con.execute(f'CREATE INDEX "ix_{t}_{c}" ON "{t}" ("{c}")')
            resumo.append((t, len(linhas), len(mortas)))
        con.commit()
        print(f"  {banco}: {sum(len(v) for v in abas.values())} linhas em {time.time() - t1:.1f} s")
    con.execute("ANALYZE")
    con.commit()
    con.close()
    print(f"\nSQLite: {db} ({db.stat().st_size / 1e6:.0f} MB), total {time.time() - t0:.0f} s")
    for t, n, m in resumo:
        if n or m:
            print(f"  {t}: {n}" + (f" (+{m} do arquivo morto)" if m else ""))


if __name__ == "__main__":
    main()
