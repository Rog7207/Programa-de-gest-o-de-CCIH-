"""Compara o tempo das operações do dia a dia: Excel (como o aplicativo lê hoje, SheetJS no
Node) × servidor de teste (SQLite + API). Usa a CÓPIA mais recente em servidor/dados/.

Uso:  servidor/.venv/bin/python servidor/medir.py   (com o servidor rodando em 127.0.0.1:8090)
"""
import json
import subprocess
import time
import urllib.request
from pathlib import Path

AQUI = Path(__file__).resolve().parent
import os
API = os.environ.get("CCIH_API", "http://100.96.74.1:8090")
copia = sorted((AQUI / "dados").glob("copia-*"))[-1]


import base64
SENHA = (AQUI / "dados" / "senha.txt").read_text(encoding="utf-8").strip()
AUT = "Basic " + base64.b64encode(f"ccih:{SENHA}".encode()).decode()


def api(caminho: str):
    t0 = time.perf_counter()
    with urllib.request.urlopen(urllib.request.Request(API + caminho, headers={"Authorization": AUT}), timeout=300) as r:
        corpo = r.read()
    return time.perf_counter() - t0, json.loads(corpo), len(corpo)


def excel(arquivo: str) -> float:
    """Leitura do arquivo inteiro como o app faz (SheetJS: XLSX.read + sheet_to_json de todas as abas)."""
    js = ("const X=require(process.argv[1]);const fs=require('fs');const t=Date.now();"
          "const wb=X.read(fs.readFileSync(process.argv[2]),{type:'buffer'});"
          "wb.SheetNames.forEach(n=>X.utils.sheet_to_json(wb.Sheets[n],{raw:false,defval:''}));console.log(Date.now()-t)")
    r = subprocess.run(["node", "-e", js, str(AQUI.parent / "lib" / "xlsx.full.min.js"), str(copia / arquivo)],
                       capture_output=True, text=True, check=True)
    return int(r.stdout.strip()) / 1000


def main():
    _, saude, _ = api("/api/saude")
    print(f"banco de teste: {saude['tamanho_mb']} MB, {len(saude['tabelas'])} tabelas · cópia {copia.name}\n")
    print(f"{'operação':58} {'Excel':>8} {'servidor':>9}")
    for banco, arq in (("pacientes", "pacientes.xlsx"), ("culturas", "culturas.xlsx"), ("antibioticos", "antibioticos.xlsx"),
                       ("cirurgias", "cirurgias.xlsx"), ("denominadores", "denominadores.xlsx")):
        te = excel(arq)
        ts, _, tam = api(f"/api/bancos/{banco}")
        print(f"{'ler o banco inteiro: ' + banco:58} {te:7.1f}s {ts:8.2f}s  ({tam / 1e6:.0f} MB de JSON)")
    _, amostra, _ = api("/api/tabelas/iras/casos?limite=1")
    pront = (amostra[0] or {}).get("Prontuario", "") if amostra else ""
    te = sum(excel(a) for a in ("pacientes.xlsx", "culturas.xlsx", "antibioticos.xlsx", "cirurgias.xlsx", "iras.xlsx", "evolucoes.xlsx"))
    ts, ficha, _ = api(f"/api/paciente/{pront}")
    print(f"{'ficha de 1 paciente (todas as tabelas, com arquivo morto)':58} {te:7.1f}s {ts * 1000:7.0f}ms  ({len(ficha['tabelas'])} tabelas com dados)")
    ts, lista, _ = api("/api/tabelas/culturas/culturas?campo_data=DataColeta&desde=2026-11-01&ate=2026-11-30&limite=200000")
    print(f"{'culturas de um mês (nov/2026)':58} {excel('culturas.xlsx'):7.1f}s {ts * 1000:7.0f}ms  ({len(lista)} culturas)")
    print("\nExcel = o arquivo inteiro precisa ser lido para qualquer consulta (e regravado inteiro a cada alteração).")


if __name__ == "__main__":
    main()
