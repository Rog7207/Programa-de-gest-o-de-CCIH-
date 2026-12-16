"""Triagem por BERT — passo 1: frases ANONIMIZADAS das evoluções, para anotação (15/12/2026).

Lê o banco local (dados/ccih.sqlite), anonimiza o texto das evoluções, corta em trechos curtos e
escolhe uma amostra enriquecida pelos gatilhos de cada pergunta (bert/perguntas.json).
Tudo fica em dados/bert/ (fora do git). NADA é enviado a lugar nenhum por este script.

Saídas:
  dados/bert/frases.jsonl        id aleatório + texto anonimizado + perguntas-gatilho (o que pode sair)
  dados/bert/chave-local.jsonl   id -> evolução de origem (NUNCA sai deste computador)
  dados/bert/conferencia.html    amostra para conferência humana antes de qualquer envio

Anonimização (agressiva de propósito: perder uma palavra clínica custa menos que vazar um nome):
  nomes do cadastro (pacientes, profissionais, cirurgiões, óbitos) · palavra com inicial maiúscula
  fora do dicionário · o que vem depois de Dr./Enf./Sr.… e de hospital/UPA/cidade · datas (viram
  [D-3] relativas à evolução) · números longos, registros, telefones, e-mails, leitos · idade ≥ 90.
"""
import sqlite3, re, json, random, secrets, collections, html, sys, os, unicodedata
from datetime import date

AQUI = os.path.dirname(os.path.abspath(__file__))
DADOS = os.path.join(AQUI, '..', 'dados')
SAIDA = os.path.join(DADOS, 'bert')
TAMANHO = int(sys.argv[1]) if len(sys.argv) > 1 else 3000
POOL = int(sys.argv[2]) if len(sys.argv) > 2 else 10000
random.seed(20261215)
DEPURA = collections.Counter() if os.environ.get('BERT_DEPURA') else None

sem_acento = lambda s: ''.join(ch for ch in unicodedata.normalize('NFD', s) if unicodedata.category(ch) != 'Mn')
chave = lambda s: sem_acento(s).lower()
PALAVRA = re.compile(r"[A-Za-zÀ-ÿ]+")

def carregar_dicionario():
    comuns = set()
    for arq in ('/usr/share/dict/brazilian', '/usr/share/dict/portuguese'):
        if os.path.exists(arq):
            for linha in open(arq, encoding='utf-8', errors='ignore'):
                w = linha.strip()
                if w and w[0].islower(): comuns.add(chave(w))
    if len(comuns) < 50000: raise SystemExit('Dicionário de português não encontrado (/usr/share/dict/brazilian).')
    return comuns

def carregar(con):
    comuns = carregar_dicionario()
    nomes = collections.Counter(); nome_de = {}
    def soma(texto):
        for w in PALAVRA.findall(texto or ''):
            if len(w) >= 3: nomes[chave(w)] += 1
    for p, n in con.execute('select Prontuario, Nome from pacientes__pacientes'):
        soma(n); nome_de[str(p or '').strip().lstrip('0')] = n or ''
    for tabela, coluna in (('evolucoes__evolucoes', 'Autor'), ('config__profissionais', 'Nome'), ('cirurgias__cirurgias', 'Cirurgiao'),
                           ('pacientes__obitos', 'Nome'), ('pacientes__obitos', 'Medico'), ('sinan__notificacoes', 'Municipio')):
        try:
            for (n,) in con.execute(f'select distinct "{coluna}" from "{tabela}"'): soma(n)
        except sqlite3.Error: pass
    atd = {}
    for p, a in con.execute('select Prontuario, Atendimento from pacientes__internacoes'):
        if a: atd[str(a).strip()] = str(p or '').strip().lstrip('0')
    # vocabulário clínico que não está no dicionário comum: antibióticos e microrganismos do próprio banco
    clinico = set()
    for sql in ('select distinct Antibiotico from antibioticos__prescricoes', 'select distinct Microrganismo from culturas__culturas',
                'select distinct Antibiotico from culturas__sensibilidade', 'select distinct Para from config__aliases'):
        try:
            for (t,) in con.execute(sql):
                for w in PALAVRA.findall(t or ''): clinico.add(chave(w))
        except sqlite3.Error: pass
    # palavras que os profissionais escrevem em minúsculas com frequência (jargão que o dicionário não tem)
    minusc = collections.Counter()
    for (t,) in con.execute('select Texto from evolucoes_historico__evolucoes'):
        for w in PALAVRA.findall(t or ''):
            if w.islower() and len(w) >= 3: minusc[chave(w)] += 1
    for k, v in minusc.items():
        if v >= 15 and nomes[k] < 5: comuns.add(k)
    return comuns, nomes, nome_de, atd, clinico

