/* ---- Fluxograma de análise de antibioticoterapia (03/12/2026, decisão da CCIH) ----
   O protocolo (protocolo-atb.js) JÁ É o fluxograma: cada síndrome traz as perguntas e o
   `decidir(respostas)` validado pela CCIH. Aqui só se RESPONDEM essas perguntas, uma a uma, com
   a mesma receita do fluxograma de IRAS (fluxos-anvisa.js):
     banco  — o que é dado (dias de terapia, origem pelo tempo, ATB/internação em 90 dias, MDR
              prévio, antibiograma, cirurgia recente, sexo);
     modelo — só o que depende do texto clínico (profilaxia, foco tratado, gravidade, alergia,
              função renal, justificativa, via oral), UMA pergunta curta por vez sobre a janela.
   Ordem: profilaxia → foco → origem (e possível IRAS não notificada) → perguntas do protocolo →
   esquema esperado × prescrito → cultura → duração → via oral → função renal. Para no primeiro
   fim (profilaxia, sem foco). Quando o banco diz "não" para risco de ESBL/MDR/MRSA, o modelo
   confirma no texto (decisão da CCIH, 03/12/2026) — o banco não vê procedimento urológico nem
   comorbidade. Pergunta do protocolo sem resposta ("sem dado") NÃO condena: o esquema prescrito
   é aceito se algum ramo compatível com as respostas conhecidas o admite, e o relatório diz de
   qual resposta a avaliação depende. Fora dos protocolos (hospitalar fora da UTI sem ISC
   cardíaca/ortopédica/urológica) o esquema é "a CCIH decide" — nenhuma regra inventada.
   Puro (Node); depende de ficha-atb.js (achadosDeCultura, esquemasAdmitidos, ESPECTRO_ATB). */

const SO_IV_ATB = new Set(['ceftriaxona', 'cefepima', 'ceftazidima', 'meropenem', 'imipenem', 'ertapenem', 'piperacilinatazobactam', 'vancomicina', 'teicoplanina',
  'amicacina', 'gentamicina', 'polimixinab', 'oxacilina', 'ampicilinasulbactam', 'cefazolina', 'daptomicina', 'tigeciclina', 'penicilinacristalina']);
/* Drogas de profilaxia cirúrgica (PROT-024): com cirurgia no dia do início e 1 dia de uso, é
   profilaxia sem perguntar ao modelo. */
const DROGAS_PROFILAXIA = new Set(['cefazolina', 'cefuroxima', 'clindamicina', 'ampicilinasulbactam', 'metronidazol', 'gentamicina']);
/* Filtro de palavras (03/12/2026): se a janela não menciona o assunto, o modelo não é chamado —
   nos 50 casos da revisão 69% das perguntas voltavam "sem dado". A resposta padrão é a que o
   modelo daria sem menção: "sem dado" (ou "não" para a justificativa). */
