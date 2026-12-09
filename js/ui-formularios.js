/* Formulários compartilhados de decisão (10/11/2026, fase 1 da tela "Pendências por paciente").

   A classificação de uma cultura e a avaliação de um curso de antibiótico eram montadas
   dentro das abas Culturas e Antibióticos. Aqui elas viram funções reutilizáveis para que a
   aba de origem e a tela por paciente gravem o MESMO registro pelo mesmo código — a regra
   que impede a mesma pendência decidida por dois caminhos de virar dois registros.

   Cada formulário devolve { no, temDecisao, valores, salvar }: `no` é o bloco de campos
   (sem botão — quem chama decide se há um botão por bloco ou um "salvar tudo"); `salvar`
   grava com trava e devolve o que gravou. */

const AVALIACOES_ATB = ['Correto', 'Parcialmente correto', 'Incorreto'];
const RECOMENDACOES_ATB = ['Manter', 'Ajustar dose', 'Descalonar', 'Modificar', 'Suspender'];

/* ---- Listas compartilhadas: cirurgias candidatas de uma ISC e culturas candidatas a agente ----
   Mesma regra da aba Infecções (cirurgiasDoEpisodio / culturasDoEpisodio, importacao.js), para
   a classificação de cultura, a tela por paciente e a correção na ficha (11/11/2026). */

function opcoesCirurgiasIsc(cirurgias, caso, identidadeDe) {
  const candidatas = cirurgiasDoEpisodio(cirurgias || [], caso, { identidadeDe });
  const atual = String(caso.ID_CirurgiaAssociada || '').trim()
    || (((cirurgias || []).find(c => caso.ID_IRAS && c.ID_IRAS === caso.ID_IRAS) || {}).ID_Cirurgia || '');
  const naJanela = candidatas.filter(x => x.naJanela);
  const preSel = atual || (naJanela.length === 1 ? naJanela[0].cirurgia.ID_Cirurgia : '');
  return [{ value: '', rotulo: candidatas.length ? '— escolher a cirurgia —' : `— nenhuma cirurgia até ${ISC_CANDIDATAS_DIAS} dias antes —`, selected: !preSel }]
    .concat(candidatas.map(x => ({ value: x.cirurgia.ID_Cirurgia, selected: x.cirurgia.ID_Cirurgia === preSel,
      rotulo: `${x.cirurgia.DataCirurgia} · ${String(x.cirurgia.Procedimento || '').slice(0, 50)} · ${x.dias} dia(s) antes`
        + (x.implante ? ' · prótese/implante' : '') + (x.naJanela ? '' : ` · fora da janela (${x.implante ? ISC_JANELA_IMPLANTE_DIAS : ISC_JANELA_DIAS} dias)`) })));
}

function opcoesCulturasAgente(culturas, caso, identidadeDe) {
  const candidatas = culturasDoEpisodio(culturas || [], caso, { identidadeDe });
  return [{ value: '', rotulo: '— escolher a cultura —', selected: !caso.ID_CulturaAgente }]
    .concat(candidatas.map(c => ({ value: c.ID_Cultura, selected: c.ID_Cultura === caso.ID_CulturaAgente,
      rotulo: `${c.DataColeta} · ${c.Material} · ${c.Microrganismo}${c.MecanismoResistencia ? ' (' + c.MecanismoResistencia + ')' : ''}` })));
}

function selectDeOpcoes(opcoes) {
  return el('select', {}, (opcoes || []).map(o => el('option', { value: o.value, selected: o.selected ? '' : null }, o.rotulo)));
}

/* ---- Cultura ---- */

/* amostras: uma cultura ou o grupo de amostras repetidas (todas recebem a mesma classificação).
   opcoes.permitirVazio: primeira opção "— sem decisão —" (tela por paciente, onde o bloco
   pode ficar em branco); opcoes.topografias: lista (padrão: vocabulário). */
