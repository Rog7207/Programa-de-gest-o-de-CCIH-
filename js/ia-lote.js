/* ---- Análise noturna em lote (03/12/2026, desenho da CCIH) ----
   O aplicativo do hospital monta, para cada pendência (suspeita de IRAS a confirmar, curso de
   antibiótico na fila), um CASO sem identificação — código opaco, faixa clínica, fatos em dias
   relativos, janela de evoluções desidentificada — e CIFRA o pacote inteiro (AES-256-GCM) com
   uma chave que só o hospital e o consultório têm. Só a cifra sai: por POST ao Apps Script da
   conta da CCIH (caixa de correio no Drive). De madrugada o consultório baixa, decifra em
   memória, roda os fluxogramas (fluxos-anvisa.js / fluxo-atb.js) e devolve as respostas
   cifradas pelo mesmo caminho; nada fica no consultório. De manhã o aplicativo busca, decifra
   e guarda cada resposta em ia/<ID>.json, religando pelo código opaco.
   Funções puras (Node e navegador); a cifra usa WebCrypto (crypto.subtle) nos dois. */

const IA_LOTE_VERSAO = 1;

const _subtle = () => (typeof crypto !== 'undefined' && crypto.subtle) ? crypto.subtle : require('crypto').webcrypto.subtle;
const _randomBytes = n => { const b = new Uint8Array(n); (typeof crypto !== 'undefined' && crypto.getRandomValues ? crypto : require('crypto').webcrypto).getRandomValues(b); return b; };
/* no navegador, em pedaços: String.fromCharCode(...bytes) estoura a pilha com pacotes grandes */
const _b64 = bytes => {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return btoa(s);
};
const _deB64 = s => typeof Buffer !== 'undefined' ? new Uint8Array(Buffer.from(String(s), 'base64')) : Uint8Array.from(atob(String(s)), c => c.charCodeAt(0));

/* Chave nova (32 bytes, base64) — gerada uma vez, guardada em ia/chave.txt na pasta de dados do
   hospital e copiada à mão para o consultório. Nunca vai ao Drive nem ao git. */
function gerarChaveLote() { return _b64(_randomBytes(32)); }

async function _chave(chaveBase64, uso) {
  const bytes = _deB64(chaveBase64);
  if (bytes.length !== 32) throw new Error('Chave do lote inválida (precisa ter 32 bytes em base64).');
  return _subtle().importKey('raw', bytes, 'AES-GCM', false, [uso]);
}
/* objeto → { v, iv, dados } (base64), AES-256-GCM com IV aleatório de 12 bytes */
async function cifrarLote(objeto, chaveBase64) {
  const chave = await _chave(chaveBase64, 'encrypt');
  const iv = _randomBytes(12);
  const texto = new TextEncoder().encode(JSON.stringify(objeto));
  const cifrado = new Uint8Array(await _subtle().encrypt({ name: 'AES-GCM', iv }, chave, texto));
  return { v: IA_LOTE_VERSAO, iv: _b64(iv), dados: _b64(cifrado) };
}
async function decifrarLote(envelope, chaveBase64) {
  if (!envelope || !envelope.iv || !envelope.dados) throw new Error('Envelope do lote inválido.');
  const chave = await _chave(chaveBase64, 'decrypt');
  const aberto = await _subtle().decrypt({ name: 'AES-GCM', iv: _deB64(envelope.iv) }, chave, _deB64(envelope.dados));
  return JSON.parse(new TextDecoder().decode(aberto));
}

/* Bytes (um pedaço de arquivo) → { iv, dados } e volta — para levar o banco ao consultório pela
   mesma caixa de correio, cifrado com a mesma chave (04/12/2026). */
