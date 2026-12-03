/* ---- Ficha de análise de antibioticoterapia (01/12/2026) ----
   Mesma ideia da ficha de IRAS: o CÓDIGO levanta os fatos estruturados (dias de internação,
   origem comunitária × hospitalar, protocolo aplicável, antibiótico prévio, MDR, culturas do
   episódio com antibiograma, dias de terapia), o MODELO só preenche o que está no texto das
   evoluções (foco, gravidade, alergia, função renal, via oral, justificativa — cada item com o
   trecho), e a ÁRVORE decide, na ordem do raciocínio da CCIH:
     profilaxia → indicação → cultura (resistência / descalonamento) → protocolo → duração →
     via oral → função renal.
   Todos os achados são listados (não só o primeiro): a revisão humana precisa ver tudo para
   julgar se a análise está sendo complacente. As regras clínicas são as do protocolo validado
   (protocolo-atb.js); onde ele não define, a saída é "a CCIH decide", nunca uma regra inventada.

   Saída nas categorias da tela: avaliação Correto / Parcialmente correto / Incorreto e
   recomendação Manter / Ajustar dose / Descalonar / Modificar / Suspender. Puro (Node). */

/* grafias do laboratório × protocolo que drogaCanonicaATB ainda não une */
const _ALIAS_ATB = { linezolide: 'linezolida', imipenemcilastatina: 'imipenem', piperacilinatazobactan: 'piperacilinatazobactam',
  sulfametoxazoltrimetoprim: 'sulfametoxazoltrimetoprima', polimixina: 'polimixinab', penicilinagcristalina: 'penicilinacristalina' };
const _canon = nome => {
  const c = typeof drogaCanonicaATB === 'function' ? drogaCanonicaATB(nome)
    : String(nome == null ? '' : nome).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
  return _ALIAS_ATB[c] || c;
};

/* Espectro (1 = mais estreito). Serve para sugerir descalonamento quando a cultura mostra
   sensibilidade a droga de nível menor. Lista conservadora; droga fora dela não gera sugestão. */
const ESPECTRO_ATB = {
  meropenem: 5, imipenem: 5, imipenemcilastatina: 5, polimixinab: 5, polimixinae: 5, colistina: 5, tigeciclina: 5, ceftazidimaavibactam: 5,
  ertapenem: 4, piperacilinatazobactam: 4, cefepima: 4, ceftazidima: 4,
  ceftriaxona: 3, cefotaxima: 3, ciprofloxacino: 3, levofloxacino: 3, moxifloxacino: 3, amicacina: 3, gentamicina: 3,
  ampicilinasulbactam: 2, amoxicilinaacidoclavulanico: 2, cefuroxima: 2, sulfametoxazoltrimetoprima: 2,
  cefazolina: 1, cefalexina: 1, ampicilina: 1, amoxicilina: 1, oxacilina: 1, penicilina: 1, penicilinacristalina: 1, nitrofurantoina: 1
};
/* anti-MRSA: com Staphylococcus sensível à oxacilina, descalonar para oxacilina/cefazolina */
const ANTI_MRSA = new Set(['vancomicina', 'teicoplanina', 'linezolida', 'linezolide', 'daptomicina']);

/* Antibiograma de UMA cultura → Map(droga canônica → 'S'|'I'|'R'). Lê a aba sensibilidade e o
   texto da coluna Antibiograma nos dois formatos que existem no banco
   ("Droga: Sensível; Droga: Resistente" e "Sensível: a, b | Resistente: c"). */
function antibiogramaDaCultura(cultura, linhasSensibilidade) {
  const m = new Map();
  const letra = v => { const t = String(v || '').trim().toLowerCase(); return /^s|sens/.test(t) ? 'S' : /^i|interm/.test(t) ? 'I' : /^r|resist/.test(t) ? 'R' : ''; };
  for (const s of (linhasSensibilidade || [])) { const l = letra(s.Resultado); if (l && s.Antibiotico) m.set(_canon(s.Antibiotico), l); }
  const texto = String((cultura && cultura.Antibiograma) || '');
  for (const parte of texto.split(/[;|]/)) {
    const [a, b] = parte.split(':').map(x => String(x || '').trim());
    if (!a || !b) continue;
    if (letra(b) && !letra(a)) { if (!m.has(_canon(a))) m.set(_canon(a), letra(b)); }
    else if (letra(a)) for (const d of b.split(',')) { const c = _canon(d.trim()); if (c && !m.has(c)) m.set(c, letra(a)); }
  }
  return m;
}

