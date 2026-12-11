/* ---- Análise de suspeita de IRAS pela IA local (03/12/2026) ----
   Botão "Analisar com IA" no cartão de segunda análise (aba Infecções → A confirmar). Usa o
   fluxo VALIDADO da V5.1 (scripts/validar-ia-suspeitas.js --modo=ficha): dossiê da internação
   até 4 dias depois da suspeita, sem os palpites do app, evoluções na janela da ANVISA; o modelo
   só preenche a ficha de critérios (3 rodadas, saída JSON); voto por elemento; a árvore de
   criterios-anvisa.js decide; cirurgia no prazo vem do cadastro.

   Só existe no MODO SERVIDOR: o modelo roda no computador do servidor (Ollama) e o servidor faz a
   ponte (/api/ia/chat). Nada sai da rede. A análise fica guardada em ia/<ID_IRAS>.json na pasta
   do servidor e reaparece ao reabrir o caso. É SUGESTÃO — quem decide é a equipe. */

const IA_IRAS = { modelo: 'qwen3.5:9b', rodadas: 3, diasDepois: 4, temperatura: 0.2 };

async function _bancosParaIA(atendimento) {
  const nomes = ['pacientes', 'culturas', 'antibioticos', 'cirurgias', 'dispositivos', 'uti', 'iras', 'isolamentos', 'sepse', 'evolucoes', 'denominadores'];
  const lidos = await Promise.all(nomes.map(n => lerBanco(n).catch(() => ({}))));
  const b = Object.fromEntries(nomes.map((n, i) => [n, lidos[i]]));
  /* o histórico de evoluções é grande: só o do atendimento (pela API no servidor; filtrado aqui no modo Excel) */
  if (typeof window !== 'undefined' && window.CCIH_SERVIDOR) {
    const r = await fetch(`/api/tabelas/evolucoes_historico/evolucoes?Atendimento=${encodeURIComponent(atendimento)}&limite=20000`);
    b.evolucoes_historico = { evolucoes: r.ok ? await r.json() : [] };
  } else {
    const h = await lerBanco('evolucoes_historico').catch(() => ({ evolucoes: [] }));
    b.evolucoes_historico = { evolucoes: (h.evolucoes || []).filter(e => normalizarProntuario(e.Atendimento) === normalizarProntuario(atendimento)) };
  }
  return b;
}

function _somaDiasIA(iso, n) { return new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10); }

