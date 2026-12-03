/* ---- Fichas de critério da ANVISA para a IA local (01/12/2026) ----
   Ideia da CCIH: em vez de o modelo ler o dossiê e DECIDIR tudo de uma vez (ele oscilava de
   rodada para rodada), ele só PREENCHE uma ficha — cada elemento do critério com presente /
   ausente / sem_dado, o dia e o trecho que comprova — e quem decide é este código, seguindo a
   árvore: tempo (admissão, janela) → critério laboratorial → sintomas → febre → dispositivo.
   As três rodadas votam ELEMENTO a elemento (votarFichas). Regras = resumo dos Critérios
   Diagnósticos de IRAS da ANVISA; a CCIH valida (a traqueobronquite, em especial).

   Puro: sem DOM, testável em Node. */

const _semAcentoCriterio = v => String(v == null ? '' : v).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/* Topografia da suspeita → ficha */
function fichaDaTopografia(topografia) {
  const t = _semAcentoCriterio(topografia);
  if (/\bisc\b|sitio cirurg|ferida operat|incisional|orgao.?espaco|orgao.?cavidade/.test(t)) return 'isc';
  if (/\bitu\b|urin|cateter vesical|sonda vesical/.test(t)) return 'itu';
  if (/ipcs|corrente sangu|bacteremi|sepse.*cateter|sangue/.test(t)) return 'ipcs';
  if (/pneumon|\bpav\b|pulmon|traqueobronq|respirat/.test(t)) return 'respiratoria';
  return 'outra';
}

/* Elementos de cada ficha: [chave, pergunta]. Comuns a todas: o bloco da admissão. */
const ELEMENTOS_ADMISSAO = [
  ['admissao_mesma_sindrome', 'Em D1–D2 o paciente JÁ tinha infecção do MESMO sítio da suspeita (diagnóstico médico, sinais do sítio, antibiótico terapêutico para esse sítio ou cultura do mesmo sítio)?'],
  ['evolucoes_na_janela', 'Há evoluções clínicas escritas nos dias da janela de infecção (3 dias antes a 3 dias depois da cultura/suspeita)?']
];
/* Fichas pela NT GVIMS/GGTES/DIRE3/ANVISA nº 03/2026 (02/01/2026), critérios por idade:
   ITU-AC: adulto e criança > 3 anos (Critério 1) × criança > 28 dias e ≤ 3 anos (Critério 2);
   PAV: adulto e criança > 1 ano (Crit. 1) × > 28 dias e ≤ 1 ano (Crit. 2) × neonatal (Quadro 27);
   IPCSL por contaminante: > 1 ano (Crit. 2) × > 28 dias e ≤ 1 ano (Crit. 3). Quem está na UTI
   neonatal segue o critério NEONATAL mesmo com > 28 dias (nota da NT). As perguntas mudam o
   limiar conforme a faixa (perguntasDaFicha); os elementos são os mesmos para o voto. */