function formularioClassificacaoCultura(amostras, opcoes) {
  opcoes = opcoes || {};
  const topografias = opcoes.topografias || (config.vocabulario.topografias || []);
  const selAval = el('select', {},
    opcoes.permitirVazio ? el('option', { value: '' }, '— sem decisão —') : null,
    CLASSIFICACOES_CULTURA.filter(o => o !== 'Negativa')
      .map(o => el('option', { value: o }, o === 'Não é cultura' ? 'Não é cultura (descartar)' : o)));
  const selTopo = el('select', {}, topografias.map(t => el('option', { value: t }, t)));
  const selDisp = el('select', {}, ['Nenhum', 'CVC', 'VM', 'SVD'].map(d => el('option', { value: d }, d)));
  const linhaIras = el('span', { style: 'display:none' },
    el('label', {}, ' Topografia: ', selTopo), el('label', {}, ' Dispositivo: ', selDisp));
  /* ISC: lista as cirurgias do paciente até 180 dias antes da coleta, como na aba Infecções
     (pedido de 11/11/2026). O banco de cirurgias é lido só quando a topografia é ISC. */
  const primeira = (Array.isArray(amostras) ? amostras : [amostras]).slice().sort((a, b) => String(a.DataColeta).localeCompare(String(b.DataColeta)))[0] || {};
  let selCirurgia = el('select', {}, el('option', { value: '' }, 'carregando cirurgias…'));
  const linhaCirurgia = el('span', { style: 'display:none' }, el('label', {}, ' Cirurgia (ISC): ', selCirurgia));
  let cirurgiasCarregadas = null;
  async function carregarCirurgias() {
    if (cirurgiasCarregadas) return cirurgiasCarregadas;
    const [bCir, bPac] = await Promise.all([lerBanco('cirurgias').catch(() => ({ cirurgias: [] })), lerBanco('pacientes').catch(() => ({ pacientes: [] }))]);
    cirurgiasCarregadas = { cirurgias: bCir.cirurgias || [], identidadeDe: identidadePorNome(bPac.pacientes || []) };
    return cirurgiasCarregadas;
  }
  const ehIsc = () => selAval.value === 'IRAS' && typeof grupoTopografia === 'function' && grupoTopografia(selTopo.value) === 'isc';
  async function ajustarCirurgia() {
    if (!ehIsc()) { linhaCirurgia.style.display = 'none'; return; }
    linhaCirurgia.style.display = '';
    try {
      const { cirurgias, identidadeDe } = await carregarCirurgias();
      const novo = selectDeOpcoes(opcoesCirurgiasIsc(cirurgias, { Prontuario: primeira.Prontuario, DataInfeccao: primeira.DataColeta }, identidadeDe));
      selCirurgia.replaceWith(novo); selCirurgia = novo;
    } catch (e) { /* sem banco de cirurgias: fica sem lista */ }
  }
  selTopo.addEventListener('change', ajustarCirurgia);
  /* Recado para quem vai confirmar a IRAS na aba Infecções (pedido de 09/11/2026): fica na
     cultura e, quando abre caso, entra no diário do caso com data e autor. */
  const campoObs = el('textarea', { rows: 2, style: 'width:100%',
    placeholder: 'observação para quem vai validar (opcional) — ex.: "febre desde D3, CVC em jugular, discutido com a UTI"' });
  const ajustar = () => {
    linhaIras.style.display = selAval.value === 'IRAS' ? '' : 'none';
    ajustarCirurgia();
    campoObs.placeholder = selAval.value === 'IRAS'
      ? 'observação para quem vai confirmar a IRAS (opcional) — ex.: "febre desde D3, CVC em jugular, discutido com a UTI"'
      : 'observação sobre a classificação (opcional) — fica registrada na cultura';
  };
  selAval.addEventListener('change', ajustar);
  const no = el('div', { class: 'form-decisao form-decisao-cultura' },
    el('div', { class: 'linha-campos' }, el('label', {}, 'Classificação: ', selAval), linhaIras, linhaCirurgia),
    campoObs);
  const valores = () => ({ avaliacao: selAval.value, topografia: selTopo.value, dispositivo: selDisp.value, observacao: campoObs.value,
    cirurgia: ehIsc() ? selCirurgia.value : '' });
  return {
    no, selAval, selTopo, selDisp, campoObs, valores,
    temDecisao: () => !!selAval.value,
    salvar: async extra => {
      const v = valores();
      if (!v.avaliacao) return null;
      return salvarAvaliacaoCultura(amostras, v.avaliacao, v.topografia, v.dispositivo, v.observacao, { ...(extra || {}), cirurgia: v.cirurgia });
    }
  };
}