/* Protocolo → para a síndrome: TODAS as drogas que algum esquema admite (percorrendo todas as
   respostas possíveis das perguntas) e a duração máxima escrita na posologia de cada droga.
   Devolve { drogas: Set, duracaoMax: Map(droga → dias) } ou null se a síndrome não existe. */
function esquemasAdmitidos(protocolos, protocoloId, sindromeId) {
  const prot = (protocolos || {})[protocoloId];
  const sind = prot && (prot.sindromes || []).find(s => s.id === sindromeId);
  if (!sind || typeof sind.decidir !== 'function') return null;
  const perguntas = sind.perguntas || [];
  /* opções vêm como [valor, rótulo] (ou objeto, ou texto) */
  const valoresDe = q => q.tipo === 'sim_nao' ? [true, false]
    : (q.opcoes || []).map(o => Array.isArray(o) ? o[0] : (o && typeof o === 'object') ? (o.valor || o.id || o.rotulo) : o);
  const drogas = new Set(), duracaoMax = new Map();
  const percorrer = (i, r) => {
    if (i === perguntas.length) {
      let res = null;
      try { res = sind.decidir(r); } catch (e) { return; }
      for (const e of ((res && res.esquemas) || [])) {
        const dias = [...String(e.posologia || '').matchAll(/(\d+)\s*(?:[–-]\s*(\d+))?\s*dias/g)].map(x => Number(x[2] || x[1]));
        for (const d of (e.drogas || [])) {
          const c = _canon(d);
          drogas.add(c);
          if (dias.length) duracaoMax.set(c, Math.max(duracaoMax.get(c) || 0, ...dias));
        }
      }
      return;
    }
    for (const v of valoresDe(perguntas[i])) percorrer(i + 1, { ...r, [perguntas[i].id]: v });
  };
  percorrer(0, {});
  return { drogas, duracaoMax, rotulo: sind.rotulo };
}

/* ---- O que o MODELO preenche (só o que está no texto) ---- */
const ELEMENTOS_FICHA_ATB = [
  ['indicacao_infecciosa', 'Há infecção documentada ou suspeita clínica registrada pelo médico que justifique ESTE antibiótico (foco descrito)?'],
  ['uso_profilatico', 'Este antibiótico está sendo usado como PROFILAXIA (cirúrgica ou outra), e não como tratamento?'],
  ['choque_sepse', 'Sepse grave ou choque séptico (droga vasoativa, hipotensão, lactato alto) no início ou durante o curso?'],
  ['alergia_betalactamico', 'Alergia a penicilina ou outro beta-lactâmico registrada?'],
  ['funcao_renal_reduzida', 'Função renal reduzida (clearance < 50 mL/min, creatinina elevada, lesão renal aguda ou diálise)?'],
  ['estavel_tolera_vo', 'Paciente estável, afebril há pelo menos 24 h e tolerando via oral (ou por sonda)?'],
  ['justificativa_registrada', 'O médico registrou POR QUE escolheu ou trocou este antibiótico (cultura, falha, orientação da CCIH/infectologia)?']
];

