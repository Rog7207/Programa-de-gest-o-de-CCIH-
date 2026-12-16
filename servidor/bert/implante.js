/* Triagem global de IRAS — diz, para cada cirurgia recebida em JSON pela entrada padrão, se é
   cirurgia com prótese/implante (janela de 90 dias) ou se nem é cirurgia, usando a MESMA regra da
   vigilância pós-alta do aplicativo (categoriaDeVigilancia em js/importacao.js). */
const path = require('path'); const raiz = path.join(__dirname, '..', '..', 'js');
const esquemas = require(path.join(raiz, 'esquemas.js')); const leitura = require(path.join(raiz, 'leitura.js'));
Object.assign(global, { TIPOS_RELATORIO: esquemas.TIPOS_RELATORIO, CLASSIFICACOES_CULTURA: esquemas.CLASSIFICACOES_CULTURA, SINONIMOS_CLASSIFICACAO: esquemas.SINONIMOS_CLASSIFICACAO,
  CLASSES_TRIAGEM: esquemas.CLASSES_TRIAGEM, normalizarTexto: leitura.normalizarTexto, linhaDeItens: leitura.linhaDeItens });
const imp = require(path.join(raiz, 'importacao.js'));
let s = ''; process.stdin.on('data', d => s += d).on('end', () => console.log(JSON.stringify(JSON.parse(s).map(c => imp.categoriaDeVigilancia(c)))));