const FICHAS_ANVISA = {
  itu: { rotulo: 'Infecção do trato urinário', elementos: [
    ['urocultura_criterio', 'A urocultura tem ≥ 10^5 UFC/mL e no máximo 2 espécies? Responda "presente" SÓ se o trecho citar a contagem (UFC); sem contagem no dossiê = sem_dado; > 2 espécies ou contagem menor = ausente'],
    ['febre', 'Febre (temperatura > 38 °C) nos dias da janela?'],
    ['hipotermia', 'Hipotermia (temperatura < 35 °C) nos dias da janela?'],
    ['dor_suprapubica_lombar', 'Dor ou desconforto suprapúbico ou lombar (ou punho-percussão positiva) nos dias da janela?'],
    ['hematuria', 'Hematúria nos dias da janela?'],
    ['sintoma_miccional', 'Urgência miccional, aumento da frequência miccional ou disúria nos dias da janela?'],
    ['sinais_lactente', 'Apneia, bradicardia, letargia ou vômitos nos dias da janela?'],
    ['svd_mais_2_dias', 'Sonda vesical de demora em uso há mais de 2 dias na data da cultura (ou retirada na véspera)?']] },
  ipcs: { rotulo: 'Infecção primária de corrente sanguínea', elementos: [
    ['hemoculturas_separadas_mesmo_germe', 'Há DUAS ou mais hemoculturas de coletas separadas com o mesmo germe (mesmo dia ou dia seguinte)?'],
    ['febre_calafrio_hipotensao', 'Febre (> 38 °C), calafrios ou hipotensão nos dias da janela?'],
    ['hipotermia_apneia_bradicardia', 'Hipotermia (< 35 °C), apneia ou bradicardia nos dias da janela?'],
    ['outro_foco_mesmo_germe', 'O mesmo germe foi isolado em outro sítio com infecção comprovada (urina, pulmão, ferida, abdome, pele) — bacteremia secundária?'],
    ['cvc_mais_2_dias', 'Cateter central em uso há mais de 2 dias na data da hemocultura (ou retirado na véspera)?']] },
  respiratoria: { rotulo: 'Pneumonia / PAV', elementos: [
    ['imagem_nova', 'Laudo ou descrição de imagem (raio-X, tomografia) com infiltrado, opacificação/consolidação, cavitação ou pneumatocele NOVO, persistente ou progressivo na janela? (ausente se a imagem descrita não tem esses achados; sem_dado se não há descrição de imagem)'],
    ['febre', 'Febre (> 38 °C) nos dias da janela?'],
    ['hipotermia', 'Hipotermia (< 36 °C) nos dias da janela?'],
    ['leucocitos_alterados', 'Leucopenia (< 4.000) ou leucocitose (> 12.000; em criança ≤ 14 anos ≥ 15.000 com desvio à esquerda) nos dias da janela? Cite o valor.'],
    ['alteracao_consciencia', 'Alteração do nível de consciência sem outra causa aparente, em paciente ≥ 70 anos?'],
    ['secrecao_purulenta_nova', 'Surgimento de secreção purulenta, mudança das características da secreção (cor, consistência, odor, quantidade) ou aumento da secreção/da necessidade de aspiração?'],
    ['dispneia_taquipneia_apneia', 'Apneia, taquipneia, dispneia, batimento de asa de nariz, tiragem ou gemência (episódio novo ou com agravamento)?'],
    ['tosse', 'Tosse (episódio novo ou com agravamento)?'],
    ['ausculta_alterada', 'Ausculta com sibilos, roncos ou estertores (episódio novo ou com agravamento)?'],
    ['piora_troca_gasosa', 'Piora da troca gasosa: dessaturação, aumento da demanda de oxigênio ou dos parâmetros ventilatórios, por pelo menos 2 dias?'],
    ['frequencia_cardiaca_alterada', 'Bradicardia (< 100 bpm) ou taquicardia (> 170 bpm; em recém-nascido > 160 bpm)?'],
    ['vm_mais_2_dias', 'Ventilação mecânica há mais de 2 dias na data do evento (ou retirada na véspera)?']] },
  isc: { rotulo: 'Infecção de sítio cirúrgico', elementos: [
    ['cirurgia_no_prazo', 'Houve cirurgia até 30 dias antes (90 dias se implante/prótese) da suspeita, no mesmo sítio?'],
    ['drenagem_purulenta', 'Drenagem purulenta da incisão, de dreno ou de órgão/cavidade?'],
    ['cultura_assetica', 'Cultura positiva de secreção/tecido do sítio obtida de forma asséptica (punção, intraoperatória, fragmento)?'],
    ['deiscencia_sinais', 'Deiscência ou abertura deliberada da ferida com dor, edema, calor ou hiperemia?'],
    ['diagnostico_medico', 'O médico (cirurgião ou assistente) diagnosticou infecção da ferida/sítio cirúrgico?']] },
  outra: { rotulo: 'Outras topografias', elementos: [
    ['sinais_locais', 'Sinais locais de infecção do sítio (dor, calor, rubor, edema, secreção, abscesso) nos dias da janela?'],
    ['exame_compativel', 'Cultura ou imagem compatível com infecção desse sítio?'],
    ['diagnostico_medico', 'O médico registrou infecção desse sítio?']] }
};

/* Na faixa NEONATAL, a PAV usa instabilidade térmica (> 37,5 °C ou < 36 °C) e hemograma com
   ≥ 3 parâmetros alterados (Quadro 27) — a pergunta muda para o modelo procurar isso. */
const PERGUNTAS_NEONATAIS = {
  febre: 'Instabilidade térmica: temperatura > 37,5 °C sem outra causa conhecida, nos dias da janela?',
  hipotermia: 'Instabilidade térmica: temperatura < 36 °C sem outra causa conhecida, nos dias da janela?',
  leucocitos_alterados: 'Hemograma com 3 ou mais parâmetros alterados (escore hematológico neonatal) nos dias da janela?'
};