function promptFichaATB(antibiotico, sindromes) {
  const linhas = ELEMENTOS_FICHA_ATB.map(([k, p]) => `- ${k}: ${p}`).join('\n');
  const lista = (sindromes || []).map(s => `${s.id} (${s.rotulo})`).join('; ');
  return `# Tarefa: preencher a ficha de análise do antibiótico ${antibiotico}

Você recebe os FATOS já levantados pelo sistema (dias de internação, antibióticos, culturas) e o dossiê da internação com as evoluções. NÃO julgue se o antibiótico está certo: apenas verifique no texto os elementos abaixo, olhando o período do curso deste antibiótico.

Para cada elemento: valor "presente", "ausente" ou "sem_dado"; dia "Dn"; e o trecho COPIADO EXATAMENTE do dossiê que sustenta o valor — também para "ausente". Sem trecho, use "sem_dado". Não invente.

Elementos:
${linhas}

Além disso, "sindrome": o foco infeccioso que o médico está tratando com este antibiótico, escolhido desta lista: ${lista}; ou "outra" (foco diferente dos da lista) ou "nenhuma" (sem foco descrito) — com o trecho que mostra o foco.

Responda SOMENTE com o JSON da ficha.`;
}

function esquemaJsonFichaATB(sindromes) {
  const item = { type: 'object', properties: { valor: { type: 'string', enum: ['presente', 'ausente', 'sem_dado'] }, dia: { type: 'string' }, trecho: { type: 'string' } }, required: ['valor', 'dia', 'trecho'] };
  const props = Object.fromEntries(ELEMENTOS_FICHA_ATB.map(([k]) => [k, item]));
  props.sindrome = { type: 'object', properties: { valor: { type: 'string', enum: (sindromes || []).map(s => s.id).concat(['outra', 'nenhuma']) }, trecho: { type: 'string' } }, required: ['valor', 'trecho'] };
  return { type: 'object', properties: props, required: Object.keys(props) };
}

/* Lê a ficha (sem trecho = sem_dado, como na ficha de IRAS) */
function lerFichaATB(texto) {
  let obj = {};
  const t = String(texto || '');
  try { obj = JSON.parse(t); } catch (e) { const m = /\{[\s\S]*\}/.exec(t); if (m) { try { obj = JSON.parse(m[0]); } catch (e2) { obj = {}; } } }
  const saida = {};
  for (const [k] of ELEMENTOS_FICHA_ATB) {
    const e = obj && obj[k];
    let valor = e && ['presente', 'ausente', 'sem_dado'].includes(String(e.valor || '').trim()) ? String(e.valor).trim() : 'sem_dado';
    const trecho = e && e.trecho ? String(e.trecho).trim() : '';
    if (valor !== 'sem_dado' && trecho.length < 4) valor = 'sem_dado';
    saida[k] = { valor, dia: e && e.dia ? String(e.dia) : '', trecho };
  }
  const s = obj && obj.sindrome;
  saida.sindrome = { valor: s && s.valor ? String(s.valor).trim() : 'nenhuma', trecho: s && s.trecho ? String(s.trecho).trim() : '' };
  return saida;
}

/* Votação entre rodadas: por elemento, maioria; empate vira sem_dado. Síndrome: maioria, senão
   "indefinida". */
function votarFichasATB(fichas) {
  const lista = (fichas || []).filter(Boolean);
  const saida = {};
  for (const [k] of ELEMENTOS_FICHA_ATB) {
    const votos = lista.map(f => (f[k] || {}).valor || 'sem_dado');
    let valor = 'sem_dado';
    for (const v of ['presente', 'ausente', 'sem_dado']) if (votos.filter(x => x === v).length * 2 > votos.length) valor = v;
    const ex = lista.find(f => (f[k] || {}).valor === valor) || {};
    saida[k] = { valor, dia: (ex[k] || {}).dia || '', trecho: (ex[k] || {}).trecho || '', votos };
  }
  const sv = lista.map(f => (f.sindrome || {}).valor || 'nenhuma');
  const maior = sv.find(v => sv.filter(x => x === v).length * 2 > sv.length);
  const ex = lista.find(f => (f.sindrome || {}).valor === maior) || {};
  saida.sindrome = { valor: maior || 'indefinida', trecho: (ex.sindrome || {}).trecho || '', votos: sv };
  return saida;
}

/* ---- A árvore ----
   fatos (do código): { antibiotico, dias (de terapia), diaInicio (D da internação no início do
   curso), origem: 'comunitária'|'hospitalar', protocoloId|null, ehUTI, ivSoAtual (bool),
   culturas: [{ germe, material, dia, antibiograma: Map }], concomitantes: [droga],
   ajusteRenal: bool (a droga está na tabela de ajuste renal) }
   protocolos: PROTOCOLOS_ATB. Devolve { avaliacao, recomendacao, achados, passos }. */
