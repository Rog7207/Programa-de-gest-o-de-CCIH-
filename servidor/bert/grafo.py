#!/usr/bin/env python3
"""Triagem global de IRAS — o GRAFO: do banco até "vai ao 9B, por este fluxograma" (16/12/2026).

Passos, por internação e por dia:
  1. Pré-exclusão (determinística): o dia só é analisado depois do 3º dia da internação (D4 em diante,
     contando da chegada — até D3 é presente na admissão, como na regra das culturas), ou se há
     cirurgia nos últimos 30 dias (90 se com prótese/implante), ou alta de outra internação nos 3 dias
     antes da chegada. Fora disso: sem suspeita. (Prazos: decisão da CCIH, 16/12/2026.)
     Antes de D3, a cirurgia recente libera SÓ o fluxograma de ISC (decisão da CCIH, 16/12/2026).
  2. Pré-inclusão: cultura positiva colhida em dia elegível vai DIRETO ao 9B, pelo fluxograma do
     material (hemocultura → IPCS, urocultura → ITU, secreção traqueal → respiratória, ferida → ISC).
     Não vão: cultura de vigilância (swab, rastreio, pesquisa de SGB), leite, água e controle
     ambiental; e o provável contaminante — germe comum de pele (SCN, Bacillus, Corynebacterium,
     Cutibacterium, Micrococcus, Aerococcus, S. viridans) em hemocultura de amostra única (sem outra
     hemocultura com o mesmo germe no mesmo dia ou no seguinte). Em recém-nascido o contaminante
     segue ao 9B (critério do manual de neonatologia: a CCIH decide).
  3. Sinais determinísticos: sinais vitais do sistema (2411) pelos mesmos limites das marcas;
     antibiótico novo pela prescrição (profilaxia cirúrgica fora); VM pelo checklist; cirurgia.
  4. BERT: evoluções do dia, anonimizadas e cortadas como no treino; uma resposta por pergunta.
  5. Interpretação: os sinais de D-1 a D+1 somam. Três regras de passagem, para comparar:
       'um'         qualquer sinal de infecção;
       'dois'       dois sinais diferentes (ou cultura, antibiótico novo, suspeita escrita);
       'especifico' sinal do sítio + sinal sistêmico do MESMO fluxograma (ou cultura, antibiótico
                    novo, suspeita escrita; ISC: um sinal local com cirurgia recente basta).
     Presente na admissão: a infecção que motivou a internação, escrita em qualquer dia ("D5 de
     internação por pneumonia", "motivo de internação: ITU") ou como suspeita em D1–D3. Enquanto durar
     o prazo desse foco (JANELA_ADMISSAO dias da chegada), suspeita escrita, antibiótico novo e sinais
     do MESMO fluxograma são descartados; só cultura positiva continua indo ao 9B, com a etiqueta.
     Depois do prazo o foco volta a abrir caso, com a etiqueta "foco presente na admissão".
     Vale também para a pneumonia da chegada que piora e vai para o ventilador: dentro do prazo não é
     caso novo (não se abre PAV). Motivo com interrogação ("PNM?") é hipótese e não descarta.
     O fluxograma sai do sítio dos sinais; suspeita escrita e antibiótico novo usam o foco dito no
     trecho ("pneumonia", "ITU"…) e, sem foco, os sinais de sítio da janela; se nada, 'indefinido'.

As funções de decisão são puras (testes: python3 bert/grafo.py). O que lê o banco e roda o modelo
fica em bert/rodar_grafo.py. Nada sai deste computador.
"""
import re
from datetime import date, timedelta

