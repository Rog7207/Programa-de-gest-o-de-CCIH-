/* ---- Fluxogramas de decisão (03/12/2026, ideia da CCIH) ----
   Em vez de a IA preencher a ficha inteira, as perguntas vêm UMA A UMA, na ordem do critério da
   NT ANVISA 03/2026, e o caminho PARA assim que chega a uma conclusão. Cada nó é respondido pela
   fonte mais confiável:
     fonte 'banco' — dado estruturado (datas, germe, hemoculturas, dispositivos, IRAS anterior),
                     respondido pelo código, na hora;
     fonte 'ia'    — só o que depende do texto clínico (febre, sintomas, infecção em outro sítio),
                     com UMA pergunta curta sobre os dias da janela.
   Cada nó: { pergunta, fonte, avaliar(ctx) | perguntaIA(ctx), <resposta>: próximo nó | {fim, motivo} }.
   Respostas: 'sim' | 'nao' | 'sem_dado' (e, no nó do PIR, 'agravamento').
   O resultado traz o CAMINHO percorrido — é o fluxograma preenchido que a equipe confere.
   Puro (Node). */

/* Contagem de colônias: o banco não guarda (0 de 1.160 uroculturas positivas em dez/2026 — o
   laboratório manda só "positiva" e o germe). Com true, urocultura positiva pelo laboratório vale
   como ≥ 10^5 UFC/mL, com a ressalva no relatório — decisão da CCIH (03/12/2026). Com false, a
   resposta seria 'sem_dado' e o caso terminaria incerto por falta da contagem. */
const UROCULTURA_POSITIVA_VALE_10E5 = true;

/* Cada fim traz também a CLASSIFICAÇÃO sugerida para a cultura do agente (CLASSIFICACOES_CULTURA,
   esquemas.js) — decisão da CCIH (03/12/2026): no PIR o germe novo é IRAS, vinculado à IRAS que
   já existe; sem critério, colonização (D3+) ou presente na admissão (D1–D2); amostra única de
   contaminante, contaminação. Incerto não sugere nada. */
const _fimF = (decisao, motivo, cultura) => ({ fim: decisao, motivo, cultura: cultura || (decisao === 'confirmar' ? 'IRAS' : '') });

/* Nó comum às topografias com PIR: IRAS confirmada do mesmo sítio, na mesma internação, há até
   13 dias (ou mais grave → agravamento, reclassifica o caso existente). */
function _noPIR(proximo) {
  return {
    pergunta: 'Há IRAS confirmada do mesmo sítio nesta internação nos 14 dias anteriores (PIR)?',
    fonte: 'banco',
    avaliar: ctx => {
      const a = ctx.infeccaoAnterior;
      if (!a) return { resposta: 'nao', evidencia: 'nenhuma no período' };
      const ev = `${a.id} (${a.topografia}) confirmada ${a.dias} dia(s) antes`;
      return ctx.agravamento ? { resposta: 'agravamento', evidencia: ev + ' — a suspeita atual é MAIS grave' } : { resposta: 'sim', evidencia: ev };
    },
    sim: _fimF('descartar', 'mesma infecção (PIR) — germe novo é ACRESCENTADO à IRAS existente, não abre outra (NT 03/2026, Quadro 14)', 'IRAS'), nao: proximo, agravamento: proximo
  };
}
/* D1 = CHEGADA ao hospital (decisão da CCIH, 03/12/2026): a emergência conta, mesmo quando ela é
   um atendimento separado do da internação. Reinternação precoce (alta no dia da chegada ou na
   véspera): o evento de D1–D2 é atribuído à internação anterior (NT 03/2026, atribuição na
   transferência/admissão) — não é "presente na admissão", segue o fluxo. */