/* Monta a entrada do modelo e os fatos da árvore — igual ao script de validação. */
function montarEntradaIA(bancos, caso, internacao) {
  /* ISC: a data da infecção é a da CIRURGIA (regra da CCIH); o que interessa ler é em volta da
     DETECÇÃO (contato pós-alta, cultura) — senão a janela cai no pós-operatório imediato */
  const ehISC = fichaDaTopografia(caso.Topografia) === 'isc';
  const coletaAgente = String((((bancos.culturas || {}).culturas || []).find(x => String(x.ID_Cultura) === String(caso.ID_CulturaAgente || '')) || {}).DataColeta || '').slice(0, 10);
  const dataInicio = String(caso.DataInfeccao).slice(0, 10);   /* início da infecção (ISC: data da cirurgia) — vale para prazo e PIR */
  const dataSusp = (ehISC && (String(caso.DataDeteccao || '').slice(0, 10) || coletaAgente)) || dataInicio;   /* onde ler: a detecção */
  /* a cultura do agente pode ser posterior à data da infecção: o dossiê vai até 4 dias depois da
     mais tardia (senão a própria cultura ficava de fora) */
  const hoje = [_somaDiasIA([dataSusp, coletaAgente].sort().pop(), IA_IRAS.diasDepois), new Date().toISOString().slice(0, 10)].sort()[0];
  const d = montarDossieInternacao(bancos, internacao.Atendimento, { hoje, janelaEvolucoesDias: 7 + IA_IRAS.diasDepois });
  if (!d) return null;
  const cego = cegarDossie(d);
  cego.culturas = (cego.culturas || []).map(x => ({ ...x, classificacao: x.classificacao === 'Negativa' ? x.classificacao : '', status: '', mesmaInfeccaoDaAdmissao: false }));
  cego.sinais = [];
  cego.evolucoes = (cego.evolucoes || [])
    .filter(x => x.grupoCategoria === 'medica' || x.admissao || (x.sinaisLista || []).length || (x.vitaisAlterados || []).length)
    .map(x => x.grupoCategoria === 'medica' || x.texto.length <= 700 ? x : { ...x, texto: x.texto.slice(0, 700) + ' […]' });
  const culturas = ((bancos.culturas || {}).culturas) || [];
  const texto = blocoDaSuspeita(caso, cego, culturas) + '\n' + renderizarDossie(cego, { cego: true, semPalpites: true });
  const agente = culturas.find(x => String(x.ID_Cultura) === String(caso.ID_CulturaAgente || '')) || {};
  const adm = String(internacao.DataInternacao).slice(0, 10);
  const diaDe = data => (data && adm) ? Math.round((Date.parse(String(data).slice(0, 10)) - Date.parse(adm)) / 864e5) + 1 : null;
  /* D1 = chegada ao hospital (emergência incluída, mesmo em atendimento separado); reinternação
     precoce marcada — decisão da CCIH, 03/12/2026 */
  const npC = normalizarProntuario;
  const internacoesDaPessoa = ((bancos.pacientes || {}).internacoes || []).filter(i => npC(i.Prontuario) === npC(caso.Prontuario));
  /* As passagens se ligam ao paciente pelo ATENDIMENTO: a coluna "Prontuário" do 2536 é outro
     identificador do Tasy (código da pessoa, não o prontuário do 50023) — conferido em 06/12/2026,
     100% diferente nos 4.186 atendimentos comuns aos dois relatórios */
  const atendimentosDaPessoa = new Set(internacoesDaPessoa.map(i => String(i.Atendimento || '').trim()).filter(Boolean));
  const ch = chegadaAoHospital(internacao, internacoesDaPessoa,
    ((bancos.denominadores || {}).passagem_setor || []).filter(p => atendimentosDaPessoa.has(String(p.Atendimento || '').trim())));
  const diaChegada = data => { const n = diaDe(data); return n == null ? null : n + ch.deslocamento; };
  const implante = x => /implant|protese|prótese|artrodese|artroplast|osteossint|placa|parafus|marcapasso|valv|derivac/i.test((x.procedimento || '') + ' ' + (x.procedimentoOriginal || ''));
  /* cirurgia no prazo pelo CADASTRO inteiro do paciente: o dossiê só traz cirurgias até 30 dias
     antes da internação, e a ISC com implante vale até 90 (prótese de 60 dias antes sumia) */
  const cirurgiasDoPaciente = ((((bancos.cirurgias || {}).cirurgias) || [])).filter(x => normalizarProntuario(x.Prontuario) === normalizarProntuario(caso.Prontuario))
    .map(x => ({ data: String(x.DataCirurgia).slice(0, 10), procedimento: String(x.ProcedimentoNHSN || x.Procedimento || ''), procedimentoOriginal: String(x.Procedimento || '') }));
  const noPrazo = cirurgiasDoPaciente.find(x => { const dd = (Date.parse(dataInicio) - Date.parse(x.data)) / 864e5; return dd >= 0 && dd <= (implante(x) ? 90 : 30); });
  /* faixa etária pela evolução e pelo setor — muda o critério (NT 03/2026) */
  const fx = faixaEtaria((d.evolucoes || []).map(e => e.texto), [(d.setores || []).map(x => x.setor).join(' | '), d.setorAtual, internacao.SetorAtual].filter(Boolean));
  const fatos = { faixa: fx.faixa, faixaFonte: [fx.idade, fx.fonte].filter(Boolean).join(' · '), cirurgiaNoPrazo: !!noPrazo, cirurgiaDescricao: noPrazo ? `${noPrazo.procedimento} em ${noPrazo.data.split('-').reverse().join('/')}` : '',
    diaCultura: diaDe(agente.DataColeta || dataSusp), agenteNaHemocultura: ehHemocultura(agente.Material),
    agenteContaminante: ehHemocultura(agente.Material) && ehContaminanteComum(agente.Microrganismo),
    diaDesdeChegada: diaChegada(agente.DataColeta || dataSusp), chegada: ch.chegada, chegadaOrigem: ch.origem, altaAnterior: ch.altaAnterior };
  /* fatos temporais da triagem (fase 1): IRAS confirmada do mesmo sítio até 13 dias antes e
     cultura do mesmo sítio positiva em D1–D2 desta internação */
  const ficha = fichaDaTopografia(caso.Topografia);
  const np = normalizarProntuario;
  const anteriores = ((((bancos.iras || {}).casos) || [])).filter(k => k.ID_IRAS !== caso.ID_IRAS && np(k.Prontuario) === np(caso.Prontuario)
    && ['confirmado', 'digitado'].includes(String(k.StatusInvestigacao)) && fichaDaTopografia(k.Topografia) === ficha)
    .map(k => ({ id: k.ID_IRAS, topografia: k.Topografia, cirurgia: k.ID_CirurgiaAssociada || '', data: String(k.DataInfeccao).slice(0, 10), dias: Math.round((Date.parse(dataInicio) - Date.parse(String(k.DataInfeccao).slice(0, 10))) / 864e5) }))
    /* PIR (NT 03/2026): 14 dias a partir da data da infecção, SÓ na mesma internação — com alta e
       reinternação o prazo recomeça */
    /* ISC: o período é o de vigilância da cirurgia (30/90 d), não o PIR — vale a ISC já confirmada
       da mesma cirurgia (ou, sem o vínculo, do mesmo paciente no período) */
    .filter(k => ficha === 'isc'
      ? k.dias >= 0 && k.dias <= 90 && (!caso.ID_CirurgiaAssociada || !k.cirurgia || k.cirurgia === caso.ID_CirurgiaAssociada)
      : k.dias >= 0 && k.dias <= 13 && k.data >= ch.chegada)
    .sort((x, y) => x.dias - y.dias);
  fatos.infeccaoAnterior = anteriores[0] || null;
  fatos.topografiaAtual = caso.Topografia;
  const sitio = SITIO_DA_FICHA[ficha];
  const cultAdm = sitio ? culturas.filter(x => np(x.Prontuario) === np(caso.Prontuario) && String(x.Microrganismo || '').trim()
    && String(x.ID_Cultura) !== String(caso.ID_CulturaAgente || '') && grupoSindrome(sindromeDoMaterial(x.Material, x.Sitio)) === sitio
    && !['Negativa', 'Colonização', 'Água', 'Leite', 'Não é cultura'].includes(String(x.AvaliacaoCCIH || '').trim())
    && diaChegada(x.DataColeta) != null && diaChegada(x.DataColeta) >= 1 && diaChegada(x.DataColeta) <= 2) : [];
  fatos.culturaMesmoSitioD1D2 = cultAdm.length ? { germe: cultAdm[0].Microrganismo, material: cultAdm[0].Material, dia: diaChegada(cultAdm[0].DataColeta) } : null;
  /* vigilância pós-alta: as anotações dos contatos telefônicos da cirurgia (o paciente já está em
     casa; é o único texto que existe) entram na janela do fluxograma de ISC */
  const cirVig = ehISC && caso.ID_CirurgiaAssociada ? (((bancos.cirurgias || {}).cirurgias) || []).find(x => String(x.ID_Cirurgia) === String(caso.ID_CirurgiaAssociada)) : null;
  const contatoPosAlta = cirVig && String(cirVig.ObservacoesVigilancia || '').trim() ? `D${diaDe(dataSusp)} — Vigilância pós-alta (contato telefônico): ${String(cirVig.ObservacoesVigilancia).replace(/\s+/g, ' ').trim()}` : '';
  return { texto, fatos, ficha, referencia: hoje, dossie: d, cego, contatoPosAlta };
}