/* Cultura × antibiótico em uso (reaproveitado pelo fluxograma de antibióticos): germe resistente
   não coberto por concomitante → Incorreto/Modificar; MSSA em anti-MRSA → Descalonar; sensível a
   espectro menor com ≥ 3 dias → Descalonar. Devolve { passos, achados, resistentes, comAtual }. */
function achadosDeCultura(fx, droga) {
  const achados = [], passos = [];
  const achar = (avaliacao, recomendacao, texto) => achados.push({ avaliacao, recomendacao, texto });
  const culturas = fx.culturas || [];
  const comAtual = culturas.filter(c => c.antibiograma && c.antibiograma.has(droga));
  const resistentes = comAtual.filter(c => c.antibiograma.get(droga) === 'R');
  const outrasAtivas = (fx.concomitantes || []).map(_canon);
  if (resistentes.length) {
    const cobertoPorOutra = resistentes.every(c => outrasAtivas.some(o => c.antibiograma.get(o) === 'S'));
    passos.push(`cultura: ${resistentes.map(c => c.germe).join(', ')} RESISTENTE a ${fx.antibiotico}${cobertoPorOutra ? ' (coberto por outro antibiótico em uso)' : ''}`);
    if (!cobertoPorOutra) achar('Incorreto', 'Modificar', `germe resistente ao antibiótico em uso: ${resistentes.map(c => `${c.germe} em ${c.material} (D${c.dia})`).join('; ')}`);
  } else if (comAtual.length) passos.push(`cultura: germe sensível a ${fx.antibiotico}`);
  else if (culturas.length) passos.push('cultura: positiva, mas o antibiótico em uso não foi testado');
  else passos.push('cultura: nenhuma positiva no episódio');
  const nivelAtual = ESPECTRO_ATB[droga];
  for (const c of culturas) {
    if (!c.antibiograma) continue;
    if (ANTI_MRSA.has(droga) && /staphylococcus aureus|s\. aureus/i.test(c.germe || '') && c.antibiograma.get('oxacilina') === 'S') {
      achar('Parcialmente correto', 'Descalonar', `${c.germe} sensível à oxacilina (MSSA): trocar ${fx.antibiotico} por oxacilina ou cefazolina`);
    }
    if (!nivelAtual || c.antibiograma.get(droga) === 'R') continue;
    const menores = [...c.antibiograma.entries()].filter(([d, r]) => r === 'S' && ESPECTRO_ATB[d] && ESPECTRO_ATB[d] < nivelAtual).map(([d]) => d);
    if (menores.length && fx.dias >= 3) achar('Parcialmente correto', 'Descalonar', `${c.germe} sensível a antibiótico de espectro menor: ${menores.slice(0, 4).join(', ')}`);
  }
  return { passos, achados, resistentes, comAtual };
}