/* ---- Faixa etária (código, não modelo) ----
   O cadastro não tem data de nascimento: a idade sai do texto das evoluções ("[PACIENTE], 69
   anos", "Idade: 4a", "3 meses de vida", "12 dias de vida", "RN") e do setor. UTI neonatal =
   critério neonatal, qualquer que seja a idade (nota da NT 03/2026). Devolve { faixa, idade, fonte }:
   faixa = neonatal | lactente (> 28 d e ≤ 1 a) | crianca_ate3 (> 1 e ≤ 3 a) | crianca (> 3 e < 15 a) |
   adulto | pediatrica_sem_idade. */
function faixaEtaria(textos, setores) {
  const setor = _semAcentoCriterio((setores || []).join(' | '));
  const r = _faixaPeloTexto(textos, setor);
  /* UTI neonatal (aqui é MISTA, "Neonatal / Pediátrica"): critério neonatal para quem tem até 1
     ano ou idade não escrita (prematuro que continua na unidade); criança maior segue a idade */
  if (/neonat/.test(setor) && (!r || ['neonatal', 'lactente'].includes(r.faixa))) return { faixa: 'neonatal', idade: r ? r.idade : '', fonte: 'UTI neonatal' + (r ? ' · ' + r.fonte : '') };
  if (r) return r;
  if (/pediatr|bercario|menino jesus/.test(setor)) return { faixa: 'pediatrica_sem_idade', idade: '', fonte: 'setor pediátrico, idade não informada' };
  return { faixa: 'adulto', idade: '', fonte: 'presumida (setor adulto, idade não informada)' };
}
function _faixaPeloTexto(textos, setor) {
  const junto = (textos || []).join('\n');
  const t = _semAcentoCriterio(junto);
  let m;
  if ((m = /(\d{1,2})\s*dias de vida/.exec(t))) return { faixa: Number(m[1]) <= 28 ? 'neonatal' : 'lactente', idade: m[1] + ' dias', fonte: 'evolução' };
  if ((m = /(\d{1,2})\s*(?:meses|m)\s*(?:de vida|de idade)/.exec(t)) || (m = /idade[:\s]*(\d{1,2})\s*m(?:eses)?\b/.exec(t))) {
    const meses = Number(m[1]);
    return { faixa: meses <= 12 ? 'lactente' : meses <= 36 ? 'crianca_ate3' : 'crianca', idade: meses + ' meses', fonte: 'evolução' };
  }
  if ((m = /\[paciente\]\s*,?\s*(\d{1,3})\s*anos/.exec(t)) || (m = /idade[:\s]*(\d{1,3})\s*a(?:nos)?\b/.exec(t)) || (m = /(\d{1,3})\s*anos de idade/.exec(t))) {
    const anos = Number(m[1]);
    if (anos > 0 && anos < 120) return { faixa: anos <= 1 ? 'lactente' : anos <= 3 ? 'crianca_ate3' : anos < 15 ? 'crianca' : 'adulto', idade: anos + ' anos', fonte: 'evolução' };
  }
  if (/\brn\b|recem.nascid/.test(t) && /pediatr|bercario|alojamento|neonat/.test(setor)) return { faixa: 'neonatal', idade: 'RN', fonte: 'evolução (RN)' };
  return null;
}
const ROTULO_FAIXA = { neonatal: 'neonatal', lactente: '> 28 dias e ≤ 1 ano', crianca_ate3: '> 1 e ≤ 3 anos', crianca: '> 3 e < 15 anos', adulto: 'adulto', pediatrica_sem_idade: 'pediátrica, idade não informada' };

const VALORES_ELEMENTO = ['presente', 'ausente', 'sem_dado'];

function perguntasDaFicha(ficha, faixa) {
  return elementosDaFicha(ficha).map(([k, p]) => [k, faixa === 'neonatal' && ficha === 'respiratoria' && PERGUNTAS_NEONATAIS[k] ? PERGUNTAS_NEONATAIS[k] : p]);
}
function elementosDaFicha(ficha) { return ELEMENTOS_ADMISSAO.concat((FICHAS_ANVISA[ficha] || FICHAS_ANVISA.outra).elementos); }

/* Esquema JSON para o "format" do Ollama (saída estruturada). */
function esquemaJsonDaFicha(ficha) {
  const props = {};
  for (const [k] of elementosDaFicha(ficha)) {
    props[k] = { type: 'object', properties: { valor: { type: 'string', enum: VALORES_ELEMENTO }, dia: { type: 'string' }, trecho: { type: 'string' } },
      required: ['valor', 'dia', 'trecho'] };
  }
  return { type: 'object', properties: props, required: Object.keys(props) };
}

