/* Aba Atas (15/12/2026): recebe as atas do miniaplicativo de atas (JSON), e o centro da aba é a
   EDIÇÃO — a ata vem de transcrição e sai sem detalhe (quem faz o quê, até quando; nome trocado).
   Fluxo: importar → conferir e corrigir (cabeçalho, participantes, seções, decisões, encaminhamentos)
   → aprovar → acompanhar os encaminhamentos. Regras puras em atas.js; banco em atas.xlsx. */

function _ataDataBR(d) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; }

/* "adiado 2× (era 10/12/2026)": o prazo remarcado deixa rastro. */
function _ataSeloAdiado(t) {
  const n = Number(t.Adiamentos) || 0;
  return n ? el('div', { class: 'selo selo-alerta' }, `adiado ${n}×` + (t.PrazoOriginal ? ` (era ${_ataDataBR(t.PrazoOriginal)})` : '')) : null;
}
function _ataResultadoDaRevisao(r) {
  if (r.resultado === 'concluída') return 'concluído';
  if (r.resultado === 'cancelada') return 'cancelado';
  return 'continua' + (r.prazo ? `, prazo ${_ataDataBR(r.prazo)}` : ', sem prazo');
}

async function _atasGravar(alterar) {
  return comTrava(['atas'], async () => {
    const banco = await lerBanco('atas');
    const saida = await alterar(banco);
    await gravarBanco('atas', banco);
    return saida;
  });
}

