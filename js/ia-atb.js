/* ---- Análise de antibiótico pela IA local (03/12/2026) ----
   Botão "Analisar com IA" no cartão do curso, na fila de avaliação da aba Antibióticos. Roda o
   FLUXOGRAMA do protocolo (js/fluxo-atb.js): o banco responde o que é dado; o modelo local
   recebe uma pergunta curta por vez sobre a janela de evoluções (D(início−3) até hoje).
   Só no MODO SERVIDOR (o modelo roda no computador do servidor; nada sai da rede). A análise
   fica em ia/atb-<chave do curso>.json na pasta do servidor e reaparece ao reabrir o curso.
   É SUGESTÃO — quem decide é o infectologista. */

const IA_ATB = { diasJanelaAntes: 3, caracteresJanela: 30000 };

function _chaveCursoIA(curso) {
  return ('atb-' + normalizarProntuario(curso.Prontuario) + '-' + normalizarTexto(curso.Antibiotico) + '-' + String(curso.inicio)).replace(/[^a-z0-9-]/gi, '_');
}

/* Análise guardada de um curso (07/12/2026). A chave leva o prontuário e o início do curso; quando o
   prontuário da prescrição muda (o 2365 gravava o nº do ATENDIMENTO como prontuário até 06/12; a
   unificação e o reparo do código de pessoa trocam o número) ou o início anda, a análise continua
   em ia/ mas a chave não a acha mais. Então, se a chave exata falhar, procura o mesmo antibiótico,
   com início dentro do curso, guardado sob o prontuário OU o atendimento das prescrições do curso. */
let _listaIA = null, _listaIAEm = 0, _codigosPorAtd = null;
async function _arquivosIA() {
  if (_listaIA && Date.now() - _listaIAEm < 60000) return _listaIA;
  const nomes = [];
  try { const dir = await pasta.handle.getDirectoryHandle('ia'); for await (const [n, h] of dir.entries()) if (h.kind === 'file' && /^atb-/.test(n)) nomes.push(n); } catch (e) { /* sem pasta ia */ }
  _listaIA = nomes; _listaIAEm = Date.now();
  return nomes;
}
async function analiseIAGuardadaCurso(curso) {
  const exata = await analiseIAGuardada(_chaveCursoIA(curso));
  if (exata) return exata;
  const limpa = s => String(s).replace(/[^a-z0-9-]/gi, '_');
  const quem = new Set([curso.Prontuario, curso.Atendimento, (curso.ultima || {}).Atendimento, (curso.ultima || {}).Prontuario]
    .map(v => limpa(normalizarProntuario(v || ''))).filter(Boolean));
  /* o 2536 deixou prontuários que eram CÓDIGO DE PESSOA (reparados em 06/12): o código do
     atendimento do curso também vale */
  try {
    if (!_codigosPorAtd) { _codigosPorAtd = new Map(); for (const p of ((await lerBanco('denominadores')).passagem_setor || [])) { const a = normalizarProntuario(p.Atendimento), c = normalizarProntuario(p.CodigoPessoa); if (a && c) { if (!_codigosPorAtd.has(a)) _codigosPorAtd.set(a, new Set()); _codigosPorAtd.get(a).add(c); } } }
    for (const a of [curso.Atendimento, (curso.ultima || {}).Atendimento]) for (const c of (_codigosPorAtd.get(normalizarProntuario(a || '')) || [])) quem.add(limpa(c));
  } catch (e) { /* sem passagens */ }
  const droga = limpa(normalizarTexto(curso.Antibiotico));
  const fim = String(curso.fim || curso.inicio);
  for (const n of await _arquivosIA()) {
    const m = /^atb-(.+)-([^-]+)-(\d{4}-\d{2}-\d{2})\.json$/.exec(n);
    if (!m || m[2] !== droga || !quem.has(m[1]) || m[3] < String(curso.inicio) || m[3] > fim) continue;
    const rel = await analiseIAGuardada(n.replace(/\.json$/, ''));
    if (rel) return rel;
  }
  return null;
}

