/* Recupera os picos febris e a hipotermia dos relatórios 2411 já arquivados (01/12/2026).

   Até aqui o banco só guardava 7 dias de sinais vitais. Agora a temperatura ≥ 38 °C ou < 36 °C
   fica 120 dias (SINAIS_VITAIS_RETENCAO_TEMPERATURA_DIAS) — este script relê os 2411 de
   importados/ e devolve ao banco (evolucoes.xlsx, aba sinais_vitais) essas medidas, com a mesma
   regra de mesclarSinaisVitais. Não muda mais nada.

   Uso:  PASTA_CCIH="/caminho/Dados CCIH" node scripts/recuperar-temperaturas-2411.js            (simulação)
         PASTA_CCIH="/caminho/Dados CCIH" node scripts/recuperar-temperaturas-2411.js --aplicar  (grava, com backup) */

const fs = require('fs');
const path = require('path');
const os = require('os');
const raiz = path.join(__dirname, '..');
global.XLSX = require(path.join(raiz, 'lib', 'xlsx.full.min.js'));
const esquemas = require(path.join(raiz, 'js', 'esquemas.js'));
global.ESQUEMAS = esquemas.ESQUEMAS;
Object.assign(global, { TIPOS_RELATORIO: esquemas.TIPOS_RELATORIO, CLASSES_TRIAGEM: esquemas.CLASSES_TRIAGEM,
  CLASSIFICACOES_CULTURA: esquemas.CLASSIFICACOES_CULTURA, SINONIMOS_CLASSIFICACAO: esquemas.SINONIMOS_CLASSIFICACAO });
const leitura = require(path.join(raiz, 'js', 'leitura.js'));
global.normalizarTexto = leitura.normalizarTexto;
global.linhaDeItens = leitura.linhaDeItens;
const imp = require(path.join(raiz, 'js', 'importacao.js'));
global.normalizarProntuario = imp.normalizarProntuario;

const PASTA = process.env.PASTA_CCIH || path.join(os.homedir(), 'Documentos', 'Dados CCIH HNSC');
const APLICAR = process.argv.includes('--aplicar');
const hoje = new Date().toISOString().slice(0, 10);

const lerBanco = nome => {
  const wb = XLSX.read(fs.readFileSync(path.join(PASTA, nome + '.xlsx')), { type: 'buffer' });
  const banco = {};
  wb.SheetNames.forEach(n => { banco[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { defval: '', raw: false }); });
  return { banco, abas: wb.SheetNames };
};

const dirImp = path.join(PASTA, 'importados');
const arquivos = [];
for (const mes of fs.readdirSync(dirImp)) {
  const dir = path.join(dirImp, mes);
  if (fs.statSync(dir).isDirectory()) fs.readdirSync(dir).filter(a => /-2411-/.test(a)).forEach(a => arquivos.push(path.join(dir, a)));
}
const medidas = [];
for (const a of arquivos.sort()) {
  const wb = XLSX.read(fs.readFileSync(a), { type: 'buffer', raw: true });
  const m = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
  const r = imp.lerSinaisVitaisTasy(m);
  if (r.reconhecido) medidas.push(...r.medidas.filter(x => imp.temperaturaCritica(x.Temp)));
}
console.log(`${arquivos.length} relatórios 2411 arquivados; ${medidas.length} medidas de temperatura ≥ 38 °C ou < 36 °C.`);

const { banco: evo, abas } = lerBanco('evolucoes');
const { banco: pac } = lerBanco('pacientes');
const antes = (evo.sinais_vitais || []).length;
const juntas = imp.mesclarSinaisVitais(medidas, evo.sinais_vitais || [], { pacientes: pac }, hoje);
const novas = juntas.length - antes;
const febres = juntas.filter(x => Number(x.Temp) >= 38).length, hipo = juntas.filter(x => imp.temperaturaCritica(x.Temp) && Number(x.Temp) < 36).length;
console.log(`sinais_vitais: ${antes} → ${juntas.length} (${novas >= 0 ? '+' : ''}${novas}); no banco: ${febres} picos ≥ 38 °C e ${hipo} hipotermias < 36 °C.`);
if (!APLICAR) { console.log('\nSIMULAÇÃO — nada gravado. Rode com --aplicar para gravar (com backup).'); process.exit(0); }

fs.mkdirSync(path.join(PASTA, 'backups'), { recursive: true });
const carimbo = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
fs.copyFileSync(path.join(PASTA, 'evolucoes.xlsx'), path.join(PASTA, 'backups', `evolucoes.backup-antes-temperaturas-${carimbo}.xlsx`));
evo.sinais_vitais = juntas;
const saida = XLSX.utils.book_new();
for (const [aba, colunas] of Object.entries(esquemas.ESQUEMAS.evolucoes.abas)) {
  const extras = [...new Set((evo[aba] || []).flatMap(o => Object.keys(o)))].filter(k => !colunas.includes(k) && !k.startsWith('_'));
  const todas = colunas.concat(extras);
  XLSX.utils.book_append_sheet(saida, XLSX.utils.json_to_sheet((evo[aba] || []).map(o => Object.fromEntries(todas.map(k => [k, o[k] == null ? '' : String(o[k])]))), { header: todas }), aba);
}
for (const aba of abas) if (!esquemas.ESQUEMAS.evolucoes.abas[aba]) XLSX.utils.book_append_sheet(saida, XLSX.utils.json_to_sheet(evo[aba]), aba);
fs.writeFileSync(path.join(PASTA, 'evolucoes.xlsx'), XLSX.write(saida, { type: 'buffer', bookType: 'xlsx', compression: true }));
console.log('Gravado. Backup em backups/.');
