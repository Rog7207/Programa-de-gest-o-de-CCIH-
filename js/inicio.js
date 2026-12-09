/* "Bom dia, CCIH" — núcleo puro da tela Início (08/12/2026), testável em Node.

   Uma EDIÇÃO é um objeto JSON preparado a cada 48–72 h (notícias das fontes oficiais, um
   artigo curto, uma pergunta rápida) e gravado inteiro em inicio.edicoes.Conteudo. A tela abre
   sozinha no PRIMEIRO acesso do dia de cada pessoa (pelo nome de quem entrou, não pelo
   computador) e nunca interrompe o trabalho: edição nova no meio do dia só aparece quando a
   pessoa abrir o sistema de novo. Decisões do usuário em 08/12/2026.

   Formato da edição:
   { id, data: 'AAAA-MM-DD', proxima: 'AAAA-MM-DD', titulo, subtitulo,
     blocos: [ { tipo, id, ... } ] }
   tipos de bloco:
   - alerta:   chapeu, titulo, texto, itens[], fonte{rotulo,url}
   - artigo:   chapeu, titulo, linhaFina, paragrafos[], quadro{titulo, itens[]}
   - pergunta: pergunta, opcoes[], certa (índice), explicacao
   - tabela:   chapeu, titulo, texto, colunas[], linhas[[]], nota, fonte
   - noticia:  tom ('boa'|'atencao'|'neutra'), chapeu, titulo, numero, numeroLegenda,
               paragrafos[], nota, fonte */

const INICIO_TIPOS_BLOCO = ['alerta', 'artigo', 'pergunta', 'tabela', 'noticia'];
const INICIO_TAMANHO_MAXIMO = 30000;   /* célula do Excel aceita 32.767 caracteres */
const INICIO_REACOES = { aprendi: '💡 Aprendi algo', cafe: '☕ Li com o café', util: '👍 Útil' };

const _dataISO = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const _texto = v => typeof v === 'string' && v.trim().length > 0;

