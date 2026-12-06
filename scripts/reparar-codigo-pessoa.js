/* Simula (ou aplica, com --aplicar) o reparo do código de pessoa do 2536 gravado como prontuário
   — ver repararCodigoPessoa em js/importacao.js (06/12/2026). Uso:
     node scripts/reparar-codigo-pessoa.js "/caminho/Dados CCIH" [--aplicar]
   Lê TODOS os bancos com coluna Prontuario; sem --aplicar só imprime contagens e exemplos. Com
   --aplicar regrava os arquivos alterados (preservando as outras abas), depois de copiar os
   originais para backups/reparar-codigo-pessoa/. */
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..');
global.XLSX = require(path.join(raiz, 'lib', 'xlsx.full.min.js'));
const esquemas = require(path.join(raiz, 'js', 'esquemas.js')); Object.assign(global, { ESQUEMAS: esquemas.ESQUEMAS });
const leitura = require(path.join(raiz, 'js', 'leitura.js')); global.normalizarTexto = leitura.normalizarTexto;
const imp = require(path.join(raiz, 'js', 'importacao.js'));
const PASTA = process.argv[2];
if (!PASTA || !fs.existsSync(path.join(PASTA, 'pacientes.xlsx'))) { console.error('informe a pasta de dados'); process.exit(2); }
const wbs = {}, bancos = {};
for (const [nome, esq] of Object.entries(ESQUEMAS)) {
  const arq = path.join(PASTA, esq.arquivo);
  if (!fs.existsSync(arq)) continue;
  const wb = XLSX.read(fs.readFileSync(arq), { type: 'buffer' });
  wbs[nome] = wb; bancos[nome] = {};
  for (const s of wb.SheetNames) bancos[nome][s] = XLSX.utils.sheet_to_json(wb.Sheets[s], { defval: '' });
}
const antes = JSON.stringify(Object.fromEntries(Object.entries(bancos).map(([n, b]) => [n, Object.fromEntries(Object.entries(b).map(([a, l]) => [a, l.length]))])));
const r = imp.repararCodigoPessoa(bancos);
console.log(`códigos do 2536 no banco: ${r.codigos}`);
console.log(`passagens com Prontuario → CodigoPessoa: ${r.passagensMovidas}`);
console.log(`internações: ${r.internacoesFundidas} fundidas na do censo, ${r.internacoesRenumeradas} renumeradas, ${r.internacoesProvisorias} viraram AT-<atendimento>`);
console.log(`cadastro: ${r.cadastrosRemovidos} removidos (já havia o prontuário), ${r.cadastrosRenumerados} renumerados, ${r.cadastrosPendentes} pendentes (sem censo ainda)`);
console.log('registros religados:', r.registros, `· pendentes: ${r.registrosPendentes}`);
console.log('exemplos:'); for (const e of r.exemplos) console.log('  ' + e);
const depois = Object.fromEntries(Object.entries(bancos).map(([n, b]) => [n, Object.fromEntries(Object.entries(b).map(([a, l]) => [a, l.length]))]));
const antesO = JSON.parse(antes);
for (const n of Object.keys(depois)) for (const a of Object.keys(depois[n])) if (depois[n][a] !== antesO[n][a]) console.log(`  ${n}.${a}: ${antesO[n][a]} → ${depois[n][a]} linhas`);
if (process.argv.includes('--aplicar')) {
  const dir = path.join(PASTA, 'backups', 'reparar-codigo-pessoa'); fs.mkdirSync(dir, { recursive: true });
  const tocados = new Set(['pacientes', 'denominadores', ...Object.keys(r.registros).map(k => k.split('.')[0])]);
  for (const nome of tocados) {
    if (!wbs[nome]) continue;
    fs.copyFileSync(path.join(PASTA, ESQUEMAS[nome].arquivo), path.join(dir, ESQUEMAS[nome].arquivo));
    for (const aba of Object.keys(bancos[nome])) wbs[nome].Sheets[aba] = XLSX.utils.json_to_sheet(bancos[nome][aba], { header: (ESQUEMAS[nome].abas || {})[aba] });
    fs.writeFileSync(path.join(PASTA, ESQUEMAS[nome].arquivo), XLSX.write(wbs[nome], { type: 'buffer', bookType: 'xlsx' }));
    console.log(`${ESQUEMAS[nome].arquivo} regravado (backup em backups/reparar-codigo-pessoa/)`);
  }
}