/* ISC sem internação no censo (cirurgia de dia, censo incompleto): não há dossiê, mas há o cadastro
   da cirurgia, as anotações do contato pós-alta e a nota da notificação — o fluxograma de ISC roda
   com isso (03/12/2026). Devolve { fatos, janela, referencia } ou null. */
function entradaISCSemInternacao(bancos, caso) {
  const np = normalizarProntuario;
  const dataInicio = String(caso.DataInfeccao).slice(0, 10);
  const dataSusp = String(caso.DataDeteccao || '').slice(0, 10) || dataInicio;
  const implante = x => /implant|protese|prótese|artrodese|artroplast|osteossint|placa|parafus|marcapasso|valv|derivac/i.test((x.procedimento || '') + ' ' + (x.procedimentoOriginal || ''));
  const cirurgias = ((((bancos.cirurgias || {}).cirurgias) || [])).filter(x => np(x.Prontuario) === np(caso.Prontuario))
    .map(x => ({ id: x.ID_Cirurgia, data: String(x.DataCirurgia).slice(0, 10), procedimento: String(x.ProcedimentoNHSN || x.Procedimento || ''), procedimentoOriginal: String(x.Procedimento || ''), obs: String(x.ObservacoesVigilancia || '').trim() }));
  const noPrazo = cirurgias.find(x => { const dd = (Date.parse(dataInicio) - Date.parse(x.data)) / 864e5; return dd >= 0 && dd <= (implante(x) ? 90 : 30); });
  const anteriores = ((((bancos.iras || {}).casos) || [])).filter(k => k.ID_IRAS !== caso.ID_IRAS && np(k.Prontuario) === np(caso.Prontuario)
    && ['confirmado', 'digitado'].includes(String(k.StatusInvestigacao)) && fichaDaTopografia(k.Topografia) === 'isc')
    .map(k => ({ id: k.ID_IRAS, topografia: k.Topografia, cirurgia: k.ID_CirurgiaAssociada || '', dias: Math.round((Date.parse(dataInicio) - Date.parse(String(k.DataInfeccao).slice(0, 10))) / 864e5) }))
    .filter(k => k.dias >= 0 && k.dias <= 90 && (!caso.ID_CirurgiaAssociada || !k.cirurgia || k.cirurgia === caso.ID_CirurgiaAssociada));
  const cirVig = cirurgias.find(x => String(x.id) === String(caso.ID_CirurgiaAssociada || '')) || noPrazo;
  const diasDet = Math.round((Date.parse(dataSusp) - Date.parse(dataInicio)) / 864e5) + 1;
  const partes = [];
  if (cirVig && cirVig.obs) partes.push(`D${diasDet} — Vigilância pós-alta (contato telefônico): ${cirVig.obs.replace(/\s+/g, ' ')}`);
  /* a nota da notificação (diário do caso), sem os registros de segunda análise (julgamento) */
  const diario = String(caso.Observacoes || '').split(/(?=\[\d{4}-\d{2}-\d{2})/).map(x => x.trim()).filter(x => x && !/segunda an[aá]lise/i.test(x))
    .map(x => x.replace(/^\[[^\]]*\]\s*/, ''));   /* sem o carimbo "[data hora — quem]" (nome de quem anotou) */
  if (diario.length) partes.push(`D${diasDet} — Notificação: ${diario.join(' ').replace(/\s+/g, ' ')}`);
  return { fatos: { faixa: 'adulto', faixaFonte: 'presumida (sem internação no censo)', cirurgiaNoPrazo: !!noPrazo, cirurgiaDescricao: noPrazo ? `${noPrazo.procedimento} em ${noPrazo.data.split('-').reverse().join('/')}` : '',
    diaCultura: diasDet, diaEvento: diasDet, infeccaoAnterior: anteriores[0] || null, topografiaAtual: caso.Topografia, culturaAsseptica: null, culturaAssepticaTexto: '' },
    janela: partes.join('\n'), referencia: dataSusp, semInternacao: true };
}

