#!/usr/bin/env python3
"""Triagem por BERT — treino do classificador pergunta + trecho -> sim/não.

Um modelo só para todas as perguntas: a entrada é o par (pergunta, trecho com marcas numéricas)
e a saída é sim ou não. Treina com os trechos reais anotados (anotacoes.jsonl) e, se pedido, com
os sintéticos (sinteticos.jsonl e a leva dirigida sinteticos2.jsonl); parte dos sintéticos é encaixada dentro de um trecho real sem
achado, para ter o comprimento e o ruído dos reais. A validação é SÓ com trechos reais, separados
por evolução (a mesma evolução nunca fica nos dois lados). O teste de verdade é o da CCIH
(teste-ccih.jsonl), usado quando existir.

Tudo fica em servidor/dados/bert/ (fora do git). Nada sai deste computador.

No treino, parte dos trechos ganha a grafia do prontuário real (sem acento, letra trocada, espaço
comido junto da pontuação): os sintéticos foram escritos com ortografia correta e o modelo perdia
"hipertermico", "capap", "ate". As marcas numéricas, os [NOME]/[D-3] e as siglas não são tocados.

Uso: python bert/treinar.py <modelo-base> <nome-da-saída> [--sem-sinteticos] [--epocas 4] [--grafia 0.4] [--peso-sim 1]
"""
import argparse, collections, json, os, random, re, sys, time, unicodedata
import numpy as np, torch
from torch.utils.data import DataLoader
from transformers import AutoModelForSequenceClassification, AutoTokenizer, get_linear_schedule_with_warmup

AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
from marcas import marcar
DADOS = os.path.join(AQUI, '..', 'dados', 'bert')
FORA = {'fc_lactente', 'hipotermia'}                       # só número: ficam com a regra
PERGUNTAS = [q for q in json.load(open(os.path.join(AQUI, 'perguntas.json'), encoding='utf-8')) if q['id'] not in FORA]
FAIXA = {'leuco_ped': 'crianca', 'apneia': 'lactente', 'desconforto_ped': 'crianca'}   # limite usado na marca, por pergunta
NEG_POR_TRECHO = 6; MAXIMO = 256

def ler(nome): return [json.loads(l) for l in open(os.path.join(DADOS, nome), encoding='utf-8')]

def separar(reais, fracao=0.2, semente=7):
    """Validação por evolução: trechos da mesma evolução ficam juntos."""
    evol = {}
    for l in open(os.path.join(DADOS, 'chave-local.jsonl'), encoding='utf-8'):
        d = json.loads(l); evol[d['id']] = d['evolucao']
    grupos = sorted({evol.get(r['id'], r['id']) for r in reais}, key=str)
    random.Random(semente).shuffle(grupos)
    val = set(grupos[:int(len(grupos) * fracao)])
    return [r for r in reais if evol.get(r['id'], r['id']) not in val], [r for r in reais if evol.get(r['id'], r['id']) in val]

def encaixar(sinteticos, treino_real, rnd, fracao=0.6):
    """Parte dos sintéticos entra dentro de um trecho real sem nenhum achado."""
    hospedeiros = [r['texto'] for r in treino_real if not r['sim'] and not r.get('duvida') and 8 <= len(r['texto'].split()) <= 45]
    saida = []
    for s in sinteticos:
        t = s['texto']
        if rnd.random() < fracao:
            h = rnd.choice(hospedeiros).strip().strip('"').strip()
            t = (h + ' ' + t) if rnd.random() < 0.5 else (t + ' ' + h)
        saida.append({'texto': t, 'sim': s['sim']})
    return saida

_PROTEGIDO = re.compile(r'(\([^()]*\)|\[[^\]]*\])')          # marcas numéricas e [NOME], [D-3]
_PALAVRA = re.compile(r'[A-Za-zÀ-ÿ]{3,}')
def _sem_acento(t): return ''.join(c for c in unicodedata.normalize('NFD', t) if unicodedata.category(c) != 'Mn')
def _erro(w, rnd):
    i = rnd.randrange(1, len(w) - 1); k = rnd.random()
    if k < 0.35: return w[:i] + w[i + 1:]                              # letra comida
    if k < 0.65: return w[:i] + w[i + 1] + w[i] + w[i + 2:]            # letras trocadas
    if k < 0.85: return w[:i] + w[i] + w[i:]                           # letra repetida
    return w[:i] + rnd.choice('aeiosrnm') + w[i + 1:]                  # letra errada

