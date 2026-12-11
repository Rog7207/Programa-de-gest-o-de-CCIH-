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

/* ---- Pneumonia / PAV / traqueobronquite (NT 03/2026, Quadros 25 e 27) ----
   Dois contadores com parada antecipada: o sistêmico (febre, leucócitos, consciência ≥ 70 a) para
   quando acha 1; o respiratório (secreção, dispneia/tosse, ausculta, troca gasosa) quando acha 2.
   ≤ 1 ano e neonatal: troca gasosa obrigatória + 3 de 7. Imagem nova é obrigatória para pneumonia/
   PAV; SEM imagem compatível, o caso vira TRAQUEOBRONQUITE se há cultura respiratória positiva e
   ≥ 2 sinais (critério do manual Anvisa 2017 / NHSN para infecção do trato respiratório inferior
   exceto pneumonia — A VALIDAR pela CCIH, que ainda não fixou o critério). A hierarquia da CCIH
   vale nos dois sentidos: suspeita de traqueobronquite que fecha pneumonia é reclassificada para
   cima; suspeita de PAV sem imagem, para baixo. */
const _ehPed1a = ctx => ['lactente', 'neonatal'].includes(ctx.faixa);
const _ate70 = ctx => { const m = /(\d{2,3}) anos/.exec(ctx.faixaFonte || ctx.faixaTexto || ''); return m && Number(m[1]) >= 70; };
const _cont = (ctx, grupo) => (ctx._contagens || (ctx._contagens = {}))[grupo] || (ctx._contagens[grupo] = { sim: 0, nao: 0, semDado: 0 });
/* nó "contador": depois de cada sinal, decide se já dá para parar */
const _noConta = (grupo, precisa, total, proximoSinal, seCompleto, seImpossivel) => ({
  pergunta: `${grupo === 'sist' ? 'Sinais sistêmicos' : grupo === 'resp' ? 'Sinais respiratórios' : 'Sinais (≤ 1 ano / neonatal)'}: já fechou?`, fonte: 'banco',
  avaliar: ctx => {
    const c = _cont(ctx, grupo);
    const ev = `${c.sim} presente(s), ${c.nao} ausente(s), ${c.semDado} sem dado — precisa de ${precisa} de ${total}`;
    if (c.sim >= precisa) return { resposta: 'sim', evidencia: ev };
    const restantes = total - c.sim - c.nao - c.semDado;
    if (c.sim + restantes + c.semDado < precisa) return { resposta: 'nao', evidencia: ev + ' — já não fecha' };
    if (restantes === 0) return { resposta: 'sem_dado', evidencia: ev + (c.sim + c.semDado >= precisa ? ' — poderia fechar com o que falta' : '') };
    return { resposta: 'proximo', evidencia: ev };
  },
  sim: seCompleto, nao: seImpossivel, sem_dado: 'incertoSinais', proximo: proximoSinal
});
function _respiratorio() {
  const G = {
    febre: [/febr|febril|tax\b|temperat|3[89][,.]\d|hipoterm/i, 'Febre (temperatura > 38 °C)', 'O paciente teve febre (temperatura > 38 °C) nesses dias? Para criança ≤ 1 ano vale também hipotermia (< 36 °C).'],
    leuco: [/leuc|hemograma|bastonet|desvio/i, 'Leucopenia (< 4.000) ou leucocitose (> 12.000)', 'O hemograma mostrou leucopenia (< 4.000) ou leucocitose (> 12.000; em criança ≤ 14 anos ≥ 15.000 com desvio à esquerda) nesses dias? Cite o valor.'],
    consc: [/consci|sonol|rebaix|confus|delir|glasgow|agita|torpor/i, 'Alteração do nível de consciência sem outra causa (≥ 70 anos)', 'Houve alteração nova do nível de consciência (sonolência, confusão, rebaixamento) sem outra causa aparente nesses dias?'],
    secrecao: [/secre|aspira|purul|escarro|expector/i, 'Secreção purulenta nova / mudança / aumento da secreção ou da aspiração', 'Surgiu secreção respiratória purulenta, ou mudou a característica (cor, consistência, odor, quantidade), ou aumentou a secreção ou a necessidade de aspiração nesses dias?'],
    dispneia: [/dispn|taquipn|apneia|tosse|\bFR\b|tiragem|gem[eê]ncia|desconforto resp|esfor[cç]o resp/i, 'Apneia, taquipneia, dispneia, tiragem ou tosse (novo ou agravado)', 'Houve apneia, taquipneia, dispneia, tiragem/batimento de asa de nariz ou tosse, novos ou com agravamento, nesses dias?'],
    ausculta: [/ausculta|sibil|ronc|esterto|crepit|\bMV\b|murm[uú]rio/i, 'Ausculta com sibilos, roncos ou estertores (novo ou agravado)', 'A ausculta pulmonar mostrou sibilos, roncos ou estertores, novos ou com agravamento, nesses dias?'],
    troca: [/satur|spo2|fio2|peep|dessat|\bO2\b|oxig|par[aâ]metro|ventilat|cateter nasal|m[aá]scara/i, 'Piora da troca gasosa por ≥ 2 dias (dessaturação, mais O₂, mais parâmetros)', 'Houve piora da troca gasosa por pelo menos 2 dias: dessaturação, aumento da demanda de oxigênio ou dos parâmetros ventilatórios, nesses dias?'],
    fc: [/bradic|taquic|\bFC\b|bpm/i, 'Bradicardia (< 100) ou taquicardia (> 170; RN > 160)', 'Houve bradicardia (< 100 bpm) ou taquicardia (> 170 bpm; em recém-nascido > 160) nesses dias?']
  };
  const sinal = (grupo, id, proximo) => ({ pergunta: G[id][1], fonte: 'ia', gatilho: G[id][0], perguntaIA: () => G[id][2], _grupo: grupo,
    sim: proximo, nao: proximo, sem_dado: proximo });
  const fimPneumonia = { fim: 'confirmar', motivo: 'pneumonia' };
  return {
    rotulo: 'Pneumonia / PAV / traqueobronquite (NT 03/2026)',
    inicio: 'pir',
    aoResponder: (ctx, id, resposta, no) => { if (no._grupo) { const c = _cont(ctx, no._grupo); if (resposta === 'sim') c.sim++; else if (resposta === 'nao') c.nao++; else c.semDado++; } },
    nos: {
      pir: _noPIR('admissao'),
      admissao: _noAdmissao('faixa'),
      faixa: { pergunta: 'Faixa etária conhecida?', fonte: 'banco',
        avaliar: ctx => ctx.faixa === 'pediatrica_sem_idade' ? { resposta: 'nao', evidencia: 'pediátrica sem idade: os critérios mudam com a idade' } : { resposta: 'sim', evidencia: ctx.faixaTexto || ctx.faixa },
        sim: 'vm', nao: _fimF('incerto', 'idade não informada (os critérios mudam com a idade) — a CCIH decide') },
      vm: { pergunta: 'Ventilação mecânica há mais de 2 dias na data do evento (ou retirada na véspera)?', fonte: 'banco',
        avaliar: ctx => ctx.vm || { resposta: 'sem_dado', evidencia: 'sem registro de dispositivo' },
        sim: 'imagem', nao: 'imagem', sem_dado: 'vmIA' },
      vmIA: { pergunta: 'Ventilação mecânica há mais de 2 dias (pelas evoluções)?', fonte: 'ia', gatilho: /\bVM\b|\bTOT\b|ventila|intuba|traqueost|\bTQT\b|extuba|peep|fio2/i,
        perguntaIA: () => 'O paciente estava em ventilação mecânica invasiva (tubo orotraqueal ou traqueostomia em ventilador) há mais de 2 dias nesses dias, ou foi extubado na véspera?',
        sim: 'imagem', nao: 'imagem', sem_dado: 'imagem' },
      imagem: { pergunta: 'Imagem (RX/TC/US de tórax) com opacidade, infiltrado, consolidação, cavitação ou pneumatocele novo, persistente ou progressivo?', fonte: 'ia',
        gatilho: /\bRX\b|raio|radiograf|tomograf|\bTC\b|ultrass|infiltr|consolid|opacid|opacif|cavita|pneumatocele|velament|imagem|torax|tórax/i,
        /* medido em 03/12/2026: sem os exemplos, "RX de tórax sem consolidações" virava sem_dado; e o trecho
           precisa falar de imagem, senão o modelo cita qualquer coisa e responde "ausente" */
        /* 11/12/2026 (pedido da CCIH): "opacidade" conta — o laudo "opacidade na base esquerda com broncogramas
           aéreos, podendo representar consolidação ou atelectasia" saía "ausente" */
        perguntaIA: () => 'Há descrição ou laudo de exame de imagem do TÓRAX (raio-X, tomografia, ultrassom) nesses dias? Responda "presente" se a imagem mostra OPACIDADE (opacificação, velamento), infiltrado, consolidação, broncograma aéreo, cavitação ou pneumatocele — inclusive quando o laudo diz "podendo representar consolidação ou atelectasia" — e o texto não diz que o achado é antigo/inalterado de antes da internação; "ausente" se a imagem é descrita SEM esses achados (ex.: "RX de tórax sem consolidações", "sem infiltrado", "RX limpo", "sem alterações"); "sem_dado" só se nenhuma imagem do tórax é descrita ou está apenas aguardando laudo.',
        trechoDeve: /\bRX\b|raio|radiograf|tomograf|\bTC\b|ultrass|infiltr|consolid|opacid|opacif|cavita|pneumatocele|velament|imagem|t[oó]rax|pulm/i,
        sim: 'doencaBase', nao: 'tbCultura', sem_dado: 'tbCultura' },
      doencaBase: { pergunta: 'Doença pulmonar ou cardíaca de base (DPOC, SDRA, displasia, edema pulmonar)?', fonte: 'ia', gatilho: /dpoc|sdra|displasia|edema pulm|\bICC\b|insufici[eê]ncia card|fibrose|enfisema|bronquiect/i,
        perguntaIA: () => 'O paciente tem doença pulmonar ou cardíaca de base descrita (DPOC, SDRA, displasia broncopulmonar, edema pulmonar, insuficiência cardíaca)?',
        sim: 'imagensSeriadas', nao: 'inicioSinais', sem_dado: 'inicioSinais' },
      imagensSeriadas: { pergunta: 'Com doença de base: 2 ou mais imagens seriadas com o achado?', fonte: 'ia', gatilho: /\bRX\b|raio|radiograf|tomograf|\bTC\b|imagem/i,
        perguntaIA: () => 'Com doença pulmonar/cardíaca de base, há DOIS ou mais exames de imagem do tórax, em dias diferentes, mostrando o infiltrado/consolidação novo ou progressivo?',
        sim: 'inicioSinais', nao: _fimF('incerto', 'doença de base: a NT exige 2 imagens seriadas com o achado — a CCIH confere'), sem_dado: _fimF('incerto', 'doença de base: a NT exige 2 imagens seriadas (não documentado) — a CCIH confere') },
      inicioSinais: { pergunta: 'Qual critério pela faixa?', fonte: 'banco', avaliar: ctx => ({ resposta: _ehPed1a(ctx) ? 'sim' : 'nao', evidencia: _ehPed1a(ctx) ? 'criança ≤ 1 ano / neonatal: troca gasosa obrigatória + 3 de 7' : '> 1 ano: ≥ 1 sistêmico + ≥ 2 respiratórios' }),
        sim: 'pedTroca', nao: 'sFebre' },
      /* > 1 ano: sistêmicos (para em 1) */
      sFebre: sinal('sist', 'febre', 'sConta1'), sConta1: _noConta('sist', 1, 3, 'sLeuco', 'rSecrecao', 'rSecrecaoSemSist'),
      sLeuco: sinal('sist', 'leuco', 'sConta2'), sConta2: _noConta('sist', 1, 3, 'sConsc', 'rSecrecao', 'rSecrecaoSemSist'),
      sConsc: { ...sinal('sist', 'consc', 'sConta3'), gatilho: /consci|sonol|rebaix|confus|delir|glasgow|agita|torpor/i,
        perguntaIA: () => G.consc[2], pergunta: ctx => _ate70(ctx) ? G.consc[1] : 'Alteração de consciência (só conta com ≥ 70 anos; idade não confirmada)' },
      sConta3: _noConta('sist', 1, 3, 'rSecrecao', 'rSecrecao', 'rSecrecaoSemSist'),
      /* respiratórios (para em 2) — "SemSist" = sem sinal sistêmico fechado: o caminho só serve à traqueobronquite */
      rSecrecao: sinal('resp', 'secrecao', 'rConta1'), rConta1: _noConta('resp', 2, 4, 'rDispneia', 'fechaPneumonia', 'descartaSinais'),
      rDispneia: sinal('resp', 'dispneia', 'rConta2'), rConta2: _noConta('resp', 2, 4, 'rAusculta', 'fechaPneumonia', 'descartaSinais'),
      rAusculta: sinal('resp', 'ausculta', 'rConta3'), rConta3: _noConta('resp', 2, 4, 'rTroca', 'fechaPneumonia', 'descartaSinais'),
      rTroca: sinal('resp', 'troca', 'rConta4'), rConta4: _noConta('resp', 2, 4, 'fechaPneumonia', 'fechaPneumonia', 'descartaSinais'),
      rSecrecaoSemSist: { pergunta: 'Sem sinal sistêmico: não é pneumonia/PAV', fonte: 'banco', avaliar: () => ({ resposta: 'sim', evidencia: 'nenhum sinal sistêmico presente' }), sim: 'descartaSinais' },
      fechaPneumonia: { pergunta: 'Sinais sistêmico e respiratórios completos com imagem nova', fonte: 'banco',
        avaliar: ctx => ({ resposta: ctx.respostas.vm === 'sim' || ctx.respostas.vmIA === 'sim' ? 'sim' : 'nao', evidencia: _cont(ctx, 'sist').sim + ' sistêmico(s) + ' + _cont(ctx, 'resp').sim + ' respiratório(s)' }),
        sim: _fimF('confirmar', 'PAV (pneumonia associada à ventilação mecânica)'), nao: _fimF('confirmar', 'pneumonia não associada à VM') },
      descartaSinais: { pergunta: 'Sinais clínicos exigidos ausentes', fonte: 'banco', avaliar: () => ({ resposta: 'sim', evidencia: 'não preenche critério de pneumonia/PAV' }), sim: 'tbCultura' },
      incertoSinais: { pergunta: 'Sinais sem dado suficiente', fonte: 'banco',
        avaliar: ctx => ({ resposta: ctx.respostas.imagem === 'sim' ? 'sim' : 'nao', evidencia: 'faltam sinais documentados' }),
        sim: _fimF('incerto', 'imagem compatível, mas faltam sinais documentados na janela'),
        nao: _fimF('incerto', 'sem imagem compatível documentada; cultura respiratória positiva, mas faltam sinais na janela (traqueobronquite?) — a CCIH decide') },
      /* ≤ 1 ano / neonatal: troca gasosa obrigatória + 3 de 7 */
      pedTroca: { ...sinal('ped', 'troca', 'pedTrocaConf') },
      pedTrocaConf: { pergunta: 'Troca gasosa (obrigatória)', fonte: 'banco', avaliar: ctx => ({ resposta: ctx.respostas.pedTroca, evidencia: 'obrigatória nesta faixa' }),
        sim: 'pFebre', nao: _fimF('descartar', 'não preenche critério (sem piora da troca gasosa)', 'Colonização'), sem_dado: _fimF('incerto', 'piora da troca gasosa não documentada (obrigatória ≤ 1 ano)') },
      pFebre: sinal('ped', 'febre', 'pConta1'), pConta1: _noConta('ped', 3, 7, 'pLeuco', 'fechaPneumonia', 'descartaSinais'),
      pLeuco: sinal('ped', 'leuco', 'pConta2'), pConta2: _noConta('ped', 3, 7, 'pSecrecao', 'fechaPneumonia', 'descartaSinais'),
      pSecrecao: sinal('ped', 'secrecao', 'pConta3'), pConta3: _noConta('ped', 3, 7, 'pDispneia', 'fechaPneumonia', 'descartaSinais'),
      pDispneia: sinal('ped', 'dispneia', 'pConta4'), pConta4: _noConta('ped', 3, 7, 'pAusculta', 'fechaPneumonia', 'descartaSinais'),
      pAusculta: sinal('ped', 'ausculta', 'pConta5'), pConta5: _noConta('ped', 3, 7, 'pTosse', 'fechaPneumonia', 'descartaSinais'),
      pTosse: { ...sinal('ped', 'dispneia', 'pConta6'), pergunta: 'Tosse (novo ou agravado)', gatilho: /tosse/i, perguntaIA: () => 'Houve tosse nova ou com agravamento nesses dias?' },
      pConta6: _noConta('ped', 3, 7, 'pFc', 'fechaPneumonia', 'descartaSinais'),
      pFc: sinal('ped', 'fc', 'pConta7'), pConta7: _noConta('ped', 3, 7, 'fechaPneumonia', 'fechaPneumonia', 'descartaSinais'),
      /* traqueobronquite (sem imagem compatível): cultura respiratória + ≥ 2 sinais — A VALIDAR pela CCIH */
      tbCultura: { pergunta: 'Cultura de secreção respiratória positiva (aspirado traqueal, LBA, escarro) ligada à suspeita?', fonte: 'banco',
        avaliar: ctx => ctx.culturaRespiratoria ? { resposta: 'sim', evidencia: ctx.culturaRespiratoria } : { resposta: 'nao', evidencia: 'nenhuma cultura respiratória positiva' },
        sim: 'tbSinais', nao: _fimF('descartar', 'não preenche critério de pneumonia/PAV e sem cultura respiratória para traqueobronquite', 'Colonização') },
      tbSinais: { pergunta: 'Traqueobronquite: ≥ 2 de febre, tosse, secreção nova/aumentada, roncos/sibilos (critério Anvisa 2017 — a validar)', fonte: 'banco',
        avaliar: ctx => { const r = ctx.respostas; const sim = ['sFebre', 'pFebre', 'rSecrecao', 'pSecrecao', 'rDispneia', 'pDispneia', 'pTosse', 'rAusculta', 'pAusculta'].filter(k => r[k] === 'sim').length;
          /* o que já foi perguntado antes (pneumonia) entra na conta da traqueobronquite sem repetir */
          const c = _cont(ctx, 'tb'); c.sim = 0; c.nao = 0; c.semDado = 0;   /* os nós tb* recontam (reaproveitando respostas anteriores) */
          return { resposta: sim >= 2 ? 'sim' : 'proximo', evidencia: `${sim} sinal(is) já apurado(s)` }; },
        sim: _fimF('confirmar', 'traqueobronquite (sem imagem de pneumonia; cultura respiratória + ≥ 2 sinais — critério a validar pela CCIH)'), proximo: 'tbFebre' },
      tbFebre: { ...sinal('tb', 'febre', 'tbConta1'), reusa: ['sFebre', 'pFebre'] }, tbConta1: _noConta('tb', 2, 4, 'tbSecrecao', 'fechaTb', 'descartaTb'),
      tbSecrecao: { ...sinal('tb', 'secrecao', 'tbConta2'), reusa: ['rSecrecao', 'pSecrecao'] }, tbConta2: _noConta('tb', 2, 4, 'tbTosse', 'fechaTb', 'descartaTb'),
      tbTosse: { ...sinal('tb', 'dispneia', 'tbConta3'), pergunta: 'Tosse (novo ou agravado)', gatilho: /tosse/i, perguntaIA: () => 'Houve tosse nova ou com agravamento nesses dias?', reusa: ['pTosse'] },
      tbConta3: _noConta('tb', 2, 4, 'tbAusculta', 'fechaTb', 'descartaTb'),
      tbAusculta: { ...sinal('tb', 'ausculta', 'tbConta4'), reusa: ['rAusculta', 'pAusculta'] }, tbConta4: _noConta('tb', 2, 4, 'fechaTb', 'fechaTb', 'descartaTb'),
      fechaTb: { pergunta: 'Traqueobronquite fechada', fonte: 'banco', avaliar: () => ({ resposta: 'sim', evidencia: 'cultura respiratória + ≥ 2 sinais' }), sim: _fimF('confirmar', 'traqueobronquite (sem imagem de pneumonia; cultura respiratória + ≥ 2 sinais — critério a validar pela CCIH)') },
      descartaTb: { pergunta: 'Traqueobronquite não fechou', fonte: 'banco', avaliar: () => ({ resposta: 'sim', evidencia: 'menos de 2 sinais' }), sim: _fimF('descartar', 'não preenche critério (cultura respiratória sem sinais): colonização', 'Colonização') }
    }
  };
}