/* Fatos do curso para o fluxograma — a mesma receita de scripts/revisar-atb.js. */
function fatosDoCursoIA(bancos, curso, internacao, todosCursos, hoje, dossie) {
  const pront = normalizarProntuario(curso.Prontuario);
  const adm = String(internacao.DataInternacao).slice(0, 10);
  const diaDe = data => Math.round((Date.parse(String(data).slice(0, 10)) - Date.parse(adm)) / 864e5) + 1;
  const diaInicio = diaDe(curso.inicio);
  const ehUTI = ehSetorDeUTI(curso.Setor || internacao.SetorAtual);
  const origem = diaInicio >= 3 ? 'hospitalar' : 'comunitária';
  const sens = indiceSensibilidade(bancos);
  const soma = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const culturas = (((bancos.culturas || {}).culturas) || [])
    .filter(x => normalizarProntuario(x.Prontuario) === pront && String(x.Microrganismo || '').trim()
      && String(x.DataColeta).slice(0, 10) >= soma(curso.inicio, -3) && String(x.DataColeta).slice(0, 10) <= hoje
      && !['Negativa', 'Água', 'Leite', 'Não é cultura'].includes(String(x.AvaliacaoCCIH || '').trim()))
    .map(x => ({ germe: x.Microrganismo, material: x.Material, data: String(x.DataColeta).slice(0, 10), dia: diaDe(x.DataColeta), mecanismo: String(x.MecanismoResistencia || ''),
      antibiograma: antibiogramaDaCultura(x, sens.get(x.ID_Cultura) || []) }));
  /* concomitantes = outros antibióticos ATIVOS hoje */
  const concomitantes = (todosCursos || []).filter(o => o !== curso && normalizarProntuario(o.Prontuario) === pront && o.inicio <= hoje && o.fim >= hoje
    && !(normalizarTexto(o.Antibiotico) === normalizarTexto(curso.Antibiotico) && o.inicio === curso.inicio)).map(o => o.Antibiotico);
  const ctx = contextoLocalDoPaciente(bancos, pront, curso.inicio) || {};
  const cad = (((bancos.pacientes || {}).pacientes) || []).find(x => normalizarProntuario(x.Prontuario) === pront) || {};
  const cirRec = (((bancos.cirurgias || {}).cirurgias) || []).filter(x => normalizarProntuario(x.Prontuario) === pront && String(x.DataCirurgia).slice(0, 10) >= soma(curso.inicio, -90) && String(x.DataCirurgia).slice(0, 10) <= curso.inicio)
    .map(x => `${x.ProcedimentoNHSN || x.Procedimento} em ${String(x.DataCirurgia).slice(0, 10).split('-').reverse().join('/')}`);
  const irasPer = (((bancos.iras || {}).casos) || []).filter(x => normalizarProntuario(x.Prontuario) === pront && String(x.StatusInvestigacao) !== 'descartado'
    && String(x.DataInfeccao).slice(0, 10) >= soma(curso.inicio, -7) && String(x.DataInfeccao).slice(0, 10) <= hoje).map(x => `${x.ID_IRAS} (${x.Topografia}, ${x.StatusInvestigacao})`);
  const droga = drogaCanonicaATB(curso.Antibiotico);
  /* faixa etária pelas evoluções e pelo setor (criterios-anvisa.js): criança/neonato não usa protocolo de adulto */
  const fe = typeof faixaEtaria === 'function' && dossie ? faixaEtaria((dossie.evolucoes || []).map(e => e.texto), [(dossie.setores || []).map(x => x.setor).join(' | '), dossie.setorAtual, internacao.SetorAtual].filter(Boolean)) : { faixa: 'adulto' };
  const cirNoInicio = (((bancos.cirurgias || {}).cirurgias) || []).filter(x => normalizarProntuario(x.Prontuario) === pront && String(x.DataCirurgia).slice(0, 10) >= soma(curso.inicio, -1) && String(x.DataCirurgia).slice(0, 10) <= soma(curso.inicio, 1))
    .map(x => `${x.ProcedimentoNHSN || x.Procedimento} em ${String(x.DataCirurgia).slice(0, 10).split('-').reverse().join('/')}`).join('; ');
  const diaHoje = diaDe(hoje);
  const febre24h = dossie ? (dossie.vitais || []).some(v => v.dia >= diaHoje - 1 && v.alterados.some(a => /febre|Tax (3[89]|4\d)/i.test(a))) : null;
  return { faixa: fe.faixa, faixaFonte: [fe.idade, fe.fonte].filter(Boolean).join(' · '), antibiotico: curso.Antibiotico,
    cirurgiaNoInicio: cirNoInicio, febre24h, gruposAdmissao: dossie ? (((dossie.infeccaoAdmissao || {}).grupos) || []) : [],
    sitiosCulturas: [...new Set(culturas.map(c => grupoSindrome(sindromeDoMaterial(c.material, ''))).filter(Boolean))], dias: curso.dias, inicio: curso.inicio, diaInicio, origem, ehUTI, setor: curso.Setor || internacao.SetorAtual,
    ivSoAtual: SO_IV_ATB.has(droga), ajusteRenal: Boolean(AJUSTE_RENAL[droga]), culturas, concomitantes: [...new Set(concomitantes)],
    atb90: (ctx.atb90 || []).filter(x => normalizarTexto(x) !== normalizarTexto(curso.Antibiotico)), mdr: (ctx.mdr || []).slice(0, 3).map(m => ({ germe: m.germe, mecanismo: m.mecanismo, data: m.data })),
    internacao90: !!ctx.internacao90, sexo: String(cad.Sexo || '').trim(), cirurgiaRecente: cirRec.join('; '), irasAberta: irasPer.join('; ') };
}

