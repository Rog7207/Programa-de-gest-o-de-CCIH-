/* Aba Importar: assistente de importação de relatórios externos em 5 passos. */

const PASSOS = ['Arquivo', 'Mapeamento', 'Validação', 'Prévia', 'Conclusão'];
let imp = null;

function montarImportar(conteudo) {
  imp = { passo: 0 };
  conteudo.append(el('h1', {}, 'Importar relatório'));
  imp.barra = el('div', { class: 'passos' });
  imp.area = el('div', {});
  conteudo.append(imp.barra, imp.area);
  irParaPasso(0);
}

function irParaPasso(n) {
  imp.passo = n;
  imp.barra.replaceChildren(...PASSOS.map((p, i) => el('div', {
    class: 'passo' + (i === n ? ' passo-atual' : i < n ? ' passo-feito' : '')
  }, `${i + 1}. ${p}`)));
  imp.area.replaceChildren();
  [renderPasso1, renderPasso2, renderPasso3, renderPasso4, renderPasso5][n]();
}

/* ---- Passo 1: arquivo, cabeçalho e reconhecimento ---- */

/* Lista de conferência das cargas (POP de carregamento, 10/11/2026): o que já entrou hoje,
   nesta semana e neste mês, na ordem do procedimento. Lê cargas.xlsx; sem registro nenhum
   (banco anterior ao registro), mostra "nunca" até a primeira carga registrada. */
function cartaoConferenciaCargas() {
  const caixa = el('div', { class: 'cartao' }, el('h2', {}, 'Conferência das cargas'), el('p', { class: 'texto-suave' }, 'carregando…'));
  const cor = { feita: '#15803d', falta: '#a16207', atrasada: '#b91c1c', nunca: '#6b7280' };
  const texto = s => s.status === 'feita' ? '✓ feita' : s.status === 'falta' ? '○ falta hoje'
    : s.status === 'atrasada' ? `⚠ atrasada (${fmtInt(s.atrasoDias)} ${s.frequencia === 'diaria' ? 'dia(s) útil(eis)' : 'dias'})` : '— nunca registrada';
  const tabela = (titulo, itens) => el('div', {},
    el('h3', {}, titulo),
    el('table', { class: 'tabela' },
      el('thead', {}, el('tr', {}, ['#', 'Relatório', 'Tasy', 'Última carga', 'Situação'].map(c => el('th', {}, c)))),
      el('tbody', {}, itens.map(s => el('tr', {},
        el('td', {}, String(s.ordem)), el('td', {}, s.rotulo), el('td', {}, s.tasy || '—'),
        el('td', {}, s.ultima ? s.ultima.split('-').reverse().join('/') : '—'),
        el('td', { style: `font-weight:600;color:${cor[s.status]}` }, texto(s)))))));
  (async () => {
    try {
      const banco = await lerBanco('cargas').catch(() => ({ cargas: [] }));
      const sit = situacaoDasCargas(banco.cargas || [], hojeISO());
      const pend = sit.filter(s => s.status !== 'feita').length;
      caixa.replaceChildren(
        el('h2', {}, 'Conferência das cargas' + (pend ? ` — ${fmtInt(pend)} pendente(s)` : ' — tudo em dia')),
        el('p', { class: 'texto-suave' }, 'Na ordem do procedimento de carregamento (manual de procedimentos, POP-01 e POP-02). '
          + 'Dia útil sem carga vira "falta hoje"; dois ou mais, "atrasada". Fim de semana não conta.'),
        tabela('Carga diária', sit.filter(s => s.frequencia === 'diaria')),
        tabela('Carga semanal (segunda-feira)', sit.filter(s => s.frequencia === 'semanal')),
        tabela('Carga mensal (primeira segunda-feira do mês)', sit.filter(s => s.frequencia === 'mensal')));
    } catch (e) { caixa.replaceChildren(el('p', { class: 'aviso-erro-texto' }, 'Conferência indisponível: ' + e.message)); }
  })();
  return caixa;
}

function renderPasso1() {
  const entrada = el('input', { type: 'file', accept: '.xlsx,.xls,.csv,.txt,.dbf,.pdf', style: 'display:none' });
  entrada.addEventListener('change', () => { if (entrada.files[0]) processarArquivo(entrada.files[0], 'auto'); });
  const zona = el('div', { class: 'zona-arquivo', onclick: () => entrada.click() },
    el('strong', {}, 'Clique para escolher o relatório'),
    el('p', { class: 'texto-suave' }, 'ou arraste o arquivo até aqui — aceita .xlsx, .xls, .csv, .dbf e .pdf'),
    entrada);
  zona.addEventListener('dragover', e => { e.preventDefault(); zona.classList.add('zona-ativa'); });
  zona.addEventListener('dragleave', () => zona.classList.remove('zona-ativa'));
  zona.addEventListener('drop', e => {
    e.preventDefault(); zona.classList.remove('zona-ativa');
    if (e.dataTransfer.files[0]) processarArquivo(e.dataTransfer.files[0], 'auto');
  });
  imp.area.append(zona);
  imp.area.append(el('div', { class: 'linha-botoes' },
    el('button', { class: 'botao-secundario', onclick: importarLote }, 'Importar uma pasta deste computador (lote)'),
    el('span', { class: 'texto-suave' }, 'cada arquivo com perfil salvo entra sozinho, na ordem do procedimento')));
  /* modo servidor: a pasta de relatórios definida em Configurações (dados-servidor.js) */
  if (typeof cartaoRelatoriosDoServidor === 'function') imp.area.append(cartaoRelatoriosDoServidor());
  imp.detalhes = el('div', {});
  imp.area.append(imp.detalhes);
  if (imp.arquivo) renderDetalhesArquivo();
  else imp.area.append(cartaoConferenciaCargas());
}

/* ---- Importação em lote: varre uma pasta e importa tudo que tem perfil salvo ----
   18/12/2026: a pasta pode ser a do SERVIDOR (definida em Configurações; ver dados-servidor.js)
   ou uma deste computador. Nos dois casos os arquivos são reconhecidos ANTES e entram na ordem
   do procedimento (censo primeiro — ordenarParaImportar); o que não entra sozinho (sem perfil,
   ou relatório com tela própria) ganha o botão "Abrir no importador". */

async function importarLote() {
  let itens = [];
  if (window.showDirectoryPicker) {
    let dir;
    try { dir = await window.showDirectoryPicker(); } catch (e) { return; }
    for await (const entrada of dir.values()) {
      if (entrada.kind === 'file') itens.push({ nome: entrada.name, obter: () => entrada.getFile() });
    }
  } else {
    /* Página servida por http (servidor na rede interna): o navegador não oferece o seletor de
       pasta moderno; o campo de arquivo com "webkitdirectory" faz o mesmo papel. */
    const arquivos = await new Promise(resolver => {
      const campo = el('input', { type: 'file', multiple: true, style: 'display:none' });
      campo.webkitdirectory = true;
      campo.addEventListener('change', () => resolver(Array.from(campo.files || [])));
      campo.addEventListener('cancel', () => resolver([]));
      document.body.append(campo); campo.click(); setTimeout(() => campo.remove(), 60000);
    });
    /* só o primeiro nível da pasta escolhida, como no seletor moderno */
    itens = arquivos.filter(a => String(a.webkitRelativePath || a.name).split('/').length <= 2).map(a => ({ nome: a.name, obter: async () => a }));
    if (!arquivos.length) return;
  }
  await importarListaDeArquivos(itens, 'Pasta deste computador');
}

/* Reconhece o arquivo sem gravar nada: de que tipo é e se entra sozinho. */
async function reconhecerArquivoAutomatico(arquivo) {
  const buffer = new Uint8Array(await arquivo.arrayBuffer());
  if (/\.(csv|txt)$/i.test(arquivo.name) && analisarPacoteCSV(decodificarTexto(buffer, 'auto').texto)) return { tipo: '', automatico: true };
  let bruto, linhaCab;
  if (/\.pdf$/i.test(arquivo.name)) {
    const doPDF = await tabelaDePDF(buffer);
    if (!doPDF) return { tipo: '', automatico: false };
    bruto = { linhas: doPDF.linhas }; linhaCab = 0;
  } else {
    bruto = lerBruto(buffer, arquivo.name, 'auto');
    const tabelaInvasivos = analisarInvasivos(bruto.linhas);
    if (tabelaInvasivos) { bruto = { linhas: tabelaInvasivos }; linhaCab = 0; }
    else linhaCab = detectarCabecalho(bruto.linhas);
  }
  const perfil = config.perfilPorFingerprint(calcularFingerprint((bruto.linhas[linhaCab] || []).map(String)));
  return { tipo: perfil ? perfil.Tipo : '', automatico: !!perfil };
}

/* itens: [{ nome, obter: async () => File, aoImportar?: async (resultado) => {} }] */
async function importarListaDeArquivos(itens, titulo) {
  itens = itens.filter(x => /\.(xlsx|xls|csv|txt|dbf|pdf)$/i.test(x.nome));
  const quadro = el('div', { class: 'cartao' }, el('h2', {}, titulo + ': reconhecendo os arquivos…'));
  imp.detalhes.replaceChildren(quadro);
  for (const item of itens) {
    try { item.arquivo = await item.obter(); Object.assign(item, await reconhecerArquivoAutomatico(item.arquivo)); }
    catch (e) { item.erro = e.message; item.tipo = ''; }
  }
  const fila = ordenarParaImportar(itens);
  const resultados = [];
  for (const [n, item] of fila.entries()) {
    quadro.replaceChildren(el('h2', {}, `${titulo}: importando ${n + 1} de ${fila.length}…`), el('p', { class: 'texto-suave' }, item.nome));
    let r;
    if (item.erro) r = { nome: item.nome, situacao: 'erro: ' + item.erro, falhou: true };
    else if (!item.automatico) r = { nome: item.nome, situacao: 'não entra sozinho (sem perfil salvo, ou relatório com tela própria)', manual: true };
    else {
      try { r = await importarArquivoAutomatico(item.arquivo); }
      catch (e) { r = { nome: item.nome, situacao: 'erro: ' + e.message, falhou: true }; }
    }
    r.item = item;
    resultados.push(r);
    if (item.aoImportar && !r.falhou && !r.manual) { try { await item.aoImportar(r); } catch (e) { /* a marca é só conveniência */ } }
  }
  imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
    el('h2', {}, titulo + ': importação concluída'),
    resultados.length ? el('table', { class: 'tabela' },
      el('thead', {}, el('tr', {}, ['Arquivo', 'Resultado', ''].map(c => el('th', {}, c)))),
      el('tbody', {}, resultados.map(r => el('tr', {},
        el('td', {}, r.nome), el('td', {}, r.situacao),
        el('td', {}, r.manual && r.item.arquivo
          ? el('button', { class: 'botao-secundario', onclick: () => processarArquivo(r.item.arquivo, 'auto') }, 'Abrir no importador') : '')))))
      : el('p', { class: 'texto-suave' }, 'Nenhum arquivo compatível na pasta.'),
    el('p', { class: 'texto-suave' }, 'Os arquivos entraram na ordem do procedimento (censo primeiro). O que não entra sozinho é importado pelo botão ao lado — relatório novo, uma vez só: nas próximas o lote o reconhece.')));
  return resultados;
}

async function importarArquivoAutomatico(arquivo) {
  const buffer = new Uint8Array(await arquivo.arrayBuffer());
  let bruto, linhaCab;
  /* Pacote de miniapp entra direto, sem perfil de importação: o cabeçalho ##ccih-miniapp
     já diz de que miniapp veio e quais abas traz. Sem isto o lote respondia
     "sem perfil" para os arquivos vindos do celular. */
  if (/\.(csv|txt)$/i.test(arquivo.name)) {
    const pacote = analisarPacoteCSV(decodificarTexto(buffer, 'auto').texto);
    if (pacote) {
      const resumo = await ingerirMiniapp(pacote.tipo, pacote.abas, arquivo, true);
      return { nome: arquivo.name, situacao: resumo || 'pacote do miniapp importado' };
    }
  }
  if (/\.pdf$/i.test(arquivo.name)) {
    const doPDF = await tabelaDePDF(buffer);
    if (!doPDF) return { nome: arquivo.name, situacao: 'modelo de PDF não reconhecido' };
    bruto = { linhas: doPDF.linhas };
    linhaCab = 0;
  } else {
    bruto = lerBruto(buffer, arquivo.name, 'auto');
    const tabelaInvasivos = analisarInvasivos(bruto.linhas);
    if (tabelaInvasivos) { bruto = { linhas: tabelaInvasivos }; linhaCab = 0; }
    else linhaCab = detectarCabecalho(bruto.linhas);
  }
  const cabecalhos = (bruto.linhas[linhaCab] || []).map(String);
  const perfil = config.perfilPorFingerprint(calcularFingerprint(cabecalhos));
  if (!perfil) return { nome: arquivo.name, situacao: 'sem perfil — importe manualmente uma vez' };
  /* casa por título E ordem de ocorrência (títulos repetidos, como as duas "Telefone" do 2550) */
  const mapeamento = mapeamentoDoPerfil(cabecalhos, JSON.parse(perfil.MapeamentoJSON || '[]'), bruto.linhas.slice(linhaCab + 1, linhaCab + 40), perfil.Tipo);
  const tipo = perfil.Tipo;
  const definicao = TIPOS_RELATORIO[tipo];
  const { registros } = normalizarLinhas(bruto.linhas, linhaCab, mapeamento, tipo, config.aliases);
  /* Relatório mensal agregado não traz data na tabela — o mês está no nome do arquivo.
     Preenchido aqui, ANTES da validação e da deduplicação, que dependem dele. */
  preencherCompetencia(registros, tipo, bruto.nomeArquivo);
  if (tipo === 'internacoes') preencherNascimentoPelaIdade(registros);
  const validacao = validar(registros, tipo, config.vocabulario);
  const linhasComErro = new Set(validacao.erros.map(e => e.linha));
  let validos = registros.filter(r => !linhasComErro.has(r._linha));
  let naoCirurgias = 0;
  if (tipo === 'cirurgias') {
    const antes = validos.length;
    validos = validos.filter(r => r.Procedimento !== NAO_CIRURGIA);
    naoCirurgias = antes - validos.length;
  }
  if (tipo === 'antibioticos') validos = validos.filter(r => r.Antibiotico !== NAO_ANTIMICROBIANO);
  Object.entries(validacao.termosNovos).forEach(([vocab, termos]) =>
    termos.forEach(t => config.acrescentarVocabulario(vocab, t)));
  const agora = new Date().toISOString().slice(0, 16).replace('T', ' ');

  let semIdentificacao = 0, prontuariosCorrigidos = 0;
  {
    const bancoPac = await lerBanco('pacientes');
    /* Relatório que traz o ATENDIMENTO no campo de prontuário (ex.: leva de culturas de
       ago/2026) criaria um paciente novo por internação — corrige antes de tudo. */
    prontuariosCorrigidos = corrigirProntuarioAtendimento(validos, bancoPac.internacoes || []);
    /* Laudo do laboratório: o número que vem não é prontuário nem atendimento — resolve o
       paciente por nome + data de coleta contra o censo. */
    if (tipo === 'culturas') {
      prontuariosCorrigidos += resolverProntuarioPorNomeEData(validos, bancoPac.pacientes || [], bancoPac.internacoes || []);
    }
    /* Tipos identificados só pelo atendimento (análise de ATB do Tasy): resolve o
       prontuário pelo censo; quem não resolver fica com prontuário vazio, sem pseudo. */
    if (TIPOS_RELATORIO[tipo].resolvePorAtendimento) {
      resolverProntuarioPorAtendimento(validos, bancoPac.internacoes || []);
    }
    /* cirurgias (2550) e internações sem prontuário (391): resolve pelo atendimento, depois pelo
       nome único no cadastro; o resto entra como AT-<atendimento> */
    if (tipo === 'cirurgias' || tipo === 'internacoes') {
      resolverProntuarioPorAtendimento(validos, bancoPac.internacoes || []);
      resolverProntuarioPorNome(validos, bancoPac.pacientes || []);
      /* provisório AT- só para atendimento que o hospital conhece (07/12/2026) */
      const den = await lerBanco('denominadores').catch(() => ({}));
      /* atendimento visto em outro hospital (2536) não entra — a pós-alta ligaria para ele (07/12/2026) */
      const foraVistos = new Set((den.atendimentos_fora || []).map(x => normalizarProntuario(x.Atendimento)));
      validos = validos.filter(r => !foraVistos.has(normalizarProntuario(r.Atendimento)));
      provisorioSoDoHospital(validos, atendimentosDoHospital(bancoPac.internacoes, den.passagem_setor));
      const antes = validos.length;
      validos = validos.filter(r => String(r.Prontuario || '').trim());
      semIdentificacao = antes - validos.length;
    } else if (tipo === 'dispositivos') {
      resolverProntuarioPorNome(validos, bancoPac.pacientes || []);
    }
  }
  return await comTrava([definicao.destino, 'pacientes'], async () => {
    const banco = await lerBanco(definicao.destino);
    if (definicao.modo === 'atualizar_internacoes') {
      const resultado = aplicarAltas(banco.internacoes || [], validos);
      if (resultado.atualizadas) await gravarBanco('pacientes', banco);
      await config.salvar();
      await arquivarOriginal(arquivo, relatorioDaCarga(tipo, mapeamento.map(m => m.destino)), tipo, resultado.atualizadas);
      return { nome: arquivo.name, situacao: `${definicao.rotulo}: ${fmtInt(resultado.atualizadas)} atualizadas, ${fmtInt(resultado.semCorrespondencia)} sem correspondência, ${fmtInt(resultado.semMudanca)} já em dia` };
    }
    let reparadasAntigas = 0;
    if (tipo === 'cirurgias') {
      const bancoPacReparo = await lerBanco('pacientes');
      const reparo = repararCirurgiasSemIdentificacao(banco.cirurgias, bancoPacReparo.internacoes || []);
      if (reparo.reparadas || reparo.removidas) {
        banco.cirurgias = reparo.cirurgias;
        reparadasAntigas = reparo.reparadas + reparo.removidas;
      }
    }
    const existentes = banco[definicao.abaDestino] || [];
    let novos, conciliados = 0, conciliacao = null;
    if (tipo === 'iras_tasy') {
      conciliacao = conciliarComTasy(existentes, validos, { identidadeDe: identidadePorNome((await lerBanco('pacientes')).pacientes), desde: config.conciliacaoDesde });
      conciliados = aplicarConciliacao(conciliacao.casados, app.usuario, hojeISO());
      novos = conciliacao.soNoTasy;
    } else {
      novos = deduplicar(validos, existentes, tipo).novos;
    }
    let internacoesAtualizadas = 0;
    if (tipo === 'internacoes') {
      internacoesAtualizadas = atualizarInternacoesExistentes(existentes, validos);
    }
    /* Cirurgia reimportada completa telefone/caráter que faltavam (05/11/2026). */
    if (tipo === 'cirurgias') internacoesAtualizadas = atualizarCirurgiasExistentes(existentes, validos);
    const gerarID = proximoID(existentes, definicao.campoID, definicao.prefixoID);
    const tempoCorte = config.tempoCortePorProcedimento();
    const linhasSensibilidade = [];
    const linhasAvaliacao = [];
    for (const registro of novos) {
      const id = gerarID();
      const linha = montarLinhaImportada(registro, tipo, id, app.usuario, agora, tempoCorte);
      if (tipo === 'iras_tasy') { linha.DigitadoPor = app.usuario; linha.DigitadoEm = hojeISO(); }
      existentes.push(linha);
      for (const item of registro._antibiograma || []) {
        if (item.Antibiotico === NAO_ANTIMICROBIANO) continue;
        linhasSensibilidade.push({ ID_Cultura: id, Antibiotico: item.Antibiotico, Resultado: item.Resultado });
      }
      /* Relatório que traz prescrição e parecer na mesma linha alimenta as duas abas. */
      if (tipo === 'antibioticos') {
        const avaliacao = avaliacaoDaPrescricao(registro, id, agora);
        if (avaliacao) linhasAvaliacao.push(avaliacao);
      }
    }
    banco[definicao.abaDestino] = existentes;
    /* Regra D1–D3 (16/10/2026): cultura colhida até D3 = presente na admissão, salvo
       readmissão ≤30 d ou cirurgia ≤90 d (ficam pendentes com o motivo). */
    let regraAdmissao = null;
    if (tipo === 'passagem_setor' && novos.length) {
      const rec = reconciliarPassagens(existentes, ((await lerBanco('pacientes')).internacoes) || []);
      banco[definicao.abaDestino] = rec.passagens;
    }
    if (tipo === 'culturas' && novos.length) {
      const [bPacRegra, bCirRegra] = await Promise.all([lerBanco('pacientes'), lerBanco('cirurgias').catch(() => ({ cirurgias: [] }))]);
      regraAdmissao = aplicarRegraAdmissao(existentes.slice(existentes.length - novos.length), bPacRegra.internacoes || [], bCirRegra.cirurgias || []);
    }
    if (definicao.permiteAntibiograma) banco.sensibilidade = (banco.sensibilidade || []).concat(linhasSensibilidade);
    if (linhasAvaliacao.length) banco.avaliacoes = (banco.avaliacoes || []).concat(linhasAvaliacao);
    if (novos.length || internacoesAtualizadas || reparadasAntigas || conciliados) await gravarBanco(definicao.destino, banco);

    const bancoPacientes = await lerBanco('pacientes');
    const porProntuario = new Map(bancoPacientes.pacientes.map(p => [normalizarProntuario(p.Prontuario), p]));
    let mudouPacientes = false;
    for (const registro of validos) {
      const prontuario = normalizarProntuario(registro.Prontuario);
      if (!prontuario) continue;
      const existente = porProntuario.get(prontuario);
      if (!existente) {
        const paciente = { Prontuario: prontuario, Nome: registro.NomePaciente || '', DataNascimento: registro.DataNascimento || '', Sexo: registro.Sexo || '', Telefone: registro.Telefone || '', CriadoPor: app.usuario, CriadoEm: agora };
        bancoPacientes.pacientes.push(paciente);
        porProntuario.set(prontuario, paciente);
        mudouPacientes = true;
      } else {
        if (!existente.Nome && registro.NomePaciente) { existente.Nome = registro.NomePaciente; mudouPacientes = true; }
        if (!existente.Telefone && registro.Telefone) { existente.Telefone = registro.Telefone; mudouPacientes = true; }
        if (!existente.Sexo && registro.Sexo) { existente.Sexo = registro.Sexo; mudouPacientes = true; }
        if (!existente.DataNascimento && registro.DataNascimento) { existente.DataNascimento = registro.DataNascimento; mudouPacientes = true; }
      }
    }
    if (mudouPacientes) await gravarBanco('pacientes', bancoPacientes);
    const casaveis = mudouPacientes ? novasUnificacoesPossiveis(bancoPacientes) : 0;
    await config.salvar();
    await arquivarOriginal(arquivo, relatorioDaCarga(tipo, mapeamento.map(m => m.destino)), tipo, novos.length);
    return {
      nome: arquivo.name,
      casaveis,
      situacao: `${definicao.rotulo}: ${fmtInt(novos.length)} novos, ${fmtInt(validos.length - novos.length)} duplicados, ${fmtInt(linhasComErro.size)} linhas com erro`
        + (internacoesAtualizadas ? (tipo === 'cirurgias'
          ? `, ${fmtInt(internacoesAtualizadas)} cirurgias já existentes completadas (telefone, caráter, cirurgião…)`
          : `, ${fmtInt(internacoesAtualizadas)} internações atualizadas`) : '')
        + (naoCirurgias ? `, ${fmtInt(naoCirurgias)} não-cirurgias excluídas` : '')
        + (semIdentificacao ? `, ${fmtInt(semIdentificacao)} sem identificação excluídas` : '')
        + (prontuariosCorrigidos ? `, ${fmtInt(prontuariosCorrigidos)} prontuários corrigidos pelo atendimento ou pelo nome + data` : '')
        + (regraAdmissao && (regraAdmissao.classificadas || regraAdmissao.excecoes) ? `, ${fmtInt(regraAdmissao.classificadas)} colhidas até D3 classificadas como admissão (${fmtInt(regraAdmissao.excecoes)} exceções para avaliar)` : '')
        + (conciliacao ? `, ${fmtInt(conciliados)} casos conciliados (digitados)` + (conciliacao.duplicadasNoTasy.length ? `, ⚠ ${fmtInt(conciliacao.duplicadasNoTasy.length)} duplicadas no Tasy ignoradas` : '') : '')
        + (reparadasAntigas ? `, ${fmtInt(reparadasAntigas)} registros antigos reparados` : '')
        + (casaveis ? `, ${fmtInt(casaveis)} registros do laboratório passíveis de unificação` : '')
        + (tipo === 'cirurgias' && avisoTelefonesCirurgias(validos) ? ' — ' + avisoTelefonesCirurgias(validos) : '')
    };
  });
}