async function cifrarBytes(bytes, chaveBase64) {
  const chave = await _chave(chaveBase64, 'encrypt');
  const iv = _randomBytes(12);
  const cifrado = new Uint8Array(await _subtle().encrypt({ name: 'AES-GCM', iv }, chave, bytes));
  return { v: IA_LOTE_VERSAO, iv: _b64(iv), dados: _b64(cifrado) };
}
async function decifrarBytes(envelope, chaveBase64) {
  const chave = await _chave(chaveBase64, 'decrypt');
  return new Uint8Array(await _subtle().decrypt({ name: 'AES-GCM', iv: _deB64(envelope.iv) }, chave, _deB64(envelope.dados)));
}
const PEDACO_BANCO = 12 * 1024 * 1024;   /* 12 MB por POST (base64 +33% fica abaixo do limite do Apps Script) */

/* Código opaco do caso: SHA-256 de (sal da instalação + ID). O consultório só vê o código; o
   hospital religa porque guarda o mapa código → ID no próprio pacote local (nunca enviado). */
async function codigoDoCaso(sal, id) {
  const h = new Uint8Array(await _subtle().digest('SHA-256', new TextEncoder().encode(String(sal) + '|' + String(id))));
  return [...h.slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/* Os fatos que viajam: só o que o fluxograma usa, em dias relativos, sem identificação. As
   culturas levam germe, material, dia e antibiograma; nada de prontuário, atendimento, datas
   absolutas ou nomes. `fatos` é o objeto que montarEntradaIA/fatosDoFluxo (IRAS) ou
   fatosDoCursoIA (ATB) produzem. */
const CAMPOS_FATOS_PERMITIDOS = new Set(['faixa', 'faixaFonte', 'faixaTexto', 'cirurgiaNoPrazo', 'cirurgiaDescricao', 'diaCultura', 'diaEvento', 'diaDesdeChegada', 'chegadaOrigem', 'altaAnterior',
  'agenteNaHemocultura', 'agenteContaminante', 'agente', 'infeccaoAnterior', 'topografiaAtual', 'culturaMesmoSitioD1D2', 'hemoculturasMesmoGerme', 'outroSitioMesmoGerme', 'urocultura', 'cvc', 'svd', 'agravamento',
  'antibiotico', 'dias', 'diaInicio', 'origem', 'ehUTI', 'setor', 'ivSoAtual', 'ajusteRenal', 'culturas', 'concomitantes', 'atb90', 'mdr', 'internacao90', 'sexo', 'cirurgiaRecente', 'irasAberta',
  'cirurgiaNoInicio', 'febre24h', 'gruposAdmissao', 'sitiosCulturas', 'gestante', 'idoso', 'vm', 'culturaRespiratoria', 'faixaFonte', 'culturaAsseptica', 'culturaAssepticaTexto']);
function fatosParaOLote(fatos) {
  const saida = {};
  for (const [k, v] of Object.entries(fatos || {})) {
    if (!CAMPOS_FATOS_PERMITIDOS.has(k) || v === undefined) continue;
    saida[k] = v instanceof Map ? [...v.entries()] : Array.isArray(v) ? v.map(x => x && typeof x === 'object' && !(x instanceof Map) ? Object.fromEntries(Object.entries(x).map(([a, b]) => [a, b instanceof Map ? [...b.entries()] : b])) : x) : v;
  }
  /* datas absolutas que ainda sobrem (chegada, inicio, data da IRAS anterior) viram vazio */
  for (const k of ['chegada', 'inicio', 'data']) delete saida[k];
  if (saida.infeccaoAnterior) saida.infeccaoAnterior = { topografia: saida.infeccaoAnterior.topografia, dias: saida.infeccaoAnterior.dias, id: '[IRAS]' };
  if (saida.altaAnterior) saida.altaAnterior = { data: '[DATA]', setor: saida.altaAnterior.setor };
  if (saida.irasAberta) saida.irasAberta = String(saida.irasAberta).replace(/IRA-\d+/g, '[IRAS]');
  if (saida.cirurgiaRecente) saida.cirurgiaRecente = String(saida.cirurgiaRecente).replace(/\d{2}\/\d{2}\/\d{4}/g, '[DATA]');
  if (saida.cirurgiaNoInicio) saida.cirurgiaNoInicio = String(saida.cirurgiaNoInicio).replace(/\d{2}\/\d{2}\/\d{4}/g, '[DATA]');
  if (saida.cirurgiaDescricao) saida.cirurgiaDescricao = String(saida.cirurgiaDescricao).replace(/\d{2}\/\d{2}\/\d{4}/g, '[DATA]');
  if (Array.isArray(saida.culturas)) saida.culturas = saida.culturas.map(c => { const { data, id, ...resto } = c; return resto; });
  if (Array.isArray(saida.mdr)) saida.mdr = saida.mdr.map(m => typeof m === 'string' ? m.replace(/\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4}/g, '[DATA]') : { germe: m.germe, mecanismo: m.mecanismo });
  return saida;
}
/* De volta no hospital, Maps restauradas (antibiograma das culturas). */
function fatosDoLote(fatos) {
  const f = { ...(fatos || {}) };
  if (Array.isArray(f.culturas)) f.culturas = f.culturas.map(c => ({ ...c, antibiograma: Array.isArray(c.antibiograma) ? new Map(c.antibiograma) : c.antibiograma }));
  return f;
}

/* Um caso do pacote. `janela` já desidentificada. */
function casoDoLote(codigo, tipo, faixaClinica, fatos, janela, extras) {
  if (!['iras', 'atb', 'notif'].includes(tipo)) throw new Error('tipo do caso: iras, atb ou notif');
  return { codigo, tipo, faixa: faixaClinica, fatos: fatosParaOLote(fatos), janela: String(janela || ''), ...(extras || {}) };
}
/* ---- Culturas pendentes para o lote (pedido de 07/12/2026) ----
   Cultura positiva que a triagem automática não resolveu (StatusRevisao "pendente"), colhida nos
   últimos `dias`, de material que tem fluxograma (sangue → IPCS, urina → ITU, respiratório →
   PAV/pneumonia, ferida operatória → ISC). Devolve [{ cultura, ficha, topografia }]; a ficha é a
   que o fluxograma usa; a topografia é só o rótulo do caso sintético. Swab de vigilância e
   materiais sem sítio ficam de fora. */
const FICHA_DO_MATERIAL = [
  [/hemocult|sangue|ponta de cateter/, 'ipcs', 'Corrente sanguínea (IPCS)'],
  [/urocult|urina/, 'itu', 'Trato urinário (ITU)'],
  [/traqueal|escarro|broncoalveolar|aspirado|pleural|pulmon/, 'respiratoria', 'Respiratória (PAV/pneumonia)'],
  [/ferida operat|incis|sitio cirurg|secrecao de ferida|ferida/, 'isc', 'Sítio cirúrgico (ISC)']
];
function culturasParaOLote(culturas, hoje, dias) {
  const limite = new Date(Date.parse(String(hoje).slice(0, 10) + 'T00:00:00Z') - (dias || 20) * 864e5).toISOString().slice(0, 10);
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const saida = [];
  for (const c of culturas || []) {
    if (String(c.StatusRevisao || '') !== 'pendente' || !String(c.Microrganismo || '').trim()) continue;
    const d = String(c.DataColeta || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d < limite || d > String(hoje).slice(0, 10)) continue;
    const t = norm((c.Material || '') + ' ' + (c.Sitio || ''));
    if (/swab|vigilancia|leite|agua/.test(t)) continue;
    const f = FICHA_DO_MATERIAL.find(([re]) => re.test(t));
    if (!f) continue;
    saida.push({ cultura: c, ficha: f[1], topografia: f[2] });
  }
  return saida;
}

/* Pacote inteiro; `casos` já sem identificação. A data é só o dia (sem hora) para não carimbar. */
function pacoteDoLote(casos, instalacao) {
  return { v: IA_LOTE_VERSAO, instalacao: String(instalacao || 'ccih'), dia: new Date().toISOString().slice(0, 10), casos: casos || [] };
}
/* Conferência antes de cifrar: nenhum campo de identificação pode ter sobrado. */
function conferirPacoteLimpo(pacote) {
  const proibidos = /prontu[aá]rio|atendimento|"nome"|cpf|telefone|@/i;
  const texto = JSON.stringify(pacote);
  const problemas = [];
  if (/"(Prontuario|Atendimento|Nome|Telefone|CPF|ID_IRAS|ID_Cultura|ID_Prescricao)"/.test(texto)) problemas.push('campo de identificação no pacote');
  if (/\b\d{6,}\b/.test(texto.replace(/"codigo":"[0-9a-f]+"/g, ''))) problemas.push('número longo (prontuário/atendimento?) no pacote');
  if (/\b\d{4}-\d{2}-\d{2}\b/.test(texto.replace(/"dia":"\d{4}-\d{2}-\d{2}"/, ''))) problemas.push('data absoluta no pacote');
  void proibidos;
  return problemas;
}

/* Chave derivada de uma SENHA (03/12/2026, pedido da CCIH: mais simples que transportar a chave):
   PBKDF2-SHA256, 200.000 iterações, sal fixo da instalação. A mesma frase nos dois lados dá a
   mesma chave; trocar a frase troca a chave. */
async function chaveDeSenha(senha, sal) {
  const material = await _subtle().importKey('raw', new TextEncoder().encode(String(senha).trim()), 'PBKDF2', false, ['deriveBits']);
  const bits = await _subtle().deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(sal || 'ccih-analise-noturna'), iterations: 200000, hash: 'SHA-256' }, material, 256);
  return _b64(new Uint8Array(bits));
}

