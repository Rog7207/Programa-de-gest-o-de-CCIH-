/* Aba Surtos: investigação das suspeitas levantadas no painel. Guarda a decisão da CCIH
   (é surto? não é?), o cruzamento automático dos dados dos pacientes e os documentos
   da investigação. */

const SITUACOES_SURTO = ['em investigação', 'confirmado', 'encerrado', 'descartado'];

/* Cada suspeita detectada é casada com a investigação já registrada, se houver. */
function investigacaoDaSuspeita(surto, investigacoes) {
  return (investigacoes || []).find(i => mesmaSuspeita(surto, i)) || null;
}

async function salvarInvestigacao(dados) {
  return comTrava(['surtos'], async () => {
    const banco = await lerBanco('surtos');
    banco.investigacoes = banco.investigacoes || [];
    let alvo = dados.ID_Surto ? banco.investigacoes.find(i => i.ID_Surto === dados.ID_Surto) : null;
    if (!alvo) {
      alvo = {
        ID_Surto: proximoIDLista(banco.investigacoes, 'ID_Surto', 'SUR'),
        DataAbertura: hojeISO(), CriadoPor: app.usuario, CriadoEm: agoraCurto()
      };
      banco.investigacoes.push(alvo);
    }
    Object.assign(alvo, dados, {
      ID_Surto: alvo.ID_Surto, AtualizadoPor: app.usuario, AtualizadoEm: agoraCurto()
    });
    if (dados.Situacao === 'encerrado' && !alvo.DataEncerramento) alvo.DataEncerramento = hojeISO();
    await gravarBanco('surtos', banco);
    return alvo;
  });
}

/* Anexo: o arquivo é copiado para surtos/<ID>/ dentro da pasta de dados e só o nome vai
   para a planilha — assim o documento acompanha o banco na rede, sem depender do
   computador de quem anexou. */