TITULO = re.compile(r"\b(dra?|enf[aª]?|enfermeir[oa]|t[eé]c|fisio|fisioterapeuta|nutri|psic[oó]log[oa]|sra?|dona|seu|m[eé]dic[oa]|residente|acad[eê]mic[oa]|plantonista|familiar|filh[oa]|espos[oa]|irm[aã]o?|m[aã]e|pai|net[oa]|cuidador[a]?|acompanhante)\b\.?[ :]*", re.I)
LOCAL = re.compile(r"\b(hospital|hosp|upa|ubs|cl[ií]nica|ilpi|asilo|lar|casa de repouso|munic[ií]pio de|cidade de|procedente de|natural de|reside em|morador[a]? de|transferid[oa] de|vindo de|vinda de|encaminhad[oa] de|bairro)\b\.?[ :]*", re.I)
# municípios da região e capitais próximas: saem sempre (só as palavras distintivas de cada nome)
CIDADES = set('''tubarao laguna imbituba capivari jaguaruna gravatal armazem ludgero orleans lauro muller criciuma icara ararangua
garopaba imarui pescaria brava sangao grao para fortuna martinho florianopolis palhoca urussanga fumaca cocal sideropolis veneza
forquilhinha joinville blumenau itajai lages chapeco curitiba anitapolis bonifacio biguacu tijucas camboriu braco treze pedras
jacinto machado meleiro maracaja ermo timbe praia passo torres imbe tramandai canoas pelotas caxias gaspar brusque itapema
penha navegantes rancho queimado alfredo wagner bom retiro urubici joaquim painel otacilio costa correia pinto'''.split()) - {
    'costa', 'pinto', 'praia', 'passo', 'painel', 'braco', 'pedras', 'para', 'brava', 'fortuna', 'treze', 'bom', 'retiro', 'machado', 'rancho', 'queimado', 'correia'}
# palavras que entram nos cadastros por registros como "paciente não identificado" e não são nome
SEMPRE_FICA = set('paciente pacientes hora horas durante max dos das nao identificado sem com filho filha recem nascido mae pai'.split())
MESES = 'jan fev mar abr mai jun jul ago set out nov dez'.split()

def data_relativa(m, base):
    try:
        d, mes = int(m.group(1)), int(m.group(2)); ano = m.group(3)
        ano = int(ano) + (2000 if len(ano) <= 2 else 0) if ano else base.year
        alvo = date(ano, mes, d)
        if not m.group(3) and (alvo - base).days > 60: alvo = date(ano - 1, mes, d)
        n = (alvo - base).days
        return f"[D{n:+d}]" if abs(n) <= 120 else '[DATA]'
    except Exception: return '[DATA]'

