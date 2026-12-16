#!/usr/bin/env python3
"""Triagem global de IRAS — roda o grafo (bert/grafo.py) em internações inteiras do banco local.

Escolhe as internações com registro de IRAS no período (a referência da CCIH) e uma amostra ao
acaso das demais; monta os sinais de cada dia (sinais vitais, prescrição, checklist, culturas, BERT
nas evoluções anonimizadas), aplica as três regras de passagem e compara com o que a CCIH registrou.

Saídas em dados/bert/grafo/ (fora do git; nada sai deste computador):
  casos.md       o caminho de cada caso pelo grafo, para leitura (trechos anonimizados)
  resumo.json    captura da referência e carga para o 9B, por regra
  chave-local.jsonl   código do caso -> prontuário/atendimento (NUNCA sai daqui)

Uso: python bert/rodar_grafo.py [--modelo biobertpt-v2] [--modelo2 nome] [--amostra 40] [--casos 20] [--de 2026-11-10] [--ate 2026-12-12]
"""
import argparse, collections, hashlib, json, os, random, re, sqlite3, subprocess, sys
from datetime import date, timedelta
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
import grafo as G
_argv = sys.argv; sys.argv = _argv[:1]
import preparar_frases as F
sys.argv = _argv
DADOS = os.path.join(AQUI, '..', 'dados'); SAIDA = os.path.join(DADOS, 'bert', 'grafo')
PED = {'leuco_ped', 'apneia', 'desconforto_ped', 'hipotermia', 'fc_lactente'}
PROFILAXIA = re.compile(r'cefazolin|cefurox|cefoxitin', re.I)
pront = lambda p: str(p or '').strip().lstrip('0')

def fluxo_da_topografia(t):
    t = str(t or '').lower()
    if re.search(r'isc|s[ií]tio cir', t): return 'isc'
    if re.search(r'ipcs|corrente', t): return 'ipcs'
    if re.search(r'pneumon|pav|pulmon|traqueo', t): return 'respiratoria'
    if 'itu' in t: return 'itu'
    return 'outro'

def cortar(texto):
    """Blocos médios (como no treino) + os pedaços curtos que nenhum bloco cobriu."""
    medios = F.trechos_medios(texto)
    return medios + [c for c in F.trechos(texto) if not any(c in m for m in medios)]

class Bert:
    def __init__(self, nome):
        import torch, treinar as T
        from transformers import AutoModelForSequenceClassification, AutoTokenizer
        self.T, self.torch, self.nome = T, torch, nome; pasta = os.path.join(T.DADOS, 'modelos', nome)
        self.tok = AutoTokenizer.from_pretrained(pasta); self.modelo = AutoModelForSequenceClassification.from_pretrained(pasta).to('cuda').eval()
        self.arq = os.path.join(SAIDA, f'cache-{nome}.json'); self.cache = json.load(open(self.arq)) if os.path.exists(self.arq) else {}
    def responder(self, trechos):
        """{trecho: {pergunta: prob}} para todas as perguntas; guarda em disco."""
        T, torch = self.T, self.torch; h = lambda t: hashlib.sha1(t.encode()).hexdigest()
        falta = [t for t in dict.fromkeys(trechos) if h(t) not in self.cache]
        P = [(q['pergunta'], T.marcar(t, T.FAIXA.get(q['id'], 'adulto')), t, q['id']) for t in falta for q in T.PERGUNTAS]
        LOTE = 16                                                   # pequeno: a placa pode estar dividida com um treino
        with torch.no_grad():
            for i in range(0, len(P), LOTE):
                b = self.tok([x[0] for x in P[i:i + LOTE]], [x[1] for x in P[i:i + LOTE]], truncation='only_second', max_length=T.MAXIMO, padding=True, return_tensors='pt').to('cuda')
                with torch.autocast('cuda', dtype=torch.float16): probs = torch.softmax(self.modelo(**b).logits.float(), -1)[:, 1].tolist()
                for (_, _, t, q), p in zip(P[i:i + LOTE], probs): self.cache.setdefault(h(t), {})[q] = round(p, 3)
                if i % (LOTE * 1300) == 0 and i:                    # 1300 lotes = 800 trechos inteiros (26 perguntas cada)
                    json.dump(self.cache, open(self.arq, 'w')); print(f'   {self.nome}: {i}/{len(P)} pares', flush=True)
        if falta: json.dump(self.cache, open(self.arq, 'w'))
        return {t: self.cache[h(t)] for t in trechos}