ATE_DIA = 3; CIRURGIA_DIAS = 30; CIRURGIA_IMPLANTE_DIAS = 90; READMISSAO_DIAS = 3; JANELA = 1
JANELA_ADMISSAO = 14            # dias, da chegada, em que o foco da internação não abre caso de novo (decisão da CCIH, 16/12/2026)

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
FORA_CULTURA = re.compile(r'swab|vigil[aâ]ncia|rastreio|sgb|grupo b|leite|lact[aá]rio|[aá]gua|dialisato|osmose', re.I)     # vigilância, leite, água
SCN = re.compile(r'coagulase.?negativ|\bscn\b|epidermidis|haemolyticus|hominis|capitis|warneri|simulans', re.I)
OUTROS_CONTAMINANTES = re.compile(r'bacillus|corynebacter|cutibacter|propionibacter|micrococcus|aerococcus|viridans', re.I)

def contaminante_comum(germe):
    g = str(germe or '')
    if re.search(r'aureus|lugdunensis|saprophyticus|anthracis|diphtheriae', g, re.I): return False
    return bool(SCN.search(g) or OUTROS_CONTAMINANTES.search(g))

def triar_culturas(culturas, faixa='adulto'):
    """Passo 2. `culturas`: [(date, material, germe)] positivas do paciente (todas, para achar a 2ª amostra).
    Devolve (passam, ficam) — ficam = [(date, material, germe, motivo)]."""
    passam, ficam = [], []
    for d, material, germe in culturas:
        if FORA_CULTURA.search(str(material or '')) or re.search(r'coliforme', str(germe or ''), re.I):
            ficam.append((d, material, germe, 'cultura de vigilância / leite / ambiental')); continue
        if re.search(r'hemocultura|sangue', str(material or ''), re.I) and contaminante_comum(germe) and faixa != 'rn':
            g = str(germe or '').strip().lower()
            pares = [1 for d2, m2, g2 in culturas if re.search(r'hemocultura|sangue', str(m2 or ''), re.I) and str(g2 or '').strip().lower() == g and abs((d2 - d).days) <= 1]
            if len(pares) < 2: ficam.append((d, material, germe, 'provável contaminante (amostra única)')); continue
        passam.append((d, material, germe))
    return passam, ficam
SEM_ACENTO = str.maketrans('áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ', 'aaaaeeiooouc' + 'AAAAEEIOOOUC')

def dia(s):
    try: return date.fromisoformat(str(s or '')[:10])
    except ValueError: return None

def elegivel(d, chegada, cirurgias=(), alta_anterior=None):
    """Passo 1. Devolve (True/False, motivo, só_isc). `cirurgias`: [(data, com_implante)]; `alta_anterior` a alta
    de outra internação. só_isc: o dia só está aberto pela cirurgia recente — vale apenas o fluxograma de ISC."""
    n = (d - chegada).days + 1
    if n > ATE_DIA: return True, f'D{n} da internação', False
    if alta_anterior and 0 <= (chegada - alta_anterior).days <= READMISSAO_DIAS: return True, f'D{n}, mas reinternação (alta {(chegada - alta_anterior).days} d antes)', False
    if cirurgia_na_janela(d, cirurgias): return True, f'D{n}, mas cirurgia na janela de ISC (só ISC)', True
    return False, f'D{n}: até D{ATE_DIA}, sem cirurgia nem reinternação', False

def cirurgia_na_janela(d, cirurgias):
    """Há cirurgia até 30 dias antes de d (90 se com prótese/implante)?"""
    return any(0 <= (d - c).days <= (CIRURGIA_IMPLANTE_DIAS if imp else CIRURGIA_DIAS) for c, imp in cirurgias)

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

INTERNACAO_POR = re.compile(r"(?:motivo d[ae] (?:interna[cç][aã]o|admiss[aã]o|baixa|vinda)|causa d[ae] interna[cç][aã]o|d\d{1,2} (?:de )?(?:interna[cç][aã]o|dih) (?:por|com)"
                            r"|interna(?:[cç][aã]o|d[oa]|ndo|) (?:hospitalar )?(?:por|com|devido a|para tratamento de)|admitid[oa] (?:por|com)|admiss[aã]o (?:por|com)"
                            r"|baix(?:a|ou) (?:por|com)|deu entrada (?:por|com)|veio (?:por|com|para tratamento de))\W{0,6}(.{0,90})", re.I)
