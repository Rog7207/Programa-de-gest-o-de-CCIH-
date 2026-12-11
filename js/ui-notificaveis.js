/* Aba Notificáveis — radar de doenças de notificação compulsória nos internados.
   O app SÓ SINALIZA e documenta: nunca notifica o SINAN. Para cada suspeita, a CCIH decide:
   "não é de notificação" (descartado), "notificar" (vai para a lista de digitação) ou registra
   uma observação (log de ações). Ao importar o SINAN, a dedup marca os digitados e eles saem da
   lista. Tudo reversível. */

/* ---- Análise da IA (10/12/2026, servidor de teste) ----
   servidor/ia-notificaveis.js grava ia/notif-<caso>.json; aqui viram um Map chave do caso → análise.
   Cache de 1 minuto (o Painel, a aba e a página do setor pedem a mesma lista). */
let _iaNotif = null, _iaNotifEm = 0;
async function analisesIANotificaveis() {
  if (_iaNotif && Date.now() - _iaNotifEm < 60000) return _iaNotif;
  const mapa = new Map();
  try {
    const dir = await pasta.handle.getDirectoryHandle('ia');
    const arquivos = [];
    for await (const [n, h] of dir.entries()) if (h.kind === 'file' && /^notif-.*\.json$/.test(n)) arquivos.push(h);
    await Promise.all(arquivos.map(async h => { try { const j = JSON.parse(await (await h.getFile()).text()); if (j && j.chave) mapa.set(j.chave, j); } catch (e) { /* arquivo ruim */ } }));
  } catch (e) { /* sem pasta ia */ }
  _iaNotif = mapa; _iaNotifEm = Date.now();
  return mapa;
}
/* Evoluções para o radar (10/12/2026): a foto do dia (2394) MAIS o histórico acumulado dos últimos
   30 dias — doença citada há uma semana num paciente ainda internado continua valendo. É o mesmo
   recorte que servidor/ia-notificaveis.js analisa. */
const NOTIF_DIAS_HISTORICO = 30;
async function evolucoesParaNotificacao() {
  const [ev, hist] = await Promise.all([lerBanco('evolucoes').catch(() => ({})), lerBanco('evolucoes_historico').catch(() => ({}))]);
  const d = new Date(); d.setDate(d.getDate() - NOTIF_DIAS_HISTORICO);
  const desde = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const vistas = new Set(), saida = [];
  for (const e of [...(ev.evolucoes || []), ...(hist.evolucoes || []).filter(x => String(x.DataEvolucao || '').slice(0, 10) >= desde)]) {
    const k = normalizarProntuario(e.Prontuario) + '|' + String(e.DataEvolucao).slice(0, 16) + '|' + String(e.Texto || '').slice(0, 120);
    if (vistas.has(k)) continue; vistas.add(k); saida.push(e);
  }
  return { evolucoes: saida };
}
const IA_NOTIF_ROTULO = { provavel: 'IA: provável', possivel: 'IA: possível', contato: 'IA: contato', nao_e_caso: 'IA: não é caso' };
const IA_NOTIF_ORDEM = { provavel: 0, possivel: 1, '': 2, contato: 3, nao_e_caso: 4 };
function blocoIANotif(ia) {
  if (!ia) return el('p', { class: 'texto-suave' }, '🤖 Ainda sem análise da IA.');
  return el('div', { class: 'ia-notif ia-notif-' + ia.conclusao },
    el('p', {}, el('strong', {}, '🤖 ' + (IA_NOTIF_ROTULO[ia.conclusao] || ia.conclusao)), ' — ', ia.motivo,
      ia.agravoSugerido ? el('span', { class: 'selo-mdr', style: 'margin-left:.5em' }, 'sugere: ' + ia.agravoSugerido) : null),
    el('details', {}, el('summary', {}, `Como a IA chegou nisso (${(ia.caminho || []).length} pergunta(s) · ${ia.em || ''})`),
      el('ul', {}, (ia.caminho || []).map(c => el('li', {}, `${c.pergunta} → `, el('strong', {}, String(c.resposta)),
        c.evidencia ? el('span', { class: 'texto-suave' }, ` — ${c.evidencia}`) : null)))));
}