async function analisarAntibioticoComIA(curso, progresso, opcoes) {
  const avisar = progresso || (() => {});
  const op = opcoes || {};
  const t0 = Date.now();
  avisar('Conferindo o modelo local…');
  const est = await (await fetch('/api/ia/estado')).json();
  if (!est.disponivel) throw new Error('O modelo local (Ollama) não está ligado no computador do servidor.');
  if (!(est.modelos || []).includes(IA_IRAS.modelo)) throw new Error(`O modelo ${IA_IRAS.modelo} não está instalado no servidor.`);
  const hoje = hojeISO();
  const pac = await lerBanco('pacientes');
  const achada = internacaoNaColeta(curso.Prontuario, curso.inicio, pac.internacoes || []);
  if (!achada || achada.situacao !== 'internado') throw new Error('Não achei a internação em que este antibiótico começou.');
  avisar('Montando os fatos do curso…');
  const bancos = await _bancosParaIA(achada.internacao.Atendimento);
  const todosCursos = cursosDeAntibiotico((((bancos.antibioticos || {}).prescricoes) || []).filter(p => normalizarProntuario(p.Prontuario) === normalizarProntuario(curso.Prontuario)), hoje);
  const d = montarDossieInternacao(bancos, achada.internacao.Atendimento, { hoje, janelaEvolucoesDias: Math.min(21, (curso.dias || 1) + IA_ATB.diasJanelaAntes) });
  if (!d) throw new Error('Não foi possível montar o dossiê desta internação.');
  const fatos = fatosDoCursoIA(bancos, curso, achada.internacao, todosCursos, hoje, d);
  const cego = cegarDossie(d);
  cego.cursos = (cego.cursos || []).map(x => ({ ...x, parecer: '' }));
  const diaHoje = Math.round((Date.parse(hoje) - Date.parse(String(achada.internacao.DataInternacao).slice(0, 10))) / 864e5) + 1;
  const cab = `## Antibiótico em análise\n- ${fatos.antibiotico}: início em ${fatos.inicio} (D${fatos.diaInicio}), ${fatos.dias} dia(s) de terapia\n- Outros antibióticos no período: ${fatos.concomitantes.join(', ') || 'nenhum'}\n- Culturas positivas do episódio: ${fatos.culturas.map(x => `${x.germe} em ${x.material} (D${x.dia})`).join('; ') || 'nenhuma'}\n`;
  const janela = cab + '\n' + textoDaJanelaATB(cego.evolucoes, d.vitais, fatos.diaInicio - IA_ATB.diasJanelaAntes, diaHoje, IA_ATB.caracteresJanela);
  fatos.janelaTexto = janela;
  const numCtx = Math.min(32768, Math.max(4096, Math.ceil((janela.length + 2500) / 2.8 / 4096 + 1) * 4096));
  let n = 0, segundos = 0;
  const registro = [];
  const perguntar = async (tipo, texto, opcoesEscolha) => {
    n++;
    const formato = tipo === 'escolha' ? esquemaEscolhaUnica(opcoesEscolha) : ESQUEMA_PERGUNTA_UNICA;
    const textos = [];
    for (let k = 1; k <= IA_IRAS.rodadas; k++) {
      avisar(`Pergunta ${n} ao modelo (voto ${k}): ${texto.slice(0, 80)}…`);
      const r = await fetch('/api/ia/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        model: IA_IRAS.modelo, think: false, format: formato,
        messages: [{ role: 'system', content: SISTEMA_PERGUNTAS }, { role: 'user', content: mensagemComJanela(janela, texto, tipo === 'escolha' ? opcoesEscolha : null) }],
        options: { num_ctx: numCtx,
          temperature: IA_IRAS.temperatura, top_p: 0.8, top_k: 20, num_predict: 400, seed: 3000 + k } }) });
      if (!r.ok) throw new Error((await r.text()).slice(0, 300));
      const j = await r.json();
      segundos += j.segundos || 0;
      textos.push(j.conteudo);
      if (k === 2) { const v = tipo === 'escolha' ? votarEscolhaUnica(textos, opcoesEscolha) : votarPerguntaUnica(textos); if (v.votos[0] === v.votos[1]) break; }
    }
    const votado = tipo === 'escolha' ? votarEscolhaUnica(textos, opcoesEscolha) : votarPerguntaUnica(textos);
    registro.push({ pergunta: texto, textos, resposta: votado.resposta });
    return votado;
  };
  const dec = await executarFluxoATB(fatos, PROTOCOLOS_ATB, perguntar);
  const { janelaTexto, ...fatosGuardados } = fatos;
  const rel = { chave: _chaveCursoIA(curso), antibiotico: curso.Antibiotico, prontuario: curso.Prontuario, inicio: curso.inicio, fatos: { ...fatosGuardados, culturas: fatos.culturas.map(c => ({ ...c, antibiograma: [...c.antibiograma.entries()] })) },
    decisao: dec, modelo: IA_IRAS.modelo, em: new Date().toISOString().slice(0, 16).replace('T', ' '), por: app.usuario, caracteresJanela: janela.length,
    segundos: Math.round((Date.now() - t0) / 100) / 10 };
  if (op.guardar !== false) await _guardarAnaliseIA(rel.chave, rel);
  return rel;
}

