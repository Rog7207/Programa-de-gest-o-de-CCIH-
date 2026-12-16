#!/usr/bin/env python3
"""Triagem global de IRAS — o GRAFO: do banco até "vai ao 9B, por este fluxograma" (16/12/2026).

Passos, por internação e por dia:
  1. Pré-exclusão (determinística): o dia só é analisado se a internação já tem 3 dias (D3 em diante,
     contando da chegada), ou há cirurgia nos últimos 30 dias, ou alta de outra internação nos 3 dias
     antes da chegada. Fora disso: sem suspeita.
  2. Pré-inclusão: cultura positiva colhida em dia elegível vai DIRETO ao 9B, pelo fluxograma do
     material (hemocultura → IPCS, urocultura → ITU, secreção traqueal → respiratória, ferida → ISC).
  3. Sinais determinísticos: sinais vitais do sistema (2411) pelos mesmos limites das marcas;
     antibiótico novo pela prescrição (profilaxia cirúrgica fora); VM pelo checklist; cirurgia.
  4. BERT: evoluções do dia, anonimizadas e cortadas como no treino; uma resposta por pergunta.
  5. Interpretação: os sinais de D-1 a D+1 somam. Três regras de passagem, para comparar:
       'um'         qualquer sinal de infecção;
       'dois'       dois sinais diferentes (ou cultura, antibiótico novo, suspeita escrita);
       'especifico' sinal do sítio + sinal sistêmico do MESMO fluxograma (ou cultura, antibiótico
                    novo, suspeita escrita; ISC: um sinal local com cirurgia recente basta).
     Presente na admissão: foco de infecção escrito em D1–D2 (pneumonia, ITU, pele/ferida…). A suspeita
     escrita desse mesmo foco, depois, NÃO abre caso sozinha (é a infecção da chegada sendo repetida
     na lista de problemas); antibiótico novo, cultura ou sítio + sistêmico continuam abrindo, com a
     etiqueta "foco presente na admissão" para o 9B.
     O fluxograma sai do sítio dos sinais; suspeita escrita e antibiótico novo usam o foco dito no
     trecho ("pneumonia", "ITU"…) e, sem foco, os sinais de sítio da janela; se nada, 'indefinido'.

As funções de decisão são puras (testes: python3 bert/grafo.py). O que lê o banco e roda o modelo
fica em bert/rodar_grafo.py. Nada sai deste computador.
"""
import re
from datetime import date, timedelta

ATE_DIA = 3; CIRURGIA_DIAS = 30; READMISSAO_DIAS = 3; JANELA = 1

SISTEMICOS = ['febre', 'hipotermia', 'hipotensao', 'leuco', 'leuco_ped', 'calafrio', 'consciencia', 'apneia', 'fc_lactente']
CONTEXTO = ['vm', 'svd', 'cvc', 'outra_causa', 'taquicardia']         # não abrem suspeita sozinhos
FLUXOS = {
    'respiratoria': {'sitio': ['secrecao_resp', 'imagem_torax', 'ausculta', 'troca_gasosa', 'dispneia', 'desconforto_ped'],
                     'cultura': r'traqueal|escarro|pleural|lavado|bronc', 'foco': r'pneumon|\bpnm\b|\bpav\b|\bbcp\b|broncopneum|traqueobronq|pulmonar|respirat'},
    'itu': {'sitio': ['urinario'], 'cultura': r'urocultura|urina', 'foco': r'\bitu\b|urin[aá]ri|pielonef|cistite|urosseps|urossep'},
    'ipcs': {'sitio': ['insercao_cateter'], 'cultura': r'hemocultura|ponta de cateter|sangue', 'foco': r'cateter|\bipcs\b|bacteremi|corrente sangu|endocardit'},
    'isc': {'sitio': ['ferida_purulenta', 'ferida_flogose', 'deiscencia', 'abscesso'], 'cultura': r'ferida|partes moles|fragmento|tecido|abscess',
            'foco': r'ferida|\bisc\b|s[ií]tio cir|deisc|\bfo\b|incis|mediastinit|abscess|cole[cç][aã]o'},
}
FORA_CULTURA = re.compile(r'swab de vigil|leite materno|sgb|swab (nasal|retal|vaginal)', re.I)
SEM_ACENTO = str.maketrans('áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ', 'aaaaeeiooouc' + 'AAAAEEIOOOUC')