/* Roda a análise inteira. `progresso(texto)` atualiza a tela. Devolve o relatório. */
async function analisarSuspeitaComIA(caso, progresso, opcoes) {
  const avisar = progresso || (() => {});
  const comTriagem = !(opcoes && opcoes.triagem === false);
  const t0 = Date.now();
  avisar('Conferindo o modelo local…');
  const est = await (await fetch('/api/ia/estado')).json();
  if (!est.disponivel) throw new Error('O modelo local (Ollama) não está ligado no computador do servidor.');
  if (!(est.modelos || []).includes(IA_IRAS.modelo)) throw new Error(`O modelo ${IA_IRAS.modelo} não está instalado no servidor.`);
  avisar('Montando o dossiê da internação…');
  const pac = await lerBanco('pacientes');
  const achada = internacaoNaColeta(caso.Prontuario, caso.DataInfeccao, pac.internacoes || []);
  if (!achada || achada.situacao !== 'internado') throw new Error('Não achei a internação em que a suspeita aconteceu (a IA só analisa suspeitas durante a internação).');
  const bancos = await _bancosParaIA(achada.internacao.Atendimento);
  const entrada = montarEntradaIA(bancos, caso, achada.internacao);
  if (!entrada) throw new Error('Não foi possível montar o dossiê desta internação.');
  /* FASE 1 — triagem temporal, só código: se descarta, o modelo nem é chamado */
  const triagem = triagemTemporal(entrada.ficha, entrada.fatos);
  const base = { ID_IRAS: caso.ID_IRAS, topografia: caso.Topografia, ficha: entrada.ficha, rotuloFicha: (FICHAS_ANVISA[entrada.ficha] || {}).rotulo || '',
    fatos: entrada.fatos, modelo: IA_IRAS.modelo, referencia: entrada.referencia, em: new Date().toISOString().slice(0, 16).replace('T', ' '), por: app.usuario };
  if (comTriagem && triagem.decisao === 'descartar') {
    const rel = { ...base, fase: 'triagem', votada: {}, decisao: triagem, rodadas: 0, segundos: Math.round((Date.now() - t0) / 100) / 10 };
    await _guardarAnaliseIA(caso.ID_IRAS, rel);
    return rel;
  }
  const fichas = [];
  let segundos = 0;
  for (let k = 1; k <= IA_IRAS.rodadas; k++) {
    avisar(`Rodada ${k} de ${IA_IRAS.rodadas} — o modelo está lendo o dossiê (≈ 1 min por rodada)…`);
    const r = await fetch('/api/ia/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      model: IA_IRAS.modelo, think: false, format: esquemaJsonDaFicha(entrada.ficha),
      messages: [{ role: 'system', content: promptDaFicha(entrada.ficha, entrada.fatos.faixa) }, { role: 'user', content: entrada.texto }],
      options: { num_ctx: Math.min(65536, Math.max(8192, Math.ceil((entrada.texto.length + 4000) / 2.8 / 4096 + 2) * 4096)),
        temperature: IA_IRAS.temperatura, top_p: 0.8, top_k: 20, num_predict: 2500, seed: 2000 + k } }) });
    if (!r.ok) throw new Error((await r.text()).slice(0, 300));
    const j = await r.json();
    segundos += j.segundos || 0;
    fichas.push(lerFicha(j.conteudo, entrada.ficha));
  }
  const votada = votarFichas(fichas, entrada.ficha);
  const decisao = decidirPelaFicha(entrada.ficha, votada, entrada.fatos);
  /* agravamento do mesmo sítio: o critério mais grave fechou → reclassificar o caso existente */
  if (triagem.agravamentoDe) {
    decisao.agravamentoDe = triagem.agravamentoDe;
    if (decisao.decisao === 'confirmar') decisao.motivo = `agravamento — reclassificar ${triagem.agravamentoDe.id} para ${caso.Topografia} (não abrir IRAS nova)`;
  }
  /* o caminho mostra também a triagem que passou (fase 1) antes da ficha (fase 2) */
  if (comTriagem) decisao.passos = triagem.passos.map(p => 'fase 1 · ' + p).concat(decisao.passos.map(p => 'fase 2 · ' + p));
  const relatorio = { ...base, fase: comTriagem ? 'ficha' : 'ficha (sem triagem)', votada, decisao, rodadas: IA_IRAS.rodadas,
    segundos: Math.round((Date.now() - t0) / 1000) };
  await _guardarAnaliseIA(caso.ID_IRAS, relatorio);
  return relatorio;
}
/* ---- Análise pelo FLUXOGRAMA (03/12/2026, js/fluxos-anvisa.js) ----
   Pergunta a pergunta: o banco responde o que é dado; o modelo recebe só UMA pergunta curta sobre
   o texto da janela (D-3 a D+3), 3 votos; o caminho para no primeiro fim. Topografias sem
   fluxograma pronto (pneumonia, ISC, outras) ficam com a ficha. */