/* 'A CCIH decide' (dúvida) pesa menos que um achado concreto: a manchete é o achado (03/12/2026) */
const ORDEM_AVALIACAO = { 'Correto': 0, 'A CCIH decide': 0.5, 'Parcialmente correto': 1, 'Incorreto': 2 };
function decidirFichaATB(fatos, ficha, protocolos) {
  const fx = fatos || {}, f = ficha || {};
  const v = k => (f[k] || {}).valor || 'sem_dado';
  const pres = k => v(k) === 'presente', aus = k => v(k) === 'ausente';
  const droga = _canon(fx.antibiotico);
  const achados = [], passos = [];
  const achar = (avaliacao, recomendacao, texto) => achados.push({ avaliacao, recomendacao, texto });

  /* 1) profilaxia prolongada */
  if (pres('uso_profilatico')) {
    passos.push(`profilaxia (${fx.dias} dia(s) de uso)`);
    if (fx.dias > 1) achar('Incorreto', 'Suspender', `uso profilático por ${fx.dias} dias — profilaxia cirúrgica não deve passar de 24 h`);
  }
  /* 2) indicação */
  const sindrome = (f.sindrome || {}).valor || 'indefinida';
  if (!pres('uso_profilatico')) {
    if (aus('indicacao_infecciosa') || sindrome === 'nenhuma') {
      passos.push('indicação: sem foco infeccioso descrito');
      achar(aus('indicacao_infecciosa') ? 'Incorreto' : 'A CCIH decide', aus('indicacao_infecciosa') ? 'Suspender' : 'Manter',
        aus('indicacao_infecciosa') ? 'não há infecção documentada que justifique o antibiótico' : 'foco infeccioso não descrito nas evoluções — confirmar a indicação');
    } else passos.push(`indicação: foco ${sindrome}${pres('indicacao_infecciosa') ? '' : ' (indicação sem trecho claro)'}`);
  }
  /* 3) cultura: resistência e descalonamento */
  const cult = achadosDeCultura(fx, droga);
  passos.push(...cult.passos); achados.push(...cult.achados);
  const resistentes = cult.resistentes, comAtual = cult.comAtual;
  /* 4) protocolo */
  let adm = null;
  if (!fx.protocoloId) passos.push(`protocolo: não há protocolo para infecção ${fx.origem || ''} fora da UTI — a CCIH decide`);
  else if (sindrome === 'outra' || sindrome === 'indefinida' || sindrome === 'nenhuma') passos.push('protocolo: foco fora da lista do protocolo');
  else {
    adm = esquemasAdmitidos(protocolos, fx.protocoloId, sindrome);
    if (!adm) passos.push(`protocolo: síndrome ${sindrome} não encontrada`);
    else if (adm.drogas.has(droga)) passos.push(`protocolo (${adm.rotulo}): ${fx.antibiotico} está entre os esquemas admitidos`);
    else {
      const justificado = pres('justificativa_registrada') || resistentes.length === 0 && comAtual.length > 0;
      passos.push(`protocolo (${adm.rotulo}): ${fx.antibiotico} NÃO está em nenhum esquema${justificado ? ' — mas há justificativa/cultura' : ''}`);
      if (!justificado) achar('Parcialmente correto', 'Modificar', `${fx.antibiotico} fora do protocolo para ${adm.rotulo} (admitidos: ${[...adm.drogas].slice(0, 6).join(', ')}) sem justificativa registrada`);
    }
  }
  /* 5) duração */
  const max = adm && adm.duracaoMax.get(droga);
  if (max) {
    passos.push(`duração: ${fx.dias} dia(s) de ${max} do protocolo`);
    if (fx.dias > max + 1) achar('Parcialmente correto', 'Suspender', `${fx.dias} dias de terapia, acima dos ${max} dias do protocolo para ${adm.rotulo}`);
  } else passos.push(`duração: ${fx.dias} dia(s) — o protocolo não fixa duração para este caso`);
  /* 6) via oral */
  if (fx.ivSoAtual && pres('estavel_tolera_vo') && fx.dias >= 3) achar('Parcialmente correto', 'Modificar', 'paciente estável, afebril e tolerando via oral: considerar troca IV→VO (critérios do protocolo)');
  /* 7) função renal */
  if (pres('funcao_renal_reduzida') && fx.ajusteRenal) achar('Parcialmente correto', 'Ajustar dose', `função renal reduzida e ${fx.antibiotico} tem ajuste renal na tabela do protocolo — conferir a dose`);

  const pior = achados.reduce((p, a) => ORDEM_AVALIACAO[a.avaliacao] > ORDEM_AVALIACAO[p.avaliacao] ? a : p, { avaliacao: 'Correto', recomendacao: 'Manter' });
  return { avaliacao: pior.avaliacao, recomendacao: pior.recomendacao, achados, passos };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { _canon, ESPECTRO_ATB, ANTI_MRSA, ORDEM_AVALIACAO, antibiogramaDaCultura, esquemasAdmitidos, achadosDeCultura, ELEMENTOS_FICHA_ATB, promptFichaATB, esquemaJsonFichaATB, lerFichaATB, votarFichasATB, decidirFichaATB };
}