async function anexarDocumento(idSurto, arquivo, descricao) {
  const destino = await pasta.subpasta('surtos/' + idSurto);
  const carimbo = new Date().toISOString().slice(0, 10);
  const nome = `${carimbo}_${arquivo.name}`.replace(/[\\/:*?"<>|]/g, '-');
  const fh = await destino.getFileHandle(nome, { create: true });
  const escrita = await fh.createWritable();
  await escrita.write(await arquivo.arrayBuffer());
  await escrita.close();
  await comTrava(['surtos'], async () => {
    const banco = await lerBanco('surtos');
    banco.documentos = banco.documentos || [];
    banco.documentos.push({
      ID_Surto: idSurto, Arquivo: nome, Descricao: descricao || '',
      CriadoPor: app.usuario, CriadoEm: agoraCurto()
    });
    await gravarBanco('surtos', banco);
  });
  return nome;
}

/* Curva das últimas 30 semanas do germe no setor (11/12/2026): barras = pacientes por semana com o
   germe (o mesmo perfil de resistência do surto em destaque, os demais perfis em tom claro); faixa
   colorida = semanas do surto; linhas = média e média + 2 DP das semanas anteriores ao surto. */
function graficoCurvaSurto(curva, suspeita) {
  const titulo = el('h3', {}, 'Ocorrência no setor — últimas 30 semanas');
  if (!curva) return el('div', {}, titulo, el('p', { class: 'texto-suave' }, 'Suspeita pelo eixo do procedimento: os pacientes estão em vários setores, então não há curva de um setor só.'));
  const W = 760, H = 210, m = { e: 34, d: 10, t: 14, b: 38 };
  const sem = curva.semanas, n = sem.length;
  const maxY = Math.max(3, ...sem.map(w => w.nGerme), Math.ceil(curva.limiar || 0));
  const bw = (W - m.e - m.d) / n, y = v => m.t + (H - m.t - m.b) * (1 - v / maxY), x = i => m.e + i * bw;
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, a, txt) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); if (txt !== undefined) e.textContent = txt; return e; };
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'sv-curva', role: 'img', 'aria-label': 'Pacientes por semana com o germe no setor' });
  const passo = maxY <= 6 ? 1 : Math.ceil(maxY / 5);
  for (let v = 0; v <= maxY; v += passo) {
    svg.append(sv('line', { x1: m.e, x2: W - m.d, y1: y(v), y2: y(v), class: 'sv-grade' }), sv('text', { x: m.e - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'sv-eixo' }, String(v)));
  }
  sem.forEach((w, i) => {
    if (w.noSurto) svg.append(sv('rect', { x: x(i), y: m.t, width: bw, height: H - m.t - m.b, class: 'sv-faixa' }));
    if (w.nGerme > w.n) svg.append(sv('rect', { x: x(i) + 2, y: y(w.nGerme), width: bw - 4, height: y(w.n) - y(w.nGerme), class: 'sv-outro' }));
    if (w.n) svg.append(sv('rect', { x: x(i) + 2, y: y(w.n), width: bw - 4, height: y(0) - y(w.n), class: w.noSurto ? 'sv-barra sv-barra-surto' : 'sv-barra' }));
    const t = sv('title', {}, `Semana de ${w.inicio.split('-').reverse().join('/')}: ${w.n} paciente(s)` + (w.nGerme > w.n ? ` (+${w.nGerme - w.n} com outro perfil)` : ''));
    const alvo = sv('rect', { x: x(i), y: m.t, width: bw, height: H - m.t - m.b, fill: 'transparent' }); alvo.append(t); svg.append(alvo);
    if (i % 4 === 0 || i === n - 1) svg.append(sv('text', { x: x(i) + bw / 2, y: H - m.b + 14, 'text-anchor': 'middle', class: 'sv-eixo' }, w.inicio.slice(8, 10) + '/' + w.inicio.slice(5, 7)));
  });
  if (curva.media !== null) {
    svg.append(sv('line', { x1: m.e, x2: W - m.d, y1: y(curva.media), y2: y(curva.media), class: 'sv-media' }));
    svg.append(sv('line', { x1: m.e, x2: W - m.d, y1: y(curva.limiar), y2: y(curva.limiar), class: 'sv-limiar' }));
  }
  svg.append(sv('text', { x: m.e, y: H - 6, class: 'sv-eixo' }, 'semana (início na segunda-feira)'));
  const fmt = v => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const noSurto = sem.filter(w => w.noSurto), acima = noSurto.filter(w => curva.limiar !== null && w.n > curva.limiar).length;
  const leitura = curva.media === null || !curva.semanasBase
    ? 'Sem semanas antes do surto dentro da janela para comparar.'
    : `Antes do surto: média de ${fmt(curva.media)} paciente(s)/semana (limiar média + 2 DP = ${fmt(curva.limiar)}). `
      + (noSurto.length ? `${acima} de ${noSurto.length} semana(s) do surto acima do limiar — ${acima ? 'excesso em relação ao habitual do setor.' : 'dentro do habitual do setor (pode ser endêmico, não surto).'}` : '');
  return el('div', { class: 'sv-bloco' }, titulo,
    el('div', { style: 'overflow-x:auto' }, svg),
    el('p', { class: 'sv-legenda' },
      el('span', {}, el('i', { class: 'sv-l-barra' }), `${suspeita.Microrganismo}${curva.comMecanismo ? ' ' + String(suspeita.Mecanismo || '').toLowerCase() : ''}`),
      curva.comMecanismo ? el('span', {}, el('i', { class: 'sv-l-outro' }), 'mesmo germe, outro perfil') : null,
      el('span', {}, el('i', { class: 'sv-l-faixa' }), 'período do surto'),
      el('span', {}, el('i', { class: 'sv-l-media' }), 'média antes do surto'),
      el('span', {}, el('i', { class: 'sv-l-limiar' }), 'média + 2 DP')),
    el('p', { class: 'texto-suave' }, leitura));
}