function _noAdmissao(proximo) {
  return {
    pergunta: 'O evento é de D1–D2 da chegada ao hospital (emergência incluída)?', fonte: 'banco',
    avaliar: ctx => {
      const dia = ctx.diaDesdeChegada != null ? ctx.diaDesdeChegada : ctx.diaEvento;
      if (dia == null) return { resposta: 'sem_dado', evidencia: 'dia do evento desconhecido' };
      const ev = `D${dia} desde a chegada${ctx.chegadaOrigem ? ' (' + ctx.chegadaOrigem + ')' : ''}`;
      if (dia > 2) return { resposta: 'nao', evidencia: ev };
      if (ctx.altaAnterior) return { resposta: 'reinternacao', evidencia: `${ev}; reinternação: alta anterior em ${ctx.altaAnterior.data}${ctx.altaAnterior.setor ? ' (' + ctx.altaAnterior.setor + ')' : ''} — atribuir à internação anterior` };
      return { resposta: 'sim', evidencia: ev };
    },
    sim: _fimF('descartar', 'presente na admissão', 'Presente na admissão'), nao: proximo, reinternacao: proximo, sem_dado: proximo
  };
}
/* Pergunta da "outra causa reconhecida" (NT: o sinal não pode ter outra causa reconhecida). */
function _noOutraCausa(simFim, naoProximo) {
  return { pergunta: 'Os sinais foram atribuídos pelo médico a OUTRA causa reconhecida?', fonte: 'ia',
    perguntaIA: ctx => `O médico escreveu que a febre ou os outros sinais${ctx.topografiaAtual ? ' (que poderiam indicar ' + ctx.topografiaAtual + ')' : ''} têm OUTRA causa, NOMEANDO essa causa — por exemplo outro foco de infecção já diagnosticado (pneumonia, ferida, abdome, cateter), reação a medicamento ou transfusão, doença de base? Só responda "presente" se o trecho copiado NOMEIA a outra causa; febre descrita sem causa nomeada é "ausente".`,
    /* descartar por aqui é o erro mais grave: só com os 3 votos "sim" (sem parada antecipada) */
    unanime: true,
    sim: simFim, nao: naoProximo, sem_dado: naoProximo };
}