def anonimizar(texto, base, proprio, R):
    comuns, nomes, clinico = R
    t = texto.replace('\r', '\n')
    t = re.sub(r"\S+@\S+", '[EMAIL]', t)
    t = re.sub(r"\b(crm|coren|cremers|crefito|crn|crp|cro|matr[ií]cula|cns|cpf|rg|pront\w*|atend\w*|registro)\b[\s:.\-/nNºo°]*[A-Za-z]{0,3}[\s\-/]*\d[\d.\-/]*", '[REG]', t, flags=re.I)
    t = re.sub(r"\(?\b\d{2}\)?[\s.-]?9?\d{4}[\s.-]?\d{4}\b", '[TEL]', t)
    t = re.sub(r"\b(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?\b(?![,.]\d)", lambda m: data_relativa(m, base) if base and int(m.group(2)) <= 12 and int(m.group(1)) <= 31 else m.group(0), t)
    t = re.sub(r"\b\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\b", '[DATA]', t)
    t = re.sub(r"\b\d{1,2}\s+de\s+(" + '|'.join(MESES) + r")\w*(\s+de\s+\d{4})?", '[DATA]', t, flags=re.I)
    t = re.sub(r"\b(leito|box|quarto|apto|apartamento|sala)\b[\s:.nNºo°-]*[A-Za-z]?\d+[A-Za-z]?", lambda m: m.group(1) + ' [X]', t, flags=re.I)
    # número longo sai; valor de exame de 5–6 dígitos (leucócitos 12500, plaquetas 150000) fica
    def numero(m):
        antes = t[max(0, m.start() - 30):m.start()].lower()
        if len(m.group(0)) <= 6 and re.search(r"leuc|plaq|bast|ufc|col[oô]n|d-?d[ií]mero|bnp|cpk|ldh|ferritin|linf|neutr|segment|hemograma", antes): return m.group(0)
        return '[NUM]'
    t = re.sub(r"(?<!\d)\d{5,}(?!\d)", numero, t)
    t = re.sub(r"\b(9\d|1[0-2]\d)\s*(anos|a\b)", '90+ anos', t, flags=re.I)

    proprio = {chave(w) for w in PALAVRA.findall(proprio or '') if len(w) >= 3}
    saida = []; pos = 0; forcar = 0; inicio_frase = True; anterior_removido = False
    for m in re.finditer(r"[A-Za-zÀ-ÿ]+|\[[A-Z0-9+\-]+\]|[^A-Za-zÀ-ÿ\[]+|\[", t):
        tok = m.group(0)
        if not PALAVRA.fullmatch(tok):
            saida.append(tok)
            if re.search(r"[.!?:;\n]", tok): inicio_frase = True; forcar = 0 if '\n' in tok else forcar
            if tok.strip() and not re.fullmatch(r"[\s.,]*", tok): anterior_removido = False
            continue
        k = chave(tok); maiuscula = tok[0].isupper(); sigla = tok.isupper() and len(tok) <= 5
        remover = False
        if TITULO.fullmatch(tok + ' ') or LOCAL.fullmatch(tok + ' '): forcar = 4; saida.append(tok); inicio_frase = False; anterior_removido = False; continue
        comum = k in comuns or k in clinico          # palavra da língua ou do jargão
        nome = nomes[k] if len(k) >= 3 else 0        # quantas vezes aparece nos cadastros
        if k in SEMPRE_FICA: nome = 0
        if len(tok) <= 3 and nome < 8 and k not in proprio: sigla = True       # Hb, Cr, Ur, Tax, Rx…
        if len(k) >= 3 and k in proprio: remover = True                       # nome do próprio paciente
        elif k in CIDADES: remover = True
        elif nome and not comum: remover = True                                # nome de cadastro que não é palavra comum (inclui sobrenome raro)
        elif nome >= 8 and maiuscula and not sigla and (not inicio_frase or anterior_removido or forcar): remover = True   # Rosa, Lima, Costa…
        elif forcar and maiuscula and not sigla and not comum: remover = True  # depois de Dr./hospital/cidade
        elif maiuscula and not sigla and not inicio_frase and not comum: remover = True   # maiúscula desconhecida no meio da frase
        if remover and DEPURA is not None: DEPURA[('cadastro' if k in nomes else 'fora') + ':' + k] += 1
        if remover:
            if not anterior_removido: saida.append('[NOME]')
            elif saida and saida[-1].isspace(): saida.pop()
            anterior_removido = True
        else:
            saida.append(tok); anterior_removido = False
            if forcar and not (k in ('de', 'da', 'do', 'dos', 'das', 'e')): forcar = max(0, forcar - 1) if maiuscula else 0
        inicio_frase = False
    return re.sub(r"[ \t]+", ' ', ''.join(saida))

def trechos(texto, minimo=6, maximo=70):
    partes = [p.strip() for p in re.split(r"(?<=[.!?;])\s+|\n+", texto) if p.strip()]
    saida = []; atual = ''
    for p in partes:
        cand = (atual + ' ' + p).strip()
        if len(cand.split()) < minimo: atual = cand; continue
        if len(cand.split()) > maximo and atual: saida.append(atual); atual = p; continue
        saida.append(cand); atual = ''
    if atual and len(atual.split()) >= 3: saida.append(atual)
    return [s for s in saida if len(s.split()) <= maximo * 2 and re.search(r"[a-zà-ÿ]{4}", s)]

