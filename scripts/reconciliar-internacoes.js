/* Simula (ou aplica, com --aplicar) a reconciliação das internações pelas passagens — ver
   reconciliarInternacoes em js/importacao.js. Uso:
     node scripts/reconciliar-internacoes.js "/caminho/Dados CCIH" [--hoje=AAAA-MM-DD] [--aplicar]
   Sem --aplicar só imprime o que faria (contagens e exemplos). Com --aplicar regrava pacientes.xlsx
   (aba internacoes), preservando as outras abas. */
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..');
global.XLSX = require(path.join(raiz, 'lib', 'xlsx.full.min.js'));
const esquemas = require(path.join(raiz, 'js', 'esquemas.js')); Object.assign(global, { ESQUEMAS: esquemas.ESQUEMAS });
const leitura = require(path.join(raiz, 'js', 'leitura.js')); global.normalizarTexto = leitura.normalizarTexto;
const imp = require(path.join(raiz, 'js', 'importacao.js'));
const PASTA = process.argv[2];
const arg = n => { const a = process.argv.find(x => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : ''; };
if (!PASTA || !fs.existsSync(path.join(PASTA, 'pacientes.xlsx'))) { console.error('informe a pasta de dados'); process.exit(2); }
const ler = nome => { const wb = XLSX.read(fs.readFileSync(path.join(PASTA, nome)), { type: 'buffer' }); const o = {}; for (const s of wb.SheetNames) o[s] = XLSX.utils.sheet_to_json(wb.Sheets[s], { defval: '', raw: false }); return { wb, abas: o }; };
const pac = ler('pacientes.xlsx'), den = ler('denominadores.xlsx');
const cir = fs.existsSync(path.join(PASTA, 'cirurgias.xlsx')) ? ler('cirurgias.xlsx').abas.cirurgias : [];
const hoje = arg('hoje') || new Date().toISOString().slice(0, 10);
const r = imp.reconciliarInternacoes(pac.abas.internacoes, den.abas.passagem_setor, { hoje, cirurgias: cir });
const abertasAntes = pac.abas.internacoes.filter(i => !String(i.DataAlta || '').trim()).length;
const abertasDepois = r.internacoes.filter(i => !String(i.DataAlta || '').trim()).length;
console.log(`hoje = ${hoje} · ${pac.abas.internacoes.length} internações, ${den.abas.passagem_setor.length} passagens`);
console.log(`data de internação recuada para a 1ª passagem: ${r.dataInternacaoCorrigida}`);
console.log(`alta adiada (estava antes da última passagem fechada): ${r.altasAdiadas}`);
console.log(`alta inferida pela saída da última unidade (2536): ${r.altasPorSaida}`);
console.log(`alta inferida pela ausência do censo: ${r.altasPorAusencia}`);
console.log(`internações abertas: ${abertasAntes} → ${abertasDepois}`);
console.log('exemplos:'); for (const e of r.exemplos) console.log('  ' + e);
if (process.argv.includes('--aplicar')) {
  pac.wb.Sheets.internacoes = XLSX.utils.json_to_sheet(r.internacoes, { header: ESQUEMAS.pacientes.abas.internacoes });
  fs.writeFileSync(path.join(PASTA, 'pacientes.xlsx'), XLSX.write(pac.wb, { type: 'buffer', bookType: 'xlsx' }));
  console.log('pacientes.xlsx regravado');
}