/* Depois de qualquer importação que mexa no cadastro de pacientes, confere se os
   pseudo-registros do laboratório (que não têm prontuário, só nascimento+iniciais) passaram
   a ter um paciente real com o mesmo nome. É o caso típico do relatório de internações que
   chega dias depois da cultura — sem esta conferência, o órfão só apareceria se alguém
   abrisse a aba Pacientes por acaso. */
/* Marcador que o sinônimo "excluir" grava para cada vocabulário. */
function marcadorExclusao(vocab) {
  return vocab === 'microrganismos' ? NAO_CULTURA : vocab === 'antibioticos' ? NAO_ANTIMICROBIANO : NAO_CIRURGIA;
}

function novasUnificacoesPossiveis(bancoPacientes) {
  try { return sugerirUnificacoes(bancoPacientes.pacientes || [], bancoPacientes.internacoes || []).length; }
  catch (e) { return 0; }
}

function avisoDeUnificacoes(quantas) {
  if (!quantas) return null;
  return el('div', { class: 'aviso-alerta' },
    el('strong', {}, `${fmtInt(quantas)} registro(s) do laboratório agora casam com um paciente real.`),
    el('p', { class: 'texto-suave' }, 'São culturas que chegaram antes do relatório de internações e ficaram '
      + 'com registro provisório (nascimento + iniciais). Unificar junta tudo no prontuário verdadeiro.'),
    el('button', { class: 'botao-secundario', onclick: () => navegar('pacientes') }, 'Revisar na aba Pacientes'));
}

async function processarArquivo(arquivo, codificacao, opcoesAba) {
  try {
    /* Arquivo diferente zera a escolha de aba — senão a aba do anterior valeria para o
       próximo, escolhendo dado errado sem avisar. */
    if (imp.arquivo !== arquivo) { imp.opcoesAba = null; imp.forcarPlanilhaComum = false; }
    imp.arquivo = arquivo;
    imp.buffer = new Uint8Array(await arquivo.arrayBuffer());
    if (/\.xlsx?$/i.test(arquivo.name)) {
      const wbCompleto = XLSX.read(imp.buffer, { type: 'array', bookSheets: true });
      if (wbCompleto.SheetNames.includes('_miniapp')) {
        const wb = XLSX.read(imp.buffer, { type: 'array' });
        const meta = XLSX.utils.sheet_to_json(wb.Sheets['_miniapp'])[0] || {};
        const dados = {};
        wb.SheetNames.filter(n => n !== '_miniapp').forEach(n => {
          dados[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { raw: false, defval: '' });
        });
        await ingerirMiniapp(meta.Tipo, dados, arquivo);
        return;
      }
      /* Prancheta diária de dispositivos: reconhecida pela ESTRUTURA (abas com nome de mês,
         coluna "Dia" e colunas de dispositivo), não pelo nome do arquivo. Só desvia se o
         leitor realmente extraiu contagens — e a tela ainda pede confirmação, com um botão
         para voltar ao caminho normal caso a detecção erre. */
      if (!imp.forcarPlanilhaComum) {
        const wb = XLSX.read(imp.buffer, { type: 'array' });
        const abas = {};
        for (const n of wb.SheetNames) {
          abas[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' });
        }
        const leitura = lerDispositivosDia(abas, { setor: '', ano: (/(20\d{2})/.exec(arquivo.name) || [])[1] });
        if (leitura.linhas.length) { telaDispositivosDia(abas, arquivo, leitura); return; }
        /* Censo diário de invasividade (NISS/Tasy): as datas vêm como texto dd/mm/aaaa e o
           parser de datas do Excel trocaria dia e mês — por isso a releitura com raw. */
        const wbCru = XLSX.read(imp.buffer, { type: 'array', raw: true });
        for (const n of wbCru.SheetNames) {
          const matrizCrua = XLSX.utils.sheet_to_json(wbCru.Sheets[n], { header: 1, raw: true, defval: '' });
          const niss = lerCensoNISS(matrizCrua);
          if (niss.reconhecido && niss.linhas.length) { telaCensoNISS(arquivo, niss); return; }
          /* Checklists de bundle (1116 CVC/SVD, 2166 PAV): reconhecido mesmo vazio, para avisar. */
          const chk = lerChecklistsTasy(matrizCrua);
          if (chk.reconhecido) { await telaChecklistsTasy(arquivo, chk); return; }
          /* IMAS (2485): lista oficial de IRAS por classificação. Datas dd/mm/aaaa em texto
             — por isso também vai na leitura crua. */
          const imas = lerImasOcorrencias(matrizCrua);
          if (imas.reconhecido && imas.linhas.length) { telaImasOcorrencias(arquivo, imas); return; }
          /* Registro de Infecção Hospitalar (1186, CCIH): o que foi digitado no Tasy — conciliação por ficha. */
          const ih = lerRegistroInfeccaoHospitalar(matrizCrua);
          if (ih.reconhecido && ih.linhas.length) { await telaRegistroIH(arquivo, ih); return; }
          /* Consumo de antimicrobianos da farmácia (2381 mensal por setor; 2380 por atendimento). */
          const cons = lerConsumoFarmacia(matrizCrua);
          if (cons.reconhecido && cons.linhas.length) { await telaConsumoFarmacia(arquivo, cons); return; }
          /* Movimentação de pacientes (2536): passagens por unidade (datas em texto → cru). */
          const mov = lerMovimentacaoPacientes(matrizCrua);
          if (mov.reconhecido && mov.linhas.length) { await telaMovimentacaoPacientes(arquivo, mov); return; }
          const evolucoes = lerEvolucoesTasy(matrizCrua);
          if (evolucoes.reconhecido && evolucoes.evolucoes.length) { await telaEvolucoes(arquivo, evolucoes); return; }
          /* Sinais vitais (2411) antes da foto (2396): os dois têm atendimento + setor. */
          const vitais = lerSinaisVitaisTasy(matrizCrua);
          if (vitais.reconhecido && vitais.medidas.length) { await telaSinaisVitais(arquivo, vitais); return; }
          const foto = lerFotoInternados(matrizCrua);
          if (foto.reconhecido && foto.linhas.length) { await telaFotoInternados(arquivo, foto); return; }
        }
      }
    }
    if (/\.pdf$/i.test(arquivo.name)) {
      const aoa = await tabelaDePDF(imp.buffer);
      if (!aoa) throw new Error('Modelo de PDF não reconhecido — me envie um exemplar para eu criar o leitor.');
      imp.bruto = { linhas: aoa.linhas, nomeArquivo: arquivo.name, formato: aoa.formato,
        codificacao: '—', totalLinhas: aoa.linhas.length, aviso: aoa.aviso || '' };
      imp.linhaCabecalho = 0;
      aoMudarCabecalho();
      renderDetalhesArquivo();
      return;
    }
    /* conversa do WhatsApp do grupo do protocolo de sepse (.txt ou o .zip exportado) — 11/12/2026 */
    if (/\.(txt|zip)$/i.test(arquivo.name) && typeof lerConversaSepseWhatsApp === 'function') {
      let textoWA = '';
      if (/\.zip$/i.test(arquivo.name)) {
        try {
          const cfb = XLSX.CFB.read(imp.buffer, { type: 'array' });
          const ent = cfb.FileIndex.find(f => /\.txt$/i.test(f.name) && f.content);
          if (ent) textoWA = new TextDecoder('utf-8').decode(ent.content instanceof Uint8Array ? ent.content : new Uint8Array(ent.content));
        } catch (e) { /* não é zip legível */ }
      } else textoWA = decodificarTexto(imp.buffer, 'auto').texto;
      if (textoWA && /protocolo de sepse/i.test(textoWA)) {
        const leituraWA = lerConversaSepseWhatsApp(textoWA);
        if (leituraWA.casos.length) { await telaSepseWhatsApp(arquivo, leituraWA); return; }
      }
    }
    /* decisões da segunda análise no celular (validacao-iras-*.ccih.json, cifrado) — 11/12/2026 */
    if (/\.(json|txt)$/i.test(arquivo.name) && typeof pareceEnvelopeValidacao === 'function') {
      const texto = decodificarTexto(imp.buffer, 'auto').texto;
      if (pareceEnvelopeValidacao(texto)) { telaImportarValidacao(texto, arquivo); return; }
    }
    if (/\.(csv|txt)$/i.test(arquivo.name)) {
      const pacote = analisarPacoteCSV(decodificarTexto(imp.buffer, 'auto').texto);
      if (pacote) { await ingerirMiniapp(pacote.tipo, pacote.abas, arquivo); return; }
    }
    /* SINAN (.dbf): o SheetJS lê a tabela; os nomes de campo do SinanNet no cabeçalho
       identificam o export NINDINET. */
    if (/\.dbf$/i.test(arquivo.name) && !imp.forcarPlanilhaComum) {
      const wbSin = XLSX.read(imp.buffer, { type: 'array' });
      for (const n of wbSin.SheetNames) {
        /* raw: true — as datas do .dbf chegam como Date (com raw:false viravam texto m/d/yy ambíguo) */
        const matriz = XLSX.utils.sheet_to_json(wbSin.Sheets[n], { header: 1, raw: true, defval: '' });
        const sinan = lerNotificacoesSinan(matriz);
        if (sinan.reconhecido && sinan.linhas.length) { await telaNotificacoesSinan(arquivo, sinan); return; }
      }
    }
    /* Planilha de controle da CCIH costuma ter uma aba por mês: a escolha de aba (ou de
       juntar todas) fica guardada em imp.opcoesAba para sobreviver à troca de codificação
       e ao redesenho da tela. */
    imp.opcoesAba = opcoesAba || imp.opcoesAba || {};
    imp.bruto = lerBruto(imp.buffer, arquivo.name, codificacao, imp.opcoesAba);
    const tabelaInvasivos = analisarInvasivos(imp.bruto.linhas);
    if (tabelaInvasivos) {
      imp.bruto = { ...imp.bruto, linhas: tabelaInvasivos, totalLinhas: tabelaInvasivos.length };
      imp.linhaCabecalho = 0;
    } else {
      imp.linhaCabecalho = detectarCabecalho(imp.bruto.linhas);
    }
    aoMudarCabecalho();
    renderDetalhesArquivo();
  } catch (e) {
    imp.detalhes.replaceChildren(el('div', { class: 'cartao aviso-erro' }, 'Não foi possível ler o arquivo: ' + e.message));
  }
}

/* Relatório mensal agregado (censo por setor) não traz a data em coluna nenhuma: a
   competência sai do nome do arquivo. Só preenche o que estiver vazio — se o relatório
   trouxer a coluna, ela manda. */
function preencherCompetencia(registros, tipo, nomeArquivo) {
  const definicao = TIPOS_RELATORIO[tipo];
  if (!definicao || !definicao.campos.some(c => c.id === 'Competencia')) return;
  const doNome = competenciaDoNome(nomeArquivo);
  if (!doNome) return;
  for (const registro of registros) {
    if (!String(registro.Competencia || '').trim()) registro.Competencia = doNome;
  }
}

/* Pacote CSV dos miniapps: primeira linha ##ccih-miniapp;tipo=...;versao=...,
   seções ##nome_da_aba com tabela CSV dentro. */
function analisarPacoteCSV(texto) {
  const linhas = String(texto).replace(/^\uFEFF/, '').split(/\r?\n/);
  if (!linhas[0] || !linhas[0].startsWith('##ccih-miniapp')) return null;
  const meta = {};
  linhas[0].split(';').slice(1).forEach(par => {
    const [chave, valor] = par.split('=');
    if (chave) meta[chave.trim()] = (valor || '').trim();
  });
  const abas = {};
  let atual = null, buffer = [];
  const fechar = () => {
    if (atual === null) return;
    const conteudo = buffer.join('\n').trim();
    if (conteudo) {
      const wb = XLSX.read(conteudo, { type: 'string', raw: true });
      abas[atual] = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { raw: false, defval: '' });
    } else abas[atual] = [];
  };
  for (let i = 1; i < linhas.length; i++) {
    if (linhas[i].startsWith('##')) { fechar(); atual = linhas[i].slice(2).trim(); buffer = []; }
    else if (atual !== null) buffer.push(linhas[i]);
  }
  fechar();
  return { tipo: meta.tipo, abas };
}

/* ---- Prancheta diária de dispositivos invasivos ---------------------------------------
   Não passa pelo assistente de mapeamento: nesta planilha a coluna não tem nome único, tem
   um caminho ("Central" + "PICC"), e o arquivo traz o ano inteiro, uma aba por mês. Quem
   lê é lerDispositivosDia (núcleo puro, testado). Aqui só entram a confirmação, a escolha
   do setor e a gravação.

   A planilha NÃO diz de qual UTI é — o mesmo formulário serve à adulto e à neonatal. Por
   isso o setor é escolhido à mão, e não adivinhado do nome do arquivo: errar isso jogaria
   o denominador de uma UTI em cima da outra. */
function telaDispositivosDia(abas, arquivo, leitura) {
  const setores = (config.vocabulario.setores || []).slice().sort();
  const meses = [...new Set(leitura.linhas.map(l => l.Competencia))].sort();
  const divergentes = leitura.conferencia.filter(c => c.confere === false);
  const parciais = leitura.cobertura.filter(c => c.diasMedidos && !c.completo);
  const vazios = leitura.cobertura.filter(c => !c.diasMedidos);
  const dispositivos = [...new Set(leitura.linhas.map(l => l.Dispositivo))].sort();

  const selSetor = el('select', {},
    el('option', { value: '' }, 'escolha o setor…'),
    setores.map(s => el('option', { value: s }, s)));
  const aviso = el('p', { class: 'aviso-erro-texto', style: 'display:none' });

  imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
    el('h2', {}, 'Contagem diária de dispositivos invasivos'),
    el('p', {}, `Reconheci ${arquivo.name} como a prancheta diária (uma aba por mês). `
      + `${fmtInt(leitura.linhas.length)} contagens em ${meses.length} mês(es): `
      + (meses.length ? meses[0] + ' a ' + meses[meses.length - 1] : '—') + '.'),
    el('p', { class: 'texto-suave' }, 'Dispositivos reconhecidos: ' + (dispositivos.join(', ') || '—')),
    /* A conferência contra o TOTAL que a própria planilha calcula é o que dá confiança na
       leitura — e denuncia soma quebrada na origem, que é comum nestes formulários. */
    el('p', {}, `Conferência contra o total da planilha: `
      + `${leitura.conferencia.filter(c => c.confere === true).length} conferem, `
      + `${divergentes.length} divergem.`),
    divergentes.length ? el('details', {},
      el('summary', {}, 'ver as divergências'),
      el('ul', {}, divergentes.slice(0, 30).map(c => el('li', {},
        `${c.competencia} · ${c.estrato ? c.estrato + ' · ' : ''}${c.dispositivo}: `
        + `lido ${c.nosso}, total da planilha ${c.planilha}`)))) : null,
    parciais.length ? el('p', { class: 'texto-suave' },
      'Meses contados só em parte (dia em branco não entra no denominador): '
      + parciais.map(c => `${c.competencia} (${c.diasMedidos}/${c.diasNoMes})`).join(', ')) : null,
    vazios.length ? el('p', { class: 'texto-suave' },
      'Meses sem nenhum dia contado, que não serão importados: '
      + vazios.map(c => c.competencia).join(', ')) : null,
    leitura.problemas.length ? el('details', {},
      el('summary', {}, `${leitura.problemas.length} aviso(s) de leitura`),
      el('ul', {}, leitura.problemas.slice(0, 40).map(p => el('li', {}, p)))) : null,
    el('p', {}, el('label', {}, 'Setor a que esta planilha se refere ', selSetor)),
    aviso,
    el('p', {},
      el('button', { class: 'primario', onclick: async () => {
        if (!selSetor.value) {
          aviso.textContent = 'Escolha o setor: a planilha não diz de qual UTI é.';
          aviso.style.display = '';
          return;
        }
        await gravarDispositivosDia(abas, arquivo, selSetor.value);
      } }, 'Importar'),
      ' ',
      el('button', { onclick: () => {
        /* Escape: se a detecção errou, o arquivo volta para o caminho normal. */
        imp.forcarPlanilhaComum = true;
        processarArquivo(arquivo, 'auto');
      } }, 'Não é isso — ler como planilha comum'))));
}

/* Grava contagens diárias em denominadores.dispositivos_dia. Reimportar o mesmo período
   tem de ATUALIZAR, não duplicar: a identidade é dia + setor + estrato + dispositivo. */
async function gravarContagensDiarias(linhas) {
  const agora = new Date().toISOString().slice(0, 16).replace('T', ' ');
  return comTrava(['denominadores'], async () => {
    const banco = await lerBanco('denominadores');
    banco.dispositivos_dia = banco.dispositivos_dia || [];
    const chaveDe = l => [l.Data, normalizarTexto(l.Setor), normalizarTexto(l.Estrato),
      normalizarTexto(l.Dispositivo)].join('|');
    const porChave = new Map(banco.dispositivos_dia.map(l => [chaveDe(l), l]));
    const gerarID = proximoID(banco.dispositivos_dia, 'ID_Dispositivo', 'DSP');
    let novos = 0, atualizados = 0;
    for (const l of linhas) {
      const chave = chaveDe(l);
      const existente = porChave.get(chave);
      if (existente) { Object.assign(existente, l, { CriadoEm: existente.CriadoEm }); atualizados++; }
      else {
        const nova = { ID_Dispositivo: gerarID(), ...l, CriadoPor: app.usuario || '', CriadoEm: agora };
        banco.dispositivos_dia.push(nova);
        porChave.set(chave, nova);
        novos++;
      }
    }
    await gravarBanco('denominadores', banco);
    return { novos, atualizados };
  });
}

async function gravarDispositivosDia(abas, arquivo, setor) {
  imp.detalhes.replaceChildren(el('div', { class: 'cartao' }, el('p', {}, 'Gravando…')));
  const ano = (/(20\d{2})/.exec(arquivo.name) || [])[1] || '';
  const leitura = lerDispositivosDia(abas, { setor, ano });
  try {
    const resumo = await gravarContagensDiarias(leitura.linhas);
    await registrarCarga('prancheta_dispositivos', 'prancheta', arquivo.name, resumo.novos + resumo.atualizados);
    imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
      el('h2', {}, 'Importado'),
      el('p', {}, `${fmtInt(resumo.novos)} contagens novas e ${fmtInt(resumo.atualizados)} atualizadas `
        + `em ${setor}.`),
      el('p', { class: 'texto-suave' }, 'As taxas por 1.000 dias de dispositivo passam a usar estes dados.')));
  } catch (e) {
    imp.detalhes.replaceChildren(el('div', { class: 'cartao aviso-erro' }, 'Erro ao gravar: ' + e.message));
  }
}

/* Sinais vitais do Tasy (relatório 2411, 04/10/2026): foto operacional dos últimos 7 dias,
   uma linha por medida. A mesma medida reimportada não duplica; o que passou de 7 dias cai.
   É o que a preparação da visita à UTI usa como "vitais alterados" (o texto da evolução
   fica como complemento). */
async function telaSinaisVitais(arquivo, leitura) {
  let bPac, bEvo;
  try {
    [bPac, bEvo] = await Promise.all([lerBanco('pacientes'), lerBanco('evolucoes').catch(() => ({ evolucoes: [], sinais_vitais: [] }))]);
  } catch (e) {
    imp.detalhes.replaceChildren(el('div', { class: 'cartao aviso-erro' }, 'Erro ao ler o banco: ' + e.message));
    return;
  }
  const previa = mesclarSinaisVitais(leitura.medidas, bEvo.sinais_vitais || [], { pacientes: bPac }, hojeISO());
  const idsNovos = new Set(leitura.medidas.map(m => String(m.ID_SinalVital)));
  const jaExistiam = (bEvo.sinais_vitais || []).filter(m => idsNovos.has(String(m.ID_SinalVital))).length;
  const emUTI = leitura.medidas.filter(m => ehSetorDeUTI(m.Setor));
  const alteradas = leitura.medidas.filter(m => alteracoesDaMedida(m, { neoPed: /neonat|pedi[aá]tr/i.test(m.Setor) }).length).length;
  imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
    el('h2', {}, 'Sinais vitais do Tasy (relatório 2411)'),
    el('p', {}, `Reconheci ${arquivo.name} como o relatório de sinais vitais: ${fmtInt(leitura.medidas.length)} medidas ativas de ${fmtInt(leitura.atendimentos)} atendimentos`
      + (leitura.periodo ? `, de ${leitura.periodo.de.split('-').reverse().join('/')} a ${leitura.periodo.ate.split('-').reverse().join('/')}` : '') + '.'),
    el('p', {}, `Em UTI/CTI: ${fmtInt(emUTI.length)} medidas de ${fmtInt(new Set(emUTI.map(m => m.Atendimento)).size)} atendimentos. `
      + `${fmtInt(alteradas)} medidas com algum sinal alterado (limites de adulto; na UTI Neo/Ped só temperatura e saturação).`),
    el('p', { class: 'texto-suave' }, `Depois de gravar, o banco fica com ${fmtInt(previa.length)} medidas dos últimos ${SINAIS_VITAIS_RETENCAO_DIAS} dias`
      + (jaExistiam ? ` (${fmtInt(jaExistiam)} desta leitura já estavam gravadas e são substituídas)` : '') + '. O relatório não traz a hora da medida — só o dia.'),
    leitura.problemas.length ? el('details', {}, el('summary', {}, `${fmtInt(leitura.problemas.length)} linha(s) com problema`),
      el('ul', {}, leitura.problemas.slice(0, 20).map(p => el('li', {}, p)))) : null,
    el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-primario', onclick: async () => {
        imp.detalhes.replaceChildren(el('div', { class: 'cartao' }, el('p', {}, 'Gravando…')));
        try {
          const agora = new Date().toISOString().slice(0, 16).replace('T', ' ');
          const total = await comTrava(['evolucoes'], async () => {
            const banco = await lerBanco('evolucoes');
            banco.sinais_vitais = mesclarSinaisVitais(leitura.medidas, banco.sinais_vitais || [], { pacientes: bPac }, hojeISO())
              .map(m => ({ ...m, CriadoPor: m.CriadoPor || app.usuario || '', CriadoEm: m.CriadoEm || agora }));
            await gravarBanco('evolucoes', banco);
            return banco.sinais_vitais.length;
          });
          await arquivarOriginal(arquivo, 'vitais_2411', 'sinais_vitais', total);
          imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
            el('h2', {}, 'Importado'),
            el('p', {}, `${fmtInt(total)} medidas dos últimos ${SINAIS_VITAIS_RETENCAO_DIAS} dias no banco. A aba UTI (leito a leito) e o miniapp da visita passam a usar o dado medido.`)));
        } catch (e) {
          imp.detalhes.replaceChildren(el('div', { class: 'cartao aviso-erro' }, 'Erro ao gravar: ' + e.message));
        }
      } }, 'Gravar sinais vitais'),
      ' ',
      el('button', { onclick: () => { imp.forcarPlanilhaComum = true; processarArquivo(arquivo, 'auto'); } }, 'Não é isso — ler como planilha comum'))));
}