def trechos_medios(texto, alvo=45, maximo=110):
    """Blocos de várias frases (o contexto diz se é antecedente, exame físico ou plano)."""
    saida = []; atual = []
    for p in [p.strip() for p in re.split(r"(?<=[.!?;])\s+|\n+", texto) if p.strip()]:
        n = sum(len(x.split()) for x in atual)
        if atual and n + len(p.split()) > maximo: saida.append(' '.join(atual)); atual = []
        atual.append(p)
        if sum(len(x.split()) for x in atual) >= alvo: saida.append(' '.join(atual)); atual = []
    if atual and sum(len(x.split()) for x in atual) >= 12: saida.append(' '.join(atual))
    return [s for s in saida if len(s.split()) <= maximo * 1.5]

def _num(s):
    try: return float(s.replace('.', '').replace(',', '.')) if re.fullmatch(r"\d{1,3}\.\d{3}", s) else float(s.replace(',', '.'))
    except ValueError: return None

def categorias(s):
    """O que torna o trecho interessante para a anotação (um trecho pode ter várias)."""
    c = set(); m = lambda r: re.search(r, s, re.I)
    for x in re.finditer(r"\b(?:tax|temp\w*|tº|t)\b\.?\s*(?:axilar)?\s*[:=]?\s*(?:de |até |at[eé] )?(3\d[.,]\d|3\d|4[01][.,]?\d?)\b", s, re.I):
        v = _num(x.group(1)); c.add('temp_alta' if v and v >= 37.8 else 'temp_normal')
    for x in re.finditer(r"\b(\d{2,3})\s*[x/]\s*(\d{2,3})\b", s):
        a, b = int(x.group(1)), int(x.group(2))
        if 50 <= a <= 260 and 20 <= b <= 160 and a > b: c.add('pa_baixa' if a < 100 else 'pa_normal')
    for x in re.finditer(r"\bPAM\b\s*[:=]?\s*(\d{2,3})", s, re.I): c.add('pa_baixa' if int(x.group(1)) < 70 else 'pa_normal')
    for x in re.finditer(r"\bFC\b\s*[:=]?\s*~?\s*(\d{2,3})", s, re.I): c.add('fc_alta' if int(x.group(1)) > 100 else 'fc_normal')
    for x in re.finditer(r"\bFR\b\s*[:=]?\s*~?\s*(\d{1,2})", s, re.I): c.add('fr_alta' if int(x.group(1)) > 22 else 'fr_normal')
    for x in re.finditer(r"\b(?:sat\w*|spo2?|sao2?|sao₂)\b\s*[:=]?\s*(\d{2,3})", s, re.I): c.add('sat_baixa' if int(x.group(1)) < 92 else 'sat_normal')
    for x in re.finditer(r"\bleuc\w*\.?\s*[:=]?\s*(?:de |totais )?(\d{1,3}\.\d{3}|\d{3,6}|\d{1,2}[.,]\d{1,2})", s, re.I):
        v = _num(x.group(1))
        if v is None: continue
        if v < 100: v *= 1000
        c.add('leuco_alterado' if v > 12000 or v < 4000 else 'leuco_normal')
    if m(r"hemograma|\bhb\b|plaq|bast[oõ]es|segmentados"): c.add('hemograma')
    if NEGACAO.search(s): c.add('negacao')
    if m(r"\b(pai|m[aã]e|irm[aã]o?s?|filh[oa]s?|espos[oa]|marido|av[oóô]|ti[oa]|familiar(es)?|hist[oó]ria familiar|\bHF\b)\b.{0,60}\b(faleceu|morreu|[oó]bito|teve|tem|com|interna|diagn|c[aâ]ncer|pneumon|infec|covid|tubercul|\bTB\b|febre)"): c.add('terceiros')
    if m(r"\bh[aá] \d+|\bh[aá] (um|uma|dois|duas|tr[eê]s|alguns|algumas|cerca)|pr[eé]vi[oa]|\bHMP\b|\bHPP\b|\bHDA\b|antecedent|hist[oó]ri[ac]o? de|na inf[aâ]ncia|anterior(es|mente)?|\[D-\d|ex-|p[oó]s[- ]"): c.add('passado')
    if m(r"\bse (houver|apresentar|febre|piora|necess)|\bcaso\b|avaliar|aguard|solicit|orient|risco de|programad|previs|sugiro|considerar|vigiar|atentar|observar"): c.add('hipotetico')
    if m(r"nome do fluxo|c[oó]digo da classifica|classifica[cç][aã]o:|sinais: FC|HGT ,|PA M[ÁA]X:|escala de |pontua[cç][aã]o ?:"): c.add('triagem')
    return c