async function analisarSuspeitaPorFluxo(caso, progresso, opcoes) {
  const avisar = progresso || (() => {});
  const op = opcoes || {};
  const t0 = Date.now();
  const pac = await lerBanco('pacientes');
  const achada = internacaoNaColeta(caso.Prontuario, caso.DataInfeccao, pac.internacoes || []);
  if (!achada || achada.situacao !== 'internado') throw new Error('Não achei a internação em que a suspeita aconteceu (a IA só analisa suspeitas durante a internação).');
  avisar('Montando os fatos da internação…');
  const bancos = await _bancosParaIA(achada.internacao.Atendimento);
  const entrada = montarEntradaIA(bancos, caso, achada.internacao);
  if (!entrada) throw new Error('Não foi possível montar o dossiê desta internação.');
  const fluxo = FLUXOS_ANVISA[entrada.ficha];
  if (!fluxo) throw new Error(`Ainda não há fluxograma para ${caso.Topografia} — use a análise pela ficha.`);
  const d = entrada.dossie;
  const agente = (d.culturas || []).find(c => String(c.id) === String(caso.ID_CulturaAgente || '')) || {};
  const triagem = triagemTemporal(entrada.ficha, entrada.fatos);
  const ctx = fatosDoFluxo({ ...entrada.fatos, agravamento: !!triagem.agravamentoDe }, agente, d.culturas || [], linhaDoTempoPorDia(d),
    { ehHemocultura, ehContaminanteComum, ehUrina: m => /urin|urocult/i.test(String(m || '')) });
  const janela = [textoDaJanela(entrada.cego.evolucoes, d.vitais, ctx.diaEvento, undefined, d.culturas), entrada.contatoPosAlta].filter(Boolean).join('\n');
  ctx.janelaTexto = janela;   /* filtro de palavras dos nós do fluxograma */
  const numCtx = Math.min(32768, Math.max(4096, Math.ceil((janela.length + 2500) / 2.8 / 4096 + 1) * 4096));
  let segundos = 0, n = 0;
  const perguntarIA = async (pergunta, _ctx, opPergunta) => {
    if (!janela.trim()) return { resposta: 'sem_dado', evidencia: 'sem evoluções nos dias da janela' };
    const textos = [];
    for (let k = 1; k <= IA_IRAS.rodadas; k++) {
      avisar(`Pergunta ${++n} ao modelo (voto ${k} de ${IA_IRAS.rodadas}): ${pergunta.slice(0, 80)}…`);
      const opcoes = opPergunta && opPergunta.opcoes;
      const r = await fetch('/api/ia/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        model: op.modelo || IA_IRAS.modelo, think: false, format: opcoes ? esquemaEscolhaUnica(opcoes) : ESQUEMA_PERGUNTA_UNICA,
        messages: [{ role: 'system', content: SISTEMA_PERGUNTAS }, { role: 'user', content: mensagemComJanela(janela, pergunta, opcoes || null) }],
        options: { num_ctx: numCtx,
          temperature: IA_IRAS.temperatura, top_p: 0.8, top_k: 20, num_predict: 400, seed: 3000 + k } }) });
      if (!r.ok) throw new Error((await r.text()).slice(0, 300));
      const j = await r.json();
      segundos += j.segundos || 0;
      textos.push(j.conteudo);
      /* 2 votos iguais já decidem a maioria de 3 */
      if (k === 2 && !(opPergunta && opPergunta.unanime)) { const v = opcoes ? votarEscolhaUnica(textos, opcoes) : votarPerguntaUnica(textos); if (v.votos[0] === v.votos[1]) break; }
    }
    const votado = opcoes ? votarEscolhaUnica(textos, opcoes) : votarPerguntaUnica(textos);
    /* comparação de modelos (teste): guarda a pergunta e as respostas brutas */
    if (op.registro) op.registro.push({ ID_IRAS: caso.ID_IRAS, modelo: op.modelo || IA_IRAS.modelo, pergunta, janela, textos, resposta: votado.resposta });
    return votado;
  };
  const res = await executarFluxo(fluxo, ctx, perguntarIA);
  const atrib = setorDeAtribuicao(d.setores, ctx.diaEvento);
  const decisao = { decisao: res.decisao, motivo: res.motivo, cultura: res.cultura, vinculo: res.vinculo, setor: atrib, altaAnterior: ctx.altaAnterior, passos: res.caminho.map(c => `${c.pergunta} → ${c.resposta}${c.evidencia ? ' (' + c.evidencia + ')' : ''}`) };
  if (triagem.agravamentoDe && res.decisao === 'confirmar') { decisao.agravamentoDe = triagem.agravamentoDe; decisao.motivo = `agravamento — reclassificar ${triagem.agravamentoDe.id} para ${caso.Topografia} (não abrir IRAS nova)`; }
  const rel = { ID_IRAS: caso.ID_IRAS, topografia: caso.Topografia, ficha: entrada.ficha, rotuloFicha: fluxo.rotulo, fase: 'fluxograma',
    fatos: entrada.fatos, modelo: op.modelo || IA_IRAS.modelo, referencia: entrada.referencia, em: new Date().toISOString().slice(0, 16).replace('T', ' '), por: app.usuario,
    caminho: res.caminho, perguntasIA: res.perguntasIA, rodadas: res.perguntasIA ? IA_IRAS.rodadas : 0, votada: {}, decisao,
    caracteresJanela: janela.length, segundos: Math.round((Date.now() - t0) / 100) / 10 };
  if (op.guardar !== false) await _guardarAnaliseIA(caso.ID_IRAS, rel);
  return rel;
}

