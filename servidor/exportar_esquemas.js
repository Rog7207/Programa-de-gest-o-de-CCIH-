/* Exporta os esquemas do aplicativo (js/esquemas.js) para JSON — o servidor de teste monta as
   tabelas a partir DELES, sem duplicar a definição. Só lê; não muda nada no aplicativo.
   Uso: node servidor/exportar_esquemas.js  → servidor/esquemas.json */
const fs = require('fs');
const path = require('path');
const { ESQUEMAS } = require(path.join(__dirname, '..', 'js', 'esquemas.js'));
const saida = {};
for (const [nome, e] of Object.entries(ESQUEMAS)) {
  saida[nome] = { arquivo: e.arquivo, arquivoMorto: !!e.arquivoMorto, abas: e.abas };
}
fs.writeFileSync(path.join(__dirname, 'esquemas.json'), JSON.stringify(saida, null, 1));
console.log(`${Object.keys(saida).length} bancos exportados para servidor/esquemas.json`);