/* Evoluções do Tasy: foto operacional. A tela mostra o que fica e o que cai pela regra de
   retenção (paciente com cultura pendente, antibiótico em curso, isolamento ativo ou
   suspeita de IRAS em investigação) ANTES de gravar — e a gravação SUBSTITUI a foto
   anterior, nunca acumula. */
async function telaEvolucoes(arquivo, leitura) {
  let retidas = [], bancosRetencao = null, persistidasPrevia = 0;
  try {
    const [bCulturas, bAtb, bPacientes, bIso, bIras, bEvo] = await Promise.all([
      lerBanco('culturas'), lerBanco('antibioticos'), lerBanco('pacientes'),
      lerBanco('isolamentos').catch(() => ({ precaucoes: [] })), lerBanco('iras').catch(() => ({ casos: [] })),
      lerBanco('evolucoes').catch(() => ({ evolucoes: [] }))]);
    bancosRetencao = { culturas: bCulturas, antibioticos: bAtb, pacientes: bPacientes, isolamentos: bIso, iras: bIras };
    retidas = filtrarEvolucoesRetidas(leitura.evolucoes, bancosRetencao, hojeISO());
    persistidasPrevia = mesclarEvolucoes(retidas, bEvo.evolucoes || [], bancosRetencao, hojeISO()).persistidas;
  } catch (e) {
    imp.detalhes.replaceChildren(el('div', { class: 'cartao aviso-erro' }, 'Erro ao ler o banco: ' + e.message));
    return;
  }
  const descartadas = leitura.evolucoes.length - retidas.length;
  const comSinais = retidas.filter(e => e.SinaisInfeccao).length;
  const datas = [...new Set(retidas.map(e => e.DataEvolucao))].sort();

  imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
    el('h2', {}, 'Evoluções do Tasy (foto operacional)'),
    el('p', {}, `Reconheci ${arquivo.name} como o export de evoluções. `
      + `${fmtInt(leitura.evolucoes.length)} evoluções (última geral + última médica; em UTI/CTI, todas das últimas ${EVOLUCAO_UTI_HORAS} h) de `
      + `${fmtInt(leitura.atendimentos)} atendimentos.`),
    el('p', {}, `Ficam ${fmtInt(retidas.length)} — pacientes internados em UTI/CTI (preparação da visita), com cultura pendente, antibiótico em curso, isolamento ativo ou suspeita de IRAS em investigação, `
      + `ou cujo texto sugere infecção (${fmtInt(comSinais)} com sinais: febre, secreção purulenta, PAV, ITU, sepse…; a aba Infecções lista os que ainda não têm suspeita aberta). `
      + `${fmtInt(descartadas)} sem pendência são descartadas. `
      + (persistidasPrevia ? `${fmtInt(persistidasPrevia)} evolução(ões) da foto anterior são mantidas: pacientes que já tiveram alta ou óbito (fora deste export) mas ainda têm pendência.`
        : 'A foto anterior é substituída.')),
    el('p', {}, `Além da foto, TODAS as ${fmtInt((leitura.todas || leitura.evolucoes).length)} evoluções do recorte entram no histórico acumulado `
      + `(evolucoes_historico: enquanto o paciente estiver internado ou por ${DOSSIE_RETENCAO_HISTORICO_DIAS} dias), que alimenta o dossiê de internação para a IA.`),
    datas.length ? el('p', { class: 'texto-suave' }, 'Datas: ' + datas.join(', ')
      + '. O texto fica só neste banco local — nunca sai em exportação ou miniapp.') : null,
    leitura.problemas.length ? el('details', {},
      el('summary', {}, `${fmtInt(leitura.problemas.length)} linha(s) com problema`),
      el('ul', {}, leitura.problemas.slice(0, 20).map(p => el('li', {}, p)))) : null,
    el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-primario', onclick: async () => {
        imp.detalhes.replaceChildren(el('div', { class: 'cartao' }, el('p', {}, 'Gravando…')));
        try {
          const agora = new Date().toISOString().slice(0, 16).replace('T', ' ');
          const resumo = await comTrava(['evolucoes'], async () => {
            const banco = await lerBanco('evolucoes');
            /* Quem saiu do hospital com pendência aberta persiste da foto anterior. */
            const mescla = mesclarEvolucoes(retidas, banco.evolucoes || [], bancosRetencao, hojeISO());
            const gerarID = proximoID([], 'ID_Evolucao', 'EVO');
            banco.evolucoes = mescla.evolucoes.map(e => ({ ...e, ID_Evolucao: gerarID(),
              CriadoPor: e.CriadoPor || app.usuario || '', CriadoEm: e.CriadoEm || agora }));
            await gravarBanco('evolucoes', banco);
            return { total: banco.evolucoes.length, persistidas: mescla.persistidas };
          });
          /* Histórico acumulado (dossiê para IA, 16/10/2026): TODAS as evoluções do recorte
             do dia entram no evolucoes_historico, deduplicadas; retenção enquanto internado
             ou 28 dias. Falha aqui não desfaz a foto, só avisa. */
          let historico = null;
          try {
            historico = await comTrava(['evolucoes_historico'], async () => {
              const hist = await lerBanco('evolucoes_historico');
              const r = acumularHistoricoEvolucoes(leitura.todas || leitura.evolucoes, hist.evolucoes || [],
                (bancosRetencao.pacientes || {}).internacoes || [], hojeISO());
              hist.evolucoes = r.evolucoes;
              await gravarBanco('evolucoes_historico', hist);
              return r;
            });
          } catch (e) { historico = { erro: e.message }; }
          await registrarCarga('evolucoes_2394', 'evolucoes', arquivo.name, (leitura.todas || leitura.evolucoes).length);
          imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
            el('h2', {}, 'Importado'),
            el('p', {}, `Foto do dia gravada: ${fmtInt(resumo.total)} evoluções de pacientes com pendência`
              + (resumo.persistidas ? ` (${fmtInt(resumo.persistidas)} mantidas da foto anterior — pacientes fora do export com pendência aberta)` : '') + '.'),
            historico && !historico.erro ? el('p', {}, `Histórico para o dossiê: ${fmtInt(historico.novas)} evolução(ões) nova(s) acumulada(s); `
              + `${fmtInt(historico.evolucoes.length)} no histórico (internados ou últimos ${DOSSIE_RETENCAO_HISTORICO_DIAS} dias)`
              + (historico.descartadas ? `; ${fmtInt(historico.descartadas)} antiga(s) descartada(s)` : '') + '.') : null,
            historico && historico.erro ? el('p', { class: 'aviso-erro-texto' }, 'Histórico do dossiê não gravado: ' + historico.erro) : null,
            el('p', { class: 'texto-suave' }, 'Aparecem na ficha do paciente enquanto a pendência existir.')));
        } catch (e) {
          imp.detalhes.replaceChildren(el('div', { class: 'cartao aviso-erro' }, 'Erro ao gravar: ' + e.message));
        }
      } }, 'Substituir a foto do dia'),
      ' ',
      el('button', { onclick: () => {
        imp.forcarPlanilhaComum = true;
        processarArquivo(arquivo, 'auto');
      } }, 'Não é isso — ler como planilha comum'))));
}

/* Foto dos internados (relatório 2396 do Tasy): setor e leito de HOJE de cada atendimento.
   Atualiza SetorAtual/Leito da internação e a passagem por setores (denominadores). A data
   da foto sai do nome do arquivo (…-2396-AAAAMMDD-…) e pode ser corrigida na tela. */
async function telaFotoInternados(arquivo, leitura) {
  const m = /(20\d{2})(\d{2})(\d{2})/.exec(arquivo.name);
  const dataSugerida = m ? `${m[1]}-${m[2]}-${m[3]}` : hojeISO();
  const campoData = el('input', { type: 'date', value: dataSugerida });
  const previa = el('p', { class: 'texto-suave' });
  let bancos = null;
  const simular = async () => {
    try {
      const [bPac, bDen] = await Promise.all([lerBanco('pacientes'), lerBanco('denominadores').catch(() => ({}))]);
      bancos = { pacientes: bPac, denominadores: bDen };
      const copia = { pacientes: { internacoes: JSON.parse(JSON.stringify(bPac.internacoes || [])) },
        denominadores: { passagem_setor: JSON.parse(JSON.stringify(bDen.passagem_setor || [])) } };
      const r = aplicarFotoInternados(leitura.linhas, campoData.value, copia, app.usuario, '');
      previa.textContent = `Prévia: ${fmtInt(r.internacoes)} internações reconhecidas (${fmtInt(r.setorAtualizado)} mudam de setor, `
        + `${fmtInt(r.leitoAtualizado)} de leito); passagem por setores: ${fmtInt(r.passagensNovas)} abertas, `
        + `${fmtInt(r.transferencias)} transferências, ${fmtInt(r.encerradas)} encerradas (saíram da foto)`
        + (r.internacoesCriadas ? `; ${fmtInt(r.internacoesCriadas)} internações que o censo não trouxe serão criadas (prontuário pelo 2536)` : '')
        + (r.desconhecidos ? `; ${fmtInt(r.desconhecidos)} atendimentos sem prontuário conhecido (importe o 2536 antes da foto).` : '.');
    } catch (e) { previa.textContent = 'Erro ao ler o banco: ' + e.message; }
  };
  campoData.addEventListener('change', simular);
  await simular();
  const setores = [...new Set(leitura.linhas.map(l => l.Setor))].sort();
  imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
    el('h2', {}, 'Internados hoje (foto do Tasy)'),
    el('p', {}, `Reconheci ${arquivo.name} como a foto dos internados: ${fmtInt(leitura.linhas.length)} atendimentos em ${fmtInt(setores.length)} setores.`),
    el('p', { class: 'texto-suave' }, 'Cada foto atualiza o setor e o leito ATUAIS de cada internação e alimenta a passagem por setores — '
      + 'importada todo dia, vira pacientes-dia por setor (denominador das taxas por setor) e mostra por onde cada paciente passou.'),
    el('div', { class: 'linha-campos' }, el('label', {}, 'Data da foto: ', campoData)),
    previa,
    leitura.problemas.length ? el('details', {},
      el('summary', {}, `${fmtInt(leitura.problemas.length)} linha(s) com problema`),
      el('ul', {}, leitura.problemas.slice(0, 30).map(p => el('li', {}, p)))) : null,
    el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-primario', onclick: async () => {
        imp.detalhes.replaceChildren(el('div', { class: 'cartao' }, el('p', {}, 'Gravando…')));
        try {
          const agora = new Date().toISOString().slice(0, 16).replace('T', ' ');
          const r = await comTrava(['pacientes', 'denominadores'], async () => {
            const bPac = await lerBanco('pacientes');
            const bDen = await lerBanco('denominadores').catch(() => ({}));
            const resultado = aplicarFotoInternados(leitura.linhas, campoData.value, { pacientes: bPac, denominadores: bDen }, app.usuario, agora);
            /* foto + 2536 sem duplicar estadas nem deixar passagem aberta esquecida */
            const rec = reconciliarPassagens(bDen.passagem_setor || [], bPac.internacoes || []);
            bDen.passagem_setor = rec.passagens;
            resultado.reconciliacao = rec;
            /* altas e datas de internação inferidas pelas passagens (05/12/2026) */
            const ri = reconciliarInternacoes(bPac.internacoes || [], bDen.passagem_setor, { hoje: hojeISO(), cirurgias: ((await lerBanco('cirurgias').catch(() => ({}))).cirurgias) || [] });
            bPac.internacoes = ri.internacoes; resultado.reconciliacaoInternacoes = ri;
            await gravarBanco('pacientes', bPac);
            await gravarBanco('denominadores', bDen);
            return resultado;
          });
          await arquivarOriginal(arquivo, 'internados_2396', 'foto_internados', leitura.linhas.length);
          /* A foto é a lista de internados de hoje: com a planilha do Google ligada, publica
             sozinha a lista para a busca do paciente no miniapp de decisão de ATB. */
          let avisoInternados = null;
          try {
            if (await sincronizacaoGoogle.configurada()) {
              const pub = await sincronizacaoGoogle.publicarInternados();
              avisoInternados = `Lista de ${fmtInt(pub.total)} internados publicada para a busca do paciente no miniapp de decisão de ATB.`;
            }
          } catch (e) { avisoInternados = 'Lista de internados NÃO publicada para o miniapp de decisão: ' + e.message; }
          imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
            el('h2', {}, 'Importado'),
            el('p', {}, `Foto de ${campoData.value.split('-').reverse().join('/')}: ${fmtInt(r.setorAtualizado)} internações mudaram de setor, `
              + `${fmtInt(r.leitoAtualizado)} de leito; ${fmtInt(r.passagensNovas)} passagens abertas, ${fmtInt(r.transferencias)} transferências, ${fmtInt(r.encerradas)} encerradas.`),
            r.reconciliacao && (r.reconciliacao.cobertasPelo2536 + r.reconciliacao.fechadasPorPosterior + r.reconciliacao.fechadasPorAlta + r.reconciliacao.invalidas + r.reconciliacao.repetidas)
              ? el('p', { class: 'texto-suave' }, `Passagens conferidas com a movimentação (2536): ${fmtInt(r.reconciliacao.cobertasPelo2536)} da foto já cobertas pelo 2536 retiradas, `
                + `${fmtInt(r.reconciliacao.fechadasPorPosterior + r.reconciliacao.fechadasPorAlta)} abertas esquecidas fechadas, ${fmtInt(r.reconciliacao.invalidas + r.reconciliacao.repetidas)} inválidas/repetidas retiradas.`) : null,
            r.internacoesCriadas ? el('p', {}, `${fmtInt(r.internacoesCriadas)} internações criadas para atendimentos que o censo não trouxe (prontuário pelo 2536, data de entrada pela foto).`) : null,
            r.desconhecidos ? el('p', { class: 'texto-suave' }, `${fmtInt(r.desconhecidos)} atendimentos sem prontuário conhecido — aparecem no leito como "sem cadastro" até o 2536 ou o censo trazê-los.`) : null,
            avisoInternados ? el('p', { class: 'texto-suave' }, avisoInternados) : null));
        } catch (e) {
          imp.detalhes.replaceChildren(el('div', { class: 'cartao aviso-erro' }, 'Erro ao gravar: ' + e.message));
        }
      } }, 'Gravar foto do dia'),
      ' ',
      el('button', { onclick: () => {
        imp.forcarPlanilhaComum = true;
        processarArquivo(arquivo, 'auto');
      } }, 'Não é isso — ler como planilha comum'))));
}

/* Censo diário de invasividade (NISS/Tasy): o setor vem do PRÓPRIO arquivo — a tela só
   confirma. O vocabulário de setores vale como sempre: nome novo pede unificação depois. */
function telaCensoNISS(arquivo, leitura) {
  const setores = [...new Set(leitura.linhas.map(l => l.Setor))];
  const competencias = [...new Set(leitura.linhas.map(l => l.Competencia))].sort();
  const parciais = leitura.cobertura.filter(c => c.diasMedidos && !c.completo);
  const dispositivos = [...new Set(leitura.linhas.map(l => l.Dispositivo))].sort();

  imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
    el('h2', {}, 'Censo diário de invasividade (NISS)'),
    el('p', {}, `Reconheci ${arquivo.name} como o censo diário de invasividade do Tasy. `
      + `${fmtInt(leitura.linhas.length)} contagens de ${competencias[0]} a ${competencias[competencias.length - 1]}, `
      + `setor(es): ${setores.join(', ')}.`),
    el('p', { class: 'texto-suave' }, 'Medidas: ' + dispositivos.join(', ')
      + '. "Pacientes" entra como pacientes-dia; "Admitidos" não é denominador e fica de fora.'),
    parciais.length ? el('p', { class: 'texto-suave' },
      `Meses contados só em parte (dia sem linha não entra no denominador): `
      + parciais.slice(0, 12).map(c => `${c.competencia} (${c.diasMedidos}/${c.diasNoMes})`).join(', ')
      + (parciais.length > 12 ? ` e mais ${parciais.length - 12}` : '') + '.') : null,
    leitura.problemas.length ? el('details', {},
      el('summary', {}, `${fmtInt(leitura.problemas.length)} linha(s) com problema`),
      el('ul', {}, leitura.problemas.slice(0, 30).map(p => el('li', {}, p)))) : null,
    el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-primario', onclick: async () => {
        imp.detalhes.replaceChildren(el('div', { class: 'cartao' }, el('p', {}, 'Gravando…')));
        try {
          const resumo = await gravarContagensDiarias(leitura.linhas);
          await registrarCarga('niss_3066', 'censo_niss', arquivo.name, resumo.novos + resumo.atualizados);
          imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
            el('h2', {}, 'Importado'),
            el('p', {}, `${fmtInt(resumo.novos)} contagens novas e ${fmtInt(resumo.atualizados)} atualizadas.`),
            el('p', { class: 'texto-suave' }, 'As taxas por 1.000 dias de dispositivo passam a usar estes dados.')));
        } catch (e) {
          imp.detalhes.replaceChildren(el('div', { class: 'cartao aviso-erro' }, 'Erro ao gravar: ' + e.message));
        }
      } }, 'Importar'),
      ' ',
      el('button', { onclick: () => {
        imp.forcarPlanilhaComum = true;
        processarArquivo(arquivo, 'auto');
      } }, 'Não é isso — ler como planilha comum'))));
}

/* Checklists de bundle do Tasy (1116 — CVC/SVD; 2166 — PAV): uma avaliação por linha. Vai para
   dispositivos.xlsx, aba checklists, sem duplicar; o prontuário vem do censo pelo atendimento.
   Aparece na ficha do paciente (linha do tempo) e no cartão da aba UTI. */
async function telaChecklistsTasy(arquivo, leitura) {
  const porTipo = {}, porSetor = {};
  leitura.linhas.forEach(l => { porTipo[l.Tipo || '?'] = (porTipo[l.Tipo || '?'] || 0) + 1; porSetor[l.Setor || '(sem setor)'] = (porSetor[l.Setor || '(sem setor)'] || 0) + 1; });
  const datas = [...new Set(leitura.linhas.map(l => l.Data))].sort();
  const atendimentos = new Set(leitura.linhas.map(l => l.Atendimento)).size;
  if (!leitura.linhas.length) {
    imp.detalhes.replaceChildren(el('div', { class: 'cartao aviso-erro' },
      el('h2', {}, 'Relatório de checklists veio vazio'),
      el('p', {}, `Reconheci ${arquivo.name} como "${leitura.titulo || 'checklists de dispositivos'}", mas não há nenhuma avaliação listada`
        + (leitura.resumo.avaliacoes != null ? ` (quadro-resumo: ${leitura.resumo.avaliacoes} avaliações, ${leitura.resumo.conformes ?? '?'} conformes)` : '') + '.'),
      el('p', { class: 'texto-suave' }, 'No Tasy, confira o período e o filtro de setor/unidade do relatório e gere de novo. Nada foi importado.')));
    return;
  }
  const msg = el('p', { class: 'aviso-erro-texto' });
  imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
    el('h2', {}, 'Checklists de bundle (Tasy)'),
    el('p', {}, `Reconheci ${arquivo.name} como "${leitura.titulo}": ${fmtInt(leitura.linhas.length)} avaliações de ${fmtInt(atendimentos)} atendimentos, `
      + `de ${datas[0]} a ${datas[datas.length - 1]}.`),
    el('p', { class: 'texto-suave' }, 'Por tipo: ' + Object.entries(porTipo).map(([k, v]) => `${k}: ${v}`).join(' · ')
      + ' — por setor: ' + Object.entries(porSetor).map(([k, v]) => `${k}: ${v}`).join(' · ')),
    leitura.problemas.length ? el('details', {}, el('summary', {}, `${fmtInt(leitura.problemas.length)} linha(s) com problema`),
      el('ul', {}, leitura.problemas.slice(0, 30).map(p => el('li', {}, p)))) : null,
    el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-primario', onclick: async () => {
        imp.detalhes.replaceChildren(el('div', { class: 'cartao' }, el('p', {}, 'Gravando…')));
        try {
          const resumo = await comTrava(['dispositivos'], async () => {
            const banco = await lerBanco('dispositivos').catch(() => ({ dispositivos: [] }));
            const bPac = await lerBanco('pacientes').catch(() => ({ internacoes: [] }));
            const r = mesclarChecklists(leitura.linhas, banco.checklists || [], bPac.internacoes || [], app.usuario, agoraCurto());
            banco.checklists = r.linhas;
            if (r.novas || r.resolvidas) await gravarBanco('dispositivos', banco);
            return { ...r, semProntuario: r.linhas.filter(x => !String(x.Prontuario || '').trim()).length };
          });
          await arquivarOriginal(arquivo, 'bundles_1116_2166', 'checklists', resumo.novas);
          imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
            el('h2', {}, 'Importado'),
            el('p', {}, `${fmtInt(resumo.novas)} avaliações novas (${fmtInt(leitura.linhas.length - resumo.novas)} já estavam no banco); ${fmtInt(resumo.linhas.length)} no total.`),
            resumo.semProntuario ? el('p', { class: 'texto-suave' }, `${fmtInt(resumo.semProntuario)} avaliação(ões) sem prontuário: o atendimento não está no censo — importe o censo (2655) e elas se resolvem na próxima carga.`) : null,
            el('p', { class: 'texto-suave' }, 'As avaliações aparecem na ficha do paciente (linha do tempo) e no cartão de checklists da aba UTI.')));
        } catch (e) {
          imp.detalhes.replaceChildren(el('div', { class: 'cartao aviso-erro' }, 'Erro ao gravar: ' + e.message));
        }
      } }, 'Importar'),
      ' ',
      el('button', { onclick: () => { imp.forcarPlanilhaComum = true; processarArquivo(arquivo, 'auto'); } }, 'Não é isso — ler como planilha comum')),
    msg));
}

/* Movimentação de pacientes (2536): passagens por unidade (atendimento+prontuário+nome+
   tipo de acomodação). Grava as passagens de INTERNAÇÃO (com leito) na passagem por setores
   — base dos pacientes-dia por setor quando o censo NISS não cobre — e completa os nomes no
   cadastro. As passagens "Setor sem acomodação" (apoio, ambulatório, triagem, exames) ficam
   de fora: não são internação e inflariam o volume (estouravam a memória ao gravar). */
