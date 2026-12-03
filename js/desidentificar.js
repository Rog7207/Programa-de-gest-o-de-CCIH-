/* ---- Desidentificação do texto clínico antes de sair do hospital (03/12/2026) ----
   O que o modelo lê é texto livre, e ele carrega identificação indireta: nome do paciente no
   corpo da evolução, assinaturas ("R1CM Fulana de Tal", "Dr. Beltrano"), CPF, telefone, números
   de prontuário/atendimento, datas. Antes de cifrar o pacote da análise noturna, tudo isso sai.
   É pseudonimização determinística, não anonimato absoluto — o texto clínico continua dado
   pessoal (LGPD); por isso o pacote só viaja cifrado e o consultório não guarda nada.
   Também define a FAIXA CLÍNICA que viaja junto (único dado demográfico):
   adulto | crianca | idoso | gestante. Puro (Node). */

const _semAcentoD = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');

/* Partículas que não identificam ninguém: ficam fora da lista de tokens do nome. */
const _PARTICULAS_NOME = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'di', 'del', 'della', 'van', 'von', 'la', 'le']);
/* títulos sem distinguir maiúsculas (o resto da expressão distingue, para só apagar nomes
   capitalizados e não o texto clínico que vem depois do título) */
const _ci = str => str.replace(/[a-z]/g, ch => `[${ch.toUpperCase()}${ch}]`);
const TITULOS_RE = '(?:' + ['dr', 'dra', 'doutor', 'doutora', 'residente', 'acad', 'academico', 'academica', 'interno', 'interna', 'enf', 'enfa', 'enfermeiro', 'enfermeira', 'tec', 'tecnico', 'tecnica',
  'fisio', 'fisioterapeuta', 'nutri', 'nutricionista', 'psic', 'psicologo', 'psicologa', 'farm', 'farmaceutico', 'farmaceutica', 'assistente social', 'precep', 'preceptor', 'preceptora', 'staff', 'plantonista', 'prof', 'professor', 'professora']
  .map(_ci).join('|') + '|[Rr][1-6](?:\\s?[A-Za-z]{1,4})?)';

/* Apaga do texto: (1) os tokens do nome do paciente (≥ 3 letras, qualquer ordem, com ou sem
   acento), (2) nomes após títulos profissionais, (3) CPF, telefones, números longos (prontuário,
   atendimento, cartão), e-mails, (4) datas por extenso ou dd/mm/aaaa. Devolve o texto limpo. */