NEGACAO = re.compile(r"\b(sem|nega|negou|afebril|ausente|ausência|não|nao|nega-se|descartad|há \d|ontem|pr[eé]vi[oa]|hist[oó]ria de|se )\b", re.I)

def main():
    con = sqlite3.connect('file:' + os.path.join(DADOS, 'ccih.sqlite') + '?mode=ro', uri=True)
    comuns, nomes, nome_de, atd, clinico = carregar(con)
    R = (comuns, nomes, clinico)
    perguntas = json.load(open(os.path.join(AQUI, 'perguntas.json'), encoding='utf-8'))
    for q in perguntas: q['re'] = re.compile(q['gatilho'], re.I)
    vistos = set(); banco = []   # (texto, gatilhos, tem_negacao, id_evolucao)
    estat = collections.Counter()
    for ide, pront, atend, quando, cat, texto in con.execute('select ID_Evolucao, Prontuario, Atendimento, DataEvolucao, Categoria, Texto from evolucoes_historico__evolucoes'):
        texto = texto or ''; letras = [ch for ch in texto if ch.isalpha()]
        if len(letras) < 80: estat['curta demais'] += 1; continue
        if sum(ch.isupper() for ch in letras) > 0.5 * len(letras): estat['toda em maiúsculas (fora)'] += 1; continue
        p = str(pront or '').strip().lstrip('0'); proprio = nome_de.get(p) or nome_de.get(atd.get(str(atend or '').strip(), ''), '')
        try: base = date.fromisoformat((quando or '')[:10])
        except ValueError: base = None
        limpo = anonimizar(texto, base, proprio, R); estat['evoluções lidas'] += 1
        for s in trechos(limpo) + trechos_medios(limpo):
            k = re.sub(r"\W+", ' ', chave(s))
            if k in vistos: estat['trechos repetidos'] += 1; continue
            vistos.add(k)
            g = [q['id'] for q in perguntas if q['re'].search(s)]
            banco.append((s, g, bool(NEGACAO.search(s)), ide, categorias(s))); estat['trechos únicos'] += 1
    # ---- seleção: cotas por categoria (o que mais ensina), depois gatilhos por pergunta e uma parte ao acaso ----
    COTAS = [('temp_alta', 150), ('pa_baixa', 120), ('fc_alta', 100), ('fr_alta', 50), ('sat_baixa', 80), ('leuco_alterado', 150),
             ('temp_normal', 40), ('pa_normal', 30), ('fc_normal', 25), ('leuco_normal', 60), ('hemograma', 40),
             ('terceiros', 150), ('passado', 220), ('hipotetico', 180), ('negacao', 300)]
    FATOR = max(1, round(POOL / TAMANHO))
    def sortear(fator):
        escolhidos = {}; triagem = 0
        def pega(cands, n, motivo):
            nonlocal triagem
            cands = [i for i in cands if i not in escolhidos]; random.shuffle(cands)
            # metade trechos médios, metade curtos; modelos de triagem (texto repetitivo) limitados
            longos = [i for i in cands if len(banco[i][0].split()) >= 30]; curtos = [i for i in cands if len(banco[i][0].split()) < 30]
            ordem = [x for par in zip(longos, curtos) for x in par] + longos[len(curtos):] + curtos[len(longos):]
            for i in ordem:
                if n <= 0: break
                if 'triagem' in banco[i][4]:
                    if triagem >= 60 * fator: continue
                    triagem += 1
                escolhidos[i] = motivo; n -= 1
        for cat, n in COTAS: pega([i for i, b in enumerate(banco) if cat in b[4]], n * fator, cat)
        porq = 52 * fator      # os critérios de TEXTO (secreção, ferida, imagem, consciência…) são onde o modelo mais importa
        for q in perguntas: pega([i for i, b in enumerate(banco) if q['id'] in b[1] and not b[2]], porq, 'gatilho:' + q['id'])
        total = TAMANHO * fator
        pega(range(len(banco)), max(0, total - len(escolhidos)), 'acaso')
        return escolhidos
    random.seed(20261215); escolhidos = sortear(1)
    random.seed(20261216); reserva = sortear(FATOR)          # o conjunto maior, de onde saem treino extra e o teste humano
    for i in escolhidos: reserva.pop(i, None)
    os.makedirs(SAIDA, exist_ok=True)
    with open(os.path.join(SAIDA, 'reserva.jsonl'), 'w', encoding='utf-8') as f, open(os.path.join(SAIDA, 'chave-local-reserva.jsonl'), 'w', encoding='utf-8') as fk:
        for i, motivo in list(reserva.items())[:POOL - TAMANHO]:
            fid = 'R' + secrets.token_hex(5)
            f.write(json.dumps({'id': fid, 'texto': banco[i][0], 'motivo': motivo}, ensure_ascii=False) + '\n')
            fk.write(json.dumps({'id': fid, 'evolucao': banco[i][3]}, ensure_ascii=False) + '\n')
    os.makedirs(SAIDA, exist_ok=True)
    itens = list(escolhidos.items()); random.shuffle(itens)
    residuo = collections.Counter()
    with open(os.path.join(SAIDA, 'frases.jsonl'), 'w', encoding='utf-8') as f, open(os.path.join(SAIDA, 'chave-local.jsonl'), 'w', encoding='utf-8') as fk:
        for i, motivo in itens:
            s, g, neg, ide, cats = banco[i]; fid = 'F' + secrets.token_hex(5)
            f.write(json.dumps({'id': fid, 'texto': s, 'motivo': motivo}, ensure_ascii=False) + '\n')
            fk.write(json.dumps({'id': fid, 'evolucao': ide, 'motivo': motivo}, ensure_ascii=False) + '\n')
            # auditoria do que sobrou: nome do cadastro que não é palavra comum; maiúscula no meio da frase; dígitos longos
            for w in PALAVRA.findall(s):
                k = chave(w)
                if len(k) >= 3 and k not in SEMPRE_FICA and (k in CIDADES or (k in nomes and k not in comuns and k not in clinico)): residuo['nome de cadastro fora do dicionário'] += 1
            if re.search(r"\d{7,}", s): residuo['número com 7+ dígitos'] += 1
            if re.search(r"\b\d{1,2}/\d{1,2}/\d{2,4}\b", s): residuo['data completa'] += 1
            if '@' in s: residuo['e-mail'] += 1
            for marca in ('[NOME]', '[REG]', '[TEL]', '[DATA]', '[NUM]', '[D'): 
                if marca in s: estat['trechos com ' + marca + (']' if marca == '[D' else '')] += 1
    amostra = random.sample(itens, min(300, len(itens)))
    with open(os.path.join(SAIDA, 'conferencia.html'), 'w', encoding='utf-8') as f:
        f.write('<!doctype html><meta charset="utf-8"><title>Conferência da anonimização</title><style>body{font:15px/1.5 sans-serif;max-width:900px;margin:24px auto;padding:0 16px}li{margin:10px 0}mark{background:#ffe08a}</style>'
                '<h1>Conferência da anonimização (300 trechos sorteados)</h1><p>Procure nome de pessoa, de lugar, número de documento ou qualquer coisa que identifique alguém. O que foi trocado aparece marcado. Este arquivo fica só neste computador.</p><ol>')
        for i, _ in amostra:
            f.write('<li>' + re.sub(r"(\[[A-Z0-9+\-]+\])", r"<mark>\1</mark>", html.escape(banco[i][0])) + '</li>')
        f.write('</ol>')
    print('trechos na amostra:', len(itens))
    for k, v in estat.most_common(): print('  ', k, v)
    por = collections.Counter(m.split(':')[0] for _, m in itens); print('escolhidos por:', dict(por)); print('reserva:', len(reserva))
    tam = sorted(len(banco[i][0].split()) for i, _ in itens); print('palavras por trecho: mediana', tam[len(tam)//2], 'p95', tam[int(.95*len(tam))], 'máx', tam[-1])
    if DEPURA is not None:
        print('removidas que NÃO são nome de cadastro (mais comuns):', [(k[5:], v) for k, v in DEPURA.most_common(4000) if k.startswith('fora:')][:70])
        print('removidas que colidem com cadastro (só as muito frequentes):', [(k[9:], v) for k, v in DEPURA.most_common(400) if k.startswith('cadastro:') and v >= 150][:60])
    print('RESÍDUO (deve ser zero):', dict(residuo) or 'nada')

if __name__ == '__main__': main()
