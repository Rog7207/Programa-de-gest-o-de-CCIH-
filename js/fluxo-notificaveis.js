/* Fluxo da IA para as doenças de notificação compulsória (10/12/2026, sequência aprovada pelo
   usuário). A busca por termos nas evoluções dá muito falso positivo ("vacinado para sarampo",
   "nunca teve tuberculose", "coqueluche na infância"); antes de entrar no Painel, o sinal passa
   por perguntas fechadas ao modelo local sobre o texto da evolução (mesmo esquema dos fluxogramas
   de IRAS: escolha/sim-não, até 3 votos, trecho copiado obrigatório):
     1. contexto do termo — doença ATUAL? passada? vacina? negada? de contato? só rastreio?
     2. exame confirmatório positivo no texto?
     3. tratamento específico iniciado?
     4. hipótese descartada no texto?
   Conclusão: provavel (atual + exame ou tratamento, não descartada) → vai ao Painel e à fila;
   possivel (atual, sem prova) → só na aba Notificáveis; contato → aviso à parte; nao_e_caso →
   a equipe descarta com um clique. Sinal de CULTURA (laboratório) não passa por aqui. Puro. */

const NOTIF_OPCOES_CONTEXTO = [
  ['atual', 'doença ATUAL do paciente nesta internação (suspeita, em investigação ou confirmada)'],
  ['passado', 'antecedente: doença passada, já tratada ou curada'],
  ['vacina', 'vacina ou imunização (ex.: "vacinado para sarampo")'],
  ['negada', 'negada, descartada ou exame negativo (ex.: "nega tuberculose", "nunca teve")'],
  ['contato', 'doença de familiar ou contato, não do paciente'],
  ['rastreio', 'exame pedido só para rastreio/descartar, sem suspeita clínica'],
  ['outro', 'o termo aparece com outro sentido (nome de protocolo, orientação, campo de formulário)']
];

/* Janela de texto: as evoluções do paciente de 2 dias antes a 2 depois do sinal, marcadas por
   dia (D0 = dia do sinal); a evolução do sinal sempre entra. */
function janelaDoSinal(achado, evolucoes, opcoes) {
  const op = opcoes || {};
  const antes = op.diasAntes === undefined ? 2 : op.diasAntes, depois = op.diasDepois === undefined ? 2 : op.diasDepois;
  const max = op.maxCaracteres || 12000;
  const d0 = String(achado.data || '').slice(0, 10);
  const dia = iso => Math.round((Date.parse(String(iso).slice(0, 10) + 'T12:00:00Z') - Date.parse(d0 + 'T12:00:00Z')) / 864e5);
  const vistas = new Set();
  const linhas = (evolucoes || []).filter(e => {
    const d = dia(e.DataEvolucao);
    return isFinite(d) && d >= -antes && d <= depois;
  }).filter(e => { const k = String(e.DataEvolucao).slice(0, 16) + '|' + normalizarTexto(e.Texto).slice(0, 160); if (vistas.has(k)) return false; vistas.add(k); return true; })
    .sort((a, b) => String(a.DataEvolucao).localeCompare(String(b.DataEvolucao)))
    .map(e => `D${dia(e.DataEvolucao)} (${String(e.Categoria || '') === 'E' ? 'médica' : 'outra'}): ${String(e.Texto || '').replace(/\s+/g, ' ').trim()}`);
  let texto = linhas.join('\n');
  if (achado.textoCompleto && !texto.includes(String(achado.textoCompleto).replace(/\s+/g, ' ').trim().slice(0, 80)))
    texto = `D0 (evolução do sinal): ${String(achado.textoCompleto).replace(/\s+/g, ' ').trim()}\n` + texto;
  return texto.length > max ? texto.slice(0, max) : texto;
}

/* perguntar(tipo, texto, opcoes) → { resposta, evidencia, votos } (o mesmo do ia-lote.js). */
async function executarFluxoNotificavel(achado, perguntar) {
  const ag = achado.agravo;
  const caminho = [];
  const p = async (tipo, texto, opcoes) => { const r = await perguntar(tipo, texto, opcoes); caminho.push({ pergunta: texto, resposta: r.resposta, evidencia: r.evidencia, votos: r.votos }); return r; };
  const ctx = await p('escolha', `No TEXTO, a menção a "${ag}" (termo achado: "${String(achado.detalhe || '').slice(0, 80)}") refere-se a quê?`, NOTIF_OPCOES_CONTEXTO);
  if (ctx.resposta === 'sem_dado') return { conclusao: 'possivel', motivo: 'o modelo não conseguiu dizer o contexto do termo — a CCIH confere', caminho };
  if (ctx.resposta !== 'atual') {
    const motivo = { passado: 'doença passada (antecedente)', vacina: 'menção a vacina', negada: 'negada ou descartada no texto', contato: 'doença de familiar ou contato',
      rastreio: 'exame de rastreio, sem suspeita clínica', outro: 'o termo aparece com outro sentido' }[ctx.resposta] || ctx.resposta;
    return { conclusao: ctx.resposta === 'contato' ? 'contato' : 'nao_e_caso', motivo, caminho };
  }
  const exame = await p('simnao', `O TEXTO mostra exame CONFIRMATÓRIO POSITIVO para ${ag} (resultado de laboratório ou imagem que confirma)?`);
  const trat = await p('simnao', `O TEXTO mostra tratamento ESPECÍFICO para ${ag} iniciado ou em curso?`);
  const desc = await p('simnao', `O TEXTO diz que a hipótese de ${ag} foi DESCARTADA (exame negativo ou outro diagnóstico)?`);
  if (desc.resposta === 'sim') return { conclusao: 'nao_e_caso', motivo: 'hipótese descartada no texto', caminho };
  if (exame.resposta === 'sim' || trat.resposta === 'sim')
    return { conclusao: 'provavel', motivo: exame.resposta === 'sim' ? 'exame confirmatório citado' : 'tratamento específico em curso', caminho };
  return { conclusao: 'possivel', motivo: 'suspeita atual sem exame nem tratamento no texto', caminho };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { NOTIF_OPCOES_CONTEXTO, janelaDoSinal, executarFluxoNotificavel };
}
