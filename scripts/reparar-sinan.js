/* Completa as notificações do SINAN já importadas (sinan.xlsx) a partir dos exports NINDINET
   guardados em importados/: datas, agravo mapeado, classificação, evolução e prontuário (nome +
   nascimento no cadastro). Mesma regra da reimportação pela aba Importar (04/12/2026); serve
   para rodar de uma vez sobre uma pasta de dados, em Node.
   Uso: node scripts/reparar-sinan.js "/caminho/Dados CCIH"   (--importados=/outra/pasta para os .dbf) */
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..');
global.XLSX = require(path.join(raiz, 'lib', 'xlsx.full.min.js'));
const esquemas = require(path.join(raiz, 'js', 'esquemas.js'));
Object.assign(global, { ESQUEMAS: esquemas.ESQUEMAS });
const leitura = require(path.join(raiz, 'js', 'leitura.js'));
global.normalizarTexto = leitura.normalizarTexto;
const imp = require(path.join(raiz, 'js', 'importacao.js'));
global.normalizarProntuario = imp.normalizarProntuario; global.normalizarData = imp.normalizarData; global.textoEvolucaoNormalizado = imp.textoEvolucaoNormalizado;
const notif = require(path.join(raiz, 'js', 'notificaveis.js'));
const PASTA = process.argv[2];
const arg = n => { const a = process.argv.find(x => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : ''; };
const IMPORTADOS = arg('importados') || path.join(PASTA, 'importados');
if (!PASTA || !fs.existsSync(path.join(PASTA, 'sinan.xlsx'))) { console.error('informe a pasta de dados (com sinan.xlsx)'); process.exit(2); }
const dbfs = [];
(function achar(d) { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) achar(p); else if (/\.dbf$/i.test(n)) dbfs.push(p); } })(IMPORTADOS);
console.log(`${dbfs.length} export(s) NINDINET em ${IMPORTADOS}`);
const lidas = new Map();
for (const f of dbfs.sort()) {
  const wb = XLSX.read(fs.readFileSync(f), { type: 'buffer', cellDates: true });
  for (const n of wb.SheetNames) {
    const r = notif.lerNotificacoesSinan(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }));
    if (r.reconhecido) { for (const l of r.linhas) if (l.NumeroSinan) lidas.set(String(l.NumeroSinan), l); console.log(`  ${path.basename(f)}: ${r.linhas.length} notificações`); }
  }
}
const ler = nome => { const wb = XLSX.read(fs.readFileSync(path.join(PASTA, nome)), { type: 'buffer' }); const o = {}; for (const s of wb.SheetNames) o[s] = XLSX.utils.sheet_to_json(wb.Sheets[s], { defval: '', raw: false }); return { wb, abas: o }; };
const pac = ler('pacientes.xlsx').abas.pacientes || [];
const porNomeNasc = new Map(), porNome = new Map(), dup = new Set();
for (const p of pac) { const nome = normalizarTexto(p.Nome), nasc = String(p.DataNascimento || '').slice(0, 10); if (!nome) continue; if (nasc) porNomeNasc.set(nome + '|' + nasc, p.Prontuario); if (porNome.has(nome)) dup.add(nome); else porNome.set(nome, p.Prontuario); }
const resolver = (nome, nasc) => { const n = normalizarTexto(nome), d = String(nasc || '').slice(0, 10); return porNomeNasc.get(n + '|' + d) || (!dup.has(n) ? porNome.get(n) : '') || ''; };
const sin = ler('sinan.xlsx');
const notifs = sin.abas.notificacoes || [];
let completadas = 0, identificadas = 0, semExport = 0;
for (const ja of notifs) {
  const n = lidas.get(String(ja.NumeroSinan)); if (!n) { semExport++; continue; }
  let mudou = false;
  for (const [k, v] of [['DataNotificacao', n.DataNotificacao], ['DataSintomas', n.DataSintomas], ['Classificacao', n.Classificacao], ['Evolucao', n.Evolucao], ['Prazo', n.Prazo]]) if (v && !String(ja[k] || '').trim()) { ja[k] = v; mudou = true; }
  if (n.Agravo && !/^CID /.test(n.Agravo) && /^CID /.test(String(ja.Agravo || ''))) { ja.Agravo = n.Agravo; mudou = true; }
  if (!String(ja.Prontuario || '').trim()) { const p2 = normalizarProntuario(resolver(n.NomePaciente, n.Nascimento)); if (p2) { ja.Prontuario = p2; ja.Identificado = 'sim'; identificadas++; mudou = true; } }
  if (mudou) completadas++;
}
console.log(`${notifs.length} notificações no banco · ${completadas} completadas · ${identificadas} passaram a ter prontuário · ${semExport} sem export correspondente`);
if (completadas) {
  const ws = XLSX.utils.json_to_sheet(notifs, { header: ESQUEMAS.sinan.abas.notificacoes });
  sin.wb.Sheets.notificacoes = ws;
  fs.writeFileSync(path.join(PASTA, 'sinan.xlsx'), XLSX.write(sin.wb, { type: 'buffer', bookType: 'xlsx' }));
  console.log('sinan.xlsx regravado');
}
