#!/usr/bin/env python3
"""Triagem por BERT — mede um modelo treinado contra o teste anotado pela CCIH (teste-ccih.jsonl).

Uso: python bert/avaliar.py <nome-do-modelo> [corte=0.5]
Grava teste-ccih.json e erros-teste-ccih.json na pasta do modelo.
"""
import json, os, sys
import numpy as np, torch
from transformers import AutoModelForSequenceClassification, AutoTokenizer
import treinar as T

def main():
    nome = sys.argv[1]; corte = float(sys.argv[2]) if len(sys.argv) > 2 else 0.5
    pasta = os.path.join(T.DADOS, 'modelos', nome)
    teste = [r for r in T.ler('teste-ccih.jsonl')]
    P = T.pares(teste); tok = AutoTokenizer.from_pretrained(pasta)
    modelo = AutoModelForSequenceClassification.from_pretrained(pasta).to('cuda').eval(); probs = []
    with torch.no_grad():
        for i in range(0, len(P), 24):
            b = tok([x[0] for x in P[i:i + 24]], [x[1] for x in P[i:i + 24]], truncation='only_second', max_length=T.MAXIMO, padding=True, return_tensors='pt').to('cuda')
            with torch.autocast('cuda', dtype=torch.float16): probs += torch.softmax(modelo(**b).logits.float(), -1)[:, 1].tolist()
    probs = np.array(probs); m = T.medir(P, probs, corte)
    pct = lambda v: '  - ' if v is None else f'{v * 100:4.0f}'
    for q, r in sorted(m.items(), key=lambda x: -x[1]['positivos']):
        print(f"{q:18} sim {r['positivos']:3} encontrou {pct(r['sensibilidade'])} acertou {pct(r['precisao'])} fp {r['fp']:3} fn {r['fn']:3}")
    json.dump({'corte': corte, 'trechos': len(teste), 'resultado': m}, open(os.path.join(pasta, 'teste-ccih.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    json.dump([{'pergunta': q, 'ccih': y, 'prob': round(float(p), 3), 'texto': t} for (_, t, y, q), p in zip(P, probs) if (p >= corte) != bool(y)],
              open(os.path.join(pasta, 'erros-teste-ccih.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

if __name__ == '__main__': main()
