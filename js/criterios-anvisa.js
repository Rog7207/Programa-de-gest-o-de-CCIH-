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
const FICHAS_ANVISA = {
  itu: { rotulo: 'Infecção do trato urinário', elementos: [
    ['urocultura_criterio', 'A urocultura tem ≥ 10^5 UFC/mL e no máximo 2 espécies? (ausente se o laudo diz contagem menor ou > 2 espécies; sem_dado se o laudo não traz a contagem)'],
    ['febre', 'Febre > 38 °C nos dias da janela (evolução ou sinais vitais)?'],
    ['sintoma_urinario', 'Urgência, polaciúria, disúria, dor suprapúbica, dor lombar ou punho-percussão positiva nos dias da janela?'],
    ['svd_mais_2_dias', 'Sonda vesical de demora em uso há mais de 2 dias na data da cultura (ou retirada na véspera)?']] },
  ipcs: { rotulo: 'Infecção primária de corrente sanguínea', elementos: [
    ['hemoculturas_separadas_mesmo_germe', 'Há DUAS ou mais hemoculturas de coletas separadas com o mesmo germe (mesmo dia ou dias seguidos)?'],
    ['febre_calafrio_hipotensao', 'Febre > 38 °C, calafrios ou hipotensão nos dias da janela?'],
    ['outro_foco_mesmo_germe', 'O mesmo germe foi isolado em outro sítio com infecção comprovada (urina, pulmão, ferida, abdome, pele) — bacteremia secundária?'],
    ['cvc_mais_2_dias', 'Cateter venoso central em uso há mais de 2 dias na data da hemocultura (ou retirado na véspera)?']] },
  respiratoria: { rotulo: 'Pneumonia / PAV / traqueobronquite', elementos: [
    ['imagem_nova', 'Laudo ou descrição de imagem (raio-X, tomografia) com infiltrado, consolidação ou cavitação NOVO ou PROGRESSIVO na janela? (ausente se a imagem descrita está inalterada ou sem infiltrado; sem_dado se não há descrição de imagem)'],
    ['febre', 'Febre > 38 °C sem outra causa nos dias da janela?'],
    ['leucocitose_leucopenia', 'Leucócitos > 12.000 ou < 4.000 nos dias da janela?'],
    ['secrecao_purulenta_nova', 'Secreção traqueal/escarro purulento NOVO, mudança do aspecto ou aumento da quantidade/aspiração?'],
    ['piora_respiratoria', 'Tosse, dispneia ou taquipneia novas ou piores, estertores/roncos novos, OU piora da troca gasosa (dessaturação, aumento de FiO2/PEEP/parâmetros)?'],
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
const VALORES_ELEMENTO = ['presente', 'ausente', 'sem_dado'];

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
function promptDaFicha(ficha) {
  const linhas = elementosDaFicha(ficha).map(([k, p]) => `- ${k}: ${p}`).join('\n');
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
  const fim = (decisao, motivo) => ({ decisao, motivo, passos });

  /* 1) TEMPO — presente na admissão (não vale para ISC: ela segue a data da cirurgia) */
  if (ficha !== 'isc') {
    if (fx.diaCultura != null && fx.diaCultura <= 2) { passos.push(`tempo: cultura/suspeita em D${fx.diaCultura} (D1–D2) → presente na admissão`); return fim('descartar', 'presente na admissão'); }
    if (pres('admissao_mesma_sindrome')) { passos.push('tempo: a mesma infecção já estava em D1–D2 → presente na admissão'); return fim('descartar', 'presente na admissão'); }
    passos.push(fx.diaCultura != null ? `tempo: evento em D${fx.diaCultura} (D3+) e sem a mesma infecção em D1–D2` : 'tempo: dia do evento desconhecido');
  }
  const semEvolucao = v('evolucoes_na_janela') !== 'presente';
  /* "ausente" só vale como ausência se havia evolução na janela; senão é falta de dado */
  const ausReal = k => aus(k) && !semEvolucao;

  if (ficha === 'itu') {
    if (aus('urocultura_criterio')) { passos.push('laboratório: urocultura sem o critério (< 10^5 ou > 2 espécies)'); return fim('descartar', 'não preenche critério'); }
    passos.push(`laboratório: urocultura ${pres('urocultura_criterio') ? 'com' : 'sem informação de'} contagem`);
    if (pres('febre') || pres('sintoma_urinario')) {
      if (!pres('urocultura_criterio')) { passos.push('sintomas presentes, mas falta a contagem da urocultura'); return fim('incerto', 'falta a contagem da urocultura'); }
      passos.push(`sintomas: ${[pres('febre') ? 'febre' : '', pres('sintoma_urinario') ? 'sintoma urinário' : ''].filter(Boolean).join(' + ')}${pres('svd_mais_2_dias') ? ' · SVD > 2 dias (ITU-AC)' : ''}`);
      return fim('confirmar', pres('svd_mais_2_dias') ? 'ITU associada a SVD' : 'ITU');
    }
    if (ausReal('febre') && ausReal('sintoma_urinario')) { passos.push('sintomas: febre e sintoma urinário AUSENTES nas evoluções da janela → bacteriúria sem sintoma'); return fim('descartar', 'colonização'); }
    passos.push('sintomas: sem dado suficiente na janela'); return fim('incerto', 'faltam dados de sintomas/febre na janela');
  }

  if (ficha === 'ipcs') {
    if (pres('outro_foco_mesmo_germe')) { passos.push('foco: mesmo germe em infecção de outro sítio → bacteremia secundária'); return fim('descartar', 'secundária a outro sítio'); }
    if (fx.agenteContaminante) {
      if (aus('hemoculturas_separadas_mesmo_germe')) { passos.push('laboratório: contaminante comum de pele em hemocultura única'); return fim('descartar', 'contaminante'); }
      if (pres('hemoculturas_separadas_mesmo_germe') && pres('febre_calafrio_hipotensao')) { passos.push('laboratório: contaminante em ≥ 2 hemoculturas + febre/calafrio/hipotensão'); return fim('confirmar', 'IPCS laboratorial (contaminante em 2 amostras)'); }
      if (pres('hemoculturas_separadas_mesmo_germe') && ausReal('febre_calafrio_hipotensao')) { passos.push('laboratório: contaminante em 2 amostras, sem sinal clínico na janela'); return fim('descartar', 'não preenche critério'); }
      passos.push('laboratório: contaminante, falta saber se houve 2ª amostra ou sinal clínico'); return fim('incerto', 'contaminante sem dados suficientes');
    }
    if (fx.agenteNaHemocultura) {
      if (v('outro_foco_mesmo_germe') === 'sem_dado') passos.push('foco: outro sítio com o mesmo germe não avaliável — conferir se é secundária');
      passos.push(`laboratório: patógeno reconhecido em hemocultura fecha IPCS${pres('cvc_mais_2_dias') ? ' · CVC > 2 dias (IPCS-CVC)' : ''}`);
      return fim('confirmar', pres('cvc_mais_2_dias') ? 'IPCS associada a CVC' : 'IPCS laboratorial');
    }
    passos.push('laboratório: hemocultura não identificada no dossiê'); return fim('incerto', 'sem hemocultura identificada');
  }

  if (ficha === 'respiratoria') {
    const sistemico = pres('febre') || pres('leucocitose_leucopenia');
    const respiratorios = ['secrecao_purulenta_nova', 'piora_respiratoria'].filter(pres).length;
    if (aus('imagem_nova')) {
      /* sem pneumonia; traqueobronquite (a validar pela CCIH): secreção purulenta nova + sinal sistêmico */
      if (pres('secrecao_purulenta_nova') && sistemico) { passos.push('imagem sem infiltrado novo; secreção purulenta nova + febre/leucocitose → traqueobronquite (regra a validar)'); return fim('incerto', 'possível traqueobronquite — a CCIH decide'); }
      passos.push('imagem: sem infiltrado novo ou progressivo'); return fim('descartar', 'não preenche critério');
    }
    if (pres('imagem_nova')) {
      if (sistemico && respiratorios >= 2) { passos.push(`imagem nova + ${pres('febre') ? 'febre' : 'leucócitos alterados'} + 2 sinais respiratórios${pres('vm_mais_2_dias') ? ' · VM > 2 dias (PAV)' : ''}`); return fim('confirmar', pres('vm_mais_2_dias') ? 'PAV' : 'pneumonia'); }
      if (ausReal('febre') && ausReal('leucocitose_leucopenia')) { passos.push('imagem nova, mas sem febre nem leucócitos alterados na janela'); return fim('descartar', 'não preenche critério'); }
      passos.push('imagem nova, faltam sinais sistêmicos/respiratórios documentados'); return fim('incerto', 'critério incompleto');
    }
    /* sem laudo de imagem: só descarta se TUDO o mais estiver documentadamente ausente */
    if (['febre', 'leucocitose_leucopenia', 'secrecao_purulenta_nova', 'piora_respiratoria'].every(ausReal)) { passos.push('sem laudo de imagem, e nenhum sinal sistêmico ou respiratório novo na janela'); return fim('descartar', 'não preenche critério'); }
    passos.push('sem laudo de imagem no dossiê'); return fim('incerto', 'falta laudo de imagem');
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
  module.exports = { fichaDaTopografia, FICHAS_ANVISA, ELEMENTOS_ADMISSAO, elementosDaFicha, esquemaJsonDaFicha, promptDaFicha, lerFicha, votarFichas, decidirPelaFicha };
}