FOCO_ADMISSAO = {'respiratoria': r'pneumon|\bpnm\b|\bbcp\b|\bpac\b|broncopneum|traqueobronq|bronquiolit',
                 'itu': r'\bitu\b|infec\w+ (?:do trato )?urin|pielonef|cistite|urosseps',
                 'pele': r'celulite|erisipela|p[eé] diab[eé]tico infect|infec\w+ de pele|abscesso cut'}       # 'pele' ainda não tem fluxograma: só informa

def foco_de_internacao(trecho):
    """Infecção escrita como MOTIVO da internação ("D5 de internação por pneumonia", "motivo de internação: ITU")."""
    achados = set()
    for t in (str(trecho or ''), str(trecho or '').translate(SEM_ACENTO)):
        for m in INTERNACAO_POR.finditer(t):
            alvo = re.split(r'\b(?:evolu|complic|apresent|desenvolv|no momento|agora)', m.group(1), flags=re.I)[0]      # o que vem depois já não é o motivo
            achados |= {f for f, r in FOCO_ADMISSAO.items() if re.search(r'(?:' + r + r')(?![^,/+]{0,25}\?)', alvo, re.I)}      # "PNM?" é hipótese, não motivo afirmado: o caso segue ao fluxograma
    return sorted(achados)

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