/* Valida a edição antes de gravar. Devolve { ok, erros[] }. */
function validarEdicao(ed) {
  const erros = [];
  if (!ed || typeof ed !== 'object') return { ok: false, erros: ['o arquivo não é uma edição (objeto JSON)'] };
  if (!_texto(ed.id)) erros.push('falta o id da edição');
  if (!_dataISO(ed.data)) erros.push('data da edição ausente ou fora do formato AAAA-MM-DD');
  if (ed.proxima !== undefined && ed.proxima !== '' && !_dataISO(ed.proxima)) erros.push('data da próxima edição fora do formato AAAA-MM-DD');
  if (_dataISO(ed.data) && _dataISO(ed.proxima) && ed.proxima <= ed.data) erros.push('a próxima edição precisa ser depois da data da edição');
  if (!Array.isArray(ed.blocos) || !ed.blocos.length) erros.push('a edição não tem blocos');
  const ids = new Set();
  (ed.blocos || []).forEach((b, i) => {
    const onde = `bloco ${i + 1}`;
    if (!b || !INICIO_TIPOS_BLOCO.includes(b.tipo)) { erros.push(`${onde}: tipo desconhecido (${b && b.tipo})`); return; }
    if (!_texto(b.id)) erros.push(`${onde}: falta o id`);
    else if (ids.has(b.id)) erros.push(`${onde}: id repetido (${b.id})`);
    else ids.add(b.id);
    if (b.tipo === 'pergunta') {
      if (!_texto(b.pergunta)) erros.push(`${onde}: falta o texto da pergunta`);
      if (!Array.isArray(b.opcoes) || b.opcoes.length < 2) erros.push(`${onde}: a pergunta precisa de 2 opções ou mais`);
      else if (!Number.isInteger(b.certa) || b.certa < 0 || b.certa >= b.opcoes.length) erros.push(`${onde}: a resposta certa não corresponde a nenhuma opção`);
    } else if (!_texto(b.titulo)) erros.push(`${onde}: falta o título`);
    if (b.tipo === 'tabela' && (!Array.isArray(b.colunas) || !Array.isArray(b.linhas))) erros.push(`${onde}: tabela sem colunas ou linhas`);
    /* link só para a web (nada de javascript: ou arquivo local) */
    if (b.fonte && b.fonte.url && !/^https?:\/\//i.test(String(b.fonte.url))) erros.push(`${onde}: o link da fonte precisa começar com http(s)://`);
  });
  if (JSON.stringify(ed).length > INICIO_TAMANHO_MAXIMO) erros.push(`a edição passou de ${INICIO_TAMANHO_MAXIMO} caracteres — encurte os textos`);
  return { ok: !erros.length, erros };
}

/* Conteúdo gravado → objeto (ou null se ilegível). */
function lerConteudoEdicao(linha) {
  try { const ed = JSON.parse(String((linha || {}).Conteudo || '')); return ed && typeof ed === 'object' ? ed : null; }
  catch (e) { return null; }
}

/* Edição vigente: a mais recente com data até hoje (a de data futura espera o dia dela). */
function edicaoVigente(edicoes, hoje) {
  const h = String(hoje || '').slice(0, 10);
  const candidatas = (edicoes || []).filter(l => _dataISO(String(l.Data || '').slice(0, 10)) && String(l.Data).slice(0, 10) <= h)
    .sort((a, b) => String(b.Data).localeCompare(String(a.Data)) || String(b.PublicadoEm || '').localeCompare(String(a.PublicadoEm || '')));
  for (const l of candidatas) { const ed = lerConteudoEdicao(l); if (ed) return { linha: l, edicao: ed }; }
  return null;
}

const _mesmoUsuario = (a, b) => normalizarTexto(a) === normalizarTexto(b) && !!normalizarTexto(a);

/* Abre o Início no acesso? Só se há edição vigente e a pessoa ainda não a viu HOJE (primeiro
   acesso do dia; edição nova publicada depois que ela entrou aparece no próximo acesso). */
function deveAbrirInicio(leituras, usuario, hoje, idEdicao) {
  if (!idEdicao || !normalizarTexto(usuario)) return false;
  const h = String(hoje || '').slice(0, 10);
  return !(leituras || []).some(l => _mesmoUsuario(l.Usuario, usuario) && String(l.Data || '').slice(0, 10) === h
    && String(l.ID_Edicao) === String(idEdicao));
}

function contarReacoes(reacoes, idEdicao, bloco) {
  const cont = {};
  for (const r of reacoes || []) {
    if (String(r.ID_Edicao) !== String(idEdicao) || String(r.Bloco) !== String(bloco)) continue;
    cont[r.Tipo] = (cont[r.Tipo] || 0) + 1;
  }
  return cont;
}
function reagiu(reacoes, idEdicao, bloco, tipo, usuario) {
  return (reacoes || []).some(r => String(r.ID_Edicao) === String(idEdicao) && String(r.Bloco) === String(bloco)
    && r.Tipo === tipo && _mesmoUsuario(r.Usuario, usuario));
}
/* Liga/desliga a reação da pessoa (uma por tipo e bloco). Devolve a lista nova. */
function alternarReacao(reacoes, idEdicao, bloco, tipo, usuario, em) {
  const lista = (reacoes || []).slice();
  const i = lista.findIndex(r => String(r.ID_Edicao) === String(idEdicao) && String(r.Bloco) === String(bloco)
    && r.Tipo === tipo && _mesmoUsuario(r.Usuario, usuario));
  if (i >= 0) lista.splice(i, 1);
  else lista.push({ ID_Edicao: idEdicao, Bloco: bloco, Tipo: tipo, Usuario: usuario, Em: em || '' });
  return lista;
}

/* Resposta da pessoa à pergunta (a primeira vale) e o placar da equipe. */
function respostaDe(respostas, idEdicao, bloco, usuario) {
  return (respostas || []).find(r => String(r.ID_Edicao) === String(idEdicao) && String(r.Bloco) === String(bloco)
    && _mesmoUsuario(r.Usuario, usuario)) || null;
}
function placarPergunta(respostas, idEdicao, bloco) {
  const doBloco = (respostas || []).filter(r => String(r.ID_Edicao) === String(idEdicao) && String(r.Bloco) === String(bloco));
  return { total: doBloco.length, certas: doBloco.filter(r => String(r.Certa) === 'S').length };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { validarEdicao, lerConteudoEdicao, edicaoVigente, deveAbrirInicio, contarReacoes, reagiu,
    alternarReacao, respostaDe, placarPergunta, INICIO_TIPOS_BLOCO, INICIO_REACOES };
}