def dia(s):
    try: return date.fromisoformat(str(s or '')[:10])
    except ValueError: return None

def elegivel(d, chegada, cirurgias=(), alta_anterior=None):
    """Passo 1. Devolve (True/False, motivo). `cirurgias` são datas; `alta_anterior` a alta de outra internação."""
    n = (d - chegada).days + 1
    if n >= ATE_DIA: return True, f'D{n} da internação'
    for c in cirurgias:
        if 0 <= (d - c).days <= CIRURGIA_DIAS: return True, f'D{n}, mas cirurgia {(d - c).days} d antes'
    if alta_anterior and 0 <= (chegada - alta_anterior).days <= READMISSAO_DIAS: return True, f'D{n}, mas reinternação (alta {(chegada - alta_anterior).days} d antes)'
    return False, f'D{n}: antes de D{ATE_DIA}, sem cirurgia nem reinternação'

def fluxo_da_cultura(material):
    m = str(material or '').lower()
    if FORA_CULTURA.search(m): return None
    for f, d in FLUXOS.items():
        if re.search(d['cultura'], m): return f
    return 'indefinido'

def foco_do_texto(trecho):
    """Qual infecção o trecho nomeia (para a suspeita escrita e o antibiótico novo)."""
    t = str(trecho or '').lower()
    achados = [f for f, d in FLUXOS.items() if re.search(d['foco'], t) or re.search(d['foco'], t.translate(SEM_ACENTO))]
    return achados

def sinais_vitais(medida, faixa='adulto'):
    """Passo 3: uma medida do 2411 → sinais, com os limites das marcas (marcas.py)."""
    from marcas import _temp, _fc, _fr, _sat
    def num(k):
        try: return float(str(medida.get(k) or '').replace(',', '.'))
        except ValueError: return None
    s = {}
    t, fc, fr, sat, pas, pam = (num(k) for k in ('Temp', 'FC', 'FR', 'SatO2', 'PAS', 'PAM'))
    if t is not None and 30 <= t <= 43:
        m = _temp(t, faixa)
        if m == 'febre': s['febre'] = f'Tax {t}'
        elif m == 'baixa': s['hipotermia'] = f'Tax {t}'
    if fc is not None and _fc(fc, faixa) in ('alta', 'baixa'):
        s['taquicardia' if faixa == 'adulto' else 'fc_lactente'] = f'FC {fc:.0f}'
    if fr is not None and _fr(fr, faixa) == 'alta': s['dispneia'] = f'FR {fr:.0f}'
    if sat is not None and _sat(sat, faixa) == 'baixa': s['troca_gasosa'] = f'Sat {sat:.0f}'
    if faixa == 'adulto' and ((pas is not None and 40 <= pas < 90) or (pam is not None and 20 <= pam < 65)):
        s['hipotensao'] = f'PAS {pas:.0f}' if pas is not None and pas < 90 else f'PAM {pam:.0f}'
    return s