/* culturas: uma ou várias (grupo de amostras repetidas) — todas recebem a mesma
   classificação; o caso de IRAS nasce UMA vez, na coleta mais antiga. Idempotente: a
   classificação é um campo da própria cultura, e o caso só é criado se o episódio não
   existir (registrarCasoIras completa o existente). opcoes.pacientes = cadastro para a
   identidade (lido do banco quando ausente). */
async function salvarAvaliacaoCultura(culturas, avaliacao, topografia, dispositivo, observacao, opcoes) {
  opcoes = opcoes || {};
  const nota = String(observacao || '').trim();
  const lista = (Array.isArray(culturas) ? culturas : [culturas])
    .slice().sort((a, b) => String(a.DataColeta).localeCompare(String(b.DataColeta)));
  const c = lista[0];
  const idCirurgia = String(opcoes.cirurgia || '').trim();
  const arquivos = avaliacao === 'IRAS' ? ['culturas', 'iras'].concat(idCirurgia ? ['cirurgias'] : []) : ['culturas'];
  let casoAberto = null;
  await comTrava(arquivos, async () => {
    const bancoAtual = await lerBanco('culturas');
    const ids = new Set(lista.map(x => x.ID_Cultura));
    const alvos = bancoAtual.culturas.filter(x => ids.has(x.ID_Cultura));
    if (!alvos.length) throw new Error('Cultura não encontrada no banco.');
    const descarte = avaliacao.startsWith('Não é cultura');
    for (const alvo of alvos) {
      alvo.StatusRevisao = descarte ? 'descartada' : 'avaliada';
      alvo.AvaliacaoCCIH = descarte ? 'Não é cultura' : (avaliacao === 'IRAS' ? `IRAS — ${topografia}` : avaliacao);
      if (nota) alvo.ObservacaoAvaliacao = acrescentarObservacao(alvo.ObservacaoAvaliacao, '', nota, app.usuario, agoraCurto());
    }
    if (avaliacao === 'IRAS') {
      const bancoIras = await lerBanco('iras');
      const pacientes = opcoes.pacientes || ((await lerBanco('pacientes')).pacientes || []);
      /* Nasce como suspeita: a notificação oficial só existe depois que um segundo
         profissional confirmar na aba Infecções. Se o MESMO episódio já tem caso
         aberto (outra cultura, pós-alta, visita da UTI), não duplica — só completa.
         A cultura que motivou a suspeita já entra como AGENTE (ID_CulturaAgente) e
         aponta de volta para o caso (ID_IRAS). */
      const { caso } = registrarCasoIras(bancoIras.casos, {
        Prontuario: c.Prontuario, DataInfeccao: c.DataColeta, Topografia: topografia,
        CriterioDiagnostico: 'Revisão de culturas', Setor: c.Setor, DispositivoAssociado: dispositivo,
        Microrganismo: c.Microrganismo, ID_CulturaAgente: c.ID_Cultura, Desfecho: '', StatusInvestigacao: 'em investigação',
        NotificadoANVISA: '', CriadoPor: app.usuario, CriadoEm: agoraCurto()
      }, () => proximoIDLista(bancoIras.casos, 'ID_IRAS', 'IRA'), identidadePorNome(pacientes));
      /* O recado vai para o diário do caso — é lá que quem confirma vai ler, inclusive
         quando o caso já existia (outra cultura, pós-alta, visita da UTI). */
      if (nota) caso.Observacoes = acrescentarObservacao(caso.Observacoes, `Cultura ${c.ID_Cultura}`, nota, app.usuario, agoraCurto());
      /* ISC ligada à cirurgia escolhida: a cirurgia ganha ISC/ID_IRAS e a data da infecção
         passa a ser a da cirurgia (padrão da CCIH), como na aba Infecções. */
      if (idCirurgia) {
        const bancoCir = await lerBanco('cirurgias');
        const r = vincularCirurgiaIsc(bancoCir.cirurgias || [], caso, idCirurgia, { usuario: app.usuario, agora: agoraCurto() });
        if (r.vinculada || r.desvinculadas) await gravarBanco('cirurgias', bancoCir);
        if (r.vinculada) caso.Observacoes = acrescentarObservacao(caso.Observacoes, 'Cirurgia',
          `ISC associada à cirurgia ${r.vinculada.DataCirurgia} · ${r.vinculada.Procedimento} (${idCirurgia})`, app.usuario, agoraCurto());
      }
      await gravarBanco('iras', bancoIras);
      for (const alvo of alvos) if (!alvo.ID_IRAS) alvo.ID_IRAS = caso.ID_IRAS;
      casoAberto = caso.ID_IRAS;
    }
    await gravarBanco('culturas', bancoAtual);
  });
  return { culturas: lista.map(x => x.ID_Cultura), avaliacao, casoIras: casoAberto };
}