async function _guardarAnaliseIA(idIras, relatorio) {
  try {
    const dir = await pasta.subpasta('ia');
    const fh = await dir.getFileHandle(idIras + '.json', { create: true });
    const w = await fh.createWritable(); await w.write(JSON.stringify(relatorio)); await w.close();
  } catch (e) { /* guardar é conveniência; o relatório aparece mesmo assim */ }
}

async function analiseIAGuardada(idIras) {
  try {
    const dir = await pasta.handle.getDirectoryHandle('ia');
    const f = await (await dir.getFileHandle(idIras + '.json')).getFile();
    return JSON.parse(await f.text());
  } catch (e) { return null; }
}

/* ---- O relatório na tela ---- */
const ROTULO_ELEMENTO_IA = {
  admissao_mesma_sindrome: 'Mesma infecção já em D1–D2', evolucoes_na_janela: 'Evoluções nos dias da janela',
  urocultura_criterio: 'Urocultura ≥ 10⁵ UFC/mL, até 2 espécies', febre: 'Febre', hipotermia: 'Hipotermia',
  dor_suprapubica_lombar: 'Dor suprapúbica ou lombar', hematuria: 'Hematúria', sintoma_miccional: 'Urgência / frequência / disúria',
  sinais_lactente: 'Apneia, bradicardia, letargia ou vômitos', svd_mais_2_dias: 'Sonda vesical > 2 dias',
  hemoculturas_separadas_mesmo_germe: '2+ hemoculturas com o mesmo germe', febre_calafrio_hipotensao: 'Febre, calafrio ou hipotensão',
  hipotermia_apneia_bradicardia: 'Hipotermia, apneia ou bradicardia', outro_foco_mesmo_germe: 'Mesmo germe em outro sítio (secundária)',
  cvc_mais_2_dias: 'Cateter central > 2 dias', imagem_nova: 'Imagem com infiltrado/consolidação nova ou progressiva', leucocitos_alterados: 'Leucócitos alterados',
  alteracao_consciencia: 'Alteração de consciência (≥ 70 anos)', secrecao_purulenta_nova: 'Secreção purulenta nova / mudança / aumento',
  dispneia_taquipneia_apneia: 'Apneia, taquipneia, dispneia, tiragem', tosse: 'Tosse', ausculta_alterada: 'Sibilos, roncos ou estertores',
  piora_troca_gasosa: 'Piora da troca gasosa (≥ 2 dias)', frequencia_cardiaca_alterada: 'Bradicardia ou taquicardia', vm_mais_2_dias: 'Ventilação mecânica > 2 dias',
  cirurgia_no_prazo: 'Cirurgia no prazo (30/90 d)', drenagem_purulenta: 'Drenagem purulenta', cultura_assetica: 'Cultura asséptica do sítio',
  deiscencia_sinais: 'Deiscência com sinais flogísticos', diagnostico_medico: 'Diagnóstico médico', sinais_locais: 'Sinais locais', exame_compativel: 'Exame compatível'
};