async function montarSurtos(conteudo) {
  conteudo.append(el('h1', {}, 'Investigação de surtos'));
  let culturas, bancoSurtos, pacientes, cirurgias, dispositivos;
  try {
    [culturas, bancoSurtos, pacientes, cirurgias, dispositivos] = await Promise.all([
      lerBanco('culturas'), lerBanco('surtos'), lerBanco('pacientes'),
      lerBanco('cirurgias').catch(() => ({ cirurgias: [] })),
      lerBanco('dispositivos').catch(() => ({ dispositivos: [] }))
    ]);
  } catch (e) {
    conteudo.append(el('div', { class: 'cartao aviso-erro' }, 'Erro ao ler o banco: ' + e.message));
    return;
  }
  const investigacoes = bancoSurtos.investigacoes || [];
  const documentos = bancoSurtos.documentos || [];
  const nomes = new Map(pacientes.pacientes.map(p => [normalizarProntuario(p.Prontuario), p.Nome]));
  /* Identidade (nome) para contar paciente real, não prontuário — mesmo paciente com vários
     prontuários/atendimentos não pode virar vários "pacientes" no surto. */
  const identidadeDe = pr => normalizarTexto(nomes.get(pr)) || pr;
  const suspeitas = detectarSurtos(culturas.culturas,
    { sensibilidade: culturas.sensibilidade, cirurgias: cirurgias.cirurgias, identidadeDe, investigacoes, germesSoComResistencia: config.rotina.germesSoComResistencia, desde: surtosDesdeConfigurado() });
  const hoje = hojeISO();

  /* Suspeitas ativas + investigações já registradas que não aparecem mais na detecção
     (o surto passou, mas a investigação continua valendo). */
  const itens = suspeitas.map(s => ({ suspeita: s, investigacao: investigacaoDaSuspeita(s, investigacoes) }));
  for (const inv of investigacoes) {
    if (itens.some(i => i.investigacao && i.investigacao.ID_Surto === inv.ID_Surto)) continue;
    itens.push({
      suspeita: {
        Setor: inv.Setor, Microrganismo: inv.Microrganismo, Pacientes: Number(inv.PacientesEnvolvidos) || 0,
        Mecanismo: inv.Mecanismo || '', Inicio: inv.DataInicio, Fim: inv.DataFim, Prontuarios: [], Culturas: []
      },
      investigacao: inv, historica: true
    });
  }

  /* Situação de cada item: a da investigação, ou "sem registro" / "antigo não avaliado"
     (terminou há mais de 6 meses e ninguém olhou — fora do painel, descartável em lote). */
  const situacaoDe = item => item.historica ? (item.investigacao.Situacao || 'em investigação')
    : situacaoDaSuspeita(item.suspeita, item.investigacao, hoje);
  const antigos = itens.filter(i => situacaoDe(i) === 'antigo não avaliado');
  /* Abre em "sem registro" (11/12/2026): o que ainda ninguém investigou vem primeiro. */
  const selSituacao = el('select', {}, el('option', { value: '' }, 'todas as situações'),
    ['sem registro', 'antigo não avaliado'].concat(SITUACOES_SURTO).map(s => el('option', { value: s, selected: s === 'sem registro' ? '' : null }, s)));
  const area = el('div', {});
  const msgLote = el('p', { class: 'aviso-erro-texto' });
  const botaoLote = el('button', { class: 'botao-secundario', disabled: antigos.length ? null : '',
    title: `Grava "descartado" para as ${fmtInt(antigos.length)} suspeitas com mais de ${SURTO_ANTIGO_DIAS} dias sem avaliação`,
    onclick: async () => {
      if (!confirm(`Descartar em lote ${fmtInt(antigos.length)} suspeita(s) antiga(s) não avaliada(s)?\n\nCada uma ganha uma investigação "descartado" assinada por você; nada é apagado.`)) return;
      botaoLote.disabled = true;
      try {
        for (const item of antigos) {
          const s = item.suspeita;
          await salvarInvestigacao({
            Setor: s.Setor, Microrganismo: s.Microrganismo, Mecanismo: s.Mecanismo || '',
            DataInicio: s.Inicio, DataFim: s.Fim, PacientesEnvolvidos: String(s.Pacientes),
            Situacao: 'descartado', Conclusao: `Antigo não avaliado (mais de ${SURTO_ANTIGO_DIAS} dias) — descartado em lote.`,
            Responsavel: app.usuario, DataEncerramento: hojeISO()
          });
        }
        app.avisoSurtos = `${fmtInt(antigos.length)} suspeita(s) antiga(s) descartada(s).`;
        navegar('surtos');
      } catch (e) { botaoLote.disabled = false; msgLote.textContent = e.message; }
    } }, `Descartar antigos não avaliados (${fmtInt(antigos.length)})`);
  selSituacao.addEventListener('change', listar);
  conteudo.append(el('div', { class: 'cartao' },
    el('p', { class: 'texto-suave' }, 'Suspeitas levantadas pelo painel: mesmo gênero de microrganismo com o mesmo perfil de '
      + `resistência, no mesmo setor (ou o mesmo germe após o mesmo procedimento cirúrgico), em ${SURTO_JANELA_DIAS} dias. `
      + 'O limite é do próprio setor (aparece na tabela): germe resistente raro ali, 2 pacientes; germe habitual no setor, '
      + `acima do esperado pelos 24 meses anteriores; sem história suficiente, ${SURTO_MINIMO_PACIENTES} pacientes. `
      + 'Germe muito frequente (ex.: E. coli) só vira suspeita com marcador de resistência (ESBL é inferido do antibiograma). '
      + 'A mesma bactéria que volta a disparar em até 28 dias é o mesmo surto, com os casos desde o início — mesmo que já descartado. '
      + 'Não entram: swab de vigilância, laudo sem gênero definido, estafilococo coagulase-negativo, culturas colhidas no '
      + 'Centro Cirúrgico (pelo setor), pronto atendimento, emergência e ambulatórios. '
      + 'Marcar "não é surto" tira a suspeita do painel sem apagar o registro.'),
    el('p', { class: 'texto-suave' }, `A vigilância sistemática de surtos começa em ${surtosDesdeConfigurado().slice(8, 10)}/${surtosDesdeConfigurado().slice(5, 7)}/${surtosDesdeConfigurado().slice(0, 4)}: `
      + 'só aparece suspeita com caso a partir dessa data. As culturas anteriores servem de base para os limites.'),
    el('div', { class: 'linha-campos' }, el('label', {}, 'Situação: ', selSituacao), botaoLote), msgLote), area);

  function listar() {
    const filtro = selSituacao.value;
    const visiveis = itens.filter(item => !filtro || situacaoDe(item) === filtro);
    area.replaceChildren(visiveis.length
      ? el('table', { class: 'tabela' },
          el('thead', {}, el('tr', {}, ['Setor', 'Microrganismo', 'Pacientes', 'Limiar', 'Período', 'Situação', 'Documentos'].map(c => el('th', {}, c)))),
          el('tbody', {}, visiveis.map(item => {
            const inv = item.investigacao;
            const nDocs = inv ? documentos.filter(d => d.ID_Surto === inv.ID_Surto).length : 0;
            return el('tr', { class: 'linha-clicavel' + (item.suspeita.Mecanismo ? ' linha-mdr' : ''), onclick: e => abrirInvestigacao(item, e.currentTarget) },
              el('td', {}, item.suspeita.Setor + (item.historica ? ' (encerrada)' : '')),
              el('td', {}, el('strong', {}, item.suspeita.Microrganismo),
                item.suspeita.Mecanismo ? el('span', { class: 'aviso-erro-texto' }, ` · ${item.suspeita.Mecanismo}`) : null,
                item.suspeita.Mecanismo ? el('span', { class: 'selo-mdr' }, 'MDR') : null),
              el('td', {}, fmtInt(item.suspeita.Pacientes)),
              el('td', { class: 'texto-suave' }, item.suspeita.Limiar ? String(item.suspeita.Limiar) + (item.suspeita.Classe ? ' · ' + item.suspeita.Classe : '') : '—'),
              el('td', {}, `${item.suspeita.Inicio} a ${item.suspeita.Fim}`, (item.suspeita.Disparos || []).length > 1 ? el('div', { class: 'texto-suave' }, notaDoLimite({ Disparos: item.suspeita.Disparos })) : null),
              el('td', { class: inv && inv.Situacao === 'descartado' ? 'texto-suave' : inv && inv.Situacao === 'confirmado' ? 'aviso-erro-texto' : '' },
                situacaoDe(item)),
              el('td', {}, nDocs ? fmtInt(nDocs) + ' anexo(s)' : '—'));
          })))
      : el('p', { class: 'texto-suave' }, 'Nenhuma suspeita nesta situação.'));
  }

  function abrirInvestigacao(item, tr) {
    const { suspeita } = item;
    const inv = item.investigacao || {};
    const prontuarios = suspeita.Prontuarios && suspeita.Prontuarios.length
      ? suspeita.Prontuarios
      : (bancoSurtos.pacientes_surto || []).filter(p => p.ID_Surto === inv.ID_Surto).map(p => p.Prontuario);
    const correlacao = correlacionarSurto(prontuarios, {
      internacoes: pacientes.internacoes, cirurgias: cirurgias.cirurgias,
      dispositivos: dispositivos.dispositivos, culturas: culturas.culturas
    }, { inicio: suspeita.Inicio, fim: suspeita.Fim, culturasDoSurto: suspeita.Culturas || [], hoje: hojeISO() });

    const campo = (rotulo, valor, linhas) => {
      const entrada = linhas
        ? el('textarea', { rows: String(linhas), style: 'width:100%;font:inherit;padding:8px;border:1px solid #c3ccd6;border-radius:8px' })
        : el('input', { type: 'text', value: valor || '' });
      if (linhas) entrada.value = valor || '';
      return { rotulo, entrada };
    };
    const selSit = el('select', {}, SITUACOES_SURTO.map(s =>
      el('option', { value: s, selected: inv.Situacao === s ? '' : null }, s)));
    const fHipotese = campo('Hipótese', inv.Hipotese, 3);
    const fFonte = campo('Fonte provável', inv.FonteProvavel);
    const fMedidas = campo('Medidas adotadas', inv.MedidasAdotadas, 3);
    const fConclusao = campo('Conclusão', inv.Conclusao, 3);
    const fResponsavel = campo('Responsável', inv.Responsavel || app.usuario);
    const msg = el('p', { class: 'aviso-erro-texto' });

    const listaAchados = (titulo, lista, formatar) => lista.length
      ? el('div', {}, el('strong', {}, titulo),
          el('ul', { style: 'margin:4px 0 8px 18px' },
            lista.slice(0, 8).map(x => el('li', {}, formatar(x)))))
      : null;

    const cartao = el('div', { class: 'cartao cartao-detalhe' },
      el('h2', {}, `${suspeita.Microrganismo} — ${suspeita.Setor}`),
      el('p', { class: 'texto-suave' },
        `${fmtInt(suspeita.Pacientes)} pacientes entre ${suspeita.Inicio} e ${suspeita.Fim}`
        + (inv.ID_Surto ? ` · investigação ${inv.ID_Surto}` : ' · ainda sem investigação registrada')),

      graficoCurvaSurto(curvaSemanalDoSurto(culturas.culturas, suspeita, { sensibilidade: culturas.sensibilidade, hoje, identidadeDe }), suspeita),

      el('h3', {}, 'Cruzamento automático dos dados dos pacientes'),
      el('p', { class: 'texto-suave' }, 'O que estes pacientes têm em comum no banco. São coincidências a verificar, não conclusões — '
        + `foram lidas ${fmtInt(correlacao.totais.internacoes)} internações, ${fmtInt(correlacao.totais.cirurgias)} cirurgias, `
        + `${fmtInt(correlacao.totais.dispositivos)} dispositivos e ${fmtInt(correlacao.totais.culturas)} culturas destes pacientes.`),
      el('div', { class: 'secao-termos' },
        listaAchados('Mesmo leito', correlacao.leitos, x => `leito ${x.valor} — ${x.pacientes} pacientes`),
        listaAchados('Mesmo setor de internação', correlacao.setores, x => `${x.valor} — ${x.pacientes} pacientes`),
        listaAchados('Internações simultâneas', correlacao.sobreposicoes,
          x => `${x.a} e ${x.b} juntos por ${x.dias} dia(s)${x.mesmoSetor ? ' no mesmo setor' : ''}`),
        listaAchados('Mesmo procedimento cirúrgico', correlacao.procedimentos, x => `${x.valor} — ${x.pacientes} pacientes`),
        listaAchados('Mesmo cirurgião', correlacao.cirurgioes, x => `${x.valor} — ${x.pacientes} pacientes`),
        listaAchados('Mesmo tipo de dispositivo', correlacao.dispositivos, x => `${x.valor} — ${x.pacientes} pacientes`),
        listaAchados('Mesmo mecanismo de resistência', correlacao.mecanismos, x => `${x.valor} — ${x.pacientes} pacientes`),
        listaAchados('Mesmo material de coleta', correlacao.materiais, x => `${x.valor} — ${x.pacientes} pacientes`),
        [correlacao.leitos, correlacao.setores, correlacao.sobreposicoes, correlacao.procedimentos,
         correlacao.cirurgioes, correlacao.dispositivos, correlacao.mecanismos].every(l => !l.length)
          ? el('p', { class: 'texto-suave' }, 'Nenhuma coincidência encontrada entre estes pacientes — '
              + 'pode faltar importar internações, cirurgias ou dispositivos do período.') : null),

      el('h3', {}, 'Pacientes envolvidos'),
      prontuarios.length ? el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {}, ['Prontuário', 'Paciente', 'Culturas na suspeita'].map(c => el('th', {}, c)))),
        el('tbody', {}, prontuarios.map(p => el('tr', { class: 'linha-clicavel',
          title: 'Abrir a ficha completa do paciente',
          onclick: ev => { ev.stopPropagation(); abrirPaciente(p); } },
          el('td', {}, p), el('td', {}, nomes.get(normalizarProntuario(p)) || ''),
          el('td', {}, (suspeita.Culturas || []).filter(c => normalizarProntuario(c.Prontuario) === normalizarProntuario(p))
            .map(c => c.DataColeta).join(' · ') || '—')))))
        : el('p', { class: 'texto-suave' }, 'Lista de pacientes não disponível (investigação antiga).'),

      el('h3', {}, 'Registro da investigação'),
      el('div', { class: 'linha-campos' }, el('label', {}, 'Situação: ', selSit),
        el('label', {}, 'Responsável: ', fResponsavel.entrada)),
      el('label', {}, fHipotese.rotulo), fHipotese.entrada,
      el('label', {}, fFonte.rotulo), fFonte.entrada,
      el('label', {}, fMedidas.rotulo), fMedidas.entrada,
      el('label', {}, fConclusao.rotulo), fConclusao.entrada);

    const gravar = async () => {
      try {
        msg.className = 'texto-suave';
        msg.textContent = 'Gravando…';
        const salvo = await salvarInvestigacao({
          ID_Surto: inv.ID_Surto, Setor: suspeita.Setor, Microrganismo: suspeita.Microrganismo, Mecanismo: suspeita.Mecanismo || inv.Mecanismo || '',
          DataInicio: suspeita.Inicio, DataFim: suspeita.Fim, PacientesEnvolvidos: String(suspeita.Pacientes),
          Situacao: selSit.value, Hipotese: fHipotese.entrada.value.trim(),
          FonteProvavel: fFonte.entrada.value.trim(), MedidasAdotadas: fMedidas.entrada.value.trim(),
          Conclusao: fConclusao.entrada.value.trim(), Responsavel: fResponsavel.entrada.value.trim()
        });
        app.avisoSurtos = `Investigação ${salvo.ID_Surto} gravada (${salvo.Situacao}).`;
        navegar('surtos');
      } catch (e) { msg.className = 'aviso-erro-texto'; msg.textContent = e.message; }
    };

    /* Anexos: ficam ao lado do banco, na subpasta do surto. */
    const entradaArquivo = el('input', { type: 'file', multiple: '', style: 'display:none' });
    const descricaoArquivo = el('input', { type: 'text', placeholder: 'descrição do documento (opcional)' });
    entradaArquivo.addEventListener('change', async () => {
      const arquivos = [...entradaArquivo.files];
      if (!arquivos.length) return;
      try {
        msg.className = 'texto-suave';
        msg.textContent = 'Anexando…';
        let id = inv.ID_Surto;
        if (!id) {
          const salvo = await salvarInvestigacao({
            Setor: suspeita.Setor, Microrganismo: suspeita.Microrganismo, Mecanismo: suspeita.Mecanismo || '',
            DataInicio: suspeita.Inicio, DataFim: suspeita.Fim,
            PacientesEnvolvidos: String(suspeita.Pacientes), Situacao: selSit.value
          });
          id = salvo.ID_Surto;
        }
        for (const arquivo of arquivos) await anexarDocumento(id, arquivo, descricaoArquivo.value.trim());
        app.avisoSurtos = `${fmtInt(arquivos.length)} documento(s) anexado(s) ao surto ${id}.`;
        navegar('surtos');
      } catch (e) { msg.className = 'aviso-erro-texto'; msg.textContent = e.message; }
    });

    const docs = inv.ID_Surto ? documentos.filter(d => d.ID_Surto === inv.ID_Surto) : [];
    cartao.append(
      el('h3', {}, `Documentos do surto (${fmtInt(docs.length)})`),
      docs.length ? el('ul', { style: 'margin:4px 0 8px 18px' },
        docs.map(d => el('li', {}, `${d.Arquivo}${d.Descricao ? ' — ' + d.Descricao : ''} `,
          el('span', { class: 'texto-suave' }, `(${d.CriadoPor}, ${d.CriadoEm})`))))
        : el('p', { class: 'texto-suave' }, 'Nenhum documento anexado.'),
      el('p', { class: 'texto-suave' }, 'Os arquivos são copiados para a subpasta "surtos/<código>" da pasta de dados.'),
      el('div', { class: 'linha-campos' }, descricaoArquivo,
        el('button', { class: 'botao-secundario', onclick: e => { e.stopPropagation(); entradaArquivo.click(); } }, 'Anexar documentos'),
        entradaArquivo),
      el('div', { class: 'linha-botoes' },
        el('button', { class: 'botao-primario', onclick: e => { e.stopPropagation(); gravar(); } }, 'Salvar investigação')),
      msg);

    detalharNaLinha(tr, cartao);
  }

  if (app.avisoSurtos) {
    conteudo.append(el('div', { class: 'cartao aviso-sucesso' }, app.avisoSurtos));
    app.avisoSurtos = null;
  }
  listar();

  /* Vindo do botão "investigar" do painel, já abre a suspeita escolhida. */
  if (app.surtoParaAbrir) {
    const pedido = app.surtoParaAbrir;
    const mesmoGrupo = i => normalizarTexto(i.suspeita.Setor) === normalizarTexto(pedido.Setor)
      && normalizarTexto(i.suspeita.Microrganismo) === normalizarTexto(pedido.Microrganismo)
      && (pedido.Mecanismo === undefined || normalizarTexto(i.suspeita.Mecanismo || '') === normalizarTexto(pedido.Mecanismo || ''));
    /* O mesmo setor+germe pode ter mais de uma suspeita (clone sensível × resistente,
       períodos diferentes): a data de início desempata. */
    const alvo = itens.find(i => mesmoGrupo(i) && (!pedido.Inicio || String(i.suspeita.Inicio) === String(pedido.Inicio)))
      || itens.find(mesmoGrupo);
    app.surtoParaAbrir = null;
    if (alvo) {
      const linhas = [...area.querySelectorAll('tbody tr')];
      const indice = itens.filter(i => !selSituacao.value).indexOf(alvo);
      if (linhas[indice]) linhas[indice].click();
    }
  }
}
