#!/usr/bin/env python3
"""Triagem por BERT — marcas numéricas.

O BERT quebra número em pedaços e não sabe comparar com limite. Por isso o número é lido por
regra, comparado com o limite do guia de anotação (por faixa etária) e ganha uma marca em
palavra logo depois do valor: "FC 112" vira "FC 112 (alta)". O texto original não muda em mais
nada, e o tokenizador fica como está. A mesma função vale no treino e no uso.

Faixas: 'adulto', 'crianca' (1 a 14 anos), 'lactente' (até 1 ano), 'rn' (recém-nascido).
Limites de adulto: tabela do guia. Pediátricos: os do texto das perguntas [criança…]; onde a
CCIH ainda não fixou limite (PA e FR de criança) o valor fica sem marca.

Teste: python3 bert/marcas.py
"""
import re

def _num(s):
    try:
        return float(s.replace('.', '').replace(',', '.')) if re.fullmatch(r"\d{1,3}\.\d{3}", s) else float(s.replace(',', '.'))
    except ValueError:
        return None

def _temp(v, faixa):
    if not 30 <= v <= 43: return None
    if v >= 38.0: return 'febre'
    if v < 36.0 and faixa in ('lactente', 'rn'): return 'baixa'
    return 'normal'

def _fc(v, faixa):
    if not 20 <= v <= 260: return None
    if faixa == 'adulto': return 'alta' if v > 100 else 'normal'
    if faixa in ('lactente', 'rn'):
        if v < 100: return 'baixa'
        return 'alta' if v > (160 if faixa == 'rn' else 170) else 'normal'
    return None

def _fr(v, faixa):
    if faixa != 'adulto' or not 4 <= v <= 80: return None
    return 'alta' if v > 22 else 'normal'

def _sat(v, faixa):
    if not 40 <= v <= 100: return None
    return 'baixa' if v < 92 else 'normal'

def _leuco(v, faixa):
    if v < 100: v *= 1000          # "12,3" = 12.300
    if not 100 <= v <= 300000: return None
    if v < 4000: return 'baixo'
    alto = 12000 if faixa == 'adulto' else 15000
    return 'alto' if (v > alto if faixa == 'adulto' else v >= alto) else 'normal'

REGRAS = [
    (re.compile(r"\b(?:tax|temp\w*|tº|t)\b\.?\s*(?:axilar)?\s*[:=]?\s*(?:de |até |at[eé] )?(3\d[.,]\d|3\d|4[01][.,]?\d?)\b", re.I), _temp),
    (re.compile(r"(?:\bFC\b|frequ[eê]ncia card[ií]aca)\s*(?:de\s+)?[:=\s]*~?\s*(\d{2,3})\b", re.I), lambda v, f: _fc(v, f)),
    (re.compile(r"(?:\bFR\b|frequ[eê]ncia respirat[oó]ria)\s*(?:de\s+)?[:=\s]*~?\s*(\d{1,2})\b", re.I), _fr),
    (re.compile(r"\b(?:sat\w*|spo|sao)[2²₂]?\s*(?:atual\s+)?(?:de\s+)?[:=\s]*~?\s*(\d{2,3})\b", re.I), _sat),
    (re.compile(r"\bleuc\w*\.?\s*[:=;]?\s*(?:de |totais )?(\d{1,3}\.\d{3}|\d{3,6}|\d{1,2}[.,]\d{1,2})\b", re.I), _leuco),
]
URINA = re.compile(r"\bEQU\b|\bEAS\b|\bPU\b|urin|sedimento|nitrito|/ ?[µu]l|/ ?campo|p/c\b|leucocit[uú]ria", re.I)
PA = re.compile(r"\b(\d{2,3})\s*[x/]\s*(\d{2,3})\b")
PAM = re.compile(r"\bPAM\b\s*[:=]?\s*(\d{2,3})\b", re.I)

DATA = re.compile(r"\[D([-+])(\d+)\]")

def _exame_antigo(texto, pos):
    """Exame "atual" é sem data ou de [D-2] a [D+0] (decisão 2). Vale a data mais próxima antes do valor."""
    datas = list(DATA.finditer(texto[max(0, pos - 160):pos]))
    return bool(datas) and datas[-1].group(1) == '-' and int(datas[-1].group(2)) >= 3

