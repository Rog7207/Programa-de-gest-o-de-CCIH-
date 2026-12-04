/* Chave do lote sem canal seguro (03/12/2026):
     node servidor/ia-lote-chave.js --gerar            gera o par RSA; guarda a privada em dados/ia-lote-privada.txt e imprime a PÚBLICA (pode ir por qualquer canal)
     node servidor/ia-lote-chave.js --receber <base64> abre a chave do lote cifrada no app do hospital e grava IA_LOTE_CHAVE em dados/ia-lote.env */
const fs = require('fs'), path = require('path');
const lote = require(path.join(__dirname, '..', 'js', 'ia-lote.js'));
const dados = path.join(__dirname, 'dados'); fs.mkdirSync(dados, { recursive: true });
const privArq = path.join(dados, 'ia-lote-privada.txt'), envArq = path.join(dados, 'ia-lote.env');
(async () => {
  if (process.argv.includes('--gerar')) {
    const par = await lote.gerarParConsultorio();
    fs.writeFileSync(privArq, par.privada, { mode: 0o600 });
    console.log('Chave PÚBLICA do consultório (cole no app do hospital, Configurações → Análise noturna):\n' + par.publica);
    return;
  }
  const i = process.argv.indexOf('--receber');
  if (i > 0 && process.argv[i + 1]) {
    const chave = await lote.abrirChaveNoConsultorio(process.argv[i + 1].trim(), fs.readFileSync(privArq, 'utf-8').trim());
    let env = fs.existsSync(envArq) ? fs.readFileSync(envArq, 'utf-8') : '';
    env = env.replace(/^IA_LOTE_CHAVE=.*$/m, '').trimEnd() + '\nIA_LOTE_CHAVE=' + chave + '\n';
    fs.writeFileSync(envArq, env, { mode: 0o600 });
    console.log('chave do lote recebida (' + chave.length + ' caracteres) e gravada em dados/ia-lote.env');
    return;
  }
  console.log('uso: --gerar | --receber <base64>');
})().catch(e => { console.error(e.message); process.exit(1); });