/* ---- ISC (NT 03/2026, Quadro 36) ----
   Período de vigilância da cirurgia (30/90 d) pelo cadastro; ISC já confirmada da mesma cirurgia =
   mesma infecção. Primeiro UMA pergunta de escolha: qual plano o médico descreve (nenhum,
   superficial, profunda, órgão/cavidade) — diagnóstico médico é critério por si (4 do superficial,
   4 do profundo, 3 do órgão/cavidade). Sem diagnóstico escrito, os critérios objetivos: drenagem
   purulenta, abscesso/coleção em exame ou imagem, incisão aberta com sinais flogísticos, cultura
   asséptica do sítio (swab não vale). Sempre o plano mais profundo. Inflamação mínima e secreção
   limitada aos pontos não são ISC. */
function _isc() {
  const planoFim = { superficial: _fimF('confirmar', 'ISC incisional superficial'), profunda: _fimF('confirmar', 'ISC incisional profunda (plano mais profundo)'), orgao: _fimF('confirmar', 'ISC de órgão/cavidade (plano mais profundo) — a CCIH confere o critério do sítio específico') };
  return {
    rotulo: 'ISC — infecção de sítio cirúrgico (NT 03/2026)',
    inicio: 'prazo',
    nos: {
      prazo: { pergunta: 'Cirurgia no período de vigilância (30 d; 90 d com implante/prótese) no cadastro?', fonte: 'banco',
        avaliar: ctx => ctx.cirurgiaNoPrazo ? { resposta: 'sim', evidencia: ctx.cirurgiaDescricao || 'cirurgia no prazo' } : { resposta: 'nao', evidencia: 'nenhuma cirurgia no período de vigilância no cadastro' },
        /* a suspeita foi aberta por alguém que viu uma cirurgia: sem registro no cadastro, é dúvida, não descarte */
        sim: 'anterior', nao: _fimF('incerto', 'nenhuma cirurgia no período de vigilância no CADASTRO — conferir a cirurgia (importação) antes de julgar') },
      anterior: { pergunta: 'ISC já confirmada desta cirurgia (período de vigilância)?', fonte: 'banco',
        avaliar: ctx => ctx.infeccaoAnterior ? { resposta: ctx.agravamento ? 'agravamento' : 'sim', evidencia: `${ctx.infeccaoAnterior.id} (${ctx.infeccaoAnterior.topografia}) ${ctx.infeccaoAnterior.dias} dia(s) antes${ctx.agravamento ? ' — a suspeita atual é de plano mais profundo' : ''}` } : { resposta: 'nao', evidencia: 'nenhuma' },
        sim: _fimF('descartar', 'mesma ISC já confirmada (germe novo é acrescentado; plano mais profundo reclassifica)', 'IRAS'), nao: 'plano', agravamento: 'plano' },
      plano: { pergunta: 'Qual plano de infecção do sítio cirúrgico o médico descreve?', fonte: 'ia', gatilho: /ferida|\bFO\b|incis|cirurg|\bISC\b|deisc|s[ií]tio|opera|sutura|curativo|abscess|cole[cç][aã]o|secre|purul|celulite|mediastin|peritonit|osteomiel|endoftalm/i,
        opcoes: [['nenhum', 'o médico descreve a ferida/sítio sem infecção, ou só inflamação mínima / secreção limitada aos pontos'], ['superficial', 'infecção superficial da incisão (pele e subcutâneo): celulite da ferida, secreção purulenta da incisão, ferida infectada'], ['profunda', 'infecção profunda da incisão (fáscia, músculo): abscesso profundo, deiscência com infecção profunda, coleção subaponeurótica'], ['orgao', 'infecção de órgão/cavidade manipulado na cirurgia: peritonite, abscesso intracavitário, mediastinite, osteomielite do esterno, empiema, meningite pós-neurocirurgia, endoftalmite, infecção de prótese/articulação']],
        perguntaIA: ctx => `O médico (cirurgião ou assistente) DIAGNOSTICA ou descreve infecção do sítio da cirurgia${ctx.cirurgiaDescricao ? ' (' + ctx.cirurgiaDescricao.replace(/ em .*$/, '') + ')' : ''} nesses dias? Se sim, qual plano?`,
        trechoDeve: /ferida|\bFO\b|incis|cirurg|\bISC\b|deisc|s[ií]tio|opera|sutura|curativo|abscess|cole[cç][aã]o|secre|purul|celulite|infec|mediastin|peritonit|osteomiel|endoftalm|pr[oó]tese|artic/i,
        superficial: planoFim.superficial, profunda: planoFim.profunda, orgao: planoFim.orgao, nenhum: 'relatoPosAlta', sem_dado: 'relatoPosAlta' },
      /* vigilância pós-alta: só existe o relato do paciente por telefone — serve para triar, não para
         confirmar (os critérios da NT pedem secreção purulenta, abertura pelo médico, cultura ou diagnóstico) */
      relatoPosAlta: { pergunta: 'No contato pós-alta, o paciente relata sinais de infecção da ferida?', fonte: 'ia', gatilho: /Vigil[aâ]ncia p[oó]s-alta/i,
        perguntaIA: () => 'No CONTATO PÓS-ALTA (telefonema), o paciente ou familiar relata secreção purulenta, abertura/deiscência da ferida, vermelhidão, calor, inchaço ou dor crescente, febre, uso de antibiótico ou reavaliação médica por infecção da ferida? Responda "ausente" se relata ferida bem, seca e cicatrizando.',
        trechoDeve: /secre|abr|deisc|pont|vermelh|hiperem|calor|incha|edema|dor|febr|antibi|infec|ferida|cicatr|seca|bem/i,
        sim: _fimF('incerto', 'relato do paciente no contato pós-alta compatível com ISC superficial — confirmar com avaliação ou registro profissional (a CCIH decide)'), nao: 'purulenta', sem_dado: 'purulenta' },
      purulenta: { pergunta: 'Drenagem purulenta da incisão (ou de dreno / órgão)?', fonte: 'ia', gatilho: /purul|secre|drena|exsud|p[uú]s\b/i,
        perguntaIA: () => 'Há drenagem de secreção PURULENTA pela incisão cirúrgica, por dreno ou de órgão/cavidade nesses dias? (secreção serosa, serossanguinolenta ou limitada aos pontos de sutura NÃO conta)',
        sim: 'purulentaPlano', nao: 'abscesso', sem_dado: 'abscesso' },
      purulentaPlano: { pergunta: 'De onde vem a secreção purulenta?', fonte: 'ia', opcoes: [['superficial', 'da incisão superficial (pele/subcutâneo)'], ['profunda', 'da incisão profunda (fáscia/músculo), não de órgão'], ['orgao', 'de órgão/cavidade ou por dreno de cavidade']],
        perguntaIA: () => 'A secreção purulenta vem da incisão superficial (pele e subcutâneo), da incisão profunda (fáscia/músculo) ou de órgão/cavidade (inclusive por dreno de cavidade)?',
        superficial: planoFim.superficial, profunda: planoFim.profunda, orgao: planoFim.orgao, sem_dado: planoFim.superficial },
      abscesso: { pergunta: 'Abscesso ou coleção em tecidos profundos ou órgão/cavidade (exame clínico, imagem, anatomopatológico)?', fonte: 'ia', gatilho: /abscess|cole[cç][aã]o|imagem|\bTC\b|tomograf|ultrass|\bUS\b|reabord|drenagem cir|empiema|peritonit|mediastin/i,
        perguntaIA: () => 'Há abscesso ou coleção com evidência de infecção em tecidos profundos da incisão ou em órgão/cavidade operado, detectado em exame clínico, imagem (TC, US) ou reabordagem cirúrgica nesses dias?',
        sim: 'abscessoPlano', nao: 'aberta', sem_dado: 'aberta' },
      abscessoPlano: { pergunta: 'Onde está o abscesso/coleção?', fonte: 'ia', opcoes: [['profunda', 'tecidos profundos da incisão (subaponeurótico, muscular)'], ['orgao', 'órgão ou cavidade operada (intra-abdominal, mediastino, pleura, articulação, osso)']],
        perguntaIA: () => 'O abscesso/coleção está nos tecidos profundos da incisão (subaponeurótico/muscular) ou em órgão/cavidade operada (intra-abdominal, mediastino, pleura, articulação, osso)?',
        profunda: planoFim.profunda, orgao: planoFim.orgao, sem_dado: planoFim.profunda },
      aberta: { pergunta: 'Incisão aberta deliberadamente pelo médico com dor, edema, hiperemia ou calor?', fonte: 'ia', gatilho: /abert|deisc|reabord|drenad|aspirad|explor|retirad[oa]s? (os )?pontos/i,
        perguntaIA: () => 'A incisão foi aberta deliberadamente (ou aspirada) pelo cirurgião ou outro médico na vigência de dor, aumento da sensibilidade, edema, hiperemia ou calor local nesses dias?',
        sim: planoFim.superficial, nao: 'culturaAsseptica', sem_dado: 'culturaAsseptica' },
      culturaAsseptica: { pergunta: 'Cultura positiva de secreção/tecido do sítio obtida assepticamente (swab não vale)?', fonte: 'banco',
        avaliar: ctx => ctx.culturaAsseptica === true ? { resposta: 'sim', evidencia: ctx.culturaAssepticaTexto || 'cultura do sítio' } : ctx.culturaAsseptica === false ? { resposta: 'nao', evidencia: ctx.culturaAssepticaTexto || 'cultura por swab ou de outro material' } : { resposta: 'sem_dado', evidencia: 'sem cultura do sítio' },
        /* "Secreção" de ferida costuma ser swab na prática: a cultura sozinha não confirma — a CCIH confere a coleta */
        sim: _fimF('incerto', 'cultura do sítio positiva sem outro critério: confirmar se a coleta foi asséptica (swab não vale, NT 03/2026) — a CCIH decide'), nao: 'fecha', sem_dado: 'fecha' },
      fecha: { pergunta: 'Nenhum critério de ISC preenchido', fonte: 'banco',
        avaliar: ctx => { const r = ctx.respostas;
          /* ferida descrita SEM infecção (pelo médico ou pelo paciente no pós-alta) é dado, não falta de dado */
          if (r.plano === 'nenhum' || r.relatoPosAlta === 'nao') return { resposta: 'sim', evidencia: r.plano === 'nenhum' ? 'o médico descreve a ferida sem infecção' : 'o paciente relata a ferida bem no contato pós-alta' };
          const semDado = ['plano', 'purulenta', 'abscesso', 'aberta'].filter(k => r[k] === 'sem_dado').length; return { resposta: semDado >= 2 ? 'sem_dado' : 'sim', evidencia: `${semDado} pergunta(s) sem dado` }; },
        sim: _fimF('descartar', 'não preenche critério de ISC (sem diagnóstico médico, secreção purulenta, abscesso, incisão aberta com sinais ou cultura asséptica)', 'Colonização'),
        sem_dado: _fimF('incerto', 'faltam dados da ferida nas evoluções da janela — a CCIH confere') }
    }
  };
}

