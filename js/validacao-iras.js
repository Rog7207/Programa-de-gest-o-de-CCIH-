/* Segunda análise de IRAS no celular (pedido de 09/12/2026).
   A validação exigia alternar a tela do aplicativo e a do Tasy. O aplicativo gera um miniapp
   com TODAS as suspeitas em investigação — dados do caso, análise da IA, evoluções médicas em
   torno da data da infecção, culturas com antibiograma, antibióticos, cirurgias, anotação da
   pós-alta — CIFRADO com senha (AES-GCM, chave PBKDF2, o mesmo esquema da visita à UTI). As
   decisões voltam por e-mail num arquivo TAMBÉM cifrado com a mesma senha; o aplicativo decifra
   e aplica com as mesmas regras da segunda análise da aba Infecções (aplicarDecisaoValidacao).
   Montagem e aplicação são puras (Node e navegador); a cifra usa WebCrypto. */

const VALIDACAO_IRAS_ARQUIVO = 'validacao-iras-cifrada.html';
const VALIDACAO_IRAS_TIPO = 'validacao_iras';
const VALIDACAO_EVOLUCAO_DIAS_ANTES = 3, VALIDACAO_EVOLUCAO_DIAS_DEPOIS = 3;
const VALIDACAO_TEXTO_MAX = 3000;