/* Instrução do modelo para a ficha: ele só PREENCHE — não decide. */
function promptDaFicha(ficha, faixa) {
  const linhas = perguntasDaFicha(ficha, faixa).map(([k, p]) => `- ${k}: ${p}`).join('\n');
  return `# Tarefa: preencher a ficha de verificação de uma suspeita de IRAS (${(FICHAS_ANVISA[ficha] || FICHAS_ANVISA.outra).rotulo})

Você recebe a SUSPEITA (topografia, data, cultura que motivou) e o dossiê da internação. NÃO decida se é infecção: apenas verifique, um a um, os elementos abaixo, olhando os dias da JANELA DE INFECÇÃO (3 dias antes a 3 dias depois da cultura ou da data da suspeita) e, para o bloco da admissão, D1–D2. D1 = dia da internação.

Para cada elemento responda:
- valor: "presente" (o dossiê mostra que existiu), "ausente" (o dossiê mostra que NÃO existiu — ex.: evoluções da janela dizem "afebril", "sem queixas", imagem "sem alterações novas"), ou "sem_dado" (o dossiê não traz informação para saber — ex.: nenhuma evolução naqueles dias, nenhum laudo de imagem).
- dia: "Dn" do achado (ou "" se sem_dado).
- trecho: o trecho COPIADO EXATAMENTE do dossiê que sustenta o valor — TAMBÉM para "ausente" (ex.: "Afebril. Nega queixas", "RX sem novos infiltrados"). Sem trecho, o valor não é aceito: use "sem_dado". Não invente.

Elementos:
${linhas}

Responda SOMENTE com o JSON da ficha.`;
}

/* Lê a ficha do modelo (JSON, tolerante a texto em volta); elemento faltando = sem_dado. */
function lerFicha(texto, ficha) {
  let obj = {};
  const t = String(texto || '');
  try { obj = JSON.parse(t); }
  catch (e) { const m = /\{[\s\S]*\}/.exec(t); if (m) { try { obj = JSON.parse(m[0]); } catch (e2) { obj = {}; } } }
  const saida = {};
  for (const [k] of elementosDaFicha(ficha)) {
    const e = obj && obj[k];
    let valor = e && VALORES_ELEMENTO.includes(String(e.valor || '').trim()) ? String(e.valor).trim() : 'sem_dado';
    const trecho = e && e.trecho ? String(e.trecho).trim() : '';
    /* sem trecho citado, não há prova: "presente" ou "ausente" sem evidência vira sem_dado
       (1ª rodada da ficha: "imagem sem infiltrado novo" marcado sem trecho nenhum) */
    if (valor !== 'sem_dado' && trecho.length < 4) valor = 'sem_dado';
    saida[k] = { valor, dia: e && e.dia ? String(e.dia) : '', trecho };
  }
  return saida;
}

/* Votação por ELEMENTO entre rodadas: maioria; empate entre presente e ausente vira sem_dado
   (o conservador). */
function votarFichas(fichas, ficha) {
  const lista = (fichas || []).filter(Boolean);
  const saida = {};
  for (const [k] of elementosDaFicha(ficha)) {
    const votos = lista.map(f => (f[k] || {}).valor || 'sem_dado');
    const n = v => votos.filter(x => x === v).length;
    let valor = 'sem_dado';
    for (const v of VALORES_ELEMENTO) if (n(v) * 2 > votos.length) valor = v;
    const exemplo = lista.find(f => (f[k] || {}).valor === valor) || {};
    saida[k] = { valor, dia: (exemplo[k] || {}).dia || '', trecho: (exemplo[k] || {}).trecho || '', votos };
  }
  return saida;
}

/* Gravidade dentro do mesmo sítio: usa gravidadeTopografia de importacao.js (a mesma da fusão de
   duplicatas — ISC órgão/espaço > profunda > superficial; PAV > pneumonia > traqueobronquite; IPCS
   laboratorial > clínica; ITU com sonda > sem). NT 03/2026: "sempre computar e notificar a infecção
   do plano mais profundo"; a CCIH aplica o mesmo à traqueobronquite × pneumonia (03/12/2026). Uma
   suspeita MAIS grave que a já confirmada no mesmo sítio não é IRAS nova nem se descarta: é
   agravamento — reclassifica o caso existente. */
const _gravidade = t => (typeof gravidadeTopografia === 'function' ? gravidadeTopografia(t) : 0);

/* D1 = chegada ao hospital, emergência incluída (decisão da CCIH, 03/12/2026); sem o fato, o dia
   da internação. Reinternação precoce (altaAnterior) não é "presente na admissão". */
function _diaChegadaCriterio(fx) { return fx.diaDesdeChegada != null ? fx.diaDesdeChegada : fx.diaCultura; }