def decidir(dias, culturas=(), cirurgias=(), regra='especifico', admissao=()):
    """Passo 5. `dias`: {date: {sinal: [(fonte, evidência)]}} só dos dias elegíveis.
    `culturas`: [(date, material, germe)] positivas em dia elegível. Devolve os encaminhamentos
    [{dia, fluxo, motivo, sinais}] — um por dia e fluxograma (rodar_grafo junta dias seguidos em episódios)."""
    saida = []
    def manda(d, fluxo, motivo, sinais):
        if fluxo in admissao and motivo == 'suspeita escrita': return
        saida.append({'dia': d, 'fluxo': fluxo, 'motivo': motivo + (' (foco presente na admissão)' if fluxo in admissao else ''), 'sinais': sorted(sinais)})
    for d, material, germe in culturas:
        f = fluxo_da_cultura(material)
        if f: manda(d, f, f'cultura positiva ({material}: {germe})', ['cultura'])
    for d in sorted(dias):
        jan = {}                                                    # sinais de D-1..D+1
        for k in range(-JANELA, JANELA + 1):
            for s, ev in dias.get(d + timedelta(days=k), {}).items(): jan.setdefault(s, []).extend(ev)
        hoje = dias[d]; infec = [s for s in jan if s not in CONTEXTO]
        sist = [s for s in jan if s in SISTEMICOS]
        cir = any(0 <= (d - c).days <= 90 for c in cirurgias)
        por_fluxo = {f: [s for s in FLUXOS[f]['sitio'] if s in jan] for f in FLUXOS}
        if not cir: por_fluxo['isc'] = []                           # sinal de ferida sem cirurgia não é ISC
        def focos(s):                                               # fluxos nomeados nos trechos de hoje; senão, os sítios da janela
            nomes = {f for _, ev in hoje.get(s, []) for f in foco_do_texto(ev)}
            if not cir: nomes.discard('isc')
            return sorted(nomes) or [f for f in FLUXOS if por_fluxo[f]] or ['indefinido']
        for s, rotulo in (('dx_infeccao', 'suspeita escrita'), ('atb_novo', 'antibiótico novo')):
            if s in hoje:
                for f in focos(s): manda(d, f, rotulo, infec)
        if not any(s in hoje for s in infec if s not in ('dx_infeccao', 'atb_novo')): continue      # o dia precisa trazer algum sinal próprio
        if regra == 'um':
            for f in [f for f in FLUXOS if por_fluxo[f]] or (['indefinido'] if sist else []): manda(d, f, 'um sinal', infec)
        elif regra == 'dois':
            if len([s for s in infec if s not in ('dx_infeccao', 'atb_novo')]) >= 2:
                for f in [f for f in FLUXOS if por_fluxo[f]] or ['indefinido']: manda(d, f, 'dois sinais', infec)
        else:
            for f in FLUXOS:
                if not por_fluxo[f]: continue
                if f == 'isc': manda(d, f, 'sinal local com cirurgia recente', por_fluxo[f] + sist)
                elif f == 'ipcs': manda(d, f, 'sinal no local do cateter', por_fluxo[f] + sist)
                elif sist: manda(d, f, 'sítio + sistêmico', por_fluxo[f] + sist)
    vistos = set(); unico = []
    for e in saida:                                                 # um por dia e fluxo; o primeiro motivo vale
        if (e['dia'], e['fluxo']) not in vistos: vistos.add((e['dia'], e['fluxo'])); unico.append(e)
    return unico

def episodios(encaminhamentos, folga=2):
    """Junta dias seguidos (até `folga` dias de intervalo) do mesmo fluxograma num episódio."""
    eps = []
    for e in sorted(encaminhamentos, key=lambda e: (e['fluxo'], e['dia'])):
        u = eps[-1] if eps else None
        if u and u['fluxo'] == e['fluxo'] and (e['dia'] - u['fim']).days <= folga:
            u['fim'] = e['dia']; u['sinais'] = sorted(set(u['sinais']) | set(e['sinais'])); u['motivos'] = sorted(set(u['motivos']) | {e['motivo']})
        else: eps.append({'fluxo': e['fluxo'], 'inicio': e['dia'], 'fim': e['dia'], 'sinais': list(e['sinais']), 'motivos': [e['motivo']]})
    return sorted(eps, key=lambda e: e['inicio'])