const FLUXOS_ANVISA = {
  ipcs: {
    rotulo: 'IPCS — infecção primária de corrente sanguínea (NT 03/2026)',
    inicio: 'pir',
    nos: {
      pir: _noPIR('admissao'),
      admissao: _noAdmissao('temHemo'),
      temHemo: { pergunta: 'Há hemocultura positiva ligada à suspeita?', fonte: 'banco',
        avaliar: ctx => ctx.agente && ctx.agente.naHemocultura ? { resposta: 'sim', evidencia: `${ctx.agente.germe} em ${ctx.agente.material} (D${ctx.agente.dia})` } : { resposta: 'nao', evidencia: 'sem hemocultura vinculada' },
        sim: 'contaminante', nao: _fimF('incerto', 'sem hemocultura vinculada — a CCIH decide') },
      contaminante: { pergunta: 'O germe é contaminante comum de pele (SCN, Bacillus, Corynebacterium, Cutibacterium, Micrococcus, Aerococcus, S. viridans)?', fonte: 'banco',
        avaliar: ctx => ({ resposta: ctx.agente.contaminante ? 'sim' : 'nao', evidencia: ctx.agente.germe }),
        sim: 'neonatalContaminante', nao: 'secundaria' },
      neonatalContaminante: { pergunta: 'Paciente na faixa neonatal?', fonte: 'banco',
        avaliar: ctx => ({ resposta: ctx.faixa === 'neonatal' ? 'sim' : 'nao', evidencia: ctx.faixaTexto || ctx.faixa }),
        sim: _fimF('incerto', 'contaminante em neonato: critério do manual de neonatologia — a CCIH decide'), nao: 'segundaAmostra' },
      segundaAmostra: { pergunta: 'Há 2ª hemocultura com o mesmo germe, de coleta separada, no mesmo dia ou no seguinte?', fonte: 'banco',
        avaliar: ctx => (ctx.hemoculturasMesmoGerme || []).length
          ? { resposta: 'sim', evidencia: ctx.hemoculturasMesmoGerme.map(h => `${h.germe} D${h.dia}`).join('; ') } : { resposta: 'nao', evidencia: 'amostra única' },
        sim: 'sinaisContaminante', nao: _fimF('descartar', 'contaminante (amostra única)', 'Contaminação') },
      sinaisContaminante: { pergunta: ctx => ['lactente', 'pediatrica_sem_idade'].includes(ctx.faixa)
          ? 'Febre > 38 °C, hipotermia < 35 °C, apneia ou bradicardia nos dias da janela?' : 'Febre > 38 °C, calafrios ou hipotensão nos dias da janela?',
        fonte: 'ia', perguntaIA: ctx => ['lactente', 'pediatrica_sem_idade'].includes(ctx.faixa)
          ? 'O paciente teve febre (temperatura > 38 °C), hipotermia (< 35 °C), apneia ou bradicardia nesses dias?'
          : 'O paciente teve febre (temperatura > 38 °C), calafrios ou hipotensão (PA sistólica ≤ 90 mmHg) nesses dias?',
        sim: 'outraCausaIpcs', nao: _fimF('descartar', 'não preenche critério (contaminante sem sinais)', 'Contaminação'), sem_dado: _fimF('incerto', 'faltam dados de sinais na janela') },
      outraCausaIpcs: _noOutraCausa(_fimF('descartar', 'sinais com outra causa reconhecida (contaminante)', 'Contaminação'), 'secundaria'),
      secundaria: { pergunta: 'O mesmo germe aparece em cultura de OUTRO sítio no período?', fonte: 'banco',
        avaliar: ctx => (ctx.outroSitioMesmoGerme || []).length
          ? { resposta: 'sim', evidencia: ctx.outroSitioMesmoGerme.map(c => `${c.material} D${c.dia}`).join('; ') } : { resposta: 'nao', evidencia: 'nenhuma' },
        sim: 'infeccaoOutroSitio', nao: 'cvc' },
      infeccaoOutroSitio: { pergunta: ctx => `Há infecção documentada no outro sítio (${(ctx.outroSitioMesmoGerme || [])[0] ? ctx.outroSitioMesmoGerme[0].material : '?'})?`,
        fonte: 'ia', perguntaIA: ctx => `Há infecção diagnosticada ou descrita pelo médico no sítio de onde veio a cultura de ${(ctx.outroSitioMesmoGerme || [])[0] ? ctx.outroSitioMesmoGerme[0].material : 'outro sítio'} (por exemplo pneumonia, infecção urinária, de ferida ou abdominal)?`,
        sim: _fimF('descartar', 'secundária a outro sítio', 'Bacteremia secundária'), nao: _fimF('incerto', 'mesmo germe em outro sítio sem infecção documentada — a CCIH confere'), sem_dado: _fimF('incerto', 'mesmo germe em outro sítio — a CCIH confere') },
      cvc: { pergunta: 'Cateter central em uso há mais de 2 dias na data da hemocultura?', fonte: 'banco',
        avaliar: ctx => ctx.cvc || { resposta: 'sem_dado', evidencia: 'sem registro de dispositivo' },
        sim: _fimF('confirmar', 'IPCS associada a cateter central'), nao: _fimF('confirmar', 'IPCS laboratorial (sem cateter central)'), sem_dado: 'cvcIA' },
      cvcIA: { pergunta: 'Cateter central em uso há mais de 2 dias (pelas evoluções)?', fonte: 'ia',
        perguntaIA: () => 'O paciente estava com cateter venoso central (CVC, PICC, cateter de hemodiálise ou umbilical) em uso há mais de 2 dias nesses dias?',
        sim: _fimF('confirmar', 'IPCS associada a cateter central'), nao: _fimF('confirmar', 'IPCS laboratorial (sem cateter central)'), sem_dado: _fimF('confirmar', 'IPCS laboratorial (cateter central não verificado)') }
    }
  },

  itu: {
    rotulo: 'ITU — infecção do trato urinário (NT 03/2026)',
    inicio: 'pir',
    nos: {
      pir: _noPIR('admissao'),
      admissao: _noAdmissao('neonatal'),
      neonatal: { pergunta: 'Paciente na faixa neonatal?', fonte: 'banco',
        avaliar: ctx => ({ resposta: ctx.faixa === 'neonatal' ? 'sim' : 'nao', evidencia: ctx.faixaTexto || ctx.faixa }),
        sim: _fimF('incerto', 'ITU neonatal: manual de neonatologia — a CCIH decide'), nao: 'admissaoMesmoSitio' },
      admissaoMesmoSitio: { pergunta: 'Já havia urocultura positiva em D1–D2?', fonte: 'banco',
        avaliar: ctx => ctx.culturaMesmoSitioD1D2 ? { resposta: 'sim', evidencia: `${ctx.culturaMesmoSitioD1D2.germe} D${ctx.culturaMesmoSitioD1D2.dia}` } : { resposta: 'nao', evidencia: 'não' },
        sim: _fimF('descartar', 'presente na admissão', 'Presente na admissão'), nao: 'urocultura' },
      urocultura: { pergunta: 'Urocultura com ≥ 10^5 UFC/mL e até 2 espécies?', fonte: 'banco',
        avaliar: ctx => {
          const u = ctx.urocultura || {};
          if (u.especies > 2) return { resposta: 'nao', evidencia: `${u.especies} espécies` };
          if (u.contagem != null) return { resposta: u.contagem >= 1e5 ? 'sim' : 'nao', evidencia: `${u.contagem} UFC/mL` };
          return UROCULTURA_POSITIVA_VALE_10E5 && u.positiva ? { resposta: 'sim', evidencia: 'positiva pelo laboratório (contagem não informada — presumida ≥ 10^5)' }
            : { resposta: 'sem_dado', evidencia: 'contagem não informada' };
        },
        sim: 'sonda', nao: _fimF('descartar', 'não preenche critério (urocultura com mais de 2 espécies: amostra contaminada)', 'Contaminação'), sem_dado: 'sonda' },
      sonda: { pergunta: 'Sonda vesical de demora há mais de 2 dias na data da urocultura?', fonte: 'banco',
        avaliar: ctx => ctx.svd || { resposta: 'sem_dado', evidencia: 'sem registro de dispositivo' },
        sim: 'sinais', nao: 'sinais', sem_dado: 'sondaIA' },
      sondaIA: { pergunta: 'Sonda vesical de demora há mais de 2 dias (pelas evoluções)?', fonte: 'ia',
        perguntaIA: () => 'O paciente estava com sonda vesical de demora (SVD) em uso há mais de 2 dias nesses dias?',
        sim: 'sinais', nao: 'sinais', sem_dado: 'sinais' },
      sinais: { pergunta: ctx => `Sinais da faixa ${ctx.faixaTexto || ctx.faixa} na janela?`, fonte: 'ia',
        perguntaIA: ctx => {
          const ate3 = ['lactente', 'crianca_ate3', 'pediatrica_sem_idade'].includes(ctx.faixa);
          const comSonda = ctx.respostas && (ctx.respostas.sonda === 'sim' || ctx.respostas.sondaIA === 'sim');
          const lista = ['febre (temperatura > 38 °C)', 'dor ou desconforto suprapúbico ou lombar', 'hematúria']
            .concat(comSonda ? [] : ['urgência miccional, aumento da frequência miccional ou disúria'])
            .concat(ate3 ? ['hipotermia (< 35 °C)', 'apneia', 'bradicardia', 'letargia', 'vômitos'] : []);
          return `O paciente teve pelo menos um destes, sem outra causa reconhecida, nesses dias: ${lista.join('; ')}?`;
        },
        sim: 'outraCausaItu', nao: _fimF('descartar', 'colonização (bacteriúria sem sintoma)', 'Colonização'), sem_dado: _fimF('incerto', 'faltam dados de sinais na janela') },
      outraCausaItu: _noOutraCausa(_fimF('descartar', 'colonização (sinais com outra causa reconhecida)', 'Colonização'), 'fimItu'),
      fimItu: { pergunta: 'Tipo de ITU', fonte: 'banco',
        avaliar: ctx => ({ resposta: ctx.respostas.sonda === 'sim' || ctx.respostas.sondaIA === 'sim' ? 'sim' : 'nao', evidencia: '' }),
        sim: _fimF('confirmar', 'ITU associada a sonda vesical'), nao: _fimF('confirmar', 'ITU não associada a sonda') }
    }
  }
};