/* ---- Antibiótico ---- */

/* curso: item de cursosDeAntibiotico. opcoes.permitirVazio como na cultura; opcoes.hoje;
   opcoes.setorAgora: setor da passagem aberta (internadosAgora), quando o chamador sabe. */
function formularioAvaliacaoAntibiotico(curso, opcoes) {
  opcoes = opcoes || {};
  /* "Onde está o paciente?" (09/12/2026): conferência feita na própria avaliação, para
     entender os cursos sem setor no relatório (paciente não alocado? já saiu?). */
  const setorRelatorio = String(curso.Setor || '').trim();
  const sugestao = String(opcoes.setorAgora || '').trim() || setorRelatorio;
  const campoSetor = el('input', { type: 'text', value: sugestao, placeholder: 'setor e leito onde o paciente está', style: 'min-width:240px' });
  const caixaNaoInternado = el('input', { type: 'checkbox' });
  const rotuloSetor = el('label', {}, 'Setor: ', campoSetor);
  caixaNaoInternado.addEventListener('change', () => { rotuloSetor.style.display = caixaNaoInternado.checked ? 'none' : ''; });
  const avisoSetor = !setorRelatorio
    ? el('div', { class: 'texto-suave', style: 'color:#9a5b00' }, opcoes.setorAgora
      ? `O relatório de antibióticos não trouxe o setor. Pelas passagens, o paciente está em ${opcoes.setorAgora} — confirme.`
      : 'O relatório de antibióticos não trouxe o setor. Anote onde o paciente está, ou marque "Não está internado".')
    : null;
  const blocoLocal = el('div', { class: 'linha-campos', style: 'align-items:center' },
    el('span', { style: 'font-weight:600' }, 'Onde está o paciente?'), rotuloSetor,
    el('label', {}, caixaNaoInternado, ' Não está internado'));
  const selAval = el('select', {},
    opcoes.permitirVazio ? el('option', { value: '' }, '— sem decisão —') : null,
    AVALIACOES_ATB.map(o => el('option', { value: o }, o)));
  const selRec = el('select', {}, RECOMENDACOES_ATB.map(o => el('option', { value: o }, o)));
  const campoParecer = el('textarea', { rows: 2, style: 'width:100%', placeholder: 'parecer (opcional)' });
  const no = el('div', { class: 'form-decisao form-decisao-atb' },
    el('div', { class: 'linha-campos' }, el('label', {}, 'Avaliação: ', selAval), el('label', {}, 'Recomendação: ', selRec)),
    campoParecer, avisoSetor, blocoLocal);
  const valores = () => ({ avaliacao: selAval.value, recomendacao: selRec.value, parecer: campoParecer.value,
    local: { setorRelatorio, setor: caixaNaoInternado.checked ? '' : campoSetor.value.trim(), naoInternado: caixaNaoInternado.checked } });
  return {
    no, selAval, selRec, campoParecer, campoSetor, caixaNaoInternado, valores,
    temDecisao: () => !!selAval.value,
    salvar: async () => {
      const v = valores();
      if (!v.avaliacao) return null;
      return salvarAvaliacaoAntibiotico(curso, v.avaliacao, v.recomendacao, v.parecer, opcoes.hoje || hojeISO(), v.local);
    }
  };
}