async function telaMovimentacaoPacientes(arquivo, leitura) {
  /* fora: passagens de outro estabelecimento (o 2536 vem sem filtro de hospital, 07/12/2026) */
  const atdFora = atendimentosDeOutroEstabelecimento(leitura.linhas);
  const deFora = leitura.linhas.filter(l => atdFora.has(normalizarProntuario(l.Atendimento))).length;
  const internacoes = leitura.linhas.filter(l => ehAcomodacaoInternacao(l.TipoAcomodacao) && !atdFora.has(normalizarProntuario(l.Atendimento)));
  /* 06/12/2026: a coluna "Prontuário" do 2536 é o CÓDIGO DA PESSOA, não o prontuário — criar
     cadastro por ela gerou 4.607 pacientes com número errado. O nome agora completa o cadastro
     pelo ATENDIMENTO → internação → prontuário verdadeiro; nenhum cadastro novo nasce daqui. */
  const nomePorAtendimento = new Map();
  for (const l of leitura.linhas) {
    const atd = normalizarProntuario(l.Atendimento);
    if (atd && String(l.NomePaciente || '').trim() && !nomePorAtendimento.has(atd)) nomePorAtendimento.set(atd, l.NomePaciente);
  }
  const previa = el('p', { class: 'texto-suave' });
  const simular = async () => {
    try {
      const bDen = await lerBanco('denominadores').catch(() => ({ passagem_setor: [] }));
      const existentes = new Set((bDen.passagem_setor || []).map(p => p.Atendimento + '|' + normalizarTexto(p.Setor) + '|' + p.EntradaSetor));
      let novos = 0;
      for (const l of internacoes) if (!existentes.has(l.Atendimento + '|' + normalizarTexto(l.Setor) + '|' + l.EntradaSetor)) novos++;
      previa.textContent = `Prévia: ${fmtInt(novos)} passagem(ns) de internação nova(s).`;
    } catch (e) { previa.textContent = 'Erro ao ler o banco: ' + e.message; }
  };
  simular();
  const setores = [...new Set(internacoes.map(l => l.Setor))].sort();
  const datas = internacoes.map(l => String(l.EntradaSetor).slice(0, 10)).filter(Boolean).sort();
  imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
    el('h2', {}, 'Movimentação de pacientes (passagem por setores)'),
    el('p', {}, `Reconheci ${arquivo.name}: ${fmtInt(leitura.linhas.length)} passagem(ns) no total; `
      + `${fmtInt(internacoes.length)} de INTERNAÇÃO (com leito), em ${fmtInt(setores.length)} setor(es), de ${datas[0] || '—'} a ${datas[datas.length - 1] || '—'}.`
      + (deFora ? ` ${fmtInt(deFora)} passagem(ns) de ${fmtInt(atdFora.size)} atendimento(s) de OUTRO estabelecimento ficam de fora (inclusive as de setor com o mesmo nome nos dois hospitais).` : '')),
    el('p', { class: 'texto-suave' }, 'Grava as passagens de INTERNAÇÃO (com leito) na passagem por setores — base dos pacientes-dia '
      + 'por setor quando o censo NISS não cobre — e completa os nomes no cadastro. As passagens em "Setor sem '
      + 'acomodação" (apoio, ambulatório, triagem, exames) ficam de fora: não são internação e inflariam o volume.'),
    el('details', {}, el('summary', {}, `${fmtInt(setores.length)} setor(es) de internação`), el('p', { class: 'texto-suave' }, setores.join(' · '))),
    previa,
    leitura.problemas.length ? el('details', {}, el('summary', {}, `${fmtInt(leitura.problemas.length)} linha(s) com problema`),
      el('ul', {}, leitura.problemas.slice(0, 30).map(p => el('li', {}, p)))) : null,
    el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-primario', onclick: async () => {
        imp.detalhes.replaceChildren(el('div', { class: 'cartao' }, el('p', {}, 'Gravando…')));
        try {
          const agora = agoraCurto();
          const r = await comTrava(['denominadores', 'pacientes'], async () => {
            const bDen = await lerBanco('denominadores').catch(() => ({}));
            bDen.passagem_setor = bDen.passagem_setor || [];
            /* Export diário (seg–sex; na segunda, sábado a segunda): a passagem que estava ABERTA
               no export anterior volta com a SAÍDA preenchida — atualiza a saída em vez de
               ignorar a linha como repetida (18/10/2026). */
            /* passagens já gravadas de atendimento do outro hospital (inclusive em setor de nome igual) saem */
            const antesFora = bDen.passagem_setor.length;
            bDen.passagem_setor = bDen.passagem_setor.filter(p => !atdFora.has(normalizarProntuario(p.Atendimento)));
            const passagensForaRetiradas = antesFora - bDen.passagem_setor.length;
            bDen.atendimentos_fora = bDen.atendimentos_fora || [];
            const jaFora = new Set(bDen.atendimentos_fora.map(x => normalizarProntuario(x.Atendimento)));
            let novosFora = 0;
            for (const a of atdFora) if (!jaFora.has(a)) { const l = leitura.linhas.find(x => normalizarProntuario(x.Atendimento) === a && categoriaDoSetor(x.Setor) === 'outro-estabelecimento');
              bDen.atendimentos_fora.push({ Atendimento: a, SetorDeFora: l ? l.Setor : '', VistoEm: hojeISO() }); novosFora++; }
            const porChave = new Map(bDen.passagem_setor.map(p => [p.Atendimento + '|' + normalizarTexto(p.Setor) + '|' + p.EntradaSetor, p]));
            const gerar = proximoID(bDen.passagem_setor, 'ID_Passagem', 'PSS');
            let novos = 0, saidasAtualizadas = 0, leitosAtualizados = 0;
            for (const l of internacoes) {
              const chave = l.Atendimento + '|' + normalizarTexto(l.Setor) + '|' + l.EntradaSetor;
              const ja = porChave.get(chave);
              if (ja) {
                if (String(l.SaidaSetor || '').trim() && String(ja.SaidaSetor || '') !== String(l.SaidaSetor)) { ja.SaidaSetor = l.SaidaSetor; saidasAtualizadas++; }
                if (l.CodigoPessoa && !String(ja.CodigoPessoa || '').trim()) ja.CodigoPessoa = l.CodigoPessoa;
                if (l.Leito && String(ja.Leito || '') !== l.Leito) { ja.Leito = l.Leito; leitosAtualizados++; }
                continue;
              }
              /* CodigoPessoa (a coluna "Prontuário" do 2536) vai junto como identificador de pessoa
                 do Tasy; Prontuario fica vazio — não é o prontuário (06/12/2026) */
              const nova = { ID_Passagem: gerar(), Atendimento: l.Atendimento, Setor: l.Setor,
                EntradaSetor: l.EntradaSetor, SaidaSetor: l.SaidaSetor, CriadoPor: app.usuario, CriadoEm: agora, Prontuario: '', CodigoPessoa: l.CodigoPessoa || '', Leito: l.Leito || '' };
              bDen.passagem_setor.push(nova);
              porChave.set(chave, nova);
              novos++;
            }
            const bPac = await lerBanco('pacientes');
            /* O 2536 é mais preciso (entrada e saída com hora): as passagens da foto que ele
               cobre saem, as abertas esquecidas fecham (reconciliarPassagens). */
            const rec = reconciliarPassagens(bDen.passagem_setor, bPac.internacoes || []);
            bDen.passagem_setor = rec.passagens;
            const mudouPassagens = saidasAtualizadas + leitosAtualizados + passagensForaRetiradas + novosFora + rec.cobertasPelo2536 + rec.fechadasPorPosterior + rec.fechadasPorAlta + rec.invalidas + rec.repetidas;
            /* altas e datas de internação inferidas pelas passagens (05/12/2026) */
            const ri = reconciliarInternacoes(bPac.internacoes || [], bDen.passagem_setor, { hoje: hojeISO(), cirurgias: ((await lerBanco('cirurgias').catch(() => ({}))).cirurgias) || [] });
            bPac.internacoes = ri.internacoes;
            const mudouInternacoes = ri.dataInternacaoCorrigida + ri.altasAdiadas + ri.altasPorSaida + ri.altasPorAusencia;
            /* nome só completa cadastro EXISTENTE, achado pelo atendimento (internação do censo) */
            const atuais = new Map((bPac.pacientes || []).map(p => [normalizarProntuario(p.Prontuario), p]));
            const prontDoAtd = new Map();
            for (const i of bPac.internacoes || []) { const a = normalizarProntuario(i.Atendimento), pr = normalizarProntuario(i.Prontuario); if (a && pr && !/^AT-/i.test(pr) && !prontDoAtd.has(a)) prontDoAtd.set(a, pr); }
            let nomes = 0;
            /* 07/12/2026: nenhum cadastro nasce do 2536 — internação (e cadastro) só vêm do censo */
            for (const [atd, nome] of nomePorAtendimento) {
              const ex = atuais.get(prontDoAtd.get(atd));
              if (ex && !String(ex.Nome || '').trim()) { ex.Nome = nome; nomes++; }
            }
            if (novos || mudouPassagens) await gravarBanco('denominadores', bDen);
            if (nomes || mudouInternacoes) await gravarBanco('pacientes', bPac);
            return { novos, nomes, rec, saidasAtualizadas, ri };
          });
          await arquivarOriginal(arquivo, 'movimentacao_2536', 'movimentacao', r.novos);
          imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
            el('h2', {}, 'Importado'),
            el('p', {}, `${fmtInt(r.novos)} passagem(ns) de internação nova(s); ${fmtInt(r.saidasAtualizadas)} saída(s) preenchida(s) em passagens que estavam abertas; ${fmtInt(r.nomes)} nome(s) completados.`),
            r.ri && (r.ri.altasPorSaida + r.ri.altasPorAusencia + r.ri.altasAdiadas + r.ri.dataInternacaoCorrigida) ? el('p', { class: 'texto-suave' }, `Internações: ${fmtInt(r.ri.altasPorSaida + r.ri.altasPorAusencia)} alta(s) inferida(s) pelas passagens, ${fmtInt(r.ri.altasAdiadas)} adiada(s), ${fmtInt(r.ri.dataInternacaoCorrigida)} data(s) de internação recuada(s).`) : null,
            el('p', {}, `Conferência com a foto diária: ${fmtInt(r.rec.cobertasPelo2536)} passagem(ns) da foto já cobertas por este relatório retiradas; `
              + `${fmtInt(r.rec.fechadasPorPosterior + r.rec.fechadasPorAlta)} abertas esquecidas fechadas; ${fmtInt(r.rec.invalidas + r.rec.repetidas)} inválidas/repetidas retiradas.`),
            el('p', { class: 'texto-suave' }, 'As taxas por setor passam a usar estes pacientes-dia quando o censo NISS não cobrir o período.')));
        } catch (e) {
          imp.detalhes.replaceChildren(el('div', { class: 'cartao aviso-erro' }, 'Erro ao gravar: ' + e.message));
        }
      } }, 'Importar passagens de internação'),
      ' ',
      el('button', { onclick: () => { imp.forcarPlanilhaComum = true; processarArquivo(arquivo, 'auto'); } },
        'Não é isso — ler como planilha comum'))));
}

/* SINAN — export NINDINET (.dbf): notificações JÁ FEITAS pela CCIH/NHE, para cruzar com os
   internados. Minimização LGPD: resolvemos o Prontuario pela identidade (nome + nascimento) e
   gravamos SÓ o prontuário + agravo/datas — nome, mãe, endereço e CNS não entram no banco. */
/* Protocolos de sepse da conversa do WhatsApp (11/12/2026): continuam a série da planilha dos
   enfermeiros no mesmo banco. O atendimento acha o prontuário pelo censo; "Setor 19" vira o nome do
   setor já usado no banco; protocolo que já existe (mesmo atendimento ou prontuário, data ±1 dia)
   só ganha os campos vazios — a planilha dos enfermeiros não é sobrescrita. */
async function telaSepseWhatsApp(arquivo, leitura) {
  const meses = {};
  leitura.casos.forEach(c => { const m = c.DataProtocolo.slice(0, 7); meses[m] = (meses[m] || 0) + 1; });
  const conf = leitura.casos.filter(c => c.SepseConfirmada === 'S').length, desc = leitura.casos.filter(c => c.SepseConfirmada === 'N').length;
  const inicio = el('input', { type: 'date', value: leitura.casos[0].DataProtocolo });
  imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
    el('h2', {}, 'Protocolo de sepse — conversa do WhatsApp'),
    el('p', {}, `Reconheci ${arquivo.name}: ${fmtInt(leitura.casos.length)} protocolo(s) de ${leitura.casos[0].DataProtocolo.split('-').reverse().join('/')} a ${leitura.casos[leitura.casos.length - 1].DataProtocolo.split('-').reverse().join('/')} `
      + `(${conf} com sepse confirmada, ${desc} descartada, ${leitura.casos.length - conf - desc} sem conclusão no texto).`),
    el('p', { class: 'texto-suave' }, Object.entries(meses).map(([m, n]) => `${m.slice(5)}/${m.slice(0, 4)}: ${n}`).join(' · ')),
    el('p', { class: 'texto-suave' }, 'Vai para o banco da sepse com Fonte = WhatsApp: atendimento, iniciais (nunca o nome), setor, NEWS, horários, antibiótico, lactato, diurese, expansão volêmica e o desfecho escrito. '
      + 'O prontuário sai do censo. Protocolo que já está no banco (pela planilha ou por uma importação anterior) só ganha o que estiver vazio. Antibiótico "já em uso" conta como na 1ª hora (regra da CCIH).'),
    el('div', { class: 'linha-campos' }, el('label', {}, 'Importar a partir de ', inicio)),
    el('div', { class: 'linha-botoes' }, el('button', { class: 'botao-primario', onclick: async () => {
      imp.detalhes.replaceChildren(el('div', { class: 'cartao' }, el('p', {}, 'Gravando…')));
      try {
        const r = await comTrava(['sepse'], async () => {
          const [bs, bp] = await Promise.all([lerBanco('sepse').catch(() => ({ casos: [] })), lerBanco('pacientes').catch(() => ({ internacoes: [] }))]);
          bs.casos = bs.casos || [];
          const prontPorAtd = new Map((bp.internacoes || []).map(i => [normalizarProntuario(i.Atendimento), normalizarProntuario(i.Prontuario)]));
          const setoresConhecidos = [...new Set(bs.casos.map(c => String(c.Setor || '').trim()).filter(Boolean).concat((config.vocabulario && config.vocabulario.setores) || []))];
          const setorDe = s => { const n = /^setor (\d+)$/i.exec(s || ''); if (!n) return s; const num = n[1].padStart(2, '0');
            return setoresConhecidos.find(x => new RegExp('^unidade 0?' + Number(num) + '\\b', 'i').test(x)) || s; };
          const gerar = proximoID(bs.casos, 'ID_Caso', 'SEP');
          let novos = 0, completados = 0, semProntuario = 0;
          for (const c0 of leitura.casos.filter(c => c.DataProtocolo >= inicio.value)) {
            const c = { ...c0, Setor: setorDe(c0.Setor), Prontuario: prontPorAtd.get(normalizarProntuario(c0.Atendimento)) || '' };
            if (!c.Prontuario) semProntuario++;
            const ja = casoSepseExistente(bs.casos, c);
            if (ja) {
              let mudou = false;
              for (const [k, v] of Object.entries(c)) if (v !== '' && v !== null && v !== undefined && !String(ja[k] ?? '').trim()) { ja[k] = v; mudou = true; }
              if (mudou) { ja.EditadoPor = app.usuario; ja.EditadoEm = agoraCurto(); completados++; }
              continue;
            }
            bs.casos.push({ ID_Caso: gerar(), ...c, ExcluidoIndicadores: 'N', CriadoPor: app.usuario, CriadoEm: agoraCurto() });
            novos++;
          }
          if (novos || completados) await gravarBanco('sepse', bs);
          return { novos, completados, semProntuario };
        });
        await arquivarOriginal(arquivo, 'sepse_whatsapp', 'sepse', r.novos);
        imp.detalhes.replaceChildren(el('div', { class: 'cartao' }, el('h2', {}, 'Importado'),
          el('p', {}, `${fmtInt(r.novos)} protocolo(s) novo(s); ${fmtInt(r.completados)} já existente(s) completado(s).`
            + (r.semProntuario ? ` ${fmtInt(r.semProntuario)} sem prontuário (atendimento fora do censo importado) — entram pelo atendimento.` : '')),
          el('button', { class: 'botao-secundario', onclick: () => navegar('sepse') }, 'Abrir a aba Sepse')));
      } catch (e) { imp.detalhes.replaceChildren(el('div', { class: 'cartao aviso-erro' }, 'Erro ao gravar: ' + e.message)); }
    } }, 'Importar os protocolos'))));
}

/* Arquivo de decisões do miniapp de segunda análise (11/12/2026): pede a senha da lista e aplica,
   como no cartão "Segunda análise no celular" da aba Infecções. */
function telaImportarValidacao(texto, arquivo) {
  const senha = el('input', { type: 'password', placeholder: 'senha da lista', autocomplete: 'off' });
  const saida = el('div', {});
  const aplicar = async () => { saida.replaceChildren(el('p', { class: 'texto-suave' }, 'Abrindo…')); saida.replaceChildren(await telaResultadoValidacao(texto, senha.value)); };
  senha.addEventListener('keydown', e => { if (e.key === 'Enter') aplicar(); });
  imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
    el('h2', {}, 'Decisões da segunda análise (celular)'),
    el('p', {}, `Reconheci ${arquivo.name} como o arquivo cifrado de decisões do miniapp de validação de IRAS.`),
    el('p', { class: 'texto-suave' }, 'Digite a senha usada para gerar a lista no celular. Cada decisão só é aplicada se o caso ainda estiver "em investigação".'),
    el('div', { class: 'linha-campos' }, senha, el('button', { class: 'botao-primario', onclick: aplicar }, 'Aplicar as decisões')),
    saida));
}

async function telaNotificacoesSinan(arquivo, leitura) {
  const foraLNC = leitura.linhas.filter(n => !n.NaLNC).length;
  const porPrazo = { imediata: 0, semanal: 0 };
  leitura.linhas.forEach(n => { if (porPrazo[n.Prazo] != null) porPrazo[n.Prazo]++; });
  const agravos = [...new Set(leitura.linhas.map(n => n.Agravo).filter(Boolean))].sort();
  imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
    el('h2', {}, 'Notificações do SINAN (NINDINET)'),
    el('p', {}, `Reconheci ${arquivo.name}: ${fmtInt(leitura.linhas.length)} notificação(ões), `
      + `${fmtInt(porPrazo.imediata)} imediata(s) e ${fmtInt(porPrazo.semanal)} semanal(is), em ${fmtInt(agravos.length)} agravo(s).`),
    el('p', { class: 'texto-suave' }, 'Vou resolver o prontuário de cada uma pela identidade (nome + nascimento) e gravar '
      + 'SÓ o prontuário, o agravo, as datas, o sexo, a idade e a inicial do nome — nome, filiação, endereço e CNS NÃO são gravados. O app não envia nada ao SINAN; '
      + 'guarda a notificação já feita para cruzar com os internados (notificado ✓ × pendente ⚠).'),
    foraLNC ? el('p', { class: 'texto-suave' }, `⚠ ${fmtInt(foraLNC)} notificação(ões) com CID fora da lista semente — entram pelo CID; revise o vocabulário depois.`) : null,
    el('details', {}, el('summary', {}, `${fmtInt(agravos.length)} agravo(s)`), el('p', { class: 'texto-suave' }, agravos.join(' · '))),
    leitura.problemas.length ? el('details', {}, el('summary', {}, `${fmtInt(leitura.problemas.length)} linha(s) com problema`),
      el('ul', {}, leitura.problemas.slice(0, 30).map(p => el('li', {}, p)))) : null,
    el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-primario', onclick: async () => {
        imp.detalhes.replaceChildren(el('div', { class: 'cartao' }, el('p', {}, 'Gravando…')));
        try {
          const agora = agoraCurto();
          const r = await comTrava(['sinan', 'pacientes'], async () => {
            const bPac = await lerBanco('pacientes');
            /* identidade (nome + nascimento) → prontuário. Nome só sozinho casa quando é único. */
            const porNomeNasc = new Map(), porNome = new Map(), nomeDuplicado = new Set();
            for (const p of (bPac.pacientes || [])) {
              const nome = normalizarTexto(p.Nome), nasc = String(p.DataNascimento || '').slice(0, 10);
              if (!nome) continue;
              if (nasc) porNomeNasc.set(nome + '|' + nasc, p.Prontuario);
              if (porNome.has(nome)) nomeDuplicado.add(nome); else porNome.set(nome, p.Prontuario);
            }
            const resolver = (nome, nasc) => {
              const n = normalizarTexto(nome), d = String(nasc || '').slice(0, 10);
              return porNomeNasc.get(n + '|' + d) || (!nomeDuplicado.has(n) ? porNome.get(n) : '') || '';
            };
            const bSin = await lerBanco('sinan').catch(() => ({}));
            bSin.notificacoes = bSin.notificacoes || [];
            const existentes = new Set(bSin.notificacoes.map(n => String(n.NumeroSinan)));
            const gerar = proximoID(bSin.notificacoes, 'ID_Notificacao', 'SIN');
            let novas = 0, identificadas = 0;
            /* notificação já importada: completa o que estava vazio (datas, agravo mapeado, classificação,
               evolução) — reimportar o mesmo export corrige o banco sem duplicar (04/12/2026) */
            const porNumero = new Map(bSin.notificacoes.map(x => [String(x.NumeroSinan), x]));
            let completadas = 0;
            for (const n of leitura.linhas) {
              const ja = n.NumeroSinan ? porNumero.get(String(n.NumeroSinan)) : null;
              if (ja) {
                let mudou = false;
                for (const [k, v] of [['DataNotificacao', n.DataNotificacao], ['DataSintomas', n.DataSintomas], ['Classificacao', n.Classificacao], ['Evolucao', n.Evolucao], ['Prazo', n.Prazo],
                  ['Sexo', n.Sexo], ['Inicial', n.Inicial], ['IdadeAnos', n.IdadeAnos]]) {
                  if (v && !String(ja[k] || '').trim()) { ja[k] = v; mudou = true; }
                }
                if (n.Agravo && !/^CID /.test(n.Agravo) && /^CID /.test(String(ja.Agravo || ''))) { ja.Agravo = n.Agravo; mudou = true; }
                if (!String(ja.Prontuario || '').trim()) { const p2 = normalizarProntuario(resolver(n.NomePaciente, n.Nascimento)); if (p2) { ja.Prontuario = p2; ja.Identificado = 'sim'; identificadas++; mudou = true; } }
                if (mudou) completadas++;
                continue;
              }
              if (n.NumeroSinan && existentes.has(String(n.NumeroSinan))) continue;
              if (n.NumeroSinan) existentes.add(String(n.NumeroSinan));
              const pront = normalizarProntuario(resolver(n.NomePaciente, n.Nascimento));
              if (pront) identificadas++;
              bSin.notificacoes.push({ ID_Notificacao: gerar(), NumeroSinan: n.NumeroSinan, Prontuario: pront,
                Agravo: n.Agravo, CID: n.CID, Prazo: n.Prazo, DataNotificacao: n.DataNotificacao, DataSintomas: n.DataSintomas,
                Municipio: n.Municipio, Unidade: n.Unidade, Classificacao: n.Classificacao, Evolucao: n.Evolucao,
                Sexo: n.Sexo, Inicial: n.Inicial, IdadeAnos: n.IdadeAnos,
                Identificado: pront ? 'sim' : 'nao', NotificadoPor: '', CriadoPor: app.usuario, CriadoEm: agora });
              novas++;
            }
            if (novas || completadas) await gravarBanco('sinan', bSin);
            return { novas, identificadas, completadas };
          });
          await arquivarOriginal(arquivo, 'sinan_nindinet', 'sinan', r.novas);
          imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
            el('h2', {}, 'Importado'),
            el('p', {}, `${fmtInt(r.novas)} notificação(ões) nova(s); ${fmtInt(r.identificadas)} ligada(s) a um paciente do cadastro${r.completadas ? `; ${fmtInt(r.completadas)} já importada(s) completada(s) (datas/agravo)` : ''}.`),
            el('p', { class: 'texto-suave' }, 'As não identificadas ficam contabilizadas pelo agravo, sem nome. O cruzamento com os internados aparece na aba Notificáveis.')));
        } catch (e) {
          imp.detalhes.replaceChildren(el('div', { class: 'cartao aviso-erro' }, 'Erro ao gravar: ' + e.message));
        }
      } }, 'Importar notificações'),
      ' ',
      el('button', { onclick: () => { imp.forcarPlanilhaComum = true; processarArquivo(arquivo, 'auto'); } },
        'Não é isso — ler como planilha comum'))));
}