/* ---- Fatos do banco para os nós 'banco' ----
   `linhas`: linha do tempo por dia do dossiê (linhaDoTempoPorDia — inserções, retiradas e o que
   estava em uso na visita da CCIH à UTI). `culturas`: culturas do paciente já com `dia` da
   internação. Dispositivo "> 2 dias" (NT 03/2026): em uso há mais de 2 dias consecutivos na data do
   evento, e em uso no dia ou retirado na véspera. Sem registro → sem_dado (a IA pergunta). */
const _germeF = g => String(g || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\b(spp?|complex[oa]?|grupo)\b\.?/g, '').split(/\s+/).filter(Boolean).slice(0, 2).join(' ');
function dispositivoNoEvento(linhas, rotulo, diaEvento) {
  if (diaEvento == null) return { resposta: 'sem_dado', evidencia: 'dia do evento desconhecido' };
  let inicio = null, retirada = null;
  const visitas = new Map();
  for (const l of (linhas || []).filter(x => x.dia != null && x.dia <= diaEvento).sort((a, b) => a.dia - b.dia)) {
    const t = String(l.texto || '');
    if (t.startsWith('Inserção de ' + rotulo)) { if (inicio == null || (retirada != null && l.dia > retirada)) { inicio = l.dia; retirada = null; } }
    else if (t.startsWith('Retirada de ' + rotulo)) { if (inicio != null && l.dia >= inicio) retirada = l.dia; }
    else if (t.startsWith('Em uso na visita')) visitas.set(l.dia, t.includes(rotulo));
  }
  if (inicio != null && (retirada == null || retirada >= diaEvento - 1)) {
    const dias = (retirada != null ? Math.min(retirada, diaEvento) : diaEvento) - inicio + 1;
    return { resposta: dias > 2 ? 'sim' : 'nao', evidencia: `${rotulo} desde D${inicio}${retirada != null ? ', retirada D' + retirada : ''} (${dias} d no evento)` };
  }
  const v = d => visitas.get(d);
  if ((v(diaEvento) || v(diaEvento - 1)) && v(diaEvento - 2)) return { resposta: 'sim', evidencia: `${rotulo} em uso nas visitas da CCIH de D${diaEvento - 2} a D${v(diaEvento) ? diaEvento : diaEvento - 1}` };
  if (v(diaEvento) === false && v(diaEvento - 1) === false) return { resposta: 'nao', evidencia: `visita da CCIH em D${diaEvento - 1}–D${diaEvento} sem ${rotulo}` };
  return { resposta: 'sem_dado', evidencia: 'sem registro de dispositivo' };
}
/* aux: { ehHemocultura(material), ehContaminanteComum(germe), ehUrina(material) } */
function fatosDoFluxo(base, agente, culturas, linhas, aux) {
  const diaEvento = base.diaCultura;
  const g = _germeF(agente.microrganismo);
  const pos = (culturas || []).filter(c => c.positiva && c.dia != null && c.id !== agente.id);
  const hemo = aux.ehHemocultura(agente.material);
  return {
    ...base, diaEvento, faixaTexto: base.faixaFonte ? `${base.faixa} (${base.faixaFonte})` : base.faixa,
    agente: agente.microrganismo ? { germe: agente.microrganismo, material: agente.material, dia: agente.dia, naHemocultura: hemo, contaminante: hemo && aux.ehContaminanteComum(agente.microrganismo) } : null,
    hemoculturasMesmoGerme: hemo ? pos.filter(c => aux.ehHemocultura(c.material) && _germeF(c.microrganismo) === g && Math.abs(c.dia - agente.dia) <= 1)
      .map(c => ({ germe: c.microrganismo, dia: c.dia })) : [],
    /* secundária: o mesmo germe em outro sítio dentro do PIR do outro sítio (até 13 dias antes
       da hemocultura) ou na janela (até 3 dias depois) */
    outroSitioMesmoGerme: hemo ? pos.filter(c => !aux.ehHemocultura(c.material) && _germeF(c.microrganismo) === g && c.dia >= agente.dia - 13 && c.dia <= agente.dia + 3)
      .map(c => ({ material: c.material, germe: c.microrganismo, dia: c.dia })) : [],
    urocultura: aux.ehUrina(agente.material) ? { positiva: !!agente.microrganismo, contagem: agente.contagem != null ? agente.contagem : null,
      especies: new Set([g].concat(pos.filter(c => aux.ehUrina(c.material) && c.dia === agente.dia).map(c => _germeF(c.microrganismo)))).size } : null,
    cvc: dispositivoNoEvento(linhas, 'cateter venoso central', diaEvento),
    svd: dispositivoNoEvento(linhas, 'sonda vesical de demora', diaEvento)
  };
}
/* Chegada ao hospital: o atendimento da emergência pode ser separado do da internação. Vale a
   passagem mais antiga, no mesmo atendimento ou num atendimento de emergência/pronto-atendimento
   do mesmo paciente que encosta na internação (saída no dia da internação ou na véspera, até 3
   dias antes). Reinternação precoce: alta de outra internação no dia da chegada ou na véspera. */