function relatorioATBNaTela(rel) {
  const d = rel.decisao;
  const cor = { 'Correto': '#1b5e20', 'Parcialmente correto': '#7a5a00', 'Incorreto': '#8a1c1c', 'A CCIH decide': '#44508a' }[d.avaliacao] || '#333';
  const marca = v => ({ sim: 'sim', nao: 'não', sem_dado: '— sem dado' }[v] || v);
  const votos = v => (v || []).map(x => x === 'presente' ? 'S' : x === 'ausente' ? 'N' : x === 'sem_dado' ? '–' : x).join(' ');
  return el('div', { class: 'cartao', style: `border-left:4px solid ${cor};margin-top:8px` },
    el('h3', { style: `color:${cor};margin:0 0 4px` }, `🤖 ${d.avaliacao} — ${d.recomendacao}${d.possivelIRAS ? ' · ⚠ possível IRAS não notificada' : ''}`),
    el('p', { class: 'texto-suave', style: 'margin:0 0 6px' },
      `Fluxograma do protocolo${rel.fatos && rel.fatos.faixa && rel.fatos.faixa !== 'adulto' ? ' · faixa ' + ((typeof ROTULO_FAIXA !== 'undefined' && ROTULO_FAIXA[rel.fatos.faixa]) || rel.fatos.faixa) : ''}${d.protocoloId ? ' ' + ((PROTOCOLOS_ATB[d.protocoloId] || {}).rotulo || d.protocoloId) + ((PROTOCOLOS_ATB[d.protocoloId] || {}).homologado === false ? ' (a homologar)' : '') : ' — sem protocolo para este caso'} · foco: ${d.rotuloFoco || d.sindrome || '—'} · origem ${d.origem || '—'} · ${d.perguntasIA} pergunta(s) ao modelo ${rel.modelo} · analisado em ${rel.em.split(' ')[0].split('-').reverse().join('/')} ${rel.em.split(' ')[1] || ''} por ${rel.por || '?'} · ${rel.segundos} s`),
    d.esquemaEsperado && d.esquemaEsperado.length ? el('p', { style: 'margin:4px 0' }, el('strong', {}, 'Esquema esperado pelo protocolo: '), d.esquemaEsperado.join(' | ')) : null,
    d.achados.length ? el('ul', { style: 'margin:4px 0' }, d.achados.map(a => el('li', {}, el('strong', {}, `${a.avaliacao} → ${a.recomendacao}: `), a.texto))) : el('p', { style: 'margin:4px 0' }, 'Nenhum achado: a prescrição segue o protocolo e as culturas.'),
    el('table', { class: 'tabela' },
      el('thead', {}, el('tr', {}, ['Pergunta', 'Quem respondeu', 'Resposta', 'Votos', 'Evidência'].map(c => el('th', {}, c)))),
      el('tbody', {}, d.caminho.map(c => el('tr', {},
        el('td', {}, c.pergunta), el('td', { class: 'texto-suave' }, c.fonte === 'ia' ? 'modelo (texto da janela)' : 'banco'),
        el('td', { style: c.resposta === 'sim' ? 'color:#1b5e20' : c.resposta === 'nao' ? 'color:#8a1c1c' : c.resposta === 'sem_dado' ? 'color:#777' : '' }, marca(c.resposta)),
        el('td', { class: 'texto-suave' }, votos(c.votos)),
        el('td', { class: 'texto-suave', style: 'max-width:46ch' }, c.evidencia || ''))))),
    el('p', { class: 'texto-suave', style: 'margin:6px 0 0' },
      'Sugestão da IA local pelo fluxograma do protocolo — a decisão é do infectologista. "Sem dado" quer dizer que as evoluções da janela não trazem a informação.'));
}