def grafia(texto, rnd, erro=0.05):
    """Devolve o trecho com a grafia do prontuário real. Fora das marcas: tira acento de palavras de 3+ letras e erra letra nas de 5+."""
    tudo_sem_acento = rnd.random() < 0.6; cola = rnd.random() < 0.25; caixa = rnd.random()
    partes = _PROTEGIDO.split(texto)
    for n in range(0, len(partes), 2):                                # índices ímpares são os protegidos
        t = partes[n]
        def troca(m):
            w = m.group(0)
            if tudo_sem_acento or rnd.random() < 0.3: w = _sem_acento(w)
            if len(w) >= 5 and not w.isupper() and rnd.random() < erro: w = _erro(w, rnd)   # sigla não leva erro
            return w
        t = _PALAVRA.sub(troca, t)
        if cola: t = re.sub(r'([a-zà-ÿ]), ([a-zà-ÿ])', lambda m: m.group(1) + rnd.choice([',', ' ,', ', ']) + m.group(2), t)
        if caixa < 0.08: t = t.upper()
        elif caixa < 0.16: t = t.lower()
        partes[n] = t
    return ''.join(partes)

def pares(trechos, rnd=None, p_grafia=0.0):
    """rnd=None: todas as perguntas (avaliação). Com rnd: positivos + alguns negativos sorteados."""
    P = []
    for r in trechos:
        sim = set(r['sim']); suja = rnd is not None and rnd.random() < p_grafia; marcado = {}
        qs = PERGUNTAS if rnd is None else [q for q in PERGUNTAS if q['id'] in sim] + rnd.sample([q for q in PERGUNTAS if q['id'] not in sim], NEG_POR_TRECHO)
        for q in qs:
            f = FAIXA.get(q['id'], 'adulto')
            if f not in marcado:
                marcado[f] = marcar(r['texto'], f)
                if suja: marcado[f] = grafia(marcado[f], random.Random(rnd.random()))
            P.append((q['pergunta'], marcado[f], int(q['id'] in sim), q['id']))
    return P

def lotes(P, tok, tamanho, embaralhar):
    def junta(b):
        e = tok([x[0] for x in b], [x[1] for x in b], truncation='only_second', max_length=MAXIMO, padding=True, return_tensors='pt')
        e['labels'] = torch.tensor([x[2] for x in b]); return e
    return DataLoader(P, batch_size=tamanho, shuffle=embaralhar, collate_fn=junta, num_workers=2)

@torch.no_grad()
def prever(modelo, tok, P, dev):
    modelo.eval(); probs = []
    for b in lotes(P, tok, 96, False):
        b = {k: v.to(dev) for k, v in b.items() if k != 'labels'}
        with torch.autocast('cuda', dtype=torch.float16): probs += torch.softmax(modelo(**b).logits.float(), -1)[:, 1].tolist()
    return np.array(probs)

def medir(P, probs, corte=0.5):
    por = collections.defaultdict(lambda: [0, 0, 0, 0])            # vp, fp, fn, vn
    for (_, _, y, q), p in zip(P, probs):
        s = p >= corte; por[q][0 if (s and y) else 1 if s else 2 if y else 3] += 1
    linhas = {}; T = [0, 0, 0, 0]
    for q, (vp, fp, fn, vn) in por.items():
        T = [a + b for a, b in zip(T, (vp, fp, fn, vn))]
        linhas[q] = {'positivos': vp + fn, 'sensibilidade': vp / (vp + fn) if vp + fn else None, 'precisao': vp / (vp + fp) if vp + fp else None,
                     'vp': vp, 'fp': fp, 'fn': fn, 'vn': vn}
    vp, fp, fn, vn = T
    linhas['TOTAL'] = {'positivos': vp + fn, 'sensibilidade': vp / (vp + fn), 'precisao': vp / (vp + fp) if vp + fp else None, 'vp': vp, 'fp': fp, 'fn': fn, 'vn': vn}
    return linhas