function chegadaAoHospital(internacao, internacoesDoPaciente, passagensDoPaciente) {
  const d10 = x => String(x || '').slice(0, 10);
  const dias = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
  const adm = d10(internacao.DataInternacao);
  let chegada = adm, origem = '';
  for (const p of passagensDoPaciente || []) {
    const e = d10(p.EntradaSetor), sai = d10(p.SaidaSetor) || e;
    if (!/^\d{4}-\d\d-\d\d$/.test(e) || e >= chegada) continue;
    const mesmo = String(p.Atendimento) === String(internacao.Atendimento);
    const emerg = /emerg|pronto/i.test(String(p.Setor || ''));
    if (mesmo || (emerg && dias(adm, e) <= 3 && dias(adm, sai) <= 1)) { chegada = e; origem = mesmo ? String(p.Setor || '').trim() : 'emergência, atendimento anterior'; }
  }
  const altaAnterior = (internacoesDoPaciente || []).filter(i => String(i.Atendimento) !== String(internacao.Atendimento) && d10(i.DataAlta))
    .map(i => ({ data: d10(i.DataAlta), setor: String(i.SetorAtual || '').trim() }))
    .filter(i => { const x = dias(chegada, i.data); return x >= 0 && x <= 1; }).sort((a, b) => b.data.localeCompare(a.data))[0] || null;
  return { chegada, deslocamento: dias(adm, chegada), origem: chegada < adm ? origem : '', altaAnterior };
}
/* Setor de atribuição (NT 03/2026): o do dia do evento; se a transferência foi no dia do evento ou
   na véspera (D1–D2 da transferência), o setor de ORIGEM. `setores` do dossiê ({setor, diaEntrada}). */