async function montarAtas(conteudo) {
  conteudo.append(el('h1', {}, 'Atas de reunião'));
  const area = el('div', {});
  conteudo.append(area);
  let banco = { atas: [], participantes: [], secoes: [], tarefas: [] };
  async function recarregar() {
    try { banco = await lerBanco('atas'); }
    catch (e) { banco = { atas: [], participantes: [], secoes: [], tarefas: [] }; }
    for (const aba of ['atas', 'participantes', 'secoes', 'tarefas']) banco[aba] = banco[aba] || [];
  }
  await recarregar();
  const comissoes = () => [...new Set(banco.atas.map(a => String(a.Comissao || '').trim()).filter(Boolean))].sort();

  /* ---------- lista ---------- */
  function lista(aviso) {
    area.replaceChildren();
    const msg = el('p', { class: 'texto-suave' }, aviso || '');
    const arquivo = el('input', { type: 'file', accept: '.json,application/json', multiple: 'multiple', style: 'display:none' });
    arquivo.addEventListener('change', async () => {
      const arquivos = [...arquivo.files]; arquivo.value = '';
      if (!arquivos.length) return;
      await recarregar();
      /* um arquivo: abre direto no editor para conferir; vários: entram como rascunho na lista */
      const lidas = [];
      for (const f of arquivos) {
        const lida = lerAtaJSON(await f.text());
        if (lida.erro) { msg.textContent = `${f.name}: ${lida.erro}`; msg.className = 'aviso-erro-texto'; return; }
        lidas.push(lida);
      }
      if (lidas.length === 1) return importarUma(lidas[0]);
      let novas = 0, repetidas = 0;
      try {
        await _atasGravar(b => {
          for (const lida of lidas) {
            if (ataJaImportada(b, lida.ata.IdOrigem)) { repetidas++; continue; }
            gravarAtaNoBanco(b, { ...lida, ata: { ...lida.ata, ImportadoPor: app.usuario, ImportadoEm: agoraCurto() } }, app.usuario, agoraCurto());
            novas++;
          }
        });
      } catch (e) { msg.textContent = 'Não foi possível gravar: ' + e.message; msg.className = 'aviso-erro-texto'; return; }
      await recarregar();
      lista(`${novas} ata(s) importada(s) como rascunho` + (repetidas ? `; ${repetidas} já estava(m) no banco e não foi(ram) alterada(s).` : '.'));
    });

    area.append(el('div', { class: 'cartao' },
      el('p', {}, 'As atas chegam do miniaplicativo de atas (arquivo .json). Cada uma entra como ',
        el('b', {}, 'rascunho'), ': confira o texto, acerte quem faz o quê e os prazos, e só então aprove.'),
      el('div', { class: 'linha-botoes' },
        el('button', { class: 'botao-primario', onclick: () => arquivo.click() }, 'Importar ata (.json)'),
        el('button', { class: 'botao-secundario', onclick: () => editor({
          ata: { Titulo: '', Comissao: '', Local: '', Data: hojeISO(), HoraInicio: '', HoraFim: '', Pauta: '', Resumo: '', Status: 'rascunho' },
          participantes: [], secoes: [], tarefas: [] }, { nova: true }) }, 'Nova ata em branco')),
      arquivo, msg));

    /* encaminhamentos em aberto de todas as atas */
    const abertos = encaminhamentosAbertos(banco, hojeISO());
    if (abertos.length) {
      const atrasados = abertos.filter(x => x.situacao === 'atrasado').length;
      area.append(el('div', { class: 'cartao' },
        el('h3', {}, `Encaminhamentos em aberto (${abertos.length})` + (atrasados ? ` — ${atrasados} atrasado(s)` : '')),
        el('table', { class: 'tabela' },
          el('thead', {}, el('tr', {}, ['Prazo', 'O que fazer', 'Responsável', 'Reunião', ''].map(c => el('th', {}, c)))),
          el('tbody', {}, abertos.map(x => el('tr', {},
            el('td', {}, x.tarefa.Prazo ? _ataDataBR(x.tarefa.Prazo) : '—',
              x.situacao === 'atrasado' ? el('span', { class: 'selo selo-alerta' }, ' atrasado') : (x.situacao === 'hoje' ? el('span', { class: 'selo' }, ' hoje') : null)),
            el('td', {}, x.tarefa.Descricao, _ataSeloAdiado(x.tarefa)),
            el('td', {}, x.tarefa.Responsavel || el('span', { class: 'selo selo-alerta' }, 'a definir')),
            el('td', {}, el('a', { href: '#', onclick: ev => { ev.preventDefault(); abrir(x.ata.ID_Ata); } },
              `${_ataDataBR(x.ata.Data)} · ${x.ata.Titulo}`),
              x.ata.Status !== 'aprovada' ? el('span', { class: 'texto-suave' }, ' (rascunho)') : null),
            el('td', {}, el('button', { class: 'botao-secundario', onclick: () => concluir(x.tarefa.ID_Tarefa) }, 'Concluir')))))),
        cartaoCobrar(abertos)));
    }

    /* reuniões */
    const selComissao = el('select', {}, el('option', { value: '' }, 'todas as comissões'), comissoes().map(c => el('option', { value: c }, c)));
    const busca = el('input', { type: 'search', placeholder: 'buscar no título, resumo, seções e encaminhamentos', style: 'min-width:340px' });
    const corpo = el('tbody', {});
    const vazio = el('p', { class: 'texto-suave' }, '');
    function desenhar() {
      const termo = normalizarTexto(busca.value || '');
      const linhas = banco.atas.filter(a => {
        if (selComissao.value && String(a.Comissao || '').trim() !== selComissao.value) return false;
        if (!termo) return true;
        const texto = [a.Titulo, a.Comissao, a.Local, a.Pauta, a.Resumo,
          ...banco.secoes.filter(s => s.ID_Ata === a.ID_Ata).map(s => `${s.Titulo} ${s.Texto} ${s.Decisoes}`),
          ...banco.tarefas.filter(t => t.ID_Ata === a.ID_Ata).map(t => `${t.Descricao} ${t.Responsavel}`)].join(' ');
        return normalizarTexto(texto).includes(termo);
      }).sort((a, b) => String(b.Data || '').localeCompare(String(a.Data || '')) || String(b.ID_Ata).localeCompare(String(a.ID_Ata)));
      corpo.replaceChildren(...linhas.map(a => {
        const tarefas = banco.tarefas.filter(t => t.ID_Ata === a.ID_Ata);
        const emAberto = tarefas.filter(t => situacaoDoPrazo(t, hojeISO())).length;
        return el('tr', { class: 'linha-clicavel', onclick: () => abrir(a.ID_Ata) },
          el('td', {}, _ataDataBR(a.Data) || '—'),
          el('td', {}, a.Titulo),
          el('td', {}, a.Comissao || el('span', { class: 'texto-suave' }, 'a informar')),
          el('td', {}, a.Status === 'aprovada' ? 'aprovada' : el('span', { class: 'selo selo-alerta' }, 'rascunho — conferir')),
          el('td', {}, tarefas.length ? `${emAberto} em aberto de ${tarefas.length}` : '—'));
      }));
      vazio.textContent = linhas.length ? '' : (banco.atas.length ? 'Nenhuma ata com esse filtro.' : 'Nenhuma ata ainda. Importe o arquivo .json que o miniaplicativo de atas gera.');
    }
    selComissao.addEventListener('change', desenhar);
    busca.addEventListener('input', aoPararDeDigitar(desenhar));
    area.append(el('div', { class: 'cartao' },
      el('h3', {}, 'Reuniões'),
      el('div', { class: 'linha-campos' }, el('label', {}, 'Comissão: ', selComissao), busca),
      el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {}, ['Data', 'Reunião', 'Comissão', 'Situação', 'Encaminhamentos'].map(c => el('th', {}, c)))), corpo),
      vazio));
    desenhar();
  }

  /* Cobrar quem não usa o aplicativo: texto pronto com os itens em aberto da pessoa, para copiar
     e mandar por WhatsApp ou e-mail. Nada é enviado daqui. */
  function cartaoCobrar(abertos) {
    const grupos = abertosPorResponsavel(abertos).filter(g => g.responsavel);
    if (!grupos.length) return null;
    const saida = el('div', {});
    return el('div', { class: 'ata-cobrar' },
      el('p', { class: 'texto-suave' }, 'Cobrar por responsável (monta o texto para você copiar e enviar; o aplicativo não envia nada):'),
      el('div', { class: 'linha-botoes', style: 'margin-top:4px' }, grupos.map(g => el('button', { class: 'botao-secundario', onclick: () => {
        const caixa = el('textarea', { rows: String(Math.min(14, g.itens.length + 6)), class: 'ata-texto' });
        caixa.value = textoDeCobranca(g.responsavel, g.itens);
        const aviso = el('span', { class: 'texto-suave' }, '');
        saida.replaceChildren(caixa, el('div', { class: 'linha-botoes', style: 'margin-top:6px' },
          el('button', { class: 'botao-primario', onclick: async () => {
            try { await navigator.clipboard.writeText(caixa.value); aviso.textContent = 'Copiado.'; }
            catch (e) { caixa.select(); aviso.textContent = 'Selecionado — use Ctrl+C para copiar.'; }
          } }, 'Copiar texto'), aviso));
      } }, `${g.responsavel} (${g.itens.length})`))),
      saida);
  }

  async function concluir(idTarefa) {
    try {
      await _atasGravar(b => {
        const t = (b.tarefas || []).find(x => x.ID_Tarefa === idTarefa);
        if (t) { t.Status = 'concluída'; t.ConcluidaEm = hojeISO(); }
      });
    } catch (e) { return lista('Não foi possível gravar: ' + e.message); }
    await recarregar(); lista();
  }

  function abrir(idAta) {
    const conjunto = ataDoBanco(banco, idAta);
    if (!conjunto) return lista('Essa ata não está mais no banco.');
    editor(JSON.parse(JSON.stringify(conjunto)), {});
  }

  /* Um arquivo só: abre no editor ANTES de gravar. Se a reunião já foi importada, mostra a que
     está no banco (com as correções já feitas) e oferece trocar pelo arquivo. */
  function importarUma(lida) {
    const existente = ataJaImportada(banco, lida.ata.IdOrigem);
    if (existente) {
      const conjunto = JSON.parse(JSON.stringify(ataDoBanco(banco, existente.ID_Ata)));
      return editor(conjunto, { reimportada: lida });
    }
    editor({ ...lida, ata: { ...lida.ata, ImportadoPor: app.usuario, ImportadoEm: agoraCurto() } }, { nova: true, doArquivo: true });
  }

  /* ---------- editor ---------- */
  function editor(conjunto, opcoes) {
    area.replaceChildren();
    const ata = conjunto.ata;
    let sujo = !!opcoes.doArquivo;
    const marcar = () => { sujo = true; };
    const revisao = new Map();   /* ID_Tarefa → { resultado, prazo, motivo }: decidido nesta tela, aplicado ao salvar */
    const aprovada = ata.Status === 'aprovada';
    const msg = el('p', { class: 'texto-suave' }, '');
    const campo = (obj, chave, attrs) => {
      const c = el('input', { type: 'text', ...(attrs || {}) });
      c.value = obj[chave] || '';
      c.addEventListener('input', () => { obj[chave] = c.value; marcar(); atualizarConferencia(); });
      if (obj === ata && (chave === 'Comissao' || chave === 'Data')) c.addEventListener('change', () => desenharPendencias());
      return c;
    };
    const texto = (obj, chave, linhas, dica) => {
      const c = el('textarea', { rows: String(linhas || 3), placeholder: dica || '', class: 'ata-texto' });
      c.value = obj[chave] || '';
      c.addEventListener('input', () => { obj[chave] = c.value; marcar(); });
      return c;
    };

    /* cabeçalho */
    const listaComissoes = el('datalist', { id: 'ata-comissoes' }, [...new Set([...comissoes(), 'CCIH', 'Núcleo de Segurança do Paciente'])].map(c => el('option', { value: c })));
    const cabecalho = el('div', { class: 'cartao' },
      el('h3', {}, 'Reunião'),
      el('div', { class: 'edicao-campos' },
        el('label', { style: 'grid-column: 1 / -1' }, 'Título', campo(ata, 'Titulo')),
        el('label', {}, 'Comissão ou serviço', campo(ata, 'Comissao', { list: 'ata-comissoes', placeholder: 'ex.: CCIH' })), listaComissoes,
        el('label', {}, 'Local', campo(ata, 'Local')),
        el('label', {}, 'Data', campo(ata, 'Data', { type: 'date' })),
        el('label', {}, 'Início', campo(ata, 'HoraInicio', { type: 'time' })),
        el('label', {}, 'Fim', campo(ata, 'HoraFim', { type: 'time' })),
        el('label', { style: 'grid-column: 1 / -1' }, 'Pauta (um assunto por linha)', texto(ata, 'Pauta', 2)),
        el('label', { style: 'grid-column: 1 / -1' }, 'Resumo (um ponto por linha)', texto(ata, 'Resumo', 5))));

    /* participantes */
    const corpoPart = el('tbody', {});
    const nomesDosPresentes = el('datalist', { id: 'ata-nomes' });
    function atualizarNomes() {
      nomesDosPresentes.replaceChildren(...conjunto.participantes.filter(p => String(p.Nome || '').trim()).map(p => el('option', { value: p.Nome.trim() })));
    }
    function desenharParticipantes() {
      corpoPart.replaceChildren(...conjunto.participantes.map((p, i) => {
        const presente = el('select', {}, el('option', { value: 'S' }, 'presente'), el('option', { value: 'N' }, 'ausente'));
        presente.value = p.Presente === 'N' ? 'N' : 'S';
        presente.addEventListener('change', () => { p.Presente = presente.value; marcar(); atualizarConferencia(); });
        const nome = campo(p, 'Nome', { placeholder: 'nome' });
        nome.addEventListener('input', () => { atualizarNomes(); desenharAvisosDasTarefas(); });
        return el('tr', {}, el('td', {}, nome), el('td', {}, campo(p, 'Funcao', { placeholder: 'função' })),
          el('td', {}, campo(p, 'Lotacao', { placeholder: 'setor ou serviço' })), el('td', {}, presente),
          el('td', {}, el('button', { class: 'botao-secundario', title: 'Tirar da lista', onclick: () => { conjunto.participantes.splice(i, 1); marcar(); desenharParticipantes(); desenharAvisosDasTarefas(); atualizarConferencia(); } }, '✕')));
      }));
      atualizarNomes();
    }
    const cartaoPart = el('div', { class: 'cartao' },
      el('h3', {}, 'Participantes'),
      el('table', { class: 'tabela ata-tabela' }, el('thead', {}, el('tr', {}, ['Nome', 'Função', 'Setor', '', ''].map(c => el('th', {}, c)))), corpoPart),
      nomesDosPresentes,
      el('div', { class: 'linha-botoes' }, el('button', { class: 'botao-secundario', onclick: () => { conjunto.participantes.push({ Nome: '', Funcao: '', Lotacao: '', Presente: 'S' }); marcar(); desenharParticipantes(); } }, '+ participante')));

    /* seções */
    const areaSecoes = el('div', {});
    function desenharSecoes() {
      areaSecoes.replaceChildren(...conjunto.secoes.map((s, i) => el('div', { class: 'ata-secao' },
        el('div', { class: 'linha-campos' },
          el('b', {}, `${i + 1}.`), campo(s, 'Titulo', { placeholder: 'título do assunto', style: 'flex:1;min-width:260px' }),
          el('button', { class: 'botao-secundario', title: 'Subir', disabled: i === 0 ? 'disabled' : null, onclick: () => { conjunto.secoes.splice(i - 1, 0, conjunto.secoes.splice(i, 1)[0]); marcar(); desenharSecoes(); } }, '↑'),
          el('button', { class: 'botao-secundario', title: 'Descer', disabled: i === conjunto.secoes.length - 1 ? 'disabled' : null, onclick: () => { conjunto.secoes.splice(i + 1, 0, conjunto.secoes.splice(i, 1)[0]); marcar(); desenharSecoes(); } }, '↓'),
          el('button', { class: 'botao-secundario', title: 'Excluir o assunto', onclick: () => { if (!(s.Texto || s.Decisoes) || confirm('Excluir este assunto da ata?')) { conjunto.secoes.splice(i, 1); marcar(); desenharSecoes(); } } }, '✕')),
        el('label', { class: 'ata-rotulo' }, 'O que foi discutido', texto(s, 'Texto', 6)),
        el('label', { class: 'ata-rotulo' }, 'Decisões (uma por linha)', texto(s, 'Decisoes', 4)))));
    }
    const cartaoSecoes = el('div', { class: 'cartao' },
      el('h3', {}, 'Assuntos tratados'), areaSecoes,
      el('div', { class: 'linha-botoes' }, el('button', { class: 'botao-secundario', onclick: () => { conjunto.secoes.push({ Titulo: '', Texto: '', Decisoes: '' }); marcar(); desenharSecoes(); } }, '+ assunto')));

    /* encaminhamentos */
    const corpoTar = el('tbody', {});
    const avisosTar = [];
    function desenharAvisosDasTarefas() {
      conjunto.tarefas.forEach((t, i) => {
        const alvo = avisosTar[i]; if (!alvo) return;
        const aberta = !!situacaoDoPrazo(t, hojeISO());
        const sit = aberta ? situacaoDoResponsavel(t.Responsavel, conjunto.participantes) : '';
        alvo.textContent = sit === 'sem responsável' ? 'definir quem faz' : (sit ? 'não está entre os participantes' : '');
      });
    }
    function desenharTarefas() {
      avisosTar.length = 0;
      corpoTar.replaceChildren(...conjunto.tarefas.map((t, i) => {
        const descricao = el('textarea', { rows: '2', class: 'ata-texto' }); descricao.value = t.Descricao || '';
        descricao.addEventListener('input', () => { t.Descricao = descricao.value; marcar(); });
        const resp = campo(t, 'Responsavel', { list: 'ata-nomes', placeholder: 'quem faz' });
        resp.addEventListener('input', desenharAvisosDasTarefas);
        const aviso = el('div', { class: 'selo selo-alerta' }, ''); avisosTar[i] = aviso;
        const estado = el('select', {}, ATA_ESTADOS_TAREFA.map(e => el('option', { value: e }, e)));
        estado.value = ATA_ESTADOS_TAREFA.includes(t.Status) ? t.Status : 'pendente';
        estado.addEventListener('change', () => {
          t.Status = estado.value; t.ConcluidaEm = estado.value === 'concluída' ? (t.ConcluidaEm || hojeISO()) : '';
          marcar(); desenharAvisosDasTarefas(); atualizarConferencia();
        });
        return el('tr', {},
          el('td', { style: 'width:44%' }, descricao),
          el('td', {}, resp, aviso),
          el('td', {}, campo(t, 'Prazo', { type: 'date' }), _ataSeloAdiado(t)),
          el('td', {}, estado),
          el('td', {}, campo(t, 'Observacao', { placeholder: 'andamento' })),
          el('td', {}, el('button', { class: 'botao-secundario', title: 'Excluir o encaminhamento', onclick: () => { if (confirm('Excluir este encaminhamento?')) { conjunto.tarefas.splice(i, 1); marcar(); desenharTarefas(); atualizarConferencia(); } } }, '✕')));
      }));
      desenharAvisosDasTarefas();
    }
    const cartaoTar = el('div', { class: 'cartao' },
      el('h3', {}, 'Encaminhamentos'),
      el('p', { class: 'texto-suave' }, 'O que ficou combinado, quem faz e até quando. O responsável pode ser escolhido entre os participantes ou digitado.'),
      el('table', { class: 'tabela ata-tabela' }, el('thead', {}, el('tr', {}, ['O que fazer', 'Responsável', 'Prazo', 'Situação', 'Andamento', ''].map(c => el('th', {}, c)))), corpoTar),
      el('div', { class: 'linha-botoes' }, el('button', { class: 'botao-secundario', onclick: () => { conjunto.tarefas.push({ Descricao: '', Responsavel: '', Prazo: '', Status: 'pendente', ConcluidaEm: '', Observacao: '' }); marcar(); desenharTarefas(); atualizarConferencia(); } }, '+ encaminhamento')));

    /* pendências das reuniões anteriores da mesma comissão: o ciclo fecha aqui */
    const cartaoPend = el('div', { class: 'cartao' });
    function desenharPendencias() {
      const aRever = pendenciasParaRever(banco, ata);
      const revistas = pendenciasRevistasNaAta(banco, ata.ID_Ata);
      for (const id of [...revisao.keys()]) if (!aRever.some(x => x.tarefa.ID_Tarefa === id)) revisao.delete(id);
      cartaoPend.replaceChildren(el('h3', {}, 'Pendências das reuniões anteriores'));
      if (!String(ata.Comissao || '').trim()) {
        cartaoPend.append(el('p', { class: 'texto-suave' }, 'Informe a comissão (no alto) para o aplicativo trazer o que ficou em aberto das reuniões anteriores dela.'));
        return;
      }
      if (!aRever.length && !revistas.length) {
        cartaoPend.append(el('p', { class: 'texto-suave' }, `Nenhum encaminhamento em aberto das reuniões anteriores de "${ata.Comissao}".`));
        return;
      }
      if (aRever.length) {
        cartaoPend.append(el('p', { class: 'texto-suave' }, 'Para cada item, diga o que a reunião decidiu. A mudança é feita no encaminhamento da ata de origem ao salvar esta ata; o que ficar "sem revisão" continua em aberto como está.'),
          el('table', { class: 'tabela ata-tabela' },
            el('thead', {}, el('tr', {}, ['Encaminhamento', 'Responsável', 'Prazo', 'Nesta reunião', 'Novo prazo / motivo'].map(c => el('th', {}, c)))),
            el('tbody', {}, aRever.map(x => {
              const t = x.tarefa, d = revisao.get(t.ID_Tarefa) || { resultado: '', prazo: '', motivo: '' };
              const sel = el('select', {}, [['', 'sem revisão'], ['concluída', 'concluído'], ['continua', 'continua'], ['cancelada', 'cancelado']].map(([v, r]) => el('option', { value: v }, r)));
              sel.value = d.resultado;
              const prazo = el('input', { type: 'date' }); prazo.value = d.prazo || '';
              const motivo = el('input', { type: 'text', placeholder: 'motivo' }); motivo.value = d.motivo || '';
              const extra = el('div', {});
              const guardar = () => {
                if (!sel.value) revisao.delete(t.ID_Tarefa);
                else revisao.set(t.ID_Tarefa, { resultado: sel.value, prazo: prazo.value, motivo: motivo.value });
                marcar();
              };
              const mostrar = () => {
                motivo.placeholder = sel.value === 'cancelada' ? 'motivo (obrigatório)' : 'observação (opcional)';
                extra.replaceChildren(...(sel.value === 'continua' ? [prazo, motivo] : (sel.value ? [motivo] : [])));
              };
              sel.addEventListener('change', () => { mostrar(); guardar(); });
              prazo.addEventListener('input', guardar); motivo.addEventListener('input', guardar);
              mostrar();
              const sit = situacaoDoPrazo(t, hojeISO());
              return el('tr', {},
                el('td', {}, t.Descricao, el('div', { class: 'texto-suave' }, `${_ataDataBR(x.ata.Data)} · ${x.ata.Titulo}`)),
                el('td', {}, t.Responsavel || 'a definir'),
                el('td', {}, t.Prazo ? _ataDataBR(t.Prazo) : '—', sit === 'atrasado' ? el('span', { class: 'selo selo-alerta' }, ' atrasado') : null, _ataSeloAdiado(t)),
                el('td', {}, sel), el('td', {}, extra));
            }))));
      }
      if (revistas.length) {
        cartaoPend.append(el('p', {}, el('b', {}, 'Já revistas nesta reunião:')),
          el('ul', {}, revistas.map(r => el('li', {}, `${r.tarefa.Descricao} (${r.tarefa.Responsavel || 'a definir'}) — `,
            el('b', {}, _ataResultadoDaRevisao(r)), r.motivo ? ` — ${r.motivo}` : ''))));
      }
    }

    /* conferência + ações */
    const conferencia = el('div', {});
    function atualizarConferencia() {
      const avisos = conferenciaDaAta(ata, conjunto.participantes, conjunto.secoes, conjunto.tarefas);
      conferencia.replaceChildren(avisos.length
        ? el('div', {}, el('b', {}, 'A conferir antes de aprovar:'), el('ul', {}, avisos.map(a => el('li', {}, a))))
        : el('p', { class: 'texto-suave' }, 'Nada pendente na conferência automática. Leia o texto: ela não confere o conteúdo.'));
    }

    async function salvar(mudancas) {
      if (!String(ata.Titulo || '').trim()) { msg.textContent = 'Dê um título à reunião antes de salvar.'; msg.className = 'aviso-erro-texto'; return false; }
      const novoCabecalho = { ...ata, ...(mudancas || {}) };
      const decisoes = [...revisao.entries()].map(([ID_Tarefa, d]) => ({ ID_Tarefa, ...d }));
      const semMotivo = decisoes.filter(d => d.resultado === 'cancelada' && !String(d.motivo || '').trim()).length;
      if (semMotivo) { msg.textContent = `Diga o motivo de ${semMotivo} pendência(s) cancelada(s) antes de salvar.`; msg.className = 'aviso-erro-texto'; window.scrollTo(0, 0); return false; }
      try {
        const id = await _atasGravar(b => {
          const idAta = gravarAtaNoBanco(b, { ...conjunto, ata: novoCabecalho }, app.usuario, agoraCurto());
          aplicarRevisaoDePendencias(b, idAta, novoCabecalho.Data || hojeISO(), decisoes);
          return idAta;
        });
        await recarregar();
        sujo = false;
        editor(JSON.parse(JSON.stringify(ataDoBanco(banco, id))), { salvo: true });
        return true;
      } catch (e) { msg.textContent = 'Não foi possível gravar: ' + e.message; msg.className = 'aviso-erro-texto'; return false; }
    }
    const voltar = () => { if (!sujo || confirm('Há alterações não salvas nesta ata. Sair sem salvar?')) lista(); };

    const selo = aprovada
      ? el('span', {}, `Aprovada por ${ata.AprovadoPor || '—'} em ${ata.AprovadoEm || '—'}.`)
      : el('span', { class: 'selo selo-alerta' }, opcoes.nova ? 'Ainda não gravada — confira e salve.' : 'Rascunho — falta conferir e aprovar.');
    const topo = el('div', { class: 'cartao cartao-detalhe' },
      el('div', { class: 'linha-botoes', style: 'margin-top:0' },
        el('button', { class: 'botao-secundario', onclick: voltar }, '← Voltar às atas'),
        el('button', { class: 'botao-primario', onclick: () => salvar() }, 'Salvar'),
        aprovada
          ? el('button', { class: 'botao-secundario', onclick: () => salvar({ Status: 'rascunho', AprovadoPor: '', AprovadoEm: '' }) }, 'Voltar a rascunho')
          : el('button', { class: 'botao-secundario', onclick: () => {
            const avisos = conferenciaDaAta(ata, conjunto.participantes, conjunto.secoes, conjunto.tarefas);
            if (avisos.length && !confirm('Ainda há pontos a conferir:\n\n• ' + avisos.join('\n• ') + '\n\nAprovar mesmo assim?')) return;
            salvar({ Status: 'aprovada', AprovadoPor: app.usuario, AprovadoEm: agoraCurto() });
          } }, 'Salvar e aprovar'),
        el('button', { class: 'botao-secundario', onclick: () => imprimirAta(conjunto, msg, pendenciasRevistasNaAta(banco, ata.ID_Ata)) }, 'Imprimir'),
        ata.ID_Ata ? el('button', { class: 'botao-secundario', onclick: async () => {
          if (!confirm(`Excluir a ata "${ata.Titulo}" e os encaminhamentos dela? Isso não pode ser desfeito.`)) return;
          try { await _atasGravar(b => excluirAtaDoBanco(b, ata.ID_Ata)); } catch (e) { msg.textContent = 'Não foi possível excluir: ' + e.message; return; }
          await recarregar(); lista('Ata excluída.');
        } }, 'Excluir ata') : null),
      el('p', {}, selo, opcoes.salvo ? el('span', { class: 'texto-suave' }, '  Gravado.') : null,
        ata.Origem ? el('span', { class: 'texto-suave' }, `  Origem: ${ata.Origem}.`) : null),
      conferencia, msg);

    if (opcoes.reimportada) {
      topo.append(el('div', { class: 'aviso-erro-texto' },
        'Esta reunião já estava no banco: o que aparece abaixo é a ata guardada, com as correções já feitas. ',
        el('button', { class: 'botao-secundario', onclick: () => {
          if (!confirm('Trocar a ata guardada pela do arquivo? As correções feitas aqui serão perdidas.')) return;
          const l = opcoes.reimportada;
          editor({ ...l, ata: { ...l.ata, ID_Ata: ata.ID_Ata, Comissao: l.ata.Comissao || ata.Comissao, ImportadoPor: app.usuario, ImportadoEm: agoraCurto() } }, { doArquivo: true });
        } }, 'Usar a do arquivo')));
    }

    area.append(topo, cabecalho, cartaoPart, cartaoPend, cartaoSecoes, cartaoTar,
      el('div', { class: 'linha-botoes' },
        el('button', { class: 'botao-primario', onclick: () => salvar() }, 'Salvar'),
        el('button', { class: 'botao-secundario', onclick: voltar }, '← Voltar às atas')));
    desenharParticipantes(); desenharPendencias(); desenharSecoes(); desenharTarefas(); atualizarConferencia();
    window.scrollTo(0, 0);
  }

  lista();
}