def marcar(texto, faixa='adulto'):
    """Devolve o texto com a marca depois de cada valor reconhecido."""
    achados = []                                   # (posição do fim do valor, marca)
    for rx, regra in REGRAS:
        for m in rx.finditer(texto):
            v = _num(m.group(1))
            marca = regra(v, faixa) if v is not None else None
            if regra is _sat and re.search(r"\b(meta|alvo)\b[^.;\n]{0,12}$", texto[max(0, m.start() - 20):m.start()], re.I): marca = None   # meta de saturação não é medida
            if regra is _leuco and URINA.search(texto[max(0, m.start() - 90):m.end() + 14]): marca = None   # leucócitos da urina
            if marca and regra is _leuco and marca != 'normal' and _exame_antigo(texto, m.start()): marca += ', exame antigo'
            if marca: achados.append((m.end(1), marca))
    if faixa == 'adulto':
        for m in PA.finditer(texto):
            a, b = int(m.group(1)), int(m.group(2))
            if 50 <= a <= 260 and 20 <= b <= 160 and a > b:
                achados.append((m.end(2), 'baixa' if a < 90 else 'normal'))
        for m in PAM.finditer(texto):
            v = int(m.group(1))
            if 30 <= v <= 160: achados.append((m.end(1), 'baixa' if v < 65 else 'normal'))
    vistos = set(); saida = texto
    for fim, marca in sorted(achados, reverse=True):
        if fim in vistos: continue
        vistos.add(fim)
        saida = saida[:fim] + ' (' + marca + ')' + saida[fim:]
    return saida

def _testes():
    casos = [
        ('Tax 38,0 FC 100 FR 23', 'adulto', 'Tax 38,0 (febre) FC 100 (normal) FR 23 (alta)'),
        ('T: 37.9, FC: 101', 'adulto', 'T: 37.9 (normal), FC: 101 (alta)'),
        ('PA 85x50 PAM 60 sat 91%', 'adulto', 'PA 85x50 (baixa) PAM 60 (baixa) sat 91 (baixa)%'),
        ('PA 120/80, SpO2 96', 'adulto', 'PA 120/80 (normal), SpO2 96 (normal)'),
        ('Leuco 12.300 // leuc 3900 // Leucócitos: 9,8', 'adulto', 'Leuco 12.300 (alto) // leuc 3900 (baixo) // Leucócitos: 9,8 (normal)'),
        ('Leuco;14050(bast:2%)', 'adulto', 'Leuco;14050 (alto)(bast:2%)'),
        ('FC 95 Tax 35,8', 'lactente', 'FC 95 (baixa) Tax 35,8 (baixa)'),
        ('FC 165', 'rn', 'FC 165 (alta)'), ('FC 165', 'lactente', 'FC 165 (normal)'),
        ('FC 130 FR 30 PA 90x50 leuco 14.000', 'crianca', 'FC 130 FR 30 PA 90x50 leuco 14.000 (normal)'),
        ('leuco 15.000', 'crianca', 'leuco 15.000 (alto)'),
        ('em [D-3] iniciou ATB, leito 12, 3x ao dia', 'adulto', 'em [D-3] iniciou ATB, leito 12, 3x ao dia'),
        ('EQU: nitrito positivo, leucócitos 427,5/µL', 'adulto', 'EQU: nitrito positivo, leucócitos 427,5/µL'),
        ('SpO²: 88% e SpO₂ de 90%, frequência cardíaca de 83 bpm, FR: : 31 mpm', 'adulto', 'SpO²: 88 (baixa)% e SpO₂ de 90 (baixa)%, frequência cardíaca de 83 (normal) bpm, FR: : 31 (alta) mpm'),
        ('Labs [D-5]: Hb 11,4 / Leuco 21840 / PCR 61', 'adulto', 'Labs [D-5]: Hb 11,4 / Leuco 21840 (alto, exame antigo) / PCR 61'),
        ('[D-6]: Hb 15 Leuco 12230 Plaq 239.000 [D-1]: HB 16,2 Leuco 16310', 'adulto', '[D-6]: Hb 15 Leuco 12230 (alto, exame antigo) Plaq 239.000 [D-1]: HB 16,2 Leuco 16310 (alto)'),
        ('Meta SpO2: 88-90%, sat atual 93% em CN', 'adulto', 'Meta SpO2: 88-90%, sat atual 93 (normal)% em CN'),
        ('FiO2 40% PEEP 8', 'adulto', 'FiO2 40% PEEP 8'),
    ]
    falhas = 0
    for texto, faixa, esperado in casos:
        r = marcar(texto, faixa)
        if r != esperado: falhas += 1; print('FALHOU', faixa, repr(texto), '\n   veio    ', repr(r), '\n   esperado', repr(esperado))
    print(f'{len(casos) - falhas} de {len(casos)} testes passaram')
    return falhas

if __name__ == '__main__':
    raise SystemExit(1 if _testes() else 0)