function relatorioIANaTela(rel) {
  const cor = { descartar: '#8a1c1c', confirmar: '#1b5e20', incerto: '#7a5a00' }[rel.decisao.decisao] || '#333';
  const titulo = { descartar: 'Sugere DESCARTAR', confirmar: 'Sugere CONFIRMAR', incerto: 'INCERTO — a equipe decide' }[rel.decisao.decisao] || rel.decisao.decisao;
  const marca = v => ({ presente: '✔ presente', ausente: '✘ ausente', sem_dado: '— sem dado' }[v] || v);
  const elementos = Object.entries(rel.votada || {});
  const aplica = rel.decisao.aplicaveis ? new Set(rel.decisao.aplicaveis) : null;
  const faltou = elementos.filter(([k, e]) => e.valor === 'sem_dado' && k !== 'admissao_mesma_sindrome' && (!aplica || aplica.has(k))).map(([k]) => ROTULO_ELEMENTO_IA[k] || k);
  return el('div', { class: 'cartao', style: `border-left:4px solid ${cor};margin-top:8px` },
    el('h3', { style: `color:${cor};margin:0 0 4px` }, `🤖 ${titulo}${rel.decisao.motivo ? ' — ' + rel.decisao.motivo : ''}`),
    el('p', { class: 'texto-suave', style: 'margin:0 0 6px' },
      `${rel.fase === 'triagem' ? 'Triagem temporal (sem o modelo)' : rel.caminho ? 'Fluxograma: ' + rel.rotuloFicha + ` · ${rel.perguntasIA} pergunta(s) ao modelo` : 'Ficha: ' + rel.rotuloFicha} · faixa etária: ${(typeof ROTULO_FAIXA !== 'undefined' && ROTULO_FAIXA[(rel.fatos || {}).faixa]) || (rel.fatos || {}).faixa || '—'}${(rel.fatos || {}).faixaFonte ? ' (' + rel.fatos.faixaFonte + ')' : ''} · critérios da NT ANVISA 03/2026 · ${rel.caminho ? (rel.perguntasIA ? `modelo local ${rel.modelo}, até ${rel.rodadas} votos por pergunta` : 'só o banco, sem o modelo') : rel.rodadas ? `modelo local ${rel.modelo}, ${rel.rodadas} rodadas (voto por critério)` : 'sem o modelo'} · dossiê até ${String(rel.referencia).split('-').reverse().join('/')} · `
      + `analisado em ${rel.em.split(' ')[0].split('-').reverse().join('/')} ${rel.em.split(' ')[1] || ''} por ${rel.por || '?'} · ${rel.segundos} s${rel.rodadas ? '' : ''}`),
    rel.caminho ? null : el('p', { style: 'margin:6px 0 2px' }, el('strong', {}, 'Caminho na árvore da ANVISA')),
    rel.caminho ? null : el('ol', { style: 'margin:0 0 6px' }, (rel.decisao.passos || []).map(p => el('li', {}, p))),
    rel.fase === 'triagem' ? el('p', { class: 'texto-suave', style: 'margin:6px 0' },
      'Descartado na TRIAGEM TEMPORAL (fase 1), só com os dados do banco — o modelo não precisou ler o dossiê. Para ver a ficha completa, use "Analisar de novo" e escolha a análise completa.') : null,
    rel.caminho && rel.decisao.decisao === 'confirmar' && (rel.decisao.setor || rel.decisao.altaAnterior) ? el('p', { style: 'margin:4px 0' }, el('strong', {}, 'Atribuição: '),
      rel.decisao.altaAnterior ? `internação anterior (alta em ${rel.decisao.altaAnterior.data.split('-').reverse().join('/')}${rel.decisao.altaAnterior.setor ? ', ' + rel.decisao.altaAnterior.setor : ''}) — reinternação precoce`
        : rel.decisao.setor.setor + (rel.decisao.setor.nota ? ' — ' + rel.decisao.setor.nota : '')) : null,
    rel.caminho && rel.decisao.cultura ? el('p', { style: 'margin:4px 0' }, el('strong', {}, 'Classificação sugerida da cultura: '),
      rel.decisao.cultura + (rel.decisao.vinculo ? ` — vinculada à ${rel.decisao.vinculo} (mesma infecção; germe acrescentado)` : '')) : null,
    rel.caminho ? el('table', { class: 'tabela' },
      el('thead', {}, el('tr', {}, ['Pergunta', 'Quem respondeu', 'Resposta', 'Votos', 'Evidência'].map(c => el('th', {}, c)))),
      el('tbody', {}, rel.caminho.map(c => el('tr', {},
        el('td', {}, c.pergunta), el('td', { class: 'texto-suave' }, c.fonte === 'ia' ? 'modelo (texto da janela)' : 'banco'),
        el('td', { style: c.resposta === 'sim' ? 'color:#1b5e20' : c.resposta === 'nao' ? 'color:#8a1c1c' : 'color:#777' }, { sim: 'sim', nao: 'não', sem_dado: '— sem dado', agravamento: 'agravamento' }[c.resposta] || c.resposta),
        el('td', { class: 'texto-suave' }, (c.votos || []).map(v => v === 'presente' ? 'S' : v === 'ausente' ? 'N' : '–').join(' ')),
        el('td', { class: 'texto-suave', style: 'max-width:46ch' }, c.evidencia || ''))))) : null,
    rel.fase === 'triagem' || rel.caminho ? null : el('p', { style: 'margin:6px 0 2px' }, el('strong', {}, 'Critérios verificados')),
    rel.fase === 'triagem' || rel.caminho ? null : el('table', { class: 'tabela' },
      el('thead', {}, el('tr', {}, ['Critério', 'Resultado', 'Votos', 'Dia', 'Trecho que sustenta'].map(c => el('th', {}, c)))),
      el('tbody', {}, elementos.map(([k, e]) => el('tr', {},
        el('td', {}, ROTULO_ELEMENTO_IA[k] || k),
        el('td', { style: e.valor === 'presente' ? 'color:#1b5e20' : e.valor === 'ausente' ? 'color:#8a1c1c' : 'color:#777' }, marca(e.valor)),
        el('td', { class: 'texto-suave' }, (e.votos || []).map(v => v === 'presente' ? 'P' : v === 'ausente' ? 'A' : '–').join(' ')),
        el('td', {}, e.dia || ''),
        el('td', { class: 'texto-suave', style: 'max-width:46ch' }, e.trecho ? '"' + String(e.trecho).replace(/\s+/g, ' ').slice(0, 260) + '"' : ''))))),
    faltou.length && rel.decisao.decisao !== 'confirmar'
      ? el('p', { style: 'margin:6px 0 0' }, el('strong', {}, 'O que faltou para fechar: '), faltou.join('; ') + '.') : null,
    el('p', { class: 'texto-suave', style: 'margin:6px 0 0' },
      'Sugestão da IA local, para apoiar a segunda análise — a decisão é da equipe. "Sem dado" quer dizer que o dossiê não trouxe a informação (não que ela não exista no prontuário).'));
}