def main():
    a = argparse.ArgumentParser(); a.add_argument('--modelo', default='biobertpt-v2'); a.add_argument('--modelo2', default='')
    a.add_argument('--amostra', type=int, default=40); a.add_argument('--casos', type=int, default=20)
    a.add_argument('--de', default='2026-11-10'); a.add_argument('--ate', default='2026-12-12'); a.add_argument('--corte', type=float, default=0.5)
    a.add_argument('--admissao', action='store_true', help='aplica o foco presente na admissão'); a = a.parse_args()
    DE, ATE = date.fromisoformat(a.de), date.fromisoformat(a.ate); os.makedirs(SAIDA, exist_ok=True)
    con = sqlite3.connect('file:' + os.path.join(DADOS, 'ccih.sqlite') + '?mode=ro', uri=True); con.row_factory = sqlite3.Row
    comuns, nomes, nome_de, atd, clinico = F.carregar(con); R = (comuns, nomes, clinico)
    por = lambda sql: (lambda d: [d[pront(r['Prontuario'])].append(dict(r)) for r in con.execute(sql)] and d)(collections.defaultdict(list))
    inter = por('select * from pacientes__internacoes'); cirs = por('select Prontuario, DataCirurgia, Procedimento, ProcedimentoNHSN, PotencialContaminacao from cirurgias__cirurgias')
    lista = [x for L in cirs.values() for x in L]                 # prótese/implante e "não é cirurgia" pela regra do aplicativo
    for x, cat in zip(lista, json.loads(subprocess.run(['node', os.path.join(AQUI, 'implante.js')], input=json.dumps(lista), capture_output=True, text=True, check=True).stdout)): x['cat'] = cat
    nasc = {pront(r[0]): G.dia(r[1]) for r in con.execute('select Prontuario, DataNascimento from pacientes__pacientes')}
    iras = por(f"select * from iras__casos where DataInfeccao between '{a.de}' and '{a.ate}'")
    # ---- internações do período: com referência da CCIH + amostra ao acaso ----
    todas = []
    for p, L in inter.items():
        for i in L:
            ini, fim = G.dia(i['DataInternacao']), G.dia(i['DataAlta']) or ATE
            if not p or not ini or ini < date(2026, 1, 1) or fim < DE or ini > ATE: continue
            todas.append((p, i, ini, fim))
    tem_ref = lambda p, ini, fim: [c for c in iras.get(p, []) if ini <= G.dia(c['DataInfeccao']) <= fim + timedelta(days=3)]
    com_ref = [t for t in todas if tem_ref(t[0], t[2], t[3])]
    resto = [t for t in todas if not tem_ref(t[0], t[2], t[3])]       # a amostra é de TODAS; as que a pré-exclusão tira aparecem na conta
    random.Random(1612).shuffle(resto); escolhidas = com_ref + resto[:a.amostra]
    print(f'internações no período: {len(todas)} | com registro de IRAS: {len(com_ref)} | amostra ao acaso: {min(a.amostra, len(resto))}', flush=True)
    # ---- monta cada caso (tudo menos o BERT) ----
    casos = []
    for n, (p, i, ini, fim) in enumerate(escolhidas):
        chegada = ini
        for r in con.execute('select EntradaSetor from denominadores__passagem_setor where Atendimento = ?', (i['Atendimento'],)):
            e = G.dia(r[0]); chegada = e if e and e < chegada and (chegada - e).days <= 5 else chegada
        altas = [G.dia(x['DataAlta']) for x in inter[p] if x['Atendimento'] != i['Atendimento'] and G.dia(x['DataAlta']) and G.dia(x['DataAlta']) <= chegada]
        cir = sorted((G.dia(x['DataCirurgia']), x['cat'] == 'implante') for x in cirs.get(p, []) if x['cat'] != 'nao_cirurgico' and G.dia(x['DataCirurgia']) and G.dia(x['DataCirurgia']) <= min(fim, ATE))
        idade = (chegada - nasc[p]).days / 365.25 if nasc.get(p) else None
        faixa = 'adulto' if idade is None and not re.search(r'pedi', i['Clinica'] or '', re.I) else 'crianca' if idade is None else 'rn' if idade < 28 / 365 else 'lactente' if idade < 1 else 'crianca' if idade < 14 else 'adulto'
        c = {'cod': f'C{n + 1:03d}', 'p': p, 'atend': i['Atendimento'], 'chegada': chegada, 'fim': min(fim, ATE), 'alta': G.dia(i['DataAlta']), 'clinica': i['Clinica'] or '', 'faixa': faixa,
             'cirurgias': cir, 'ref': tem_ref(p, ini, fim), 'dias': {}, 'motivo': {}, 'so_isc': set(), 'cult_fora': [], 'culturas': [], 'evol': collections.defaultdict(list), 'adm_evol': [], 'adm': set(), 'amostra': n >= len(com_ref)}
        d = max(chegada, DE)
        while d <= c['fim']:
            ok, m, so = G.elegivel(d, chegada, cir, max(altas) if altas else None)
            if ok: c['dias'][d] = {}; c['motivo'][d] = m
            if so: c['so_isc'].add(d)
            d += timedelta(days=1)
        soma = lambda d, s, fonte, ev: c['dias'][d].setdefault(s, []).append((fonte, ev)) if d in c['dias'] else None
        for r in con.execute('select * from evolucoes__sinais_vitais where Prontuario = ?', (i['Prontuario'],)):
            for s, ev in G.sinais_vitais(dict(r), faixa).items(): soma(G.dia(r['DataMedida']), s, 'vitais', ev)
        vistos = set()
        for r in con.execute("select Antibiotico, DataInicio, DataFim from antibioticos__prescricoes where Prontuario = ? and Antibiotico not like '\\_\\_%' escape '\\' order by DataInicio", (i['Prontuario'],)):
            d0, d1 = G.dia(r['DataInicio']), G.dia(r['DataFim'])
            if not d0 or r['Antibiotico'] in vistos or d0 < chegada: continue
            vistos.add(r['Antibiotico'])
            if any(abs((d0 - x).days) <= 1 for x, _ in cir) and (PROFILAXIA.search(r['Antibiotico']) or (d1 and (d1 - d0).days <= 2)): continue      # profilaxia cirúrgica
            soma(d0, 'atb_novo', 'prescrição', r['Antibiotico'])
        for r in con.execute("select Data from dispositivos__checklists where Prontuario = ? and Dispositivo = 'VM'", (i['Prontuario'],)): soma(G.dia(r[0]), 'vm', 'checklist', 'VM')
        todas_c = [(G.dia(r[0]), r[1] or '', r[2] or '') for r in con.execute("select DataColeta, Material, Microrganismo from culturas__culturas where Prontuario = ? and Resultado = 'positiva'", (i['Prontuario'],)) if G.dia(r[0])]
        passam, ficam = G.triar_culturas(todas_c, faixa)
        c['culturas'] = [x for x in passam if x[0] in c['dias']]; c['cult_fora'] = [x for x in ficam if x[0] in c['dias']]
        for r in con.execute('select DataEvolucao, Categoria, Texto from evolucoes_historico__evolucoes where Prontuario = ?', (i['Prontuario'],)):
            d = G.dia(r[0]); t = r[2] or ''
            if not d or sum(ch.isalpha() for ch in t) < 80: continue
            if d in c['dias']: c['evol'][d] += cortar(F.anonimizar(t, d, nome_de.get(p, ''), R))
            if 0 <= (d - chegada).days < G.ATE_DIA: c['adm_evol'] += cortar(F.anonimizar(t, d, nome_de.get(p, ''), R))     # D1–D3: foco presente na admissão
        casos.append(c)
    # ---- BERT ----
    trechos = [t for c in casos for L in list(c['evol'].values()) + [c['adm_evol']] for t in L]
    print(f'dias elegíveis: {sum(len(c["dias"]) for c in casos)} | trechos: {len(trechos)} ({len(set(trechos))} diferentes)', flush=True)
    resp = {}
    for nome in [a.modelo] + ([a.modelo2] if a.modelo2 else []):
        b = Bert(nome)
        for t, r in b.responder(trechos).items():
            for q, pr in r.items(): resp.setdefault(t, {})[q] = max(pr, resp.get(t, {}).get(q, 0))        # dois modelos: basta um
        del b
    for c in casos:
        c['adm'] = {f for t in c['adm_evol'] if resp[t].get('dx_infeccao', 0) >= a.corte for f in G.foco_do_texto(t) if f in G.FOCO_ADMISSAO}     # suspeita em D1–D3
        c['adm'] |= {f for L in list(c['evol'].values()) + [c['adm_evol']] for t in L for f in G.foco_de_internacao(t)}                             # "internação por…", em qualquer dia
        for d, L in c['evol'].items():
            for t in dict.fromkeys(L):
                for q, pr in resp[t].items():
                    if pr >= a.corte and (c['faixa'] != 'adulto' or q not in PED): c['dias'][d].setdefault(q, []).append(('bert', t))
    # ---- regras, referência e carga ----
    REGRAS = ('um', 'dois', 'especifico'); resumo = {r: collections.Counter() for r in REGRAS}; fora = []
    for c in casos:
        c['ep'] = {r: G.episodios(G.decidir(c['dias'], c['culturas'], c['cirurgias'], r, {f: c['chegada'] + timedelta(days=G.JANELA_ADMISSAO - 1) for f in c['adm']} if a.admissao else None, c['so_isc'])) for r in REGRAS}
        for r in REGRAS:
            if c['amostra']:
                resumo[r]['amostra: sem dia analisável (pré-exclusão)'] += not c['dias']; resumo[r]['amostra: só ISC (cirurgia antes de D3)'] += bool(c['dias']) and set(c['dias']) <= c['so_isc']
                resumo[r]['amostra'] += 1; resumo[r]['amostra com episódio'] += bool(c['ep'][r]); resumo[r]['episódios na amostra'] += len(c['ep'][r])
                for e in c['ep'][r]: resumo[r]['amostra, episódios: ' + e['fluxo']] += 1
            for x in c['ref']:
                di = G.dia(x['DataInfeccao']); st = x['StatusInvestigacao']; grupo = 'IRAS' if st in ('confirmado', 'digitado') else st
                if r == 'um' and not any(abs((di - d).days) <= 3 for d in c['dias']): fora.append((c['cod'], x['Topografia'], st)); x['_fora'] = True
                if x.get('_fora'): continue
                perto = [e for e in c['ep'][r] if e['inicio'] - timedelta(days=3) <= di <= e['fim'] + timedelta(days=3)]
                resumo[r][f'{grupo}: total'] += 1; resumo[r][f'{grupo}: capturada'] += bool(perto)
                resumo[r][f'{grupo}: fluxo certo'] += any(e['fluxo'] == fluxo_da_topografia(x['Topografia']) for e in perto)
                resumo[r][f'{grupo}: capturada sem contar cultura'] += any(any(not m.startswith('cultura') for m in e['motivos']) for e in perto)
                x.setdefault('_cap', {})[r] = sorted({e['fluxo'] for e in perto})
                if not perto and r == 'especifico': print('  não capturada:', c['cod'], x['Topografia'], st, 'D', (di - c['chegada']).days + 1, flush=True)
    fontes = collections.Counter((s, f) for c in casos for dd in c['dias'].values() for s, L in dd.items() for f in {x[0] for x in L})
    json.dump({'modelos': [a.modelo, a.modelo2], 'casos': len(casos), 'regras': {r: dict(v) for r, v in resumo.items()}, 'fora_do_alcance': fora,
               'sinais_por_fonte': {f'{s} ({f})': n for (s, f), n in sorted(fontes.items())}}, open(os.path.join(SAIDA, 'resumo.json'), 'w'), ensure_ascii=False, indent=1)
    # ---- leitura caso a caso ----
    com_ep = [c for c in casos if c['amostra'] and c['ep']['especifico']]; sem_ep = [c for c in casos if c['amostra'] and not c['ep']['especifico']]
    ler = [c for c in casos if not c['amostra']][:a.casos // 2] + com_ep[:a.casos // 4] + sem_ep[:a.casos // 4]
    D = lambda c, d: f'D{(d - c["chegada"]).days + 1}'
    with open(os.path.join(SAIDA, 'casos.md'), 'w', encoding='utf-8') as f, open(os.path.join(SAIDA, 'chave-local.jsonl'), 'w') as fk:
        for c in casos: fk.write(json.dumps({'cod': c['cod'], 'prontuario': c['p'], 'atendimento': c['atend']}) + '\n')
        for c in ler:
            f.write(f"\n## {c['cod']} — {c['clinica']}, {c['faixa']}, {len(c['dias'])} dias analisados" + (f", cirurgia em {', '.join(D(c, x) + (' (implante)' if im else '') for x, im in c['cirurgias'][-3:])}" if c['cirurgias'] else '') + '\n\n')
            if c['adm']: f.write(f"- **Foco da internação (presente na admissão):** {', '.join(sorted(c['adm']))}\n")
            for x in c['ref']: f.write(f"- **CCIH registrou:** {x['Topografia']} em {D(c, G.dia(x['DataInfeccao']))} — {x['StatusInvestigacao']} ({x['CriterioDiagnostico']})" + (' — fora dos dias analisados' if x.get('_fora') else f" → grafo: {x.get('_cap')}") + '\n')
            for r in REGRAS: f.write(f"- **Regra '{r}':** " + ('; '.join(f"{e['fluxo']} {D(c, e['inicio'])}–{D(c, e['fim'])} ({', '.join(e['motivos'])}: {', '.join(e['sinais'])})" for e in c['ep'][r]) or 'nada ao 9B') + '\n')
            f.write('\n| Dia | Sinais (fonte) |\n|---|---|\n')
            for d in sorted(c['dias']):
                if c['dias'][d]: f.write(f"| {D(c, d)} | " + '; '.join(f"{s} ({'+'.join(sorted({x[0] for x in L}))})" for s, L in sorted(c['dias'][d].items())) + ' |\n')
            for d, m, g in c['culturas']: f.write(f'\nCultura positiva em {D(c, d)}: {m} — {g}')
            for d, m, g, mo in c['cult_fora']: f.write(f'\nCultura que NÃO vai direto, {D(c, d)}: {m} — {g} ({mo})')
            f.write('\n\nTrechos que acenderam (um por sinal e dia):\n')
            for d in sorted(c['dias']):
                for s, L in sorted(c['dias'][d].items()):
                    t = next((x[1] for x in L if x[0] == 'bert'), None)
                    if t and s not in G.CONTEXTO: f.write(f'- {D(c, d)} **{s}**: {t[:260]}\n')
    for r in REGRAS: print(r, dict(resumo[r]))
    print('culturas que não vão direto:', collections.Counter(x[3] for c in casos for x in c['cult_fora']), '| vão:', sum(len(c['culturas']) for c in casos))
    print('casos com foco de internação:', collections.Counter(f for c in casos for f in c['adm']), 'de', len(casos))
    print('fora do alcance:', len(fora), '| leitura:', os.path.join(SAIDA, 'casos.md'))

if __name__ == '__main__': main()
