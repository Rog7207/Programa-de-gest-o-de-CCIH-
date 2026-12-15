/* Atas de reunião (15/12/2026). O miniaplicativo de atas devolve cada reunião num JSON ("ata/v1"):
   título, local, início/fim, pauta, participantes, resumo, seções (texto + decisões) e tarefas
   (os encaminhamentos: descrição, responsável, prazo, estado). Aqui ficam a leitura desse JSON, a
   conferência do que saiu sem detalhe (quem faz o quê, até quando) e a montagem das linhas do banco
   (atas.xlsx: atas, participantes, secoes, tarefas). A ata é gerada a partir de transcrição: nasce
   RASCUNHO e só vale depois de conferida e aprovada na aba Atas.
   Do JSON NÃO entram transcrição, áudio nem fotos — do que foi dito fica só a ata. Puro. */

const ATA_ESTADOS_TAREFA = ['pendente', 'em andamento', 'concluída', 'cancelada'];
const ATA_TAREFA_ABERTA = new Set(['pendente', 'em andamento']);

function _ataTexto(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
function _ataLinhas(lista) {
  return (Array.isArray(lista) ? lista : (lista ? [lista] : [])).map(_ataTexto).filter(Boolean).join('\n');
}
function _ataSemAcento(t) {
  return _ataTexto(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}
/* "2026-12-14T10:00:00-03:00" → data e hora COMO ESCRITAS (a hora é a do relógio de quem estava na
   reunião; converter fuso trocaria o dia nas reuniões da noite). */
function _ataDataHora(v) {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(String(v || ''));
  return m ? { data: m[1], hora: m[2] || '' } : { data: '', hora: '' };
}
function _ataEstado(v) {
  const t = _ataSemAcento(v);
  if (/conclu|feit|finaliz|resolvid/.test(t)) return 'concluída';
  if (/cancel/.test(t)) return 'cancelada';
  if (/andamento|iniciad|fazendo/.test(t)) return 'em andamento';
  return 'pendente';
}

/* Lê o JSON do miniaplicativo (texto ou objeto). Devolve { ata, participantes, secoes, tarefas }
   no formato das abas do banco (sem ID_Ata, que só existe ao gravar) ou { erro }. */
function lerAtaJSON(entrada) {
  let j = entrada;
  if (typeof entrada === 'string') {
    try { j = JSON.parse(entrada.replace(/^﻿/, '')); }
    catch (e) { return { erro: 'O arquivo não é um JSON válido.' }; }
  }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return { erro: 'O arquivo não é uma ata.' };
  if (!/^ata\/v\d+/.test(String(j.schema || '')) && !(j.titulo && (Array.isArray(j.secoes) || Array.isArray(j.tarefas)))) {
    return { erro: 'O arquivo não tem o formato de ata do miniaplicativo (esperado "schema": "ata/v1").' };
  }
  const ini = _ataDataHora(j.inicio), fim = _ataDataHora(j.fim);
  const origem = j.gerado_por && typeof j.gerado_por === 'object'
    ? [j.gerado_por.app, j.gerado_por.versao].map(_ataTexto).filter(Boolean).join(' ') : '';
  const ata = {
    IdOrigem: _ataTexto(j.id), Titulo: _ataTexto(j.titulo) || 'Reunião sem título', Comissao: _ataTexto(j.comissao),
    Local: _ataTexto(j.local), Data: ini.data, HoraInicio: ini.hora, HoraFim: fim.hora,
    Pauta: _ataLinhas(j.pauta), Resumo: _ataLinhas(j.resumo), Status: 'rascunho', Origem: origem
  };
  const pessoa = (p, presente) => {
    if (typeof p === 'string') p = { nome: p };
    return { Nome: _ataTexto(p && p.nome), Funcao: _ataTexto(p && p.funcao), Lotacao: _ataTexto(p && p.setor), Presente: presente };
  };
  const participantes = [
    ...(Array.isArray(j.participantes) ? j.participantes : []).map(p => pessoa(p, 'S')),
    ...(Array.isArray(j.ausentes) ? j.ausentes : []).map(p => pessoa(p, 'N'))
  ].filter(p => p.Nome);
  const porId = new Map((Array.isArray(j.participantes) ? j.participantes : [])
    .filter(p => p && p.id).map(p => [String(p.id), _ataTexto(p.nome)]));
  const secoes = (Array.isArray(j.secoes) ? j.secoes : []).map(s => ({
    Titulo: _ataTexto(s && s.titulo), Texto: String((s && s.texto) || '').trim(), Decisoes: _ataLinhas(s && s.decisoes)
  })).filter(s => s.Titulo || s.Texto || s.Decisoes);
  const tarefas = (Array.isArray(j.tarefas) ? j.tarefas : []).map(t => ({
    Descricao: _ataTexto(t && t.descricao),
    /* o identificador do participante, quando vem, vale mais que o nome solto */
    Responsavel: (t && t.responsavel_id && porId.get(String(t.responsavel_id))) || _ataTexto(t && t.responsavel_nome),
    Prazo: _ataDataHora(t && t.prazo).data, Status: _ataEstado(t && t.status), ConcluidaEm: '', Observacao: ''
  })).filter(t => t.Descricao);
  return { ata, participantes, secoes, tarefas };
}

/* Responsável "a definir" (ou vazio) e responsável que não está entre os participantes: é o que a
   transcrição mais erra (nome trocado, tarefa dada a quem nem estava). Compara sem acento e aceita
   o primeiro nome ("Rogério" casa com "Rogério Sobroza de Mello"); "Julia e Gabriela" confere cada
   nome. Devolve '' (ok), 'sem responsável' ou 'fora da lista: Fulano'. */
function situacaoDoResponsavel(responsavel, participantes) {
  const r = _ataSemAcento(responsavel);
  if (!r || /^(a definir|indefinido|nao informado|nao definido|\?+|-+)$/.test(r)) return 'sem responsável';
  const nomes = (participantes || []).map(p => _ataSemAcento(p.Nome)).filter(Boolean);
  const conhecido = n => nomes.some(p => p === n || p.split(' ')[0] === n.split(' ')[0]);
  const fora = String(responsavel).split(/\s*(?:,|;|\/|\be\b)\s*/i).map(_ataTexto).filter(Boolean)
    .filter(n => !conhecido(_ataSemAcento(n)));
  return fora.length ? 'fora da lista: ' + fora.join(', ') : '';
}

/* O que falta conferir numa ata antes de aprovar. */
function conferenciaDaAta(ata, participantes, secoes, tarefas) {
  const avisos = [];
  if (!ata.Data) avisos.push('A ata está sem data.');
  if (!ata.Comissao) avisos.push('Falta dizer de qual comissão ou serviço é a reunião.');
  if (!(participantes || []).some(p => p.Presente !== 'N')) avisos.push('Nenhum participante presente na lista.');
  const abertas = (tarefas || []).filter(t => ATA_TAREFA_ABERTA.has(t.Status || 'pendente'));
  const semResp = abertas.filter(t => situacaoDoResponsavel(t.Responsavel, participantes) === 'sem responsável').length;
  const fora = abertas.filter(t => /^fora/.test(situacaoDoResponsavel(t.Responsavel, participantes))).length;
  const semPrazo = abertas.filter(t => !t.Prazo).length;
  if (semResp) avisos.push(`${semResp} encaminhamento(s) sem responsável definido.`);
  if (fora) avisos.push(`${fora} encaminhamento(s) com responsável que não está na lista de participantes (nome trocado na transcrição?).`);
  if (semPrazo) avisos.push(`${semPrazo} encaminhamento(s) sem prazo.`);
  return avisos;
}

/* Situação do prazo de um encaminhamento em aberto: 'atrasado', 'hoje', 'no prazo' ou 'sem prazo';
   '' quando já foi concluído ou cancelado. */
function situacaoDoPrazo(tarefa, hoje) {
  if (!ATA_TAREFA_ABERTA.has(tarefa.Status || 'pendente')) return '';
  const p = String(tarefa.Prazo || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p)) return 'sem prazo';
  return p < hoje ? 'atrasado' : (p === hoje ? 'hoje' : 'no prazo');
}

/* Encaminhamentos em aberto de todas as atas, atrasados primeiro, depois por prazo (sem prazo no fim). */
function encaminhamentosAbertos(banco, hoje) {
  const atas = new Map(((banco && banco.atas) || []).map(a => [a.ID_Ata, a]));
  const peso = { atrasado: 0, hoje: 1, 'no prazo': 2, 'sem prazo': 3 };
  return ((banco && banco.tarefas) || [])
    .filter(t => ATA_TAREFA_ABERTA.has(t.Status || 'pendente') && atas.has(t.ID_Ata))
    .map(t => ({ tarefa: t, ata: atas.get(t.ID_Ata), situacao: situacaoDoPrazo(t, hoje) }))
    .sort((a, b) => (peso[a.situacao] - peso[b.situacao])
      || String(a.tarefa.Prazo || '9999').localeCompare(String(b.tarefa.Prazo || '9999'))
      || String(a.ata.Data || '').localeCompare(String(b.ata.Data || '')));
}

/* Uma ata inteira (cabeçalho + listas), tirada do banco. */
function ataDoBanco(banco, idAta) {
  const ata = ((banco && banco.atas) || []).find(a => a.ID_Ata === idAta);
  if (!ata) return null;
  const dela = aba => ((banco && banco[aba]) || []).filter(l => l.ID_Ata === idAta)
    .sort((a, b) => Number(a.Ordem || 0) - Number(b.Ordem || 0));
  return { ata, participantes: dela('participantes'), secoes: dela('secoes'), tarefas: dela('tarefas') };
}

/* Grava (ou regrava) uma ata no banco: o cabeçalho é atualizado e as listas da ata são trocadas
   inteiras pelas novas. As tarefas mantêm o ID_Tarefa que já tinham; as novas ganham número.
   `conjunto` = { ata, participantes, secoes, tarefas }; ata.ID_Ata vazio = ata nova.
   Devolve o ID_Ata. Altera `banco` (quem chama faz comTrava + gravarBanco). */
function gravarAtaNoBanco(banco, conjunto, quem, agora) {
  for (const aba of ['atas', 'participantes', 'secoes', 'tarefas']) banco[aba] = banco[aba] || [];
  const numero = (lista, campo, prefixo) => {
    let maior = 0;
    for (const l of lista) { const m = new RegExp('^' + prefixo + '-(\\d+)$').exec(String(l[campo] || '')); if (m) maior = Math.max(maior, Number(m[1])); }
    return () => `${prefixo}-${String(++maior).padStart(4, '0')}`;
  };
  let alvo = conjunto.ata.ID_Ata ? banco.atas.find(a => a.ID_Ata === conjunto.ata.ID_Ata) : null;
  if (!alvo) {
    alvo = { ID_Ata: numero(banco.atas, 'ID_Ata', 'ATA')(), CriadoPor: quem || '', CriadoEm: agora || '' };
    banco.atas.push(alvo);
  } else { alvo.EditadoPor = quem || ''; alvo.EditadoEm = agora || ''; }
  const id = alvo.ID_Ata;
  Object.assign(alvo, conjunto.ata, { ID_Ata: id, CriadoPor: alvo.CriadoPor, CriadoEm: alvo.CriadoEm });
  if (!alvo.Status) alvo.Status = 'rascunho';
  const outras = aba => banco[aba].filter(l => l.ID_Ata !== id);
  banco.participantes = outras('participantes').concat((conjunto.participantes || []).filter(p => _ataTexto(p.Nome))
    .map((p, i) => ({ ID_Ata: id, Ordem: i + 1, Nome: _ataTexto(p.Nome), Funcao: _ataTexto(p.Funcao), Lotacao: _ataTexto(p.Lotacao), Presente: p.Presente === 'N' ? 'N' : 'S' })));
  banco.secoes = outras('secoes').concat((conjunto.secoes || []).filter(s => _ataTexto(s.Titulo) || _ataTexto(s.Texto) || _ataTexto(s.Decisoes))
    .map((s, i) => ({ ID_Ata: id, Ordem: i + 1, Titulo: _ataTexto(s.Titulo), Texto: String(s.Texto || '').trim(), Decisoes: String(s.Decisoes || '').split('\n').map(_ataTexto).filter(Boolean).join('\n') })));
  const proximaTarefa = numero(banco.tarefas, 'ID_Tarefa', 'TAR');
  banco.tarefas = outras('tarefas').concat((conjunto.tarefas || []).filter(t => _ataTexto(t.Descricao))
    .map((t, i) => {
      const status = ATA_ESTADOS_TAREFA.includes(t.Status) ? t.Status : 'pendente';
      return {
        ID_Tarefa: t.ID_Tarefa || proximaTarefa(), ID_Ata: id, Ordem: i + 1, Descricao: _ataTexto(t.Descricao),
        Responsavel: _ataTexto(t.Responsavel), Prazo: String(t.Prazo || '').slice(0, 10), Status: status,
        ConcluidaEm: status === 'concluída' ? (t.ConcluidaEm || String(agora || '').slice(0, 10)) : '', Observacao: _ataTexto(t.Observacao)
      };
    }));
  return id;
}

/* Ata já importada antes? O miniaplicativo dá um identificador próprio a cada reunião. */
function ataJaImportada(banco, idOrigem) {
  if (!idOrigem) return null;
  return ((banco && banco.atas) || []).find(a => a.IdOrigem === idOrigem) || null;
}

function excluirAtaDoBanco(banco, idAta) {
  for (const aba of ['atas', 'participantes', 'secoes', 'tarefas']) banco[aba] = (banco[aba] || []).filter(l => l.ID_Ata !== idAta);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { lerAtaJSON, situacaoDoResponsavel, conferenciaDaAta, situacaoDoPrazo, encaminhamentosAbertos,
    ataDoBanco, gravarAtaNoBanco, ataJaImportada, excluirAtaDoBanco, ATA_ESTADOS_TAREFA };
}
