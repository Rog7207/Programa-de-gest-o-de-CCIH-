#!/usr/bin/env python3
"""Triagem por BERT — planilha do conjunto de teste, para a CCIH anotar à mão.

Sorteia trechos da reserva (anonimizados, nunca vistos pelo Sonnet nem usados no treino),
equilibrando os motivos de seleção, e monta uma planilha: uma linha por trecho, uma coluna por
pergunta. Marca-se "x" onde a resposta é sim; em branco é não. A planilha sai em
servidor/dados/bert/ (fora do git). Depois de anotada, `python3 bert/planilha_teste.py ler`
confere e grava teste-ccih.jsonl.

Uso: python3 bert/planilha_teste.py [quantidade=250]
"""
import collections, json, os, random, sys
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

AQUI = os.path.dirname(os.path.abspath(__file__))
SAIDA = os.path.join(AQUI, '..', 'dados', 'bert')
PLANILHA = os.path.join(SAIDA, 'teste-ccih.xlsx')
PERGUNTAS = json.load(open(os.path.join(AQUI, 'perguntas.json'), encoding='utf-8'))
FORA = {'fc_lactente', 'hipotermia'}      # só número: quem responde é a regra, não o BERT
COLUNAS = [q for q in PERGUNTAS if q['id'] not in FORA]

def montar(quantidade):
    reserva = [json.loads(l) for l in open(os.path.join(SAIDA, 'reserva.jsonl'), encoding='utf-8')]
    rnd = random.Random(20261215); rnd.shuffle(reserva)
    por_motivo = collections.defaultdict(list)
    for r in reserva: por_motivo[r['motivo']].append(r)
    escolhidos = []; cota = max(1, int(quantidade * 0.8) // len(por_motivo))
    for motivo in sorted(por_motivo): escolhidos += por_motivo[motivo][:cota]
    ja = {r['id'] for r in escolhidos}
    escolhidos += [r for r in reserva if r['id'] not in ja][:quantidade - len(escolhidos)]
    rnd.shuffle(escolhidos)

    wb = Workbook(); ws = wb.active; ws.title = 'Trechos'
    ws.append(['id', 'Trecho'] + [q['id'] for q in COLUNAS] + ['dúvida', 'observação'])
    for r in escolhidos: ws.append([r['id'], r['texto']])
    negrito = Font(bold=True); adulto = PatternFill('solid', fgColor='DDEBF7'); ped = PatternFill('solid', fgColor='FCE4D6')
    for i, c in enumerate(ws[1], 1):
        c.font = negrito; c.alignment = Alignment(text_rotation=90 if 2 < i <= 2 + len(COLUNAS) else 0, vertical='bottom', horizontal='center')
        if 2 < i <= 2 + len(COLUNAS): c.fill = ped if 'crian' in COLUNAS[i - 3]['pergunta'][:22] or 'anos' in COLUNAS[i - 3]['pergunta'][:22] else adulto
        ws.column_dimensions[get_column_letter(i)].width = 4.5
    ws.column_dimensions['A'].width = 13; ws.column_dimensions['B'].width = 90
    ws.column_dimensions[get_column_letter(3 + len(COLUNAS))].width = 8; ws.column_dimensions[get_column_letter(4 + len(COLUNAS))].width = 40
    ws.row_dimensions[1].height = 110
    for linha in ws.iter_rows(min_row=2):
        linha[1].alignment = Alignment(wrap_text=True, vertical='top')
        for c in linha[2:]: c.alignment = Alignment(horizontal='center', vertical='center')
    ws.freeze_panes = 'C2'

    wp = wb.create_sheet('Perguntas'); wp.append(['coluna', 'pergunta completa']); wp['A1'].font = wp['B1'].font = negrito
    for q in COLUNAS: wp.append([q['id'], q['pergunta']])
    wp.column_dimensions['A'].width = 20; wp.column_dimensions['B'].width = 130
    wi = wb.create_sheet('Como anotar')
    for t in ['Uma linha por trecho. Marque "x" na coluna da pergunta quando a resposta for SIM; deixe em branco quando for NÃO.',
              'SIM = o trecho afirma o achado como presente agora (ou nas últimas 24 h). Negado, passado, hipotético, de outra pessoa, rótulo de formulário: NÃO.',
              'Responda todas as colunas olhando só o trecho, sem adivinhar a idade: azul = limite de adulto, laranja = pergunta pediátrica.',
              'Na dúvida real, deixe em branco e marque "x" em dúvida; use a observação se quiser.',
              'Regras completas: servidor/bert/guia-anotacao.md. Texto da pergunta de cada coluna: aba Perguntas.',
              'Os trechos já estão anonimizados: [NOME], [DATA], [NUM]; [D-3] = 3 dias antes da evolução.']: wi.append([t])
    wi.column_dimensions['A'].width = 150
    wb.save(PLANILHA)
    print(f'{len(escolhidos)} trechos, {len(COLUNAS)} perguntas -> {PLANILHA}')

def ler():
    ws = load_workbook(PLANILHA)['Trechos']; cab = [c.value for c in ws[1]]; n = marcados = 0
    with open(os.path.join(SAIDA, 'teste-ccih.jsonl'), 'w', encoding='utf-8') as f:
        for linha in ws.iter_rows(min_row=2, values_only=True):
            if not linha[0]: continue
            v = dict(zip(cab, linha)); sim = [q['id'] for q in COLUNAS if str(v.get(q['id']) or '').strip()]
            n += 1; marcados += bool(sim)
            f.write(json.dumps({'id': v['id'], 'texto': v['Trecho'], 'sim': sim, 'duvida': bool(str(v.get('dúvida') or '').strip()),
                                'obs': v.get('observação') or '', 'origem': 'ccih'}, ensure_ascii=False) + '\n')
    print(f'{n} trechos lidos, {marcados} com pelo menos um sim -> teste-ccih.jsonl')

if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == 'ler': ler()
    else: montar(int(sys.argv[1]) if len(sys.argv) > 1 else 250)