/* ---- Configurações: renotificação por agravo (11/12/2026) ----
   Tabela de grupo e prazo de cada agravo; só as linhas diferentes da semente são gravadas. */
function cartaoRenotificacao() {
  const area = el('div', {});
  const atual = new Map((config.renotificacao || []).map(l => [normalizarTexto(l.Agravo), l]));
  const linhas = RENOTIFICACAO_PADRAO.map(p => {
    const sob = atual.get(normalizarTexto(p.Agravo));
    const sel = el('select', {}, Object.entries(RENOTIFICACAO_GRUPOS).map(([k, r]) => el('option', { value: k, selected: (sob ? sob.Grupo : p.Grupo) === k ? '' : null }, r)));
    const dias = el('input', { type: 'number', min: '1', style: 'width:6em', value: sob ? String(sob.Dias || '') : p.Dias });
    const ajustar = () => { const semPrazo = sel.value === 'vida' || sel.value === 'unica'; dias.disabled = semPrazo; if (semPrazo) dias.value = ''; };
    sel.addEventListener('change', ajustar); ajustar();
    return { p, sel, dias, tr: el('tr', {}, el('td', {}, p.Agravo), el('td', {}, sel), el('td', {}, dias), el('td', { class: 'texto-suave' }, sob ? 'ajustado pela CCIH' : 'padrão')) };
  });
  const msg = el('span', { class: 'texto-suave' });
  area.append(el('div', { class: 'cartao' },
    el('h2', {}, 'Notificação compulsória: quando renotificar'),
    el('p', { class: 'texto-suave' }, 'Uma notificação anterior do mesmo agravo cobre o sinal de agora conforme o grupo: uma vez na vida (HIV, hepatites B/C crônicas, hanseníase), por gestação, por criança/óbito, por tratamento (ex.: tuberculose 6 meses — depois é recidiva), por episódio (mesma internação e até N dias do sinal; fora de internação até 15) ou por evento (acidentes, violência). Semente baseada nas regras de duplicidade do SINAN (DIVE/SC, MS) — ajuste se a vigilância orientar diferente.'),
    el('details', {}, el('summary', {}, 'Ver e editar a tabela (' + linhas.length + ' agravos)'),
      el('div', { style: 'overflow-x:auto' }, el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {}, ['Agravo', 'Grupo', 'Dias', ''].map(t => el('th', {}, t)))),
        el('tbody', {}, linhas.map(l => l.tr)))),
      el('div', { class: 'linha-botoes' }, el('button', { class: 'botao-primario', onclick: async () => {
        config.renotificacao = linhas.filter(l => l.sel.value !== l.p.Grupo || String(l.dias.value || '') !== String(l.p.Dias || ''))
          .map(l => ({ Agravo: l.p.Agravo, Grupo: l.sel.value, Dias: String(l.dias.value || '') }));
        try { await config.salvar(); msg.textContent = `Salvo — ${config.renotificacao.length} agravo(s) diferente(s) do padrão.`; }
        catch (e) { msg.textContent = 'Erro ao salvar: ' + e.message; }
      } }, 'Salvar tabela'), ' ', msg))));
  return area;
}

/* ---- Corpus de treinamento (evolucoes.xlsx / aba corpus) ----
   Toda decisão da CCIH sobre um sinal achado numa EVOLUÇÃO é guardada com o texto: suspeita de
   IRAS aberta / confirmada / descartada, agravo notificável notificado / descartado, "não é
   infecção". Usado pelas abas Infecções e Notificáveis. Fica só na pasta de dados. */
