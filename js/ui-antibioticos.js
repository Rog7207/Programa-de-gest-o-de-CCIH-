/* Aba Antibióticos: alertas, fila de avaliação (como a de culturas) e indicadores de uso.

   A unidade de trabalho é o CURSO (janelas de prescrição contíguas do mesmo paciente com o
   mesmo antibiótico, fundidas por cursosDeAntibiotico) — o extrato do hospital renova a
   prescrição a cada 1-3 dias, e avaliar linha a linha pediria a mesma avaliação de novo a
   cada renovação. A avaliação vale para o curso: só volta à fila se ele seguir correndo
   uma semana depois dela. */

/* AVALIACOES_ATB e RECOMENDACOES_ATB vivem em ui-formularios.js (formulário compartilhado). */
const DIAS_REVALIDAR_AVALIACAO = 7;

async function montarAntibioticosNovo(conteudo) {
  conteudo.append(el('h1', {}, 'Antibióticos'));
  /* Miniapp de celular desta aba (QR code) — avaliação de antimicrobianos à beira do leito. */
  if (typeof cartaoMiniappPorTitulo === 'function') { const c = cartaoMiniappPorTitulo('Avaliação de antimicrobianos'); if (c) conteudo.append(c); }
  let banco, bancoPacientes, bancoCulturas, bancoUti, bancoEvolucoes;
  try {
    [banco, bancoPacientes, bancoCulturas, bancoUti, bancoEvolucoes] = await Promise.all([
      lerBanco('antibioticos'), lerBanco('pacientes'), lerBanco('culturas'),
      lerBanco('uti').catch(() => ({ avaliacoes_atb: [] })),
      lerBanco('evolucoes').catch(() => ({ evolucoes: [] }))]);
  } catch (e) { conteudo.append(el('div', { class: 'cartao aviso-erro' }, 'Erro ao ler o banco: ' + e.message)); return; }

  const hoje = hojeISO();
  const prescricoes = banco.prescricoes || [];
  /* Setor de AGORA pela passagem aberta (foto/2536): sugestão do "Onde está o paciente?" no
     formulário — o relatório de antibióticos muitas vezes não traz o setor (09/12/2026). */
  let setorAgoraPorChave = new Map();
  try {
    const den = await lerBanco('denominadores');
    for (const i of internadosAgora({ pacientes: bancoPacientes, denominadores: den })) {
      const rot = String(i.SetorAtual || '').trim() + (String(i.Leito || '').trim() ? ', leito ' + String(i.Leito).trim() : '');
      for (const k of [normalizarProntuario(i.Prontuario), normalizarProntuario(i.Atendimento)]) if (k && !setorAgoraPorChave.has(k)) setorAgoraPorChave.set(k, rot);
    }
  } catch (e) { /* sem passagens: o formulário fica só com o setor do relatório */ }
  const setorAgoraDe = curso => setorAgoraPorChave.get(normalizarProntuario(curso.Prontuario))
    || setorAgoraPorChave.get(normalizarProntuario((curso.ultima || {}).Atendimento)) || '';
  /* As avaliações feitas na visita da UTI valem aqui também: as novas já entram copiadas
     pela importação; as antigas (de antes da integração) são somadas na leitura. */
  const avaliacoes = (banco.avaliacoes || []).concat(
    (bancoUti.avaliacoes_atb || []).map(a => ({
      Prontuario: a.Prontuario, Antibiotico: a.Antibiotico, Avaliacao: a.Avaliacao,
      Recomendacao: a.Recomendacao, DataDados: a.Data, CriadoEm: a.CriadoEm
    })));
  if (!prescricoes.length) {
    conteudo.append(el('div', { class: 'cartao' }, el('p', { class: 'texto-suave' },
      'Nenhuma prescrição importada. Na aba Importar, use o extrato de antibióticos do hospital.')));
    return;
  }
  const nomes = new Map(bancoPacientes.pacientes.map(p => [normalizarProntuario(p.Prontuario), p.Nome]));
  const nomeDe = pront => nomes.get(normalizarProntuario(pront)) || pront;
  const sensPorCultura = new Map();
  (bancoCulturas.sensibilidade || []).forEach(s => {
    if (!sensPorCultura.has(s.ID_Cultura)) sensPorCultura.set(s.ID_Cultura, []);
    sensPorCultura.get(s.ID_Cultura).push(s);
  });

  const cursos = cursosDeAntibiotico(prescricoes, hoje);
  /* O relatório DIÁRIO de prescrições (com dose) é o que diz quando um esquema parou; sem ele,
     o fim previsto do 2362 emenda esquemas antigos com novos. Avisa quando ele está parado. */
  const ultimaDiaria = prescricoes.filter(p => String(p.Dose || '').trim()).map(p => String(p.DataInicio || '').slice(0, 10)).filter(d => /^\d{4}-/.test(d)).sort().slice(-1)[0] || '';
  const diasSemDiaria = ultimaDiaria ? diasDesde(ultimaDiaria, hoje) : null;
  /* Prescrição vinda da "Análise de antibióticos (Tasy)" é importada por ATENDIMENTO e o
     prontuário é resolvido pelo censo de internações. Atendimento fora do censo (ambulatório,
     emergência, internação antiga não importada) fica sem prontuário — e sem nome/setor. Não dá
     para avaliar na fila (não há paciente), então sai dela; o número fica à vista para o usuário
     saber que existem e importar o censo/foto que os resolve. */
  const temProntuario = c => String(c.Prontuario || '').trim();
  /* Do curso mais recente para o mais antigo (pedido de 23/10/2026); empate pelo paciente. */
  const ativos = cursos.filter(c => String(c.fim) >= hoje && temProntuario(c))
    .sort((a, b) => String(b.inicio).localeCompare(String(a.inicio)) || b.dias - a.dias);
  const ativosSemProntuario = cursos.filter(c => String(c.fim) >= hoje && !temProntuario(c)).length;
  const alertas = alertasDeAntibioticos({ antibioticos: banco, culturas: bancoCulturas }, hoje);
  /* Alerta já VISTO (avaliação do mesmo paciente e antibiótico feita depois que o alerta
     surgiu) sai do quadro vermelho — antes ele ficava lá mesmo depois de analisado (09/12/2026).
     Mesma regra do cartão de antibióticos do Painel de controle (painel.js). */
  const alertaVisto = a => typeof alertaATBVisto === 'function'
    && alertaATBVisto(a, avaliacoes, inicioDoAlertaATB(a, DIAS_CURSO_PROLONGADO), hoje);
  const alertasAbertos = alertas.filter(a => !alertaVisto(a));
  /* Por chave, não por referência: alertasDeAntibioticos monta os próprios cursos. */
  const chaveCurso = c => normalizarProntuario(c.Prontuario) + '|' + normalizarTexto(c.Antibiotico) + '|' + c.inicio;
  const alertasDoCurso = curso => alertas.filter(a => chaveCurso(a.curso) === chaveCurso(curso));

  /* Avaliação recente do curso: qualquer uma dos IDs dele, ou do par paciente+droga,
     nos últimos DIAS_REVALIDAR dias. */
  const avaliacaoRecente = curso => avaliacoes.some(a => {
    if (normalizarProntuario(a.Prontuario) !== normalizarProntuario(curso.Prontuario)) return false;
    if (normalizarTexto(a.Antibiotico) !== normalizarTexto(curso.Antibiotico)) return false;
    const dias = diasDesde(a.DataDados || a.CriadoEm, hoje);
    return dias !== null && dias <= DIAS_REVALIDAR_AVALIACAO;
  });
  /* Rotina da instituição: só entram na fila os antibióticos avaliados rotineiramente
     (Configurações → Rotina). Lista vazia = todos. Os demais seguem nos indicadores. */
  const foraDaRotina = ativos.filter(c => !config.ehAtbAvaliado(c.Antibiotico)).length;
  const pendentes = ativos.filter(c => config.ehAtbAvaliado(c.Antibiotico) && !avaliacaoRecente(c));
  const pacientesEmATB = new Set(ativos.map(c => normalizarProntuario(c.Prontuario))).size;

  if (diasSemDiaria === null || diasSemDiaria > 3) {
    conteudo.append(el('div', { class: 'aviso-alerta' },
      el('div', { class: 'alerta-titulo' }, ultimaDiaria ? `Relatório diário de prescrições parado desde ${ultimaDiaria.split('-').reverse().join('/')} (${fmtInt(diasSemDiaria)} dias)` : 'Relatório diário de prescrições nunca importado'),
      el('div', { class: 'texto-suave' }, 'Os dias de uso abaixo são contados até hoje, mas sem o relatório diário o app não sabe quando um esquema PAROU antes do fim previsto — um antibiótico suspenso e reiniciado dias depois aparece como um curso só. Importe o relatório diário de prescrições do Tasy (tipo "Antibióticos prescritos", com dose e "Nr dia util") na aba Importar.')));
  }
  conteudo.append(el('div', { class: 'grade-cartoes' }, ...[
    ['cursos ativos hoje', ativos.length],
    ['pacientes em antibiótico', pacientesEmATB],
    ['pendentes de avaliação', pendentes.length],
    ['alertas sem avaliação', alertasAbertos.length],
    ['avaliações registradas', avaliacoes.length]
  ].map(([r, n]) => el('div', { class: 'cartao cartao-numero' },
    el('div', { class: 'numero-grande' }, fmtInt(n)), el('div', { class: 'texto-suave' }, r)))));

  /* ---- Alertas ---- */
  if (alertasAbertos.length) {
    const ICONE = { resistencia: '🦠', dose: '💊', duracao: '⏱' };
    conteudo.append(el('div', { class: 'aviso-erro' },
      el('div', { class: 'alerta-titulo' }, `Alertas de antimicrobianos sem avaliação (${alertasAbertos.length})`
        + (alertas.length > alertasAbertos.length ? ` · ${alertas.length - alertasAbertos.length} já avaliado(s)` : '')),
      alertasAbertos.slice(0, 12).map(a => el('div', { class: 'alerta-item linha-clicavel',
        title: 'Abre a avaliação deste curso na fila',
        onclick: () => abrirCursoDoAlerta(a.curso) },
        `${ICONE[a.tipo]} ${nomeDe(a.curso.Prontuario)} (${a.curso.Setor || 'sem setor'}): ${a.detalhe}`)),
      alertasAbertos.length > 12 ? el('div', { class: 'texto-suave' }, `… e mais ${alertasAbertos.length - 12}.`) : null));
  }

  /* ---- Fila de avaliação ---- */
  const areaFila = el('div', {});
  conteudo.append(el('div', { class: 'cartao' },
    el('h2', {}, `Fila de avaliação — ${fmtInt(pendentes.length)} cursos ativos`),
    el('p', { class: 'texto-suave' },
      'Como na revisão de culturas: clique no curso, avalie embaixo da própria linha. '
      + `A avaliação vale pelo curso — se ele continuar correndo, volta à fila em ${DIAS_REVALIDAR_AVALIACAO} dias.`
      + (foraDaRotina ? ` ${fmtInt(foraDaRotina)} curso(s) de antibióticos fora da rotina de avaliação não aparecem aqui (Configurações → Rotina).` : '')
      + (ativosSemProntuario ? ` ${fmtInt(ativosSemProntuario)} curso(s) ativo(s) sem prontuário (atendimento fora do censo de internações) ficaram de fora — importe o censo/foto dos internados para vinculá-los ao paciente.` : '')),
    areaFila));

  /* Linha da fila de cada curso mostrado, para o alerta conseguir abrir a avaliação dele. */
  const linhaDoCurso = new Map();
  function desenharFila() {
    const mostrados = pendentes.slice(0, 150);
    linhaDoCurso.clear();
    areaFila.replaceChildren(el('table', { class: 'tabela' },
      el('thead', {}, el('tr', {}, ['Paciente', 'Antibiótico', 'Dose atual', 'Início', 'Dias', 'Setor', 'Alertas'].map(c => el('th', {}, c)))),
      el('tbody', {}, mostrados.map(curso => {
        const doCurso = alertasDoCurso(curso);
        const tr = el('tr', { class: 'linha-clicavel', onclick: e => detalharCurso(curso, e.currentTarget) },
          el('td', {}, nomeDe(curso.Prontuario)),
          el('td', {}, curso.Antibiotico),
          el('td', {}, String(curso.ultima.Dose || '')),
          el('td', {}, curso.inicio),
          el('td', { class: curso.dias >= DIAS_CURSO_PROLONGADO ? 'aviso-erro-texto' : '' }, String(curso.dias)),
          el('td', {}, String(curso.Setor || '')),
          el('td', {}, doCurso.map(a => ({ resistencia: '🦠', dose: '💊', duracao: '⏱' })[a.tipo]).join(' ')));
        linhaDoCurso.set(chaveCurso(curso), tr);
        return tr;
      }))));
  }

  /* Clique num alerta: abre o formulário de avaliação do curso na fila (não a ficha do
     paciente — pedido de 23/10/2026). Curso que não está na fila (avaliado há pouco, fora da
     rotina ou além dos 150 mostrados) é posto no topo dela para ser avaliado mesmo assim. */
  function abrirCursoDoAlerta(cursoDoAlerta) {
    const chave = chaveCurso(cursoDoAlerta);
    let curso = ativos.find(c => chaveCurso(c) === chave);
    if (!curso) { abrirPaciente(cursoDoAlerta.Prontuario); return; }
    const pos = pendentes.indexOf(curso);
    if (pos < 0 || pos >= 150) {
      if (pos >= 0) pendentes.splice(pos, 1);
      pendentes.unshift(curso);
      desenharFila();
    }
    const tr = linhaDoCurso.get(chave);
    if (!tr) { abrirPaciente(curso.Prontuario); return; }
    if (!tr.classList.contains('linha-aberta')) detalharCurso(curso, tr);
    tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function detalharCurso(curso, tr) {
    const chavePaciente = normalizarProntuario(curso.Prontuario);
    const culturasRecentes = (bancoCulturas.culturas || [])
      .filter(c => normalizarProntuario(c.Prontuario) === chavePaciente
        && c.Microrganismo && c.StatusRevisao !== 'descartada'
        && (diasDesde(c.DataColeta, hoje) || 99) <= 30)
      .sort((a, b) => String(b.DataColeta).localeCompare(String(a.DataColeta)));
    const doCurso = alertasDoCurso(curso);
    const dose = analisarDose(curso.ultima.Dose);

    /* Última evolução médica (Categoria 'E') do paciente — por prontuário ou por um
       atendimento dele. Fica recolhida no cartão para consulta sem abrir o prontuário. */
    const atds = new Set((bancoPacientes.internacoes || [])
      .filter(i => normalizarProntuario(i.Prontuario) === chavePaciente)
      .map(i => normalizarProntuario(i.Atendimento)).filter(Boolean));
    const evoMedica = (bancoEvolucoes.evolucoes || [])
      .filter(e => e.Categoria === 'E'
        && (normalizarProntuario(e.Prontuario) === chavePaciente || atds.has(normalizarProntuario(e.Atendimento))))
      .sort((a, b) => String(b.DataEvolucao).localeCompare(String(a.DataEvolucao)))[0];

    /* Antibiograma expandível ao clicar na cultura: cor por resultado, R primeiro. */
    const ordemSIR = { R: 0, I: 1, S: 2 };
    const corSIR = r => ({ R: '#b00020', S: '#1b7a2f', I: '#9a6a00' }[r] || '#555');
    const grade = sens => el('div', { style: 'display:flex;flex-wrap:wrap;gap:4px;margin:4px 0' },
      sens.slice().sort((a, b) => (ordemSIR[a.Resultado] ?? 3) - (ordemSIR[b.Resultado] ?? 3) || String(a.Antibiotico).localeCompare(String(b.Antibiotico)))
        .map(s => el('span', { style: `padding:1px 7px;border-radius:4px;border:1px solid ${corSIR(s.Resultado)};color:${corSIR(s.Resultado)};font-size:0.85em` },
          `${s.Antibiotico}: ${s.Resultado}`)));

    /* Formulário compartilhado (ui-formularios.js): o mesmo da tela de pendências por paciente. */
    const form = formularioAvaliacaoAntibiotico(curso, { hoje, setorAgora: setorAgoraDe(curso) });
    const msg = el('p', { class: 'aviso-erro-texto' });

    const cartao = el('div', { class: 'cartao cartao-detalhe' },
      el('h2', {}, `${curso.Antibiotico} — ${nomeDe(curso.Prontuario)}`),
      el('p', { class: 'texto-suave' },
        `${curso.Setor || ''} · curso desde ${curso.inicio} (${curso.dias} dias, ${curso.ids.length} renovações)`
        + (dose && dose.mgDia ? ` · ${(dose.mgDia / 1000).toFixed(1)} g/dia calculados` : '')),
      doCurso.length ? el('div', { class: 'aviso-alerta' },
        doCurso.map(a => el('div', {}, a.detalhe))) : null,
      culturasRecentes.length ? el('p', { class: 'texto-suave' }, 'Clique numa cultura para ver o antibiograma completo.') : null,
      culturasRecentes.length ? el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {}, ['Coleta', 'Material', 'Microrganismo', 'Este ATB'].map(c => el('th', {}, c)))),
        el('tbody', {}, culturasRecentes.slice(0, 8).flatMap(c => {
          const sens = sensPorCultura.get(c.ID_Cultura) || [];
          const resultado = sens.find(s => normalizarTexto(s.Antibiotico) === normalizarTexto(curso.Antibiotico));
          const detalhe = el('tr', { style: 'display:none' }, el('td', { colspan: '4' },
            sens.length ? grade(sens)
              : el('span', { class: 'texto-suave' }, c.Antibiograma ? 'Laudo do laboratório: ' + c.Antibiograma : 'Sem antibiograma cadastrado para esta cultura.')));
          const linha = el('tr', { class: 'linha-clicavel', title: 'Clique para ver o antibiograma',
            onclick: () => { detalhe.style.display = detalhe.style.display === 'none' ? '' : 'none'; } },
            el('td', {}, c.DataColeta), el('td', {}, c.Material), el('td', {}, c.Microrganismo),
            el('td', { class: resultado && resultado.Resultado === 'R' ? 'aviso-erro-texto' : '' },
              resultado ? resultado.Resultado : '—'));
          return [linha, detalhe];
        })))
        : el('p', { class: 'texto-suave' }, 'Sem cultura positiva nos últimos 30 dias.'),
      /* últimos dias de evolução, não só a mais recente (09/12/2026) */
      blocoEvolucoesRecentes(bancoEvolucoes.evolucoes || [],
        e => normalizarProntuario(e.Prontuario) === chavePaciente || atds.has(normalizarProntuario(e.Atendimento)), hoje),
      el('div', { class: 'linha-botoes' },
        el('button', { class: 'botao-secundario', onclick: e => { e.stopPropagation(); abrirPaciente(curso.Prontuario); } },
          'Ver ficha do paciente')),
      /* IA local pelo fluxograma do protocolo (só no modo servidor; ia-atb.js) */
      typeof areaAnaliseATB === 'function' ? areaAnaliseATB(curso) : null,
      form.no,
      el('div', { class: 'linha-botoes' },
        el('button', { class: 'botao-primario', onclick: async () => {
          try {
            await form.salvar();
            app.cursoAberto = null;
            navegar('antibioticos', { historico: 'substituir' });
          } catch (e) { msg.textContent = e.message; }
        } }, 'Salvar avaliação')), msg);
    /* O curso aberto fica no contexto do histórico: ao voltar da ficha do paciente, a tela
       reabre nele (sem isso a pessoa tinha de procurar o paciente de novo). */
    const aberta = detalharNaLinha(tr, cartao);
    app.cursoAberto = aberta ? chaveCurso(curso) : null;
    if (typeof guardarContexto === 'function') guardarContexto();
  }

  desenharFila();
  /* Voltando da ficha do paciente (ou de outra tela): reabre o curso que estava em avaliação. */
  if (app.cursoAberto) {
    const curso = ativos.find(c => chaveCurso(c) === app.cursoAberto);
    if (curso) abrirCursoDoAlerta(curso); else app.cursoAberto = null;
  }

  /* ---- Indicadores de uso ---- */
  const datas = prescricoes.map(p => String(p.DataInicio).slice(0, 10)).filter(d => /^\d{4}/.test(d)).sort();
  const areaIndicadores = el('div', {});
  const selSerie = el('select', {}, [['semana', 'por semana'], ['mes', 'por mês']].map(([v, r]) => el('option', { value: v }, r)));
  selSerie.addEventListener('change', desenharIndicadores);
  conteudo.append(el('div', { class: 'cartao' },
    el('h2', {}, 'Indicadores de uso'),
    el('p', { class: 'texto-suave' },
      `Período do extrato: ${datas[0] || '—'} a ${datas[datas.length - 1] || '—'}. `
      + 'DOT = dias de terapia (cada dia de cada antibiótico em uso conta 1). '
      + 'Os gráficos crescem conforme os extratos diários forem importados.'),
    el('div', { class: 'linha-campos' },
      el('label', {}, 'Série: ', selSerie),
      el('button', { class: 'botao-secundario', onclick: exportar }, 'Exportar (Excel)')),
    areaIndicadores));

  /* Um dia-antibiótico por dia corrido de cada curso: base de todos os agrupamentos. */
  function diasDeTerapia() {
    const dias = [];
    for (const curso of cursos) {
      const inicio = Date.parse(curso.inicio + 'T00:00:00Z');
      for (let i = 0; i < curso.dias && i < 366; i++) {
        const data = new Date(inicio + i * 86400000).toISOString().slice(0, 10);
        dias.push({ data, curso });
      }
    }
    return dias;
  }

  function desenharIndicadores() {
    const dot = diasDeTerapia();
    const porPeriodo = new Map();
    for (const d of dot) {
      const chave = chavePeriodo(d.data, selSerie.value === 'semana' ? 'semana' : 'mes');
      if (chave) porPeriodo.set(chave, (porPeriodo.get(chave) || 0) + 1);
    }
    const periodos = [...porPeriodo.keys()].sort();
    const serie = new Map([['DOT', periodos.map(p => porPeriodo.get(p))]]);

    const contarDOT = extrator => {
      const m = new Map();
      dot.forEach(d => { const k = extrator(d.curso) || '(sem)'; m.set(k, (m.get(k) || 0) + 1); });
      return [...m.entries()].sort((a, b) => b[1] - a[1]);
    };
    const porATB = contarDOT(c => c.Antibiotico).slice(0, 12);
    const porSetor = contarDOT(c => String(c.Setor || '').trim()).slice(0, 12);
    const porClasse = contarDOT(c => config.classeDoAntimicrobiano(c.Antibiotico)).slice(0, 10);
    const temClasse = porClasse.some(([k]) => k !== '(sem)');

    const encerrados = cursos.filter(c => String(c.fim) < hoje);
    const duracaoMedia = encerrados.length
      ? (encerrados.reduce((s, c) => s + c.dias, 0) / encerrados.length).toFixed(1) : null;

    areaIndicadores.replaceChildren(
      periodos.length > 1 ? el('div', {}, grafLinhas(periodos, serie),
        el('p', { class: 'texto-suave' }, 'Dias de terapia por período.')) : null,
      el('div', { class: 'grade-graficos' },
        grafBarras('DOT por antibiótico', porATB),
        grafBarras('DOT por setor', porSetor)),
      temClasse ? grafBarras('DOT por classe (catálogo da farmácia)', porClasse) : el('p', { class: 'texto-suave' },
        'Importe o catálogo de antimicrobianos da farmácia para ver o uso agrupado por classe.'),
      duracaoMedia ? el('p', {}, el('strong', {}, 'Duração média dos cursos encerrados: '),
        duracaoMedia + ' dias (' + fmtInt(encerrados.length) + ' cursos)') : null);
  }
  desenharIndicadores();

  montarCartaoPublicacaoRemota(conteudo, banco, bancoPacientes, bancoCulturas);

  function exportar() {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cursos.map(c => ({
      Prontuario: c.Prontuario, Paciente: nomeDe(c.Prontuario), Antibiotico: c.Antibiotico,
      Setor: c.Setor, Inicio: c.inicio, Fim: c.fim, Dias: c.dias, Renovacoes: c.ids.length,
      DoseAtual: c.ultima.Dose, Ativo: String(c.fim) >= hoje ? 'S' : 'N',
      Classe: config.classeDoAntimicrobiano(c.Antibiotico)
    }))), 'cursos');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(alertas.map(a => ({
      Tipo: a.tipo, Paciente: nomeDe(a.curso.Prontuario), Antibiotico: a.curso.Antibiotico,
      Setor: a.curso.Setor, Detalhe: a.detalhe
    }))), 'alertas');
    XLSX.writeFile(wb, 'antibioticos-' + hoje + '.xlsx');
  }
}
