/* Protocolo de sepse pela conversa do WhatsApp (11/12/2026). Desde 2026 os enfermeiros postam cada
   protocolo no grupo "Protocolo de sepse HNSC" numa mensagem-modelo (Setor, NEWS, Atendimento,
   Paciente, Apresentou, horários do NEWS, prescrição, laboratório, médico, TRR, antibiótico,
   lactato, diurese, expansão volêmica, desfecho). A planilha dos enfermeiros parou em 31/03/2026;
   esta leitura continua a série no MESMO banco (sepse.xlsx, aba casos), com Fonte = WhatsApp.
   Do paciente fica só o atendimento (o prontuário sai do censo) e as iniciais — nunca o nome.
   Regras da CCIH (11/12/2026): antibiótico "já em uso" (iniciado < 48 h antes, sem mudança) conta
   como antibiótico na 1ª hora. Puro. */

const SEPSE_WA_ROTULOS = [
  ['atendimento', /^atendimento$/],
  ['paciente', /^paciente$/],
  ['apresentou', /^apresentou$/],
  ['newsTec', /^news tec\.? enf\.?$/],
  ['horaNewsTec', /^hora news tec\.? enf\.?$/],
  ['newsEnf', /^news enf\.?( trr)?$/],
  ['horaNewsEnf', /^hora news enf\.?( trr)?$/],
  ['horaPrescricao', /^hora +prescricao enfermeiro$/],
  ['labAvisado', /^laboratorio avisado$/],
  ['labChegada', /^chegada do laboratorio$/],
  ['medicoChamado', /^chamado medico$/],
  ['medicoChegada', /^chegada do medico$/],
  ['trrChamado', /^chamad[oa] (do )?trr$/],
  ['trrChegada', /^chegada do trr$/],
  ['antibiotico', /^infusao de antibiotico$/],
  ['lactato', /^resultado do lactato$/],
  ['diurese', /^diurese primeira hora$/],
  ['expansao', /^expansao volemica$/],
  ['desfecho', /^desfecho$/]
];

const _semAcentoSepse = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const _limpaWA = s => String(s || '').replace(/[*_~⁠‎‏]/g, '').replace(/<Mensagem editada>/gi, '').replace(/\s+/g, ' ').trim();

/* Primeiro horário do texto ("01:38", "20h58", "20:58 horas") como HH:MM. */
function horaDoTexto(v) {
  const m = /(?<!\d)([01]?\d|2[0-3])\s*[:h]\s*([0-5]\d)(?!\d)/.exec(String(v || ''));
  return m ? m[1].padStart(2, '0') + ':' + m[2] : '';
}
/* Iniciais de um nome (ou do que vier no campo Paciente): "Maria da Silva" → "MS". */
function iniciaisSepse(v) {
  const t = _limpaWA(v).replace(/[^A-Za-zÀ-ÿ ]/g, ' ').split(/\s+/).filter(p => p.length > 2 || /^[A-Z]$/.test(p));
  return t.map(p => p[0].toUpperCase()).join('').slice(0, 6);
}

/* Separa a conversa em mensagens { data: 'AAAA-MM-DD', hora, texto }. */
function mensagensWhatsApp(texto) {
  const partes = String(texto || '').replace(/\r/g, '').split(/\n(?=\d{2}\/\d{2}\/\d{4},? \d{2}:\d{2} - )/);
  const saida = [];
  for (const p of partes) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4}),? (\d{2}:\d{2}) - ([^\n]*)/.exec(p);
    if (!m) continue;
    const resto = p.slice(m[0].length - m[5].length);
    const i = resto.indexOf(': ');
    saida.push({ data: `${m[3]}-${m[2]}-${m[1]}`, hora: m[4], texto: i >= 0 && i < 80 ? resto.slice(i + 2) : resto });
  }
  return saida;
}

