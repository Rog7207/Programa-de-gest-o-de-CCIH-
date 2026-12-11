/* Aba Setores (10/12/2026, protótipo no ramo de teste) — a visita da CCIH a um setor: o que olhar
   agora, leito a leito, e as IRAS do período para conversar com a equipe. Os cálculos do "agora"
   são os mesmos do Painel (calcularBasePainel/calcularMapaPainel, ui-painel.js); o período e as
   frases vêm de setor.js. O setor escolhido fica lembrado no navegador. */

async function montarSetores(conteudo) {
  const nomes = ['culturas', 'pacientes', 'denominadores', 'isolamentos', 'iras', 'antibioticos', 'surtos', 'sinan', 'cargas'];
  const B = {};
  try {
    const lidos = await Promise.all(nomes.map(n => lerBanco(n).catch(() => ({}))));
    nomes.forEach((n, i) => { B[n] = lidos[i] || {}; });
  } catch (e) { conteudo.append(el('div', { class: 'cartao aviso-erro' }, 'Erro ao ler o banco: ' + e.message)); return; }

  const base = calcularBasePainel(B);
  const mapa = calcularMapaPainel(B, base);
  const { hoje, nomeDe, cAtb, surtosAbertos } = base;
  const { cursosAtivos, semCobertura, semIsolamento, suspeitas, prescricoesEmDia, ultimaPrescricao } = mapa;
  const chaveDe = setor => { const b = blocoDoSetor(setor); return b ? b.chave : ''; };
  const culturaPorId = new Map((B.culturas.culturas || []).map(c => [c.ID_Cultura, c]));
  const casosValidos = typeof casosQueValem === 'function' ? casosQueValem(B.iras.casos || []) : (B.iras.casos || []);
  let colon = null;
  try { colon = painelColonizacao(B, hoje); } catch (e) { colon = null; }
  const mdrLongo = detectarMultirresistentes(B.culturas.culturas || [], B.culturas.sensibilidade || [], hoje, 400, config.rotina.mdrMonitorados);

  /* setores para escolher: os blocos do mapa (com internados agora) + os que só têm IRAS no ano */
  const blocos = new Map();
  for (const z of mapa.zonas) for (const b of z.blocos) blocos.set(b.chave, { ...b, zonaRotulo: z.rotulo });
  for (const k of casosValidos) {
    if (String(k.DataInfeccao || '') < _somaDiasSetor(hoje, -365)) continue;
    const b = blocoDoSetor(k.Setor);
    if (b && !blocos.has(b.chave)) blocos.set(b.chave, { ...b, setores: new Set([k.Setor]), internados: 0, isolados: 0, mdr: 0, iras: 0, suspeitas: 0, nivel: '', motivos: [], pacientes: [],
      zonaRotulo: (PAINEL_ZONAS.find(z => z.id === b.zona) || {}).rotulo || '' });
  }
  const ordenados = [...blocos.values()].sort((a, b) => (a.zonaRotulo || '').localeCompare(b.zonaRotulo || '') || a.nome.localeCompare(b.nome, 'pt', { numeric: true }));
  if (!ordenados.length) { conteudo.append(el('div', { class: 'cartao' }, 'Nenhum setor com internados ou IRAS no banco.')); return; }

  let lembrado = '';
  try { lembrado = localStorage.getItem('ccih.setor') || ''; } catch (e) { /* sem armazenamento */ }
  const estado = { chave: blocos.has(lembrado) ? lembrado : (ordenados.find(b => /^CTI\b/i.test(b.chave)) || ordenados[0]).chave,
    inicio: _somaDiasSetor(hoje, -(SETOR_PERIODO_PADRAO_DIAS - 1)), fim: hoje };

  const selSetor = el('select', { class: 'st-sel' });
  let grupo = null, ultimoGrupo = '';
  for (const b of ordenados) {
    if (b.zonaRotulo !== ultimoGrupo) { grupo = el('optgroup', { label: b.zonaRotulo || 'Outros' }); selSetor.append(grupo); ultimoGrupo = b.zonaRotulo; }
    grupo.append(el('option', { value: b.chave, selected: b.chave === estado.chave ? '' : null }, `${b.nome}${b.sub ? ' · ' + b.sub : ''}${b.internados ? ` (${b.internados})` : ''}`));
  }
  const inIni = el('input', { type: 'date', value: estado.inicio }), inFim = el('input', { type: 'date', value: estado.fim });
  const atalhos = [['30 dias', 30], ['90 dias', 90], ['Mês passado', 'mes']].map(([r, v]) => el('button', { class: 'botao-link', onclick: () => {
    if (v === 'mes') { const d = new Date(hoje + 'T12:00:00Z'); const ini = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)); const fim = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0));
      inIni.value = ini.toISOString().slice(0, 10); inFim.value = fim.toISOString().slice(0, 10); }
    else { inIni.value = _somaDiasSetor(hoje, -(v - 1)); inFim.value = hoje; }
    desenhar();
  } }, r));
  const corpo = el('div', {});
  /* sinais de notificação dos internados (cultura conta direto; evolução só com a IA), uma vez por tela */
  let _dnc = null;
  const dncDoSetor = () => _dnc || (_dnc = Promise.all([evolucoesParaNotificacao(), analisesIANotificaveis()]).then(([ev, iaNotif]) => {
    const ints = new Map();
    for (const i of (B.pacientes.internacoes || [])) { const p = normalizarProntuario(i.Prontuario); if (!ints.has(p)) ints.set(p, []); ints.get(p).push(i); }
    const indiceSinan = indexarNotificacoesSinan(B.sinan.notificacoes || []);
    const pacPorPront = new Map((B.pacientes.pacientes || []).map(p => [normalizarProntuario(p.Prontuario), p]));
    const idx = indexarCasosNotif(B.sinan.casos || []);
    return detectarNotificaveis({ culturas: B.culturas.culturas || [], evolucoes: ev.evolucoes || [] }).filter(a => {
      const i = ints.get(a.prontuario) || [];
      const chave = chaveCasoNotif(a.prontuario, a.agravo, inicioDoEpisodio(a.data, i, hoje));
      const caso = idx.get(chave); const st = caso ? String(caso.Status || '').trim().toLowerCase() : '';
      a.ia = a.fonte === 'cultura' ? { conclusao: 'provavel', motivo: 'cultura' } : (iaNotif.get(chave) || null);
      return (!st || st === 'suspeita') && !situacaoNoSinan(a, pacPorPront.get(a.prontuario), i, indiceSinan, hoje, config.renotificacao);
    });
  }));

  function desenhar() {
    estado.chave = selSetor.value; estado.inicio = inIni.value || estado.inicio; estado.fim = inFim.value || estado.fim;
    try { localStorage.setItem('ccih.setor', estado.chave); } catch (e) { /* sem armazenamento */ }
    const b = blocos.get(estado.chave);
    const doBloco = setor => chaveDe(setor) === b.chave;
    const prontsAqui = new Set(b.pacientes.map(p => p.prontuario));

    /* ---- agora ---- */
    const atbPorPront = new Map();
    for (const c of cursosAtivos) { const pr = normalizarProntuario(c.Prontuario); if (!prontsAqui.has(pr)) continue; if (!atbPorPront.has(pr)) atbPorPront.set(pr, new Set()); atbPorPront.get(pr).add(c.Antibiotico); }
    const alertas = cAtb.itens.filter(i => i.setor && doBloco(i.setor));
    const alertasVencidos = alertas.filter(i => i.estado === 'vencido');
    const coberturaAqui = semCobertura.filter(x => doBloco(x.setor));
    const semIsoAqui = semIsolamento.filter(x => doBloco(x.setor));
    const suspAqui = suspeitas.filter(k => doBloco(k.Setor)).sort((x, y) => String(y.DataInfeccao).localeCompare(String(x.DataInfeccao)));
    const surtosAqui = surtosAbertos.filter(s => doBloco(s.Setor));
    const semSwabAqui = colon && colon.uti ? colon.uti.semSwab.filter(x => doBloco(x.setor)) : [];
    const ehUti = /criticos/.test(b.zona);
    const agora = { semIsolamento: semIsoAqui.length, semCobertura: coberturaAqui.length, alertasVencidos: alertasVencidos.length, surtos: surtosAqui.length, semSwab: semSwabAqui.length };

    /* ---- período ---- */
    const periodo = irasDoSetorNoPeriodo(casosValidos, b.chave, estado.inicio, estado.fim, culturaPorId);
    const ant = periodoAnteriorSetor(estado.inicio, estado.fim);
    const anterior = irasDoSetorNoPeriodo(casosValidos, b.chave, ant.inicio, ant.fim, culturaPorId);
    const mdrPeriodo = multirresistentesDoSetor(mdrLongo, b.chave, estado.inicio, estado.fim);
    const ultimaIras = casosValidos.filter(k => doBloco(k.Setor)).map(k => String(k.DataInfeccao || '').slice(0, 10)).filter(Boolean).sort().pop();
    const pontos = pontosParaConversar({ periodo, anterior, agora, mdrPeriodo });

    const br = iso => iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—';
    const numero = (rotulo, n, detalhe, nivel) => el('div', { class: 'st-num' + (nivel ? ' st-' + nivel : '') }, el('b', {}, fmtInt(n)), el('span', {}, rotulo), detalhe ? el('small', {}, detalhe) : null);
    const lista = (itens, f) => itens.length ? el('ul', { class: 'st-lista' }, itens.map(f)) : null;
    const li = (texto, pr) => el('li', { class: pr ? 'linha-clicavel' : '', onclick: pr ? () => abrirPaciente(pr) : null }, texto);
    const isolados = b.pacientes.filter(p => p.isolamento).length;
    /* notificação compulsória: precisa das evoluções (banco pesado) e da IA — chega depois */
    const caixaDNC = el('div', { class: 'cartao st-dnc' }, el('h4', {}, 'Doenças de notificação compulsória'), el('p', { class: 'texto-suave' }, 'Lendo as evoluções e a análise da IA…'));
    dncDoSetor().then(sinais => {
      const aqui = sinais.filter(a => prontsAqui.has(a.prontuario));
      const prov = aqui.filter(a => a.ia && a.ia.conclusao === 'provavel'), poss = aqui.filter(a => a.ia && a.ia.conclusao === 'possivel');
      const sem = aqui.filter(a => !a.ia).length;
      const linha = a => li(`${a.agravo}${a.ia && a.ia.agravoSugerido ? ' (IA sugere: ' + a.ia.agravoSugerido + ')' : ''} — ${a.fonte === 'cultura' ? 'cultura' : (a.ia ? a.ia.motivo : 'sem análise')} — ${nomeDe(a.prontuario)}`, a.prontuario);
      caixaDNC.replaceChildren(...[el('h4', {}, 'Doenças de notificação compulsória'),
        prov.length ? el('div', {}, el('p', { class: 'st-dnc-prov' }, `${prov.length} provável(is) — notificar`), lista(prov, linha)) : el('p', { class: 'texto-suave' }, 'Nenhuma provável.'),
        poss.length ? el('details', {}, el('summary', {}, `${poss.length} possível(is) para a CCIH conferir`), lista(poss, linha)) : null,
        sem ? el('p', { class: 'texto-suave' }, `${sem} sinal(is) ainda sem análise da IA.`) : null,
        el('button', { class: 'botao-link', onclick: () => navegar('notificaveis') }, 'abrir Notificáveis →')].filter(Boolean));
    }).catch(() => caixaDNC.replaceChildren(el('h4', {}, 'Doenças de notificação compulsória'), el('p', { class: 'texto-suave' }, 'Não foi possível ler as evoluções.')));

    corpo.replaceChildren(...[
      el('div', { class: 'st-cab st-cab-' + (b.nivel || 'calmo') },
        el('div', {}, el('h2', {}, b.nome, b.sub ? el('small', {}, ' · ' + b.sub) : null),
          el('p', { class: 'texto-suave' }, `${[...b.setores].join(' · ')} — última IRAS confirmada: ${br(ultimaIras)}`)),
        b.motivos.length ? el('ul', { class: 'pn-motivos st-motivos' }, b.motivos.map(m => el('li', { class: 'pn-motivo-' + m.nivel + (m.prontuario ? ' linha-clicavel' : ''),
          onclick: m.prontuario ? () => abrirPaciente(m.prontuario) : null }, m.texto + (m.n > 1 ? ` (×${m.n})` : ''))))
          : el('p', { class: 'st-calmo' }, 'Nenhum problema que pinte o setor agora.')),

      el('h3', { class: 'st-h' }, 'Agora'),
      el('div', { class: 'st-nums' },
        numero('internados', b.internados),
        numero('em isolamento', isolados, b.internados ? `${Math.round(isolados / b.internados * 100)}% do setor` : ''),
        numero('multirresistente sem isolamento', semIsoAqui.length, '', semIsoAqui.length ? 'vermelho' : ''),
        numero('em antibiótico', atbPorPront.size, alertas.length ? `${alertas.length} alerta(s) a avaliar · ${alertasVencidos.length} fora do prazo` : 'sem alerta aberto', alertasVencidos.length ? 'ambar' : ''),
        numero('bactéria sem cobertura', coberturaAqui.length, prescricoesEmDia ? '' : `regra pausada — prescrições até ${br(ultimaPrescricao)}`, coberturaAqui.length ? 'vermelho' : ''),
        numero('suspeitas de IRAS', suspAqui.length, 'em investigação, abertas neste setor', suspAqui.length ? 'ambar' : ''),
        numero('surto sem investigação', surtosAqui.length, '', surtosAqui.length ? 'vermelho' : ''),
        ehUti ? numero('> 9 dias sem swab', semSwabAqui.length, 'vigilância de colonização', semSwabAqui.length ? 'ambar' : '') : null),
      el('div', { class: 'st-duas' },
        suspAqui.length ? (() => {
          /* suspeita parada há mais de 30 dias é pendência antiga da segunda análise — recolhida */
          const corte = _somaDiasSetor(hoje, -30);
          const recentes = suspAqui.filter(k => String(k.DataInfeccao || '') >= corte), antigas = suspAqui.filter(k => String(k.DataInfeccao || '') < corte);
          const linha = k => li(`${br(k.DataInfeccao)} · ${k.Topografia || '(sem topografia)'} — ${nomeDe(k.Prontuario)}`, k.Prontuario);
          return el('div', { class: 'cartao' }, el('h4', {}, 'Suspeitas de IRAS em investigação'),
            recentes.length ? lista(recentes, linha) : el('p', { class: 'texto-suave' }, 'Nenhuma dos últimos 30 dias.'),
            antigas.length ? el('details', {}, el('summary', {}, `${antigas.length} parada(s) há mais de 30 dias — decidir na aba Infecções`), lista(antigas, linha)) : null);
        })() : null,
        surtosAqui.length ? el('div', { class: 'cartao' }, el('h4', {}, 'Suspeitas de surto'),
          lista(surtosAqui, s => li(`${s.Microrganismo}${s.Mecanismo ? ' · ' + s.Mecanismo : ''} — ${s.Pacientes} pacientes de ${br(s.Inicio)} a ${br(s.Fim)}`))) : null,
        alertas.length ? el('div', { class: 'cartao' }, el('h4', {}, 'Alertas de antibiótico'),
          lista(alertas, i => li(`${i.estado === 'vencido' ? '⚠ ' : ''}${i.droga} — ${({ resistencia: 'germe resistente', duracao: 'curso de 10 dias ou mais', dose: 'dose acima do teto' })[i.tipo] || i.tipo} — ${nomeDe(i.prontuario)}`, i.prontuario))) : null,
        semSwabAqui.length ? el('div', { class: 'cartao' }, el('h4', {}, 'UTI sem swab de vigilância'),
          lista(semSwabAqui, x => li(`leito ${x.leito || '—'} · ${x.dias} dias na UTI, último swab ${br(x.ultimoSwab)} — ${x.nome}`, x.prontuario))) : null),
      caixaDNC,

      el('h3', { class: 'st-h' }, 'Leito a leito'),
      b.pacientes.length ? el('div', { class: 'st-leitos' }, b.pacientes.slice().sort((p, q) => p.leito.localeCompare(q.leito, 'pt', { numeric: true })).map(p => {
        const atbs = [...(atbPorPront.get(p.prontuario) || [])];
        const susp = suspAqui.some(k => normalizarProntuario(k.Prontuario) === p.prontuario);
        const swab = semSwabAqui.some(x => normalizarProntuario(x.prontuario) === p.prontuario);
        const vermelho = semIsoAqui.some(x => x.prontuario === p.prontuario) || coberturaAqui.some(x => x.prontuario === p.prontuario);
        return el('div', { class: 'st-leito linha-clicavel' + (vermelho ? ' st-leito-vermelho' : ''), onclick: () => abrirPaciente(p.prontuario) },
          el('span', { class: 'pn-leito' }, p.leito || '—'),
          el('span', { class: 'st-pnome' }, nomeDe(p.prontuario)),
          el('span', { class: 'pn-chips' },
            p.isolamento ? el('span', { class: 'pn-chip pn-c-iso' }, p.isolamento) : null,
            p.mdr ? el('span', { class: 'pn-chip pn-c-mr' }, 'MR') : null,
            susp ? el('span', { class: 'pn-chip pn-c-sus' }, 'suspeita IRAS') : null,
            swab ? el('span', { class: 'pn-chip pn-c-sus' }, 'sem swab') : null,
            atbs.length ? el('span', { class: 'pn-chip st-c-atb' }, atbs.slice(0, 3).join(' + ') + (atbs.length > 3 ? '…' : '')) : null));
      })) : el('p', { class: 'texto-suave' }, 'Ninguém internado agora neste setor.'),

      el('h3', { class: 'st-h' }, `Período: ${br(estado.inicio)} a ${br(estado.fim)}`),
      el('div', { class: 'st-nums' },
        numero('IRAS confirmadas', periodo.total, `${anterior.total} no período anterior (${br(ant.inicio)}–${br(ant.fim)})`, periodo.total > anterior.total ? 'ambar' : ''),
        numero('associadas a dispositivo', periodo.comDispositivo),
        numero('pacientes com multirresistente', mdrPeriodo.length, 'colhido neste setor')),
      el('div', { class: 'st-duas' },
        el('div', { class: 'cartao' }, el('h4', {}, 'Por topografia'),
          periodo.porTopografia.length ? lista(periodo.porTopografia, x => el('li', {}, `${x.valor} — ${x.n}`)) : el('p', { class: 'texto-suave' }, 'Nenhuma IRAS confirmada no período.')),
        el('div', { class: 'cartao' }, el('h4', {}, 'Agentes'),
          periodo.porAgente.length ? lista(periodo.porAgente, x => el('li', {}, `${x.valor} — ${x.n}`)) : el('p', { class: 'texto-suave' }, 'Sem agente identificado.'))),
      periodo.casos.length ? el('div', { class: 'cartao' }, el('h4', {}, 'IRAS do período'),
        el('table', { class: 'tabela' }, el('thead', {}, el('tr', {}, ['Data', 'Paciente', 'Topografia', 'Agente', 'Dispositivo', 'Situação'].map(t => el('th', {}, t)))),
          el('tbody', {}, periodo.casos.map(k => el('tr', { class: 'linha-clicavel', onclick: () => abrirPaciente(k.Prontuario) },
            el('td', {}, br(k.DataInfeccao)), el('td', {}, nomeDe(k.Prontuario)), el('td', {}, k.Topografia || ''), el('td', {}, k._agente || '—'),
            el('td', {}, k.DispositivoAssociado || '—'), el('td', {}, k.StatusInvestigacao || '')))))) : null,
      mdrPeriodo.length ? el('div', { class: 'cartao' }, el('h4', {}, 'Multirresistentes colhidos no setor'),
        lista(mdrPeriodo, m => li(`${br(m.DataColeta)} · ${m.Microrganismo} (${m.Mecanismo}) — ${m.Material || 'cultura'} — ${nomeDe(m.Prontuario)}`, m.Prontuario))) : null,

      el('h3', { class: 'st-h' }, 'Pontos para conversar com a equipe'),
      pontos.length ? el('ol', { class: 'st-pontos' }, pontos.map(t => el('li', {}, t))) : el('p', { class: 'texto-suave' }, 'Nada a destacar no período — setor tranquilo.'),
      el('p', { class: 'pn-rodape' }, 'Números absolutos: não há denominador confiável por setor para calcular taxa. IRAS = confirmadas ou digitadas (sem repetições do Tasy), pelo setor onde o caso foi registrado. "Agora" usa as mesmas regras do Painel de controle.')].filter(Boolean));
  }

  selSetor.addEventListener('change', desenhar);
  inIni.addEventListener('change', desenhar); inFim.addEventListener('change', desenhar);
  conteudo.append(el('div', { class: 'pn st' },
    el('div', { class: 'pn-topo' }, el('h1', {}, 'Setores ', el('span', { class: 'st-selo-teste' }, 'Em teste'))),
    el('p', { class: 'st-aviso-teste' }, 'Página em teste: confira os números com as outras abas antes de usar na visita e conte à CCIH o que faltar ou estiver estranho.'),
    el('div', { class: 'st-barra' }, el('label', {}, 'Setor ', selSetor), el('label', {}, 'Período ', inIni, ' a ', inFim), ...atalhos),
    corpo));
  desenhar();
}