/* ---- Levar a chave do lote ao consultório sem canal seguro (03/12/2026) ----
   O consultório gera um par RSA-OAEP e publica a chave PÚBLICA (pode ir por qualquer canal). No
   hospital, o app cifra a chave AES do lote com ela; o resultado (base64) pode viajar pelo chat ou
   e-mail — só a chave privada do consultório abre. */
async function cifrarChaveParaConsultorio(chaveLoteBase64, publicaSpkiBase64) {
  const pub = await _subtle().importKey('spki', _deB64(publicaSpkiBase64), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const cifrada = new Uint8Array(await _subtle().encrypt({ name: 'RSA-OAEP' }, pub, new TextEncoder().encode(String(chaveLoteBase64).trim())));
  return _b64(cifrada);
}
async function gerarParConsultorio() {
  const par = await _subtle().generateKey({ name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt']);
  return { publica: _b64(new Uint8Array(await _subtle().exportKey('spki', par.publicKey))), privada: _b64(new Uint8Array(await _subtle().exportKey('pkcs8', par.privateKey))) };
}
async function abrirChaveNoConsultorio(cifradaBase64, privadaPkcs8Base64) {
  const priv = await _subtle().importKey('pkcs8', _deB64(privadaPkcs8Base64), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt']);
  return new TextDecoder().decode(await _subtle().decrypt({ name: 'RSA-OAEP' }, priv, _deB64(cifradaBase64)));
}

/* Resposta do consultório para um caso: o relatório do fluxograma (decisão, caminho, perguntas
   feitas) — sem o texto da janela. */
function respostaDoLote(codigo, tipo, relatorio) {
  const { janelaTexto, ...rel } = relatorio || {};
  return { codigo, tipo, relatorio: rel, em: new Date().toISOString().slice(0, 16).replace('T', ' ') };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { culturasParaOLote, FICHA_DO_MATERIAL, IA_LOTE_VERSAO, gerarChaveLote, cifrarLote, decifrarLote, codigoDoCaso, fatosParaOLote, fatosDoLote, casoDoLote, pacoteDoLote, conferirPacoteLimpo, respostaDoLote, CAMPOS_FATOS_PERMITIDOS, chaveDeSenha, cifrarBytes, decifrarBytes, PEDACO_BANCO, cifrarChaveParaConsultorio, gerarParConsultorio, abrirChaveNoConsultorio };
}
