/* Radar de doenças de notificação compulsória.
   NÚCLEO PURO E TESTÁVEL (sem DOM): a UI fica em ui-notificaveis.js.

   O app NÃO notifica o SINAN — ele apenas SINALIZA um internado que parece ter agravo
   notificável e DOCUMENTA o que a CCIH fez (igual ao fluxo da IRAS digitada). A detecção é
   DETERMINÍSTICA: ou um microrganismo de cultura, ou um termo nomeado na evolução (negações
   tratadas). Nunca é diagnóstico — é um sinal para a fila "A notificar".

   A lista abaixo segue a Lista Nacional de Notificação Compulsória (Portaria de Consolidação
   GM/MS nº 5/2017, Anexo, com a redação da Portaria GM/MS nº 420/2022). PRAZO e composição
   devem ser CONFERIDOS pela CCIH contra a Portaria vigente e a lista estadual/municipal — é
   semente editável, não documento oficial. */

/* prazo: 'imediata' (24 h) | 'semanal'. grupo: 'infecciosa' | 'causa_externa' | 'ambiental' */
const LISTA_NOTIFICACAO_COMPULSORIA = [
  { nome: 'Acidente de trabalho com exposição a material biológico', cid: '', prazo: 'semanal', grupo: 'causa_externa' },
  { nome: 'Acidente de trabalho grave, fatal ou em menores', cid: '', prazo: 'semanal', grupo: 'causa_externa' },
  { nome: 'Acidente por animal peçonhento', cid: 'T63', prazo: 'semanal', grupo: 'causa_externa' },
  { nome: 'Acidente por animal potencialmente transmissor da raiva', cid: '', prazo: 'semanal', grupo: 'causa_externa' },
  { nome: 'Botulismo', cid: 'A05.1', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Cólera', cid: 'A00', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Coqueluche', cid: 'A37', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Dengue (casos)', cid: 'A90', prazo: 'semanal', grupo: 'infecciosa' },
  { nome: 'Dengue (óbitos e casos graves)', cid: 'A91', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Difteria', cid: 'A36', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Doença aguda pelo vírus Zika', cid: 'A92.8', prazo: 'semanal', grupo: 'infecciosa' },
  { nome: 'Doença aguda pelo vírus Zika em gestante', cid: 'A92.8', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Doença de Chagas aguda', cid: 'B57', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Doença de Creutzfeldt-Jakob', cid: 'A81.0', prazo: 'semanal', grupo: 'infecciosa' },
  { nome: 'Doença invasiva por Haemophilus influenzae', cid: 'A41.3', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Doença meningocócica e outras meningites', cid: 'A39', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Esquistossomose', cid: 'B65', prazo: 'semanal', grupo: 'infecciosa' },
  { nome: 'Evento de saúde pública (ESP) que constitua risco', cid: '', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Febre amarela', cid: 'A95', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Febre de chikungunya', cid: 'A92.0', prazo: 'semanal', grupo: 'infecciosa' },
  { nome: 'Febre do Nilo Ocidental e outras arboviroses', cid: 'A92.3', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Febre hemorrágica (arenavírus, ebola, marburg, lassa)', cid: 'A96', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Febre maculosa e outras riquetsioses', cid: 'A77', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Febre tifoide', cid: 'A01.0', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Hanseníase', cid: 'A30', prazo: 'semanal', grupo: 'infecciosa' },
  { nome: 'Hantavirose', cid: 'B33.4', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Hepatites virais', cid: 'B19', prazo: 'semanal', grupo: 'infecciosa' },
  { nome: 'HIV/AIDS', cid: 'B24', prazo: 'semanal', grupo: 'infecciosa' },
  { nome: 'HIV em gestante, parturiente ou puérpera e criança exposta', cid: 'Z21', prazo: 'semanal', grupo: 'infecciosa' },
  { nome: 'Influenza humana por novo subtipo', cid: 'J09', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Intoxicação exógena', cid: 'T65', prazo: 'semanal', grupo: 'ambiental' },
  { nome: 'Leishmaniose tegumentar americana', cid: 'B55.1', prazo: 'semanal', grupo: 'infecciosa' },
  { nome: 'Leishmaniose visceral', cid: 'B55.0', prazo: 'semanal', grupo: 'infecciosa' },
  { nome: 'Leptospirose', cid: 'A27', prazo: 'semanal', grupo: 'infecciosa' },
  { nome: 'Malária', cid: 'B54', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Monkeypox (mpox)', cid: 'B04', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Óbito infantil', cid: '', prazo: 'semanal', grupo: 'outro' },
  { nome: 'Óbito materno', cid: '', prazo: 'semanal', grupo: 'outro' },
  { nome: 'Peste', cid: 'A20', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Poliomielite / paralisia flácida aguda', cid: 'A80', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Raiva humana', cid: 'A82', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Rubéola', cid: 'B06', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Sarampo', cid: 'B05', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Sífilis adquirida', cid: 'A53.9', prazo: 'semanal', grupo: 'infecciosa' },
  { nome: 'Sífilis congênita', cid: 'A50', prazo: 'semanal', grupo: 'infecciosa' },
  { nome: 'Sífilis em gestante', cid: 'O98.1', prazo: 'semanal', grupo: 'infecciosa' },
  { nome: 'Síndrome da rubéola congênita', cid: 'P35.0', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Síndrome respiratória aguda grave (SRAG) por coronavírus / COVID-19', cid: 'U07.1', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Surto (de qualquer natureza, inclusive IRAS e DTHA)', cid: '', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Tétano acidental', cid: 'A35', prazo: 'semanal', grupo: 'infecciosa' },
  { nome: 'Tétano neonatal', cid: 'A33', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Toxoplasmose gestacional e congênita', cid: 'B58', prazo: 'semanal', grupo: 'infecciosa' },
  { nome: 'Tuberculose', cid: 'A15', prazo: 'semanal', grupo: 'infecciosa' },
  { nome: 'Varicela (caso grave internado ou óbito)', cid: 'B01', prazo: 'imediata', grupo: 'infecciosa' },
  { nome: 'Violência doméstica, sexual e/ou autoprovocada', cid: '', prazo: 'semanal', grupo: 'causa_externa' },
  { nome: 'Violência sexual e tentativa de suicídio', cid: '', prazo: 'imediata', grupo: 'causa_externa' },
  { nome: 'Varíola', cid: 'B03', prazo: 'imediata', grupo: 'infecciosa' }
];

const _agravoPorNome = new Map(LISTA_NOTIFICACAO_COMPULSORIA.map(a => [normalizarTexto(a.nome), a]));
function agravoNaLista(nome) { return _agravoPorNome.get(normalizarTexto(nome)) || null; }

/* Precaução indicada por agravo (liga ao vocabulário motivos_precaucao, que já existe). Só os
   transmissíveis em ambiente hospitalar entram aqui; o resto não pede isolamento. */
const PRECAUCAO_POR_AGRAVO = {
  'Tuberculose': 'aerossois',
  'Sarampo': 'aerossois',
  'Varicela (caso grave internado ou óbito)': 'aerossois',
  'Monkeypox (mpox)': 'contato',
  'Doença meningocócica e outras meningites': 'goticulas',
  'Doença invasiva por Haemophilus influenzae': 'goticulas',
  'Coqueluche': 'goticulas',
  'Difteria': 'goticulas',
  'Rubéola': 'goticulas',
  'Influenza humana por novo subtipo': 'goticulas',
  'Síndrome respiratória aguda grave (SRAG) por coronavírus / COVID-19': 'goticulas'
};
const PRECAUCAO_ROTULO = { aerossois: 'Precaução para aerossóis', goticulas: 'Precaução para gotículas', contato: 'Precaução de contato' };

/* ---- Detecção por CULTURA ---- */
/* Microrganismo (vocabulário) → agravo notificável. Conservador: só o que a espécie já basta
   para levantar a suspeita. Meningite é tratada à parte (qualquer germe no líquor). */
const AGRAVOS_POR_MICRORGANISMO = {
  'neisseria meningitidis': 'Doença meningocócica e outras meningites',
  'mycobacterium tuberculosis': 'Tuberculose',
  'haemophilus influenzae': 'Doença invasiva por Haemophilus influenzae'
};
/* Materiais de sítio estéril do SNC → qualquer crescimento sugere meningite/meningococcemia. */
const MATERIAIS_MENINGITE = new Set(['liquor', 'liquido cefalorraquidiano', 'lcr']);

/* Normalização que PRESERVA espaços (ao contrário de normalizarTexto, que os remove para casar
   vocabulário): aqui comparamos frases/nomes com espaço. Reaproveita textoEvolucaoNormalizado. */
function _norm(s) { return textoEvolucaoNormalizado(s); }

function _temGerme(resultado) {
  const r = _norm(resultado);
  return !!r && !/negativ|sem crescimento|ausencia de crescimento|nao houve crescimento/.test(r);
}

/* Devolve o agravo (objeto da LNC) sugerido por uma cultura, ou null. */
function agravoDaCultura(cultura) {
  if (!cultura) return null;
  const micro = _norm(cultura.Microrganismo);
  if (micro) {
    for (const [chave, agravo] of Object.entries(AGRAVOS_POR_MICRORGANISMO)) {
      if (micro.includes(chave)) return agravoNaLista(agravo);
    }
  }
  const material = _norm(cultura.Material);
  const sitio = _norm(cultura.Sitio);
  if ((MATERIAIS_MENINGITE.has(material) || MATERIAIS_MENINGITE.has(sitio)) && (_norm(cultura.Microrganismo) || _temGerme(cultura.Resultado))) {
    return agravoNaLista('Doença meningocócica e outras meningites');
  }
  return null;
}

/* ---- Detecção por EVOLUÇÃO (determinística, negações tratadas) ---- */
/* [agravo, regex, forte]. forte = o médico já NOMEOU a doença/confirmação; fraco = termo
   sugestivo. Reaproveita textoEvolucaoNormalizado e o placeholder de negação de importacao.js. */
/* Palavras-chave das doenças, para tratar a negação NAS DUAS ORDENS ("tuberculose descartada"
   e "descartada tuberculose") e, quando descartada, zerar TODAS as menções dela no texto. */
const _KW_DOENCAS = 'tuberculose|meningite|coqueluche|sarampo|rubeola|dengue|chikungunya|zika|leptospirose|febre amarela|hepatite|sifilis|hanseniase|tetano|difteria|raiva|malaria|covid-?19|covid|srag|colera|varicela|caxumba|botulismo';
const _NEG_ANTES = '(?:sem|nega|negou|negand[oa]|descartad[oa]|afastad[oa]|exclu[ií]d[oa]|ausencia de|nao (?:ha|tem|apresenta)|improvavel)\\s+(?:sinais? de |suspeita de |quadro de |hipotese de )?';
const _NEG_DEPOIS = '\\s+(?:foi |esta |estao |)?(?:descartad[oa]|afastad[oa]|negativ[oa]|exclu[ií]d[oa]|improvavel)';
const _RE_NEGACAO = new RegExp('(?:' + _NEG_ANTES + '(' + _KW_DOENCAS + '))|((?:' + _KW_DOENCAS + '))' + _NEG_DEPOIS, 'g');
/* Contexto de VACINA/imunização não é suspeita de doença ("tomou vacina meningocócica",
   "vacinação contra sarampo em dia"). Inclui as formas morfológicas que os termos de detecção
   casam (meningococica, pneumococica…); a doença mencionada nesse contexto é zerada. */
const _KW_VACINAVEIS = 'meningococ\\w*|meningit\\w*|sarampo|rubeola|varicela|catapora|coqueluche|pertussis|difteria|tetano|febre amarela|influenza|hepatite [abcde]|hepatite|hpv|haemophilus|pneumococ\\w*|covid';
const _RE_VACINA = new RegExp('(?:vacina\\w*|imuniza\\w*|dose\\w*)\\s+(?:de |contra |para |anti-?|da |do |a )?(?:\\w+\\s+){0,2}(' + _KW_VACINAVEIS + ')|(' + _KW_VACINAVEIS + ')\\s+(?:\\w+\\s+){0,2}(?:vacina\\w*|imuniza\\w*|pos-?vacinal)', 'g');
const TERMOS_NOTIFICAVEIS = [
  ['Tuberculose', /\btuberculose\b|\btbc?\b|baar positiv|baciloscopia positiv|\bbk\s*\+|teste rapido molecular.*detectad|geneexpert.*detectad/, true],
  ['Doença meningocócica e outras meningites', /meningite|meningococcemia|meningococcica|liquor (turvo|purulento|com pleocitose)/, true],
  ['Coqueluche', /coqueluche|\bbordetella\b|tosse paroxistica|guincho inspiratorio/, true],
  ['Sarampo', /\bsarampo\b|exantema (morbiliforme|maculopapular).*(febre|koplik)|manchas de koplik/, true],
  ['Rubéola', /\brubeola\b/, true],
  ['Varicela (caso grave internado ou óbito)', /varicela|catapora|\bvvz\b|lesoes vesiculares disseminadas/, true],
  ['Febre de chikungunya', /chikungunya|\bchik\b/, true],
  ['Doença aguda pelo vírus Zika', /\bzika\b/, true],
  ['Dengue (casos)', /\bdengue\b|dengue grave|choque por dengue/, true],
  ['Leptospirose', /leptospirose|\bleptospira\b|sindrome de weil/, true],
  ['Febre amarela', /febre amarela/, true],
  ['Hepatites virais', /hepatite (a|b|c|d|e|viral|aguda)|\banti-?hbc igm\b|\bhbsag\b (reagente|positiv)|anti-?hcv (reagente|positiv)/, true],
  ['HIV/AIDS', /\bhiv\b (reagente|positiv|\+)|\baids\b|\bsida\b|soroconversao para hiv/, true],
  ['Sífilis adquirida', /\bsifilis\b|\bvdrl\b (reagente|positiv)|treponema (reagente|positiv)/, true],
  ['Hanseníase', /hanseniase|\blepra\b|baciloscopia de linfa/, true],
  ['Tétano acidental', /\btetano\b|trismo.*(ferimento|lesao)/, true],
  ['Difteria', /difteria|placas (pseudomembranosas|diftericas)|corynebacterium diphtheriae/, true],
  ['Raiva humana', /\braiva\b|hidrofobia|encefalite rabica/, true],
  ['Malária', /malaria|plasmodium|gota espessa positiv/, true],
  ['Síndrome respiratória aguda grave (SRAG) por coronavírus / COVID-19', /\bcovid\b|covid-?19|sars-?cov-?2|\bsrag\b/, true],
  ['Cólera', /\bcolera\b|vibrio cholerae/, true],
  ['Coqueluche', /\bbordetella pertussis\b/, true],
  ['Botulismo', /botulismo|clostridium botulinum|toxina botulinica/, true],
  ['Febre tifoide', /febre tifoide|salmonella typhi\b/, true],
  ['Doença de Chagas aguda', /doenca de chagas aguda|chagas aguda|trypanosoma cruzi/, true],
  ['Caxumba', /caxumba|parotidite epidemica|\bpapeira\b/, false]
];

/* Devolve { achados: [{ agravo, cid, prazo, forte, trecho }], resumo } para uma evolução. */
function notificaveisNaEvolucao(texto) {
  let t = textoEvolucaoNormalizado(texto);
  /* Doença explicitamente descartada → zera TODAS as suas menções (não só o trecho da negação),
     para uma menção positiva avulsa no mesmo texto não reacender o sinal. */
  const descartadas = new Set();
  let m;
  _RE_NEGACAO.lastIndex = 0;
  while ((m = _RE_NEGACAO.exec(t))) { const d = m[1] || m[2]; if (d) descartadas.add(d); }
  _RE_VACINA.lastIndex = 0;
  while ((m = _RE_VACINA.exec(t))) { const d = m[1] || m[2]; if (d) descartadas.add(d); }
  for (const d of descartadas) t = t.replace(new RegExp('\\b' + d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'g'), ' [negado] ');
  const achados = [];
  const vistos = new Set();
  for (const [agravo, re, forte] of TERMOS_NOTIFICAVEIS) {
    const m = re.exec(t);
    if (!m || vistos.has(agravo)) continue;
    vistos.add(agravo);
    const info = agravoNaLista(agravo);
    const ini = Math.max(0, m.index - 40), fim = Math.min(t.length, m.index + m[0].length + 40);
    achados.push({ agravo, cid: info ? info.cid : '', prazo: info ? info.prazo : '', forte, trecho: '…' + t.slice(ini, fim).trim() + '…' });
  }
  return { achados, resumo: achados.map(a => a.agravo).join('; ') };
}

/* ---- Combinação: um sinal por (paciente, agravo), com a fonte ---- */
/* Entrada: { culturas, evolucoes } (listas do banco). Saída: lista de achados crus — a UI
   junta com o censo para mostrar só internados e cruza com o SINAN. Dedup por prontuário+agravo,
   guardando a fonte mais forte (cultura > evolução forte > evolução fraca) e a data mais recente. */
function detectarNotificaveis(bancos) {
  const culturas = (bancos && bancos.culturas) || [];
  const evolucoes = (bancos && bancos.evolucoes) || [];
  const porChave = new Map();
  const forcaDe = f => (f === 'cultura' ? 3 : f === 'evolucao_forte' ? 2 : 1);
  const registrar = (prontuario, agravoNome, fonte, data, detalhe, textoCompleto) => {
    const pront = normalizarProntuario(prontuario);
    if (!pront || !agravoNome) return;
    const info = agravoNaLista(agravoNome);
    const chave = pront + '|' + normalizarTexto(agravoNome);
    const ante = porChave.get(chave);
    const novo = { prontuario: pront, agravo: agravoNome, cid: info ? info.cid : '', prazo: info ? info.prazo : '',
      precaucao: PRECAUCAO_POR_AGRAVO[agravoNome] || '', fonte, data: data || '', detalhe: detalhe || '', textoCompleto: textoCompleto || '' };
    /* primeiraData: a 1ª menção do agravo (o cruzamento com o SINAN mede a distância ao período
       entre a 1ª e a última — a doença citada todo dia numa internação longa não "envelhece") */
    const datas = [data, ante && ante.primeiraData, ante && ante.data].map(d => String(d || '').slice(0, 10)).filter(d => /^\d{4}-/.test(d)).sort();
    if (!ante || forcaDe(fonte) > forcaDe(ante.fonte) || (forcaDe(fonte) === forcaDe(ante.fonte) && String(data || '') > String(ante.data || ''))) {
      porChave.set(chave, { ...novo, primeiraData: datas[0] || '' });
    } else ante.primeiraData = datas[0] || ante.primeiraData || '';
  };
  for (const c of culturas) {
    const info = agravoDaCultura(c);
    if (info) registrar(c.Prontuario, info.nome, 'cultura', c.DataColeta || c.DataResultado, c.Microrganismo || c.Material, '');
  }
  for (const e of evolucoes) {
    const r = notificaveisNaEvolucao(e.Texto);
    for (const a of r.achados) registrar(e.Prontuario, a.agravo, a.forte ? 'evolucao_forte' : 'evolucao_fraca', e.DataEvolucao, a.trecho, e.Texto);
  }
  return [...porChave.values()];
}

/* ---- Leitor do export NINDINET do SINAN (.DBF) ----
   O SheetJS lê o .dbf como tabela com os nomes de campo do SinanNet no cabeçalho. Mapeamos o
   ID_AGRAVO (CID10 sem ponto) para o nome do agravo na LNC pelo prefixo mais longo. */
const _CID_AGRAVO = LISTA_NOTIFICACAO_COMPULSORIA
  .filter(a => a.cid)
  .map(a => [a.cid.replace(/[^A-Za-z0-9]/g, '').toUpperCase(), a.nome])
  .sort((x, y) => y[0].length - x[0].length);

/* Códigos que o SINAN usa como ID_AGRAVO e não são o CID da doença (04/12/2026, do export real):
   Y96 = acidente de trabalho grave; Z209 = acidente com material biológico; Y09 = violência;
   X29/W64 = animal peçonhento / atendimento antirrábico; G039 = meningite; A16–A19 = tuberculose;
   P371 = toxoplasmose congênita. */
const CID_SINAN_ALIAS = { Y96: 'Acidente de trabalho grave, fatal ou em menores', Z209: 'Acidente de trabalho com exposição a material biológico',
  Y09: 'Violência doméstica, sexual e/ou autoprovocada', X29: 'Acidente por animal peçonhento', W64: 'Acidente por animal potencialmente transmissor da raiva',
  G039: 'Doença meningocócica e outras meningites', G00: 'Doença meningocócica e outras meningites', A16: 'Tuberculose', A17: 'Tuberculose', A18: 'Tuberculose', A19: 'Tuberculose',
  P371: 'Toxoplasmose gestacional e congênita', O981: 'Sífilis em gestante', A50: 'Sífilis congênita' };
function agravoPorCID(cid) {
  const c = String(cid || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!c) return null;
  for (const [pref, nome] of Object.entries(CID_SINAN_ALIAS).sort((x, y) => y[0].length - x[0].length)) if (c.startsWith(pref)) { const a = agravoNaLista(nome); if (a) return a; }
  for (const [pref, nome] of _CID_AGRAVO) if (c.startsWith(pref)) return agravoNaLista(nome);
  return null;
}

/* Devolve { reconhecido, linhas, problemas }. Cada linha traz NomePaciente/Nascimento só para a
   tela RESOLVER o prontuário na importação — a persistência (ui) não grava identificadores. */
function lerNotificacoesSinan(matriz) {
  const linhas = matriz || [];
  let cab = -1, col = null;
  for (let i = 0; i < Math.min(linhas.length, 5); i++) {
    const norm = (linhas[i] || []).map(c => normalizarTexto(c));
    const achar = teste => { const j = norm.findIndex(teste); return j < 0 ? null : j; };
    const iNum = achar(n => n === 'nunotific');
    const iAgravo = achar(n => n === 'idagravo');
    const iNotif = achar(n => n === 'dtnotific');
    if (iNum != null && iAgravo != null && iNotif != null) {
      cab = i;
      col = {
        numero: iNum, agravo: iAgravo, notif: iNotif,
        sintomas: achar(n => n === 'dtsinpri'), nasc: achar(n => n === 'dtnasc'),
        sexo: achar(n => n === 'cssexo'), nome: achar(n => n === 'nmpacient'),
        municipio: achar(n => n === 'idmunicip' || n === 'nmmunicip'),
        unidade: achar(n => n === 'idunidade' || n === 'nmunidade'),
        classif: achar(n => n === 'classifin'), evolucao: achar(n => n === 'evolucao'),
        encerra: achar(n => n === 'dtencerra'), soundex: achar(n => n === 'soundex'), idade: achar(n => n === 'nuidaden')
      };
      break;
    }
  }
  if (cab < 0) return { reconhecido: false, linhas: [], problemas: [] };
  const valor = (l, j) => j == null ? '' : String(l[j] == null ? '' : l[j]).trim();
  /* datas: o SheetJS entrega o campo de data do .dbf como Date, ISO ("2026-09-18T03:00:00.000Z")
     ou texto formatado (m/d/yy); normalizarData não lia a Date como texto e tudo ficava vazio
     (achado de 04/12/2026: 2.145 de 2.146 notificações sem data) */
  const dataDe = (l, j) => {
    if (j == null) return '';
    const v = l[j];
    if (v == null || v === '') return '';
    if (v instanceof Date) return isNaN(v) ? '' : new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const t = String(v).trim();
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(t);
    if (m) { const a = m[3].length === 2 ? ((Number(m[3]) <= new Date().getFullYear() % 100 + 1 ? '20' : '19') + m[3]) : m[3]; const p1 = Number(m[1]), p2 = Number(m[2]);
      /* m/d/yy (SheetJS, raw:false) quando o 1º número não pode ser dia > 12; senão dd/mm/aaaa */
      const [mes, dia] = p1 <= 12 && p2 > 12 ? [p1, p2] : p2 <= 12 && p1 > 12 ? [p2, p1] : /^\d{1,2}\/\d{1,2}\/\d{2}$/.test(t) ? [p1, p2] : [p2, p1];
      return `${a}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`; }
    return normalizarData(t) || '';
  };
  const saida = [], problemas = [];
  for (const bruta of linhas.slice(cab + 1)) {
    const l = bruta || [];
    const numero = valor(l, col.numero);
    const cid = valor(l, col.agravo);
    if (!numero && !cid) continue;
    const info = agravoPorCID(cid);
    saida.push({
      NumeroSinan: numero,
      CID: cid,
      Agravo: info ? info.nome : (cid ? 'CID ' + cid : ''),
      Prazo: info ? info.prazo : '',
      NaLNC: !!info,
      DataNotificacao: dataDe(l, col.notif),
      DataSintomas: dataDe(l, col.sintomas),
      Nascimento: dataDe(l, col.nasc),
      Sexo: valor(l, col.sexo),
      NomePaciente: valor(l, col.nome),
      Municipio: valor(l, col.municipio),
      Unidade: valor(l, col.unidade),
      Classificacao: valor(l, col.classif),
      Evolucao: valor(l, col.evolucao),
      Inicial: valor(l, col.soundex).charAt(0).toUpperCase(),
      /* NU_IDADE_N: 1º dígito é a unidade (4 = anos, 3 = meses, 2 = dias), o resto o valor */
      IdadeAnos: (m => !m ? '' : m[1] === '4' ? String(Number(m[2])) : '0')(/^([1-4])(\d{3})$/.exec(valor(l, col.idade)))
    });
  }
  return { reconhecido: true, linhas: saida, problemas };
}

/* ---- Cruzamento com o SINAN: evita renotificar o MESMO episódio ----
   Regra (decisão do usuário, 11/10/2026): se o sinal foi detectado DENTRO de uma internação,
   só conta como "já notificado" uma notificação da MESMA internação; se foi ambulatorial (fora
   de internação), vale uma janela de ±30 dias ao redor da data do sinal. Assim um episódio NOVO
   (nova internação, ou recidiva ambulatorial depois do prazo) volta a ser sinalizado. */
const JANELA_AMBULATORIAL_DIAS = 30;

function _addDiasISO(iso, n) {
  const d = new Date(String(iso).slice(0, 10) + 'T00:00:00Z');
  if (isNaN(d.getTime())) return String(iso).slice(0, 10);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/* Janela {inicio, fim} do episódio de um sinal, dada a lista de internações DO PACIENTE. */
function janelaDoEpisodio(dataSinal, internacoesDoPaciente, hoje) {
  const d = String(dataSinal || '').slice(0, 10);
  for (const i of (internacoesDoPaciente || [])) {
    const ini = String(i.DataInternacao || '').slice(0, 10);
    const alta = String(i.DataAlta || '').slice(0, 10);
    if (ini && d && ini <= d && (!alta || d <= alta)) return { inicio: ini, fim: alta || String(hoje || '').slice(0, 10) || d };
  }
  if (d) return { inicio: _addDiasISO(d, -JANELA_AMBULATORIAL_DIAS), fim: _addDiasISO(d, JANELA_AMBULATORIAL_DIAS) };
  return null;
}

/* ---- Renotificação por agravo (11/12/2026) ----
   Quando uma notificação ANTERIOR do mesmo agravo cobre o sinal de agora. Não há documento único
   do MS com prazos por agravo; a semente segue as regras de duplicidade do SINAN (roteiro do Sinan
   Net; tutorial de duplicidades da DIVE/SC; manual de vigilância de aids de SP) e as decisões da
   CCIH de 11/12/2026 (tuberculose 6 meses; suspeita de sarampo/rubéola repete). Editável na aba
   Configurações (config.xlsx, aba renotificacao: Agravo, Grupo, Dias) — a tabela gravada vence. */
const RENOTIFICACAO_GRUPOS = {
  vida: 'Uma vez na vida', gestacao: 'Uma vez por gestação', unica: 'Uma vez por criança/óbito',
  tratamento: 'Por tratamento', episodio: 'Por episódio (suspeita)', evento: 'Por evento'
};
const RENOTIFICACAO_DIAS_PADRAO = { vida: '', unica: '', gestacao: 365, tratamento: 180, episodio: 30, evento: 7 };
const _GRUPO_AGRAVO = [
  [/^hivaids$|^hanseniase|doencadechagas|creutzfeldt/, 'vida'],
  [/^hepatitesvirais/, 'vida'],   /* B, C, D crônicas; A e E (agudas) viram episódio pelo texto do sinal */
  [/emgestante|gestacional|^hivemgestante/, 'gestacao'],
  [/congenita|neonatal|^obito/, 'unica'],
  [/^tuberculose|^sifilisadquirida|leishmaniose|^malaria/, 'tratamento'],
  [/^acidente|intoxicacao|^violencia|^surto/, 'evento']
];
const _DIAS_AGRAVO = { sifilisadquirida: 60, malaria: 60, leishmaniosetegumentaramericana: 365, leishmaniosevisceral: 365 };
const RENOTIFICACAO_PADRAO = LISTA_NOTIFICACAO_COMPULSORIA.map(a => {
  const n = normalizarTexto(a.nome);
  const g = (_GRUPO_AGRAVO.find(([re]) => re.test(n)) || [null, 'episodio'])[1];
  const dias = _DIAS_AGRAVO[n] !== undefined ? _DIAS_AGRAVO[n] : RENOTIFICACAO_DIAS_PADRAO[g];
  return { Agravo: a.nome, Grupo: g, Dias: dias === '' ? '' : String(dias) };
});

/* Regra de um agravo: a tabela da CCIH (sobrescritas) vence a semente. Hepatite A/E aguda citada
   no sinal é episódio, não "uma vez na vida". */
function regraRenotificacao(agravo, sobrescritas, sinal) {
  const n = normalizarTexto(agravo);
  const da = l => normalizarTexto(l.Agravo) === n;
  const linha = (sobrescritas || []).find(da) || RENOTIFICACAO_PADRAO.find(da) || { Grupo: 'episodio', Dias: '30' };
  let grupo = RENOTIFICACAO_GRUPOS[linha.Grupo] ? linha.Grupo : 'episodio';
  let dias = String(linha.Dias || '').trim() === '' ? null : Number(linha.Dias);
  if (/^hepatitesvirais/.test(n) && sinal && /hepatite\s*(a|e)\b|\bhav\b|\bhev\b/i.test(String(sinal.detalhe || ''))) { grupo = 'episodio'; dias = 30; }
  if ((grupo === 'vida' || grupo === 'unica')) dias = null;
  else if (!Number.isFinite(dias)) dias = RENOTIFICACAO_DIAS_PADRAO[grupo];
  return { grupo, dias };
}

/* A notificação (data dn) cobre o sinal? semelhanca = ligada só por inicial+sexo: janelas mais curtas. */
function _notificacaoCobre(dn, regra, sinal, janelaEp, semelhanca, primeira) {
  const ds = String(sinal || '').slice(0, 10);
  if (!dn || !ds) return !semelhanca;                         /* sem data: conservador, só pelo prontuário */
  /* distância ao período das menções [1ª, última]: > 0 = notificação depois, < 0 = antes, 0 = dentro */
  const d1 = /^\d{4}-/.test(String(primeira || '')) && String(primeira).slice(0, 10) < ds ? String(primeira).slice(0, 10) : ds;
  const dif = dn > ds ? (Date.parse(dn) - Date.parse(ds)) / 864e5 : dn < d1 ? (Date.parse(dn) - Date.parse(d1)) / 864e5 : 0;
  switch (regra.grupo) {
    case 'vida': case 'unica': return semelhanca ? Math.abs(dif) <= 365 : true;
    case 'evento': return Math.abs(dif) <= (regra.dias || 7);
    case 'gestacao': case 'tratamento': return dif >= -(regra.dias || 180) && dif <= (semelhanca ? 15 : 30);
    default: {   /* episódio */
      const lim = semelhanca ? 15 : (regra.dias || 30);
      if (janelaEp && janelaEp.internacao) {
        if (dn < _addDiasISO(janelaEp.inicio, -3) || dn > _addDiasISO(janelaEp.fim, 7)) return false;
        return Math.abs(dif) <= lim;
      }
      return Math.abs(dif) <= Math.min(lim, 15);
    }
  }
}

/* Um achado já foi notificado? Mesmo agravo + notificação que cobre o sinal pela regra do agravo
   (sobrescritas = tabela de renotificação da CCIH). */
function episodioJaNotificado(achado, internacoesDoPaciente, notificacoesDoPaciente, hoje, sobrescritas) {
  const agr = normalizarTexto(achado.agravo);
  const regra = regraRenotificacao(achado.agravo, sobrescritas, achado);
  const jan = janelaDoEpisodio(achado.data, internacoesDoPaciente, hoje);
  const janelaEp = jan ? { ...jan, internacao: (internacoesDoPaciente || []).some(i => String(i.DataInternacao || '').slice(0, 10) === jan.inicio) } : null;
  for (const n of (notificacoesDoPaciente || [])) {
    if (normalizarTexto(n.Agravo) !== agr) continue;
    if (!String(achado.data || '').trim()) return true;       /* sinal sem data: qualquer notificação do agravo suprime */
    if (_notificacaoCobre(String(n.DataNotificacao || '').slice(0, 10), regra, achado.data, janelaEp, false, achado.primeiraData)) return true;
  }
  return false;
}

/* Índice das notificações do SINAN: por prontuário e a lista das SEM prontuário. Notificação antiga
   gravada como "CID A169" (antes do mapa de 04/12/2026) ganha o nome do agravo pelo CID. */
function indexarNotificacoesSinan(notificacoes) {
  const porPront = new Map(), semProntuario = [];
  for (const n0 of notificacoes || []) {
    const porCid = /^CID /.test(String(n0.Agravo || '')) ? agravoPorCID(n0.CID || String(n0.Agravo).slice(4)) : null;
    const n = porCid ? { ...n0, Agravo: porCid.nome } : n0;
    const p = normalizarProntuario(n.Prontuario);
    if (!p) { semProntuario.push(n); continue; }
    if (!porPront.has(p)) porPront.set(p, []);
    porPront.get(p).push(n);
  }
  return { porPront, semProntuario };
}


/* Notificação SEM prontuário que é, quase certamente, do mesmo paciente (10/12/2026). O NINDINET
   exportado vem com NM_PACIENT vazio e o cadastro quase não tem nascimento, então a ligação por nome
   falha (0 dos 82 sinais de dez/2026 cruzavam). Aqui o cruzamento é do lado do SINAL: mesmo agravo,
   notificação dentro da janela do episódio, mesmo sexo e mesma inicial do nome — e, quando os dois
   lados têm, idade compatível (±1 ano). Exige sexo E inicial preenchidos. Devolve a notificação ou null. */
function notificacaoSemNomeCompativel(achado, paciente, internacoesDoPaciente, notificacoesSemProntuario, hoje, sobrescritas) {
  const p = paciente || {};
  const sexo = String(p.Sexo || '').trim().toUpperCase().charAt(0);
  const inicial = normalizarTexto(String(p.Nome || '').trim().split(/\s+/)[0]).charAt(0).toUpperCase();
  if (!sexo || !inicial) return null;
  const jan = janelaDoEpisodio(achado.data, internacoesDoPaciente, hoje);
  if (!jan) return null;
  const janelaEp = { ...jan, internacao: (internacoesDoPaciente || []).some(i => String(i.DataInternacao || '').slice(0, 10) === jan.inicio) };
  const regra = regraRenotificacao(achado.agravo, sobrescritas, achado);
  const agr = normalizarTexto(achado.agravo);
  const nasc = String(p.DataNascimento || '').slice(0, 10);
  for (const n of notificacoesSemProntuario || []) {
    if (normalizarTexto(n.Agravo) !== agr) continue;
    if (String(n.Sexo || '').trim().toUpperCase().charAt(0) !== sexo || String(n.Inicial || '').toUpperCase() !== inicial) continue;
    const dn = String(n.DataNotificacao || n.DataSintomas || '').slice(0, 10);
    if (!_notificacaoCobre(dn, regra, achado.data, janelaEp, true, achado.primeiraData)) continue;
    if (nasc && String(n.IdadeAnos || '') !== '') {
      const idade = Math.floor((Date.parse(dn) - Date.parse(nasc)) / (365.25 * 864e5));
      if (Math.abs(idade - Number(n.IdadeAnos)) > 1) continue;
    }
    return n;
  }
  return null;
}

/* Já notificado? Pelo prontuário (episodioJaNotificado) ou, sem prontuário, por semelhança. */
function situacaoNoSinan(achado, paciente, internacoesDoPaciente, indice, hoje, sobrescritas) {
  if (episodioJaNotificado(achado, internacoesDoPaciente, indice.porPront.get(normalizarProntuario(achado.prontuario)) || [], hoje, sobrescritas)) return 'notificado';
  return notificacaoSemNomeCompativel(achado, paciente, internacoesDoPaciente, indice.semProntuario, hoje, sobrescritas) ? 'semelhante' : '';
}

/* ---- Decisões da CCIH por suspeita (aba sinan.casos) ----
   Chave estável de um caso = paciente + agravo + início do episódio. O episódio vem da
   janelaDoEpisodio (mesma internação, ou janela ambulatorial): assim a decisão acompanha o
   episódio e um episódio NOVO do mesmo agravo nasce como suspeita de novo. */
function inicioDoEpisodio(dataSinal, internacoesDoPaciente, hoje) {
  const j = janelaDoEpisodio(dataSinal, internacoesDoPaciente, hoje);
  return j ? j.inicio : '';
}
function chaveCasoNotif(prontuario, agravo, episodioInicio) {
  return normalizarProntuario(prontuario) + '|' + normalizarTexto(agravo) + '|' + String(episodioInicio || '');
}
/* Index dos casos gravados por chave (último vence, caso haja repetição). */
function indexarCasosNotif(casos) {
  const m = new Map();
  for (const c of (casos || [])) m.set(chaveCasoNotif(c.Prontuario, c.Agravo, c.EpisodioInicio), c);
  return m;
}
/* Acrescenta uma entrada datada e assinada ao LOG de observações (não sobrescreve). */
function anexarObservacao(textoAtual, nota, autor, agora) {
  const linha = '[' + String(agora || '').trim() + (autor ? ' · ' + autor : '') + '] ' + String(nota || '').trim();
  const base = String(textoAtual || '').trim();
  return (base ? base + '\n' : '') + linha;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    LISTA_NOTIFICACAO_COMPULSORIA, PRECAUCAO_POR_AGRAVO, PRECAUCAO_ROTULO,
    AGRAVOS_POR_MICRORGANISMO, agravoNaLista, agravoDaCultura, notificaveisNaEvolucao, detectarNotificaveis,
    agravoPorCID, lerNotificacoesSinan, janelaDoEpisodio, episodioJaNotificado, notificacaoSemNomeCompativel, indexarNotificacoesSinan, situacaoNoSinan, RENOTIFICACAO_GRUPOS, RENOTIFICACAO_PADRAO, regraRenotificacao, JANELA_AMBULATORIAL_DIAS,
    inicioDoEpisodio, chaveCasoNotif, indexarCasosNotif, anexarObservacao
  };
}
