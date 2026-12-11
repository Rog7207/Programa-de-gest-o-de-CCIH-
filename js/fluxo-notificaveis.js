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
  ['passado', 'antecedente ou comorbidade: doença passada, tratada, curada ou listada só como comorbidade/história (ex.: "Comorbidades: COVID", "hepatite B crônica conhecida")'],
  ['vacina', 'vacina ou imunização (ex.: "vacinado para sarampo")'],
  ['negada', 'negada, descartada ou exame negativo (ex.: "nega tuberculose", "nunca teve")'],
  ['contato', 'doença de familiar ou contato, não do paciente'],
  ['rastreio', 'exame pedido só para rastreio/descartar, sem suspeita clínica'],
  ['outro', 'o termo aparece com outro sentido (nome de protocolo, orientação, campo de formulário)']
];

/* Tratamento ESPECÍFICO de cada agravo (ajuste de 10/12/2026: o modelo chamou cefepima + vancomicina
   de tratamento de sífilis). Vai escrito na pergunta; antibiótico de amplo espectro sem relação não conta. */
const NOTIF_TRATAMENTO = [
  [/sifilis/, 'penicilina benzatina (Benzetacil), penicilina cristalina, ceftriaxona ou doxiciclina PARA sífilis'],
  [/tuberculose/, 'esquema RIPE / RHZE (rifampicina, isoniazida, pirazinamida, etambutol)'],
  [/srag|covid|influenza/, 'oseltamivir (Tamiflu), remdesivir ou nirmatrelvir/ritonavir'],
  [/meningit|meningococ/, 'ceftriaxona em dose de SNC (4 g/dia), ampicilina em dose de meningite ou quimioprofilaxia de contatos'],
  [/hepatite/, 'antiviral para hepatite (tenofovir, entecavir, sofosbuvir, velpatasvir, daclatasvir)'],
  [/leptospir/, 'penicilina cristalina, ceftriaxona ou doxiciclina PARA leptospirose'],
  [/hiv|aids/, 'antirretroviral (TARV: dolutegravir, tenofovir, lamivudina, efavirenz)'],
  [/dengue|chikungunya|zika/, '(não há tratamento específico — responda "nao")']
];
function tratamentoEspecifico(agravo) {
  const n = normalizarTexto(agravo);
  const t = NOTIF_TRATAMENTO.find(([re]) => re.test(n));
  return t ? t[1] : 'o tratamento próprio da doença';
}

/* Trava determinística (ajuste de 10/12/2026: "Caso suspeito SRAG conforme normas e rotinas do SCIH"
   foi descartado pelo modelo como "outro sentido"): se o texto diz suspeita/caso suspeito/investigação/
   isolamento perto do termo do agravo, o sinal NÃO pode ser descartado pelo contexto — vira "possível". */
const _RAIZES_AGRAVO = [[/sifilis/, 'sifilis|vdrl'], [/tuberculose/, 'tuberculose|\\btb\\b|baar'], [/srag|covid/, 'srag|covid|sars'],
  [/meningit|meningococ/, 'meningit|meningococ'], [/hepatite/, 'hepatite|hbsag|anti-?hcv'], [/rubeola/, 'rubeola'], [/sarampo/, 'sarampo'],
  [/coqueluche/, 'coqueluche|pertussis'], [/dengue/, 'dengue'], [/leptospir/, 'leptospir'], [/hiv|aids/, '\\bhiv\\b|aids']];
const _RE_SUSPEITA = /(caso suspeito|suspeit[ao] de|suspeita|hipotese diagnostica|investigacao (de|para|diagnostica)|em investigacao|isolamento (por|para|devido|respiratorio|de goticulas|de aerossois)|solicito isolamento|isolamentos? conforme|pelo scih|\bscih\b|notificad[oa]|notificar)/;
function citaSuspeitaNoTexto(texto, agravo) {
  const n = normalizarTexto(agravo);
  const r = _RAIZES_AGRAVO.find(([re]) => re.test(n));
  if (!r || !texto) return false;
  const t = String(texto).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const re = new RegExp(r[1], 'g');
  let m;
  while ((m = re.exec(t))) {
    const janela = t.slice(Math.max(0, m.index - 120), m.index + 120);
    if (_RE_SUSPEITA.test(janela) && !/nao (ha|tem) (suspeita|necessidade)|sem suspeita|nao se aplica/.test(janela)) return true;
  }
  return false;
}