/* ---- Fase 1: triagem TEMPORAL (03/12/2026, ideia da CCIH) ----
   Para DESCARTAR bastam poucos dados, e todos estão no banco — o código responde na hora, sem o
   modelo. Só se nada aqui descartar a suspeita segue para a ficha completa (fase 2, com o modelo).
   fatos (do código): diaCultura; cirurgiaNoPrazo / cirurgiaDescricao (ISC);
   infeccaoAnterior { id, topografia, data, dias } — IRAS CONFIRMADA do mesmo sítio até 13 dias
   antes NA MESMA INTERNAÇÃO (Prazo para Infecções de Repetição, PIR, de 14 dias da NT 03/2026 —
   não se aplica à ISC, que tem período de vigilância de 30/90 dias pela cirurgia);
   culturaMesmoSitioD1D2 { germe, material, dia }. */
function triagemTemporal(ficha, fatos) {
  const fx = fatos || {};
  const passos = [];
  const fim = (decisao, motivo) => ({ decisao, motivo, passos, fase: 'triagem', aplicaveis: [] });
  if (ficha !== 'isc') {
    if (_diaChegadaCriterio(fx) != null && _diaChegadaCriterio(fx) <= 2 && !fx.altaAnterior) { passos.push(`tempo: cultura/suspeita em D${_diaChegadaCriterio(fx)} (D1–D2 desde a chegada) → presente na admissão`); return fim('descartar', 'presente na admissão'); }
    passos.push(fx.diaCultura != null ? `tempo: evento em D${_diaChegadaCriterio(fx)} (D3 ou depois)` : 'tempo: dia do evento desconhecido');
    const c = fx.culturaMesmoSitioD1D2;
    if (c) { passos.push(`admissão: cultura do MESMO sítio já positiva em D${c.dia} — ${c.germe} em ${c.material} → a infecção veio da admissão`); return fim('descartar', 'presente na admissão'); }
    passos.push('admissão: nenhuma cultura positiva do mesmo sítio em D1–D2');
  }
  const a = fx.infeccaoAnterior;
  const prazo = ficha === 'isc' ? 'no período de vigilância da cirurgia' : 'em até 14 dias, na mesma internação (PIR)';
  if (a) {
    const nAnt = _gravidade(a.topografia), nAtual = _gravidade(fx.topografiaAtual);
    const quando = `${a.id} (${a.topografia}, ${String(a.data).split('-').reverse().join('/')}) confirmada ${a.dias} dia(s) antes`;
    if (nAnt && nAtual && nAtual > nAnt) {
      passos.push(`agravamento: ${quando}; a suspeita atual (${fx.topografiaAtual}) é MAIS grave no mesmo sítio — não é IRAS nova: se o critério fechar, reclassificar ${a.id}`);
      return { decisao: 'seguir', motivo: '', passos, fase: 'triagem', agravamentoDe: a };
    }
    passos.push(`mesmo sítio ${prazo}: ${quando} — a suspeita atual não é mais grave → MESMA infecção`);
    return fim('descartar', 'mesma infecção');
  }
  passos.push(`nenhuma IRAS confirmada do mesmo sítio ${prazo}`);
  if (ficha === 'isc') {
    if (fx.cirurgiaNoPrazo === false) { passos.push('cirurgia: nenhuma no cadastro nos 30 dias antes (90 com implante) → não é ISC desta instituição'); return fim('descartar', 'não hospitalar'); }
    passos.push(fx.cirurgiaNoPrazo ? `cirurgia no prazo: ${fx.cirurgiaDescricao || 'sim'}` : 'cirurgia: não verificável');
  }
  passos.push('a triagem temporal não descarta → ficha completa (fase 2)');
  return { decisao: 'seguir', motivo: '', passos, fase: 'triagem' };
}

/* Grupo de sítio da cultura correspondente a cada ficha (para a regra da cultura em D1–D2). */
const SITIO_DA_FICHA = { itu: 'urinaria', respiratoria: 'respiratoria', ipcs: 'corrente sanguinea', isc: 'pele/ferida' };

/* A ÁRVORE DE DECISÃO. `fatos` vêm do código (não do modelo): diaCultura (n da D da cultura ou
   da suspeita), agenteContaminante (bool), agenteNaHemocultura (bool). Devolve
   { decisao: 'descartar'|'confirmar'|'incerto', motivo, passos: [texto] } — os passos são o
   "grafo preenchido", para a equipe ver por onde a decisão passou. */