const _vSomaDias = (iso, n) => { const d = new Date(String(iso).slice(0, 10) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const _vData = v => String(v || '').slice(0, 10);
const _vAparar = (t, max) => { const s = String(t || ''); return s.length > max ? s.slice(0, max) + ' […]' : s; };

/* Antibiograma em uma linha: "R: meropenem, cefepima · I: … · S: amicacina". */
function antibiogramaEmLinha(itens) {
  const por = { R: [], I: [], S: [] };
  for (const s of itens || []) if (por[s.Resultado]) por[s.Resultado].push(s.Antibiotico);
  return ['R', 'I', 'S'].filter(k => por[k].length).map(k => `${k}: ${por[k].join(', ')}`).join(' · ');
}

/* Resumo da análise da IA guardada em ia/<ID>.json (só o que a tela da validação mostra). */
function resumoAnaliseIA(rel) {
  if (!rel || !rel.decisao) return null;
  return {
    decisao: rel.decisao.decisao || '', motivo: rel.decisao.motivo || '', ficha: rel.rotuloFicha || rel.ficha || '',
    em: rel.em || '', culturaSugerida: rel.decisao.cultura || '',
    caminho: (rel.caminho || []).map(c => ({ pergunta: c.pergunta, resposta: c.resposta, fonte: c.fonte, evidencia: _vAparar(c.evidencia, 400) })),
    passos: rel.caminho ? [] : (rel.decisao.passos || []).slice(0, 20)
  };
}

/* bancos: { iras, culturas, pacientes, cirurgias, antibioticos, evolucoes }; analises: Map(ID_IRAS → relatório
   da IA); historico: evoluções do evolucoes_historico (opcional); vocab: { topografias }. */
function montarDadosValidacao(bancos, analises, hoje, opcoes) {
  const op = opcoes || {};
  const pacientes = ((bancos.pacientes || {}).pacientes) || [];
  const internacoes = ((bancos.pacientes || {}).internacoes) || [];
  const culturas = ((bancos.culturas || {}).culturas) || [];
  const sens = new Map();
  for (const s of ((bancos.culturas || {}).sensibilidade) || []) { if (!sens.has(s.ID_Cultura)) sens.set(s.ID_Cultura, []); sens.get(s.ID_Cultura).push(s); }
  const cirurgias = ((bancos.cirurgias || {}).cirurgias) || [];
  const prescricoes = ((bancos.antibioticos || {}).prescricoes) || [];
  const evolucoes = [].concat(((bancos.evolucoes || {}).evolucoes) || [], op.historico || []);
  const idf = typeof identidadePorNome === 'function' ? identidadePorNome(pacientes) : (p => p);
  const nomes = new Map(pacientes.map(p => [normalizarProntuario(p.Prontuario), p.Nome || '']));
  const cursos = typeof cursosDeAntibiotico === 'function' ? cursosDeAntibiotico(prescricoes, hoje) : [];
  const casos = (((bancos.iras || {}).casos) || []).filter(k => normalizarTexto(k.StatusInvestigacao) === 'eminvestigacao');

  const saida = casos.map(k => {
    const pr = normalizarProntuario(k.Prontuario);
    const pessoa = idf(pr);
    const ehDele = v => { const x = normalizarProntuario(v); return !!x && (x === pr || idf(x) === pessoa); };
    const atds = new Set(internacoes.filter(i => ehDele(i.Prontuario)).map(i => normalizarProntuario(i.Atendimento)).filter(Boolean));
    const data = _vData(k.DataDeteccao || k.DataInfeccao);

    /* culturas: as do episódio (±14 dias) + as ligadas ao caso, com antibiograma */
    const doEpisodio = typeof culturasDoEpisodio === 'function' ? culturasDoEpisodio(culturas, k, { identidadeDe: idf }) : [];
    const ligadas = typeof culturasLigadasAoCaso === 'function' ? culturasLigadasAoCaso(culturas, k) : [];
    const idsLigadas = new Set(ligadas.map(c => c.ID_Cultura));
    const todas = new Map();
    [...ligadas, ...doEpisodio].forEach(c => todas.set(c.ID_Cultura, c));
    const listaCulturas = [...todas.values()].sort((a, b) => String(a.DataColeta).localeCompare(String(b.DataColeta))).map(c => ({
      id: c.ID_Cultura, data: _vData(c.DataColeta), material: c.Material || '', germe: c.Microrganismo || '',
      mecanismo: c.MecanismoResistencia || '', classificacao: c.AvaliacaoCCIH || '', antibiograma: antibiogramaEmLinha(sens.get(c.ID_Cultura)),
      ligada: idsLigadas.has(c.ID_Cultura) }));

    /* cirurgias anteriores (todas, marcando a janela de 30/90 dias) */
    const cirs = typeof cirurgiasDoEpisodio === 'function' ? cirurgiasDoEpisodio(cirurgias, k, { identidadeDe: idf, semLimite: true }) : [];
    const cirurgiaDoCaso = cirurgias.find(c => (k.ID_CirurgiaAssociada && String(c.ID_Cirurgia) === String(k.ID_CirurgiaAssociada)) || (k.ID_IRAS && c.ID_IRAS === k.ID_IRAS));

    /* evoluções médicas em torno da data da infecção */
    const de = data ? _vSomaDias(data, -VALIDACAO_EVOLUCAO_DIAS_ANTES) : '', ate = data ? _vSomaDias(data, VALIDACAO_EVOLUCAO_DIAS_DEPOIS) : '';
    const vistas = new Set();
    const evos = evolucoes.filter(e => String(e.Categoria || '').trim() === 'E' && (ehDele(e.Prontuario) || atds.has(normalizarProntuario(e.Atendimento)))
      && (!de || (_vData(e.DataEvolucao) >= de && _vData(e.DataEvolucao) <= ate)))
      .filter(e => { const c = normalizarProntuario(e.Atendimento) + '|' + String(e.DataEvolucao).slice(0, 16) + '|' + normalizarTexto(e.Texto).slice(0, 200); if (vistas.has(c)) return false; vistas.add(c); return true; })
      .sort((a, b) => String(b.DataEvolucao).localeCompare(String(a.DataEvolucao)))
      .slice(0, 10)
      .map(e => ({ data: String(e.DataEvolucao || '').slice(0, 16), autor: e.Autor || '', setor: e.Setor || '', sinais: e.SinaisInfeccao || '', texto: _vAparar(e.Texto, VALIDACAO_TEXTO_MAX) }));

    /* antibióticos em torno da data (7 dias antes até 7 depois) */
    const atbs = data ? cursos.filter(c => ehDele(c.Prontuario) && String(c.fim) >= _vSomaDias(data, -7) && String(c.inicio) <= _vSomaDias(data, 7))
      .map(c => ({ atb: c.Antibiotico, inicio: c.inicio, fim: c.fim, dias: c.dias })) : [];

    return {
      id: k.ID_IRAS, prontuario: pr, nome: nomes.get(pr) || '', setor: k.Setor || '', data: _vData(k.DataInfeccao), deteccao: _vData(k.DataDeteccao),
      topografia: k.Topografia || '', dispositivo: k.DispositivoAssociado || '', criterio: k.CriterioDiagnostico || '',
      criadoPor: k.CriadoPor || '', criadoEm: String(k.CriadoEm || '').slice(0, 10), agente: k.Microrganismo || '', culturaAgente: k.ID_CulturaAgente || '',
      cirurgiaAtual: k.ID_CirurgiaAssociada || (cirurgiaDoCaso ? cirurgiaDoCaso.ID_Cirurgia : ''),
      observacoes: _vAparar(k.Observacoes, VALIDACAO_TEXTO_MAX), posAlta: _vAparar(cirurgiaDoCaso ? cirurgiaDoCaso.ObservacoesVigilancia : '', VALIDACAO_TEXTO_MAX),
      ia: resumoAnaliseIA(analises && analises.get ? analises.get(k.ID_IRAS) : null),
      culturas: listaCulturas,
      cirurgias: cirs.map(x => ({ id: x.cirurgia.ID_Cirurgia, data: _vData(x.cirurgia.DataCirurgia), procedimento: String(x.cirurgia.Procedimento || '').slice(0, 80), dias: x.dias, implante: !!x.implante, naJanela: !!x.naJanela })),
      evolucoes: evos, antibioticos: atbs
    };
  }).sort((a, b) => String(a.data).localeCompare(String(b.data)));
  return {
    geradoEm: op.geradoEm || '', topografias: (op.vocab && op.vocab.topografias) || [],
    classesDescarte: typeof CLASSES_APOS_DESCARTE !== 'undefined' ? CLASSES_APOS_DESCARTE : ['Colonização', 'Presente na admissão', 'Contaminação', 'Repetição'],
    semCultura: typeof SEM_CULTURA_VALIDA !== 'undefined' ? SEM_CULTURA_VALIDA : 'Sem cultura positiva válida',
    casos: saida
  };
}

/* ---- Aplicação de UMA decisão vinda do celular ----
   d: { id, status: 'confirmado'|'descartado', topografia, dispositivo, data, agente: { tipo: 'cultura'|'sem'|'outro', cultura, texto },
        cirurgia, observacao, culturasDescarte: { ID_Cultura: classe }, validador, decididoEm }
   b: { casos, culturas, cirurgias } (arrays, mutados). Mesmas regras da segunda análise da aba Infecções.
   Caso que já não está em investigação (decidido no aplicativo nesse meio-tempo) não é tocado. */
function aplicarDecisaoValidacao(b, d, ctx) {
  const c = ctx || {};
  const alvo = (b.casos || []).find(k => k.ID_IRAS === d.id);
  if (!alvo) return { ok: false, motivo: 'caso não encontrado' };
  if (normalizarTexto(alvo.StatusInvestigacao) !== 'eminvestigacao') return { ok: false, motivo: `já está "${alvo.StatusInvestigacao}" no aplicativo` };
  if (d.status !== 'confirmado' && d.status !== 'descartado') return { ok: false, motivo: 'decisão inválida' };
  const quem = String(d.validador || c.usuario || '').trim();
  const quando = c.agora || '';
  const ehIsc = t => typeof grupoTopografia === 'function' && grupoTopografia(t) === 'isc';
  const r = { ok: true, mudouCulturas: false, mudouCirurgias: false };

  if (d.topografia) alvo.Topografia = d.topografia;
  if (d.dispositivo !== undefined) alvo.DispositivoAssociado = d.dispositivo;
  const ag = d.agente || {};
  if (ag.tipo === 'sem') { alvo.Microrganismo = typeof SEM_CULTURA_VALIDA !== 'undefined' ? SEM_CULTURA_VALIDA : 'Sem cultura positiva válida'; alvo.ID_CulturaAgente = ''; }
  else if (ag.tipo === 'outro') { alvo.Microrganismo = String(ag.texto || '').trim(); alvo.ID_CulturaAgente = ''; }
  else if (ag.tipo === 'cultura' && ag.cultura) {
    const cul = (b.culturas || []).find(x => x.ID_Cultura === ag.cultura);
    if (cul) { alvo.Microrganismo = cul.Microrganismo; alvo.ID_CulturaAgente = ag.cultura; }
  }
  if (!String(alvo.AgenteOriginal || '').trim() && String(alvo.Microrganismo || '').trim()) alvo.AgenteOriginal = alvo.Microrganismo;
  const dataOriginal = _vData(alvo.DataDeteccao || alvo.DataInfeccao);
  const dataNova = _vData(d.data);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dataNova) && dataNova !== dataOriginal) {
    alvo.Observacoes = acrescentarObservacao(alvo.Observacoes, 'Data', `data alterada na segunda análise: ${dataOriginal || '—'} → ${dataNova}`, quem, quando);
    if (ehIsc(alvo.Topografia)) alvo.DataDeteccao = dataNova;
    alvo.DataInfeccao = dataNova;
  }
  alvo.Observacoes = acrescentarObservacao(alvo.Observacoes, 'Segunda análise (celular)', String(d.observacao || '').trim(), quem, quando);
  alvo.StatusInvestigacao = d.status;
  alvo.ConfirmadoPor = quem;
  alvo.ConfirmadoEm = _vData(d.decididoEm) || c.hoje || '';

  if (d.status === 'confirmado') {
    if (ehIsc(alvo.Topografia) && typeof vincularCirurgiaIsc === 'function') {
      const v = vincularCirurgiaIsc(b.cirurgias || [], alvo, d.cirurgia || '', { usuario: quem, agora: quando });
      if (v.vinculada || v.desvinculadas) r.mudouCirurgias = true;
      if (d.cirurgia && v.vinculada) alvo.Observacoes = acrescentarObservacao(alvo.Observacoes, 'Cirurgia',
        `ISC associada à cirurgia ${v.vinculada.DataCirurgia} · ${v.vinculada.Procedimento} (${d.cirurgia})`, quem, quando);
    }
    /* a cultura que definiu a infecção aponta para o caso (e só ela) */
    for (const cul of b.culturas || []) {
      const deve = cul.ID_Cultura === alvo.ID_CulturaAgente;
      if (deve && cul.ID_IRAS !== alvo.ID_IRAS) { cul.ID_IRAS = alvo.ID_IRAS; r.mudouCulturas = true; }
      else if (!deve && cul.ID_IRAS === alvo.ID_IRAS) { cul.ID_IRAS = ''; r.mudouCulturas = true; }
      if (deve && typeof reclassificarCulturaComoAgente === 'function' && reclassificarCulturaComoAgente(cul, alvo, { usuario: quem })) r.mudouCulturas = true;
    }
    const cir = (b.cirurgias || []).find(x => x.ID_IRAS === alvo.ID_IRAS);
    if (cir) { cir.StatusVigilancia = 'infecção confirmada'; cir.ValidadoPor = quem; cir.ValidadoEm = alvo.ConfirmadoEm; r.mudouCirurgias = true; }
  } else {
    if (typeof reclassificarCulturasDoDescarte === 'function' && reclassificarCulturasDoDescarte(b.culturas || [], alvo.ID_IRAS, d.culturasDescarte || {}, quem, quando)) r.mudouCulturas = true;
    for (const cir of (b.cirurgias || []).filter(x => x.ID_IRAS === alvo.ID_IRAS)) {
      if (normalizarTexto(cir.StatusVigilancia) === 'eminvestigacao' || cir.ISC === 'S') cir.StatusVigilancia = 'sem infecção';
      cir.ISC = ''; cir.TipoISC = '';
      r.mudouCirurgias = true;
    }
  }
  return r;
}