/* Registro de Infecção Hospitalar (1186, CCIH) — 06/12/2026. É o que a CCIH DIGITOU no Tasy
   (o 2485 do IMAS vem vazio). Conciliação: cada registro procura um caso do mesmo paciente com
   data de infecção a até 3 dias da data clínica (ou da data do registro) → vira "digitado" e
   recebe a Ficha em ID_Tasy. Registro sem par entra como SUSPEITA ("em investigação") com a
   ficha no critério, para a CCIH confirmar a topografia na aba Infecções — ou descartar, se foi
   digitado por engano. Não traz topografia nem nome para o cadastro. */
async function telaRegistroIH(arquivo, leitura) {
  const campoCriar = el('input', { type: 'checkbox', checked: '' });
  const previa = el('p', { class: 'texto-suave' });
  const listaSemPar = el('div', {});
  const dias = (a, b) => Math.abs(Math.round((Date.parse(a) - Date.parse(b)) / 864e5));
  const conciliar = (casos, internacoes, pacientes, gravar) => {
    const prontDoAtd = new Map();
    for (const i of internacoes || []) { const a = normalizarProntuario(i.Atendimento), pr = normalizarProntuario(i.Prontuario); if (a && pr && !prontDoAtd.has(a)) prontDoAtd.set(a, pr); }
    /* o mesmo paciente pode estar sob outro prontuário (identidade fragmentada): o nome do
       relatório desempata — só para ACHAR o caso, nunca para criar cadastro */
    const prontsDoNome = new Map();
    for (const p of pacientes || []) { const n = normalizarTexto(p.Nome); if (!n) continue; if (!prontsDoNome.has(n)) prontsDoNome.set(n, new Set()); prontsDoNome.get(n).add(normalizarProntuario(p.Prontuario)); }
    const porPront = new Map();
    for (const c of casos) { const k = normalizarProntuario(c.Prontuario); if (!porPront.has(k)) porPront.set(k, []); porPront.get(k).push(c); }
    const gerar = proximoID(casos, 'ID_IRAS', 'IRA');
    const r = { digitados: 0, jaDigitados: 0, reabertos: 0, semPar: [], criados: 0, fichasPorID: 0, repetidosTasy: 0 };
    /* suspeitas criadas NESTA importação: outra ficha do mesmo episódio (o Tasy às vezes tem a mesma
       infecção registrada duas vezes) cai nela em vez de criar outra (08/12/2026) */
    const criadosAgora = new Set();
    const hoje = hojeISO();
    for (const o of leitura.linhas) {
      const pront = prontDoAtd.get(normalizarProntuario(o.Atendimento)) || ('AT-' + o.Atendimento);
      const prontsPessoa = new Set([normalizarProntuario(pront), ...(prontsDoNome.get(normalizarTexto(o.NomePaciente)) || [])]);
      const cands = [...prontsPessoa].flatMap(k => porPront.get(k) || []);
      const porFicha = o.Ficha ? casos.find(c => String(c.ID_Tasy || '') === o.Ficha) : null;
      const comData = cands.filter(c => /^\d{4}-/.test(String(c.DataInfeccao || '')));
      let perto = porFicha || comData.filter(c => dias(c.DataInfeccao, o.DataInfeccao) <= 3 || (o.DataRegistro && dias(c.DataInfeccao, o.DataRegistro) <= 3))
        .sort((a, b) => dias(a.DataInfeccao, o.DataInfeccao) - dias(b.DataInfeccao, o.DataInfeccao))[0];
      /* A data do Tasy costuma ser a do REGISTRO, não a clínica (no 1186 de 06/12/2026, 7 casos
         digitados estavam lá com 4–35 dias de diferença). Se o paciente tem UM só caso a até 45
         dias, é ele; com mais de um, não arrisca — vira suspeita para a CCIH decidir. */
      if (!perto) { const janela = comData.filter(c => dias(c.DataInfeccao, o.DataInfeccao) <= 45); if (janela.length === 1) perto = janela[0]; }
      if (perto && criadosAgora.has(perto)) {
        r.repetidosTasy++;
        if (gravar && o.Ficha) perto.CriterioDiagnostico += ` · ficha repetida no Tasy: ${o.Ficha}`;
        continue;
      }
      if (perto) {
        const st = normalizarTexto(perto.StatusInvestigacao);
        /* Caso que JÁ carrega esta ficha foi conciliado numa importação anterior: a decisão da
           CCIH sobre ele (inclusive descartar uma digitação indevida) fica de pé — reimportar o
           1186 toda semana não pode reabrir nem recriar nada (pedido de 06/12/2026). */
        if (porFicha) { if (st === 'digitado') r.jaDigitados++; continue; }
        if (gravar) {
          if (o.Ficha && !String(perto.ID_Tasy || '').trim()) { perto.ID_Tasy = o.Ficha; r.fichasPorID++; }
          if (st !== 'digitado') {
            if (st === 'descartado') { perto.Observacoes = [String(perto.Observacoes || '').trim(), `Reaberto como "digitado": consta no Registro de Infecção Hospitalar do Tasy (ficha ${o.Ficha}, ${hoje}).`].filter(Boolean).join('\n'); r.reabertos++; }
            perto.StatusInvestigacao = 'digitado'; perto.DigitadoPor = perto.DigitadoPor || app.usuario; perto.DigitadoEm = perto.DigitadoEm || hoje;
          }
        }
        if (st === 'digitado') r.jaDigitados++; else { r.digitados++; if (st === 'descartado' && !gravar) r.reabertos++; }
        continue;
      }
      r.semPar.push(o);
      if (campoCriar.checked) {
        r.criados++;
        const novo = { ID_IRAS: gravar ? gerar() : '', Prontuario: pront, DataInfeccao: o.DataInfeccao, Topografia: '', Setor: o.Setor || '',
          CriterioDiagnostico: `Registrado no Tasy pela CCIH (ficha ${o.Ficha}) sem par no aplicativo — topografia a preencher`,
          StatusInvestigacao: 'em investigação', ID_Tasy: o.Ficha, NotificadoANVISA: '', CriadoPor: app.usuario, CriadoEm: agoraCurto() };
        if (gravar) casos.push(novo);
        criadosAgora.add(novo);
        const kp = normalizarProntuario(pront);
        if (!porPront.has(kp)) porPront.set(kp, []);
        porPront.get(kp).push(novo);
      }
    }
    return r;
  };
  const simular = async () => {
    try {
      const [bIras, bPac] = await Promise.all([lerBanco('iras'), lerBanco('pacientes')]);
      const r = conciliar(JSON.parse(JSON.stringify(bIras.casos || [])), bPac.internacoes || [], bPac.pacientes || [], false);
      previa.textContent = `Prévia: ${fmtInt(r.digitados)} caso(s) do app passam a "digitado" (${fmtInt(r.reabertos)} estavam descartados e são reabertos); `
        + `${fmtInt(r.jaDigitados)} já eram digitados; ${fmtInt(r.semPar.length)} registro(s) do Tasy sem par no app`
        + (r.repetidosTasy ? ` (${fmtInt(r.repetidosTasy)} outra(s) ficha(s) repetida(s) no Tasy juntam-se à mesma suspeita)` : '')
        + (campoCriar.checked ? ` — entram como suspeitas, para confirmar a topografia na aba Infecções.` : ' — ficam só na lista abaixo.');
      listaSemPar.replaceChildren(r.semPar.length ? el('details', {}, el('summary', {}, `${fmtInt(r.semPar.length)} registro(s) do Tasy sem par no aplicativo`),
        el('table', { class: 'tabela' }, el('thead', {}, el('tr', {}, ['Atendimento', 'Ficha', 'Data', 'Registro', 'Setor de origem'].map(t => el('th', {}, t)))),
          el('tbody', {}, r.semPar.map(o => el('tr', {}, [o.Atendimento, o.Ficha, o.DataInfeccao, o.DataRegistro, o.Setor].map(v => el('td', {}, v || '—'))))))) : null);
    } catch (e) { previa.textContent = 'Erro ao ler o banco: ' + e.message; }
  };
  campoCriar.addEventListener('change', simular);
  simular();
  const datas = leitura.linhas.map(l => l.DataInfeccao).sort();
  imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
    el('h2', {}, 'Registro de Infecção Hospitalar do Tasy (1186 — o que a CCIH digitou)'),
    el('p', {}, `Reconheci ${arquivo.name}: ${fmtInt(leitura.linhas.length)} registro(s), de ${datas[0] || '—'} a ${datas[datas.length - 1] || '—'}.`),
    el('p', { class: 'texto-suave' }, 'Cada registro procura o caso do mesmo paciente (pelo atendimento ou pelo nome) com data de infecção a até 3 dias — ou a até 45 dias, quando é o único caso do paciente: o caso vira "digitado" e guarda o nº da ficha do Tasy. '
      + 'O relatório não traz a topografia — ela continua a do aplicativo.'),
    el('label', { style: 'display:block;margin:.3em 0' }, campoCriar, ' Registros sem par entram como suspeitas ("em investigação"), com a ficha no critério'),
    previa, listaSemPar,
    leitura.problemas.length ? el('details', {}, el('summary', {}, `${fmtInt(leitura.problemas.length)} linha(s) com problema`), el('ul', {}, leitura.problemas.slice(0, 30).map(p => el('li', {}, p)))) : null,
    el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-primario', onclick: async () => {
        imp.detalhes.replaceChildren(el('div', { class: 'cartao' }, el('p', {}, 'Gravando…')));
        try {
          const r = await comTrava(['iras'], async () => {
            const bIras = await lerBanco('iras'); const bPac = await lerBanco('pacientes');
            bIras.casos = bIras.casos || [];
            const rr = conciliar(bIras.casos, bPac.internacoes || [], bPac.pacientes || [], true);
            await gravarBanco('iras', bIras);
            return rr;
          });
          await arquivarOriginal(arquivo, 'registro_ih_1186', 'registro_ih', r.digitados + r.criados);
          imp.detalhes.replaceChildren(el('div', { class: 'cartao' }, el('h2', {}, 'Importado'),
            el('p', {}, `${fmtInt(r.digitados)} caso(s) marcado(s) como digitado(s) (${fmtInt(r.reabertos)} reaberto(s) do descarte); ${fmtInt(r.fichasPorID)} ficha(s) do Tasy guardada(s); `
              + `${fmtInt(r.jaDigitados)} já eram digitados; ${fmtInt(r.criados)} suspeita(s) criada(s) a partir de registros sem par`
              + (r.repetidosTasy ? `; ${fmtInt(r.repetidosTasy)} ficha(s) repetida(s) no Tasy juntaram-se à mesma suspeita.` : '.')),
            el('p', { class: 'texto-suave' }, 'Confira na aba Infecções as suspeitas "Registrado no Tasy pela CCIH (ficha …)": confirme a topografia ou descarte se foi digitação indevida.')));
        } catch (e) { imp.detalhes.replaceChildren(el('div', { class: 'cartao aviso-erro' }, 'Erro ao gravar: ' + e.message)); }
      } }, 'Conciliar com o Tasy'),
      ' ',
      el('button', { onclick: () => { imp.forcarPlanilhaComum = true; processarArquivo(arquivo, 'auto'); } }, 'Não é isso — ler como planilha comum'))));
}

/* Consumo de antimicrobianos da farmácia (2381 por setor/mês; 2380 por atendimento) — 06/12/2026.
   Grava em antibioticos.consumo_farmacia por competência × setor × apresentação: reimportar o
   mesmo mês substitui as quantidades (não soma). É a fonte do DDD por dispensação na Reunião. */
async function telaConsumoFarmacia(arquivo, leitura) {
  const comps = [...new Set(leitura.linhas.map(l => l.Competencia))].sort();
  const previa = el('p', { class: 'texto-suave' });
  const chave = l => l.Competencia + '|' + normalizarTexto(l.Setor) + '|' + normalizarTexto(l.Apresentacao) + '|' + (l.Fonte || '');
  const simular = async () => {
    try {
      const b = await lerBanco('antibioticos');
      const ex = new Set((b.consumo_farmacia || []).map(chave));
      const novos = leitura.linhas.filter(l => !ex.has(chave(l))).length;
      previa.textContent = `Prévia: ${fmtInt(novos)} linha(s) nova(s); ${fmtInt(leitura.linhas.length - novos)} já existente(s) terão a quantidade atualizada.`;
    } catch (e) { previa.textContent = 'Erro ao ler o banco: ' + e.message; }
  };
  simular();
  const totalPorMes = comps.map(c => [c, leitura.linhas.filter(l => l.Competencia === c).reduce((s, l) => s + Number(l.Quantidade || 0), 0)]);
  imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
    el('h2', {}, `Consumo de antimicrobianos da farmácia (Tasy ${leitura.fonte})`),
    el('p', {}, `Reconheci ${arquivo.name}: ${fmtInt(leitura.lidas)} linha(s) → ${fmtInt(leitura.linhas.length)} grupo(s) competência × setor × apresentação, `
      + `${fmtInt(comps.length)} competência(s) de ${comps[0] || '—'} a ${comps[comps.length - 1] || '—'}; ${fmtInt(new Set(leitura.linhas.map(l => l.Antibiotico)).size)} antimicrobiano(s).`),
    el('p', { class: 'texto-suave' }, '"Qt movimento" é a quantidade DISPENSADA (frascos, comprimidos, bolsas). Com a concentração por unidade e a tabela de DDD (config, aba ddd_antibioticos), '
      + 'vira DDD por 1.000 pacientes-dia na Reunião — o indicador oficial de consumo, ao lado do DOT das prescrições.'),
    el('details', {}, el('summary', {}, 'Unidades dispensadas por competência'), el('ul', { class: 'texto-suave' }, totalPorMes.map(([c, n]) => el('li', {}, `${c}: ${fmtInt(Math.round(n))}`)))),
    previa,
    el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-primario', onclick: async () => {
        imp.detalhes.replaceChildren(el('div', { class: 'cartao' }, el('p', {}, 'Gravando…')));
        try {
          const r = await comTrava(['antibioticos'], async () => {
            const b = await lerBanco('antibioticos');
            b.consumo_farmacia = b.consumo_farmacia || [];
            const por = new Map(b.consumo_farmacia.map(l => [chave(l), l]));
            const gerar = proximoID(b.consumo_farmacia, 'ID_Consumo', 'CON');
            let novos = 0, atualizados = 0;
            for (const l of leitura.linhas) {
              const ja = por.get(chave(l));
              if (ja) { if (Number(ja.Quantidade) !== l.Quantidade || Number(ja.Valor) !== l.Valor) { ja.Quantidade = l.Quantidade; ja.Valor = l.Valor; atualizados++; } continue; }
              const nova = { ID_Consumo: gerar(), ...l, CriadoPor: app.usuario, CriadoEm: agoraCurto() };
              b.consumo_farmacia.push(nova); por.set(chave(l), nova); novos++;
            }
            await gravarBanco('antibioticos', b);
            return { novos, atualizados };
          });
          await arquivarOriginal(arquivo, leitura.fonte === '2380' ? 'consumo_2380' : 'consumo_2381', 'consumo_farmacia', r.novos);
          imp.detalhes.replaceChildren(el('div', { class: 'cartao' }, el('h2', {}, 'Importado'),
            el('p', {}, `${fmtInt(r.novos)} linha(s) nova(s) de consumo; ${fmtInt(r.atualizados)} atualizada(s). O DDD por dispensação aparece na Reunião (consumo de antibióticos).`)));
        } catch (e) { imp.detalhes.replaceChildren(el('div', { class: 'cartao aviso-erro' }, 'Erro ao gravar: ' + e.message)); }
      } }, 'Importar consumo da farmácia'),
      ' ',
      el('button', { onclick: () => { imp.forcarPlanilhaComum = true; processarArquivo(arquivo, 'auto'); } }, 'Não é isso — ler como planilha comum'))));
}

/* IMAS — Ficha de ocorrência por classificação (2485): a lista oficial de IRAS. Grava
   direto nos casos, SEM duplicar episódio já conhecido (registrarCasoIras pela identidade
   do paciente + grupo de topografia + janela de datas) e SEM mexer no status de um caso
   que já existe aqui — só completa campos vazios. Casos que só existem no IMAS entram com
   o status da classificação (Confirmada → confirmado). */
function telaImasOcorrencias(arquivo, leitura) {
  const campoCriterio = el('input', { type: 'text', value: 'Notificação IMAS', style: 'width:220px' });
  /* O IMAS é a lista OFICIAL de IRAS do Tasy: um caso confirmado aqui que aparece nela já foi
     digitado no Tasy. Por padrão, conciliamos — marcamos esses como "digitado" para saírem da
     fila de digitação (aba Infecções), como pedido. */
  const campoConciliar = el('input', { type: 'checkbox', checked: '' });
  const previa = el('p', { class: 'texto-suave' });
  const candidatosDe = (casos, pacientes, internacoes) => {
    const identidadeDe = identidadePorNome(pacientes);
    /* Sem prontuário no IMAS: resolve pelo atendimento no censo antes de cair no provisório
       "AT-" — senão o caso não casa com o já existente (05/11/2026). */
    const prontuarioDoAtendimento = new Map((internacoes || []).filter(i => String(i.Atendimento || '').trim() && String(i.Prontuario || '').trim())
      .map(i => [normalizarProntuario(i.Atendimento), normalizarProntuario(i.Prontuario)]));
    const gerar = proximoID(casos, 'ID_IRAS', 'IRA');
    let novos = 0, vinculados = 0, digitados = 0, completadas = 0, descartadasAqui = 0;
    const pendentes = [];
    for (const o of leitura.linhas) {
      /* O "Pront." do 2485 muitas vezes é OUTRO número da mesma pessoa (identidade fragmentada);
         o atendimento leva ao prontuário do censo — ele vem primeiro, e o "Pront." fica como
         segundo identificador (12/12/2026). */
      const doCenso = prontuarioDoAtendimento.get(normalizarProntuario(o.Atendimento)) || '';
      const doImas = normalizarProntuario(o.Prontuario);
      let pront = doCenso || doImas || (o.Atendimento ? 'AT-' + o.Atendimento : '');
      if (!pront) continue;
      const outros = [doCenso, doImas].filter(x => x && x !== pront);
      /* Caso já importado antes com o outro número: segue nele, para não duplicar. */
      const existeCom = p => casos.some(k => mesmoCasoIras(k, { Prontuario: p, DataInfeccao: o.DataInfeccao, Topografia: o.Topografia }, undefined, identidadeDe));
      if (!existeCom(pront)) { const alt = outros.find(existeCom); if (alt) pront = alt; }
      const candidato = {
        Prontuario: pront, DataInfeccao: o.DataInfeccao, Topografia: o.Topografia, Setor: o.Setor,
        Procedimento: o.Procedimento || '', CriterioDiagnostico: campoCriterio.value + (o.TopografiaIMAS ? ' — ' + o.TopografiaIMAS : ''),
        StatusInvestigacao: o.StatusInvestigacao, NotificadoANVISA: '', CriadoPor: app.usuario, CriadoEm: agoraCurto()
      };
      /* Suspeita "sem par" do 1186 (ficha do Tasy sem topografia): o 2485 completa o sítio nela em
         vez de abrir outro caso; a que a CCIH já descartou fica descartada (11/12/2026). */
      const candImas = { ...candidato, TopografiaIMAS: o.TopografiaIMAS };
      const comp = completarSuspeitaSemTopografia(casos, candImas, identidadeDe, o.Atendimento, { usuario: app.usuario, hoje: hojeISO() },
        { outrosProntuarios: [doCenso, doImas].filter(x => x && x !== pront) });
      /* Par a mais de 3 dias: não completa nem abre caso ao lado — fica para alguém apontar. */
      if (comp) { if (comp.descartada) descartadasAqui++; else if (comp.pendente) pendentes.push({ ID_IRAS: comp.caso.ID_IRAS, dias: comp.dias, candidato: candImas, nome: o.NomePaciente, dataSuspeita: comp.caso.DataInfeccao }); else completadas++; continue; }
      const r = registrarCasoIras(casos, candidato, gerar, identidadeDe);
      if (r.novo) novos++; else vinculados++;
      /* Conciliação: caso que já existe aqui e está CONFIRMADO (aguardando digitação) e aparece
         no IMAS → digitado, e sai da fila. Não mexe em descartado nem em quem já é digitado. */
      if (campoConciliar.checked && r.caso && !r.novo && normalizarTexto(r.caso.StatusInvestigacao) === 'confirmado') {
        r.caso.StatusInvestigacao = 'digitado'; r.caso.DigitadoPor = app.usuario; r.caso.DigitadoEm = hojeISO();
        digitados++;
      }
    }
    return { novos, vinculados, digitados, completadas, descartadasAqui, pendentes };
  };
  const simular = async () => {
    try {
      const [bIras, bPac] = await Promise.all([lerBanco('iras'), lerBanco('pacientes')]);
      const copia = JSON.parse(JSON.stringify(bIras.casos || []));
      const r = candidatosDe(copia, bPac.pacientes || [], bPac.internacoes || []);
      previa.textContent = `Prévia: ${fmtInt(r.novos)} caso(s) novo(s) e ${fmtInt(r.vinculados)} que já existem aqui (não duplicam)`
        + (r.digitados ? `; ${fmtInt(r.digitados)} confirmado(s) marcado(s) como digitado(s)` : '')
        + (r.completadas ? `; ${fmtInt(r.completadas)} suspeita(s) do Tasy sem topografia recebe(m) o sítio (continuam em investigação, para confirmar)` : '')
        + (r.descartadasAqui ? `; ${fmtInt(r.descartadasAqui)} já descartada(s) aqui, mantida(s)` : '')
        + (r.pendentes.length ? `; ${fmtInt(r.pendentes.length)} possível(is) par(es) a mais de ${IMAS_PAR_AUTOMATICO_DIAS} dias de uma suspeita sem topografia — ficam para você apontar depois de importar` : '')
        + (leitura.ignoradasDescartadas ? `; ${fmtInt(leitura.ignoradasDescartadas)} descartada(s) no IMAS, ignorada(s)` : '') + '.';
    } catch (e) { previa.textContent = 'Erro ao ler o banco: ' + e.message; }
  };
  campoCriterio.addEventListener('change', simular);
  campoConciliar.addEventListener('change', simular);
  simular();
  const setores = [...new Set(leitura.linhas.map(l => l.Setor))].sort();
  imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
    el('h2', {}, 'IRAS do IMAS (ficha de ocorrência por classificação)'),
    el('p', {}, `Reconheci ${arquivo.name} como a lista de IRAS do IMAS: ${fmtInt(leitura.linhas.length)} ocorrência(s) em ${fmtInt(setores.length)} setor(es).`),
    el('p', { class: 'texto-suave' }, 'Entram como casos de IRAS (topografia e, nas ISC, o procedimento). O que já existe aqui não duplica, '
      + 'e o status de um caso que já está no app não é alterado — serve para conferir e completar. O texto abaixo vai ao critério diagnóstico de cada caso.'),
    el('div', { class: 'linha-campos' }, el('label', {}, 'Critério diagnóstico: ', campoCriterio)),
    el('label', { style: 'display:block;margin:.3em 0' }, campoConciliar, ' Marcar como digitados os casos confirmados que aparecem no IMAS (saem da fila de digitação)'),
    previa,
    leitura.problemas.length ? el('details', {},
      el('summary', {}, `${fmtInt(leitura.problemas.length)} linha(s) com problema`),
      el('ul', {}, leitura.problemas.slice(0, 30).map(p => el('li', {}, p)))) : null,
    el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-primario', onclick: async () => {
        imp.detalhes.replaceChildren(el('div', { class: 'cartao' }, el('p', {}, 'Gravando…')));
        try {
          const resumo = await comTrava(['iras', 'pacientes'], async () => {
            const bIras = await lerBanco('iras');
            const bPac = await lerBanco('pacientes');
            bIras.casos = bIras.casos || [];
            const r = candidatosDe(bIras.casos, bPac.pacientes || [], bPac.internacoes || []);
            /* Nome do paciente vive no cadastro, não no caso: upsert por prontuário. */
            const porPront = new Map((bPac.pacientes || []).map(p => [normalizarProntuario(p.Prontuario), p]));
            let mudouPac = false;
            const doAtend = new Map((bPac.internacoes || []).filter(i => String(i.Atendimento || '').trim() && String(i.Prontuario || '').trim())
              .map(i => [normalizarProntuario(i.Atendimento), normalizarProntuario(i.Prontuario)]));
            for (const o of leitura.linhas) {
              const pront = doAtend.get(normalizarProntuario(o.Atendimento)) || normalizarProntuario(o.Prontuario);
              if (!pront || !String(o.NomePaciente || '').trim()) continue;
              const ex = porPront.get(pront);
              if (!ex) { const novo = { Prontuario: pront, Nome: o.NomePaciente, CriadoPor: app.usuario, CriadoEm: agoraCurto() }; bPac.pacientes.push(novo); porPront.set(pront, novo); mudouPac = true; }
              else if (!String(ex.Nome || '').trim()) { ex.Nome = o.NomePaciente; mudouPac = true; }
            }
            await gravarBanco('iras', bIras);
            if (mudouPac) await gravarBanco('pacientes', bPac);
            /* Episódios que continuam duplicados no banco (de antes, ou com nome diferente do
               mesmo sítio): a fusão remove linhas, então só acontece na aba Infecções, com
               confirmação — aqui só contamos para avisar. */
            r.duplicados = agruparCasosIrasDuplicados(bIras.casos, undefined, identidadePorNome(bPac.pacientes || [])).length;
            return r;
          });
          await arquivarOriginal(arquivo, 'iras_2485', 'imas', resumo.novos);
          imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
            el('h2', {}, 'Importado'),
            el('p', {}, `${fmtInt(resumo.novos)} caso(s) novo(s); ${fmtInt(resumo.vinculados)} já existiam (completados sem duplicar)`
              + (resumo.digitados ? `; ${fmtInt(resumo.digitados)} confirmado(s) marcado(s) como digitado(s)` : '')
              + (resumo.completadas ? `; ${fmtInt(resumo.completadas)} suspeita(s) "Registrado no Tasy" sem topografia recebeu(ram) o sítio — continuam em investigação, confirme na aba Infecções` : '')
              + (resumo.descartadasAqui ? `; ${fmtInt(resumo.descartadasAqui)} já descartada(s) aqui, mantida(s)` : '') + '.'),
            resumo.pendentes.length ? cartaoParesImas(resumo.pendentes) : null,
            resumo.duplicados ? el('p', { class: 'aviso-erro-texto' }, `⚠ ${fmtInt(resumo.duplicados)} episódio(s) seguem com casos duplicados no banco (mesmo paciente e mesmo sítio em até ${IRAS_JANELA_DUPLICATA_DIAS} dias) — use "Fundir duplicatas" na aba Infecções.`) : null,
            el('p', { class: 'texto-suave' }, 'Confira na aba Infecções. Casos confirmados no IMAS entram como confirmados; suspeitos vão para a fila de confirmação. '
              + 'Quando o IMAS traz o mesmo episódio com um nome mais profundo ou mais grave (ISC profunda em vez de superficial, pneumonia em vez de traqueobronquite), o caso daqui é atualizado para ele.')));
        } catch (e) {
          imp.detalhes.replaceChildren(el('div', { class: 'cartao aviso-erro' }, 'Erro ao gravar: ' + e.message));
        }
      } }, 'Importar IRAS do IMAS'),
      ' ',
      el('button', { onclick: () => { imp.forcarPlanilhaComum = true; processarArquivo(arquivo, 'auto'); } },
        'Não é isso — ler como planilha comum'))));
}