/* Sífilis numa gestante/puérpera é OUTRO agravo no SINAN (sífilis em gestante). */
function ehGestanteNoTexto(texto) {
  const t = String(texto || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return /gestante|gestacao|gravidez|gravida|pre-?natal|puerpera|idade gestacional|\big\b ?\d|\bdum\b|parto|\bdmg\b|\bciur\b|obstetric/.test(t);
}

/* Arquivo da análise em ia/: um por caso (paciente + agravo + episódio), como a decisão da CCIH. */
function arquivoIANotif(chave) { return 'notif-' + String(chave).replace(/[^a-z0-9-]/gi, '_'); }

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

/* perguntar(tipo, texto, opcoes) → { resposta, evidencia, votos } (o mesmo do ia-lote.js).
   janela: o texto que o modelo leu (para as travas determinísticas). */
async function executarFluxoNotificavel(achado, perguntar, janela) {
  const ag = achado.agravo;
  const caminho = [];
  const p = async (tipo, texto, opcoes) => { const r = await perguntar(tipo, texto, opcoes); caminho.push({ pergunta: texto, resposta: r.resposta, evidencia: r.evidencia, votos: r.votos }); return r; };
  const textoTodo = [janela, achado.textoCompleto].filter(Boolean).join('\n');
  const suspeitaEscrita = citaSuspeitaNoTexto(textoTodo, ag);
  const agravoSugerido = /sifilisadquirida/.test(normalizarTexto(ag)) && ehGestanteNoTexto(textoTodo) ? 'Sífilis em gestante' : '';
  const fim = r => ({ ...r, caminho, agravoSugerido, suspeitaEscrita });
  const ctx = await p('escolha', `No TEXTO, a menção a "${ag}" (termo achado: "${String(achado.detalhe || '').slice(0, 80)}") refere-se a quê?`, NOTIF_OPCOES_CONTEXTO);
  if (ctx.resposta === 'sem_dado') return fim({ conclusao: 'possivel', motivo: 'o modelo não conseguiu dizer o contexto do termo — a CCIH confere' });
  if (ctx.resposta !== 'atual') {
    if (ctx.resposta === 'contato') return fim({ conclusao: 'contato', motivo: 'doença de familiar ou contato' });
    if (suspeitaEscrita) return fim({ conclusao: 'possivel', motivo: 'o texto registra suspeita/investigação/isolamento pelo agravo — a CCIH confere' });
    const motivo = { passado: 'antecedente ou comorbidade', vacina: 'menção a vacina', negada: 'negada ou descartada no texto',
      rastreio: 'exame de rastreio, sem suspeita clínica', outro: 'o termo aparece com outro sentido' }[ctx.resposta] || ctx.resposta;
    return fim({ conclusao: 'nao_e_caso', motivo });
  }
  const exame = await p('simnao', `O TEXTO mostra exame CONFIRMATÓRIO POSITIVO/REAGENTE para ${ag} DESTA internação (resultado de laboratório ou imagem que confirma)?`);
  const conflito = exame.resposta === 'sim'
    ? await p('simnao', `O TEXTO traz, para ${ag}, OUTRO exame NEGATIVO/NÃO REAGENTE que contradiz o positivo (ex.: teste rápido reagente e HBsAg não reagente)?`) : { resposta: 'nao' };
  const trat = await p('simnao', `O TEXTO mostra tratamento ESPECÍFICO para ${ag} iniciado ou em curso? Só vale: ${tratamentoEspecifico(ag)}. Antibiótico de amplo espectro para outra infecção NÃO conta.`);
  const desc = await p('simnao', `O TEXTO diz que a hipótese de ${ag} foi DESCARTADA (exame negativo ou outro diagnóstico)?`);
  if (desc.resposta === 'sim' && !suspeitaEscrita) return fim({ conclusao: 'nao_e_caso', motivo: 'hipótese descartada no texto' });
  if (desc.resposta === 'sim') return fim({ conclusao: 'possivel', motivo: 'o texto cita a suspeita e também o descarte — a CCIH confere' });
  if (conflito.resposta === 'sim') return fim({ conclusao: 'possivel', motivo: 'exames conflitantes no texto (um positivo, outro negativo)' });
  if (exame.resposta === 'sim' || trat.resposta === 'sim')
    return fim({ conclusao: 'provavel', motivo: exame.resposta === 'sim' ? 'exame confirmatório citado' : 'tratamento específico em curso' });
  return fim({ conclusao: 'possivel', motivo: suspeitaEscrita ? 'suspeita registrada no texto, ainda sem exame nem tratamento' : 'suspeita atual sem exame nem tratamento no texto' });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { NOTIF_OPCOES_CONTEXTO, janelaDoSinal, executarFluxoNotificavel, tratamentoEspecifico, citaSuspeitaNoTexto, ehGestanteNoTexto, arquivoIANotif };
}