/* ---- Cifra (WebCrypto; mesmo esquema de criptografarDados, avaliacao.js) ---- */
const _vSubtle = () => (typeof crypto !== 'undefined' && crypto.subtle) ? crypto.subtle : require('crypto').webcrypto.subtle;
const _vB64 = u8 => typeof Buffer !== 'undefined' ? Buffer.from(u8).toString('base64') : (() => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); })();
const _vDeB64 = s => typeof Buffer !== 'undefined' ? new Uint8Array(Buffer.from(String(s), 'base64')) : Uint8Array.from(atob(String(s)), ch => ch.charCodeAt(0));
async function _vChave(senha, sal, uso) {
  const material = await _vSubtle().importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey']);
  return _vSubtle().deriveKey({ name: 'PBKDF2', salt: sal, iterations: 150000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, [uso]);
}
async function cifrarValidacao(objeto, senha) {
  const gr = n => { const b = new Uint8Array(n); (typeof crypto !== 'undefined' && crypto.getRandomValues ? crypto : require('crypto').webcrypto).getRandomValues(b); return b; };
  const sal = gr(16), iv = gr(12);
  const chave = await _vChave(senha, sal, 'encrypt');
  const dados = new Uint8Array(await _vSubtle().encrypt({ name: 'AES-GCM', iv }, chave, new TextEncoder().encode(JSON.stringify(objeto))));
  return { sal: _vB64(sal), iv: _vB64(iv), dados: _vB64(dados) };
}
async function decifrarValidacao(envelope, senha) {
  const e = typeof envelope === 'string' ? JSON.parse(envelope) : envelope;
  if (!e || !e.sal || !e.iv || !e.dados) throw new Error('O arquivo não é um envelope cifrado do miniapp de validação.');
  const chave = await _vChave(senha, _vDeB64(e.sal), 'decrypt');
  let aberto;
  try { aberto = await _vSubtle().decrypt({ name: 'AES-GCM', iv: _vDeB64(e.iv) }, chave, _vDeB64(e.dados)); }
  catch (x) { throw new Error('Senha errada ou arquivo corrompido.'); }
  const obj = JSON.parse(new TextDecoder().decode(aberto));
  if (obj.tipo !== VALIDACAO_IRAS_TIPO || !Array.isArray(obj.decisoes)) throw new Error('O arquivo não traz decisões de validação de IRAS.');
  return obj;
}

/* Página do miniapp: modelo (miniapps/fonte/validacao-iras.html) + e-mail da CCIH + bloco cifrado. */
function gerarHTMLValidacao(cifrado, meta, instalacao) {
  const modelo = typeof MINIAPPS_MODELOS === 'object' ? MINIAPPS_MODELOS['validacao-iras.html'] : null;
  if (typeof modelo !== 'string') throw new Error('modelo do miniapp de validação não carregado — rode node scripts/montar-miniapps.js');
  let html = modelo;
  /* só o e-mail: as decisões voltam por e-mail, cifradas (nada de envio direto à nuvem) */
  if (instalacao && instalacao.EMAIL_DESTINO && typeof injetarInstalacao === 'function') html = injetarInstalacao(html, { EMAIL_DESTINO: instalacao.EMAIL_DESTINO });
  const json = o => JSON.stringify(o).replace(/<\//g, '<\\/');
  if (!html.includes('<!--LISTA-CIFRADA-->')) throw new Error('modelo do miniapp sem o marcador <!--LISTA-CIFRADA-->');
  return html.replace('<!--LISTA-CIFRADA-->', () => `<script>var CIFRADO = ${json(cifrado)}; var META = ${json(meta)};</script>`);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { VALIDACAO_IRAS_ARQUIVO, VALIDACAO_IRAS_TIPO, antibiogramaEmLinha, resumoAnaliseIA, montarDadosValidacao,
    aplicarDecisaoValidacao, cifrarValidacao, decifrarValidacao, gerarHTMLValidacao };
}

/* Abre o arquivo de decisões que voltou do celular e aplica (aba Infecções e aba Importar, 11/12/2026).
   Devolve o nó com o resultado ou o erro. */
async function telaResultadoValidacao(texto, senha) {
  let pacote;
  try { pacote = await decifrarValidacao(texto, senha); }
  catch (e) { return el('p', { class: 'aviso-erro-texto' }, /JSON|Unexpected/.test(e.message) ? 'O arquivo não é o JSON exportado pelo miniapp de validação.' : e.message); }
  const relatorio = [];
  try {
    await comTrava(['iras', 'culturas', 'cirurgias'], async () => {
      const [bi, bc, bx] = await Promise.all([lerBanco('iras'), lerBanco('culturas'), lerBanco('cirurgias').catch(() => ({ cirurgias: [] }))]);
      const b = { casos: bi.casos || [], culturas: bc.culturas || [], cirurgias: bx.cirurgias || [] };
      let mudouC = false, mudouX = false, aplicadas = 0;
      for (const d of pacote.decisoes) {
        const r = aplicarDecisaoValidacao(b, { ...d, validador: d.validador || pacote.validador }, { usuario: app.usuario, agora: agoraCurto(), hoje: hojeISO() });
        relatorio.push({ id: d.id, status: d.status, r });
        if (r.ok) { aplicadas++; mudouC = mudouC || r.mudouCulturas; mudouX = mudouX || r.mudouCirurgias; }
      }
      if (aplicadas) await gravarBanco('iras', bi);
      if (mudouC) await gravarBanco('culturas', bc);
      if (mudouX) await gravarBanco('cirurgias', bx);
    });
  } catch (e) { return el('p', { class: 'aviso-erro-texto' }, 'Não foi possível gravar: ' + e.message); }
  for (const x of relatorio) if (x.r.ok && typeof atualizarCorpusDecisao === 'function') await atualizarCorpusDecisao(x.id, x.status).catch(() => {});
  const ok = relatorio.filter(x => x.r.ok), nao = relatorio.filter(x => !x.r.ok);
  return el('div', { class: 'texto-suave' }, ...[
    el('p', {}, `${fmtInt(ok.length)} decisão(ões) aplicada(s) — segunda assinatura de ${pacote.validador || '?'}.`),
    nao.length ? el('ul', {}, nao.map(x => el('li', {}, `${x.id}: não aplicada (${x.r.motivo})`))) : null,
    el('button', { class: 'botao-secundario', onclick: () => navegar('iras', { historico: 'substituir' }) }, 'Abrir a aba Infecções')].filter(Boolean));
}
/* É o envelope cifrado do miniapp de validação? ({sal, iv, dados} em JSON) */
function pareceEnvelopeValidacao(texto) {
  try { const e = JSON.parse(texto); return !!(e && e.sal && e.iv && e.dados && !e.arquivo && !e.parte); } catch (x) { return false; }
}

/* ---- Tela (aba Infecções): gerar o miniapp e importar as decisões ---- */
function cartaoValidacaoCelular() {
  if (typeof document === 'undefined') return null;
  const senha = el('input', { type: 'password', placeholder: 'senha da lista (mín. 6)', autocomplete: 'new-password' });
  const status = el('div', { class: 'texto-suave' });
  const gerar = async modo => {
    status.className = 'aviso-erro-texto';
    if ((senha.value || '').length < 6) { status.textContent = 'Defina uma senha com pelo menos 6 caracteres.'; return; }
    status.className = 'texto-suave'; status.textContent = 'Reunindo as suspeitas, as análises da IA e as evoluções…';
    try {
      const nomes = ['iras', 'culturas', 'pacientes', 'cirurgias', 'antibioticos', 'evolucoes'];
      const lidos = await Promise.all(nomes.map(n => lerBanco(n).catch(() => ({}))));
      const B = {}; nomes.forEach((n, i) => { B[n] = lidos[i] || {}; });
      const historico = ((await lerBanco('evolucoes_historico').catch(() => ({}))).evolucoes) || [];
      const emInvestigacao = ((B.iras.casos) || []).filter(k => normalizarTexto(k.StatusInvestigacao) === 'eminvestigacao');
      if (!emInvestigacao.length) { status.textContent = 'Nenhuma suspeita em investigação — nada a gerar.'; return; }
      const analises = new Map();
      if (typeof analiseIAGuardada === 'function') for (const k of emInvestigacao) { const rel = await analiseIAGuardada(k.ID_IRAS); if (rel) analises.set(k.ID_IRAS, rel); }
      const geradoEm = new Date().toISOString();
      const conteudo = montarDadosValidacao(B, analises, hojeISO(), { historico, vocab: config.vocabulario, geradoEm });
      const cifrado = await cifrarValidacao(conteudo, senha.value);
      const cfgSync = typeof sincronizacaoGoogle !== 'undefined' ? await sincronizacaoGoogle.config() : {};
      const html = gerarHTMLValidacao(cifrado, { geradoEm, total: conteudo.casos.length }, typeof instalacaoParaMiniapps === 'function' ? instalacaoParaMiniapps(cfgSync) : {});
      const resumo = `${conteudo.casos.length} suspeita(s), ${analises.size} com análise da IA`;
      if (modo === 'baixar') {
        const a = el('a', { href: URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })), download: VALIDACAO_IRAS_ARQUIVO.replace('.html', `-${hojeISO()}.html`) });
        document.body.appendChild(a); a.click(); a.remove();
        status.textContent = `Arquivo gerado: ${resumo}, cifrado. Envie ao celular e informe a senha por outro canal.`;
        return;
      }
      if (typeof publicacaoWeb !== 'undefined' && publicacaoWeb.configurada()) {
        const r = await publicacaoWeb.publicar(VALIDACAO_IRAS_ARQUIVO, html, `CCIH: segunda análise de IRAS ${hojeISO()} (${conteudo.casos.length} suspeitas, cifrado)`);
        status.replaceChildren(`Publicado: ${resumo}, cifrado. Abre em `, el('a', { href: r.url, target: '_blank' }, r.url), ' — senha por outro canal.');
        return;
      }
      if (!publicacao.handle) await publicacao.restaurar();
      if (!publicacao.handle) await publicacao.escolher();
      await publicacao.gravar(VALIDACAO_IRAS_ARQUIVO, html);
      status.textContent = `Publicado: ${resumo}, em "${publicacao.handle.name}/${VALIDACAO_IRAS_ARQUIVO}" (cifrado).`;
    } catch (e) { if (!e || e.name !== 'AbortError') { status.className = 'aviso-erro-texto'; status.textContent = 'Erro ao gerar: ' + e.message; } }
  };

  /* importar o arquivo cifrado que voltou por e-mail */
  /* sem filtro de tipo: o celular às vezes salva como .txt ou sem extensão */
  const arquivo = el('input', { type: 'file' });
  const senhaImp = el('input', { type: 'password', placeholder: 'senha da lista', autocomplete: 'off' });
  const resultado = el('div', {});
  const importar = async () => {
    resultado.className = 'aviso-erro-texto';
    const f = arquivo.files && arquivo.files[0];
    if (!f) { resultado.textContent = 'Escolha o arquivo que veio por e-mail.'; return; }
    resultado.className = 'texto-suave'; resultado.textContent = 'Abrindo o arquivo…';
    resultado.replaceChildren(await telaResultadoValidacao(await f.text(), senhaImp.value));
  };

  return el('details', { class: 'cartao' },
    el('summary', {}, el('strong', {}, '📱 Segunda análise no celular')),
    el('p', { class: 'texto-suave' }, 'Gera um miniapp com todas as suspeitas em investigação — dados do caso, análise da IA, evoluções médicas, culturas com antibiograma, antibióticos, cirurgias e anotação da pós-alta — cifrado com senha. '
      + 'As decisões voltam por e-mail num arquivo também cifrado, que se importa aqui. Informe a senha por outro canal; a lista se bloqueia sozinha depois de 7 dias.'),
    el('div', { class: 'linha-campos' }, senha,
      el('button', { class: 'botao-primario', onclick: () => gerar('publicar') }, 'Gerar e publicar'),
      el('button', { class: 'botao-secundario', onclick: () => gerar('baixar') }, 'Só baixar o arquivo')),
    status,
    el('h3', {}, 'Importar as decisões do celular'),
    el('div', { class: 'linha-campos' }, arquivo, senhaImp, el('button', { class: 'botao-primario', onclick: importar }, 'Importar')),
    resultado);
}
if (typeof module !== 'undefined' && module.exports) module.exports.cartaoValidacaoCelular = cartaoValidacaoCelular;