/* Pares 2485 × suspeita "Registrado no Tasy" sem topografia a MAIS de 3 dias: o app não junta
   sozinho (decisão de 12/12/2026); quem conhece o caso aponta "É a mesma infecção" e só então
   o sítio entra, com o nome de quem apontou na observação. */
function cartaoParesImas(pendentes) {
  const fmt = d => String(d || '').slice(0, 10).split('-').reverse().join('/');
  return el('div', { class: 'cartao' },
    el('h3', {}, `${fmtInt(pendentes.length)} possível(is) par(es) para você apontar`),
    el('p', { class: 'texto-suave' }, `A ocorrência do IMAS e a suspeita do Tasy sem topografia são do mesmo paciente, mas a mais de ${IMAS_PAR_AUTOMATICO_DIAS} dias de distância. `
      + 'Se for a mesma infecção, aponte: a suspeita recebe o sítio e continua em investigação. Se não for, deixe como está.'),
    el('ul', {}, pendentes.map(p => {
      const linha = el('li', {}, `${p.ID_IRAS} — ${p.nome || 'paciente'}: suspeita de ${fmt(p.dataSuspeita)} × IMAS de ${fmt(p.candidato.DataInfeccao)} `
        + `(${p.dias} dias) — ${p.candidato.TopografiaIMAS || p.candidato.Topografia}${p.candidato.Procedimento ? ' — ' + p.candidato.Procedimento : ''} `);
      const botao = el('button', { onclick: async () => {
        botao.disabled = true;
        try {
          const ok = await comTrava(['iras'], async () => {
            const b = await lerBanco('iras');
            const alvo = (b.casos || []).find(k => k.ID_IRAS === p.ID_IRAS);
            if (!alvo || String(alvo.Topografia || '').trim()) return false;
            aplicarTopografiaImas(alvo, p.candidato, { usuario: app.usuario, hoje: hojeISO(), apontadoPor: app.usuario });
            alvo.EditadoPor = app.usuario; alvo.EditadoEm = agoraCurto();
            await gravarBanco('iras', b);
            return true;
          });
          botao.replaceWith(el('span', { class: 'texto-suave' }, ok ? '✔ apontada — sítio gravado' : 'já tinha topografia (nada mudou)'));
        } catch (e) { botao.disabled = false; alert('Erro ao gravar: ' + e.message); }
      } }, 'É a mesma infecção');
      linha.append(botao);
      return linha;
    })));
}

/* Um PDF pode ser três relatórios diferentes; cada um tem seu leitor. A ordem importa:
   cirurgias e internações recortam por coluna e cada um tem uma âncora que o outro não
   dispara (o número de atendimento em posições distintas); culturas é o caso geral, por
   último. Devolve { linhas: aoa, formato, aviso } ou null se nenhum modelo reconhece.
   O aoa já sai com os nomes de coluna do banco, e segue pelo assistente normal — validação,
   vocabulário e deduplicação são os mesmos de qualquer importação. */
async function tabelaDePDF(buffer) {
  const paginas = await extrairPaginasPDF(buffer);
  const tabela = (colunas, linhas) => [colunas, ...linhas.map(l => colunas.map(c => l[c] || ''))];

  const cir = analisarPDFCirurgias(paginas);
  if (cir.cirurgias.length) {
    const colunas = ['Atendimento', 'DataCirurgia', 'Procedimento', 'Cirurgiao', 'DuracaoMin', 'Setor'];
    return { linhas: tabela(colunas, cir.cirurgias.map(cirurgiaDoPDF)), formato: 'pdf (cirurgias)',
      aviso: cir.paginasSemCabecalho ? `${cir.paginasSemCabecalho} página(s) sem cabeçalho foram ignoradas.` : '' };
  }

  /* Censo individual: exige o marcador "Setor atendimento" (setores) além dos registros,
     para não confundir com outro PDF que por acaso tenha números NNN.NNN. */
  const cen = analisarPDFInternacoes(paginas);
  if (cen.internacoes.length && cen.setores.length) {
    const colunas = ['Atendimento', 'Prontuario', 'NomePaciente', 'DataNascimento', 'DataInternacao', 'DataAlta', 'SetorAtual'];
    return { linhas: tabela(colunas, cen.internacoes.map(internacaoDoPDF)), formato: 'pdf (censo)',
      aviso: `${cen.linhasBrutas} linha(s) lidas; ${cen.internacoes.length} atendimentos únicos `
        + '(o mesmo atendimento aparece uma vez por setor tocado).' };
  }

  /* Passagem de setor (transferências): paciente com atendimento à esquerda + linhas de
     setor com entrada/saída datadas. Não colide com o censo (lá o atendimento fica no meio
     da linha, não em x<45) nem com cirurgias. */
  const tr = analisarPDFTransferencias(paginas);
  if (tr.passagens.length && tr.setores.length) {
    const colunas = ['Atendimento', 'Setor', 'EntradaSetor', 'SaidaSetor'];
    return { linhas: tabela(colunas, tr.passagens.map(passagemDoPDF)), formato: 'pdf (transferências)',
      aviso: `${tr.passagens.length} passagens de setor de ${tr.atendimentos} atendimentos.` };
  }

  const achatadas = [];
  for (const pagina of paginas) for (const grupo of pagina) achatadas.push(linhaDeItens(grupo.itens));
  const cul = analisarPDFCulturas(achatadas);
  if (cul) return { linhas: cul, formato: 'pdf (culturas)', aviso: '' };
  return null;
}

/* Ingestão direta: arquivos gerados pelos miniapps entram sem assistente. */
async function ingerirMiniapp(tipo, dadosPorAba, arquivo, silencioso) {
  const agora = new Date().toISOString().slice(0, 16).replace('T', ' ');
  let resumo;
  if (tipo === 'uti') {
    const linhas = dadosPorAba.visitas || [];
    const avaliacoes = (dadosPorAba.avaliacoes_atb || []).filter(a => a.Antibiotico);
    resumo = await comTrava(['uti', 'iras', 'antibioticos'], async () => {
      const banco = await lerBanco('uti');
      /* A visita é identificada por paciente e dia, não pelo leito: dois pacientes no
         mesmo leito no mesmo dia (troca de leito, ou leito digitado errado) faziam um
         sobrescrever o outro em silêncio, e o paciente sumia do banco. Por paciente-dia,
         reexportar o mesmo dia continua atualizando, que é o comportamento desejado. */
      const chaveDe = v => {
        const pront = normalizarProntuario(v.Prontuario);
        return pront
          ? [normalizarTexto(v.Data), pront].join('|')
          : [normalizarTexto(v.Data), 'leito', normalizarTexto(v.Leito), normalizarTexto(v.Nome || v.Paciente)].join('|');
      };
      const porChave = new Map(banco.visitas.map(v => [chaveDe(v), v]));
      const gerarID = proximoID(banco.visitas, 'ID_Visita', 'VIS');
      let novos = 0, atualizados = 0, semIdentificacao = 0;
      const chavesArquivo = new Set();
      for (const l of linhas) {
        if (!l.Data || !l.Leito) continue;
        /* Sem prontuário, a chave paciente-dia degeneraria em "dia|" e dois pacientes
           diferentes colapsariam num só. O leito+nome desempata; e fica contado para o
           resumo avisar que há visitas sem identificação. */
        if (!normalizarProntuario(l.Prontuario)) semIdentificacao++;
        const chave = chaveDe(l);
        chavesArquivo.add(chave);
        const dados = { ...l, Prontuario: normalizarProntuario(l.Prontuario), CriadoEm: l.CriadoEm || agora };
        delete dados.ID_Visita;
        const existente = porChave.get(chave);
        if (existente) { Object.assign(existente, dados); atualizados++; }
        else {
          const nova = { ID_Visita: gerarID(), ...dados };
          banco.visitas.push(nova);
          porChave.set(chave, nova);
          novos++;
        }
      }
      /* Suspeita de IRAS marcada na visita vira caso aberto para a CCIH confirmar —
         era a regra do projeto e este caminho ainda não a cumpria. registrarCasoIras
         deduplica contra qualquer caso do mesmo episódio (aberto, confirmado ou já
         descartado pela segunda assinatura), não só contra as suspeitas abertas. */
      const comSuspeita = linhas.filter(l => l.SuspeitaIRAS === 'S' && String(l.FocoSuspeito || '').trim());
      if (comSuspeita.length) {
        const bancoIras = await lerBanco('iras');
        const idDeUti = identidadePorNome(((await lerBanco('pacientes')).pacientes) || []);
        let novasSuspeitas = 0;
        for (const l of comSuspeita) {
          const { novo } = registrarCasoIras(bancoIras.casos, {
            Prontuario: normalizarProntuario(l.Prontuario), DataInfeccao: String(l.Data).slice(0, 10),
            Topografia: l.FocoSuspeito, CriterioDiagnostico: 'Suspeita na visita técnica da UTI',
            Setor: l.Setor || '', DispositivoAssociado: '', Microrganismo: '', Desfecho: '',
            StatusInvestigacao: 'em investigação', NotificadoANVISA: '',
            CriadoPor: app.usuario, CriadoEm: agora
          }, () => proximoID(bancoIras.casos, 'ID_IRAS', 'IRA')(), idDeUti);
          if (novo) novasSuspeitas++;
        }
        if (novasSuspeitas) await gravarBanco('iras', bancoIras);
      }

      /* Substitui as avaliações apenas dos paciente-dias que o arquivo TRAZ avaliados.
         Antes, qualquer reexportação do dia (mesmo sem a parte de antibióticos preenchida)
         apagava as avaliações guardadas e não punha nada no lugar. */
      const chavesComAvaliacao = new Set(avaliacoes.map(a => chaveDe(a)));
      banco.avaliacoes_atb = (banco.avaliacoes_atb || []).filter(a => !chavesComAvaliacao.has(chaveDe(a)));
      for (const a of avaliacoes) {
        banco.avaliacoes_atb.push({ ...a, Prontuario: normalizarProntuario(a.Prontuario), CriadoEm: a.CriadoEm || agora });
      }
      if (novos || atualizados || avaliacoes.length) await gravarBanco('uti', banco);

      /* A avaliação feita à beira do leito DÁ BAIXA na fila de antibióticos: vira uma
         avaliação no banco de antibióticos, ligada à prescrição do extrato quando ela
         existir. Sem isto, o mesmo antibiótico avaliado na visita reaparecia como
         pendente na aba Antibióticos e na página remota dos médicos. */
      let avaliacoesIntegradas = 0;
      if (avaliacoes.length) {
        const bancoAtb = await lerBanco('antibioticos');
        bancoAtb.avaliacoes = bancoAtb.avaliacoes || [];
        const jaTem = new Set(bancoAtb.avaliacoes.map(a =>
          normalizarProntuario(a.Prontuario) + '|' + normalizarTexto(a.Antibiotico) + '|' + String(a.DataDados).slice(0, 10)));
        for (const a of avaliacoes) {
          const chave = normalizarProntuario(a.Prontuario) + '|' + normalizarTexto(a.Antibiotico) + '|' + String(a.Data).slice(0, 10);
          if (jaTem.has(chave)) continue;
          jaTem.add(chave);
          bancoAtb.avaliacoes.push({
            ID_Prescricao: vincularAvaliacaoAPrescricao(a, bancoAtb.prescricoes || []),
            Prontuario: normalizarProntuario(a.Prontuario), Antibiotico: a.Antibiotico,
            Indicacao: a.Indicacao || '', Avaliacao: a.Avaliacao || '', Recomendacao: a.Recomendacao || '',
            ParecerTexto: 'Avaliado na visita técnica da UTI',
            Avaliador: a.CriadoPor || app.usuario, DataDados: String(a.Data).slice(0, 10), CriadoEm: agora
          });
          avaliacoesIntegradas++;
        }
        if (avaliacoesIntegradas) await gravarBanco('antibioticos', bancoAtb);
      }
      return { rotulo: 'Visita à UTI', novos, ignorados: 0, atualizados, avaliacoesATB: avaliacoes.length,
        avaliacoesIntegradas, semIdentificacao };
    });
  } else if (tipo === 'avaliacao_atb') {
    const linhas = (dadosPorAba.avaliacoes || []).filter(a => a.ID_Prescricao);
    const suspeitas = (dadosPorAba.suspeitas || []).filter(s => s.Prontuario && s.FocoSuspeito);
    const culturasAvaliadas = (dadosPorAba.culturas_avaliadas || []).filter(x => x.ID_Cultura && x.Classificacao);
    const arquivosTrava = ['antibioticos'];
    if (culturasAvaliadas.length) arquivosTrava.push('culturas');
    if (suspeitas.length || culturasAvaliadas.some(x => x.Classificacao === 'IRAS')) arquivosTrava.push('iras');
    resumo = await comTrava(arquivosTrava, async () => {
      const banco = await lerBanco('antibioticos');
      banco.avaliacoes = banco.avaliacoes || [];
      const chaves = new Set(banco.avaliacoes.map(a => [a.ID_Prescricao, a.Avaliador, a.CriadoEm].join('|')));
      const porPrescricao = new Map(banco.prescricoes.map(p => [p.ID_Prescricao, p]));
      let novos = 0;
      for (const l of linhas) {
        const chave = [l.ID_Prescricao, l.Avaliador, l.CriadoEm].join('|');
        if (chaves.has(chave)) continue;
        chaves.add(chave);
        banco.avaliacoes.push({ ...l, Prontuario: normalizarProntuario(l.Prontuario) });
        const prescricao = porPrescricao.get(l.ID_Prescricao);
        if (prescricao) {
          prescricao.ParecerInfecto = `${l.Avaliacao} — ${l.Recomendacao}${l.ParecerTexto ? ' — ' + l.ParecerTexto : ''}`.slice(0, 250);
        }
        novos++;
      }
      if (novos) await gravarBanco('antibioticos', banco);
      let culturasClassificadas = 0, culturasIgnoradas = 0;
      const casosNovos = [];
      if (culturasAvaliadas.length) {
        const bancoCulturas = await lerBanco('culturas');
        const porID = new Map(bancoCulturas.culturas.map(x => [x.ID_Cultura, x]));
        for (const r of culturasAvaliadas) {
          const alvo = porID.get(r.ID_Cultura);
          if (!alvo || alvo.StatusRevisao !== 'pendente') { culturasIgnoradas++; continue; }
          if (r.Classificacao === 'Não é cultura') {
            alvo.StatusRevisao = 'descartada';
            alvo.AvaliacaoCCIH = 'Não é cultura';
            culturasClassificadas++;
            continue;
          }
          alvo.StatusRevisao = 'avaliada';
          alvo.AvaliacaoCCIH = r.Classificacao === 'IRAS' ? `IRAS — ${r.Topografia}` : r.Classificacao;
          if (r.Classificacao === 'IRAS') {
            casosNovos.push({
              Prontuario: normalizarProntuario(r.Prontuario), DataInfeccao: alvo.DataColeta,
              Topografia: r.Topografia, CriterioDiagnostico: 'Classificado na avaliação remota',
              Setor: alvo.Setor, DispositivoAssociado: r.Dispositivo, Microrganismo: alvo.Microrganismo,
              Desfecho: '', StatusInvestigacao: 'em investigação', NotificadoANVISA: '',
              CriadoPor: r.Avaliador || app.usuario, CriadoEm: agora
            });
          }
          culturasClassificadas++;
        }
        if (culturasClassificadas) await gravarBanco('culturas', bancoCulturas);
      }
      let suspeitasNovas = 0;
      if (suspeitas.length || casosNovos.length) {
        const bancoIras = await lerBanco('iras');
        const idDeRemota = identidadePorNome(((await lerBanco('pacientes')).pacientes) || []);
        /* registrarCasoIras: o mesmo episódio detectado por outro caminho (revisão local,
           visita da UTI, pós-alta) não vira caso duplicado — só completa o existente. */
        for (const caso of casosNovos) {
          registrarCasoIras(bancoIras.casos, caso, () => proximoID(bancoIras.casos, 'ID_IRAS', 'IRA')(), idDeRemota);
        }
        for (const s of suspeitas) {
          const { novo } = registrarCasoIras(bancoIras.casos, {
            Prontuario: normalizarProntuario(s.Prontuario),
            DataInfeccao: String(s.DataDados || '').slice(0, 10), Topografia: s.FocoSuspeito,
            CriterioDiagnostico: 'Suspeita notificada na avaliação remota de antimicrobianos',
            Setor: '', DispositivoAssociado: '', Microrganismo: '', Desfecho: '',
            StatusInvestigacao: 'em investigação', NotificadoANVISA: '',
            CriadoPor: s.Avaliador || app.usuario, CriadoEm: agora
          }, () => proximoID(bancoIras.casos, 'ID_IRAS', 'IRA')(), idDeRemota);
          if (novo) suspeitasNovas++;
        }
        if (suspeitasNovas || casosNovos.length) await gravarBanco('iras', bancoIras);
      }
      return { rotulo: 'Avaliação remota', novos, ignorados: linhas.length - novos, suspeitas: suspeitasNovas, culturas: culturasClassificadas, culturasIgnoradas };
    });
  } else if (tipo === 'decisao_atb') {
    /* Decisões empíricas dos médicos assistentes (miniapp). Só entram registros com
       síndrome — o resto é linha inútil. A adesão ao protocolo é calculada aqui, uma vez,
       para não depender de comparar texto livre toda vez que um relatório for gerado. */
    const linhas = (dadosPorAba.decisoes || []).filter(d => String(d.Sindrome || '').trim());
    resumo = await comTrava(['antibioticos'], async () => {
      const banco = await lerBanco('antibioticos');
      banco.decisoes_empiricas = banco.decisoes_empiricas || [];
      const chaveDe = d => [normalizarProntuario(d.Prontuario), d.Data, d.Hora,
        normalizarTexto(d.Sindrome), normalizarTexto(d.CriadoPor)].join('|');
      const existentes = new Set(banco.decisoes_empiricas.map(chaveDe));
      const proximo = proximoID(banco.decisoes_empiricas, 'ID_Decisao', 'DEC');
      let novos = 0, foraDoProtocolo = 0;
      for (const l of linhas) {
        const chave = chaveDe(l);
        if (existentes.has(chave)) continue;
        existentes.add(chave);
        const seguiu = seguiuProtocoloEmpirico(l);
        if (!seguiu) foraDoProtocolo++;
        banco.decisoes_empiricas.push({
          ID_Decisao: proximo(), ...l,
          Prontuario: normalizarProntuario(l.Prontuario),
          SeguiuProtocolo: seguiu ? 'S' : 'N',
          ImportadoPor: app.usuario, ImportadoEm: agora
        });
        novos++;
      }
      if (novos) await gravarBanco('antibioticos', banco);
      return { rotulo: 'Decisões de ATB empírico (miniapp)', novos,
        ignorados: linhas.length - novos, foraDoProtocolo };
    });
  } else if (tipo === 'higiene_maos') {
    const linhas = (dadosPorAba.observacoes || []).filter(o => o.ID_Observacao);
    resumo = await comTrava(['higiene_maos'], async () => {
      const banco = await lerBanco('higiene_maos');
      const chaves = new Set(banco.observacoes.map(o => o.ID_Observacao));
      let novos = 0;
      for (const l of linhas) {
        if (!l.ID_Observacao || chaves.has(l.ID_Observacao)) continue;
        chaves.add(l.ID_Observacao);
        /* O miniapp usa os mesmos nomes de coluna com outro sentido (Acao = insumo,
           TipoHigienizacao = técnica, Momento = número). Sem conciliar aqui, a observação
           entra no banco e some do painel. */
        banco.observacoes.push(normalizarObservacaoHigiene(l));
        novos++;
      }
      if (novos) await gravarBanco('higiene_maos', banco);
      return { rotulo: 'Higiene das mãos', novos, ignorados: linhas.length - novos };
    });
  } else {
    if (silencioso) return `miniapp desconhecido: "${tipo}"`;
    imp.detalhes.replaceChildren(el('div', { class: 'cartao aviso-erro' }, `Miniapp desconhecido: "${tipo}".`));
    return;
  }
  await arquivarOriginal(arquivo, 'miniapp', 'miniapp:' + tipo, resumo.novos);
  const texto = `${resumo.rotulo}: ${fmtInt(resumo.novos)} registros novos`
    + (resumo.semIdentificacao ? `, ⚠ ${fmtInt(resumo.semIdentificacao)} visita(s) sem prontuário (identificadas por leito+nome)` : '')
    + (resumo.atualizados ? `, ${fmtInt(resumo.atualizados)} atualizados (reenvio)` : '')
    + (resumo.ignorados ? `, ${fmtInt(resumo.ignorados)} já existentes ignorados` : '')
    + (resumo.avaliacoesATB ? `, ${fmtInt(resumo.avaliacoesATB)} avaliações de antibiótico` : '')
    + (resumo.avaliacoesIntegradas ? ` (${fmtInt(resumo.avaliacoesIntegradas)} deram baixa na fila de antibióticos)` : '')
    + (resumo.suspeitas ? `, ${fmtInt(resumo.suspeitas)} suspeitas de IRAS abertas para investigação` : '')
    + (resumo.culturas ? `, ${fmtInt(resumo.culturas)} culturas classificadas` : '')
    + (resumo.culturasIgnoradas ? `, ${fmtInt(resumo.culturasIgnoradas)} culturas já revisadas ignoradas` : '')
    + (resumo.foraDoProtocolo ? `, ${fmtInt(resumo.foraDoProtocolo)} com conduta diferente da sugerida` : '')
    + '. Original arquivado.';
  if (!silencioso) {
    imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
      el('h2', {}, 'Planilha de miniapp reconhecida — ingestão direta'),
      el('div', { class: 'aviso-sucesso' }, texto),
      el('div', { class: 'linha-botoes' },
        el('button', { class: 'botao-primario', onclick: () => navegar('importar') }, 'Importar outro arquivo'))));
  }
  return texto;
}