/* Impressão da ata para assinatura: cabeçalho, presentes, resumo, assuntos com as decisões,
   encaminhamentos e as linhas de assinatura dos presentes. */
function imprimirAta(conjunto, msg, revistas) {
  const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const linhas = t => String(t || '').split('\n').map(l => l.trim()).filter(Boolean);
  const a = conjunto.ata;
  const presentes = conjunto.participantes.filter(p => p.Presente !== 'N' && String(p.Nome || '').trim());
  const ausentes = conjunto.participantes.filter(p => p.Presente === 'N' && String(p.Nome || '').trim());
  const pessoa = p => esc(p.Nome) + ([p.Funcao, p.Lotacao].filter(Boolean).length ? ` (${esc([p.Funcao, p.Lotacao].filter(Boolean).join(', '))})` : '');
  const horario = [a.HoraInicio, a.HoraFim].filter(Boolean).join(' às ');
  const html = '<!doctype html><html><head><meta charset="utf-8">'
    + `<title>Ata — ${esc(a.Titulo)}</title><style>`
    + 'body{font-family:Arial,sans-serif;margin:28px;color:#000;font-size:10.5pt;line-height:1.4}'
    + 'h1{font-size:14pt;margin:0 0 4px}h2{font-size:11.5pt;margin:16px 0 5px;border-bottom:1px solid #999;padding-bottom:2px}'
    + 'h3{font-size:10.5pt;margin:12px 0 3px}.sub{color:#333;margin:0 0 2px}p{margin:4px 0}ul{margin:4px 0 4px 18px;padding:0}'
    + 'table{border-collapse:collapse;width:100%;margin:6px 0}th,td{border:1px solid #999;padding:4px 7px;text-align:left;vertical-align:top}th{background:#eee}'
    + '.assinaturas{display:grid;grid-template-columns:1fr 1fr;gap:34px 40px;margin-top:40px}.assinaturas div{border-top:1px solid #000;padding-top:3px;font-size:9.5pt;break-inside:avoid}'
    + '.rascunho{border:1px solid #000;padding:4px 8px;display:inline-block;margin-bottom:8px;font-weight:bold}'
    + '</style></head><body>'
    + (a.Status === 'aprovada' ? '' : '<div class="rascunho">RASCUNHO — ata ainda não aprovada</div>')
    + `<h1>Ata de reunião${a.Comissao ? ' — ' + esc(a.Comissao) : ''}</h1>`
    + `<p class="sub"><b>${esc(a.Titulo)}</b></p>`
    + `<p class="sub">${[a.Data ? 'Data: ' + esc(a.Data) : '', horario ? 'Horário: ' + esc(horario) : '', a.Local ? 'Local: ' + esc(a.Local) : ''].filter(Boolean).join(' · ')}</p>`
    + (presentes.length ? `<p><b>Presentes:</b> ${presentes.map(pessoa).join('; ')}.</p>` : '')
    + (ausentes.length ? `<p><b>Ausentes:</b> ${ausentes.map(pessoa).join('; ')}.</p>` : '')
    + (linhas(a.Pauta).length ? '<h2>Pauta</h2><ul>' + linhas(a.Pauta).map(l => `<li>${esc(l)}</li>`).join('') + '</ul>' : '')
    + (linhas(a.Resumo).length ? '<h2>Resumo</h2><ul>' + linhas(a.Resumo).map(l => `<li>${esc(l)}</li>`).join('') + '</ul>' : '')
    + ((revistas || []).length ? '<h2>Pendências das reuniões anteriores</h2><table><thead><tr><th>Encaminhamento</th><th>Responsável</th><th>Reunião de origem</th><th>Situação</th></tr></thead><tbody>'
      + revistas.map(r => `<tr><td>${esc(r.tarefa.Descricao)}</td><td>${esc(r.tarefa.Responsavel || 'a definir')}</td><td>${esc(r.ata ? r.ata.Data : '')}</td><td>${esc(_ataResultadoDaRevisao(r))}${r.motivo ? ' — ' + esc(r.motivo) : ''}</td></tr>`).join('')
      + '</tbody></table>' : '')
    + (conjunto.secoes.length ? '<h2>Assuntos tratados</h2>' + conjunto.secoes.map((s, i) =>
      `<h3>${i + 1}. ${esc(s.Titulo)}</h3>` + linhas(s.Texto).map(l => `<p>${esc(l)}</p>`).join('')
      + (linhas(s.Decisoes).length ? '<p><b>Decisões:</b></p><ul>' + linhas(s.Decisoes).map(l => `<li>${esc(l)}</li>`).join('') + '</ul>' : '')).join('') : '')
    + (conjunto.tarefas.length ? '<h2>Encaminhamentos</h2><table><thead><tr><th>O que fazer</th><th>Responsável</th><th>Prazo</th><th>Situação</th></tr></thead><tbody>'
      + conjunto.tarefas.map(t => `<tr><td>${esc(t.Descricao)}</td><td>${esc(t.Responsavel || 'a definir')}</td><td>${esc(t.Prazo || '—')}</td><td>${esc(t.Status || 'pendente')}</td></tr>`).join('')
      + '</tbody></table>' : '')
    + (presentes.length ? '<div class="assinaturas">' + presentes.map(p => `<div>${esc(p.Nome)}</div>`).join('') + '</div>' : '')
    + '</body></html>';
  const janela = window.open('', '_blank');
  if (!janela) { if (msg) msg.textContent = 'O navegador bloqueou a janela de impressão — libere pop-ups para este aplicativo.'; return; }
  janela.document.write(datasParaBR(html));
  janela.document.close();
  janela.focus();
  janela.print();
}