/* Uma mensagem-modelo → campos crus (ou null se não for protocolo). */
function camposDaMensagemSepse(texto) {
  if (!/atendimento/i.test(texto) || !/desfecho/i.test(texto)) return null;
  const c = {};
  let ultimo = null;
  for (const linhaBruta of String(texto).split('\n')) {
    const linha = linhaBruta.replace(/[⁠‎]/g, '');
    const m = /^[\s*•·-]*\*?\s*([A-Za-zÀ-ÿ. ]{3,45}?)\s*\*?\s*:\s*\*?\s*(.*)$/.exec(linha);
    const chave = m ? (SEPSE_WA_ROTULOS.find(([, re]) => re.test(_semAcentoSepse(_limpaWA(m[1])))) || [])[0] : null;
    if (chave) { c[chave] = _limpaWA(m[2]); ultimo = chave; continue; }
    /* linha solta depois do desfecho é continuação dele */
    if (ultimo === 'desfecho' && _limpaWA(linha)) c.desfecho = (c.desfecho + ' ' + _limpaWA(linha)).trim();
  }
  const cab = String(texto).split(/atendimento/i)[0];
  const d = /protocolo de sepse\s*\((\d{1,2})\/(\d{1,2})\/?(\d{2,4})\)/i.exec(_limpaWA(cab).replace(/(\d{2})(\d{4})\)/, '$1/$2)'));
  if (d) c.dataCabecalho = `${d[3].length === 2 ? '20' + d[3] : d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}`;
  const s = /setor\s*0*(\d{1,2})/i.exec(cab);
  if (s) c.setor = s[1];
  const n = /news\s*0*(\d{1,2})\s*(baixo|m[eé]dio|alto)?/i.exec(_limpaWA(cab));
  if (n) c.newsCabecalho = `${Number(n[1])}${n[2] ? ' ' + _semAcentoSepse(n[2]) : ''}`;
  return c.atendimento || c.paciente ? c : null;
}