const GATILHOS_JANELA = {
  alergiaBL: [/alerg/i, 'sem_dado'], alergiaBLM: [/alerg/i, 'sem_dado'], alergiaGrave: [/alerg/i, 'sem_dado'], alergiaPenicilina: [/alerg/i, 'sem_dado'],
  tfgBaixa: [/creatin|di[aá]lise|\bIRA\b|\bDRC\b|clearance|\bTFG\b|insufici[eê]ncia renal|les[aã]o renal|hemodi|\bLRA\b/i, 'sem_dado'],
  riscoRenal: [/creatin|di[aá]lise|\bIRA\b|\bDRC\b|clearance|\bTFG\b|insufici[eê]ncia renal|les[aã]o renal|hemodi|\bLRA\b|nefrot|contraste|choque/i, 'sem_dado'],
  funcaoRenal: [/creatin|di[aá]lise|\bIRA\b|\bDRC\b|clearance|\bTFG\b|insufici[eê]ncia renal|les[aã]o renal|hemodi|\bLRA\b/i, 'sem_dado'],
  viaOral: [/dieta|\bVO\b|via oral|\bSNE\b|\bSNG\b|aceita|tolera|deglut/i, 'sem_dado'],
  choque: [/noradren|vasopress|\bDVA\b|choque|hipotens|instab|sepse|s[eé]ptic|lactato/i, 'sem_dado'],
  grave: [/noradren|vasopress|\bDVA\b|choque|hipotens|instab|sepse|s[eé]ptic|\bUTI\b|\bCTI\b|grave/i, 'sem_dado'],
  instavel: [/noradren|vasopress|\bDVA\b|choque|hipotens|instab/i, 'sem_dado'],
  justificativa: [/cultura|antibiograma|falha|alerg|CCIH|SCIH|infecto|orienta|sens[ií]vel|resist|escalon|troca|trocar|ajust/i, 'nao']
};
const _canonF = n => typeof _canon === 'function' ? _canon(n) : String(n || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

/* ---- Perguntas do protocolo que o BANCO responde ----
   Cada função devolve { valor, evidencia, confirmarIA } ou null (o banco não sabe → modelo).
   confirmarIA: a resposta do banco é "não", mas o texto pode dizer "sim" → o modelo também é
   perguntado e um "sim" dele prevalece. */
const _temRisco90 = f => (f.atb90 || []).length || f.internacao90;
const _ev90 = f => [(f.atb90 || []).length ? 'ATB em 90 d: ' + f.atb90.join(', ') : '', f.internacao90 ? 'internação em 90 d' : ''].filter(Boolean).join('; ');
const _mdrTexto = f => (f.mdr || []).map(m => typeof m === 'string' ? m : `${m.germe} (${m.mecanismo})`).join('; ');
const RESPOSTAS_PELO_BANCO = {
  internacao: () => ({ valor: true, evidencia: 'paciente internado' }),
  sexo: f => f.sexo ? { valor: /^f/i.test(f.sexo) ? 'mulher' : 'homem', evidencia: 'cadastro' } : null,
  riscoEsbl: f => _temRisco90(f) || (f.mdr || []).length ? { valor: true, evidencia: _ev90(f) || _mdrTexto(f) } : { valor: false, evidencia: 'sem ATB nem internação em 90 d no banco', confirmarIA: true },
  riscoMDR: f => _temRisco90(f) || (f.mdr || []).length || f.origem === 'hospitalar' ? { valor: true, evidencia: [_ev90(f), _mdrTexto(f), f.origem === 'hospitalar' ? 'infecção hospitalar' : ''].filter(Boolean).join('; ') }
    : { valor: false, evidencia: 'sem ATB, internação ou MDR em 90 d no banco', confirmarIA: true },
  comorbAtb90: f => (f.atb90 || []).length ? { valor: true, evidencia: 'ATB em 90 d: ' + f.atb90.join(', ') } : { valor: false, evidencia: 'sem ATB em 90 d no banco', confirmarIA: true },
  riscoMRSA: f => (f.mdr || []).some(m => /mrsa/i.test(typeof m === 'string' ? m : m.mecanismo || '')) ? { valor: true, evidencia: 'MRSA prévio' }
    : _temRisco90(f) ? { valor: true, evidencia: _ev90(f) } : { valor: false, evidencia: 'sem MRSA, ATB ou internação em 90 d no banco', confirmarIA: true },
  colonizacao: f => {
    const mec = (f.mdr || []).map(m => String(typeof m === 'string' ? m : m.mecanismo || '').toLowerCase()).join(' ');
    const v = /ndm/.test(mec) ? 'ndm' : /kpc|carbapenemase/.test(mec) ? 'kpc' : /acinetobacter|crab/.test(mec + ' ' + _mdrTexto(f).toLowerCase()) ? 'crab' : /pseudomonas/.test(_mdrTexto(f).toLowerCase()) && /resist|dtr/.test(mec) ? 'pseudo' : /esbl/.test(mec) ? 'esbl' : 'nenhuma';
    return { valor: v, evidencia: v === 'nenhuma' ? 'sem MDR prévio no banco' : _mdrTexto(f) };
  },
  fase: f => {
    const sa = (f.culturas || []).filter(c => /staphylococcus aureus|s\. aureus/i.test(c.germe || '') && c.antibiograma);
    if (!sa.length) return { valor: 'empirico', evidencia: 'sem S. aureus com antibiograma no episódio' };
    const mrsa = sa.some(c => c.antibiograma.get('oxacilina') === 'R' || /mrsa/i.test(c.mecanismo || ''));
    return { valor: mrsa ? 'mrsa' : sa.some(c => c.antibiograma.get('oxacilina') === 'S') ? 'mssa' : 'empirico', evidencia: sa.map(c => `${c.germe} ${c.material} D${c.dia}`).join('; ') };
  },
  posTrauma: f => f.cirurgiaRecente ? { valor: true, evidencia: f.cirurgiaRecente } : { valor: false, evidencia: 'sem cirurgia recente no banco', confirmarIA: true },
  posNeuro: f => f.cirurgiaRecente && /neuro|crani|derivac|dvp|dve/i.test(f.cirurgiaRecente) ? { valor: true, evidencia: f.cirurgiaRecente } : { valor: false, evidencia: 'sem neurocirurgia no banco', confirmarIA: true }
};

/* Como o modelo é perguntado para cada pergunta do protocolo (texto curto; o padrão usa o rótulo). */
const PERGUNTA_IA_PROTOCOLO = {
  alergiaBL: 'Há registro de alergia a penicilina ou outro beta-lactâmico (cefalosporina, carbapenêmico)?',
  alergiaBLM: 'Há registro de alergia a beta-lactâmico (penicilina, cefalosporina) ou a macrolídeo?',
  alergiaGrave: 'Há registro de alergia GRAVE a beta-lactâmicos (anafilaxia, angioedema, broncoespasmo)?',
  alergiaPenicilina: 'Há registro de alergia a penicilina confirmada?',
  tfgBaixa: 'A função renal está muito reduzida (TFG ou clearance < 30 mL/min, creatinina muito elevada, diálise)?',
  riscoRenal: 'Há insuficiência renal (creatinina elevada, lesão renal aguda, doença renal crônica, diálise) ou alto risco para lesão renal (choque, contraste, nefrotóxicos)?',
  choque: 'Há sepse grave ou choque séptico (hipotensão, droga vasoativa como noradrenalina, lactato elevado)?',
  grave: 'O quadro é grave (instabilidade, necessidade de UTI, sepse grave)?',
  instavel: 'Há instabilidade hemodinâmica (hipotensão, droga vasoativa)?',
  internacao: 'O paciente precisa de internação ou a via oral é inviável?',
  apresentacao: 'A infecção urinária é cistite (só sintomas baixos, sem febre nem dor lombar) ou pielonefrite (febre, dor lombar, sepse de foco urinário)?',
  riscoEsbl: 'Nos últimos 90 dias houve internação, uso de antibiótico ou procedimento urológico (cistoscopia, sondagem, cirurgia urológica)?',
  riscoMDR: 'Há fator de risco para bactéria multirresistente: internação, antibiótico ou procedimento invasivo nos últimos 90 dias, colonização conhecida, infecção hospitalar?',
  comorbAtb90: 'O paciente tem comorbidades relevantes (DPOC, insuficiência cardíaca, diabetes, doença renal ou hepática, neoplasia, imunossupressão) ou usou antibiótico nos últimos 90 dias?',
  riscoMRSA: 'Há fator de risco para MRSA: MRSA prévio, internação/cirurgia/antibiótico IV em 90 dias, hemodiálise, institucionalizado, droga injetável, falha de beta-lactâmico?',
  aspirativa: 'A pneumonia é descrita como aspirativa (broncoaspiração, rebaixamento, disfagia, vômitos)?',
  abscesso: 'Há abscesso pulmonar descrito ou em imagem?',
  riscoPseudomonas: 'Há risco para Pseudomonas (bronquiectasias, fibrose cística, DPOC grave com antibióticos frequentes)?',
  pseudomonas: 'Há fator de risco para Pseudomonas (bronquiectasia, antibiótico IV recente, ventilação mecânica prolongada)?',
  osteomielite: 'Há suspeita de osteomielite (osso exposto, probe-to-bone positivo, úlcera > 2 cm ou > 6 semanas, imagem compatível)?',
  idosoComorb: 'Paciente idoso, diabético ou com comorbidades crônicas?',
  riscoGramNeg: 'Há fator de risco para Gram-negativos (uso de droga injetável, imunossupressão, infecção urinária/abdominal concomitante, idoso)?',
  listeria: 'Idade acima de 50 anos, gestante ou imunocomprometido?',
  posTrauma: 'Houve trauma ou procedimento cirúrgico prévio no sítio da infecção?',
  posNeuro: 'Houve neurocirurgia, derivação ventricular ou trauma craniano?',
  necrosante: 'Há sinais de infecção necrosante (dor desproporcional, crepitação, bolhas, toxemia, fasciíte)?',
  candida: 'Há critério para antifúngico empírico descrito (NPT, cateter femoral, colonização multifocal por Candida, cirurgia abdominal recorrente, fístula ou deiscência de anastomose)?',
  vanco: 'Há cateter infectado, infecção de pele/partes moles, pneumonia ou instabilidade que justifique vancomicina?',
  pneumonia: 'Há pneumonia presente?',
  estagio: 'Qual o estágio da sífilis descrito?', cenario: 'A endocardite é em valva nativa comunitária ou em prótese/relacionada à assistência?',
  gravidade: 'Qual a gravidade descrita pelo médico?', tipo: 'Qual o tipo descrito?'
};

/* Perguntas do fluxo que não são do protocolo */
const PERGUNTAS_FLUXO_ATB = {
  profilaxia: atb => `O antibiótico ${atb} está sendo usado como PROFILAXIA (cirúrgica ou outra), e não como tratamento de infecção?`,
  foco: atb => `Qual infecção (foco) o médico está tratando com ${atb}? Escolha a opção que melhor descreve o foco das evoluções (diagnóstico, hipótese ou sítio tratado). Use "nenhum" só se nenhuma infecção é descrita.`,
  focoNaAdmissao: foco => `A infecção ${foco} já estava presente ou foi diagnosticada na chegada ao hospital (D1–D2)?`,
  justificativa: atb => `O médico registrou o MOTIVO de escolher ou trocar para ${atb} (resultado de cultura, falha do esquema anterior, alergia, orientação da CCIH/infectologia)? A simples prescrição ("prescrevo ${atb}", dose e intervalo) NÃO é motivo — responda "ausente" se só há a prescrição.`,
  viaOral: () => 'O paciente está estável, afebril há pelo menos 24 h e tolerando via oral (ou dieta por sonda)?',
  funcaoRenal: () => 'A função renal está reduzida (clearance < 50 mL/min, creatinina elevada, lesão renal aguda ou diálise)?'
};

/* Esquemas que o protocolo admite dadas as respostas CONHECIDAS, variando só as desconhecidas.
   Devolve { todas: Set(drogas com as respostas fixas + não para o resto), compativeis: Set(drogas
   em algum ramo das desconhecidas), dependeDe: Map(droga → perguntas que a admitem), esquemas }. */
function esquemasPelasRespostas(sind, respostas, desconhecidas) {
  const r0 = { ...respostas };
  const valoresDe = q => q.tipo === 'sim_nao' ? [true, false] : (q.opcoes || []).map(o => Array.isArray(o) ? o[0] : (o && typeof o === 'object') ? (o.valor || o.id || o.rotulo) : o);
  const livres = (sind.perguntas || []).filter(q => desconhecidas.includes(q.id));
  for (const q of livres) if (!(q.id in r0)) r0[q.id] = q.tipo === 'sim_nao' ? false : valoresDe(q)[0];
  let base = null;
  try { base = sind.decidir(r0); } catch (e) { base = null; }
  const todas = new Set(((base && base.esquemas) || []).flatMap(e => (e.drogas || []).map(_canonF)));
  const compativeis = new Set(todas), dependeDe = new Map();
  const percorrer = (i, r) => {
    if (i === livres.length) {
      let res = null; try { res = sind.decidir(r); } catch (e) { return; }
      for (const e of ((res && res.esquemas) || [])) for (const d of (e.drogas || [])) {
        const c = _canonF(d);
        if (!todas.has(c)) { compativeis.add(c); dependeDe.set(c, livres.filter(q => r[q.id] !== r0[q.id]).map(q => q.id)); }
      }
      return;
    }
    for (const v of valoresDe(livres[i])) percorrer(i + 1, { ...r, [livres[i].id]: v });
  };
  percorrer(0, { ...r0 });
  return { todas, compativeis, dependeDe, esquemas: (base && base.esquemas) || [] };
}

/* Sítio clínico (grupo do dossiê) de cada síndrome do protocolo, para casar com IRAS aberta,
   culturas do episódio e infecção presente na admissão. */
function sitioDaSindromeATB(id) {
  if (/urin|itu/i.test(id)) return 'urinaria';
  if (/respirat|pav|pac|pneumon/i.test(id)) return 'respiratoria';
  if (/corrente|bacter|endocard/i.test(id)) return 'corrente sanguinea';
  if (/abdom|biliar/i.test(id)) return 'abdominal';
  if (/isc|ferida|pele|necros|pe_diab/i.test(id)) return 'pele/ferida';
  if (/snc|mening/i.test(id)) return 'snc';
  return '';
}
const _sitioDeTopografia = t => /ITU|urin/i.test(t) ? 'urinaria' : /PAV|pneumon|traqueobronq|pulmonar|respirat/i.test(t) ? 'respiratoria' : /IPCS|corrente/i.test(t) ? 'corrente sanguinea'
  : /ISC|s[ií]tio cir|pele|partes moles/i.test(t) ? 'pele/ferida' : /abdom|peritonit/i.test(t) ? 'abdominal' : /mening|SNC/i.test(t) ? 'snc' : '';
/* Foco pelo BANCO (03/12/2026): IRAS/suspeita aberta no período e culturas do episódio apontam
   UM sítio só → a síndrome do protocolo que o cobre, sem perguntar ao modelo. Ambíguo → modelo. */
function focoPeloBanco(fx, sindromes) {
  const sitios = new Set(), fontes = [];
  for (const t of String(fx.irasAberta || '').split(';')) { const s = _sitioDeTopografia(t); if (s) { sitios.add(s); fontes.push('IRAS: ' + t.trim()); } }
  for (const s of (fx.sitiosCulturas || [])) if (s) { sitios.add(s); fontes.push('cultura: ' + s); }
  if (sitios.size !== 1) return null;
  const sitio = [...sitios][0];
  let cand = (sindromes || []).filter(x => sitioDaSindromeATB(x.s.id) === sitio);
  if (sitio === 'pele/ferida') {
    const cir = String(fx.cirurgiaRecente || '');
    const isc = cir ? cand.filter(x => /^isc_/.test(x.s.id)).filter(x =>
      (/cardi|revascul|valv|estern|mamar|torac/i.test(cir) && x.s.id === 'isc_parede_cardiaca')
      || (/orto|artro|osteo|fratur|pr[oó]tese|quadril|joelho|coluna|f[eê]mur|t[ií]bia|[uú]mero/i.test(cir) && x.s.id === 'isc_ortopedica')
      || (/nefrec|prostat|urol|cist|ureter|\brim\b|bexiga|renal/i.test(cir) && x.s.id === 'isc_urologica')) : [];
    if (isc.length === 1) cand = isc; else return null;   /* pele sem cirurgia ou ISC sem tipo claro: o modelo decide (necrosante, pé diabético…) */
  }
  if (sitio === 'respiratoria') cand = cand.filter(x => fx.ehUTI ? (fx.origem === 'hospitalar' ? x.s.id === 'pav_pah' : x.s.id === 'pac_grave_uti') : true);
  if (cand.length !== 1) return null;
  return { id: cand[0].s.id, pid: cand[0].pid, evidencia: fontes.join('; ') };
}

/* Protocolo aplicável pela origem e pelo setor; a ISC pós-operatória entra quando há cirurgia
   recente. Devolve a lista de ids candidatos (o foco escolhido decide entre eles). */
function protocolosCandidatos(fx) {
  const L = [];
  /* criança/neonato: os protocolos de adulto não valem; o de pediatria ainda está vazio (a homologar) */
  if (['neonatal', 'lactente', 'crianca_ate3', 'pediatrica', 'pediatrica_sem_idade'].includes(fx.faixa)) return ['pediatria'];
  if (fx.ehUTI) L.push('uti-nosocomial');
  else if (fx.origem === 'comunitária') L.push('emergencia-adulto');
  if (fx.cirurgiaRecente) L.push('isc-pos-operatoria');
  return L;
}

/* Roda o fluxograma. `perguntar(tipo, texto, opcoes)` → { resposta, evidencia, votos }:
   tipo 'sim_nao' devolve 'sim' | 'nao' | 'sem_dado'; tipo 'escolha' devolve o id da opção ou 'sem_dado'.
   `fatos`: antibiotico, dias, diaInicio, origem ('comunitária'|'hospitalar'), ehUTI, setor, sexo,
   atb90[], internacao90, mdr[], culturas[{germe, material, dia, antibiograma: Map, mecanismo}],
   concomitantes[], cirurgiaRecente (texto ou ''), irasAberta (texto ou ''), ivSoAtual, ajusteRenal. */
async function executarFluxoATB(fatos, protocolos, perguntar) {
  const fx = fatos || {};
  const droga = _canonF(fx.antibiotico);
  const caminho = [], achados = [];
  let perguntasIA = 0;
  const achar = (avaliacao, recomendacao, texto) => achados.push({ avaliacao, recomendacao, texto });
  const anotar = (no, pergunta, fonte, r) => { caminho.push({ no, pergunta, fonte, resposta: r.resposta, evidencia: r.evidencia || '', votos: r.votos || null }); return r.resposta; };
  const ia = async (no, texto, tipo, opcoes) => {
    const g = GATILHOS_JANELA[no.replace(/^protocolo:/, '')];
    if (g && typeof fx.janelaTexto === 'string' && !g[0].test(fx.janelaTexto)) return anotar(no, texto, 'banco', { resposta: g[1], evidencia: 'a janela não menciona o assunto (filtro de palavras) — modelo não consultado' });
    perguntasIA++; const r = await perguntar(tipo || 'sim_nao', texto, opcoes); return anotar(no, texto, 'ia', r);
  };
  const fechar = (extra) => {
    const ordem = typeof ORDEM_AVALIACAO !== 'undefined' ? ORDEM_AVALIACAO : { 'Correto': 0, 'Parcialmente correto': 1, 'Incorreto': 2, 'A CCIH decide': 1 };
    const pior = achados.reduce((p, a) => (ordem[a.avaliacao] || 0) > (ordem[p.avaliacao] || 0) ? a : p, { avaliacao: 'Correto', recomendacao: 'Manter' });
    return { avaliacao: pior.avaliacao, recomendacao: pior.recomendacao, achados, caminho, perguntasIA, ...extra };
  };

  /* 1) profilaxia: pelo banco quando dá (cirurgia no dia do início + droga de profilaxia) */
  let prof;
  if (!fx.cirurgiaNoInicio) prof = anotar('profilaxia', 'Profilaxia cirúrgica?', 'banco', { resposta: 'nao', evidencia: 'sem cirurgia entre D−1 e D+1 do início: tratamento' });
  else if (DROGAS_PROFILAXIA.has(droga) && fx.dias <= 1) prof = anotar('profilaxia', 'Profilaxia cirúrgica?', 'banco', { resposta: 'sim', evidencia: `${fx.cirurgiaNoInicio}; ${fx.antibiotico} por ${fx.dias} dia` });
  else prof = await ia('profilaxia', PERGUNTAS_FLUXO_ATB.profilaxia(fx.antibiotico) + (fx.cirurgiaNoInicio ? ` (houve cirurgia: ${fx.cirurgiaNoInicio})` : ''));
  if (prof === 'sim') {
    if (fx.dias > 1) achar('Incorreto', 'Suspender', `uso profilático por ${fx.dias} dias — profilaxia cirúrgica não deve passar de 24 h`);
    return fechar({ sindrome: 'profilaxia', origem: fx.origem, possivelIRAS: false });
  }
  /* 2) foco tratado */
  const candidatos = protocolosCandidatos(fx);
  const sindromes = [];
  for (const pid of candidatos) for (const s of (((protocolos || {})[pid] || {}).sindromes || [])) sindromes.push({ pid, s });
  const opcoesFoco = sindromes.map(x => [x.s.id, x.s.rotulo]).concat([['outro', 'Outro foco infeccioso descrito (fora da lista)'], ['nenhum', 'Nenhuma infecção descrita']]);
  /* sem protocolo candidato, as síndromes da emergência servem só para NOMEAR o foco */
  if (!sindromes.length) for (const s of (((protocolos || {})['emergencia-adulto'] || {}).sindromes || [])) opcoesFoco.unshift([s.id, s.rotulo]);
  /* sem protocolo candidato, as síndromes da emergência servem para NOMEAR o foco também aqui */
  const paraNomear = sindromes.length ? sindromes : (((protocolos || {})['emergencia-adulto'] || {}).sindromes || []).map(s => ({ pid: '', s }));
  const pelaBase = focoPeloBanco(fx, paraNomear);
  const foco = pelaBase ? anotar('foco', 'Foco tratado (pelo banco)', 'banco', { resposta: pelaBase.id, evidencia: pelaBase.evidencia })
    : await ia('foco', PERGUNTAS_FLUXO_ATB.foco(fx.antibiotico), 'escolha', opcoesFoco);
  if (foco === 'nenhum') {
    achar('Incorreto', 'Suspender', 'não há infecção documentada nas evoluções que justifique o antibiótico');
    return fechar({ sindrome: 'nenhuma', origem: fx.origem, possivelIRAS: false });
  }
  if (foco === 'sem_dado') achar('A CCIH decide', 'Manter', 'foco infeccioso não descrito nas evoluções da janela — confirmar a indicação');
  const escolhida = sindromes.find(x => x.s.id === foco) || null;
  const nomeada = escolhida || paraNomear.find(x => x.s.id === foco) || null;
  const rotuloFoco = nomeada ? nomeada.s.rotulo : (opcoesFoco.find(o => o[0] === foco) || [])[1] || foco;

  /* 3) origem e possível IRAS */
  let origem = fx.origem;
  anotar('origem', 'Início do antibiótico em D1–D2 da chegada?', 'banco', { resposta: fx.diaInicio != null && fx.diaInicio <= 2 ? 'sim' : 'nao', evidencia: fx.diaInicio != null ? `início em D${fx.diaInicio}` : 'dia de início desconhecido' });
  let possivelIRAS = false;
  if (origem === 'hospitalar' && foco !== 'sem_dado' && foco !== 'nenhum') {
    /* "já estava na admissão" só faz sentido perto dela: antibiótico começado depois de D14 é hospitalar */
    const sitioFoco = nomeada ? sitioDaSindromeATB(nomeada.s.id) : '';
    const adm = fx.diaInicio != null && fx.diaInicio > 14 ? anotar('focoNaAdmissao', 'A infecção já estava presente na chegada (D1–D2)?', 'banco', { resposta: 'nao', evidencia: `início em D${fx.diaInicio}: não pode ser da admissão` })
      : sitioFoco && (fx.gruposAdmissao || []).includes(sitioFoco) ? anotar('focoNaAdmissao', 'A infecção já estava presente na chegada (D1–D2)?', 'banco', { resposta: 'sim', evidencia: `infecção ${sitioFoco} documentada na admissão (dossiê)` })
      : await ia('focoNaAdmissao', PERGUNTAS_FLUXO_ATB.focoNaAdmissao(rotuloFoco));
    if (adm === 'sim') origem = 'comunitária';
    else {
      const aberta = anotar('irasAberta', 'Há suspeita ou IRAS registrada para este foco nesta internação?', 'banco', fx.irasAberta ? { resposta: 'sim', evidencia: fx.irasAberta } : { resposta: 'nao', evidencia: 'nenhuma na aba Infecções' });
      if (aberta === 'nao') { possivelIRAS = true; achar('A CCIH decide', 'Manter', `infecção ${rotuloFoco} tratada a partir de D${fx.diaInicio} sem suspeita de IRAS registrada — POSSÍVEL IRAS NÃO NOTIFICADA (abrir suspeita e passar pelo fluxograma de IRAS)`); }
    }
  }
  /* protocolo aplicável DEPOIS da origem (foco da admissão volta ao protocolo da emergência) */
  let protocoloId = escolhida ? escolhida.pid : null;
  if (!escolhida && origem === 'comunitária' && !fx.ehUTI && foco !== 'outro' && foco !== 'sem_dado') {
    const s = (((protocolos || {})['emergencia-adulto'] || {}).sindromes || []).find(x => x.id === foco);
    if (s) { protocoloId = 'emergencia-adulto'; }
  }
  const sind = protocoloId ? ((protocolos[protocoloId] || {}).sindromes || []).find(x => x.id === foco) : null;

  /* 4) perguntas do protocolo e 5) esquema esperado */
  let esquemaEsperado = [], dependeDe = '';
  if (!sind) {
    anotar('protocolo', 'Há protocolo para este foco e esta origem?', 'banco', { resposta: 'nao', evidencia: `${rotuloFoco} · ${origem}${fx.ehUTI ? ' · UTI' : ''}${fx.faixa && fx.faixa !== 'adulto' ? ' · faixa ' + fx.faixa : ''}: sem protocolo validado — a CCIH decide o esquema` });
  } else {
    const respostas = {}, desconhecidas = [];
    for (const q of (sind.perguntas || [])) {
      const banco = RESPOSTAS_PELO_BANCO[q.id] ? RESPOSTAS_PELO_BANCO[q.id](fx) : null;
      if (banco && !banco.confirmarIA) { respostas[q.id] = banco.valor; anotar('protocolo:' + q.id, q.rotulo, 'banco', { resposta: typeof banco.valor === 'boolean' ? (banco.valor ? 'sim' : 'nao') : banco.valor, evidencia: banco.evidencia }); continue; }
      const texto = PERGUNTA_IA_PROTOCOLO[q.id] || `${q.rotulo}?${(q.ajuda || []).length ? ' (' + q.ajuda.join('; ') + ')' : ''}`;
      const r = q.tipo === 'sim_nao' ? await ia('protocolo:' + q.id, texto) : await ia('protocolo:' + q.id, texto, 'escolha', q.opcoes);
      if (q.tipo === 'sim_nao') {
        if (r === 'sim') respostas[q.id] = true;
        else if (banco) { respostas[q.id] = false; caminho[caminho.length - 1].evidencia = (caminho[caminho.length - 1].evidencia ? caminho[caminho.length - 1].evidencia + ' · ' : '') + 'banco: ' + banco.evidencia; }
        else if (r === 'nao') respostas[q.id] = false;
        else desconhecidas.push(q.id);
      } else if (r !== 'sem_dado') respostas[q.id] = r; else desconhecidas.push(q.id);
    }
    const esq = esquemasPelasRespostas(sind, respostas, desconhecidas);
    esquemaEsperado = esq.esquemas.map(e => `${e.rotulo}: ${e.posologia}`);
    const admitido = esq.todas.has(droga), compativel = esq.compativeis.has(droga);
    if (admitido) anotar('esquema', `${fx.antibiotico} está no esquema do protocolo (${sind.rotulo})?`, 'banco', { resposta: 'sim', evidencia: esquemaEsperado.join(' | ') });
    else if (compativel) {
      dependeDe = (esq.dependeDe.get(droga) || []).map(id => ((sind.perguntas || []).find(q => q.id === id) || {}).rotulo || id).join('; ');
      anotar('esquema', `${fx.antibiotico} está no esquema do protocolo (${sind.rotulo})?`, 'banco', { resposta: 'sem_dado', evidencia: `admitido só se: ${dependeDe} (sem dado nas evoluções)` });
      achar('A CCIH decide', 'Manter', `${fx.antibiotico} é admitido pelo protocolo ${sind.rotulo} apenas se "${dependeDe}" — a evolução não traz esse dado; conferir`);
    } else {
      anotar('esquema', `${fx.antibiotico} está no esquema do protocolo (${sind.rotulo})?`, 'banco', { resposta: 'nao', evidencia: 'esperado: ' + esquemaEsperado.join(' | ') });
      const cult = typeof achadosDeCultura === 'function' ? achadosDeCultura(fx, droga) : { comAtual: [], resistentes: [] };
      const sensivel = cult.comAtual.length && !cult.resistentes.length;
      const just = sensivel ? 'sim' : await ia('justificativa', PERGUNTAS_FLUXO_ATB.justificativa(fx.antibiotico));
      if (just === 'nao') achar('Parcialmente correto', 'Modificar', `${fx.antibiotico} fora do protocolo ${sind.rotulo} (esperado: ${esquemaEsperado.join(' | ')}) sem cultura que o sustente nem justificativa registrada`);
      /* "sem dado" não é "não registrou": fica como dúvida, não como erro */
      else if (just !== 'sim') achar('A CCIH decide', 'Manter', `${fx.antibiotico} fora do protocolo ${sind.rotulo} (esperado: ${esquemaEsperado.join(' | ')}); a janela não mostra o motivo da escolha — conferir`);
      else caminho.push({ no: 'justificado', pergunta: 'Fora do protocolo, mas justificado', fonte: 'banco', resposta: 'sim', evidencia: sensivel ? 'cultura do episódio sensível ao antibiótico em uso' : 'justificativa registrada na evolução' });
    }
    /* 7) duração pelo protocolo */
    const adm = typeof esquemasAdmitidos === 'function' ? esquemasAdmitidos(protocolos, protocoloId, sind.id) : null;
    const max = adm && adm.duracaoMax.get(droga);
    if (max) { anotar('duracao', 'Duração dentro do protocolo?', 'banco', { resposta: fx.dias > max + 1 ? 'nao' : 'sim', evidencia: `${fx.dias} dia(s) de ${max}` }); if (fx.dias > max + 1) achar('Parcialmente correto', 'Suspender', `${fx.dias} dias de terapia, acima dos ${max} dias do protocolo para ${sind.rotulo}`); }
  }
  /* 6) cultura */
  if (typeof achadosDeCultura === 'function') {
    const cult = achadosDeCultura(fx, droga);
    cult.achados.forEach(a => achados.push(a));
    anotar('cultura', 'Antibiograma do episódio × antibiótico em uso', 'banco', { resposta: cult.resistentes.length ? 'nao' : cult.comAtual.length ? 'sim' : 'sem_dado', evidencia: cult.passos.join('; ') + (cult.achados.length ? ' · ' + cult.achados.map(a => a.texto).join(' · ') : '') });
  }
  /* 6b) muitos antibióticos ao mesmo tempo: não é regra de conduta, é gatilho de revisão (ATB-02 da
     revisão de 03/12/2026 tinha 4 antibacterianos simultâneos e passou sem achado) */
  const antibacterianos = (fx.concomitantes || []).filter(c => !/fluconazol|anidulafungina|micafungina|anfotericina|voriconazol|aciclovir|oseltamivir|ganciclovir|metronidazol/i.test(c));
  if (antibacterianos.length >= 2) {
    anotar('concomitantes', 'Quantos antibacterianos simultâneos?', 'banco', { resposta: 'nao', evidencia: `${antibacterianos.length + 1} ao mesmo tempo: ${fx.antibiotico} + ${antibacterianos.join(' + ')}` });
    achar('A CCIH decide', 'Manter', `${antibacterianos.length + 1} antibacterianos simultâneos (${fx.antibiotico} + ${antibacterianos.join(' + ')}) — conferir redundância de espectro`);
  }
  /* 8) via oral */
  if (fx.ivSoAtual && fx.dias >= 3 && !fx.ehUTI) {
    const vo = fx.febre24h === true ? anotar('viaOral', 'Estável, afebril e tolerando VO?', 'banco', { resposta: 'nao', evidencia: 'febre nas últimas 24 h (sinais vitais)' })
      : await ia('viaOral', PERGUNTAS_FLUXO_ATB.viaOral());
    /* troca IV→VO é sugestão de otimização, não erro de prescrição: dúvida para a CCIH */
    if (vo === 'sim') achar('A CCIH decide', 'Manter', 'paciente estável, afebril e tolerando via oral: considerar troca IV→VO (critérios do protocolo)');
  }
  /* 9) função renal */
  if (fx.ajusteRenal) {
    const ja = caminho.find(c => /tfgBaixa|riscoRenal/.test(c.no));
    const renal = ja ? ja.resposta : await ia('funcaoRenal', PERGUNTAS_FLUXO_ATB.funcaoRenal());
    if (renal === 'sim') achar('Parcialmente correto', 'Ajustar dose', `função renal reduzida e ${fx.antibiotico} tem ajuste renal na tabela do protocolo — conferir a dose`);
  }
  return fechar({ sindrome: foco, rotuloFoco, protocoloId, origem, possivelIRAS, esquemaEsperado, dependeDe });
}

/* Texto da JANELA do curso para as perguntas ao modelo: evoluções (médicas e as com sinais de
   infecção) e sinais vitais de D(início−3) até hoje, com cota por dia (igual ao script de revisão). */
function textoDaJanelaATB(evolucoes, vitais, d0, d1, limite) {
  const max = limite || 30000;
  const dias = [];
  for (let dd = d0; dd <= d1; dd++) {
    const L = (vitais || []).filter(v => v.dia === dd).map(v => `D${dd} — sinais vitais alterados: ${v.alterados.join(', ')}`);
    const vistos = new Set();
    for (const e of (evolucoes || []).filter(e => e.dia === dd && (e.grupoCategoria === 'medica' || (e.sinaisLista || []).length))
      .sort((a, b) => (a.grupoCategoria === 'medica' ? 0 : 1) - (b.grupoCategoria === 'medica' ? 0 : 1))) {
      const t = String(e.texto).replace(/\s+/g, ' ').trim();
      if (!t || vistos.has(t.slice(0, 120))) continue; vistos.add(t.slice(0, 120));
      L.push(`D${dd} — ${e.rotuloCategoria || 'Evolução'}: ${t}`);
    }
    if (L.length) dias.push(L);
  }
  if (!dias.length) return '';
  const cota = Math.floor(max / dias.length);
  return dias.map(L => { const t = L.join('\n'); return t.length > cota ? t.slice(0, cota) + ' […]' : t; }).join('\n');
}

/* Ordem das mensagens (03/12/2026, medido): instrução GENÉRICA no sistema (igual para todas as
   perguntas) → TEXTO da janela → PERGUNTA no fim da mensagem do usuário. O Ollama reaproveita o
   cache do prefixo (sistema + texto), e cada pergunta seguinte do mesmo caso custa ~1,5 s em vez de
   ~7 s. Com a janela no sistema e a instrução depois, o modelo parava de copiar o trecho — por isso
   a regra do trecho fica ANTES do texto. */
const SISTEMA_PERGUNTAS = `Você recebe evoluções clínicas de alguns dias de uma internação (TEXTO) e, no fim, UMA PERGUNTA sobre elas. Responda SOMENTE com um JSON com três campos:
- valor: para pergunta de sim/não, "presente" (o texto mostra que sim), "ausente" (o texto mostra que não — ex.: "afebril", "nega alergias", "sem queixas") ou "sem_dado" (o texto não permite saber); para pergunta de escolha, o código da opção entre aspas, ou "sem_dado".
- dia: o "Dn" do achado ("" se sem_dado).
- trecho: OBRIGATÓRIO quando valor não é "sem_dado" — um trecho CURTO (até 200 caracteres) do TEXTO, COPIADO EXATAMENTE, que sustenta a resposta (também para "ausente"). Resposta sem trecho não vale: nesse caso use "sem_dado".
Só o texto conta; não use conhecimento externo.`;
function mensagemComJanela(janela, pergunta, opcoes) {
  /* medido em 03/12/2026: pedir explicitamente "código da opção + trecho curto" na escolha evita o
     "sem_dado" sem trecho e o JSON inválido por trecho longo */
  const q = opcoes ? `Pergunta de ESCOLHA: ${pergunta}\nOpções: ${opcoes.map(o => Array.isArray(o) ? `"${o[0]}" = ${o[1]}` : `"${o}"`).join('; ')}.\nResponda com o código da opção e copie um trecho curto do TEXTO que sustenta a escolha. Use "sem_dado" só se o texto não permite saber.` : `Pergunta: ${pergunta}`;
  return `=== TEXTO ===\n${janela}\n\n=== PERGUNTA ===\n${q}\nLembre: trecho curto, copiado exatamente do TEXTO acima. Responda SOMENTE com o JSON.`;
}
/* mantida para quem ainda chama (mesma função, nome antigo) */
function mensagemDaJanela(janela) { return mensagemComJanela(janela, ''); }

/* Prompt e esquema da pergunta de ESCOLHA ao modelo (a de sim/não é a de fluxos-anvisa.js). */
function promptEscolhaUnica(pergunta, opcoes) {
  const lista = (opcoes || []).map(o => Array.isArray(o) ? `"${o[0]}" = ${o[1]}` : `"${o}"`).join('; ');
  return `Você recebe evoluções clínicas de alguns dias de uma internação. Responda UMA pergunta de escolha, só com base no texto.
Pergunta: ${pergunta}
Opções: ${lista}; "sem_dado" = o texto não permite saber.
- valor: o código da opção (exatamente como escrito entre aspas).
- dia: "Dn" do achado ("" se sem_dado).
- trecho: o trecho COPIADO EXATAMENTE do texto que sustenta a escolha (obrigatório; sem trecho, use "sem_dado").
Responda SOMENTE com o JSON.`;
}
function esquemaEscolhaUnica(opcoes) {
  const ids = (opcoes || []).map(o => Array.isArray(o) ? String(o[0]) : String(o)).concat(['sem_dado']);
  return { type: 'object', properties: { valor: { type: 'string', enum: ids }, dia: { type: 'string' }, trecho: { type: 'string' } }, required: ['valor', 'dia', 'trecho'] };
}
function votarEscolhaUnica(respostasTexto, opcoes) {
  const ids = new Set((opcoes || []).map(o => Array.isArray(o) ? String(o[0]) : String(o)));
  const lidas = (respostasTexto || []).map(t => {
    let o = {};
    try { o = JSON.parse(t); } catch (e) { const m = /\{[\s\S]*\}/.exec(String(t || '')); if (m) { try { o = JSON.parse(m[0]); } catch (e2) { o = {}; } } }
    let v = ids.has(String(o.valor)) ? String(o.valor) : 'sem_dado';
    if (v !== 'sem_dado' && String(o.trecho || '').trim().length < 4) v = 'sem_dado';
    return { valor: v, dia: o.dia || '', trecho: String(o.trecho || '').trim() };
  });
  const votos = lidas.map(l => l.valor);
  const cont = new Map(); votos.forEach(v => cont.set(v, (cont.get(v) || 0) + 1));
  let valor = 'sem_dado';
  for (const [v, n] of cont) if (v !== 'sem_dado' && n * 2 > votos.length) valor = v;
  const ex = lidas.find(l => l.valor === valor) || {};
  return { resposta: valor, evidencia: ex.trecho ? `"${ex.trecho.replace(/\s+/g, ' ').slice(0, 240)}"${ex.dia ? ' (' + ex.dia + ')' : ''}` : '', votos };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SO_IV_ATB, DROGAS_PROFILAXIA, GATILHOS_JANELA, sitioDaSindromeATB, focoPeloBanco, textoDaJanelaATB, RESPOSTAS_PELO_BANCO, PERGUNTA_IA_PROTOCOLO, PERGUNTAS_FLUXO_ATB, esquemasPelasRespostas, protocolosCandidatos, executarFluxoATB, promptEscolhaUnica, esquemaEscolhaUnica, votarEscolhaUnica, mensagemDaJanela, SISTEMA_PERGUNTAS, mensagemComJanela };
}