def decidir(dias, culturas=(), cirurgias=(), regra='especifico', admissao=None, so_isc=()):
    """Passo 5. `dias`: {date: {sinal: [(fonte, evidência)]}} só dos dias elegíveis.
    `culturas`: [(date, material, germe)] positivas em dia elegível. Devolve os encaminhamentos
    [{dia, fluxo, motivo, sinais}] — um por dia e fluxograma (rodar_grafo junta dias seguidos em episódios)."""
    saida = []
    admissao = admissao or {}                                       # {fluxo: último dia do prazo do foco da internação}
    def manda(d, fluxo, motivo, sinais):
        if d in so_isc and fluxo != 'isc': return                   # dia aberto só pela cirurgia: só ISC
        if fluxo in admissao and d <= admissao[fluxo] and not motivo.startswith('cultura'): return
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
        cir = cirurgia_na_janela(d, cirurgias)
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
    assert elegivel(d(2), D)[0] is False and elegivel(d(3), D)[::2] == (True, False)               # D3 ainda é admissão; D4 entra
    assert elegivel(d(0), D, cirurgias=[(d(-10), False)])[::2] == (True, True) and not elegivel(d(0), D, cirurgias=[(d(-40), False)])[0]
    assert elegivel(d(0), D, cirurgias=[(d(-40), True)])[::2] == (True, True) and not elegivel(d(0), D, cirurgias=[(d(-95), True)])[0]      # prótese: 90 dias
    assert elegivel(d(4), D, cirurgias=[(d(-10), False)])[::2] == (True, False)                    # de D4 em diante vale tudo
    assert elegivel(d(0), D, alta_anterior=d(-2))[::2] == (True, False) and not elegivel(d(0), D, alta_anterior=d(-9))[0]
    # dia aberto só pela cirurgia: febre + secreção não abrem respiratório; ferida abre ISC
    pos = {d(1): {'febre': ev(), 'secrecao_resp': ev(), 'ferida_purulenta': ev()}}
    assert [(e['dia'], e['fluxo']) for e in decidir(pos, cirurgias=[(d(0), False)], so_isc={d(1)})] == [(d(1), 'isc')]
    # culturas: vigilância e contaminante de amostra única ficam; contaminante em duas amostras passa; em RN passa
    H = 'Hemocultura'; scn = 'Staphylococcus coagulase-negativo'
    assert triar_culturas([(d(4), 'Swab de vigilância', 'KPC'), (d(4), 'Swab vaginal (pesquisa de SGB)', 'S. agalactiae'), (d(4), 'Leite materno', 'x')])[0] == []
    assert triar_culturas([(d(4), H, scn)])[1][0][3].startswith('provável contaminante') and triar_culturas([(d(4), H, 'Bacillus spp')])[0] == []
    assert len(triar_culturas([(d(4), H, scn), (d(5), H, scn)])[0]) == 2 and len(triar_culturas([(d(4), H, scn), (d(7), H, scn)])[0]) == 0
    assert len(triar_culturas([(d(4), H, scn)], 'rn')[0]) == 1 and len(triar_culturas([(d(4), H, 'Staphylococcus aureus')])[0]) == 1
    assert len(triar_culturas([(d(4), 'Urocultura', scn)])[0]) == 1
    assert fluxo_da_cultura('Hemocultura') == 'ipcs' and fluxo_da_cultura('Urocultura') == 'itu' and fluxo_da_cultura('Swab de vigilância') is None and fluxo_da_cultura('Swab vaginal (pesquisa de SGB)') is None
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
    assert f(fer) == [] and f(fer, cirurgias=[(d(-5), False)]) == [(d(3), 'isc')] and f(fer, cirurgias=[(d(-50), False)]) == [] and f(fer, cirurgias=[(d(-50), True)]) == [(d(3), 'isc')]
    # suspeita escrita: foco do trecho; sem foco, sítio da janela; sem nada, indefinido
    assert f({d(3): {'dx_infeccao': ev('HD: pneumonia nosocomial')}}) == [(d(3), 'respiratoria')]
    assert f({d(3): {'dx_infeccao': ev('sepse?'), 'urinario': ev()}}) == [(d(3), 'itu')]
    assert f({d(3): {'atb_novo': [('prescrição', 'Meropenem')]}}) == [(d(3), 'indefinido')]
    # foco da internação: dentro do prazo só a cultura passa; depois do prazo abre com a etiqueta
    assert foco_de_internacao('D5 de internação por pneumonia comunitária') == ['respiratoria'] and foco_de_internacao('Motivo de internação - ITU complicada') == ['itu']
    assert foco_de_internacao('internado por AVC; evoluiu com pneumonia') == [] and foco_de_internacao('interna para tratamento de pielonefrite') == ['itu']
    assert foco_de_internacao('Motivo de internação: Asma exacerbada PNM?') == [] and foco_de_internacao('Motivo de internação: PNM, asma?') == ['respiratoria']
    pn = {d(3): {'dx_infeccao': ev('pneumonia'), 'atb_novo': ev('escalono por piora da pneumonia')}}
    assert f(pn, admissao={'respiratoria': d(13)}) == [] and f(pn, admissao={'itu': d(13)}) == [(d(3), 'respiratoria')]
    assert f(pn, admissao={'respiratoria': d(13)}, culturas=[(d(3), 'Secreção traqueal', 'Klebsiella')]) == [(d(3), 'respiratoria')]
    assert decidir({d(20): {'dx_infeccao': ev('nova pneumonia')}}, admissao={'respiratoria': d(13)})[0]['motivo'] == 'suspeita escrita (foco presente na admissão)'
    # cultura positiva vai direto, em qualquer regra
    assert f({}, culturas=[(d(4), 'Hemocultura', 'E. coli')], regra='dois') == [(d(4), 'ipcs')]
    e = episodios(decidir({d(3): {'febre': ev(), 'secrecao_resp': ev()}, d(4): {'febre': ev(), 'ausculta': ev()}, d(9): {'febre': ev(), 'ausculta': ev()}}))
    assert [(x['inicio'], x['fim']) for x in e] == [(d(3), d(4)), (d(9), d(9))]
    print('grafo: testes ok')

if __name__ == '__main__': _testes()