function aoMudarCabecalho() {
  imp.cabecalhos = (imp.bruto.linhas[imp.linhaCabecalho] || []).map(c => String(c).trim());
  imp.fingerprint = calcularFingerprint(imp.cabecalhos);
  imp.perfilExistente = config.perfilPorFingerprint(imp.fingerprint);
}

function renderDetalhesArquivo() {
  const b = imp.bruto;
  const seletorCodificacao = el('select', {}, ['auto', 'utf-8', 'windows-1252', 'cp850'].map(c =>
    el('option', { value: c, selected: (b.codificacao || '').startsWith(c) ? '' : null }, c)));
  seletorCodificacao.addEventListener('change', () => processarArquivo(imp.arquivo, seletorCodificacao.value));

  /* Seletor de aba: só aparece quando o arquivo tem mais de uma. "Todas as abas" junta as
     que têm o mesmo cabeçalho — o caso das planilhas com uma aba por mês. */
  let controleAba = null;
  if ((b.abas || []).length > 1) {
    const atual = imp.opcoesAba || {};
    const sel = el('select', {},
      el('option', { value: '@todas', selected: atual.todasAsAbas ? '' : null },
        `todas as abas (${b.abas.length})`),
      b.abas.map(nome => el('option', { value: nome, selected: (!atual.todasAsAbas && b.abaLida === nome) ? '' : null }, nome)));
    sel.addEventListener('change', () => processarArquivo(imp.arquivo, seletorCodificacao.value,
      sel.value === '@todas' ? { todasAsAbas: true } : { aba: sel.value }));
    const nota = b.abasLidas
      ? el('span', { class: 'texto-suave' },
          ` ${b.abasLidas.length} aba(s) com dados: ${b.abasLidas.join(', ')}`
          + ((b.abasIgnoradas || []).length ? ` · ⚠ fora por cabeçalho diferente: ${b.abasIgnoradas.join(', ')}` : ''))
      : null;
    controleAba = el('label', {}, 'Aba: ', sel, nota);
  }

  const opcoesLinha = [];
  for (let i = 0; i < Math.min(b.linhas.length, 20); i++) {
    const previa = (b.linhas[i] || []).slice(0, 4).map(c => String(c).trim()).filter(Boolean).join(' | ') || '(vazia)';
    opcoesLinha.push(el('option', { value: i, selected: i === imp.linhaCabecalho ? '' : null },
      `linha ${i + 1}: ${previa.slice(0, 60)}`));
  }
  const seletorLinha = el('select', {}, opcoesLinha);
  seletorLinha.addEventListener('change', () => {
    imp.linhaCabecalho = Number(seletorLinha.value);
    aoMudarCabecalho();
    renderDetalhesArquivo();
  });

  const inicio = Math.max(0, imp.linhaCabecalho - 1);
  const linhasPrevia = b.linhas.slice(inicio, inicio + 6);
  const tabela = el('table', { class: 'tabela tabela-previa' },
    el('tbody', {}, linhasPrevia.map((linha, i) => el('tr',
      { class: inicio + i === imp.linhaCabecalho ? 'linha-cabecalho' : '' },
      el('td', { class: 'texto-suave' }, String(inicio + i + 1)),
      (linha || []).slice(0, 10).map(c => el('td', {}, String(c).slice(0, 25)))))));

  let reconhecimento;
  if (imp.perfilExistente) {
    const p = imp.perfilExistente;
    reconhecimento = el('div', { class: 'aviso-sucesso' },
      el('strong', {}, `Relatório reconhecido: ${p.Nome}`),
      el('span', {}, ` (${(TIPOS_RELATORIO[p.Tipo] || {}).rotulo || p.Tipo}) — mapeamento automático.`),
      el('div', { class: 'linha-botoes' },
        el('button', { class: 'botao-primario', onclick: () => aplicarPerfil(p) }, 'Usar perfil e continuar'),
        el('button', { class: 'botao-secundario', onclick: () => { prepararMapeamento(p.Tipo); irParaPasso(1); } }, 'Revisar mapeamento')));
  } else {
    const seletorTipo = el('select', {},
      el('option', { value: '' }, '— escolha o tipo de relatório —'),
      Object.entries(TIPOS_RELATORIO).map(([id, t]) => el('option', { value: id }, t.rotulo)));
    reconhecimento = el('div', { class: 'aviso-alerta' },
      el('strong', {}, 'Relatório novo — primeiro mapeamento.'),
      el('div', { class: 'linha-campos' }, seletorTipo,
        el('button', { class: 'botao-primario', onclick: () => {
          if (!seletorTipo.value) return;
          prepararMapeamento(seletorTipo.value);
          irParaPasso(1);
        } }, 'Continuar para o mapeamento')));
  }

  imp.detalhes.replaceChildren(el('div', { class: 'cartao' },
    el('h2', {}, b.nomeArquivo),
    el('p', { class: 'texto-suave' }, `Formato .${b.formato} · ${fmtInt(b.totalLinhas)} linhas · codificação ${b.codificacao}`),
    el('div', { class: 'linha-campos' },
      el('label', {}, 'Linha do cabeçalho: ', seletorLinha),
      el('label', {}, 'Codificação: ', seletorCodificacao)),
    controleAba ? el('div', { class: 'linha-campos' }, controleAba) : null,
    tabela, reconhecimento));
}

function prepararMapeamento(tipo) {
  imp.tipo = tipo;
  const dados = imp.bruto.linhas.slice(imp.linhaCabecalho + 1, imp.linhaCabecalho + 40);
  imp.mapeamento = sugerirMapeamento(imp.cabecalhos, dados, tipo);
  imp.nomePerfil = imp.arquivo.name.replace(/\.[^.]+$/, '');
}

function aplicarPerfil(perfil) {
  imp.tipo = perfil.Tipo;
  imp.nomePerfil = perfil.Nome;
  const salvo = JSON.parse(perfil.MapeamentoJSON || '[]');
  /* casa por título E ordem de ocorrência (títulos repetidos, como as duas "Telefone" do 2550) */
  imp.mapeamento = mapeamentoDoPerfil(imp.cabecalhos, salvo, imp.bruto.linhas.slice(imp.linhaCabecalho + 1, imp.linhaCabecalho + 40), perfil.Tipo);
  /* Perfil antigo que mandava "Nr atendimento" para Prontuário (2365, até 06/12/2026) criava um
     cadastro sem nome por atendimento: se o tipo tem o campo Atendimento, a coluna vai para lá. */
  const def = TIPOS_RELATORIO[perfil.Tipo] || { campos: [] };
  if (def.campos.some(c => c.id === 'Atendimento') && !imp.mapeamento.some(m => m.destino === 'Atendimento')) {
    for (const m of imp.mapeamento) {
      if (m.destino === 'Prontuario' && /^(nr|numero|numerodo|n)?atendimento$/.test(normalizarTexto(m.cabecalho))) m.destino = 'Atendimento';
    }
  }
  irParaPasso(2);
}

/* ---- Passo 2: mapeamento coluna → campo ---- */

function renderPasso2() {
  const definicao = TIPOS_RELATORIO[imp.tipo];
  const dados = imp.bruto.linhas.slice(imp.linhaCabecalho + 1);
  const aviso = el('p', { class: 'aviso-erro-texto', style: 'display:none' });

  const seletores = [];
  const linhasTabela = imp.mapeamento.map(m => {
    const amostra = dados.map(l => l[m.coluna]).filter(v => String(v).trim() !== '').slice(0, 3)
      .map(v => String(v).slice(0, 20)).join(' · ');
    const seletor = el('select', { 'data-coluna': m.coluna },
      el('option', { value: '' }, '— ignorar —'),
      definicao.campos.map(c => el('option', {
        value: c.id, selected: m.destino === c.id ? '' : null
      }, c.rotulo + (c.obrigatorio ? ' *' : ''))),
      definicao.permiteAntibiograma
        ? [el('option', { value: '@antibiograma', selected: m.destino === '@antibiograma' ? '' : null },
            'Antibiograma (cabeçalho = antibiótico)'),
           el('option', { value: '@antibiograma_texto', selected: m.destino === '@antibiograma_texto' ? '' : null },
            'Antibiograma completo num campo só')]
        : null);
    seletor.addEventListener('change', () => {
      const valor = seletor.value;
      if (valor && !valor.startsWith('@')) {
        seletores.forEach(s => { if (s !== seletor && s.value === valor) s.value = ''; });
      }
      m.destino = valor;
      imp.mapeamento.forEach(mm => {
        const s = seletores.find(x => Number(x.dataset.coluna) === mm.coluna);
        if (s) mm.destino = s.value;
      });
    });
    seletores.push(seletor);
    return el('tr', {},
      el('td', { class: 'texto-suave' }, String(m.coluna + 1)),
      el('td', {}, el('strong', {}, m.cabecalho || '(sem título)')),
      el('td', { class: 'texto-suave' }, amostra),
      el('td', {}, seletor));
  });

  const campoNomePerfil = el('input', { type: 'text', value: imp.nomePerfil });
  imp.area.append(el('div', { class: 'cartao' },
    el('h2', {}, 'Mapeamento — ' + definicao.rotulo),
    el('p', { class: 'texto-suave' }, 'Diga a que campo do banco corresponde cada coluna do relatório. Campos com * são obrigatórios.'),
    el('table', { class: 'tabela' },
      el('thead', {}, el('tr', {}, ['#', 'Coluna do relatório', 'Amostra', 'Campo de destino'].map(c => el('th', {}, c)))),
      el('tbody', {}, linhasTabela)),
    el('label', {}, 'Nome deste perfil de importação: ', campoNomePerfil),
    aviso,
    el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-secundario', onclick: () => irParaPasso(0) }, 'Voltar'),
      el('button', { class: 'botao-primario', onclick: () => {
        const mapeados = imp.mapeamento.filter(m => m.destino && !m.destino.startsWith('@')).map(m => m.destino);
        const faltando = definicao.campos.filter(c => c.obrigatorio && !mapeados.includes(c.id));
        if (faltando.length) {
          aviso.textContent = 'Faltam campos obrigatórios: ' + faltando.map(c => c.rotulo).join(', ');
          aviso.style.display = '';
          return;
        }
        imp.nomePerfil = campoNomePerfil.value.trim() || imp.nomePerfil;
        irParaPasso(2);
      } }, 'Continuar'))));
}

/* ---- Passo 3: validação e termos novos ---- */

async function renderPasso3() {
  imp.area.append(el('p', { class: 'texto-suave' }, 'Processando…'));
  const resultado = normalizarLinhas(imp.bruto.linhas, imp.linhaCabecalho, imp.mapeamento, imp.tipo, config.aliases);
  preencherCompetencia(resultado.registros, imp.tipo, imp.bruto.nomeArquivo);
  if (imp.tipo === 'internacoes') preencherNascimentoPelaIdade(resultado.registros);
  imp.normalizado = resultado;
  imp.validacao = validar(resultado.registros, imp.tipo, config.vocabulario);
  try {
    imp.bancoDestino = await lerBanco(TIPOS_RELATORIO[imp.tipo].destino);
    /* Sempre com o cadastro em mãos: além de cirurgias/dispositivos, a correção de
       prontuário-que-é-atendimento vale para qualquer tipo com prontuário. */
    imp.bancoPacientes = await lerBanco('pacientes');
    { const den = await lerBanco('denominadores').catch(() => ({})); imp.passagensHospital = den.passagem_setor || [];
      imp.atendimentosFora = new Set((den.atendimentos_fora || []).map(x => normalizarProntuario(x.Atendimento))); }
  } catch (e) {
    imp.area.replaceChildren(el('div', { class: 'cartao aviso-erro' }, 'Erro ao ler o banco de destino: ' + e.message));
    return;
  }
  imp.area.replaceChildren();

  const v = imp.validacao;
  const linhasComErro = new Set(v.erros.map(e => e.linha));
  imp.area.append(el('div', { class: 'cartao' },
    el('h2', {}, 'Validação'),
    el('p', {}, `${fmtInt(resultado.registros.length)} registros lidos · `
      + `${fmtInt(v.erros.length)} erros em ${fmtInt(linhasComErro.size)} linhas (serão excluídas) · `
      + `${fmtInt(resultado.problemas.length)} avisos`),
    tabelaProblemas('Erros (linhas excluídas da importação)', v.erros.map(e => ({ linha: e.linha, campo: e.campo, valor: '', motivo: e.motivo })), 'aviso-erro-texto'),
    tabelaProblemas('Avisos de normalização', resultado.problemas, 'texto-suave')));

  imp.decisoes = {};
  const vocabsComNovos = Object.keys(v.termosNovos).filter(vc => v.termosNovos[vc].length);
  if (vocabsComNovos.length) {
    const cartaoTermos = el('div', { class: 'cartao' },
      el('h2', {}, 'Termos novos encontrados'),
      el('p', { class: 'texto-suave' }, 'Cadastre como termo novo ou aponte o termo já existente equivalente — o aplicativo memoriza a escolha e nunca mais pergunta.'));
    for (const vocab of vocabsComNovos) {
      imp.decisoes[vocab] = {};
      const secao = el('div', { class: 'secao-termos' }, el('h3', {}, VOCAB_ROTULOS[vocab] || vocab));
      for (const termo of v.termosNovos[vocab]) {
        const chave = normalizarTexto(termo);
        const ehProcedimento = vocab === 'procedimentos_nhsn';
        /* Microrganismo também pode "não ser cultura": às vezes o que veio na coluna não é
           germe nem negativa, é uma linha que nem é exame de cultura. Mesma ideia do "não é
           cirurgia" dos procedimentos — o núcleo já sabe descartar (ver NAO_CULTURA). */
        const ehMicrorganismo = vocab === 'microrganismos';
        const ehAntibiotico = vocab === 'antibioticos';
        const podeExcluir = ehProcedimento || ehMicrorganismo || ehAntibiotico;
        const sugestao = sugerirEquivalente(termo, config.vocabulario[vocab], vocab);
        const suspeitaNaoCirurgia = ehProcedimento && !sugestao && pareceNaoCirurgia(termo);
        imp.decisoes[vocab][chave] = sugestao ? { acao: 'alias', termo, para: sugestao }
          : suspeitaNaoCirurgia ? { acao: 'excluir', termo }
          : ehProcedimento ? { acao: 'alias', termo, para: CATEGORIA_SEM_CLASSIFICACAO }
          : { acao: 'novo', termo };
        const nomeRadio = `termo-${vocab}-${chave}`;
        const radio = marcado => el('input', { type: 'radio', name: nomeRadio, checked: marcado ? '' : null });
        const seletorExistente = el('select', { disabled: sugestao ? null : '' },
          config.vocabulario[vocab].map(t => el('option', { value: t, selected: t === sugestao ? '' : null }, t)));
        const campoNovoNome = ehProcedimento
          ? el('input', { type: 'text', placeholder: 'ex.: Colocação de duplo J', disabled: '' }) : null;
        const radioNovo = radio(!sugestao && !suspeitaNaoCirurgia);
        const radioAlias = radio(!!sugestao);
        const radioExcluir = podeExcluir ? radio(suspeitaNaoCirurgia) : null;
        const radioRenomear = ehProcedimento ? radio(false) : null;
        const aplicarEscolha = () => {
          seletorExistente.disabled = !radioAlias.checked;
          if (campoNovoNome) campoNovoNome.disabled = !(radioRenomear && radioRenomear.checked);
          if (radioAlias.checked) imp.decisoes[vocab][chave] = { acao: 'alias', termo, para: seletorExistente.value };
          else if (radioExcluir && radioExcluir.checked) imp.decisoes[vocab][chave] = { acao: 'excluir', termo };
          else if (radioRenomear && radioRenomear.checked) imp.decisoes[vocab][chave] = { acao: 'renomear', termo, para: campoNovoNome.value.trim() || termo };
          /* Procedimento: "termo novo" com o rótulo cru do Tasy é exatamente a fragmentação
             que o classificador veio acabar — a opção aqui é deixar em "Sem classificação". */
          else if (ehProcedimento) imp.decisoes[vocab][chave] = { acao: 'alias', termo, para: CATEGORIA_SEM_CLASSIFICACAO };
          else imp.decisoes[vocab][chave] = { acao: 'novo', termo };
        };
        [radioNovo, radioAlias, radioExcluir, radioRenomear].filter(Boolean).forEach(r => r.addEventListener('change', aplicarEscolha));
        seletorExistente.addEventListener('change', aplicarEscolha);
        if (campoNovoNome) campoNovoNome.addEventListener('input', aplicarEscolha);
        secao.append(el('div', { class: 'linha-termo' },
          el('strong', {}, termo),
          el('label', {}, radioNovo, ehProcedimento ? ` deixar em "${CATEGORIA_SEM_CLASSIFICACAO}"` : ' termo novo'),
          el('label', {}, radioAlias, ' é o mesmo que: ', seletorExistente),
          radioExcluir ? el('label', { class: 'aviso-erro-texto' }, radioExcluir,
            ehMicrorganismo ? ' não é cultura (descartar)' : ehAntibiotico ? ' não é antimicrobiano (excluir)' : ' não é cirurgia (excluir)') : null,
          radioRenomear ? el('label', {}, radioRenomear, ' dar nome padrão: ', campoNovoNome) : null));
      }
      cartaoTermos.append(secao);
    }
    imp.area.append(cartaoTermos);
  }

  imp.area.append(el('div', { class: 'linha-botoes' },
    el('button', { class: 'botao-secundario', onclick: () => irParaPasso(1) }, 'Voltar'),
    el('button', { class: 'botao-primario', onclick: () => { aplicarDecisoes(linhasComErro); irParaPasso(3); } }, 'Continuar')));
}

function tabelaProblemas(titulo, itens, classe) {
  if (!itens.length) return el('span', {});
  const mostrados = itens.slice(0, 50);
  return el('details', { class: classe },
    el('summary', {}, `${titulo}: ${fmtInt(itens.length)}`),
    el('table', { class: 'tabela' },
      el('thead', {}, el('tr', {}, ['Linha', 'Campo', 'Valor', 'Motivo'].map(c => el('th', {}, c)))),
      el('tbody', {}, mostrados.map(p => el('tr', {},
        el('td', {}, String(p.linha)), el('td', {}, p.campo), el('td', {}, p.valor || ''), el('td', {}, p.motivo))))),
    itens.length > 50 ? el('p', { class: 'texto-suave' }, `… e mais ${fmtInt(itens.length - 50)}.`) : null);
}

function aplicarDecisoes(linhasComErro) {
  const definicao = TIPOS_RELATORIO[imp.tipo];
  const aliasPorVocab = {};
  for (const vocab of Object.keys(imp.decisoes)) {
    aliasPorVocab[vocab] = {};
    for (const decisao of Object.values(imp.decisoes[vocab])) {
      if (decisao.acao === 'alias' || decisao.acao === 'renomear') aliasPorVocab[vocab][normalizarTexto(decisao.termo)] = decisao.para;
      else if (decisao.acao === 'excluir') aliasPorVocab[vocab][normalizarTexto(decisao.termo)] = marcadorExclusao(vocab);
    }
  }
  const registros = imp.normalizado.registros.filter(r => !linhasComErro.has(r._linha));
  for (const registro of registros) {
    for (const campo of definicao.campos) {
      if (campo.tipo !== 'vocab' || !registro[campo.id]) continue;
      const troca = (aliasPorVocab[campo.vocab] || {})[normalizarTexto(registro[campo.id])];
      if (troca) {
        registro._originais = registro._originais || {};
        if (!registro._originais[campo.id]) registro._originais[campo.id] = registro[campo.id];
        registro[campo.id] = troca;
      }
    }
    for (const item of registro._antibiograma || []) {
      const troca = (aliasPorVocab.antibioticos || {})[normalizarTexto(item.Antibiotico)];
      if (troca) item.Antibiotico = troca;
    }
  }
  imp.excluidasNaoCirurgia = 0;
  imp.excluidasSemIdentificacao = 0;
  let registrosFinais = registros;
  if (imp.tipo === 'antibioticos') registrosFinais = registros.filter(r => r.Antibiotico !== NAO_ANTIMICROBIANO);
  if (imp.tipo === 'cirurgias') {
    registrosFinais = registros.filter(r => {
      if (r.Procedimento === NAO_CIRURGIA) { imp.excluidasNaoCirurgia++; return false; }
      return true;
    });
    if (imp.bancoPacientes) {
      resolverProntuarioPorAtendimento(registrosFinais, imp.bancoPacientes.internacoes || []);
      resolverProntuarioPorNome(registrosFinais, imp.bancoPacientes.pacientes || []);
    }
    imp.identificadasProvisorias = 0;
    /* provisório AT- só para atendimento que o hospital conhece (07/12/2026); as passagens vêm
       lidas junto com o cadastro, na etapa da validação */
    if (imp.atendimentosFora && imp.atendimentosFora.size) registrosFinais = registrosFinais.filter(r => !imp.atendimentosFora.has(normalizarProntuario(r.Atendimento)));
    imp.identificadasProvisorias = provisorioSoDoHospital(registrosFinais, atendimentosDoHospital((imp.bancoPacientes || {}).internacoes, imp.passagensHospital || [])).criados;
    registrosFinais = registrosFinais.filter(r => {
      if (!String(r.Prontuario || '').trim()) { imp.excluidasSemIdentificacao++; return false; }
      return true;
    });
  }
  /* Prontuário que é na verdade um atendimento conhecido → prontuário real, ANTES da
     deduplicação (senão a mesma linha entraria com duas identidades diferentes). */
  imp.prontuariosCorrigidos = imp.bancoPacientes
    ? corrigirProntuarioAtendimento(registrosFinais, imp.bancoPacientes.internacoes || []) : 0;
  if (imp.tipo === 'culturas' && imp.bancoPacientes) {
    imp.prontuariosCorrigidos += resolverProntuarioPorNomeEData(registrosFinais,
      imp.bancoPacientes.pacientes || [], imp.bancoPacientes.internacoes || []);
  }
  if (TIPOS_RELATORIO[imp.tipo].resolvePorAtendimento && imp.bancoPacientes) {
    resolverProntuarioPorAtendimento(registrosFinais, imp.bancoPacientes.internacoes || []);
  }
  const existentes = imp.bancoDestino[definicao.abaDestino] || [];
  const identidadeDe = identidadePorNome((imp.bancoPacientes || {}).pacientes);
  if (imp.tipo === 'iras_tasy') {
    /* Export do Tasy: a linha que casa com um caso daqui NÃO é registro novo — é a prova de
       que foi digitado. Só o que existe apenas no Tasy entra; duplicata dentro do Tasy vira
       aviso (corrige-se lá). */
    imp.conciliacao = conciliarComTasy(existentes, registrosFinais, { identidadeDe, desde: config.conciliacaoDesde });
    imp.dedup = { novos: imp.conciliacao.soNoTasy, duplicados: imp.conciliacao.casados.map(c => c.linha),
      duplicadosInternos: imp.conciliacao.duplicadasNoTasy.map(d => d.linha) };
  } else {
    imp.conciliacao = null;
    imp.dedup = deduplicar(registrosFinais, existentes, imp.tipo, { identidadeDe });
  }
  imp.excluidosPorErro = linhasComErro.size;
}