async function registrarCorpusSinal(dados) {
  try {
    await comTrava(['evolucoes'], async () => {
      const b = await lerBanco('evolucoes').catch(() => ({})); b.corpus = b.corpus || [];
      const gerar = proximoID(b.corpus, 'ID_Corpus', 'CRP');
      b.corpus.push({ ID_Corpus: gerar(), Tipo: dados.Tipo || '', Decisao: dados.Decisao || '', Sinais: dados.Sinais || '',
        Trecho: String(dados.Trecho || '').slice(0, 900), TextoEvolucao: dados.TextoEvolucao || '', ID_Evolucao: dados.ID_Evolucao || '',
        ID_Caso: dados.ID_Caso || '', Prontuario: dados.Prontuario || '', DataEvolucao: String(dados.DataEvolucao || '').slice(0, 10),
        Setor: dados.Setor || '', DecididoPor: app.usuario, DecididoEm: agoraCurto(), AtualizadoPor: '', AtualizadoEm: '' });
      await gravarBanco('evolucoes', b);
    });
  } catch (e) { console.warn('corpus: não gravou', e); }
}
/* A decisão final de um caso (confirmado/descartado) atualiza as linhas do corpus ligadas a ele. */
async function atualizarCorpusDecisao(idCaso, decisao) {
  if (!idCaso) return;
  try {
    await comTrava(['evolucoes'], async () => {
      const b = await lerBanco('evolucoes').catch(() => ({})); let mudou = false;
      for (const l of (b.corpus || [])) if (l.ID_Caso === idCaso && l.Decisao !== decisao) { l.Decisao = decisao; l.AtualizadoPor = app.usuario; l.AtualizadoEm = agoraCurto(); mudou = true; }
      if (mudou) await gravarBanco('evolucoes', b);
    });
  } catch (e) { console.warn('corpus: não atualizou', e); }
}

function _precaucaoAtivaDe(precaucoes) {
  const ativos = new Set();
  for (const p of (precaucoes || [])) {
    const st = normalizarTexto(p.Status);
    const encerrada = p.DataFim || st === 'encerrado' || st === 'suspenso' || st === 'alta';
    if (!encerrada) ativos.add(normalizarProntuario(p.Prontuario));
  }
  return ativos;
}