function desidentificarTexto(texto, opcoes) {
  const op = opcoes || {};
  let t = String(texto || '');
  /* 1) nome do paciente, token a token (com e sem acento) */
  const tokens = String(op.nomePaciente || '').split(/\s+/).map(x => x.trim()).filter(x => x.length >= 3 && !_PARTICULAS_NOME.has(x.toLowerCase()));
  for (const tk of tokens) {
    const semAc = _semAcentoD(tk);
    const padrao = [...semAc].map(ch => /[a-z]/i.test(ch) ? `[${ch}${_acentos(ch)}]` : ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('');
    t = t.replace(new RegExp(`(?<![A-Za-zÀ-ú])${padrao}(?![A-Za-zÀ-ú])`, 'gi'), '[PACIENTE]');
  }
  /* 2) nome depois de título profissional: até 5 palavras capitalizadas (ou em CAIXA ALTA) */
  t = t.replace(new RegExp(`(^|[^A-Za-zÀ-ú])(${TITULOS_RE})(\\.?)\\s*[:\\-]?\\s+((?:[A-ZÀ-Ú][a-zà-ú]+|[A-ZÀ-Ú]{2,})(?:\\s+(?:de|da|do|das|dos|e|[A-ZÀ-Ú][a-zà-ú]+|[A-ZÀ-Ú]{2,})){0,5})`, 'g'),
    (m, antes, titulo, ponto) => `${antes}${titulo}${ponto} [NOME]`);
  /* nome ANTES do papel: "Gabriel Fischer Staff", "Fulana de Tal R2", "Beltrano Médico", "Sicrana CRM 12345" */
  t = t.replace(/(^|[^A-Za-zÀ-ú\]])((?:[A-ZÀ-Ú][a-zà-ú]{2,})(?:\s+(?:de|da|do|das|dos|e|[A-ZÀ-Ú][a-zà-ú]{2,})){1,4})(?=\s*[,\-–]?\s*(?:Staff|STAFF|CRM|COREN|CREFITO|CRN|CRF|Residente|R[1-6]\b|M[eé]dic[oa]\b|Enfermeir[oa]\b|Preceptor|Acad[eê]mic|Fisioterapeuta|Nutricionista|Farmac[eê]utic|Psic[oó]log|Plantonista)\b)/g, '$1[NOME]');
  /* número de registro profissional */
  t = t.replace(/\b(CRM|COREN|CREFITO|CRN|CRF|CRP)(?:[\s\-\/]*[A-Z]{2})?\s*[:\-]?\s*\d{3,7}\b/g, '$1 [N]');
  /* "Médico responsável: Fulano de Tal", "Assinado por Fulano" */
  t = t.replace(/((?:m[eé]dic[oa]|respons[aá]vel|assinad[oa] por|evolu[cç][aã]o por|autor|avaliador)\s*[:\-]\s*)((?:[A-ZÀ-Ú][a-zà-ú]+|[A-ZÀ-Ú]{2,})(?:\s+(?:de|da|do|das|dos|e|[A-ZÀ-Ú][a-zà-ú]+|[A-ZÀ-Ú]{2,})){0,5})/g, '$1[NOME]');
  /* 3) identificadores */
  t = t.replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[CPF]');
  t = t.replace(/\(?\b\d{2}\)?\s?9?\d{4}-?\d{4}\b/g, '[TELEFONE]');
  t = t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[EMAIL]');
  t = t.replace(/\b(?:prontu[aá]rio|atendimento|registro|matr[ií]cula|cart[aã]o|cns|sus)\s*(?:n[º°.]?)?\s*[:\-]?\s*\d{4,}\b/gi, m => m.replace(/\d{4,}/, '[N]'));
  t = t.replace(/\b\d{6,}\b/g, '[N]');
  /* 4) datas (o pacote já traz os dias como Dn) */
  t = t.replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, '[DATA]');
  t = t.replace(/\b\d{4}-\d{2}-\d{2}\b/g, '[DATA]');
  t = t.replace(/\b\d{1,2}\s+de\s+(?:janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?:\s+de\s+\d{4})?\b/gi, '[DATA]');
  return t;
}
function _acentos(ch) {
  const m = { a: 'áàâãä', e: 'éèêë', i: 'íìîï', o: 'óòôõö', u: 'úùûü', c: 'ç', n: 'ñ' };
  const base = ch.toLowerCase();
  return (m[base] || '') + (m[base] || '').toUpperCase();
}

/* Faixa clínica do pacote (adulto | crianca | idoso | gestante), a partir da faixa etária da NT
   (criterios-anvisa.js), da idade quando escrita e de sinais de gestação/puerpério no texto ou
   no setor. Gestante prevalece sobre adulto; criança é qualquer faixa pediátrica. */
function faixaClinica(faixaEtariaResultado, textos, setores) {
  const f = (faixaEtariaResultado || {}).faixa || 'adulto';
  if (['neonatal', 'lactente', 'crianca_ate3', 'crianca', 'pediatrica_sem_idade'].includes(f)) return 'crianca';
  const t = _semAcentoD((textos || []).join('\n') + '\n' + (setores || []).join(' | ')).toLowerCase();
  if (/\bgestante|\bgestacao|\bgesta\b|g\d+p\d+|\bpuerper|\bpos.?parto|\bobstetr|maternidade|\big\s*\d{1,2}\s*(?:sem|s\b)|\bdum\b|\bcesare/.test(t)) return 'gestante';
  const idade = parseInt(String((faixaEtariaResultado || {}).idade || '').replace(/\D/g, ''), 10);
  if (/anos/.test(String((faixaEtariaResultado || {}).idade || '')) && idade >= 60) return 'idoso';
  return 'adulto';
}
const ROTULO_FAIXA_CLINICA = { adulto: 'adulto', crianca: 'criança', idoso: 'idoso (≥ 60 anos)', gestante: 'gestante / puérpera' };

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { desidentificarTexto, faixaClinica, ROTULO_FAIXA_CLINICA, TITULOS_RE };
}