/* ---- Passo 4: prévia e confirmação ---- */

async function renderPasso4() {
  const definicao = TIPOS_RELATORIO[imp.tipo];
  const d = imp.dedup;
  const totalAntibiograma = d.novos.reduce((soma, r) => soma + (r._antibiograma || []).length, 0);

  const cartoes = [
    ['Registros novos', d.novos.length],
    ['Já no banco (ignorados)', d.duplicados.length],
    ['Duplicados no próprio arquivo', d.duplicadosInternos.length],
    ['Excluídos por erro', imp.excluidosPorErro]
  ];
  /* Censo: "já no banco" não é "ignorado" — a internação que já existe é COMPLETADA (alta, setor,
     número do prontuário do 2655). A prévia conta quantas, numa cópia, para a tela não dizer
     "nada novo" quando há milhares a completar (16/12/2026). */
  let internacoesACompletar = 0;
  if (imp.tipo === 'internacoes') {
    try {
      const bancoPac = imp.bancoPacientes || await lerBanco('pacientes');
      const copia = (bancoPac.internacoes || []).map(i => ({ ...i }));
      internacoesACompletar = atualizarInternacoesExistentes(copia, d.novos.concat(d.duplicados || []));
    } catch (e) { internacoesACompletar = 0; }
    cartoes[1][0] = 'Já no banco (não duplicam)';
    cartoes.push(['Já no banco, a completar (alta, setor, nº do prontuário)', internacoesACompletar]);
  }
  if (imp.prontuariosCorrigidos) cartoes.push(['Prontuário corrigido (atendimento ou nome + data)', imp.prontuariosCorrigidos]);
  if (definicao.permiteAntibiograma) cartoes.push(['Linhas de antibiograma', totalAntibiograma]);
  if (imp.tipo === 'cirurgias' && imp.excluidasNaoCirurgia) cartoes.push(['Não é cirurgia (excluídas)', imp.excluidasNaoCirurgia]);
  if (imp.tipo === 'cirurgias' && imp.identificadasProvisorias) cartoes.push(['Sem internação — registro provisório pelo nome', imp.identificadasProvisorias]);
  if (imp.tipo === 'cirurgias' && imp.excluidasSemIdentificacao) cartoes.push(['Sem identificação (excluídas)', imp.excluidasSemIdentificacao]);

  const colunas = definicao.chaveNatural.concat(['Setor']).filter((c, i, a) => a.indexOf(c) === i);
  const amostra = d.novos.slice(0, 10);
  const avisoTelefone = imp.tipo === 'cirurgias'
    ? avisoTelefonesCirurgias(d.novos.concat(d.duplicados || [], d.duplicadosInternos || [])) : '';

  const areaTrava = el('div', {});
  const c = imp.conciliacao;
  const cartaoConciliacao = c ? el('div', { class: c.duplicadasNoTasy.length ? 'aviso-alerta' : 'cartao' },
    el('div', { class: 'alerta-titulo' }, 'Conciliação com o Tasy'),
    el('ul', {},
      el('li', {}, `${fmtInt(c.casados.length)} caso(s) daqui viram "digitado" (têm par no Tasy).`),
      el('li', {}, `${fmtInt(c.soNoTasy.length)} infecção(ões) só no Tasy: entram aqui já como digitadas, para revisão.`),
      el('li', {}, `${fmtInt(c.soAqui.length)} confirmada(s) aqui sem par no Tasy: falta digitar (continuam na aba Infecções).`),
      c.duplicadasNoTasy.length ? el('li', { class: 'aviso-erro-texto' },
        `⚠ ${fmtInt(c.duplicadasNoTasy.length)} linha(s) do Tasy são o MESMO episódio de outra linha (duplicada no Tasy) — não entram; corrija no Tasy para os dois sistemas não divergirem: `
        + c.duplicadasNoTasy.slice(0, 8).map(x => `id ${x.linha.ID_Tasy || '?'} (${x.linha.DataInfeccao} · ${x.linha.Topografia})`).join('; ')
        + (c.duplicadasNoTasy.length > 8 ? '…' : '')) : null)) : null;
  const botaoConfirmar = el('button', { class: 'botao-primario', onclick: () => irParaPasso(4) },
    d.novos.length || (c && c.casados.length) ? 'Confirmar e gravar'
      : imp.tipo === 'cirurgias' ? 'Completar as cirurgias já existentes (telefone, caráter…) e arquivar'
      : internacoesACompletar ? `Completar ${fmtInt(internacoesACompletar)} internação(ões) já existente(s) e arquivar`
      : 'Salvar perfil e arquivar (nada novo)');

  imp.area.append(el('div', { class: 'cartao' },
    el('h2', {}, 'Prévia da importação'),
    avisoTelefone ? el('div', { class: 'aviso-alerta' }, avisoTelefone + '. Use "Voltar" para ajustar.') : null,
    el('div', { class: 'grade-cartoes' }, cartoes.map(([rotulo, n]) =>
      el('div', { class: 'cartao cartao-numero' },
        el('div', { class: 'numero-grande' }, fmtInt(n)), el('div', { class: 'texto-suave' }, rotulo)))),
    amostra.length ? el('table', { class: 'tabela' },
      el('thead', {}, el('tr', {}, colunas.map(c => el('th', {}, c)))),
      el('tbody', {}, amostra.map(r => el('tr', {}, colunas.map(c => el('td', {}, String(r[c] || ''))))))) : null,
    cartaoConciliacao,
    amostra.length ? el('p', { class: 'texto-suave' }, 'Amostra dos primeiros registros novos.') : null,
    imp.identificadasProvisorias ? el('p', { class: 'texto-suave' },
      'Cirurgias sem internação correspondente (ambulatoriais ou período não importado) entram com registro provisório AT-<atendimento>, guardando nome e telefone do relatório — a aba Pacientes as lista para unificação quando o prontuário aparecer.') : null,
    areaTrava,
    el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-secundario', onclick: () => irParaPasso(2) }, 'Voltar'),
      botaoConfirmar)));

  const situacao = await verificarTrava(definicao.destino, app.usuario);
  if (situacao && situacao.ativa) {
    botaoConfirmar.disabled = true;
    areaTrava.replaceChildren(el('div', { class: 'aviso-erro' },
      `Arquivo em edição por ${situacao.trava.usuario} desde ${new Date(situacao.trava.inicio).toLocaleString('pt-BR')}. `,
      el('button', { class: 'botao-secundario', onclick: () => irParaPasso(3) }, 'Verificar novamente')));
  } else if (situacao && situacao.expirada) {
    areaTrava.replaceChildren(el('div', { class: 'aviso-alerta' },
      `Há uma trava antiga de ${situacao.trava.usuario} (inativa há mais de 30 min) — será assumida ao gravar.`));
  }
}

/* ---- Passo 5: gravação ---- */

async function renderPasso5() {
  const definicao = TIPOS_RELATORIO[imp.tipo];
  const lista = el('ul', { class: 'lista-progresso' });
  imp.area.append(el('div', { class: 'cartao' }, el('h2', {}, 'Gravando…'), lista));
  const anotar = texto => { lista.append(el('li', {}, texto)); };
  const agora = new Date().toISOString().slice(0, 16).replace('T', ' ');
  /* A gravação também escreve pacientes.xlsx (cadastro) — precisa das duas travas. E a
     verificação é refeita AQUI, não só na prévia: a pessoa pode ficar minutos parada no
     passo 4, tempo de sobra para outra sessão travar o arquivo. */
  const travas = [...new Set([definicao.destino, 'pacientes'])];
  let travaCriada = false;

  try {
    for (const t of travas) {
      const situacao = await verificarTrava(t, app.usuario);
      if (situacao && situacao.ativa) {
        throw new Error(`${ESQUEMAS[t].arquivo} em edição por ${situacao.trava.usuario} — aguarde e confirme de novo.`);
      }
    }
    for (const t of travas) await criarTrava(t, app.usuario);
    travaCriada = true;
    for (const t of travas) {
      if (!(await confirmarTrava(t))) {
        throw new Error(`${ESQUEMAS[t].arquivo} acabou de ser travado por outra sessão — confirme de novo.`);
      }
    }

    const banco = await lerBanco(definicao.destino);
    if (imp.tipo === 'cirurgias') {
      const reparo = repararCirurgiasSemIdentificacao(banco.cirurgias, (imp.bancoPacientes || {}).internacoes || []);
      if (reparo.reparadas || reparo.removidas) {
        banco.cirurgias = reparo.cirurgias;
        await gravarBanco('cirurgias', banco);
        anotar(`Registros antigos sem identificação: ${fmtInt(reparo.reparadas)} reparados, ${fmtInt(reparo.removidas)} removidos.`);
      }
    }
    const existentes = banco[definicao.abaDestino] || [];
    /* Conciliação com o Tasy: os casos daqui com par ganham status digitado + id do Tasy. */
    let conciliados = 0;
    if (imp.conciliacao) {
      const porID = new Map(existentes.map(k => [k.ID_IRAS, k]));
      const pares = imp.conciliacao.casados.map(({ caso, linha }) => ({ caso: porID.get(caso.ID_IRAS) || caso, linha }));
      conciliados = aplicarConciliacao(pares, app.usuario, hojeISO());
      anotar(`Conciliação: ${fmtInt(conciliados)} caso(s) marcados como digitados no Tasy`
        + (imp.conciliacao.duplicadasNoTasy.length ? `; ${fmtInt(imp.conciliacao.duplicadasNoTasy.length)} linha(s) duplicadas no Tasy ignoradas` : '') + '.');
    }
    if (definicao.modo === 'atualizar_internacoes') {
      const todos = imp.dedup.novos.concat(imp.dedup.duplicados, imp.dedup.duplicadosInternos);
      const resultado = aplicarAltas(banco.internacoes || [], todos);
      if (resultado.atualizadas) await gravarBanco('pacientes', banco);
      anotar(`Altas aplicadas: ${fmtInt(resultado.atualizadas)} internações atualizadas, ${fmtInt(resultado.semCorrespondencia)} sem correspondência, ${fmtInt(resultado.semMudanca)} já em dia.`);
    }
    if (imp.tipo === 'cirurgias' || imp.tipo === 'dispositivos' || imp.tipo === 'internacoes') {
      const bancoPac = await lerBanco('pacientes');
      if (imp.tipo === 'cirurgias' || imp.tipo === 'internacoes') {
        const todos = imp.dedup.novos.concat(imp.dedup.duplicados || []);
        const resolvidos = resolverProntuarioPorAtendimento(todos, bancoPac.internacoes || []);
        if (resolvidos) anotar(`${fmtInt(resolvidos)} prontuários resolvidos pelo nº de atendimento.`);
        /* 391 (pacientes de alta) vem sem prontuário: depois do atendimento, tenta o nome único no
           cadastro; o resto entra como AT-<atendimento>, que a unificação funde quando o censo chegar */
        if (imp.tipo === 'internacoes') {
          const porNome = resolverProntuarioPorNome(todos, bancoPac.pacientes || []);
          const den = await lerBanco('denominadores').catch(() => ({}));
          const pv = provisorioSoDoHospital(todos, atendimentosDoHospital(bancoPac.internacoes, den.passagem_setor));
          if (porNome || pv.criados || pv.desconhecidos) anotar(`${fmtInt(porNome)} prontuário(s) resolvido(s) pelo nome; ${fmtInt(pv.criados)} provisório(s) AT-<atendimento> (sem censo ainda)`
            + (pv.desconhecidos ? `; ${fmtInt(pv.desconhecidos)} atendimento(s) que nenhum relatório do hospital conhece ficaram de fora (podem ser de outro estabelecimento).` : '.'));
        }
      } else {
        const resolvidos = resolverProntuarioPorNome(imp.dedup.novos, bancoPac.pacientes || []);
        if (resolvidos) anotar(`${fmtInt(resolvidos)} prontuários resolvidos pelo nome do paciente.`);
      }
    }
    const { novos } = definicao.modo ? { novos: [] } : deduplicar(imp.dedup.novos, existentes, imp.tipo,
      { identidadeDe: identidadePorNome((imp.bancoPacientes || {}).pacientes) });
    if (!definicao.modo) anotar(`Registros a gravar após verificação final: ${fmtInt(novos.length)}`);
    /* Reimportação de cirurgias pelo assistente (20/11/2026): completa telefone, caráter,
       cirurgião etc. das cirurgias que JÁ existem — antes só a importação automática fazia isso,
       e "recarregar" um 2550 pelo assistente não trazia o telefone que faltava. */
    let cirurgiasCompletadas = 0;
    if (imp.tipo === 'cirurgias') {
      cirurgiasCompletadas = atualizarCirurgiasExistentes(existentes, imp.dedup.novos.concat(imp.dedup.duplicados || [], imp.dedup.duplicadosInternos || []));
      if (cirurgiasCompletadas) anotar(`${fmtInt(cirurgiasCompletadas)} cirurgia(s) já existente(s) completada(s) (telefone, caráter, cirurgião…).`);
    }
    if (imp.tipo === 'internacoes') {
      const atualizadas = atualizarInternacoesExistentes(existentes, imp.dedup.novos.concat(imp.dedup.duplicados));
      if (atualizadas) {
        await gravarBanco('pacientes', banco);
        anotar(`${fmtInt(atualizadas)} internações existentes atualizadas (alta/desfecho/setor/nº do prontuário).`);
      }
    }

    /* Lista de isolados é uma foto: quem estava na foto anterior e sumiu desta teve a
       precaução suspensa naquele dia. É o que faz o banco ter fim de isolamento — e sem
       isso ele só cresceria, com todo mundo isolado para sempre. */
    let encerradas = 0;
    if (imp.tipo === 'isolamentos') {
      const foto = dataDoRelatorio(imp.bruto.linhas, imp.linhaCabecalho) || hojeISO();
      const todos = imp.dedup.novos.concat(imp.dedup.duplicados, imp.dedup.duplicadosInternos);
      todos.forEach(r => { r._vistoEm = foto; });
      encerradas = encerrarIsolamentosAusentes(existentes, todos, foto);
      anotar(`Foto de ${foto}: ${fmtInt(todos.length)} pacientes isolados na lista, `
        + `${fmtInt(encerradas)} precauções encerradas por não constarem mais.`);
    }

    if (novos.length || encerradas || conciliados || cirurgiasCompletadas) {
      const gerarID = proximoID(existentes, definicao.campoID, definicao.prefixoID);
      const tempoCorte = config.tempoCortePorProcedimento();
      const linhasSensibilidade = [];
      for (const registro of novos) {
        const id = gerarID();
        const linha = montarLinhaImportada(registro, imp.tipo, id, app.usuario, agora, tempoCorte);
        if (imp.tipo === 'iras_tasy') { linha.DigitadoPor = app.usuario; linha.DigitadoEm = hojeISO(); }
        existentes.push(linha);
        for (const item of registro._antibiograma || []) {
          if (item.Antibiotico === NAO_ANTIMICROBIANO) continue;
          linhasSensibilidade.push({ ID_Cultura: id, Antibiotico: item.Antibiotico, Resultado: item.Resultado });
        }
      }
      banco[definicao.abaDestino] = existentes;
      if (definicao.permiteAntibiograma) {
        banco.sensibilidade = (banco.sensibilidade || []).concat(linhasSensibilidade);
      }
      if (imp.tipo === 'passagem_setor' && novos.length) {
        const rec = reconciliarPassagens(banco[definicao.abaDestino], ((await lerBanco('pacientes')).internacoes) || []);
        banco[definicao.abaDestino] = rec.passagens;
        anotar(`Passagens conferidas: ${fmtInt(rec.invalidas)} inválida(s) (setor só com número ou entrada sem data) e ${fmtInt(rec.repetidas)} repetida(s) retiradas; ${fmtInt(rec.cobertasPelo2536)} da foto cobertas pela movimentação retiradas; ${fmtInt(rec.fechadasPorPosterior + rec.fechadasPorAlta)} abertas fechadas.`);
      }
      if (imp.tipo === 'culturas' && novos.length) {
        const [bPacRegra, bCirRegra] = await Promise.all([lerBanco('pacientes'), lerBanco('cirurgias').catch(() => ({ cirurgias: [] }))]);
        const r = aplicarRegraAdmissao(existentes.slice(existentes.length - novos.length), bPacRegra.internacoes || [], bCirRegra.cirurgias || []);
        if (r.classificadas || r.excecoes) anotar(`Regra D1–D${REGRA_ADMISSAO_ATE_DIA}: ${fmtInt(r.classificadas)} cultura(s) colhida(s) até D${REGRA_ADMISSAO_ATE_DIA} classificada(s) como presente na admissão (revisáveis no filtro "triagem"); ${fmtInt(r.excecoes)} exceção(ões) — readmissão ou cirurgia recente — ficam pendentes com o motivo. Multirresistentes continuam na tela de isolamentos.`);
      }
      await gravarBanco(definicao.destino, banco);
      anotar(`${ESQUEMAS[definicao.destino].arquivo} gravado.`);
    }

    /* Óbitos fecham as internações correspondentes. Os que não acham par ficam só na aba
       de óbitos: criar internação a partir deles inventaria pacientes-dia de um período em
       que o banco só teria quem morreu. */
    if (imp.tipo === 'obitos' && novos.length) {
      const resultado = aplicarObitos(banco.internacoes || [], banco.obitos || []);
      if (resultado.atualizadas) await gravarBanco('pacientes', banco);
      anotar(`Internações fechadas como óbito: ${fmtInt(resultado.atualizadas)}.`
        + ` Já registradas: ${fmtInt(resultado.jaMarcadas)}.`
        + ` Sem internação no banco: ${fmtInt(resultado.semInternacao)} (ficam só na aba de óbitos).`);
    }

    /* O catálogo da farmácia dá ao vocabulário os nomes que o hospital realmente usa.
       `acrescentarVocabulario` ignora o que já existe com outra grafia, então a grafia
       antiga é preservada e só entra o que é novo. */
    if (imp.tipo === 'antimicrobianos' && novos.length) {
      await config.carregar();
      const antes = config.vocabulario.antibioticos.length;
      config.antimicrobianos.forEach(a => {
        if (a.Nome) config.acrescentarVocabulario('antibioticos', a.Nome);
      });
      await config.salvar();
      anotar(`Vocabulário de antibióticos: ${fmtInt(config.vocabulario.antibioticos.length - antes)} nomes novos`
        + ` (${fmtInt(config.vocabulario.antibioticos.length)} no total).`);
    }

    const bancoPacientes = await lerBanco('pacientes');
    const porProntuario = new Map(bancoPacientes.pacientes.map(p => [normalizarProntuario(p.Prontuario), p]));
    let pacientesNovos = 0, pacientesAtualizados = 0;
    /* cadastro: TODA linha válida completa nome/nascimento/sexo/telefone que faltem (não só as
       novas — o 391 reimportado traz o nascimento de quem já está no banco, 07/12/2026) */
    for (const registro of imp.dedup.novos.concat(imp.dedup.duplicados || [])) {
      const prontuario = normalizarProntuario(registro.Prontuario);
      if (!prontuario) continue;
      const existente = porProntuario.get(prontuario);
      if (!existente) {
        const paciente = {
          Prontuario: prontuario, Nome: registro.NomePaciente || '', DataNascimento: registro.DataNascimento || '', Sexo: registro.Sexo || '',
          Telefone: registro.Telefone || '', CriadoPor: app.usuario, CriadoEm: agora
        };
        bancoPacientes.pacientes.push(paciente);
        porProntuario.set(prontuario, paciente);
        pacientesNovos++;
      } else {
        let mudou = false;
        if (!existente.Nome && registro.NomePaciente) { existente.Nome = registro.NomePaciente; mudou = true; }
        if (!existente.Telefone && registro.Telefone) { existente.Telefone = registro.Telefone; mudou = true; }
        if (!existente.Sexo && registro.Sexo) { existente.Sexo = registro.Sexo; mudou = true; }
        if (!existente.DataNascimento && registro.DataNascimento) { existente.DataNascimento = registro.DataNascimento; mudou = true; }
        if (mudou) pacientesAtualizados++;
      }
    }
    let casaveis = 0;
    if (pacientesNovos || pacientesAtualizados) {
      await gravarBanco('pacientes', bancoPacientes);
      anotar(`Pacientes: ${fmtInt(pacientesNovos)} novos, ${fmtInt(pacientesAtualizados)} atualizados (nome/telefone).`);
      casaveis = novasUnificacoesPossiveis(bancoPacientes);
      if (casaveis) {
        anotar(`${fmtInt(casaveis)} registro(s) provisórios do laboratório passaram a casar com um paciente real.`);
      }
    }

    config.registrarPerfil(imp.fingerprint, imp.tipo, imp.nomePerfil, imp.linhaCabecalho, imp.mapeamento, app.usuario);
    for (const vocab of Object.keys(imp.decisoes || {})) {
      for (const decisao of Object.values(imp.decisoes[vocab])) {
        if (decisao.acao === 'novo') config.acrescentarVocabulario(vocab, decisao.termo);
        else if (decisao.acao === 'excluir') config.registrarAlias(vocab, decisao.termo, marcadorExclusao(vocab));
        else if (decisao.acao === 'renomear') {
          config.acrescentarVocabulario(vocab, decisao.para);
          config.registrarAlias(vocab, decisao.termo, decisao.para);
        }
        else config.registrarAlias(vocab, decisao.termo, decisao.para);
      }
    }
    await config.salvar();
    anotar('Perfil, vocabulários e sinônimos salvos.');

    await arquivarOriginal(imp.arquivo, relatorioDaCarga(imp.tipo, (imp.mapeamento || []).map(m => m.destino)), imp.tipo, novos.length);
    anotar('Relatório original arquivado em dados/importados/.');

    lista.parentElement.querySelector('h2').textContent = 'Importação concluída';
    const aviso = avisoDeUnificacoes(casaveis);
    if (aviso) imp.area.append(aviso);
    imp.area.append(el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-primario', onclick: () => navegar('importar') }, 'Importar outro relatório'),
      el('button', { class: 'botao-secundario', onclick: () => navegar('painel') }, 'Ir para o painel')));
  } catch (e) {
    const mensagem = e && (e.name === 'NoModificationAllowedError' || e.name === 'InvalidStateError')
      ? 'O arquivo de destino parece estar aberto no Excel. Feche-o e tente novamente.'
      : 'Erro ao gravar: ' + (e && e.message ? e.message : e);
    imp.area.append(el('div', { class: 'cartao aviso-erro' }, mensagem,
      el('div', { class: 'linha-botoes' },
        el('button', { class: 'botao-secundario', onclick: () => irParaPasso(3) }, 'Voltar à prévia'))));
  } finally {
    if (travaCriada) for (const t of travas) await liberarTrava(t).catch(() => {});
  }
}