const FLUXOS_ANVISA = {
  isc: _isc(),
  respiratoria: _respiratorio(),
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
    svd: dispositivoNoEvento(linhas, 'sonda vesical de demora', diaEvento),
    vm: (() => { const a = dispositivoNoEvento(linhas, 'ventilação mecânica (tubo orotraqueal)', diaEvento); if (a.resposta !== 'sem_dado') return a; const b = dispositivoNoEvento(linhas, 'traqueostomia', diaEvento); return b.resposta === 'sim' ? b : a; })(),
    /* ISC: cultura do sítio obtida assepticamente (secreção/tecido/líquido/abscesso); swab não vale (NT) */
    culturaAsseptica: agente.microrganismo && /ferida|incis|s[ií]tio|secre|tecido|abscess|l[ií]quido|cole[cç][aã]o|pe[cç]a|fragmento|osso|articul|peritone|pleural|mediastin/i.test(String(agente.material || '') + ' ' + String(agente.sitio || ''))
      ? !/swab/i.test(String(agente.material || '') + ' ' + String(agente.sitio || '')) : null,
    culturaAssepticaTexto: agente.microrganismo ? `${agente.microrganismo} em ${agente.material}${agente.sitio ? ' (' + agente.sitio + ')' : ''} (D${agente.dia})` : '',
    /* cultura respiratória positiva ligada à suspeita (o agente) ou na janela D−3..D+3 */
    culturaRespiratoria: (() => { const resp = c => /traqueal|escarro|broncoalveolar|\bLBA\b|aspirado|pleural|secre[cç][aã]o (traqueal|respirat)/i.test(String(c.material || '') + ' ' + String(c.sitio || ''));
      const lista = (agente.microrganismo && resp(agente) ? [agente] : []).concat(pos.filter(c => resp(c) && diaEvento != null && Math.abs(c.dia - diaEvento) <= 3));
      return lista.length ? lista.map(c => `${c.microrganismo} em ${c.material} (D${c.dia})`).join('; ') : ''; })()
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
/* Culturas positivas do laboratório em torno do evento (11/12/2026): sem este bloco o modelo, que só lia
   evoluções, respondia "não há cultura" a perguntas como "infecção documentada no outro sítio
   (urocultura)?" quando a cultura estava no banco e não citada no texto. Só dia relativo, material,
   germe e antibiograma — nada de data, ID ou classificação da CCIH. */
function blocoCulturasDaJanela(culturas, diaEvento) {
  const lista = (culturas || []).filter(c => c && c.positiva && c.dia !== null && c.dia !== undefined && c.dia >= diaEvento - 14 && c.dia <= diaEvento + 3)
    .sort((a, b) => a.dia - b.dia);
  if (!lista.length) return '';
  return '## Culturas positivas do laboratório (D' + (diaEvento - 14) + ' a D' + (diaEvento + 3) + ')\n' + lista.map(c => `D${c.dia} — ${c.material || 'cultura'}${c.sitio ? ' (' + c.sitio + ')' : ''}: ${c.microrganismo}`
    + (c.mecanismo ? ` — ${c.mecanismo}` : '') + ((c.resistentes || []).length ? ` · R: ${c.resistentes.slice(0, 8).join(', ')}` : '') + ((c.sensiveis || []).length ? ` · S: ${c.sensiveis.slice(0, 8).join(', ')}` : '')).join('\n');
}
function textoDaJanela(evolucoes, vitais, diaEvento, limite, culturas) {
  const max = limite || 24000;
  if (diaEvento == null) return '';
  const cab = blocoCulturasDaJanela(culturas, diaEvento);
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
  if (!dias.length) return cab;
  const porDia = Math.floor((max - cab.length) / dias.length);
  return (cab ? cab + '\n\n' : '') + dias.map(L => { const t = L.join('\n'); return t.length > porDia ? t.slice(0, porDia) + ' […]' : t; }).join('\n');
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
    let fonte = no.fonte;
    const jaRespondido = no.fonte === 'ia' && (no.reusa || []).find(k => c.respostas[k] !== undefined);
    if (jaRespondido) { r = { resposta: c.respostas[jaRespondido], evidencia: `já respondido em "${jaRespondido}"` }; fonte = 'banco'; }
    else if (no.fonte === 'ia' && no.gatilho && typeof c.janelaTexto === 'string' && !no.gatilho.test(c.janelaTexto)) {
      /* filtro de palavras (03/12/2026): a janela não menciona o assunto → o modelo não é chamado */
      r = { resposta: 'sem_dado', evidencia: 'a janela não menciona o assunto (filtro de palavras) — modelo não consultado' }; fonte = 'banco';
    } else if (no.fonte === 'ia') {
      perguntasIA++;
      r = await perguntarIA(no.perguntaIA(c), c, { unanime: !!no.unanime, opcoes: no.opcoes || null });
      if (no.unanime && r.resposta === 'sim' && r.votos && r.votos.some(v => v !== 'presente')) r = { ...r, resposta: 'sem_dado', evidencia: 'sem unanimidade: ' + (r.evidencia || '') };
      /* o trecho citado tem de falar do assunto da pergunta (senão o modelo cita qualquer linha) */
      if (no.trechoDeve && r.resposta !== 'sem_dado' && !no.trechoDeve.test(String(r.evidencia || ''))) r = { ...r, resposta: 'sem_dado', evidencia: 'trecho sem relação com a pergunta: ' + (r.evidencia || '') };
    }
    else r = no.avaliar(c);
    const resposta = r.resposta || 'sem_dado';
    c.respostas[id] = resposta;
    if (typeof fluxo.aoResponder === 'function') fluxo.aoResponder(c, id, resposta, no);
    caminho.push({ no: id, pergunta: typeof no.pergunta === 'function' ? no.pergunta(c) : no.pergunta, fonte, resposta, evidencia: r.evidencia || '', votos: r.votos || null });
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