/* Área com o botão e o relatório, para o cartão de segunda análise. Botão só no modo servidor;
   no modo Excel mostra a análise que a rodada noturna trouxe (ia/<ID>.json) e avisa o que falta. */
/* Sugestão da IA para uma cultura pendente (lote noturno, 07/12/2026): só mostra o que chegou em
   ia/CUL-<id>.json; não há botão de análise local — a cultura não é um caso ainda. */
function areaAnaliseIACultura(cultura) {
  const saida = el('div', {});
  analiseIAGuardada('CUL-' + String(cultura.ID_Cultura)).then(rel => {
    if (!rel) return;
    saida.replaceChildren(el('details', { open: '' }, el('summary', {}, `🤖 Sugestão da análise noturna (${rel.topografia || ''}) — decisão: ${(rel.decisao || {}).decisao || '?'}`),
      el('p', { class: 'texto-suave' }, 'A IA percorreu o fluxograma da Anvisa com o dossiê do paciente; é uma sugestão para quem revisa, não uma classificação.'),
      relatorioIANaTela(rel)));
  });
  return saida;
}

function areaAnaliseIA(caso) {
  const servidor = typeof window !== 'undefined' && !!window.CCIH_SERVIDOR;
  if (!servidor) {
    const saidaLote = el('div', {});
    analiseIAGuardada(caso.ID_IRAS).then(rel => {
      if (rel) saidaLote.replaceChildren(relatorioIANaTela(rel));
      else if (typeof iaLote !== 'undefined') iaLote.config().then(cfg => { if (iaLoteConfigurada(cfg)) saidaLote.replaceChildren(el('p', { class: 'texto-suave' }, '🤖 Sem análise de IA ainda: entra no próximo envio da análise noturna (Configurações).')); });
    });
    return saidaLote;
  }
  const saida = el('div', {});
  const estado = el('span', { class: 'texto-suave', style: 'margin-left:8px' });
  const botao = el('button', { class: 'botao-secundario', onclick: async (e) => {
    e.stopPropagation();
    botao.disabled = true;
    saida.replaceChildren();
    try {
      const rel = await analisarSuspeitaComIA(caso, t => { estado.textContent = t; });
      estado.textContent = '';
      saida.replaceChildren(relatorioIANaTela(rel));
    } catch (erro) { estado.textContent = ''; saida.replaceChildren(el('p', { class: 'aviso-erro-texto' }, 'Análise não concluída: ' + erro.message)); }
    botao.disabled = false;
  } }, '🤖 Analisar com IA');
  analiseIAGuardada(caso.ID_IRAS).then(rel => { if (rel && !saida.childNodes.length) { saida.replaceChildren(relatorioIANaTela(rel)); botao.textContent = '🤖 Analisar de novo'; } });
  return el('div', { style: 'margin-top:8px' }, el('div', {}, botao, estado), saida);
}