def _testes():
    D = date(2026, 12, 1); d = lambda n: D + timedelta(days=n); ev = lambda t='': [('bert', t)]
    assert elegivel(d(1), D)[0] is False and elegivel(d(2), D)[0] is True
    assert elegivel(d(0), D, cirurgias=[d(-10)])[0] and not elegivel(d(0), D, cirurgias=[d(-40)])[0]
    assert elegivel(d(0), D, alta_anterior=d(-2))[0] and not elegivel(d(0), D, alta_anterior=d(-9))[0]
    assert fluxo_da_cultura('Hemocultura') == 'ipcs' and fluxo_da_cultura('Urocultura') == 'itu' and fluxo_da_cultura('Swab de vigilância') is None
    assert fluxo_da_cultura('Secreção traqueal') == 'respiratoria' and fluxo_da_cultura('Líquido ascítico') == 'indefinido'
    assert foco_do_texto('Inicio tazocin por PAV') == ['respiratoria'] and foco_do_texto('ITU complicada') == ['itu'] and foco_do_texto('sepse') == []
    assert sinais_vitais({'Temp': '38.4', 'FC': '118', 'PAS': '84', 'SatO2': '97'}) == {'febre': 'Tax 38.4', 'taquicardia': 'FC 118', 'hipotensao': 'PAS 84'}
    assert sinais_vitais({'Temp': '36,5', 'FC': '80', 'PAS': '120', 'FR': '18'}) == {}
    f = lambda dias, **k: [(e['dia'], e['fluxo']) for e in decidir(dias, **k)]
    # febre sozinha: 'um' manda sem fluxo definido; 'dois' e 'especifico' não
    so_febre = {d(3): {'febre': [('vitais', 'Tax 38.5')]}}
    assert f(so_febre, regra='um') == [(d(3), 'indefinido')] and f(so_febre, regra='dois') == [] and f(so_febre) == []
    # febre num dia e secreção no seguinte somam (janela)
    soma = {d(3): {'febre': ev()}, d(4): {'secrecao_resp': ev()}}
    assert f(soma) == [(d(3), 'respiratoria'), (d(4), 'respiratoria')]
    assert f({d(3): {'febre': ev()}, d(6): {'secrecao_resp': ev()}}) == []            # longe demais: não somam
    # contexto (VM, sonda, taquicardia) não abre suspeita
    assert f({d(3): {'vm': ev(), 'svd': ev(), 'taquicardia': ev()}}, regra='um') == []
    # ferida só é ISC com cirurgia
    fer = {d(3): {'ferida_purulenta': ev()}}
    assert f(fer) == [] and f(fer, cirurgias=[d(-5)]) == [(d(3), 'isc')]
    # suspeita escrita: foco do trecho; sem foco, sítio da janela; sem nada, indefinido
    assert f({d(3): {'dx_infeccao': ev('HD: pneumonia nosocomial')}}) == [(d(3), 'respiratoria')]
    assert f({d(3): {'dx_infeccao': ev('sepse?'), 'urinario': ev()}}) == [(d(3), 'itu')]
    assert f({d(3): {'atb_novo': [('prescrição', 'Meropenem')]}}) == [(d(3), 'indefinido')]
    # foco já presente na admissão: a suspeita escrita não abre; antibiótico novo abre, com a etiqueta
    pn = {d(3): {'dx_infeccao': ev('pneumonia comunitária')}}
    assert f(pn, admissao=['respiratoria']) == [] and f(pn, admissao=['itu']) == [(d(3), 'respiratoria')]
    assert decidir({d(5): {'atb_novo': ev('escalono para meropenem por piora da pneumonia')}}, admissao=['respiratoria'])[0]['motivo'] == 'antibiótico novo (foco presente na admissão)'
    # cultura positiva vai direto, em qualquer regra
    assert f({}, culturas=[(d(4), 'Hemocultura', 'E. coli')], regra='dois') == [(d(4), 'ipcs')]
    e = episodios(decidir({d(3): {'febre': ev(), 'secrecao_resp': ev()}, d(4): {'febre': ev(), 'ausculta': ev()}, d(9): {'febre': ev(), 'ausculta': ev()}}))
    assert [(x['inicio'], x['fim']) for x in e] == [(d(3), d(4)), (d(9), d(9))]
    print('grafo: testes ok')

if __name__ == '__main__': _testes()