async function montarNotificaveis(container) {
  const [culturasB, evolucoesB, pacientesB, isolamentosB, sinanB, denominadoresB] = await Promise.all([
    lerBanco('culturas').catch(() => ({ culturas: [] })),
    evolucoesParaNotificacao().catch(() => ({ evolucoes: [] })),
    lerBanco('pacientes').catch(() => ({ pacientes: [], internacoes: [] })),
    lerBanco('isolamentos').catch(() => ({ precaucoes: [] })),
    lerBanco('sinan').catch(() => ({ notificacoes: [], casos: [] })),
    lerBanco('denominadores').catch(() => ({ passagem_setor: [] }))
  ]);

  const nomePorPront = new Map((pacientesB.pacientes || []).map(p => [normalizarProntuario(p.Prontuario), p.Nome || '']));
  const internado = new Map();
  for (const i of (pacientesB.internacoes || [])) {
    if (String(i.DataAlta || '').trim()) continue;
    internado.set(normalizarProntuario(i.Prontuario), { setor: i.SetorAtual || '', leito: i.Leito || '' });
  }
  /* Quem está internado AGORA (passagem aberta da foto/2536) dá o setor/leito de hoje e vem
     primeiro na lista (auditoria de 07/12/2026). Ninguém sai do radar por isso: a internação sem
     alta continua valendo, porque a identificação de internação não é 100% certa. */
  const agoraInternado = new Map();
  for (const i of internadosAgora({ pacientes: pacientesB, denominadores: denominadoresB })) {
    const pr = normalizarProntuario(i.Prontuario);
    if (!pr) continue;
    const info = { setor: i.SetorAtual || '', leito: i.Leito || '', agora: true };
    agoraInternado.set(pr, info);
    internado.set(pr, info);
  }
  const precaucaoAtiva = _precaucaoAtivaDe(isolamentosB.precaucoes);
  const internacoesPorPront = new Map();
  for (const i of (pacientesB.internacoes || [])) {
    const p = normalizarProntuario(i.Prontuario);
    if (!internacoesPorPront.has(p)) internacoesPorPront.set(p, []);
    internacoesPorPront.get(p).push(i);
  }
  const notifPorPront = new Map();
  for (const n of (sinanB.notificacoes || [])) {
    const p = normalizarProntuario(n.Prontuario);
    if (!p) continue;
    if (!notifPorPront.has(p)) notifPorPront.set(p, []);
    notifPorPront.get(p).push(n);
  }
  /* o NINDINET vem sem nome: o índice também traz as notificações sem prontuário (semelhança) */
  const indiceSinan = indexarNotificacoesSinan(sinanB.notificacoes || []);
  const pacPorPront = new Map((pacientesB.pacientes || []).map(p => [normalizarProntuario(p.Prontuario), p]));
  const casos = sinanB.casos || [];
  /* Status são tokens exatos (a_digitar, descartado, digitado, excluido, suspeita). NÃO usar
     normalizarTexto (ela remove o "_" e "a_digitar" viraria "adigitar"). */
  const statusDe = c => String((c && c.Status) || '').trim().toLowerCase();

  /* Dedup automática: caso "a_digitar" que agora casa com uma notificação do SINAN vira
     "digitado" e sai da lista — como nas IH. Grava uma vez, se houver mudança. */
  const agora = agoraCurto();
  let mudouDedup = false;
  for (const c of casos) {
    if (statusDe(c) !== 'a_digitar') continue;
    const jaNotif = episodioJaNotificado({ agravo: c.Agravo, data: c.DataSinal },
      internacoesPorPront.get(normalizarProntuario(c.Prontuario)) || [], notifPorPront.get(normalizarProntuario(c.Prontuario)) || [], hojeISO());
    if (jaNotif) { c.Status = 'digitado'; c.DigitadoPor = '(SINAN)'; c.DigitadoEm = hojeISO(); c.AtualizadoPor = '(dedup)'; c.AtualizadoEm = agora; mudouDedup = true; }
  }
  if (mudouDedup) {
    try { await comTrava(['sinan'], async () => { const b = await lerBanco('sinan'); b.casos = casos; await gravarBanco('sinan', b); }); } catch (e) { /* segue mostrando */ }
  }

  const casosIdx = indexarCasosNotif(casos);
  const hoje = hojeISO();
  const achados = detectarNotificaveis({ culturas: culturasB.culturas, evolucoes: evolucoesB.evolucoes })
    .filter(a => internado.has(a.prontuario));
  for (const a of achados) {
    a._int = internacoesPorPront.get(a.prontuario) || [];
    a._epi = inicioDoEpisodio(a.data, a._int, hoje);
    a._key = chaveCasoNotif(a.prontuario, a.agravo, a._epi);
    a._caso = casosIdx.get(a._key) || null;
    a._sinan = situacaoNoSinan(a, pacPorPront.get(a.prontuario), a._int, indiceSinan, hoje, config.renotificacao);
    a._notificadoSinan = !!a._sinan;
  }
  const iaNotif = await analisesIANotificaveis();
  for (const a of achados) a._ia = iaNotif.get(a._key) || null;
  const st = a => a._caso ? statusDe(a._caso) : '';

  const aNotificar = achados.filter(a => !a._notificadoSinan && (st(a) === '' || st(a) === 'suspeita'));
  const jaNotificados = achados.filter(a => a._notificadoSinan || st(a) === 'digitado').length;
  const isolamentoIndicado = achados.filter(a => a.precaucao && !precaucaoAtiva.has(a.prontuario) && st(a) !== 'descartado' && st(a) !== 'excluido');
  const paraDigitar = casos.filter(c => statusDe(c) === 'a_digitar');
  const encerrados = casos.filter(c => ['descartado', 'excluido'].includes(statusDe(c)));

  const ordemPrazo = a => (a.prazo === 'imediata' ? 0 : 1);
  const ordemAgora = a => (agoraInternado.has(a.prontuario) ? 0 : 1);
  const ordemIA = a => IA_NOTIF_ORDEM[(a._ia && a._ia.conclusao) || ''];
  aNotificar.sort((x, y) => ordemAgora(x) - ordemAgora(y) || ordemIA(x) - ordemIA(y) || ordemPrazo(x) - ordemPrazo(y) || String(y.data).localeCompare(String(x.data)));

  const temSinan = (sinanB.notificacoes || []).length > 0;
  const fonteRotulo = a => a.fonte === 'cultura' ? 'cultura' : (a.fonte === 'evolucao_forte' ? 'evolução (nomeada)' : 'evolução (sugestiva)');
  const rotuloPaciente = pront => {
    const nome = nomePorPront.get(pront); const loc = internado.get(pront) || {};
    return `${loc.agora ? '🛏 ' : ''}Prontuário ${pront}${nome ? ' — ' + nome : ''}${loc.setor ? ' · ' + loc.setor : ''}${loc.leito ? ' leito ' + loc.leito : ''}${loc.agora ? '' : ' · sem passagem aberta hoje'}`;
  };

  /* Cria/atualiza o caso da suspeita e grava. mutador recebe o registro. */
  const salvarCaso = async (a, mutador, decisaoCorpus) => {
    try {
      let idCaso = '';
      await comTrava(['sinan'], async () => {
        const b = await lerBanco('sinan').catch(() => ({})); b.casos = b.casos || [];
        const idx = indexarCasosNotif(b.casos);
        let c = idx.get(a._key);
        if (!c) {
          const gerar = proximoID(b.casos, 'ID_Caso', 'CSN');
          c = { ID_Caso: gerar(), Prontuario: a.prontuario, Agravo: a.agravo, CID: a.cid, Prazo: a.prazo,
            EpisodioInicio: a._epi, Fonte: a.fonte, DataSinal: a.data, Status: 'suspeita', Observacoes: '',
            CriadoPor: app.usuario, CriadoEm: agoraCurto() };
          b.casos.push(c);
        }
        mutador(c);
        c.AtualizadoPor = app.usuario; c.AtualizadoEm = agoraCurto();
        idCaso = c.ID_Caso;
        await gravarBanco('sinan', b);
      });
      /* Corpus: só quando o sinal veio de EVOLUÇÃO e houve decisão (notificar / não é de notificação). */
      if (decisaoCorpus && /^evolucao/.test(String(a.fonte || '')) && a.textoCompleto) {
        await registrarCorpusSinal({ Tipo: 'notificavel', Decisao: decisaoCorpus, Sinais: a.agravo, Trecho: a.detalhe,
          TextoEvolucao: a.textoCompleto, ID_Caso: idCaso, Prontuario: a.prontuario, DataEvolucao: a.data, Setor: (internado.get(a.prontuario) || {}).setor || '' });
      }
      await montarNotificaveis(container);
    } catch (e) { alert('Não foi possível salvar: ' + e.message); }
  };

  /* Impressão para digitação no SINAN: uma folha com os casos "a_digitar", guardada em fichas/. */
  const imprimirParaSinan = async () => {
    if (!paraDigitar.length) return;
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const br = d => String(d || '').slice(0, 10).split('-').reverse().join('/');
    const linhas = paraDigitar.map(c => {
      const pront = normalizarProntuario(c.Prontuario); const loc = internado.get(pront) || {};
      return `<tr><td>${esc(pront)}</td><td>${esc(nomePorPront.get(pront) || '')}</td><td><strong>${esc(c.Agravo)}</strong>${c.CID ? ' · ' + esc(c.CID) : ''}</td>`
        + `<td>${esc(c.Prazo)}</td><td>${esc(br(c.DataSinal))}</td><td>${esc(loc.setor || '')}</td><td>${esc(br(c.NotificarEm))} · ${esc(c.NotificarPor)}</td>`
        + `<td class="obs">${esc(c.Observacoes || '')}</td></tr>`;
    }).join('');
    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Notificáveis para digitação no SINAN</title><style>
body{font-family:Arial,sans-serif;font-size:12px;margin:18px}h1{font-size:16px;margin:0 0 4px}p{margin:0 0 10px;color:#444}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:4px 6px;vertical-align:top;text-align:left}th{background:#eee}
td.obs{white-space:pre-wrap;font-size:11px}@media print{@page{size:landscape;margin:12mm}}</style></head><body>
<h1>Agravos de notificação compulsória — para digitação no SINAN</h1>
<p>Gerado por ${esc(app.usuario)} em ${esc(agoraCurto())} · ${paraDigitar.length} caso(s). Depois de digitar, importe o NINDINET: os casos saem da lista sozinhos.</p>
<table><thead><tr><th>Prontuário</th><th>Paciente</th><th>Agravo</th><th>Prazo</th><th>Data do sinal</th><th>Setor</th><th>Decisão</th><th>Observações</th></tr></thead><tbody>${linhas}</tbody></table>
<p style="margin-top:18px">Digitado no SINAN em ____/____/______ por ____________________________</p></body></html>`;
    try {
      const nomeArquivo = `${agoraCurto().replace(/[: ]/g, '-')}_notificaveis-sinan.html`;
      const dir = await pasta.subpasta('fichas');
      const fh = await dir.getFileHandle(nomeArquivo, { create: true });
      const w = await fh.createWritable(); await w.write(datasParaBR(html)); await w.close();
    } catch (e) { /* sem pasta (ex.: teste) segue só com a impressão */ }
    const janela = window.open('', '_blank');
    if (!janela) { alert('O navegador bloqueou a janela de impressão — libere pop-ups.'); return; }
    janela.document.write(datasParaBR(html)); janela.document.close(); janela.focus(); janela.print();
  };
  /* Mutação de um caso JÁ existente (listas de digitação/encerrados), por ID. */
  const mudarCasoPorId = async (idCaso, mutador) => {
    try {
      await comTrava(['sinan'], async () => {
        const b = await lerBanco('sinan'); b.casos = b.casos || [];
        const c = b.casos.find(x => x.ID_Caso === idCaso);
        if (c) { mutador(c); c.AtualizadoPor = app.usuario; c.AtualizadoEm = agoraCurto(); await gravarBanco('sinan', b); }
      });
      await montarNotificaveis(container);
    } catch (e) { alert('Não foi possível salvar: ' + e.message); }
  };

  const cartaoSuspeita = a => {
    const campoObs = el('textarea', { rows: '2', placeholder: 'Ex.: coletado exame X, aguarda resultado…', style: 'width:100%;margin:.3em 0' });
    const logAtual = a._caso && String(a._caso.Observacoes || '').trim();
    return el('div', { class: 'cartao-detalhe' },
      el('p', {}, el('strong', {}, a.agravo),
        a.prazo === 'imediata' ? el('span', { class: 'selo-mdr', style: 'margin-left:.5em' }, 'notificação imediata') : null,
        a.cid ? el('span', { class: 'texto-suave' }, '  ' + a.cid) : null),
      el('p', { class: 'texto-suave' }, rotuloPaciente(a.prontuario)),
      el('p', { class: 'texto-suave' }, `Sinal: ${fonteRotulo(a)}${a.data ? ' · ' + a.data : ''}${a.detalhe ? ' · ' + a.detalhe : ''}`),
      blocoIANotif(a._ia),
      a.textoCompleto ? el('details', {}, el('summary', {}, 'Ver evolução completa'),
        el('p', { class: 'texto-suave', style: 'white-space:pre-wrap' }, a.textoCompleto)) : null,
      a.precaucao ? el('p', {}, '🛡 ', el('strong', {}, PRECAUCAO_ROTULO[a.precaucao] || a.precaucao), ' indicada') : null,
      logAtual ? el('details', { open: '' }, el('summary', {}, 'Observações'),
        el('p', { class: 'texto-suave', style: 'white-space:pre-wrap' }, logAtual)) : null,
      campoObs,
      el('div', { class: 'linha-botoes' },
        el('button', { class: 'botao-primario', onclick: () => salvarCaso(a, c => { c.Status = 'a_digitar'; c.NotificarPor = app.usuario; c.NotificarEm = hojeISO(); }, 'notificar') }, 'Notificar'),
        ' ',
        el('button', { onclick: () => { const t = String(campoObs.value || '').trim(); if (!t) { campoObs.focus(); return; } return salvarCaso(a, c => { c.Observacoes = anexarObservacao(c.Observacoes, t, app.usuario, agoraCurto()); }); } }, 'Incluir observação'),
        ' ',
        el('button', { onclick: () => salvarCaso(a, c => { c.Status = 'descartado'; c.DescartadoPor = app.usuario; c.DescartadoEm = hojeISO(); }, 'descartado') }, 'Não é de notificação'),
        ' ',
        el('button', { onclick: () => abrirPaciente(a.prontuario) }, 'Abrir ficha')));
  };

  const cartaoIsolamento = a => el('div', { class: 'cartao-detalhe' },
    el('p', {}, el('strong', {}, a.agravo), a.cid ? el('span', { class: 'texto-suave' }, '  ' + a.cid) : null),
    el('p', { class: 'texto-suave' }, rotuloPaciente(a.prontuario)),
    el('p', {}, '🛡 ', el('strong', {}, PRECAUCAO_ROTULO[a.precaucao] || a.precaucao), ' indicada'),
    el('div', { class: 'linha-botoes' },
      el('button', { onclick: () => navegar('isolamentos') }, 'Abrir Isolamentos'), ' ',
      el('button', { onclick: () => abrirPaciente(a.prontuario) }, 'Abrir ficha')));

  const linhaDigitacao = c => el('div', { class: 'cartao-detalhe' },
    el('p', {}, el('strong', {}, c.Agravo),
      normalizarTexto(c.Prazo) === 'imediata' ? el('span', { class: 'selo-mdr', style: 'margin-left:.5em' }, 'imediata') : null,
      c.CID ? el('span', { class: 'texto-suave' }, '  ' + c.CID) : null),
    el('p', { class: 'texto-suave' }, rotuloPaciente(normalizarProntuario(c.Prontuario)) + (c.NotificarEm ? ' · a notificar desde ' + c.NotificarEm : '')),
    String(c.Observacoes || '').trim() ? el('details', {}, el('summary', {}, 'Observações'), el('p', { class: 'texto-suave', style: 'white-space:pre-wrap' }, c.Observacoes)) : null,
    el('div', { class: 'linha-botoes' },
      el('button', { onclick: () => abrirPaciente(normalizarProntuario(c.Prontuario)) }, 'Abrir ficha'), ' ',
      el('button', { onclick: () => mudarCasoPorId(c.ID_Caso, x => { x.Status = 'excluido'; x.ExcluidoPor = app.usuario; x.ExcluidoEm = hojeISO(); }) }, 'Excluir manualmente')));

  const linhaEncerrado = c => el('div', { class: 'cartao-detalhe' },
    el('p', {}, el('strong', {}, c.Agravo), el('span', { class: 'texto-suave' }, '  ' + (statusDe(c) === 'descartado' ? 'não é de notificação' : 'excluído da digitação')),
      ' · ', el('span', { class: 'texto-suave' }, rotuloPaciente(normalizarProntuario(c.Prontuario)))),
    el('div', { class: 'linha-botoes' },
      el('button', { onclick: () => mudarCasoPorId(c.ID_Caso, x => { x.Status = 'suspeita'; }) }, 'Reabrir')));

  container.replaceChildren(
    el('h1', {}, 'Notificáveis'),
    el('p', { class: 'texto-suave' }, 'O aplicativo COMPLEMENTA o Tasy e o SINAN: aponta internados que parecem ter agravo de '
      + 'notificação compulsória e cruza com o que já foi notificado. Não é diagnóstico nem substitui a notificação — '
      + 'a CCIH decide, notifica no SINAN e registra aqui o que foi feito.'),
    el('div', { class: 'grade-cartoes' },
      el('div', { class: 'cartao' }, el('div', { class: 'numero-grande' }, fmtInt(aNotificar.length)), el('div', {}, 'A avaliar')),
      el('div', { class: 'cartao' }, el('div', { class: 'numero-grande' }, fmtInt(paraDigitar.length)), el('div', {}, 'Para digitação')),
      el('div', { class: 'cartao' }, el('div', { class: 'numero-grande' }, fmtInt(isolamentoIndicado.length)), el('div', {}, 'Isolamento indicado')),
      el('div', { class: 'cartao' }, el('div', { class: 'numero-grande' }, fmtInt(jaNotificados)), el('div', {}, 'Já notificados ✓'))),
    !temSinan ? el('p', { class: 'aviso' }, '⚠ Nenhuma notificação do SINAN importada ainda — importe o NINDINET (.dbf) na aba Importar '
      + 'para o app saber o que já foi notificado e tirar os digitados da lista.') : '',

    el('h2', {}, `A avaliar (${fmtInt(aNotificar.length)})`),
    el('p', { class: 'texto-suave' }, 'Para cada suspeita: Notificar (vai para a digitação), Incluir observação (registra ação) ou "Não é de notificação".'),
    (() => {
      /* a IA descartou (vacina, rastreio, antecedente, negado): recolhido, mas à vista para conferir */
      const naoCaso = aNotificar.filter(a => a._ia && a._ia.conclusao === 'nao_e_caso'), resto = aNotificar.filter(a => !naoCaso.includes(a));
      const contaIA = k => aNotificar.filter(a => a._ia && a._ia.conclusao === k).length;
      return el('div', {},
        aNotificar.some(a => a._ia) ? el('p', {}, `🤖 Análise da IA: ${contaIA('provavel')} provável(is), ${contaIA('possivel')} possível(is), ${contaIA('contato')} contato(s), ${naoCaso.length} não é caso, ${aNotificar.filter(a => !a._ia).length} sem análise.`) : null,
        resto.length ? el('div', {}, resto.map(cartaoSuspeita)) : el('p', { class: 'texto-suave' }, 'Nenhum internado com sinal de agravo notificável a avaliar.'),
        naoCaso.length ? el('details', {}, el('summary', {}, `${naoCaso.length} sinal(is) que a IA julgou "não é caso" — conferir e marcar "Não é de notificação"`),
          el('div', {}, naoCaso.map(cartaoSuspeita))) : null);
    })(),

    el('h2', {}, `Para digitação no SINAN (${fmtInt(paraDigitar.length)})`),
    el('p', { class: 'texto-suave' }, 'Lista separada das IH. Ao importar o NINDINET, os que já foram notificados saem daqui sozinhos.'),
    paraDigitar.length ? el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-primario', onclick: imprimirParaSinan }, 'Imprimir lista para o SINAN')) : null,
    paraDigitar.length ? el('div', {}, paraDigitar.map(linhaDigitacao))
      : el('p', { class: 'texto-suave' }, 'Nada aguardando digitação.'),

    el('h2', {}, `Isolamento indicado (${fmtInt(isolamentoIndicado.length)})`),
    isolamentoIndicado.length ? el('div', {}, isolamentoIndicado.map(cartaoIsolamento))
      : el('p', { class: 'texto-suave' }, 'Nenhum internado com agravo transmissível sem precaução ativa.'),

    encerrados.length ? el('details', { style: 'margin-top:1em' },
      el('summary', {}, `Descartados / excluídos (${fmtInt(encerrados.length)}) — reversível`),
      el('div', {}, encerrados.map(linhaEncerrado))) : null,

    el('p', { class: 'texto-suave', style: 'margin-top:1.5em' }, 'A lista de agravos segue a LNC (Portaria GM/MS 420/2022) — semente para a CCIH validar. '
      + 'Detecção determinística: microrganismo em cultura ou doença nomeada na evolução (negações e vacina tratadas).')
  );
}