/* Campos crus → caso do banco da sepse (colunas de ESQUEMAS.sepse.casos). */
function casoSepseDaMensagem(msg, c) {
  const hNewsTec = horaDoTexto(c.horaNewsTec), hNewsEnf = horaDoTexto(c.horaNewsEnf);
  const horaNEWS = hNewsTec || hNewsEnf;   /* sem o NEWS do técnico, o do enfermeiro abre o relógio */
  /* data do protocolo: a do cabeçalho; senão a da mensagem — e se o NEWS foi depois da hora da
     postagem, o protocolo foi na véspera */
  let data = c.dataCabecalho || msg.data;
  if (!c.dataCabecalho && horaNEWS && horaNEWS > msg.hora) data = new Date(Date.parse(msg.data + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
  const atbTexto = c.antibiotico || '';
  const hAtb = horaDoTexto(atbTexto);
  const situacao = hAtb ? (/escalon|trocad|ampliad/i.test(_semAcentoSepse(atbTexto)) ? 'Escalonado' : '')
    : (/ja\s*(estava\s*)?(em\s*uso|com)|em uso de|mantid|mantev|manter|mesmo antibiotico|\bd\d{1,2}\b/.test(_semAcentoSepse(atbTexto)) ? 'Mantido o mesmo antibiótico'
      : /nao (foi )?(prescrit|realizad|infundid|administrad)|^nao\b|^n\b|conduta medica|nao indicad|aguardando/.test(_semAcentoSepse(atbTexto).trim()) ? 'Não administrado'
      : typeof situacaoAntibiotico === 'function' ? situacaoAntibiotico(atbTexto) : '');
  const minutosAtb = hAtb && horaNEWS && typeof minutosEntre === 'function' ? minutosEntre(horaNEWS, hAtb) : '';
  const atb1h = situacao === 'Mantido o mesmo antibiótico' ? 'S' : minutosAtb === '' ? '' : (minutosAtb <= 60 ? 'S' : 'N');
  const lac = /(\d{1,2}[.,]\d|\d{1,2})\s*(mg|mmol)?/i.exec(String(c.lactato || '').replace(/\b([01]?\d|2[0-3])\s*[:h]\s*[0-5]\d\b/g, ' '));
  const hLac = horaDoTexto(c.lactato);
  const lactato1h = hLac && horaNEWS && typeof minutosEntre === 'function' ? ((m => m === '' ? '' : (m <= 60 ? 'S' : 'N'))(minutosEntre(horaNEWS, hLac))) : (lac ? 'S' : '');
  const nao = v => /^(nao|n|-+|---|sem)\b/.test(_semAcentoSepse(v).trim()) || !_limpaWA(v).replace(/[-.]/g, '');
  const desf = _semAcentoSepse(c.desfecho);
  const confirmada = /descartad|descartou|nao (se )?confirm/.test(desf) ? 'N' : /confirmad|sepse (grave|confirm)|choque septico|sepse (de )?(foco|pulmonar|cutanea|urinaria|abdominal|respiratoria)|foco (pulmonar|urinario|abdominal|cutaneo)/.test(desf) ? 'S' : '';
  const desfechoCanon = /obito|falec/.test(desf) ? 'Óbito' : /\buti\b|\bcti\b|transferid[oa] (para|a) (uti|cti)/.test(desf) ? 'UTI' : /transfer/.test(desf) ? 'Transferência' : '';
  const foco = typeof focoDeSepse === 'function' && confirmada !== 'N' ? (f => /descartada|sem foco/i.test(f) || f === _limpaWA(c.desfecho) ? '' : f)(focoDeSepse(c.desfecho)) : (confirmada === 'N' ? 'Sepse descartada' : '');
  const caso = {
    Atendimento: String(c.atendimento || '').replace(/\D/g, ''), Iniciais: iniciaisSepse(c.paciente), Fonte: 'WhatsApp',
    Setor: c.setor ? 'Setor ' + Number(c.setor) : '', DataProtocolo: data,
    ClassificacaoNEWS: c.newsCabecalho || _limpaWA(c.newsEnf || c.newsTec),
    NEWSTecnico: _limpaWA(c.newsTec), NEWSEnf: _limpaWA(c.newsEnf), SinaisApresentados: _limpaWA(c.apresentou),
    HoraNEWS: horaNEWS, HoraNEWSEnf: hNewsEnf, HoraPrescricaoEnf: horaDoTexto(c.horaPrescricao),
    HoraLabAvisado: horaDoTexto(c.labAvisado), HoraChegadaLab: horaDoTexto(c.labChegada),
    HoraChamadoMedico: horaDoTexto(c.medicoChamado), HoraChegadaMedico: horaDoTexto(c.medicoChegada),
    HoraChamadoTRR: horaDoTexto(c.trrChamado), HoraChegadaTRR: horaDoTexto(c.trrChegada),
    HoraAntibiotico: hAtb, SituacaoAntibiotico: situacao, AntibioticoAte1h: atb1h,
    LactatoValor: lac ? lac[1].replace(',', '.') : '', Lactato1h: lactato1h,
    Diurese1h: _limpaWA(c.diurese), DebitoUrinario1h: c.diurese ? (nao(c.diurese) ? 'N' : 'S') : '',
    ExpansaoVolemica: _limpaWA(c.expansao), SoroFisiologico1h: c.expansao ? (nao(c.expansao) ? 'N' : 'S') : '',
    SepseConfirmada: confirmada, Desfecho: desfechoCanon, FocoInfeccioso: foco,
    Observacoes: [atbTexto && !hAtb ? 'Antibiótico: ' + _limpaWA(atbTexto) : '', 'Desfecho (WhatsApp): ' + _limpaWA(c.desfecho)].filter(Boolean).join(' · ')
  };
  if (typeof enriquecerSepse === 'function') enriquecerSepse(caso, []);
  if (!hNewsTec) caso.MinutosReavaliacaoNEWS = '';   /* sem o NEWS do técnico não há reavaliação a medir */
  return caso;
}

/* A conversa inteira → { casos, ignoradas }. Mesmo atendimento na mesma data = um caso (fica a
   última postagem, que costuma ser a correção). `desde` (AAAA-MM-DD) corta o começo. */
function lerConversaSepseWhatsApp(texto, opcoes) {
  const desde = (opcoes && opcoes.desde) || '';
  const porChave = new Map();
  let ignoradas = 0;
  for (const msg of mensagensWhatsApp(texto)) {
    const c = camposDaMensagemSepse(msg.texto);
    if (!c) continue;
    const caso = casoSepseDaMensagem(msg, c);
    if (desde && caso.DataProtocolo < desde) { ignoradas++; continue; }
    const chave = (caso.Atendimento || caso.Iniciais) + '|' + caso.DataProtocolo;
    porChave.set(chave, caso);
  }
  return { casos: [...porChave.values()].sort((a, b) => a.DataProtocolo.localeCompare(b.DataProtocolo)), ignoradas };
}

/* Mesmo protocolo já no banco (planilha dos enfermeiros ou importação anterior)? Pelo atendimento,
   ou pelo prontuário, com data a até 1 dia. */
function casoSepseExistente(casos, novo) {
  const d0 = Date.parse(novo.DataProtocolo + 'T12:00:00Z');
  return (casos || []).find(c => {
    const d = Date.parse(String(c.DataProtocolo).slice(0, 10) + 'T12:00:00Z');
    if (!isFinite(d) || Math.abs(d - d0) > 864e5) return false;
    if (novo.Atendimento && String(c.Atendimento || '').replace(/\D/g, '') === novo.Atendimento) return true;
    return !!(novo.Prontuario && String(c.Prontuario || '').trim() && String(c.Prontuario).trim() === String(novo.Prontuario).trim());
  }) || null;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { horaDoTexto, iniciaisSepse, mensagensWhatsApp, camposDaMensagemSepse, casoSepseDaMensagem, lerConversaSepseWhatsApp, casoSepseExistente };
}