def main():
    a = argparse.ArgumentParser(); a.add_argument('base'); a.add_argument('nome'); a.add_argument('--sem-sinteticos', action='store_true')
    a.add_argument('--epocas', type=int, default=4); a.add_argument('--lr', type=float, default=3e-5)
    a.add_argument('--grafia', type=float, default=0.4); a.add_argument('--peso-sim', type=float, default=1.0); a = a.parse_args()
    rnd = random.Random(11); torch.manual_seed(11); dev = 'cuda'
    treino, val = separar(ler('anotacoes.jsonl'))
    sint = [] if a.sem_sinteticos else ler('sinteticos.jsonl') + (ler('sinteticos2.jsonl') if os.path.exists(os.path.join(DADOS, 'sinteticos2.jsonl')) else [])
    print(f'treino: {len(treino)} reais + {len(sint)} sintéticos | validação: {len(val)} reais', flush=True)
    tok = AutoTokenizer.from_pretrained(a.base)
    modelo = AutoModelForSequenceClassification.from_pretrained(a.base, num_labels=2).to(dev)
    Pval = pares(val)
    n_passos = None; otim = torch.optim.AdamW(modelo.parameters(), lr=a.lr, weight_decay=0.01); escala = torch.amp.GradScaler('cuda'); agenda = None
    pesos = torch.tensor([1.0, a.peso_sim], device=dev); inicio = time.time()
    for ep in range(a.epocas):
        P = pares(treino + encaixar(sint, treino, rnd), rnd, a.grafia); rnd.shuffle(P)      # negativos e encaixes resorteados a cada época
        dl = lotes(P, tok, 32, True)
        if agenda is None:
            n_passos = len(dl) * a.epocas; agenda = get_linear_schedule_with_warmup(otim, int(0.06 * n_passos), n_passos)
        modelo.train(); soma = 0
        for i, b in enumerate(dl):
            b = {k: v.to(dev) for k, v in b.items()}
            with torch.autocast('cuda', dtype=torch.float16): logits = modelo(**{k: v for k, v in b.items() if k != 'labels'}).logits
            perda = torch.nn.functional.cross_entropy(logits.float(), b['labels'], weight=pesos)   # peso-sim > 1: perder um "sim" custa mais
            otim.zero_grad(); escala.scale(perda).backward(); escala.unscale_(otim); torch.nn.utils.clip_grad_norm_(modelo.parameters(), 1.0)
            escala.step(otim); escala.update(); agenda.step(); soma += perda.item()
        m = medir(Pval, prever(modelo, tok, Pval, dev))['TOTAL']
        print(f"época {ep + 1}: {len(P)} pares, perda {soma / len(dl):.4f} | validação sens {m['sensibilidade']:.3f} prec {m['precisao']:.3f} | {time.time() - inicio:.0f}s", flush=True)
    probs = prever(modelo, tok, Pval, dev); resultado = {'base': a.base, 'sinteticos': len(sint), 'grafia': a.grafia, 'peso_sim': a.peso_sim, 'validacao': medir(Pval, probs)}
    resultado['cortes'] = {str(c): {k: medir(Pval, probs, c)['TOTAL'][k] for k in ('sensibilidade', 'precisao')} for c in (0.1, 0.2, 0.3, 0.5, 0.7)}
    saida = os.path.join(DADOS, 'modelos', a.nome); os.makedirs(saida, exist_ok=True)
    modelo.save_pretrained(saida); tok.save_pretrained(saida)
    json.dump(resultado, open(os.path.join(saida, 'validacao.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    json.dump([{'pergunta': q, 'real': y, 'prob': round(float(p), 4), 'texto': t} for (_, t, y, q), p in zip(Pval, probs) if (p >= 0.5) != bool(y)],
              open(os.path.join(saida, 'erros-validacao.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('salvo em', saida)

if __name__ == '__main__': main()
