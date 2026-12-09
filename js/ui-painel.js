/* Aba Painel — panorama (09/12/2026). Quatro cartões com prazo e o mapa do hospital por zonas
   (núcleo em painel.js). O painel anterior (listas de surtos e multirresistentes, rotina da
   equipe, gráficos) continua inteiro em "Mais detalhes", montado só quando aberto. */

async function montarPainelNovo(conteudo) {
  const nomes = ['culturas', 'pacientes', 'denominadores', 'isolamentos', 'iras', 'antibioticos', 'surtos', 'evolucoes', 'sinan', 'cargas'];
  const B = {};
  try {
    const lidos = await Promise.all(nomes.map(n => lerBanco(n).catch(() => ({}))));
    nomes.forEach((n, i) => { B[n] = lidos[i] || {}; });
  } catch (e) { conteudo.append(el('div', { class: 'cartao aviso-erro' }, 'Erro ao ler o banco: ' + e.message)); return; }

  const hoje = hojeISO();
  const agora = Date.now();
  const culturas = B.culturas.culturas || [];
  const pacientes = B.pacientes.pacientes || [];
  const idf = identidadePorNome(pacientes);
  const nomePorPront = new Map(pacientes.map(p => [normalizarProntuario(p.Prontuario), p.Nome]));
  const nomeDe = pr => nomePorPront.get(normalizarProntuario(pr)) || pr;
  const internados = internadosAgora({ pacientes: B.pacientes, denominadores: B.denominadores });
  const mapaInt = mapaInternadosAgora({ pacientes: B.pacientes, denominadores: B.denominadores }, idf);

  /* ---- 1. Surtos sem investigação aberta ---- */
  const nomeNorm = new Map(pacientes.map(p => [normalizarProntuario(p.Prontuario), normalizarTexto(p.Nome)]));
  const investigacoes = B.surtos.investigacoes || [];
  const todosSurtos = detectarSurtos(culturas, { sensibilidade: B.culturas.sensibilidade || [], cirurgias: [],
    identidadeDe: pr => nomeNorm.get(pr) || pr, investigacoes, germesSoComResistencia: config.rotina.germesSoComResistencia });
  const surtosAbertos = todosSurtos.filter(s => !investigacoes.find(i => mesmaSuspeita(s, i)) && !ehSurtoAntigo(s, hoje));
  const cSurto = resumoCartao(surtosAbertos.map(s => ({ inicio: s.Fim, setor: s.Setor, internado: true,
    rotulo: `${s.Microrganismo}${s.Mecanismo ? ' ' + s.Mecanismo.toLowerCase() : ''} · ${s.Setor}` })), PAINEL_PRAZOS.surto.horas, agora);

  /* ---- 2. Multirresistente sem decisão de isolamento ---- */
  const culPorId = new Map(culturas.map(c => [c.ID_Cultura, c]));
  const pendIso = marcarInternados(agruparPendenciasIsolamento(pendenciasIsolamento(culturas, B.culturas.sensibilidade || [],
    B.isolamentos.precaucoes || [], B.isolamentos.decisoes || [], hoje, null, config.rotina.mdrMonitorados), idf), mapaInt, idf);
  const cMdr = resumoCartao(pendIso.map(m => ({ inicio: (culPorId.get(m.ID_Cultura) || {}).CriadoEm || m.DataColeta,
    setor: m.Internado ? m.SetorAgora : '', internado: m.Internado })), PAINEL_PRAZOS.mdr.horas, agora);

  /* ---- 3. Alertas de antibiótico ainda não vistos ---- */
  const avaliacoes = (B.antibioticos.avaliacoes || []);
  const alertasAtb = alertasDeAntibioticos({ antibioticos: B.antibioticos, culturas: B.culturas }, hoje)
    .map(a => ({ a, inicio: inicioDoAlertaATB(a, typeof DIAS_CURSO_PROLONGADO !== 'undefined' ? DIAS_CURSO_PROLONGADO : 10) }))
    .filter(x => !alertaATBVisto(x.a, avaliacoes, x.inicio));
  const cAtb = resumoCartao(alertasAtb.map(x => {
    const ag = internadoAgoraDe(mapaInt, x.a.curso.Prontuario, (x.a.curso.ultima || {}).Atendimento, idf);
    return { inicio: x.inicio, setor: ag ? ag.setor : '', internado: !!ag, tipo: x.a.tipo };
  }), PAINEL_PRAZOS.atb.horas, agora);
  const atbPorTipo = cAtb.itens.reduce((o, i) => (o[i.tipo] = (o[i.tipo] || 0) + 1, o), {});

  /* ---- 4. Notificação imediata (internados, sem decisão, não notificado no SINAN) ---- */
  let cNotif = resumoCartao([], PAINEL_PRAZOS.notificacao.horas, agora);
  let agravosNotif = [];
  try {
    const casosNotif = (B.sinan.casos || []);
    const idx = indexarCasosNotif(casosNotif);
    const internacoesPorPront = new Map();
    for (const i of (B.pacientes.internacoes || [])) { const p = normalizarProntuario(i.Prontuario); if (!internacoesPorPront.has(p)) internacoesPorPront.set(p, []); internacoesPorPront.get(p).push(i); }
    const notifPorPront = new Map();
    for (const n of (B.sinan.notificacoes || [])) { const p = normalizarProntuario(n.Prontuario); if (!p) continue; if (!notifPorPront.has(p)) notifPorPront.set(p, []); notifPorPront.get(p).push(n); }
    const achados = detectarNotificaveis({ culturas, evolucoes: (B.evolucoes.evolucoes || []) })
      .filter(a => a.prazo === 'imediata' && internadoAgoraDe(mapaInt, a.prontuario, '', idf))
      .filter(a => {
        const ints = internacoesPorPront.get(a.prontuario) || [];
        const caso = idx.get(chaveCasoNotif(a.prontuario, a.agravo, inicioDoEpisodio(a.data, ints, hoje)));
        const st = caso ? String(caso.Status || '').trim().toLowerCase() : '';
        return (!st || st === 'suspeita') && !episodioJaNotificado(a, ints, notifPorPront.get(a.prontuario) || [], hoje);
      });
    agravosNotif = [...new Set(achados.map(a => a.agravo))];
    cNotif = resumoCartao(achados.map(a => ({ inicio: String(a.data || '').slice(0, 10), setor: (internadoAgoraDe(mapaInt, a.prontuario, '', idf) || {}).setor || '', internado: true })),
      PAINEL_PRAZOS.notificacao.horas, agora);
  } catch (e) { /* sem o módulo de notificáveis: cartão vazio */ }

  /* ---- cabeçalho: de quando são os dados ---- */
  let linhaDados = null;
  try {
    const sit = situacaoDasCargas((B.cargas.cargas || []), hoje).filter(s => s.frequencia === 'diaria');
    const faltam = sit.filter(s => s.status !== 'feita').map(s => s.rotulo.split(' — ')[0].split(' (')[0].toLowerCase());
    const ultima = sit.map(s => s.ultima).filter(Boolean).sort().pop();
    linhaDados = el('div', { class: 'pn-dados' }, el('span', { class: 'pn-ponto ' + (faltam.length ? 'pn-ponto-ambar' : 'pn-ponto-verde') }),
      (ultima ? `Última carga em ${ultima.split('-').reverse().join('/')}` : 'Sem cargas registradas')
      + (faltam.length ? ` · faltam hoje: ${faltam.slice(0, 4).join(', ')}${faltam.length > 4 ? '…' : ''}` : ' · cargas do dia em dia'));
  } catch (e) { /* sem cargas */ }

  const horasTexto = h => h >= 48 ? `${Math.round(h / 24)} dias` : `${h} h`;
  const cartao = (cls, nome, prazo, r, frase, detalhe, acao) => {
    const largura = n => r.total ? (n / r.total * 100).toFixed(1) + '%' : '0';
    return el('a', { class: 'pn-cartao pn-' + (r.total ? r.estado : 'ok'), href: '#', onclick: e => { e.preventDefault(); acao(); } },
      el('div', { class: 'pn-cab' }, el('span', { class: 'pn-nome' }, nome), el('span', { class: 'pn-prazo' }, prazo)),
      r.total
        ? el('div', { class: 'pn-grande' }, el('b', {}, fmtInt(r.vencidos || r.vencem || r.total)), el('span', {}, frase(r)))
        : el('div', { class: 'pn-grande' }, el('b', {}, '✓'), el('span', {}, 'nada pendente')),
      el('div', { class: 'pn-barra' }, el('i', { class: 'v', style: `width:${largura(r.vencidos)}` }),
        el('i', { class: 'a', style: `width:${largura(r.vencem)}` }), el('i', { class: 'o', style: `width:${largura(r.noPrazo)}` })),
      el('div', { class: 'pn-detalhe' }, r.total ? detalhe(r) : 'Tudo dentro do prazo.'),
      el('span', { class: 'pn-acao' }, cls));
  };

  const cartoes = el('section', { class: 'pn-cartoes' },
    cartao('Abrir a aba Surtos', 'Surtos', PAINEL_PRAZOS.surto.rotulo, cSurto,
      r => r.vencidos ? `suspeita(s) sem investigação aberta, fora do prazo` : `suspeita(s) nova(s) hoje para investigar`,
      r => `${[...r.setores].slice(0, 3).join(' · ')}. ${r.itens.map(i => i.rotulo.split(' · ')[0]).filter((v, i, a) => a.indexOf(v) === i).slice(0, 2).join('; ')}.`,
      () => navegar('surtos')),
    cartao('Ir para Isolamentos', 'Multirresistentes', PAINEL_PRAZOS.mdr.rotulo, cMdr,
      r => r.vencidos ? `de ${fmtInt(r.total)} cultura(s) sem decisão de isolamento, fora do prazo` : `cultura(s) sem decisão de isolamento`,
      r => `${fmtInt(r.internados)} paciente(s) ainda internado(s)${r.setores.size ? ' (' + [...r.setores].slice(0, 2).join(', ') + ')' : ''}. A mais antiga espera há ${horasTexto(r.maisAntigoHoras)}.`,
      () => navegar('isolamentos')),
    cartao('Abrir a fila de avaliação', 'Antibióticos', PAINEL_PRAZOS.atb.rotulo, cAtb,
      r => r.vencidos ? `de ${fmtInt(r.total)} alerta(s) sem avaliação, fora do prazo` : `alerta(s) sem avaliação`,
      r => [atbPorTipo.resistencia ? `${atbPorTipo.resistencia} germe(s) resistente(s) ao antibiótico em uso` : '',
        atbPorTipo.dose ? `${atbPorTipo.dose} dose(s) acima do teto` : '',
        atbPorTipo.duracao ? `${atbPorTipo.duracao} curso(s) com 10 dias ou mais` : ''].filter(Boolean).join(' · ')
        + `. ${fmtInt(r.internados)} são de pacientes internados agora.`,
      () => navegar('antibioticos')),
    cartao('Ir para Notificáveis', 'Notificação imediata', PAINEL_PRAZOS.notificacao.rotulo, cNotif,
      r => r.vencidos ? `suspeita(s) em internados sem decisão, fora do prazo` : `suspeita(s) em internados para decidir`,
      () => agravosNotif.slice(0, 3).join(', ') + '.',
      () => navegar('notificaveis')));

  /* ---- mapa ---- */
  const isoladosPorPront = new Map((B.isolamentos.precaucoes || []).filter(p => !String(p.DataFim || '').trim())
    .map(p => [normalizarProntuario(p.Prontuario), String(p.TipoPrecaucao || 'precaução').trim()]));
  const mdrProntuarios = new Set(detectarMultirresistentes(culturas, B.culturas.sensibilidade || [], hoje, PAINEL_JANELA_DIAS, config.rotina.mdrMonitorados)
    .map(m => normalizarProntuario(m.Prontuario)));
  const d30 = (() => { const d = new Date(); d.setDate(d.getDate() - PAINEL_JANELA_DIAS); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const casosIras = B.iras.casos || [];
  const irasRecentes = (typeof casosQueValem === 'function' ? casosQueValem(casosIras) : casosIras.filter(k => /confirmado|digitado/.test(k.StatusInvestigacao)))
    .filter(k => String(k.DataInfeccao || '') >= d30);
  const suspeitas = casosIras.filter(k => normalizarTexto(k.StatusInvestigacao) === 'eminvestigacao');
  /* do cartão de antibióticos só a RESISTÊNCIA ao que está correndo marca o setor — curso longo
     marcava metade das unidades e a borda vermelha perdia o sentido */
  const setoresMarcados = new Set([...cSurto.setores, ...cMdr.setores,
    ...cAtb.itens.filter(i => i.estado === 'vencido' && i.tipo === 'resistencia').map(i => i.setor), ...cNotif.setores].filter(Boolean));
  const zonas = mapaDoHospital({ internados, isoladosPorPront, mdrProntuarios, irasRecentes, suspeitas, setoresMarcados });
  const apoio = controlesDeApoio(culturas, hoje, PAINEL_JANELA_DIAS);

  const detalheBloco = el('div', {});
  const chips = b => [
    b.isolados ? el('span', { class: 'pn-chip pn-c-iso' }, `${b.isolados} isolado${b.isolados > 1 ? 's' : ''}`) : null,
    b.mdr ? el('span', { class: 'pn-chip pn-c-mr' }, `${b.mdr} MR`) : null,
    b.iras ? el('span', { class: 'pn-chip pn-c-iras' }, `${b.iras} IRAS`) : null,
    b.suspeitas ? el('span', { class: 'pn-chip pn-c-sus' }, `${b.suspeitas} suspeita${b.suspeitas > 1 ? 's' : ''}`) : null];
  let blocoAberto = null;
  const abrirBloco = (b, no) => {
    if (blocoAberto === b.chave) { blocoAberto = null; detalheBloco.replaceChildren(); no.classList.remove('pn-aberto'); return; }
    document.querySelectorAll('.pn-setor.pn-aberto').forEach(x => x.classList.remove('pn-aberto'));
    no.classList.add('pn-aberto');
    blocoAberto = b.chave;
    detalheBloco.replaceChildren(el('div', { class: 'pn-gaveta' },
      el('div', { class: 'pn-gaveta-cab' }, el('b', {}, `${b.nome}${b.sub ? ' · ' + b.sub : ''}`), ` — ${fmtInt(b.internados)} internado(s) agora`,
        /\buti\b|cti/i.test([...b.setores].join(' ')) ? el('button', { class: 'botao-link', onclick: () => navegar('uti') }, 'abrir o leito a leito da UTI →') : null),
      b.pacientes.length ? el('div', { class: 'pn-lista' }, b.pacientes.map(p => el('div', { class: 'pn-paciente linha-clicavel', onclick: () => abrirPaciente(p.prontuario) },
        el('span', { class: 'pn-leito' }, p.leito || '—'), el('span', { class: 'pn-pnome' }, nomeDe(p.prontuario)),
        p.isolamento ? el('span', { class: 'pn-chip pn-c-iso' }, p.isolamento) : null,
        p.mdr ? el('span', { class: 'pn-chip pn-c-mr' }, 'MR') : null)))
        : el('p', { class: 'texto-suave' }, 'Nenhum internado agora neste bloco (as suspeitas são do setor onde o caso foi aberto).')));
    detalheBloco.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const mapa = el('section', { class: 'pn-mapa' },
    zonas.map(z => el('div', { class: 'pn-zona pn-z-' + z.id },
      el('h3', {}, z.rotulo, el('small', {}, `${fmtInt(z.internados)} internado(s)`)),
      el('div', { class: 'pn-setores' }, z.blocos.map(b => {
        const no = el('div', { class: 'pn-setor' + (b.marcado ? ' pn-marcado' : '') + (!b.isolados && !b.mdr && !b.iras && !b.suspeitas ? ' pn-calmo' : ''),
          title: [...b.setores].join(' · ') });
        no.addEventListener('click', () => abrirBloco(b, no));
        no.append(el('div', { class: 'pn-sn' }, b.nome, b.sub ? el('small', {}, b.sub) : null),
          el('div', { class: 'pn-pac' }, fmtInt(b.internados), el('small', {}, ' internados')),
          el('div', { class: 'pn-chips' }, chips(b)));
        return no;
      })))),
    el('div', { class: 'pn-zona pn-z-apoio' },
      el('h3', {}, 'Áreas de apoio', el('small', {}, 'controles microbiológicos dos últimos 30 dias')),
      el('div', { class: 'pn-apoio-linha' }, apoio.map(g => el('div', { class: 'pn-apoio' + (g.positivos.length ? ' pn-apoio-atencao' : '') },
        el('b', {}, g.rotulo),
        g.total ? `${fmtInt(g.total)} controle(s)` + (g.positivos.length ? ` · ${g.positivos.length} com crescimento: ${g.positivos.slice(0, 2).map(p => `${p.micro} em ${p.data.split('-').reverse().join('/')}`).join('; ')}` : ' · todos sem crescimento')
          : 'Nenhum controle registrado no período')))));

  const legenda = el('div', { class: 'pn-legenda' },
    el('span', {}, el('i', { class: 'pn-chip pn-c-iso' }, ' '), 'isolados'),
    el('span', {}, el('i', { class: 'pn-chip pn-c-mr' }, ' '), 'multirresistente em 30 dias'),
    el('span', {}, el('i', { class: 'pn-chip pn-c-iras' }, ' '), 'IRAS em 30 dias'),
    el('span', {}, el('i', { class: 'pn-chip pn-c-sus' }, ' '), 'suspeitas de IRAS'),
    el('span', {}, el('i', { class: 'pn-marca-leg' }), 'item de um cartão acima'));

  const maisDetalhes = el('details', { class: 'pn-mais' }, el('summary', {}, 'Mais detalhes: listas de surtos e multirresistentes, suspeitas, rotina da equipe e gráficos'));
  let detalhesMontados = false;
  maisDetalhes.addEventListener('toggle', () => {
    if (!maisDetalhes.open || detalhesMontados) return;
    detalhesMontados = true;
    const area = el('div', {});
    maisDetalhes.append(area);
    montarPainel(area, { embutido: true });
  });

  conteudo.append(el('div', { class: 'pn' },
    el('div', { class: 'pn-topo' }, el('h1', {}, 'Painel de controle'), linhaDados),
    cartoes,
    el('div', { class: 'pn-mapa-cab' }, el('h2', {}, 'O hospital agora'), legenda),
    mapa, detalheBloco,
    el('p', { class: 'pn-rodape' }, 'Clique num setor para ver quem está nele. Indicadores dos últimos 30 dias: "MR" = paciente com multirresistente; IRAS confirmadas; suspeitas contadas pelo setor onde o caso foi aberto.'),
    maisDetalhes));
}