/* Grava a avaliação do curso. A mesma pessoa avaliando o mesmo curso no mesmo dia por outro
   caminho (aba Antibióticos × tela por paciente) ATUALIZA a avaliação do dia em vez de
   acrescentar outra — é a regra "uma pendência, um registro". */
async function salvarAvaliacaoAntibiotico(curso, avaliacao, recomendacao, parecer, hoje, local) {
  hoje = hoje || hojeISO();
  let resultado = null;
  await comTrava(['antibioticos'], async () => {
    const atual = await lerBanco('antibioticos');
    atual.avaliacoes = atual.avaliacoes || [];
    const mesma = atual.avaliacoes.find(a => normalizarProntuario(a.Prontuario) === normalizarProntuario(curso.Prontuario)
      && normalizarTexto(a.Antibiotico) === normalizarTexto(curso.Antibiotico)
      && String(a.DataDados || '').slice(0, 10) === hoje
      && normalizarTexto(a.Avaliador) === normalizarTexto(app.usuario));
    const linha = {
      ID_Prescricao: curso.ultima.ID_Prescricao, Prontuario: curso.Prontuario,
      Antibiotico: curso.Antibiotico, Indicacao: curso.ultima.Indicacao || '',
      Avaliacao: avaliacao, Recomendacao: recomendacao, ParecerTexto: parecer || '',
      Avaliador: app.usuario, DataDados: hoje, CriadoEm: agoraCurto()
    };
    if (local) {
      linha.SetorRelatorio = local.setorRelatorio || String(curso.Setor || '').trim();
      linha.SetorConferido = local.naoInternado ? '' : String(local.setor || '').trim();
      linha.NaoInternado = local.naoInternado ? 'S' : '';
    }
    /* Foco e origem sugeridos pelo fluxograma da IA (modo servidor), quando houve análise: viram a
       classificação da síndrome tratada pelo protocolo — base para rever os protocolos (03/12/2026). */
    if (curso._ia && curso._ia.decisao) {
      if (curso._ia.decisao.rotuloFoco) linha.Topografia = curso._ia.decisao.rotuloFoco;
      if (curso._ia.decisao.origem) linha.OrigemInfeccao = curso._ia.decisao.origem;
    }
    if (mesma) { Object.assign(mesma, linha); resultado = { atualizada: true, avaliacao: mesma }; }
    else { atual.avaliacoes.push(linha); resultado = { atualizada: false, avaliacao: linha }; }
    await gravarBanco('antibioticos', atual);
  });
  return resultado;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { AVALIACOES_ATB, RECOMENDACOES_ATB, formularioClassificacaoCultura, salvarAvaliacaoCultura,
    formularioAvaliacaoAntibiotico, salvarAvaliacaoAntibiotico, opcoesCirurgiasIsc, opcoesCulturasAgente, selectDeOpcoes };
}