/* Área com o botão e o relatório, para o cartão do curso. Só no modo servidor. */
function areaAnaliseATB(curso) {
  if (typeof window === 'undefined' || !window.CCIH_SERVIDOR) {
    const saidaLote = el('div', {});
    analiseIAGuardadaCurso(curso).then(rel => {
      if (rel) { curso._ia = rel; saidaLote.replaceChildren(relatorioATBNaTela(rel)); }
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
      const rel = await analisarAntibioticoComIA(curso, t => { estado.textContent = t; });
      curso._ia = rel;   /* o foco e a origem do fluxograma vão junto quando a avaliação for salva */
      estado.textContent = '';
      saida.replaceChildren(relatorioATBNaTela(rel));
      botao.textContent = '🤖 Analisar de novo';
    } catch (erro) { estado.textContent = ''; saida.replaceChildren(el('p', { class: 'aviso-erro-texto' }, 'Análise não concluída: ' + erro.message)); }
    botao.disabled = false;
  } }, '🤖 Analisar com IA');
  analiseIAGuardadaCurso(curso).then(rel => { if (rel && !saida.childNodes.length) { curso._ia = rel; saida.replaceChildren(relatorioATBNaTela(rel)); botao.textContent = '🤖 Analisar de novo'; } });
  return el('div', { style: 'margin-top:8px' }, el('div', {}, botao, estado), saida);
}