function decidirPelaFicha(ficha, fichaVotada, fatos) {
  let f = fichaVotada || {};
  const fx = fatos || {};
  const passos = [];
  const v = k => (f[k] || {}).valor || 'sem_dado';
  const pres = k => v(k) === 'presente', aus = k => v(k) === 'ausente';
  /* critérios que valem para ESTE paciente (faixa etária, sonda): o relatório só lista como
     "faltou" o que se aplica — apneia/letargia não faltam numa criança de 9 anos */
  let aplicaveis = null;
  const fim = (decisao, motivo) => ({ decisao, motivo, passos, aplicaveis });

  /* 1) TEMPO — presente na admissão (não vale para ISC: ela segue a data da cirurgia) */
  if (ficha !== 'isc') {
    if (_diaChegadaCriterio(fx) != null && _diaChegadaCriterio(fx) <= 2 && !fx.altaAnterior) { passos.push(`tempo: cultura/suspeita em D${_diaChegadaCriterio(fx)} (D1–D2) → presente na admissão`); return fim('descartar', 'presente na admissão'); }
    if (pres('admissao_mesma_sindrome')) { passos.push('tempo: a mesma infecção já estava em D1–D2 → presente na admissão'); return fim('descartar', 'presente na admissão'); }
    passos.push(fx.diaCultura != null ? `tempo: evento em D${_diaChegadaCriterio(fx)} (D3+) e sem a mesma infecção em D1–D2` : 'tempo: dia do evento desconhecido');
  }
  const semEvolucao = v('evolucoes_na_janela') !== 'presente';
  /* "ausente" só vale como ausência se havia evolução na janela; senão é falta de dado */
  const ausReal = k => aus(k) && !semEvolucao;

  const faixa = fx.faixa || 'adulto';
  const rotFaixa = (typeof ROTULO_FAIXA !== 'undefined' && ROTULO_FAIXA[faixa]) || faixa;
  /* conta critérios de uma lista: quantos presentes e quantos ainda PODERIAM estar (sem dado ou
     "ausente" sem evolução na janela) — só se descarta quando nem com eles o critério fecharia */
  const contar = grupos => {
    let pres_ = 0, possiveis = 0;
    for (const g of grupos) {
      const ks = Array.isArray(g) ? g : [g];
      if (ks.some(pres)) pres_++;
      else if (!ks.every(ausReal)) possiveis++;
    }
    return { pres: pres_, max: pres_ + possiveis };
  };

  if (ficha === 'itu') {
    if (faixa === 'neonatal') { passos.push('faixa neonatal: ITU neonatal segue o manual de neonatologia da ANVISA (fora da NT 03/2026)'); return fim('incerto', 'critério neonatal — a CCIH decide'); }
    /* "≥ 10^5" só vale com a contagem citada no trecho (o modelo marcava presente só com o germe) */
    const tr = String((f.urocultura_criterio || {}).trecho || '');
    if (pres('urocultura_criterio') && !/ufc|10\s*\^?\s*5|10⁵|100\.?000|10\s*e\s*5/i.test(tr)) f = { ...f, urocultura_criterio: { ...f.urocultura_criterio, valor: 'sem_dado' } };
    if (aus('urocultura_criterio')) { passos.push('laboratório: urocultura sem o critério (< 10^5 UFC/mL ou > 2 espécies)'); return fim('descartar', 'não preenche critério'); }
    passos.push(`laboratório: urocultura ${pres('urocultura_criterio') ? 'com ≥ 10^5 UFC/mL citado' : 'sem a contagem no dossiê'}`);
    const ate3 = ['lactente', 'crianca_ate3', 'pediatrica_sem_idade'].includes(faixa);
    const comSonda = pres('svd_mais_2_dias');
    /* urgência/frequência/disúria só contam SEM sonda (nota 1 da NT: só se removida na véspera) */
    const sinais = ['febre', 'dor_suprapubica_lombar', 'hematuria'].concat(comSonda ? [] : ['sintoma_miccional']).concat(ate3 ? ['hipotermia', 'sinais_lactente'] : []);
    aplicaveis = ['urocultura_criterio', 'svd_mais_2_dias'].concat(sinais);
    passos.push(`faixa: ${rotFaixa} (${fx.faixaFonte || '—'}) → sinais aceitos: ${sinais.join(', ')}${comSonda ? ' (sintoma miccional não conta com sonda em uso)' : ''}`);
    const presentes = sinais.filter(pres);
    if (presentes.length) {
      if (!pres('urocultura_criterio')) { passos.push(`sinais: ${presentes.join(', ')}, mas falta a contagem da urocultura`); return fim('incerto', 'falta a contagem da urocultura'); }
      passos.push(`sinais: ${presentes.join(', ')}${comSonda ? ' · SVD > 2 dias (ITU-AC)' : ''}`);
      return fim('confirmar', comSonda ? 'ITU associada a SVD' : 'ITU');
    }
    if (sinais.every(ausReal)) { passos.push('sinais: todos AUSENTES nas evoluções da janela → bacteriúria sem sintoma'); return fim('descartar', 'colonização'); }
    passos.push('sinais: sem dado suficiente na janela'); return fim('incerto', 'faltam dados de sinais/sintomas na janela');
  }

  if (ficha === 'ipcs') {
    if (pres('outro_foco_mesmo_germe')) { passos.push('foco: mesmo germe em infecção de outro sítio → bacteremia secundária'); return fim('descartar', 'secundária a outro sítio'); }
    if (fx.agenteContaminante) {
      if (faixa === 'neonatal') { passos.push('faixa neonatal: IPCS por contaminante segue o critério neonatal (Quadro 19 e manual de neonatologia)'); return fim('incerto', 'critério neonatal — a CCIH decide'); }
      const sinais = ['febre_calafrio_hipotensao'].concat(['lactente', 'pediatrica_sem_idade'].includes(faixa) ? ['hipotermia_apneia_bradicardia'] : []);
      if (aus('hemoculturas_separadas_mesmo_germe')) { passos.push('laboratório: contaminante comum de pele em hemocultura única'); return fim('descartar', 'contaminante'); }
      if (pres('hemoculturas_separadas_mesmo_germe') && sinais.some(pres)) { passos.push(`laboratório: contaminante em ≥ 2 hemoculturas + ${sinais.filter(pres).join(', ')} (faixa ${rotFaixa})`); return fim('confirmar', 'IPCS laboratorial (contaminante em 2 amostras)'); }
      if (pres('hemoculturas_separadas_mesmo_germe') && sinais.every(ausReal)) { passos.push('laboratório: contaminante em 2 amostras, sem sinal clínico na janela'); return fim('descartar', 'não preenche critério'); }
      passos.push('laboratório: contaminante, falta saber se houve 2ª amostra ou sinal clínico'); return fim('incerto', 'contaminante sem dados suficientes');
    }
    if (fx.agenteNaHemocultura) {
      if (v('outro_foco_mesmo_germe') === 'sem_dado') passos.push('foco: outro sítio com o mesmo germe não avaliável — conferir se é secundária');
      passos.push(`laboratório: patógeno reconhecido em hemocultura fecha IPCS${pres('cvc_mais_2_dias') ? ' · cateter central > 2 dias (IPCS-CVC)' : ''}`);
      return fim('confirmar', pres('cvc_mais_2_dias') ? 'IPCS associada a CVC' : 'IPCS laboratorial');
    }
    passos.push('laboratório: hemocultura não identificada no dossiê'); return fim('incerto', 'sem hemocultura identificada');
  }

  if (ficha === 'respiratoria') {
    if (faixa === 'pediatrica_sem_idade') { passos.push('faixa: pediátrica sem idade — os critérios mudam com a idade (> 1 ano, ≤ 1 ano, neonatal)'); return fim('incerto', 'idade não informada — a CCIH decide'); }
    if (aus('imagem_nova')) { passos.push('imagem: sem infiltrado/consolidação/cavitação novo ou progressivo'); return fim('descartar', 'não preenche critério'); }
    const pav = pres('vm_mais_2_dias');
    let resultado;
    if (faixa === 'lactente' || faixa === 'neonatal') {
      /* Crit. 2 (> 28 d e ≤ 1 a) e Quadro 27 (neonatal): troca gasosa obrigatória + ≥ 3 de 7 */
      const grupos = [['febre', 'hipotermia'], 'leucocitos_alterados', 'secrecao_purulenta_nova', 'dispneia_taquipneia_apneia', 'ausculta_alterada', 'tosse', 'frequencia_cardiaca_alterada'];
      aplicaveis = ['imagem_nova', 'piora_troca_gasosa', 'vm_mais_2_dias'].concat(grupos.flat());
      const c = contar(grupos);
      passos.push(`faixa ${rotFaixa} (${fx.faixaFonte || '—'}): piora da troca gasosa ${v('piora_troca_gasosa')} + ${c.pres} de 7 sinais (precisa de 3)`);
      if (pres('imagem_nova') && pres('piora_troca_gasosa') && c.pres >= 3) resultado = 'confirmar';
      else if (ausReal('piora_troca_gasosa') || c.max < 3) resultado = 'descartar';
    } else {
      /* Crit. 1 (adulto e criança > 1 ano): ≥ 1 sistêmico + ≥ 2 respiratórios */
      aplicaveis = ['imagem_nova', 'vm_mais_2_dias', 'febre', 'leucocitos_alterados', 'secrecao_purulenta_nova', 'dispneia_taquipneia_apneia', 'tosse', 'ausculta_alterada', 'piora_troca_gasosa']
        .concat(/(\d{2,3}) anos/.test(fx.faixaFonte || '') && Number((fx.faixaFonte.match(/(\d{2,3}) anos/) || [])[1]) >= 70 ? ['alteracao_consciencia'] : []);
      const sist = contar(['febre', 'leucocitos_alterados', 'alteracao_consciencia']);
      const resp = contar(['secrecao_purulenta_nova', ['dispneia_taquipneia_apneia', 'tosse'], 'ausculta_alterada', 'piora_troca_gasosa']);
      passos.push(`faixa ${rotFaixa} (${fx.faixaFonte || '—'}): ${sist.pres} sinal(is) sistêmico(s) (precisa de 1) + ${resp.pres} respiratório(s) (precisa de 2)`);
      if (pres('imagem_nova') && sist.pres >= 1 && resp.pres >= 2) resultado = 'confirmar';
      else if (sist.max < 1 || resp.max < 2) resultado = 'descartar';
    }
    if (resultado === 'confirmar') { passos.push(`imagem nova + critério clínico completo${pav ? ' · VM > 2 dias (PAV)' : ''}`); return fim('confirmar', pav ? 'PAV' : 'pneumonia'); }
    if (resultado === 'descartar') { passos.push('os sinais clínicos exigidos estão AUSENTES nas evoluções da janela'); return fim('descartar', 'não preenche critério'); }
    if (!pres('imagem_nova')) { passos.push('sem laudo/descrição de imagem no dossiê'); return fim('incerto', 'falta laudo de imagem'); }
    passos.push('imagem nova, mas faltam sinais documentados para fechar'); return fim('incerto', 'critério incompleto');
  }

  if (ficha === 'isc') {
    /* cirurgia no prazo é dado ESTRUTURADO: quando o código sabe (fatos.cirurgiaNoPrazo), vale
       ele e não o modelo — na 1ª rodada da ficha o modelo negou uma artrodese de 17 dias antes */
    if (typeof fx.cirurgiaNoPrazo === 'boolean') {
      f = { ...f, cirurgia_no_prazo: { valor: fx.cirurgiaNoPrazo ? 'presente' : 'ausente', trecho: 'cadastro de cirurgias' } };
      passos.push(fx.cirurgiaNoPrazo ? `tempo: cirurgia no prazo pelo cadastro (${fx.cirurgiaDescricao || ''})` : 'tempo: nenhuma cirurgia no prazo no cadastro');
    }
    if (aus('cirurgia_no_prazo')) { passos.push('tempo: sem cirurgia no prazo (30 d / 90 d com implante)'); return fim('descartar', 'não hospitalar'); }
    const algum = ['drenagem_purulenta', 'cultura_assetica', 'deiscencia_sinais', 'diagnostico_medico'].filter(pres);
    if (algum.length) { passos.push('tempo: cirurgia no prazo; critério: ' + algum.join(', ')); return fim('confirmar', 'ISC'); }
    if (['drenagem_purulenta', 'cultura_assetica', 'deiscencia_sinais', 'diagnostico_medico'].every(ausReal)) { passos.push('critério: nenhum elemento de ISC nas evoluções da janela'); return fim('descartar', 'não preenche critério'); }
    passos.push('critério: sem dado suficiente'); return fim('incerto', 'faltam dados da ferida');
  }

  /* outras topografias: só confirma com os três elementos; descarta se tudo ausente */
  if (['sinais_locais', 'exame_compativel', 'diagnostico_medico'].every(pres)) { passos.push('sinais locais + exame + diagnóstico médico'); return fim('confirmar', 'outra topografia'); }
  if (['sinais_locais', 'diagnostico_medico'].every(ausReal)) { passos.push('sem sinais locais nem diagnóstico na janela'); return fim('descartar', 'não preenche critério'); }
  passos.push('topografia sem ficha específica: a CCIH decide'); return fim('incerto', 'sem ficha específica');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { triagemTemporal, SITIO_DA_FICHA, fichaDaTopografia, faixaEtaria, ROTULO_FAIXA, perguntasDaFicha, FICHAS_ANVISA, ELEMENTOS_ADMISSAO, elementosDaFicha, esquemaJsonDaFicha, promptDaFicha, lerFicha, votarFichas, decidirPelaFicha };
}