function setorDeAtribuicao(setores, diaEvento) {
  const s = (setores || []).filter(x => x.diaEntrada != null).sort((a, b) => a.diaEntrada - b.diaEntrada);
  if (diaEvento == null || !s.length) return null;
  let i = -1;
  s.forEach((x, k) => { if (x.diaEntrada <= diaEvento) i = k; });
  if (i < 0) return { setor: s[0].setor, nota: '' };
  if (i > 0 && diaEvento - s[i].diaEntrada <= 1) return { setor: s[i - 1].setor, nota: `transferido para ${s[i].setor} em D${s[i].diaEntrada} (D${diaEvento - s[i].diaEntrada + 1} da transferência): atribuir ao setor de origem` };
  return { setor: s[i].setor, nota: '' };
}
/* Texto da JANELA para as perguntas à IA: evoluções e sinais vitais de D-3 a D+3 do evento (a
   janela de infecção da NT 03/2026). Orçamento POR DIA (cortar no fim apagava os dias finais da
   janela): em cada dia, sinais vitais, depois médica, depois as demais; texto repetido sai. */
function textoDaJanela(evolucoes, vitais, diaEvento, limite) {
  const max = limite || 24000;
  if (diaEvento == null) return '';
  const dias = [];
  for (let dd = diaEvento - 3; dd <= diaEvento + 3; dd++) {
    const L = (vitais || []).filter(v => v.dia === dd).map(v => `D${dd} — sinais vitais alterados: ${v.alterados.join(', ')}`);
    const evos = (evolucoes || []).filter(e => e.dia === dd)
      .sort((a, b) => (a.grupoCategoria === 'medica' ? 0 : 1) - (b.grupoCategoria === 'medica' ? 0 : 1));
    const vistos = new Set();
    for (const e of evos) {
      const t = String(e.texto).replace(/\s+/g, ' ').trim();
      const chave = t.slice(0, 120);
      if (!t || vistos.has(chave)) continue; vistos.add(chave);
      L.push(`D${dd} — ${e.rotuloCategoria || 'Evolução'}: ${t}`);
    }
    if (L.length) dias.push(L);
  }
  if (!dias.length) return '';
  const porDia = Math.floor(max / dias.length);
  return dias.map(L => { const t = L.join('\n'); return t.length > porDia ? t.slice(0, porDia) + ' […]' : t; }).join('\n');
}

/* Percorre o fluxograma. `perguntarIA(texto, ctx)` → { resposta, evidencia, votos }. Devolve
   { decisao, motivo, caminho: [{ no, pergunta, fonte, resposta, evidencia, votos }], perguntasIA }. */
async function executarFluxo(fluxo, ctx, perguntarIA) {
  const c = { ...ctx, respostas: {} };
  const caminho = [];
  let id = fluxo.inicio, perguntasIA = 0;
  for (let passos = 0; passos < 40; passos++) {
    const no = fluxo.nos[id];
    if (!no) return { decisao: 'incerto', motivo: `nó ${id} inexistente no fluxograma`, caminho, perguntasIA };
    let r;
    if (no.fonte === 'ia') {
      perguntasIA++;
      r = await perguntarIA(no.perguntaIA(c), c, { unanime: !!no.unanime });
      if (no.unanime && r.resposta === 'sim' && r.votos && r.votos.some(v => v !== 'presente')) r = { ...r, resposta: 'sem_dado', evidencia: 'sem unanimidade: ' + (r.evidencia || '') };
    }
    else r = no.avaliar(c);
    const resposta = r.resposta || 'sem_dado';
    c.respostas[id] = resposta;
    caminho.push({ no: id, pergunta: typeof no.pergunta === 'function' ? no.pergunta(c) : no.pergunta, fonte: no.fonte, resposta, evidencia: r.evidencia || '', votos: r.votos || null });
    const prox = no[resposta] !== undefined ? no[resposta] : (no.sem_dado !== undefined ? no.sem_dado : no.nao);
    if (prox && typeof prox === 'object') {
      const vinculo = prox.cultura === 'IRAS' && resposta === 'sim' && id === 'pir' && c.infeccaoAnterior ? c.infeccaoAnterior.id : '';
      return { decisao: prox.fim, motivo: prox.motivo, cultura: prox.cultura || '', vinculo, caminho, perguntasIA, agravamento: !!c.agravamento };
    }
    id = prox;
  }
  return { decisao: 'incerto', motivo: 'fluxograma longo demais', caminho, perguntasIA };
}

/* Instrução e esquema da pergunta única à IA (sobre os dias da janela). */
function promptPerguntaUnica(pergunta) {
  return `Você recebe evoluções clínicas de alguns dias de uma internação. Responda UMA pergunta, só com base no texto.
Pergunta: ${pergunta}
- valor "presente": o texto mostra que sim; "ausente": o texto mostra que não (ex.: "afebril", "sem queixas", "PA estável"); "sem_dado": o texto não permite saber.
- dia: "Dn" do achado ("" se sem_dado).
- trecho: o trecho COPIADO EXATAMENTE do texto que sustenta a resposta (obrigatório também para "ausente"; sem trecho, use "sem_dado").
Responda SOMENTE com o JSON.`;
}
const ESQUEMA_PERGUNTA_UNICA = { type: 'object', properties: { valor: { type: 'string', enum: ['presente', 'ausente', 'sem_dado'] }, dia: { type: 'string' }, trecho: { type: 'string' } }, required: ['valor', 'dia', 'trecho'] };

/* Junta as rodadas de uma pergunta: maioria; sem trecho não vale; empate → sem_dado. */
function votarPerguntaUnica(respostasTexto) {
  const lidas = (respostasTexto || []).map(t => {
    let o = {};
    try { o = JSON.parse(t); } catch (e) { const m = /\{[\s\S]*\}/.exec(String(t || '')); if (m) { try { o = JSON.parse(m[0]); } catch (e2) { o = {}; } } }
    let v = ['presente', 'ausente', 'sem_dado'].includes(o.valor) ? o.valor : 'sem_dado';
    if (v !== 'sem_dado' && String(o.trecho || '').trim().length < 4) v = 'sem_dado';
    return { valor: v, dia: o.dia || '', trecho: String(o.trecho || '').trim() };
  });
  const votos = lidas.map(l => l.valor);
  let valor = 'sem_dado';
  for (const v of ['presente', 'ausente', 'sem_dado']) if (votos.filter(x => x === v).length * 2 > votos.length) valor = v;
  const ex = lidas.find(l => l.valor === valor) || {};
  return { resposta: valor === 'presente' ? 'sim' : valor === 'ausente' ? 'nao' : 'sem_dado', evidencia: ex.trecho ? `"${ex.trecho.replace(/\s+/g, ' ').slice(0, 240)}"${ex.dia ? ' (' + ex.dia + ')' : ''}` : '', votos };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { FLUXOS_ANVISA, executarFluxo, chegadaAoHospital, setorDeAtribuicao, fatosDoFluxo, dispositivoNoEvento, textoDaJanela, promptPerguntaUnica, ESQUEMA_PERGUNTA_UNICA, votarPerguntaUnica, UROCULTURA_POSITIVA_VALE_10E5 };
}
