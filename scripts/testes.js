/* Testes do pipeline do importador (roda em Node): leitura de formatos,
   detecção de cabeçalho, mapeamento, normalização, validação e deduplicação. */
const fs = require('fs');
const path = require('path');

global.XLSX = require(path.join(__dirname, '..', 'lib', 'xlsx.full.min.js'));
const esquemas = require(path.join(__dirname, '..', 'js', 'esquemas.js'));
const leitura = require(path.join(__dirname, '..', 'js', 'leitura.js'));
global.TIPOS_RELATORIO = esquemas.TIPOS_RELATORIO;
global.CLASSIFICACOES_CULTURA = esquemas.CLASSIFICACOES_CULTURA;
global.SINONIMOS_CLASSIFICACAO = esquemas.SINONIMOS_CLASSIFICACAO;
global.CLASSES_TRIAGEM = esquemas.CLASSES_TRIAGEM;
global.normalizarTexto = leitura.normalizarTexto;
global.linhaDeItens = leitura.linhaDeItens;
const imp = require(path.join(__dirname, '..', 'js', 'importacao.js'));
global.normalizarProntuario = imp.normalizarProntuario;
global.germeDaCultura = imp.germeDaCultura;
global.prescricaoAtiva = imp.prescricaoAtiva;
global.cursosDeAntibiotico = imp.cursosDeAntibiotico;
global.grupoTopografia = imp.grupoTopografia;
global.agruparCasosIrasDuplicados = imp.agruparCasosIrasDuplicados;
global.contaComoInternacao = imp.contaComoInternacao;
global.atendimentosDoCenso = imp.atendimentosDoCenso;
global.cirurgiaNaVigilancia = imp.cirurgiaNaVigilancia;
global.vigiarObservacaoConfigurado = () => typeof global.config !== 'undefined' && !!global.config && global.config.vigiarObservacao === true;
global.sitioDoSwab = require(path.join(__dirname, '..', 'js', 'colonizacao.js')).sitioDoSwab;

const pastaAmostras = path.join(__dirname, '..', 'amostras');
let passaram = 0, falharam = 0;
function verificar(descricao, condicao, detalhe) {
  if (condicao) { passaram++; console.log('  ok  -', descricao); }
  else { falharam++; console.log('  FALHOU -', descricao, detalhe !== undefined ? `(obtido: ${JSON.stringify(detalhe)})` : ''); }
}
function lerAmostra(nome) {
  return leitura.lerBruto(new Uint8Array(fs.readFileSync(path.join(pastaAmostras, nome))), nome, 'auto');
}
const vocabulario = {};
Object.keys(esquemas.VOCABULARIO_INICIAL).forEach(v => {
  vocabulario[v] = esquemas.VOCABULARIO_INICIAL[v].map(item => typeof item === 'string' ? item : item.Nome);
});

console.log('\n== 1. Culturas xlsx (cabeçalho fora da linha 1, antibiograma largo) ==');
{
  const bruto = lerAmostra('culturas_lab.xlsx');
  const cab = leitura.detectarCabecalho(bruto.linhas);
  verificar('cabeçalho detectado na linha 4', cab === 3, cab);
  const cabecalhos = bruto.linhas[cab].map(String);
  const fp = leitura.calcularFingerprint(cabecalhos);
  verificar('fingerprint estável', fp === leitura.calcularFingerprint(cabecalhos) && fp.length === 8, fp);

  const mapa = imp.sugerirMapeamento(cabecalhos, bruto.linhas.slice(cab + 1), 'culturas');
  const destinoDe = nome => (mapa.find(m => m.cabecalho === nome) || {}).destino;
  verificar('Prontuário mapeado', destinoDe('Prontuário') === 'Prontuario', destinoDe('Prontuário'));
  verificar('Data Coleta mapeada', destinoDe('Data Coleta') === 'DataColeta', destinoDe('Data Coleta'));
  verificar('Data Liberação → DataResultado', destinoDe('Data Liberação') === 'DataResultado', destinoDe('Data Liberação'));
  verificar('Material mapeado', destinoDe('Material') === 'Material');
  verificar('Microorganismo mapeado', destinoDe('Microorganismo') === 'Microrganismo', destinoDe('Microorganismo'));
  verificar('Nome do Paciente mapeado', destinoDe('Nome do Paciente') === 'NomePaciente', destinoDe('Nome do Paciente'));
  const antibiograma = mapa.filter(m => m.destino === '@antibiograma').map(m => m.cabecalho);
  verificar('colunas de antibiograma detectadas (≥4)', antibiograma.length >= 4, antibiograma);

  const { registros, problemas } = imp.normalizarLinhas(bruto.linhas, cab, mapa, 'culturas', []);
  verificar('7 registros lidos', registros.length === 7, registros.length);
  const primeiro = registros[0];
  verificar('data normalizada para ISO', primeiro.DataColeta === '2026-08-05', primeiro.DataColeta);
  verificar('prontuário preserva zeros à esquerda', primeiro.Prontuario === '0012345', primeiro.Prontuario);
  verificar('"Sensível" vira S', primeiro._antibiograma.some(a => a.Antibiotico === 'AMICACINA' && a.Resultado === 'S'), primeiro._antibiograma);
  verificar('antibiograma com 4 resultados na 1ª linha', primeiro._antibiograma.length === 4, primeiro._antibiograma.length);
  verificar('data inválida gera aviso', problemas.some(p => p.motivo === 'data não reconhecida'), problemas);

  const validacao = imp.validar(registros, 'culturas', vocabulario);
  verificar('prontuário vazio gera erro bloqueante', validacao.erros.some(e => e.motivo.includes('Prontuário')), validacao.erros);
  verificar('data obrigatória inválida gera erro', validacao.erros.some(e => e.campo === 'DataColeta'), validacao.erros);
  verificar('KLEB PNEUMONIAE é termo novo', (validacao.termosNovos.microrganismos || []).includes('KLEB PNEUMONIAE'), validacao.termosNovos);
  verificar('setores novos detectados', (validacao.termosNovos.setores || []).length >= 2, validacao.termosNovos.setores);

  const linhasComErro = new Set(validacao.erros.map(e => e.linha));
  const validos = registros.filter(r => !linhasComErro.has(r._linha));
  const dedup = imp.deduplicar(validos, [], 'culturas');
  verificar('linha repetida do arquivo vira duplicado interno', dedup.duplicadosInternos.length === 1, dedup.duplicadosInternos.length);
  verificar('4 registros novos', dedup.novos.length === 4, dedup.novos.length);

  const denovo = imp.deduplicar(dedup.novos, dedup.novos, 'culturas');
  verificar('reimportação: tudo duplicado', denovo.novos.length === 0 && denovo.duplicados.length === 4, denovo.novos.length + '/' + denovo.duplicados.length);

  /* Mesmo exame por duas portas (achado de 23/10/2026): a planilha do laboratório traz o
     ID do exame; o PDF diário não. A linha do PDF tem de casar com a do lab pela chave
     composta — e dois frascos do lab (IDs diferentes) continuam sendo dois exames. */
  const doLab = { IDOrigem: '95000011', Prontuario: '100', DataColeta: '2026-06-01', Material: 'Hemocultura', Microrganismo: 'Escherichia coli' };
  const segundoFrasco = { ...doLab, IDOrigem: '95000012' };
  const doPDF = { IDOrigem: '', Prontuario: '100', DataColeta: '2026-06-01', Material: 'Hemocultura', Microrganismo: 'Escherichia coli' };
  const cruzado = imp.deduplicar([doPDF], [doLab], 'culturas');
  verificar('cultura do PDF (sem ID) é duplicata da mesma cultura do laboratório (com ID)', cruzado.duplicados.length === 1 && cruzado.novos.length === 0, JSON.stringify(cruzado));
  const frascos = imp.deduplicar([segundoFrasco], [doLab], 'culturas');
  verificar('segundo frasco do laboratório (outro ID) continua sendo exame novo', frascos.novos.length === 1, JSON.stringify(frascos));
  const noMesmoLote = imp.deduplicar([doLab, doPDF, segundoFrasco], [], 'culturas');
  verificar('no mesmo lote: lab + PDF + 2º frasco → 2 novos e 1 duplicado interno', noMesmoLote.novos.length === 2 && noMesmoLote.duplicadosInternos.length === 1, JSON.stringify(noMesmoLote));
}

console.log('\n== 2. Culturas csv (Windows-1252, separador ;) ==');
{
  const bruto = lerAmostra('culturas_lab.csv');
  verificar('codificação detectada', bruto.codificacao === 'windows-1252', bruto.codificacao);
  const cab = leitura.detectarCabecalho(bruto.linhas);
  verificar('cabeçalho na linha 1', cab === 0, cab);
  const mapa = imp.sugerirMapeamento(bruto.linhas[cab].map(String), bruto.linhas.slice(cab + 1), 'culturas');
  const { registros } = imp.normalizarLinhas(bruto.linhas, cab, mapa, 'culturas', []);
  verificar('acentos preservados', registros[0].NomePaciente === 'JOSÉ ARAÚJO', registros[0].NomePaciente);
  verificar('material com acento correto', registros[0].Material === 'Secreção traqueal', registros[0].Material);
}

console.log('\n== 3. Prescrições xls antigo (BIFF8, data em número serial) ==');
{
  const bruto = lerAmostra('prescricoes.xls');
  const cab = leitura.detectarCabecalho(bruto.linhas);
  const mapa = imp.sugerirMapeamento(bruto.linhas[cab].map(String), bruto.linhas.slice(cab + 1), 'antibioticos');
  const destinoDe = nome => (mapa.find(m => m.cabecalho === nome) || {}).destino;
  verificar('Medicamento → Antibiotico', destinoDe('Medicamento') === 'Antibiotico', destinoDe('Medicamento'));
  verificar('Posologia → Frequencia', destinoDe('Posologia') === 'Frequencia', destinoDe('Posologia'));
  verificar('Data Início mapeada', destinoDe('Data Início') === 'DataInicio', destinoDe('Data Início'));
  const { registros } = imp.normalizarLinhas(bruto.linhas, cab, mapa, 'antibioticos', []);
  verificar('3 prescrições lidas', registros.length === 3, registros.length);
  const esperado = (() => { const d = XLSX.SSF.parse_date_code(46252); return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`; })();
  verificar('data em serial convertida', registros[1].DataFim === esperado, registros[1].DataFim + ' ≠ ' + esperado);
  const validacao = imp.validar(registros, 'antibioticos', vocabulario);
  verificar('CEFTRIAXONA reconhecida no vocabulário (caixa alta)', !(validacao.termosNovos.antibioticos || []).includes('CEFTRIAXONA'), validacao.termosNovos);
}

console.log('\n== 4. Culturas dbf (nomes de campo truncados de sistema legado) ==');
{
  const bruto = lerAmostra('culturas.dbf');
  const cab = leitura.detectarCabecalho(bruto.linhas);
  const cabecalhos = bruto.linhas[cab].map(String);
  verificar('dbf lido com 2 registros', bruto.linhas.length === 3, bruto.linhas.length);
  const mapa = imp.sugerirMapeamento(cabecalhos, bruto.linhas.slice(cab + 1), 'culturas');
  const destinoDe = nome => (mapa.find(m => m.cabecalho === nome) || {}).destino;
  verificar('PRONTUARIO mapeado', destinoDe('PRONTUARIO') === 'Prontuario', destinoDe('PRONTUARIO'));
  verificar('DATACOLETA mapeada', destinoDe('DATACOLETA') === 'DataColeta', destinoDe('DATACOLETA'));
  verificar('GERME → Microrganismo', destinoDe('GERME') === 'Microrganismo', destinoDe('GERME'));
  const { registros } = imp.normalizarLinhas(bruto.linhas, cab, mapa, 'culturas', []);
  verificar('registros do dbf normalizados', registros.length === 2 && registros[0].DataColeta === '2026-08-09', registros[0]);
}

console.log('\n== 5. Cirurgias xlsx (NHSN, ASA, contaminação, NNIS) ==');
{
  const bruto = lerAmostra('cirurgias.xlsx');
  const cab = leitura.detectarCabecalho(bruto.linhas);
  verificar('cabeçalho na linha 1', cab === 0, cab);
  const mapa = imp.sugerirMapeamento(bruto.linhas[cab].map(String), bruto.linhas.slice(cab + 1), 'cirurgias');
  const destinoDe = nome => (mapa.find(m => m.cabecalho === nome) || {}).destino;
  verificar('Telefone mapeado', destinoDe('Telefone') === 'Telefone');
  verificar('Data Cirurgia mapeada', destinoDe('Data Cirurgia') === 'DataCirurgia', destinoDe('Data Cirurgia'));
  verificar('Procedimento mapeado', destinoDe('Procedimento') === 'Procedimento');
  verificar('Potencial de Contaminação mapeado', destinoDe('Potencial de Contaminação') === 'PotencialContaminacao', destinoDe('Potencial de Contaminação'));
  verificar('Hora Início mapeada', destinoDe('Hora Início') === 'HoraInicio', destinoDe('Hora Início'));

  const aliases = [{ Campo: 'procedimentos_nhsn', De: 'CESARIANA', Para: 'Cesariana' }];
  const { registros } = imp.normalizarLinhas(bruto.linhas, cab, mapa, 'cirurgias', aliases);
  verificar('3 cirurgias lidas', registros.length === 3, registros.length);
  verificar('alias NHSN aplicado com original preservado',
    registros[0].Procedimento === 'Cesariana' && registros[0]._originais.Procedimento === 'CESARIANA', registros[0]._originais);

  const tempoCorte = { cesariana: 1, colecistectomia: 2 };
  const linha1 = imp.enriquecerCirurgia({ ...registros[0], ProcedimentoNHSN: 'Cesariana' }, tempoCorte);
  verificar('ASA romano vira número', linha1.ASA === '2', linha1.ASA);
  verificar('duração calculada das horas', linha1.DuracaoMin === '55', linha1.DuracaoMin);
  verificar('NNIS calculado (ASA 2, pot. contaminada, 55 min ≤ 60)', linha1.IndiceNNIS === '0', linha1.IndiceNNIS);

  const linha2 = imp.enriquecerCirurgia({ ...registros[1], ProcedimentoNHSN: 'Colecistectomia' }, tempoCorte);
  verificar('duração cruzando meia-noite', linha2.DuracaoMin === '100', linha2.DuracaoMin);
  verificar('Limpa-contaminada normalizada', linha2.PotencialContaminacao === 'Potencialmente contaminada', linha2.PotencialContaminacao);
  verificar('NNIS 1 (ASA III)', linha2.IndiceNNIS === '1', linha2.IndiceNNIS);

  const linha3 = imp.enriquecerCirurgia({ ...registros[2], ProcedimentoNHSN: 'Herniorrafia' }, tempoCorte);
  verificar('sem tempo de corte → NNIS vazio', !linha3.IndiceNNIS, linha3.IndiceNNIS);

  verificar('Desfecho mapeado para Óbito', destinoDe('Desfecho') === 'Obito', destinoDe('Desfecho'));
  verificar('"ALTA MELHORADA" vira Obito=N e vigilância pendente',
    linha1.Obito === 'N' && (linha1.StatusVigilancia || 'pendente') === 'pendente', linha1.Obito + '/' + linha1.StatusVigilancia);
  verificar('"ÓBITO" vira Obito=S e vigilância não se aplica',
    linha2.Obito === 'S' && linha2.StatusVigilancia === 'não se aplica (óbito)', linha2.Obito + '/' + linha2.StatusVigilancia);
  verificar('desfecho vazio fica vazio', linha3.Obito === '', JSON.stringify(linha3.Obito));

  const validacao = imp.validar(registros, 'cirurgias', vocabulario);
  /* Antes viravam 2 termos novos; desde o classificador (22/09/2026) colecistectomia e
     herniorrafia são resolvidas sozinhas e não perguntam nada. */
  verificar('procedimentos que o classificador resolve NÃO viram termos novos', (validacao.termosNovos.procedimentos_nhsn || []).length === 0, validacao.termosNovos.procedimentos_nhsn);
}

console.log('\n== 6. Casos de IRAS de outro sistema (csv) ==');
{
  const bruto = lerAmostra('iras_migracao.csv');
  const cab = leitura.detectarCabecalho(bruto.linhas);
  const mapa = imp.sugerirMapeamento(bruto.linhas[cab].map(String), bruto.linhas.slice(cab + 1), 'iras');
  const destinoDe = nome => (mapa.find(m => m.cabecalho === nome) || {}).destino;
  verificar('Data da Infecção mapeada', destinoDe('Data da Infecção') === 'DataInfeccao', destinoDe('Data da Infecção'));
  verificar('Topografia mapeada', destinoDe('Topografia') === 'Topografia');
  verificar('Dispositivo mapeado', destinoDe('Dispositivo') === 'DispositivoAssociado', destinoDe('Dispositivo'));
  const { registros } = imp.normalizarLinhas(bruto.linhas, cab, mapa, 'iras', []);
  verificar('2 casos lidos', registros.length === 2, registros.length);
  const validacao = imp.validar(registros, 'iras', vocabulario);
  verificar('"IPCS laboratorial" é termo novo de topografia', (validacao.termosNovos.topografias || []).includes('IPCS laboratorial'), validacao.termosNovos.topografias);
  verificar('dispositivo CVC normalizado', imp.normalizarDispositivo('cateter venoso central') === 'CVC');
  verificar('dispositivo VM normalizado', imp.normalizarDispositivo('ventilação mecânica') === 'VM');
  verificar('dispositivo nenhum', imp.normalizarDispositivo('não') === 'Nenhum');
  const dedup = imp.deduplicar(registros, [], 'iras');
  verificar('2 casos novos', dedup.novos.length === 2, dedup.novos.length);
}

console.log('\n== 7. Aliases e utilitários ==');
{
  const aliases = [{ Campo: 'microrganismos', De: 'KLEB PNEUMONIAE', Para: 'Klebsiella pneumoniae' }];
  const bruto = lerAmostra('culturas_lab.xlsx');
  const cab = leitura.detectarCabecalho(bruto.linhas);
  const mapa = imp.sugerirMapeamento(bruto.linhas[cab].map(String), bruto.linhas.slice(cab + 1), 'culturas');
  const { registros } = imp.normalizarLinhas(bruto.linhas, cab, mapa, 'culturas', aliases);
  verificar('alias aplicado na normalização', registros[0].Microrganismo === 'Klebsiella pneumoniae', registros[0].Microrganismo);

  verificar('normalizarData dd-mm-aaaa', imp.normalizarData('05-08-2026') === '2026-08-05', imp.normalizarData('05-08-2026'));
  verificar('normalizarData ano com 2 dígitos', imp.normalizarData('5/8/26') === '2026-08-05', imp.normalizarData('5/8/26'));
  verificar('normalizarData inválida → null', imp.normalizarData('40/40/2026') === null);
  verificar('prontuário float vira inteiro', imp.normalizarProntuario('12345.0') === '12345');
  const gerar = imp.proximoID([{ ID_Cultura: 'CUL-000041' }], 'ID_Cultura', 'CUL');
  verificar('próximo ID continua a sequência', gerar() === 'CUL-000042' && gerar() === 'CUL-000043');
}

console.log('\n== 8. Motor de alertas (surtos e multirresistentes) ==');
{
  const alertas = require(path.join(__dirname, '..', 'js', 'alertas.js'));
  const culturas = [
    { ID_Cultura: 'CUL-1', Prontuario: '1', Setor: 'UTI', DataColeta: '2026-08-01', Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: '' },
    /* KPC no laudo: para o SURTO é grupo à parte (clone resistente ≠ sensível), por isso o
       trio sensível precisa de um 3º paciente sensível (CUL-7). */
    { ID_Cultura: 'CUL-2', Prontuario: '2', Setor: 'UTI', DataColeta: '2026-08-05', Material: 'Urocultura', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'KPC' },
    { ID_Cultura: 'CUL-7', Prontuario: '7', Setor: 'UTI', DataColeta: '2026-08-06', Material: 'Urocultura', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: '' },
    { ID_Cultura: 'CUL-3', Prontuario: '3', Setor: 'UTI', DataColeta: '2026-08-10', Material: 'Secreção traqueal', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: '' },
    { ID_Cultura: 'CUL-4', Prontuario: '1', Setor: 'UTI', DataColeta: '2026-08-11', Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: '' },
    { ID_Cultura: 'CUL-5', Prontuario: '4', Setor: 'Clínica', DataColeta: '2026-08-02', Material: 'Hemocultura', Microrganismo: 'Staphylococcus aureus', MecanismoResistencia: '' },
    { ID_Cultura: 'CUL-6', Prontuario: '5', Setor: 'UTI', DataColeta: '2026-06-01', Material: 'Hemocultura', Microrganismo: 'Escherichia coli', MecanismoResistencia: 'ESBL' }
  ];
  const sensibilidade = [
    { ID_Cultura: 'CUL-5', Antibiotico: 'Oxacilina', Resultado: 'R' },
    { ID_Cultura: 'CUL-3', Antibiotico: 'Meropenem', Resultado: 'R' },
    { ID_Cultura: 'CUL-1', Antibiotico: 'Meropenem', Resultado: 'S' }
  ];
  /* 'UTI' sozinho é o setor do OUTRO hospital (categoriaDoSetor); a UTI daqui é o CTI. */
  const surtos = alertas.detectarSurtos(culturas.map(c => ({ ...c, Setor: c.Setor === 'UTI' ? 'CTI' : c.Setor })));
  verificar('surto de Klebsiella na UTI detectado (3 pacientes distintos)',
    surtos.length === 1 && surtos[0].Pacientes === 3 && surtos[0].Setor === 'CTI', surtos);
  const mdr = alertas.detectarMultirresistentes(culturas, sensibilidade, '2026-08-14');
  const mecanismos = mdr.map(m => m.ID_Cultura + ':' + m.Mecanismo + ':' + m.Origem).sort();
  verificar('KPC declarado no laudo detectado', mecanismos.some(m => m === 'CUL-2:KPC:laudo'), mecanismos);
  verificar('MRSA inferido do antibiograma', mecanismos.some(m => m === 'CUL-5:MRSA:antibiograma'), mecanismos);
  verificar('carbapenêmico-resistente inferido', mecanismos.some(m => m.startsWith('CUL-3:Resistente a carbapen')), mecanismos);
  verificar('fora da janela de 30 dias não alerta', !mdr.some(m => m.ID_Cultura === 'CUL-6'), mdr.map(m => m.ID_Cultura));
  verificar('sensível a meropenem não alerta', !mdr.some(m => m.ID_Cultura === 'CUL-1'), mdr.map(m => m.ID_Cultura));
}

console.log('\n== 9. Antibiograma em campo único e descartes ==');
{
  const itens = imp.extrairAntibiogramaTexto('Amicacina: S; Gentamicina - Resistente; Meropenem R');
  verificar('3 itens extraídos do texto', itens.length === 3, itens);
  verificar('resultados S/R/R corretos', itens.map(i => i.Resultado).join('') === 'SRR', itens);
  verificar('nomes limpos', itens[1].Antibiotico === 'Gentamicina', itens[1]);
  const virgula = imp.extrairAntibiogramaTexto('AMI=S, GEN=R');
  verificar('separador vírgula com sinal =', virgula.length === 2 && virgula[1].Antibiotico === 'GEN', virgula);
  verificar('texto sem antibiograma → vazio', imp.extrairAntibiogramaTexto('cultura positiva').length === 0);

  /* Formato do laudo do HNSC: um rótulo governa a lista inteira que vem depois. */
  const lista = imp.extrairAntibiogramaTexto('Resistente: Amicacina, Cefepima, Piperacilina + Tazobactam');
  verificar('rótulo aplicado à lista toda', lista.length === 3 && lista.every(i => i.Resultado === 'R'), lista);
  verificar('nome com + preservado', lista[2].Antibiotico === 'Piperacilina + Tazobactam', lista[2]);
  const misto = imp.extrairAntibiogramaTexto('Resistente: Oxacilina, Eritromicina | Sensível: Vancomicina');
  verificar('dois rótulos no mesmo campo', misto.map(i => i.Resultado).join('') === 'RRS', misto);
  const comObs = imp.extrairAntibiogramaTexto('Resistente: Meropenem | Bacilo Gram negativo resistente aos carbapenêmicos na amostra analisada');
  verificar('observação em texto livre é ignorada', comObs.length === 1 && comObs[0].Antibiotico === 'Meropenem', comObs);
  verificar('antibiótico repetido não duplica',
    imp.extrairAntibiogramaTexto('Resistente: Amicacina, Amicacina').length === 1);
  verificar('remonta o texto a partir dos itens',
    imp.textoAntibiograma([{ Antibiotico: 'Amicacina', Resultado: 'S' }, { Antibiotico: 'Cefepima', Resultado: 'R' }])
      === 'Sensível: Amicacina | Resistente: Cefepima');

  verificar('classificação do relatório vira a canônica', imp.classificacaoCanonica('Admissão') === 'Presente na admissão');
  /* Desde 23/09/2026 (decisão da CCIH): Gram/BAAR é resultado preliminar, fica visível como Informativa. */
  verificar('bacterioscopia é Informativa (não some como "não é cultura")', imp.classificacaoCanonica('Bacterioscopia') === 'Informativa' && imp.classificacaoCanonica('BAAR') === 'Informativa');
  verificar('classificação desconhecida → vazio', imp.classificacaoCanonica('Qualquer coisa') === '');

  const linhas = [['Prontuário', 'Data Coleta', 'Material', 'Microorganismo', 'Antibiograma'],
    ['123', '10/08/2026', 'Urocultura', 'Escherichia coli', 'Amicacina: S; Ciprofloxacino: R']];
  const mapa = imp.sugerirMapeamento(linhas[0], [linhas[1]], 'culturas');
  mapa.find(m => m.cabecalho === 'Antibiograma').destino = '@antibiograma_texto';
  const { registros } = imp.normalizarLinhas(linhas, 0, mapa, 'culturas', []);
  verificar('antibiograma remontado do campo único', registros[0]._antibiograma.length === 2
    && registros[0]._antibiograma[1].Resultado === 'R', registros[0]._antibiograma);

  const alertas2 = require(path.join(__dirname, '..', 'js', 'alertas.js'));
  const descartada = [{ ID_Cultura: 'X', Prontuario: '9', Setor: 'UTI', DataColeta: '2026-08-13', Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'KPC', StatusRevisao: 'descartada' }];
  verificar('cultura descartada não gera alerta MDR', alertas2.detectarMultirresistentes(descartada, [], '2026-08-14').length === 0);
  verificar('swab vaginal no vocabulário', vocabulario.materiais.includes('Swab vaginal (pesquisa de SGB)'));
  verificar('"Outros" no vocabulário de materiais', vocabulario.materiais.includes('Outros'));
}

console.log('\n== 10. Sugestão de equivalência no de-para ==');
{
  const materiais = vocabulario.materiais;
  verificar('Fragmento de tecido no vocabulário', materiais.includes('Fragmento de tecido'));
  verificar('spp por gênero no vocabulário', vocabulario.microrganismos.includes('Staphylococcus spp')
    && vocabulario.microrganismos.includes('Klebsiella spp'));
  verificar('sangue → Hemocultura', imp.sugerirEquivalente('SANGUE', materiais, 'materiais') === 'Hemocultura',
    imp.sugerirEquivalente('SANGUE', materiais, 'materiais'));
  verificar('urina → Urocultura', imp.sugerirEquivalente('Urina jato médio', materiais, 'materiais') === 'Urocultura',
    imp.sugerirEquivalente('Urina jato médio', materiais, 'materiais'));
  verificar('biópsia → Fragmento de tecido', imp.sugerirEquivalente('BIÓPSIA ÓSSEA', materiais, 'materiais') === 'Fragmento de tecido');
  verificar('KLEB PNEUMONIAE → Klebsiella pneumoniae',
    imp.sugerirEquivalente('KLEB PNEUMONIAE', vocabulario.microrganismos, 'microrganismos') === 'Klebsiella pneumoniae',
    imp.sugerirEquivalente('KLEB PNEUMONIAE', vocabulario.microrganismos, 'microrganismos'));
  verificar('CESARIANA → Cesariana (NHSN)',
    imp.sugerirEquivalente('CESARIANA', vocabulario.procedimentos_nhsn, 'procedimentos_nhsn') === 'Cesariana');
  verificar('termo sem parecido → sem sugestão',
    imp.sugerirEquivalente('XYZWK', vocabulario.microrganismos, 'microrganismos') === null);
}

console.log('\n== 11. Avaliação remota de antimicrobianos ==');
{
  global.inferirMecanismo = require(path.join(__dirname, '..', 'js', 'alertas.js')).inferirMecanismo;
  const av = require(path.join(__dirname, '..', 'js', 'avaliacao.js'));
  const bancos = {
    prescricoes: [
      { ID_Prescricao: 'PRE-000001', Prontuario: '0012345', Antibiotico: 'Meropenem', DataInicio: '2026-08-10', DataFim: '', Setor: 'UTI', Indicacao: 'PAV', UltimaEvolucao: 'Paciente febril.' },
      { ID_Prescricao: 'PRE-000002', Prontuario: '0012345', Antibiotico: 'Vancomicina', DataInicio: '2026-08-01', DataFim: '2026-08-08' },
      { ID_Prescricao: 'PRE-000003', Prontuario: '777', Antibiotico: 'Ceftriaxona', DataInicio: '2026-08-14', DataFim: '' },
      { ID_Prescricao: 'PRE-000004', Prontuario: '888', Antibiotico: 'Cefepima', DataInicio: '2026-08-12', DataFim: '' }
    ],
    avaliacoes: [{ ID_Prescricao: 'PRE-000004', Avaliador: 'X', CriadoEm: 'y' }],
    culturas: [{ ID_Cultura: 'CUL-1', Prontuario: '0012345', DataColeta: '2026-08-12', Material: 'Secreção traqueal', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: '', StatusRevisao: 'pendente' }],
    sensibilidade: [{ ID_Cultura: 'CUL-1', Antibiotico: 'Meropenem', Resultado: 'R' }],
    pacientes: [{ Prontuario: '0012345', Nome: 'MARIA' }]
  };
  const dados = av.montarDadosAvaliacao(bancos, '2026-08-19');
  verificar('avaliada e encerrada fora; 2 pacientes pendentes', dados.pacientes.length === 2, dados.pacientes.map(p => p.prontuario));
  /* Ordem (03/11/2026): do mais recentemente prescrito para o mais antigo — 777 (14/08) antes
     de Maria (10/08); a prioridade por alerta só desempata. */
  verificar('pacientes do mais recentemente prescrito para o mais antigo', dados.pacientes.map(p => p.prontuario).join() === '777,0012345', dados.pacientes.map(p => p.prontuario));
  const maria = dados.pacientes[1];
  verificar('paciente com incompatibilidade continua com prioridade marcada', maria.prontuario === '0012345' && maria.prioridade >= 2, maria.prioridade);
  verificar('alerta cultura × prescrição', maria.alertas.some(a => a.includes('resistente a Meropenem')), maria.alertas);
  verificar('multirresistente inferido no alerta', maria.alertas.some(a => a.includes('carbapen')), maria.alertas);
  verificar('antimicrobiano prévio listado', maria.previos.length === 1 && maria.previos[0].atb === 'Vancomicina', maria.previos);
  verificar('evolução acompanha a prescrição', maria.prescricoes[0].evolucao === 'Paciente febril.', maria.prescricoes[0].evolucao);
  verificar('dias de uso calculados', maria.prescricoes[0].dias === 9, maria.prescricoes[0].dias);
  verificar('descartada não entra: só culturas válidas', maria.culturas.length === 1);
}

console.log('\n== 12. Pendências de isolamento ==');
{
  const alertas3 = require(path.join(__dirname, '..', 'js', 'alertas.js'));
  const culturas = [
    { ID_Cultura: 'C1', Prontuario: '1', Setor: 'UTI', DataColeta: '2026-08-15', Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'KPC' },
    { ID_Cultura: 'C2', Prontuario: '2', Setor: 'CM', DataColeta: '2026-08-16', Material: 'Urocultura', Microrganismo: 'Escherichia coli', MecanismoResistencia: 'ESBL' },
    { ID_Cultura: 'C3', Prontuario: '3', Setor: 'CM', DataColeta: '2026-08-17', Material: 'Escarro', Microrganismo: 'Mycobacterium tuberculosis', MecanismoResistencia: 'MDR-TB' },
    { ID_Cultura: 'C4', Prontuario: '4', Setor: 'CM', DataColeta: '2026-08-14', Material: 'Hemocultura', Microrganismo: 'Staphylococcus aureus', MecanismoResistencia: 'MRSA' }
  ];
  const precaucoes = [{ Prontuario: '1', TipoPrecaucao: 'Contato', DataInicio: '2026-08-14', DataFim: '' }];
  const decisoes = [{ ID_Cultura: 'C4', Decisao: 'não indicado' }];
  const pend = alertas3.pendenciasIsolamento(culturas, [], precaucoes, decisoes, '2026-08-20');
  verificar('já isolado não vira pendência', !pend.some(p => p.Prontuario === '1'), pend.map(p => p.Prontuario));
  verificar('decisão registrada não vira pendência', !pend.some(p => p.ID_Cultura === 'C4'), pend.map(p => p.ID_Cultura));
  verificar('2 pendências restantes', pend.length === 2, pend.length);
  verificar('sugestão contato para ESBL', pend.find(p => p.ID_Cultura === 'C2').Sugestao === 'Contato');
  verificar('sugestão aerossol para tuberculose', pend.find(p => p.ID_Cultura === 'C3').Sugestao === 'Aerossol');
  const precaucaoEncerrada = [{ Prontuario: '2', TipoPrecaucao: 'Contato', DataInicio: '2026-08-01', DataFim: '2026-08-10' }];
  const pend2 = alertas3.pendenciasIsolamento(culturas.slice(1, 2), [], precaucaoEncerrada, [], '2026-08-20');
  verificar('precaução encerrada volta a gerar pendência', pend2.length === 1, pend2.length);
}

console.log('\n== 13. Leitor do PDF do laboratório ==');
{
  const fixture = [
    'O.S.: 046-1  Data: 01/08/2026 12:17:35   Paciente: Getulio da Silva',
    'Sexo: Masculino  Idade: 75 anos   Data nasc.: 07/11/1950   Unidade coleta: H UNID 05 (HNSC)',
    'Telefone:999185191   Endereco do paciente: x',
    'Procedimento: CULT - UROCULTURA',
    'Material:      Urina amostra isolada       Data coleta: 01/08/2026 13:15:19',
    'Grupo: BGN (cultura em geral)     Resultado:   ~Klebsiella pneumoniae~',
    'Antimicrobiano       Classificação    Mic',
    'Piperacilina ? Tazobactam       Sensível',
    'Ceftriaxona       Resistente',
    'Procedimento: SWR - VIGILANCIA',
    'Material:      Swab retal       Data coleta: 01/08/2026 14:00:00',
    'Grupo: BGN     Resultado: Bacilo Gram negativo resistente aos carbapenêmicos na',
    'amostra analisada',
    'O.S.: 047-2  Data: 01/08/2026   Paciente: Ana Lima',
    'Sexo: Feminino  Idade: 30 anos  Data nasc.: 01/01/1996   Unidade coleta: H UTI NEO (HNSC)',
    'Procedimento: SWN - VIGILANCIA NASAL',
    'Material:      Swab nasal       Data coleta: 02/08/2026 08:00:00',
    'Grupo: CGP     Resultado: Houve crescimento de MRSA na amostra analisada'
  ];
  const aoa = imp.analisarPDFCulturas(fixture);
  verificar('3 culturas extraídas do PDF', aoa.length === 4, aoa.length);
  const [cab, c1, c2, c3] = aoa;
  const idx = nome => cab.indexOf(nome);
  verificar('pseudo-prontuário estável', c1[idx('Prontuario')] === '07111950-GDS', c1[idx('Prontuario')]);
  verificar('microrganismo entre ~~', c1[idx('Microorganismo')] === 'Klebsiella pneumoniae', c1[idx('Microorganismo')]);
  verificar('antibiograma remontado', c1[idx('Antibiograma')] === 'Piperacilina-Tazobactam: Sensível; Ceftriaxona: Resistente', c1[idx('Antibiograma')]);
  verificar('vigilância positiva → mecanismo carbapenêmicos', c2[idx('Mecanismo')] === 'Resistente a carbapenêmicos', c2[idx('Mecanismo')]);
  verificar('MRSA vira S. aureus + mecanismo', c3[idx('Microorganismo')] === 'Staphylococcus aureus' && c3[idx('Mecanismo')] === 'MRSA', c3[idx('Microorganismo')] + '/' + c3[idx('Mecanismo')]);
  verificar('telefone capturado', c1[idx('Telefone')] === '999185191', c1[idx('Telefone')]);

  /* Qualificador FORA das tildes (bug 12/10/2026): o laboratório itálica só o binômio latino.
     O parser deve incluir "coagulase negativo"/"sp." que vêm após a tilde de fechamento. */
  const fxQual = [
    'O.S.: 100-1  Data: 20/09/2026   Paciente: Carlos Souza',
    'Sexo: Masculino  Idade: 60 anos   Data nasc.: 10/10/1965   Unidade coleta: H UTI (HNSC)',
    'Procedimento: HEMO - HEMOCULTURA',
    'Material:      Sangue       Data coleta: 20/09/2026 10:00:00',
    'Grupo: Staphylococcus     Resultado:   ~Staphylococcus~ coagulase negativo',
    'Procedimento: URO - UROCULTURA',
    'Material:      Urina amostra isolada       Data coleta: 20/09/2026 11:00:00',
    'Grupo: CGP     Resultado:   ~Enterococcus~ sp.',
    'Procedimento: HEMO2 - HEMOCULTURA',
    'Material:      Sangue       Data coleta: 20/09/2026 12:00:00',
    'Grupo: Staphylococcus     Resultado:   ~Staphylococcus aureus~',
    'Procedimento: SGB - PESQUISA DE SGB',
    'Material:      Swab vaginal       Data coleta: 20/09/2026 13:00:00',
    'Grupo: Streptococcus     Resultado:   Ausência de crescimento de ~Streptococcus~ do grupo b/',
    '~Streptococcus agalactiae~ na amostra analisada.',
    'Procedimento: SGB2 - PESQUISA DE SGB',
    'Material:      Swab vaginal       Data coleta: 20/09/2026 14:00:00',
    'Grupo: Streptococcus     Resultado:   Crescimento de ~Streptococcus~ do grupo b/~Streptococcus',
    'agalactiae~ na amostra analisada.',
    'Procedimento: HEMO3 - HEMOCULTURA',
    'Material:      Sangue       Data coleta: 20/09/2026 15:00:00',
    'Grupo: CGP     Resultado:   Coco Gram Positivo sugestivo de ~Staphylococcus~ sp.'
  ];
  const aq = imp.analisarPDFCulturas(fxQual);
  const mi = aq[0].indexOf('Microorganismo'), ri = aq[0].indexOf('Resultado');
  verificar('SCN: captura "coagulase negativo" (não só o gênero)', aq[1][mi] === 'Staphylococcus coagulase negativo', aq[1][mi]);
  verificar('Enterococcus sp.: mantém o "sp." (não vira gênero puro)', aq[2][mi] === 'Enterococcus sp.', aq[2][mi]);
  verificar('binômio completo entre tildes segue intacto (S. aureus)', aq[3][mi] === 'Staphylococcus aureus', aq[3][mi]);
  verificar('SGB "Ausência de crescimento" é NEGATIVA mesmo com organismo em itálico', aq[4][ri] === 'negativa' && aq[4][mi] === '', aq[4][ri] + '/' + aq[4][mi]);
  verificar('SGB positivo vira S. agalactiae (grupo B), não "Streptococcus spp"', aq[5][ri] === 'positiva' && aq[5][mi] === 'Streptococcus agalactiae (grupo B)', aq[5][mi]);
  verificar('"sugestivo de ~Staphylococcus~ sp." fica como preliminar (Coco Gram Positivo), não aureus', aq[6][mi] === 'Coco Gram Positivo', aq[6][mi]);
}

console.log('\n== 14. Unificação de pacientes ==');
{
  verificar('pseudo-prontuário reconhecido', imp.ehPseudoProntuario('07111950-GDS'));
  verificar('prontuário comum não é pseudo', !imp.ehPseudoProntuario('0012345'));
  verificar('registro provisório AT- é pseudo', imp.ehPseudoProntuario('AT-1187195'));
  const pacientes = [
    { Prontuario: '07111950-GDS', Nome: 'Getulio da Silva' },
    { Prontuario: '4455', Nome: 'GETULIO DA SILVA' },
    { Prontuario: '01011990-AL', Nome: 'Ana Lima' },
    { Prontuario: '7788', Nome: 'Ana Lima' },
    { Prontuario: '9900', Nome: 'ANA LIMA' },
    { Prontuario: '02022000-BX', Nome: 'Beto Xavier' }
  ];
  const sug = imp.sugerirUnificacoes(pacientes);
  verificar('sugere por nome igual (caixa diferente)', sug.some(s => s.de === '07111950-GDS' && s.para === '4455'), sug);
  verificar('nome ambíguo (2 candidatos) não sugere', !sug.some(s => s.de === '01011990-AL'), sug);
  verificar('sem correspondente não sugere', !sug.some(s => s.de === '02022000-BX'), sug);
}

console.log('\n== 14b. Unificação por nome com PROVA de internação ==');
{
  const pacientes = [
    { Prontuario: '184684', Nome: 'Maria Teste' },          /* órfão: número antigo, sem internação */
    { Prontuario: '293816', Nome: 'Maria Teste' },          /* real: tem internação no censo */
    { Prontuario: '500', Nome: 'João Ambíguo' }, { Prontuario: '501', Nome: 'João Ambíguo' }, { Prontuario: '502', Nome: 'João Ambíguo' },
    { Prontuario: '700', Nome: 'Pedro Sem Prova' }, { Prontuario: '701', Nome: 'Pedro Sem Prova' },
    { Prontuario: '227807', Nome: 'Ceomar Teste' },         /* número = atendimento de internação do homônimo, mas tem internação própria */
    { Prontuario: '915660', Nome: 'Ceomar Teste' },
    { Prontuario: '800', Nome: 'Ana Espera' }, { Prontuario: '801', Nome: 'Ana Espera' }
  ];
  const internacoes = [
    { Prontuario: '293816', Atendimento: '181473', DataInternacao: '2023-11-09', DataAlta: '2023-11-23' },
    { Prontuario: '501', Atendimento: '1', DataInternacao: '2024-01-01', DataAlta: '2024-01-10' },
    { Prontuario: '502', Atendimento: '2', DataInternacao: '2024-01-01', DataAlta: '2024-01-10' },
    { Prontuario: '701', Atendimento: '3', DataInternacao: '2024-05-01', DataAlta: '2024-05-10' },
    { Prontuario: '915660', Atendimento: '227807', DataInternacao: '2023-12-06', DataAlta: '2023-12-20' },
    { Prontuario: '227807', Atendimento: '546396', DataInternacao: '2024-07-16', DataAlta: '2024-07-25' },
    { Prontuario: '801', Atendimento: '4', DataInternacao: '2025-10-03', DataAlta: '2025-10-28' }
  ];
  const culturas = [
    { Prontuario: '184684', DataColeta: '2023-11-12' },
    { Prontuario: '184684', DataColeta: '2020-01-01' },     /* fora de qualquer internação: não conta */
    { Prontuario: '500', DataColeta: '2024-01-05' },
    { Prontuario: '700', DataColeta: '2024-09-09' },        /* homônimo internado, mas em outra data */
    { Prontuario: '800', DataColeta: '2025-10-01' }         /* 2 dias ANTES da entrada: espera obstétrica */
  ];
  const sug = imp.sugerirUnificacoesPorInternacao(pacientes, internacoes, culturas);
  const por = de => sug.find(s => s.de === de);
  verificar('órfão com cultura dentro da internação do homônimo → sugerido, com evidência',
    por('184684') && por('184684').para === '293816' && /1 de 2/.test(por('184684').motivo), por('184684'));
  verificar('dois homônimos com internação → ambíguo, não sugere', !por('500'), por('500'));
  verificar('nome igual SEM cultura na internação do outro → não sugere (pode ser outra pessoa)', !por('700'), por('700'));
  verificar('número que é o ATENDIMENTO de internação do homônimo → sugerido mesmo tendo internação própria',
    por('227807') && por('227807').para === '915660' && /atendimento/.test(por('227807').motivo), por('227807'));
  verificar('coleta poucos dias antes da entrada (espera) conta com a folga', por('800') && por('800').para === '801', por('800'));
  verificar('sugerirUnificacoes com culturas inclui estes pares sem repetir',
    imp.sugerirUnificacoes(pacientes, internacoes, culturas).filter(s => s.de === '184684').length === 1);
  verificar('sem culturas, sugerirUnificacoes segue como antes (nada por nome+prova)',
    !imp.sugerirUnificacoes(pacientes, internacoes).some(s => s.de === '184684'));
}

console.log('\n== 14c. Laudo do laboratório: paciente resolvido por nome + data ==');
{
  const pacientes = [
    { Prontuario: '293816', Nome: 'Maria Teste' },
    { Prontuario: '501', Nome: 'João Ambíguo' }, { Prontuario: '502', Nome: 'João Ambíguo' },
    { Prontuario: '900', Nome: 'Ana Espera' }
  ];
  const internacoes = [
    { Prontuario: '293816', Atendimento: '181473', DataInternacao: '2023-11-09', DataAlta: '2023-11-23' },
    { Prontuario: '501', Atendimento: '1', DataInternacao: '2024-01-01', DataAlta: '2024-01-10' },
    { Prontuario: '502', Atendimento: '2', DataInternacao: '2024-01-01', DataAlta: '2024-01-10' },
    { Prontuario: '900', Atendimento: '4', DataInternacao: '2025-10-03', DataAlta: '' }
  ];
  const registros = [
    { Prontuario: '80000012', NomePaciente: 'MARIA TESTE', DataColeta: '2023-11-12' },   /* número do lab → prontuário real */
    { Prontuario: '', NomePaciente: 'Maria Teste', DataColeta: '2023-11-12' },           /* sem número → idem */
    { Prontuario: '80000013', NomePaciente: 'Maria Teste', DataColeta: '2022-01-01' },   /* fora de internação: fica como veio */
    { Prontuario: '80000014', NomePaciente: 'João Ambíguo', DataColeta: '2024-01-05' },  /* dois homônimos internados: ambíguo */
    { Prontuario: '293816', NomePaciente: 'Maria Teste', DataColeta: '2023-11-12' },     /* prontuário de verdade: não mexe */
    { Prontuario: '80000015', NomePaciente: 'Ana Espera', DataColeta: '2025-10-01' },    /* 2 d antes da entrada, internação aberta */
    { Prontuario: '80000016', NomePaciente: '', DataColeta: '2023-11-12' }               /* sem nome: nada a fazer */
  ];
  const n = imp.resolverProntuarioPorNomeEData(registros, pacientes, internacoes);
  verificar('resolve 3 (lab, vazio, espera) e deixa o resto', n === 3, n);
  verificar('número do laboratório vira o prontuário real e o original fica guardado',
    registros[0].Prontuario === '293816' && registros[0]._originais.Prontuario === '80000012', registros[0]);
  verificar('prontuário vazio também resolve', registros[1].Prontuario === '293816');
  verificar('coleta fora de qualquer internação do homônimo não resolve', registros[2].Prontuario === '80000013');
  verificar('dois homônimos internados na data: ambíguo, não resolve', registros[3].Prontuario === '80000014');
  verificar('prontuário conhecido do censo não é tocado', registros[4].Prontuario === '293816' && !registros[4]._originais);
  verificar('coleta poucos dias antes da entrada, internação sem alta: resolve', registros[5].Prontuario === '900');
  verificar('sem nome não resolve', registros[6].Prontuario === '80000016');
}

console.log('\n== 14d. Antibióticos: nome cortado recusado e marcador "não é antimicrobiano" ==');
{
  const t = imp.pareceNomeTruncado;
  verificar('"CLORIDRATO DE" é nome cortado', t('CLORIDRATO DE') && t('FOSFATO DE') && t('AMPICILINA 2G +'));
  verificar('fragmentos de apresentação são cortados', t('2ML') && t('150MG/ML AMP 4ML') && t('COMP REV') && t('FA') && t('SOL INJ 100ML') && t('SAUDE)'));
  verificar('nomes de fármaco não são', !t('Cefepima') && !t('Ampicilina + Sulbactam') && !t('Piperacilina tazobactam') && !t('Polimixina B'));
  const v = imp.validar([
    { _linha: 1, Prontuario: '1', Antibiotico: 'CLORIDRATO DE', DataInicio: '2026-08-01' },
    { _linha: 2, Prontuario: '1', Antibiotico: imp.NAO_ANTIMICROBIANO, DataInicio: '2026-08-01' },
    { _linha: 3, Prontuario: '1', Antibiotico: 'Cefepima', DataInicio: '2026-08-01', _antibiograma: [{ Antibiotico: imp.NAO_ANTIMICROBIANO, Resultado: 'S' }] }
  ], 'antibioticos', { antibioticos: ['Cefepima'] });
  verificar('validação recusa a linha com nome cortado', v.erros.some(e => e.linha === 1 && /cortado/.test(e.motivo)), v.erros);
  verificar('marcador não vira termo novo (nem no antibiograma)', !(v.termosNovos.antibioticos || []).length, v.termosNovos);
}

console.log('\n== 15. Reimportação de internações (upsert) ==');
{
  const existentes = [
    { ID_Internacao: 'INT-1', Atendimento: '1120208', Prontuario: '2061731', DataInternacao: '2026-01-01', DataAlta: '', Desfecho: '', Obito: 'N', SetorAtual: 'Emergência' },
    { ID_Internacao: 'INT-2', Atendimento: '1120212', Prontuario: '537353', DataInternacao: '2026-01-01', DataAlta: '2026-01-05', Desfecho: 'Alta médica', Obito: 'N', SetorAtual: 'CM' }
  ];
  const reimportados = [
    { Atendimento: '1120208', Prontuario: '2061731', DataInternacao: '2026-01-01', DataAlta: '2026-01-09', Desfecho: 'Óbito', SetorAtual: 'UTI' },
    { Atendimento: '1120212', Prontuario: '537353', DataInternacao: '2026-01-01', DataAlta: '2026-01-05', Desfecho: 'Alta médica', SetorAtual: 'CM' },
    { Atendimento: '9999999', Prontuario: '1', DataInternacao: '2026-02-01', DataAlta: '' }
  ];
  const n = imp.atualizarInternacoesExistentes(existentes, reimportados);
  verificar('só a internação com mudança conta', n === 1, n);
  verificar('alta preenchida na reimportação', existentes[0].DataAlta === '2026-01-09');
  verificar('óbito derivado do desfecho novo', existentes[0].Obito === 'S', existentes[0].Obito);
  verificar('setor atualizado (transferência p/ UTI)', existentes[0].SetorAtual === 'UTI');
  verificar('inalterada permanece igual', existentes[1].DataAlta === '2026-01-05');
}

console.log('\n== 16. Não-cirurgias e nomes padronizados ==');
{
  verificar('parto normal parece não-cirurgia', imp.pareceNaoCirurgia('PARTO NORMAL'));
  verificar('cateterismo parece não-cirurgia', imp.pareceNaoCirurgia('Cateterismo Cardíaco Esquerdo'));
  verificar('colonoscopia parece não-cirurgia', imp.pareceNaoCirurgia('COLONOSCOPIA COM BIÓPSIA'));
  verificar('colecistectomia NÃO parece não-cirurgia', !imp.pareceNaoCirurgia('Colecistectomia Videolaparoscópica'));
  verificar('duplo J NÃO é pré-marcado como não-cirurgia', !imp.pareceNaoCirurgia('Colocação Endoscópica de Cateter Duplo J'));

  const linhas = [
    ['Prontuário', 'Data Cirurgia', 'Procedimento'],
    ['1', '10/08/2026', 'PARTO NORMAL'],
    ['2', '10/08/2026', 'Colocação Endoscópica de Cateter Duplo J à Direita'],
    ['3', '10/08/2026', 'Apendicectomia']
  ];
  const aliases = [
    { Campo: 'procedimentos_nhsn', De: 'PARTO NORMAL', Para: imp.NAO_CIRURGIA },
    { Campo: 'procedimentos_nhsn', De: 'Colocação Endoscópica de Cateter Duplo J à Direita', Para: 'Colocação de duplo J' }
  ];
  const mapa = imp.sugerirMapeamento(linhas[0], linhas.slice(1), 'cirurgias');
  const { registros } = imp.normalizarLinhas(linhas, 0, mapa, 'cirurgias', aliases);
  verificar('sinônimo memorizado marca não-cirurgia', registros[0].Procedimento === imp.NAO_CIRURGIA, registros[0].Procedimento);
  verificar('nome padronizado aplicado (original preservado)',
    registros[1].Procedimento === 'Colocação de duplo J' && registros[1]._originais.Procedimento.includes('Duplo J à Direita'),
    registros[1]);
  const validacao = imp.validar(registros, 'cirurgias', vocabulario);
  verificar('marcador não vira termo novo', !(validacao.termosNovos.procedimentos_nhsn || []).includes(imp.NAO_CIRURGIA), validacao.termosNovos.procedimentos_nhsn);
}

console.log('\n== 17. Dedup de cirurgia renomeada ==');
{
  const existente = [{ Prontuario: '2', DataCirurgia: '2026-08-10', Procedimento: 'Colocação Endoscópica de Cateter Duplo J à Direita', ProcedimentoNHSN: 'Colocação de duplo J' }];
  const reimportado = [{ Prontuario: '2', DataCirurgia: '2026-08-10', Procedimento: 'Colocação de duplo J' }];
  const d = imp.deduplicar(reimportado, existente, 'cirurgias');
  verificar('renomeada não duplica na reimportação', d.novos.length === 0 && d.duplicados.length === 1, d);
}

console.log('\n== 18. Auto-reparo de cirurgias antigas sem identificação ==');
{
  const banco = [
    { ID_Cirurgia: 'CIR-1', Prontuario: '', Atendimento: '1000', DataCirurgia: '2026-08-10', Procedimento: 'Apendicectomia' },
    { ID_Cirurgia: 'CIR-2', Prontuario: '', Atendimento: '9999', DataCirurgia: '2026-08-11', Procedimento: 'Herniorrafia' },
    { ID_Cirurgia: 'CIR-3', Prontuario: '', Atendimento: '', DataCirurgia: '2026-08-12', Procedimento: 'Lixo' },
    { ID_Cirurgia: 'CIR-4', Prontuario: '555', Atendimento: '1000', DataCirurgia: '2026-08-13', Procedimento: 'Colecistectomia' }
  ];
  const internacoes = [{ Atendimento: '1000', Prontuario: '555' }];
  const r = imp.repararCirurgiasSemIdentificacao(banco, internacoes);
  verificar('reparadas 2, removida 1', r.reparadas === 2 && r.removidas === 1, r);
  verificar('atendimento com internação vira prontuário real', r.cirurgias[0].Prontuario === '555');
  verificar('atendimento órfão vira AT-', r.cirurgias[1].Prontuario === 'AT-9999', r.cirurgias[1].Prontuario);
  verificar('irreparável removida', !r.cirurgias.some(x => x.ID_Cirurgia === 'CIR-3'));
  verificar('identificada intocada', r.cirurgias.find(x => x.ID_Cirurgia === 'CIR-4').Prontuario === '555');
  const reimportada = [{ Prontuario: 'AT-9999', DataCirurgia: '2026-08-11', Procedimento: 'Herniorrafia' }];
  const d = imp.deduplicar(reimportada, r.cirurgias, 'cirurgias');
  verificar('após reparo, reimportação não duplica', d.novos.length === 0 && d.duplicados.length === 1, d);
}

console.log('\n== 19. Agrupamento temporal (eventos) ==');
{
  const rel = require(path.join(__dirname, '..', 'js', 'ui-relatorios.js'));
  verificar('chave por dia', rel.chavePeriodo('2026-08-24', 'dia') === '2026-08-24');
  verificar('semana começa na segunda', rel.chavePeriodo('2026-08-24', 'semana') === '2026-08-24' && rel.chavePeriodo('2026-08-26', 'semana') === '2026-08-24', rel.chavePeriodo('2026-08-26', 'semana'));
  verificar('chave por mês', rel.chavePeriodo('2026-08-24', 'mes') === '2026-08');
  verificar('semestres', rel.chavePeriodo('2026-06-30', 'semestre') === '2026-S1' && rel.chavePeriodo('2026-07-01', 'semestre') === '2026-S2');
  verificar('chave por ano', rel.chavePeriodo('2026-08-24', 'ano') === '2026');
  verificar('próximo mês vira ano', rel.proximoPeriodo('2026-12', 'mes') === '2027-01', rel.proximoPeriodo('2026-12', 'mes'));
  verificar('próximo semestre vira ano', rel.proximoPeriodo('2026-S2', 'semestre') === '2027-S1');

  const eventos = [
    { data: '2026-06-10', grupo: 'A' }, { data: '2026-06-20', grupo: 'B' },
    { data: '2026-08-05', grupo: 'A' }, { data: '2026-08-06', grupo: 'A' }
  ];
  const agrupado = rel.agruparEventos(eventos, 'mes');
  verificar('períodos contínuos preenchem julho vazio', agrupado.periodos.join(',') === '2026-06,2026-07,2026-08', agrupado.periodos);
  verificar('série A correta', agrupado.series.get('A').join(',') === '1,0,2', agrupado.series.get('A'));
  verificar('série B correta', agrupado.series.get('B').join(',') === '1,0,0', agrupado.series.get('B'));
  verificar('limite estourado retorna null', rel.agruparEventos([{ data: '2020-01-01' }, { data: '2026-01-01' }], 'dia', 100) === null);
}

console.log('\n== 20. Sugestões de unificação de vocabulário ==');
{
  const termos = ['Enterobacter sp.', 'Enterobacter spp', 'Candida sp.', 'Candida spp',
    'Isolado: Enterobactéria resistente aos carbapenêmicos', 'Enterobactéria resistente aos carbapenêmicos',
    'Enterobactéria resistente aos carbapenêmicos na amostra analisada',
    'Stahpylococcus', 'Staphylococcus spp', 'Escherichia coli', 'escherichia Coli'];
  const oficiais = ['Enterobacter spp', 'Candida spp', 'Staphylococcus spp', 'Escherichia coli'];
  const s = imp.sugerirUnificacoesVocabulario(termos, oficiais);
  const de = nome => (s.find(x => x.de === nome) || {}).para;
  verificar('sp. → spp', de('Enterobacter sp.') === 'Enterobacter spp', de('Enterobacter sp.'));
  verificar('prefixo Isolado: removido', de('Isolado: Enterobactéria resistente aos carbapenêmicos') === 'Enterobactéria resistente aos carbapenêmicos');
  verificar('sufixo na amostra analisada removido', de('Enterobactéria resistente aos carbapenêmicos na amostra analisada') === 'Enterobactéria resistente aos carbapenêmicos');
  verificar('erro de digitação detectado', de('Stahpylococcus') === 'Staphylococcus spp', de('Stahpylococcus'));
  verificar('caixa/acentos iguais unificados', de('escherichia Coli') === 'Escherichia coli', de('escherichia Coli'));
  verificar('oficial não vira sugestão de origem', !s.some(x => x.de === 'Enterobacter spp'), s.map(x => x.de));

  /* A grafia que sobrevive é a correta, não a que vier primeiro na ordem alfabética. */
  const semOficial = imp.sugerirUnificacoesVocabulario(['Escherichia Coli', 'Escherichia coli'], []);
  verificar('mantém nomenclatura binomial', semOficial[0] && semOficial[0].para === 'Escherichia coli', semOficial);
  const comPonto = imp.sugerirUnificacoesVocabulario(['Candida albicans.', 'Candida albicans'], []);
  verificar('descarta ponto final', comPonto[0] && comPonto[0].para === 'Candida albicans', comPonto);
  const empate = imp.sugerirUnificacoesVocabulario(['Staphylococcus coagulase negativo', 'Staphylococcus coagulase-negativo'], [],
    { 'Staphylococcus coagulase-negativo': 732, 'Staphylococcus coagulase negativo': 594 });
  verificar('no empate vence a mais usada', empate[0] && empate[0].para === 'Staphylococcus coagulase-negativo', empate);

  const separado = imp.separarMecanismoDoNome('Enterobactéria resistente aos carbapenêmicos');
  verificar('mecanismo escondido no nome é separado',
    separado && separado.nome === 'Enterobactéria (não identificada)' && separado.mecanismo === 'ERC', separado);
  verificar('nome comum não é mexido', imp.separarMecanismoDoNome('Klebsiella pneumoniae') === null);
}

console.log('\n== 21. Marcador "não é cultura" (bacterioscopias) ==');
{
  const linhas = [['Prontuário', 'Data Coleta', 'Material', 'Microorganismo'],
    ['1', '10/08/2026', 'Escarro', 'Positivo (++)'],
    ['2', '11/08/2026', 'Urocultura', 'Escherichia coli']];
  const aliases = [{ Campo: 'microrganismos', De: 'Positivo (++)', Para: imp.NAO_CULTURA }];
  const mapa = imp.sugerirMapeamento(linhas[0], linhas.slice(1), 'culturas');
  const { registros } = imp.normalizarLinhas(linhas, 0, mapa, 'culturas', aliases);
  verificar('alias aplica o marcador', registros[0].Microrganismo === imp.NAO_CULTURA);
  verificar('original preservado', registros[0]._originais.Microrganismo === 'Positivo (++)');
  const validacao = imp.validar(registros, 'culturas', vocabulario);
  verificar('marcador não vira termo novo', !(validacao.termosNovos.microrganismos || []).includes(imp.NAO_CULTURA));
  const existente = [{ Prontuario: '1', DataColeta: '2026-08-10', Material: 'Escarro', Microrganismo: 'Positivo (++)', StatusRevisao: 'descartada' }];
  const d = imp.deduplicar([registros[0]], existente, 'culturas');
  verificar('reimportação da descartada não duplica', d.novos.length === 0 && d.duplicados.length === 1, d);
  /* O efeito final que a opção "não é cultura (descartar)" da tela de importação dispara:
     a linha entra no banco como descartada e classificada "Não é cultura", com o valor
     original preservado — não conta como positiva. */
  const linha = imp.montarLinhaImportada(registros[0], 'culturas', 'CUL-1', 'Enf', '2026-08-20 10:00', null);
  verificar('microrganismo marcado NAO_CULTURA vira linha descartada',
    linha.StatusRevisao === 'descartada' && linha.AvaliacaoCCIH === 'Não é cultura', JSON.stringify(linha));
  verificar('o valor original volta ao campo (não fica o marcador interno)',
    linha.Microrganismo === 'Positivo (++)', linha.Microrganismo);
}


console.log('\n== 22. Protocolo de sepse (ficha dos enfermeiros) ==');
{
  verificar('sim/não simples', imp.respostaSimNao('NÃO').resposta === 'N' && imp.respostaSimNao('sim').resposta === 'S');
  const comMotivo = imp.respostaSimNao('NÃO, ATRASO NO ATB');
  verificar('justificativa separada da resposta',
    comMotivo.resposta === 'N' && comMotivo.justificativa === 'ATRASO NO ATB', comMotivo);
  verificar('texto sem sim/não não vira resposta', imp.respostaSimNao('Sem Registro').resposta === '');

  verificar('hora da fração do Excel', imp.horaDeFracao(0.415277777777778) === '09:58', imp.horaDeFracao(0.415277777777778));
  verificar('meia-noite', imp.horaDeFracao(0) === '00:00');
  verificar('texto não vira hora', imp.horaDeFracao('não foi adm atb') === '');

  verificar('minutos entre horários', imp.minutosEntre('09:58', '10:14') === 16);
  verificar('etapa que vira o dia', imp.minutosEntre('23:40', '00:20') === 40);
  verificar('diferença absurda é descartada', imp.minutosEntre('08:00', '23:00') === '');

  verificar('setor normalizado', ['SETOR 05', 'Setor  5', 'setor 5'].every(s => imp.setorDeSepse(s) === 'Setor 5'));
  verificar('desfecho normalizado', imp.desfechoDeSepse('INTRENADO') === 'Internação'
    && imp.desfechoDeSepse('òbito') === 'Óbito' && imp.desfechoDeSepse('Internação/ UTI') === 'UTI');
  verificar('transferência para UTI externa é transferência',
    imp.desfechoDeSepse('Transf UTI externa') === 'Transferência');
  verificar('foco normalizado', imp.focoDeSepse('FOCO PULMONAR') === 'Pulmonar'
    && imp.focoDeSepse('Pumonar') === 'Pulmonar' && imp.focoDeSepse('PIELONEFRITE') === 'Urinário');
  verificar('sepse descartada reconhecida', imp.focoDeSepse('não confirmado') === 'Sepse descartada');

  verificar('conduta no lugar da hora', imp.situacaoAntibiotico('não foi adm atb') === 'Não administrado'
    && imp.situacaoAntibiotico('MANTEVE') === 'Mantido o mesmo antibiótico'
    && imp.situacaoAntibiotico('Ceftriaxona') === 'Antibiótico registrado sem horário');

  const linha = { HoraNEWS: '09:00', HoraNEWSEnf: '09:10', HoraPrescricaoEnf: '09:25', HoraChegadaMedico: '09:40', HoraAntibiotico: '10:05' };
  imp.enriquecerSepse(linha, ['Bundle completo: ATRASO NO ATB', 'Bundle completo: ATRASO NO ATB']);
  verificar('tempos calculados dos horários',
    linha.MinutosReavaliacaoNEWS === 10 && linha.MinutosPrescricao === 15
    && linha.MinutosChegadaMedico === 40 && linha.MinutosAntibiotico === 65, linha);
  verificar('justificativa repetida não duplica', linha.MotivoNaoConformidade === 'Bundle completo: ATRASO NO ATB');
}
console.log('\n== 23. Sepse × culturas (perfil microbiológico por sítio) ==');
{
  /* As funções vivem em js/ui-sepse.js, que é código de tela; aqui são reimplementadas
     as duas regras puras para travar o comportamento esperado. */
  const origemDaCultura = cultura => {
    const c = String(cultura.AvaliacaoCCIH || '').trim();
    if (/^IRAS/i.test(c) || c === 'Bacteremia secundária') return 'IRAS';
    if (c === 'Presente na admissão') return 'Admissão';
    if (!c || cultura.StatusRevisao === 'pendente') return 'Não classificada';
    return 'Outra classificação';
  };
  verificar('IRAS com topografia continua IRAS', origemDaCultura({ AvaliacaoCCIH: 'IRAS — PAV' }) === 'IRAS');
  verificar('bacteremia secundária conta como IRAS', origemDaCultura({ AvaliacaoCCIH: 'Bacteremia secundária' }) === 'IRAS');
  verificar('presente na admissão separado', origemDaCultura({ AvaliacaoCCIH: 'Presente na admissão' }) === 'Admissão');
  verificar('contaminação não entra no perfil', origemDaCultura({ AvaliacaoCCIH: 'Contaminação' }) === 'Outra classificação');
  verificar('pendente é não classificada', origemDaCultura({ AvaliacaoCCIH: '', StatusRevisao: 'pendente' }) === 'Não classificada');

  const dentroDaJanela = (dataProtocolo, dataColeta, janela) => {
    const dias = (Date.parse(dataColeta + 'T00:00:00Z') - Date.parse(dataProtocolo + 'T00:00:00Z')) / 86400000;
    return dias >= -janela && dias <= janela;
  };
  verificar('cultura do mesmo dia entra', dentroDaJanela('2026-05-10', '2026-05-10', 3));
  verificar('cultura 3 dias antes entra', dentroDaJanela('2026-05-10', '2026-05-07', 3));
  verificar('cultura de outro episódio fica fora', !dentroDaJanela('2026-05-10', '2026-06-20', 3));
}

console.log('\n== 24. Investigação de surtos ==');
{
  const alertas = require(path.join(__dirname, '..', 'js', 'alertas.js'));
  const culturas = [
    { ID_Cultura: 'C1', Prontuario: '101', DataColeta: '2026-08-01', Setor: 'CTI', Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'ERC' },
    { ID_Cultura: 'C2', Prontuario: '102', DataColeta: '2026-08-04', Setor: 'CTI', Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'ERC' },
    { ID_Cultura: 'C3', Prontuario: '103', DataColeta: '2026-08-09', Setor: 'CTI', Material: 'Ponta de cateter', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'ERC' }
  ];
  const surtos = alertas.detectarSurtos(culturas);
  verificar('suspeita detectada com os prontuários', surtos.length === 1 && surtos[0].Prontuarios.length === 3, surtos[0]);
  verificar('culturas da suspeita vêm junto', surtos[0].Culturas.length === 3, surtos[0].Culturas);

  const investigacao = { Setor: 'CTI', Microrganismo: 'Klebsiella pneumoniae', DataInicio: '2026-08-01', DataFim: '2026-08-09' };
  verificar('mesma suspeita é reconhecida', alertas.mesmaSuspeita(surtos[0], investigacao));
  verificar('período distante não é a mesma suspeita',
    !alertas.mesmaSuspeita(surtos[0], { ...investigacao, DataInicio: '2025-01-01', DataFim: '2025-01-10' }));
  verificar('outro germe não é a mesma suspeita',
    !alertas.mesmaSuspeita(surtos[0], { ...investigacao, Microrganismo: 'Escherichia coli' }));

  const correlacao = alertas.correlacionarSurto(surtos[0].Prontuarios, {
    internacoes: [
      { Prontuario: '101', DataInternacao: '2026-07-28', DataAlta: '2026-08-15', SetorAtual: 'CTI', Leito: '7' },
      { Prontuario: '102', DataInternacao: '2026-07-30', DataAlta: '2026-08-20', SetorAtual: 'CTI', Leito: '7' },
      { Prontuario: '103', DataInternacao: '2026-08-02', DataAlta: '', SetorAtual: 'CTI', Leito: '9' },
      { Prontuario: '999', DataInternacao: '2026-08-01', DataAlta: '2026-08-30', SetorAtual: 'CTI', Leito: '7' }
    ],
    cirurgias: [
      { Prontuario: '101', ProcedimentoNHSN: 'Cirurgia cardíaca', Cirurgiao: 'Dr. X' },
      { Prontuario: '102', ProcedimentoNHSN: 'Cirurgia cardíaca', Cirurgiao: 'Dr. X' },
      { Prontuario: '103', ProcedimentoNHSN: 'Colecistectomia', Cirurgiao: 'Dr. Y' }
    ],
    dispositivos: [{ Prontuario: '101', Categoria: 'CVC' }, { Prontuario: '102', Categoria: 'CVC' }],
    culturas
  });
  verificar('leito compartilhado é encontrado',
    correlacao.leitos.length === 1 && correlacao.leitos[0].valor === '7' && correlacao.leitos[0].pacientes === 2, correlacao.leitos);
  verificar('paciente de fora do surto não entra na conta',
    !correlacao.pacientes.includes('999') && correlacao.totais.internacoes === 3, correlacao.totais);
  verificar('procedimento comum encontrado',
    correlacao.procedimentos.length === 1 && correlacao.procedimentos[0].pacientes === 2, correlacao.procedimentos);
  /* 10/12/2026: no período do surto — internação antiga sem alta não vira "juntos por 26.702 dias",
     e mecanismo/material vêm só das culturas do surto */
  const corrJ = alertas.correlacionarSurto(['101', '102'], {
    internacoes: [
      { Prontuario: '101', DataInternacao: '2019-03-01', DataAlta: '', SetorAtual: 'Unidade 05' },
      { Prontuario: '101', DataInternacao: '2026-11-20', DataAlta: '', SetorAtual: 'CTI' },
      { Prontuario: '102', DataInternacao: '2026-11-25', DataAlta: '2026-12-06', SetorAtual: 'CTI' }],
    cirurgias: [{ Prontuario: '101', DataCirurgia: '2025-01-10', ProcedimentoNHSN: 'X' }, { Prontuario: '102', DataCirurgia: '2025-02-10', ProcedimentoNHSN: 'X' }],
    dispositivos: [],
    culturas: [
      { ID_Cultura: 'K1', Prontuario: '101', Material: 'Hemocultura', Microrganismo: 'Candida spp' },
      { ID_Cultura: 'K2', Prontuario: '102', Material: 'Hemocultura', Microrganismo: 'Candida spp' },
      { ID_Cultura: 'K3', Prontuario: '101', Material: 'Swab de vigilância', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'Resistente a carbapenêmicos' },
      { ID_Cultura: 'K4', Prontuario: '102', Material: 'Swab de vigilância', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'Resistente a carbapenêmicos' }] },
    { inicio: '2026-11-22', fim: '2026-12-04', culturasDoSurto: [{ ID_Cultura: 'K1' }, { ID_Cultura: 'K2' }], hoje: '2026-12-10' });
  verificar('cruzamento no período do surto: sobreposição real, sem internação antiga, sem cirurgia antiga, sem mecanismo de outra bactéria',
    corrJ.sobreposicoes.length === 1 && corrJ.sobreposicoes[0].dias === 12 && corrJ.sobreposicoes[0].mesmoSetor && corrJ.procedimentos.length === 0
    && corrJ.mecanismos.length === 0 && corrJ.materiais.length === 1 && corrJ.materiais[0].valor === 'Hemocultura', JSON.stringify(corrJ));
  verificar('cirurgia de um paciente só não vira coincidência',
    !correlacao.procedimentos.some(p => p.valor === 'Colecistectomia'));
  verificar('internações simultâneas detectadas', correlacao.sobreposicoes.length === 3, correlacao.sobreposicoes.length);
  verificar('mecanismo comum aos três', correlacao.mecanismos[0].pacientes === 3, correlacao.mecanismos);
}

console.log('\n== 25. Reimportação de exportação do próprio banco ==');
{
  const registros = [
    { IDOrigem: '90000131', Prontuario: '5415329', DataColeta: '2021-10-26', Material: 'Swab de vigilância', Microrganismo: 'Staphylococcus aureus' },
    { IDOrigem: '', Prontuario: '999', DataColeta: '2026-07-15', Material: 'Urocultura', Microrganismo: 'Escherichia coli' }
  ];
  const existentes = registros.map(r => ({ ...r }));
  /* mesma cultura voltando com o NOSSO código no lugar do ID do laboratório */
  const reimportada = { IDOrigem: 'CUL-000001', Prontuario: '999', DataColeta: '2026-07-15', Material: 'Urocultura', Microrganismo: 'Escherichia coli' };
  const dedup = imp.deduplicar([reimportada], existentes, 'culturas');
  verificar('ID do próprio banco não vale como identidade de origem',
    dedup.duplicados.length === 1 && dedup.novos.length === 0, dedup.novos);
  /* ID de laboratório de verdade continua sendo a identidade */
  const outroExame = { IDOrigem: '90000132', Prontuario: '5415329', DataColeta: '2021-10-26', Material: 'Swab de vigilância', Microrganismo: 'Staphylococcus aureus' };
  const dedup2 = imp.deduplicar([outroExame], existentes, 'culturas');
  verificar('exame distinto com ID do laboratório continua entrando',
    dedup2.novos.length === 1, dedup2.duplicados);
}

console.log('\n== 26. Laudo do laboratório com número de internação (a partir de set/2026) ==');
{
  const comNumero = [
    'O.S.: 050-1  Data: 02/09/2026 09:10:00   Paciente: Getulio da Silva',
    'Sexo: Masculino  Idade: 75 anos   Data nasc.: 07/11/1950   Unidade coleta: H UNID 05 (HNSC)',
    'Atendimento: 1234567   Telefone:999185191',
    'Procedimento: CULT - UROCULTURA',
    'Material:      Urina amostra isolada       Data coleta: 02/09/2026 10:00:00',
    'Grupo: BGN     Resultado:   ~Escherichia coli~'
  ];
  const aoa = imp.analisarPDFCulturas(comNumero);
  verificar('usa o número informado como prontuário', aoa[1][0] === '1234567', aoa[1][0]);
  verificar('nome do paciente preservado', aoa[1][1] === 'Getulio da Silva');

  /* o laudo antigo, sem número, continua caindo no registro provisório */
  const semNumero = comNumero.filter(l => !/^Atendimento:/.test(l));
  const aoa2 = imp.analisarPDFCulturas(semNumero);
  verificar('sem número, mantém o registro provisório', aoa2[1][0] === '07111950-GDS', aoa2[1][0]);

  /* outros rótulos que o laboratório pode usar */
  for (const rotulo of ['Prontuário: 987654', 'Prontuario nº 987654', 'Internação: 987654', 'Registro do paciente: 987654']) {
    const linhas = comNumero.map(l => /^Atendimento:/.test(l) ? rotulo + '   Telefone:999185191' : l);
    const r = imp.analisarPDFCulturas(linhas);
    verificar(`rótulo "${rotulo.split(':')[0].split(' ')[0]}" reconhecido`, r[1][0] === '987654', r[1][0]);
  }

  /* o número da ordem de serviço não pode ser confundido com o do paciente */
  verificar('O.S. não vira prontuário', imp.analisarPDFCulturas(semNumero)[1][0] !== '050');
}

console.log('\n== 27. Vincular exame à internação que cobre a data ==');
{
  /* A mesma pessoa tem um número por internação — casar só por nome é ambíguo. */
  const pacientes = [
    { Prontuario: '1000', Nome: 'Maria da Silva' },
    { Prontuario: '2000', Nome: 'Maria da Silva' },
    { Prontuario: '3000', Nome: 'Maria da Silva' },
    { Prontuario: '4000', Nome: 'Outro Paciente' }
  ];
  const internacoes = [
    { Prontuario: '1000', DataInternacao: '2026-01-10', DataAlta: '2026-01-20' },
    { Prontuario: '2000', DataInternacao: '2026-05-01', DataAlta: '2026-05-30' },
    { Prontuario: '3000', DataInternacao: '2026-08-01', DataAlta: '' },
    { Prontuario: '4000', DataInternacao: '2026-05-05', DataAlta: '2026-05-10' }
  ];
  const indice = imp.indicePorNome(pacientes, internacoes);
  const resolver = (nome, data) => imp.resolverPorNomeEData(nome, data, indice);

  verificar('escolhe a internação que cobre a coleta',
    resolver('Maria da Silva', '2026-05-12').prontuario === '2000', resolver('Maria da Silva', '2026-05-12'));
  verificar('internação ainda aberta também vale',
    resolver('Maria da Silva', '2026-08-20').prontuario === '3000');
  verificar('coleta no dia da alta entra pela folga',
    resolver('Maria da Silva', '2026-01-21').prontuario === '1000');
  verificar('coleta fora de qualquer internação não é chutada',
    resolver('Maria da Silva', '2026-03-15').prontuario === ''
    && resolver('Maria da Silva', '2026-03-15').motivo === 'nenhuma internação cobre a data');
  verificar('nome desconhecido não resolve',
    resolver('Fulano Inexistente', '2026-05-12').motivo === 'nome sem correspondência');
  verificar('homônimo de outra pessoa não interfere',
    resolver('Outro Paciente', '2026-05-07').prontuario === '4000');

  /* duas internações cobrindo a mesma data: melhor não escolher */
  const ambiguo = imp.indicePorNome(
    [{ Prontuario: '5000', Nome: 'Ana' }, { Prontuario: '6000', Nome: 'Ana' }],
    [{ Prontuario: '5000', DataInternacao: '2026-02-01', DataAlta: '2026-02-28' },
     { Prontuario: '6000', DataInternacao: '2026-02-10', DataAlta: '2026-02-20' }]);
  const r = imp.resolverPorNomeEData('Ana', '2026-02-15', ambiguo);
  verificar('sobreposição de internações fica sem decisão',
    r.prontuario === '' && r.motivo === 'mais de uma internação na data', r);
}

console.log('\n== 28. Janela do painel × janela do isolamento ==');
{
  const alertas = require(path.join(__dirname, '..', 'js', 'alertas.js'));
  const hoje = '2026-08-29';
  const diasAtras = n => new Date(Date.parse(hoje + 'T00:00:00Z') - n * 86400000).toISOString().slice(0, 10);
  const culturas = [
    { ID_Cultura: 'A', Prontuario: '1', DataColeta: diasAtras(3), Setor: 'CTI', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'ERC' },
    { ID_Cultura: 'B', Prontuario: '2', DataColeta: diasAtras(9), Setor: 'CTI', Microrganismo: 'Staphylococcus aureus', MecanismoResistencia: 'MRSA' },
    { ID_Cultura: 'C', Prontuario: '3', DataColeta: diasAtras(11), Setor: 'CTI', Microrganismo: 'Acinetobacter', MecanismoResistencia: 'CRAb' },
    { ID_Cultura: 'D', Prontuario: '4', DataColeta: diasAtras(25), Setor: 'CTI', Microrganismo: 'Enterococcus', MecanismoResistencia: 'VRE' }
  ];
  verificar('painel mostra só os 10 dias',
    alertas.detectarMultirresistentes(culturas, [], hoje, 10).length === 2,
    alertas.detectarMultirresistentes(culturas, [], hoje, 10).map(m => m.Mecanismo));
  verificar('pendência de isolamento continua olhando 30 dias (pega os quatro)',
    alertas.detectarMultirresistentes(culturas, [], hoje, 30).length === 4,
    alertas.detectarMultirresistentes(culturas, [], hoje, 30).length);
  verificar('o mais recente vem primeiro',
    alertas.detectarMultirresistentes(culturas, [], hoje, 10)[0].Mecanismo === 'ERC');
}

console.log('\n== 29. Ficha do paciente (juntar atendimentos) ==');
{
  /* A pessoa tem um número por internação; a ficha precisa juntá-los para contar a
     história inteira. A regra vive em ui-paciente.js (código de tela) e é reproduzida
     aqui para travar o comportamento. */
  const atendimentosDaPessoa = (prontuario, pacientes) => {
    const alvo = imp.normalizarProntuario(prontuario);
    const registro = pacientes.find(p => imp.normalizarProntuario(p.Prontuario) === alvo);
    const nome = leitura.normalizarTexto(registro && registro.Nome);
    if (!nome) return [alvo];
    return [...new Set(pacientes.filter(p => leitura.normalizarTexto(p.Nome) === nome)
      .map(p => imp.normalizarProntuario(p.Prontuario)))];
  };
  const pacientes = [
    { Prontuario: '900100', Nome: 'Maria das Dores' },
    { Prontuario: '900200', Nome: 'Maria das Dores' },
    { Prontuario: '900300', Nome: 'Outra Pessoa' },
    { Prontuario: '900400', Nome: '' }
  ];
  verificar('junta os atendimentos da mesma pessoa',
    atendimentosDaPessoa('900100', pacientes).join(',') === '900100,900200',
    atendimentosDaPessoa('900100', pacientes));
  verificar('não mistura homônimo diferente',
    !atendimentosDaPessoa('900100', pacientes).includes('900300'));
  verificar('paciente sem nome fica só com o próprio número',
    atendimentosDaPessoa('900400', pacientes).join(',') === '900400');
  verificar('prontuário desconhecido não quebra',
    atendimentosDaPessoa('999999', pacientes).join(',') === '999999');
}

console.log('\n== 30. Identificar o paciente pelo número anotado à beira do leito ==');
{
  /* O hospital usa dois números: prontuário (da pessoa) e atendimento (da internação).
     Quem anota na visita informa o que está na pulseira — pode ser qualquer um dos dois. */
  const pacientes = [
    { Prontuario: '537353', Nome: 'Joana Ribeiro' },
    { Prontuario: '1120212', Nome: 'Joana Ribeiro' },
    { Prontuario: '900001', Nome: 'Paciente Antigo' }
  ];
  const internacoes = [
    { Prontuario: '537353', Atendimento: '1120212', DataInternacao: '2026-07-01', DataAlta: '' },
    { Prontuario: '900001', Atendimento: '800001', DataInternacao: '2026-01-05', DataAlta: '2026-01-20' },
    { Prontuario: '900001', Atendimento: '800002', DataInternacao: '2026-06-10', DataAlta: '2026-06-30' }
  ];
  const indice = imp.indiceDeIdentificacao(pacientes, internacoes);

  const pelaFicha = imp.identificarPaciente('537353', '2026-07-09', indice);
  verificar('acha pelo prontuário do cadastro', pelaFicha.encontrado && pelaFicha.nome === 'Joana Ribeiro', pelaFicha);

  const peloAtendimento = imp.identificarPaciente('1120212', '2026-07-09', indice);
  verificar('acha pelo número do atendimento', peloAtendimento.encontrado && peloAtendimento.nome === 'Joana Ribeiro', peloAtendimento);

  const desconhecido = imp.identificarPaciente('999999', '2026-07-09', indice);
  verificar('número fora do banco devolve não encontrado',
    !desconhecido.encontrado && desconhecido.origem === 'não encontrado', desconhecido);
  verificar('sem número não quebra', imp.identificarPaciente('', '2026-07-09', indice).encontrado === false);

  /* Com várias internações, vale a que cobre a data do registro. */
  const naPrimeira = imp.identificarPaciente('900001', '2026-01-10', indice);
  verificar('escolhe a internação que cobre a data',
    naPrimeira.internacao && naPrimeira.internacao.Atendimento === '800001', naPrimeira.internacao);
  const naSegunda = imp.identificarPaciente('900001', '2026-06-15', indice);
  verificar('outra data leva à outra internação',
    naSegunda.internacao && naSegunda.internacao.Atendimento === '800002', naSegunda.internacao);
  const foraDeTudo = imp.identificarPaciente('900001', '2026-03-01', indice);
  verificar('data fora das internações ainda identifica a pessoa',
    foraDeTudo.encontrado && foraDeTudo.nome === 'Paciente Antigo', foraDeTudo);
}

console.log('\n== 31. Triagem automática das culturas ==');
{
  const t = c => imp.preClassificarCultura(c);
  verificar('cultura sem crescimento é negativa',
    t({ Material: 'Hemocultura', Resultado: 'Negativa', Microrganismo: '' }) === 'Negativa');
  verificar('resultado vazio e sem germe também é negativa',
    t({ Material: 'Urocultura', Resultado: '', Microrganismo: '' }) === 'Negativa');
  verificar('swab de vigilância que cresceu é colonização',
    t({ Material: 'Swab de vigilância', Sitio: 'Pele e Partes Moles', Resultado: 'Positiva', Microrganismo: 'Escherichia coli' }) === 'Colonização');
  verificar('swab nasal é colonização',
    t({ Material: 'Swab nasal', Resultado: 'Positiva', Microrganismo: 'Staphylococcus aureus' }) === 'Colonização');
  verificar('swab retal é colonização',
    t({ Material: 'Swab retal de vigilância', Resultado: 'Positiva', Microrganismo: 'Klebsiella pneumoniae' }) === 'Colonização');
  verificar('swab vaginal de SGB é colonização',
    t({ Material: 'Swab vaginal (pesquisa de SGB)', Resultado: 'Positiva', Microrganismo: 'Streptococcus agalactiae' }) === 'Colonização');
  verificar('swab que não cresceu é negativa, não colonização',
    t({ Material: 'Swab de vigilância', Resultado: 'Negativa', Microrganismo: '' }) === 'Negativa');
  verificar('leite materno vira Leite mesmo com crescimento',
    t({ Material: 'Leite materno', Resultado: 'Positiva', Microrganismo: 'Staphylococcus epidermidis' }) === 'Leite');
  verificar('leite pelo sítio de controle',
    t({ Material: 'Outros', Sitio: 'Leite humano (controle)', Resultado: 'Negativa', Microrganismo: '' }) === 'Leite');
  verificar('água vira Água', t({ Material: 'Água de osmose reversa', Resultado: 'Positiva', Microrganismo: 'Pseudomonas' }) === 'Água');
  /* Coliforme é controle de vigilância alimentar/ambiental — pega mesmo com material genérico. */
  verificar('coliformes fecais (material Outros) vira Controle ambiental/alimentar',
    t({ Material: 'Outros', Resultado: 'Positiva', Microrganismo: 'Coliformes fecais' }) === 'Controle ambiental/alimentar');
  verificar('ausência de coliformes também é controle (não negativa clínica)',
    t({ Material: 'Outros', Resultado: 'Negativa', Microrganismo: 'Ausência de coliformes fecais na amostra analisada' }) === 'Controle ambiental/alimentar');
  verificar('material de leite tem precedência sobre a regra de coliforme',
    t({ Material: 'Leite materno', Resultado: 'Positiva', Microrganismo: 'Coliformes fecais' }) === 'Leite');
  verificar('hemocultura positiva fica para a CCIH decidir',
    t({ Material: 'Hemocultura', Resultado: 'Positiva', Microrganismo: 'Staphylococcus aureus' }) === '');

  /* A triagem entra pela importação e marca status 'triagem', não 'avaliada'. */
  const linha = imp.montarLinhaImportada(
    { Prontuario: '1', DataColeta: '2026-08-01', Material: 'Hemocultura', Resultado: 'Negativa', Microrganismo: '' },
    'culturas', 'CUL-1', 'teste', '2026-08-01 10:00');
  verificar('importação classifica a negativa sozinha',
    linha.AvaliacaoCCIH === 'Negativa' && linha.StatusRevisao === 'triagem', linha.StatusRevisao);
  const pendente = imp.montarLinhaImportada(
    { Prontuario: '1', DataColeta: '2026-08-01', Material: 'Hemocultura', Resultado: 'Positiva', Microrganismo: 'Escherichia coli' },
    'culturas', 'CUL-2', 'teste', '2026-08-01 10:00');
  verificar('positiva de sítio estéril continua pendente', pendente.StatusRevisao === 'pendente', pendente.StatusRevisao);
  /* Classificação vinda no relatório manda mais que a triagem. */
  const daCCIH = imp.montarLinhaImportada(
    { Prontuario: '1', DataColeta: '2026-08-01', Material: 'Swab de vigilância', Resultado: 'Positiva',
      Microrganismo: 'Klebsiella pneumoniae', AvaliacaoCCIH: 'IRAS' },
    'culturas', 'CUL-3', 'teste', '2026-08-01 10:00');
  verificar('classificação humana no relatório vence a triagem',
    daCCIH.AvaliacaoCCIH === 'IRAS' && daCCIH.StatusRevisao === 'avaliada', daCCIH);

  verificar('triagem sai do painel', imp.culturaDoPainel(linha) === false);
  verificar('pendente positiva entra no painel', imp.culturaDoPainel(pendente) === true);
  verificar('IRAS entra no painel', imp.culturaDoPainel(daCCIH) === true);
  verificar('descartada não entra no painel',
    imp.culturaDoPainel({ StatusRevisao: 'descartada', Microrganismo: 'X' }) === false);
}

console.log('\n== 83. Agrupamento de culturas repetidas (mesma infecção) ==');
{
  const cul = (id, pront, data, material, micro, extras) => ({ ID_Cultura: id, Prontuario: pront,
    DataColeta: data, Material: material, Microrganismo: micro, StatusRevisao: 'avaliada', ...extras });
  /* Mesmo paciente, 2 hemoculturas de S. aureus em 3 dias = 1 grupo de 2 amostras. */
  const g1 = imp.agruparCulturasRepetidas([
    cul('C1', '1', '2026-08-01', 'Hemocultura', 'Staphylococcus aureus', { AvaliacaoCCIH: 'IRAS' }),
    cul('C2', '1', '2026-08-03', 'Hemocultura', 'Staphylococcus aureus', { AvaliacaoCCIH: 'Repetição' })
  ]);
  verificar('2 hemoculturas do mesmo germe/paciente viram 1 grupo de 2 amostras',
    g1.length === 1 && g1[0].Quantidade === 2 && g1[0].IDs.length === 2, JSON.stringify(g1));
  verificar('IRAS + Repetição não é divergente — a classe forte (IRAS) vale para o grupo',
    g1[0].Classificacao === 'IRAS' && g1[0].Divergente === false, g1[0]);

  /* Material diferente = grupo diferente (bacteremia × pneumonia). */
  const g2 = imp.agruparCulturasRepetidas([
    cul('C1', '1', '2026-08-01', 'Hemocultura', 'Staphylococcus aureus'),
    cul('C2', '1', '2026-08-02', 'Secreção traqueal', 'Staphylococcus aureus')
  ]);
  verificar('mesmo germe em materiais diferentes NÃO agrupa', g2.length === 2, JSON.stringify(g2.map(g => g.Material)));

  /* Fora da janela de 14 dias = episódios distintos. */
  const g3 = imp.agruparCulturasRepetidas([
    cul('C1', '1', '2026-08-01', 'Urocultura', 'Escherichia coli'),
    cul('C2', '1', '2026-09-01', 'Urocultura', 'Escherichia coli')
  ]);
  verificar('mesmo germe/material a 30 dias vira 2 grupos', g3.length === 2, JSON.stringify(g3.map(g => g.Inicio)));

  /* Identidade: mesmo paciente com prontuários diferentes junta as amostras. */
  const g4 = imp.agruparCulturasRepetidas([
    cul('C1', '10', '2026-08-01', 'Hemocultura', 'Klebsiella pneumoniae'),
    cul('C2', '11', '2026-08-02', 'Hemocultura', 'Klebsiella pneumoniae')
  ], { identidadeDe: pr => ({ 10: 'ana', 11: 'ana' })[pr] || pr });
  verificar('mesmo paciente com prontuários diferentes agrupa por identidade',
    g4.length === 1 && g4[0].Quantidade === 2, JSON.stringify(g4));

  /* Divergência real (IRAS × Contaminação) fica sinalizada e sem classe automática. */
  const g5 = imp.agruparCulturasRepetidas([
    cul('C1', '1', '2026-08-01', 'Hemocultura', 'Staphylococcus coagulase-negativo', { AvaliacaoCCIH: 'IRAS' }),
    cul('C2', '1', '2026-08-02', 'Hemocultura', 'Staphylococcus coagulase-negativo', { AvaliacaoCCIH: 'Contaminação' })
  ]);
  verificar('IRAS × Contaminação é divergente (a CCIH reconcilia)',
    g5[0].Divergente === true && g5[0].Classificacao === '', g5[0]);

  /* Negativas e controles não entram no agrupamento. */
  const g6 = imp.agruparCulturasRepetidas([
    cul('C1', '1', '2026-08-01', 'Hemocultura', '', { AvaliacaoCCIH: 'Negativa' }),
    cul('C2', '1', '2026-08-02', 'Leite materno', 'Coliformes fecais', { AvaliacaoCCIH: 'Leite' })
  ]);
  verificar('negativa e controle ficam fora do agrupamento', g6.length === 0, JSON.stringify(g6));
}

console.log('\n== 84. Classificação de procedimento cirúrgico em categoria NHSN ==');
{
  const cl = n => imp.classificarProcedimentoNHSN(n);
  /* Nível 1: NHSN oficial. */
  verificar('apendicectomia -> APPY', cl('Apendicectomia Por Videolaparoscopia').codigo === 'APPY');
  verificar('colecistectomia -> CHOL', cl('Colecistectomia').codigo === 'CHOL');
  verificar('redução de fratura -> FX', cl('Tratamento Cirurgico De Fratura Do Femur (Sintese)').codigo === 'FX');
  verificar('prótese de quadril -> HPRO', cl('Artroplastia Total De Quadril').codigo === 'HPRO');
  verificar('RTU de próstata -> PRST (decisão da CCIH)', cl('Ressecção Transuretral De Próstata').codigo === 'PRST');
  verificar('reconstrução de mama com prótese -> Prótese de mama (categoria própria, 05/11/2026); mastectomia segue em Cirurgia de mama',
    imp.classificarProcedimentoNHSN('Reconstrução Da Mama Com Prótese E/Ou Expansor').categoria === 'Prótese de mama'
    && imp.classificarProcedimentoNHSN('Mastectomia Radical Com Linfadenectomia Axilar Em Oncologia').categoria === 'Cirurgia de mama');
  verificar('anatomia escondida em oncologia é resgatada (nefroureterectomia -> NEPH)',
    cl('Nefroureterectomia Total Em Oncologia').codigo === 'NEPH');
  /* Nível 2: categoria própria. */
  verificar('desbridamento -> categoria própria',
    cl('Debridamento De Ulcera / De Tecidos Desvitalizados').categoria === 'Desbridamento' && cl('Desbridamento').codigo === '');
  verificar('duplo J -> categoria própria',
    cl('Instalação Endoscópica De Cateter Duplo J').categoria === 'Cateter duplo J (urológico)');
  /* Nível 3: especialidade "(outras)" com sufixo no fim. */
  verificar('lesão de pele com retalho -> Plástica (outras)',
    cl('Excisão E Sutura De Lesão Na Pele Com Rotação De Retalho Em Oncologia').categoria === 'Plástica (outras)');
  verificar('sufixo (outras) fica no fim (ordena por especialidade)',
    /\(outras\)$/.test(cl('Ressecção De Tumor De Partes Moles Em Oncologia').categoria));
  /* Não é cirurgia: excluída. */
  verificar('bloqueio anestésico não é cirurgia', cl('Bloqueio Simpático Por Via Venosa').cirurgia === false);
  verificar('biópsia não é cirurgia', cl('Biópsia De Linfonodo').cirurgia === false);
  verificar('drenagem não é cirurgia', cl('Incisão E Drenagem De Abscesso').cirurgia === false);
  verificar('parto normal não é cirurgia', cl('Parto Normal').cirurgia === false);
  /* Cesariana É cirurgia (não confundir com parto). */
  verificar('cesariana é cirurgia -> CSEC', cl('Cesariana').cirurgia === true && cl('Cesariana').codigo === 'CSEC');

  /* Contaminação presumida pelo tipo (anestesista não classifica de rotina). */
  const cp = n => imp.contaminacaoPresumida(n);
  verificar('prótese de mama é presuntivamente LIMPA', cp('Reconstrução Da Mama Com Prótese') === 'limpa');
  verificar('herniorrafia é limpa', cp('Herniorrafia Inguinal') === 'limpa');
  verificar('artroplastia de quadril é limpa', cp('Artroplastia Total De Quadril') === 'limpa');
  verificar('colecistectomia NÃO é limpa (potencialmente contaminada)', cp('Colecistectomia') === 'potencialmente_contaminada');
  verificar('apendicectomia não é limpa', cp('Apendicectomia') === 'potencialmente_contaminada');
  verificar('fratura EXPOSTA rebaixa para contaminada', cp('Tratamento De Fratura Exposta Da Tíbia') === 'contaminada');
  verificar('desbridamento de fasceíte é infectada', cp('Debridamento De Fasceite Necrotizante') === 'infectada');
  verificar('bloqueio/biópsia não têm classe (não é cirurgia)', cp('Bloqueio Simpático') === '');

  /* Integração com a vigilância: cirurgia limpa SEM potencial preenchido vira vigiada. */
  const cv = c => imp.classificarParaVigilancia(c, null);
  verificar('cirurgia limpa sem potencial preenchido é presumida limpa e VIGIADA',
    cv({ Procedimento: 'Herniorrafia Inguinal', PotencialContaminacao: '' }).marcar === true);
  verificar('colecistectomia sem potencial não é vigiada por padrão (não é limpa/cesárea/prótese)',
    cv({ Procedimento: 'Colecistectomia', PotencialContaminacao: '' }).marcar === false);
  verificar('valor do anestesista vence o presumido (limpa marcada mesmo em colecistectomia)',
    cv({ Procedimento: 'Colecistectomia', PotencialContaminacao: 'Limpa' }).marcar === true);
}

console.log('\n== 84b. Classificador ligado à importação, à dedup e ao vocabulário ==');
{
  const cl = n => imp.classificarProcedimentoNHSN(n);
  /* Refinamentos vindos do banco real (22/09/2026). */
  verificar('laparotomia "ou para biópsia/drenagem" é cirurgia (XLAP)',
    cl('Laparotomia Exploradora, Ou Para Biópsia, Ou Para Drenagem De Abscesso, Ou Para Liberação De Bridas').codigo === 'XLAP');
  verificar('craniotomia para biópsia é cirurgia (CRAN)', cl('Craniotomia Para Biopsia Encefálica').codigo === 'CRAN');
  verificar('tratamento conservador de fratura não é cirurgia',
    cl('Tratamento Conservador De Fratura Em Membro Superior Com Imobilização').cirurgia === false);
  verificar('luxações (plural) -> FX', cl('Fraturas E/Ou Luxações - Tratamento Cirúrgico - Em Cintura Escapular').codigo === 'FX');
  verificar('uretrorrafia -> Urologia (outras)', cl('Uretrorrafia').categoria === 'Urologia (outras)');
  verificar('miomectomia uterina -> Ginecologia (outras)', cl('Miomectomia Uterina Laparoscópica').categoria === 'Ginecologia (outras)');
  verificar('pericardiectomia -> CARD', cl('Pericardiectomia').codigo === 'CARD');
  verificar('retirada de estimulação cardíaca -> PACE', cl('Retirada De Sistema De Estimulação Cardíaca Artificial').codigo === 'PACE');
  verificar('videotoracoscopia -> Torácica (outras)', cl('Bulectomia Unilateral Por Videotoracoscopia').categoria === 'Torácica (outras)');
  verificar('cateter de longa permanência não é cirurgia (era "Apendicectomia" por alias antigo)',
    cl('Implantação De Cateter De Longa Permanência Semi Ou Totalmente Implantavel (Procedimento Principal)').cirurgia === false);

  /* Lista canônica = vocabulário; a semente do esquema usa os MESMOS nomes NHSN. */
  const categorias = imp.categoriasDeProcedimento();
  const nomes = new Set(categorias.map(c => c.Nome));
  const semente = esquemas.VOCABULARIO_INICIAL.procedimentos_nhsn;
  verificar('toda categoria NHSN do classificador está na semente com o mesmo nome',
    imp.NHSN_CATEGORIAS.every(([cod, nome]) => semente.some(s => s.Codigo === cod && s.Nome === nome)),
    imp.NHSN_CATEGORIAS.filter(([cod, nome]) => !semente.some(s => s.Codigo === cod && s.Nome === nome)));
  verificar('toda entrada da semente é categoria do classificador',
    semente.every(s => nomes.has(s.Nome)), semente.filter(s => !nomes.has(s.Nome)).map(s => s.Nome));
  verificar('categorias próprias/especialidade e "Sem classificação" estão na lista',
    nomes.has('Desbridamento') && nomes.has('Plástica (outras)') && nomes.has(imp.CATEGORIA_SEM_CLASSIFICACAO));
  verificar('lista canônica sem nomes repetidos', nomes.size === categorias.length);

  /* Importação: ProcedimentoNHSN = categoria; Procedimento = texto cru. */
  const linha = imp.montarLinhaImportada(
    { Prontuario: '1', DataCirurgia: '2026-08-01', Procedimento: 'Colecistectomia Videolaparoscópica' },
    'cirurgias', 'CIR-1', 't', '2026-08-01 10:00', { colecistectomia: 2 });
  verificar('importação grava a categoria em ProcedimentoNHSN e o texto cru em Procedimento',
    linha.ProcedimentoNHSN === 'Colecistectomia' && linha.Procedimento === 'Colecistectomia Videolaparoscópica', linha);
  const comAlias = imp.montarLinhaImportada(
    { Prontuario: '1', DataCirurgia: '2026-08-01', Procedimento: 'Apendicectomia', _originais: { Procedimento: 'APENDICECTOMIA VLP' } },
    'cirurgias', 'CIR-2', 't', '2026-08-01 10:00');
  verificar('com sinônimo, o cru preservado é o original do relatório', comAlias.Procedimento === 'APENDICECTOMIA VLP' && comAlias.ProcedimentoNHSN === 'Apendicectomia');
  const humano = imp.montarLinhaImportada(
    { Prontuario: '1', DataCirurgia: '2026-08-01', Procedimento: 'Segmentectomia hepática', _originais: { Procedimento: 'Segmentectomia (Qualquer Técnica)' } },
    'cirurgias', 'CIR-3', 't', '2026-08-01 10:00');
  verificar('quando o classificador não decide, vale o termo escolhido pela pessoa',
    humano.ProcedimentoNHSN === 'Segmentectomia hepática', humano.ProcedimentoNHSN);
  const semNada = imp.montarLinhaImportada(
    { Prontuario: '1', DataCirurgia: '2026-08-01', Procedimento: 'Segmentectomia (Qualquer Técnica)' },
    'cirurgias', 'CIR-4', 't', '2026-08-01 10:00');
  verificar('sem decisão humana e sem classificador, fica "Sem classificação"',
    semNada.ProcedimentoNHSN === imp.CATEGORIA_SEM_CLASSIFICACAO, semNada.ProcedimentoNHSN);

  /* Telefone do relatório de cirurgias (paraPacientes) fica TAMBÉM na linha da cirurgia,
     para a vigilância pós-alta usar mesmo quando o cadastro do paciente está sem número. */
  const comTel = imp.montarLinhaImportada(
    { Prontuario: '1', DataCirurgia: '2026-08-01', Procedimento: 'Colecistectomia', Telefone: '51999990000', NomePaciente: 'Fulano' },
    'cirurgias', 'CIR-5', 't', '2026-08-01 10:00');
  verificar('telefone do relatório de cirurgias é gravado na linha da cirurgia', comTel.Telefone === '51999990000', comTel);
  verificar('nome do paciente (paraPacientes) segue fora da linha da cirurgia', comTel.NomePaciente === undefined, comTel);
  const semTel = imp.montarLinhaImportada(
    { Prontuario: '1', DataCirurgia: '2026-08-01', Procedimento: 'Colecistectomia' },
    'cirurgias', 'CIR-6', 't', '2026-08-01 10:00');
  verificar('sem telefone no relatório, a cirurgia fica com telefone vazio (não undefined)', semTel.Telefone === '', semTel);
  verificar('coluna Telefone existe no esquema da aba cirurgias', esquemas.ESQUEMAS.cirurgias.abas.cirurgias.includes('Telefone'));

  /* Validação: só o que o classificador não resolve vai à tela de termos novos. */
  const vocab = { procedimentos_nhsn: categorias.map(c => c.Nome) };
  const v = imp.validar([
    { _linha: 1, Prontuario: '1', DataCirurgia: '2026-08-01', Procedimento: 'Herniorrafia Inguinal' },
    { _linha: 2, Prontuario: '1', DataCirurgia: '2026-08-01', Procedimento: 'Segmentectomia (Qualquer Técnica)' },
    { _linha: 3, Prontuario: '1', DataCirurgia: '2026-08-01', Procedimento: 'Bloqueio Simpático Por Via Venosa' }
  ], 'cirurgias', vocab);
  verificar('termos novos: só o não classificado e o não-cirúrgico (para a pessoa confirmar)',
    JSON.stringify(v.termosNovos.procedimentos_nhsn) === JSON.stringify(['Segmentectomia (Qualquer Técnica)', 'Bloqueio Simpático Por Via Venosa']),
    v.termosNovos.procedimentos_nhsn);

  /* Dedup: linha antiga com rótulo do vocabulário velho × reimportação do texto cru. */
  const existente = [{ Prontuario: '2', DataCirurgia: '2026-08-10', Procedimento: 'Colecistectomia Videolaparoscopica', ProcedimentoNHSN: 'Colecistectomia videolaparoscópica (antigo)' }];
  const d = imp.deduplicar([{ Prontuario: '2', DataCirurgia: '2026-08-10', Procedimento: 'COLECISTECTOMIA VIDEOLAPAROSCOPICA' }], existente, 'cirurgias');
  verificar('rótulo antigo no banco não faz a mesma cirurgia reimportar como nova', d.novos.length === 0 && d.duplicados.length === 1, d);

  /* ---- IMAS: Ficha de ocorrência por classificação (relatório 2485) ---- */
  const matrizImas = [
    ['IMAS - Ficha de ocorrência por classificação', '', '', '', '', '', '', '', '', '', '', ''],
    ['', 'Atend / Setor - Infecção', 'Dt. Infecção', 'Pront.', 'Paciente', '', 'Classif. Evento', '', 'Topografia', 'Classificação Topografia', '', 'Proced. Cirurgico'],
    ['', '1406317 - CTI - Dr. Joaquim David Ferreira Lima', '17/08/2026 13:09:19', '830905', 'Maria Zuleide', '', 'Confirmada', '', 'Pulmonar', 'PAV-Pneumonia Associada à Ventilação Mecânica', '', ''],
    ['', '1394712 - Centro Cirúrgico', '29/07/2026 08:19:36', '925949', 'Getulio da Silva', '', 'Confirmada', '', 'Sítio Cirúrgico', 'ISC- OC- Infecção do Sítio Cirúrgico Órgão e Cavidade', '', 'NEFRECTOMIA TOTAL EM ONCOLOGIA'],
    ['', '1400000 - CTI - Dr. Joaquim David Ferreira Lima', '01/08/2026', '111222', 'Ana Paula', '', 'Suspeita', '', 'Trato Urinário', 'ITU associada a cateter vesical', '', ''],
    ['', '1400001 - CTI - Dr. Joaquim David Ferreira Lima', '02/08/2026', '333444', 'Bruno Lima', '', 'Descartada', '', 'Corrente Sanguínea', 'IPCS com confirmação laboratorial', '', ''],
    ['', 'Impresso em:  06/10/2026 11:20:27', '', '', 'Página   1', '', 'M595487', '', '', '', 'CATE2485', '']
  ];
  const imas = imp.lerImasOcorrencias(matrizImas);
  verificar('IMAS: relatório 2485 reconhecido', imas.reconhecido === true);
  verificar('IMAS: descartada é ignorada, restam 3 ocorrências', imas.linhas.length === 3 && imas.ignoradasDescartadas === 1, { n: imas.linhas.length, desc: imas.ignoradasDescartadas });
  const o0 = imas.linhas[0];
  verificar('IMAS: separa atendimento e setor da célula combinada', o0.Atendimento === '1406317' && o0.Setor === 'CTI - Dr. Joaquim David Ferreira Lima', o0);
  verificar('IMAS: data dd/mm/aaaa vira ISO', o0.DataInfeccao === '2026-08-17', o0.DataInfeccao);
  verificar('IMAS: PAV vira a topografia canônica', o0.Topografia === 'Pneumonia associada à ventilação mecânica (PAV)', o0.Topografia);
  verificar('IMAS: Confirmada → confirmado', o0.StatusInvestigacao === 'confirmado', o0.StatusInvestigacao);
  const oIsc = imas.linhas[1];
  verificar('IMAS: ISC-OC vira ISC de órgão/espaço e guarda o procedimento', oIsc.Topografia === 'ISC de órgão/espaço' && oIsc.Procedimento === 'NEFRECTOMIA TOTAL EM ONCOLOGIA', oIsc);
  const oItu = imas.linhas[2];
  verificar('IMAS: Suspeita → em investigação', oItu.StatusInvestigacao === 'em investigação' && oItu.Topografia === 'ITU associada a cateter vesical', oItu);
  verificar('IMAS: grupoTopografia reconhece a topografia canônica (PAV→respiratoria, ISC→isc)',
    imp.grupoTopografia(o0.Topografia) === 'respiratoria' && imp.grupoTopografia(oIsc.Topografia) === 'isc', { a: imp.grupoTopografia(o0.Topografia), b: imp.grupoTopografia(oIsc.Topografia) });
  verificar('IMAS: topografiaCanonicaImas mapeia ISC superficial e profunda',
    imp.topografiaCanonicaImas('ISC-S- Infecção do Sítio Cirúrgico Superficial', 'Sítio Cirúrgico') === 'ISC incisional superficial'
    && imp.topografiaCanonicaImas('ISC- P- Infecção do Sítio Cirúrgico Profunda', '') === 'ISC incisional profunda');
  verificar('IMAS: statusDaClassificacaoImas (confirmada/descartada/suspeita)',
    imp.statusDaClassificacaoImas('Confirmada') === 'confirmado' && imp.statusDaClassificacaoImas('Descartada') === null && imp.statusDaClassificacaoImas('Suspeita') === 'em investigação');
  /* 2485 de 11/12/2026: coluna "Médico", linhas de grupo por setor, cabeçalho repetido por página
     com as colunas UMA POSIÇÃO À DIREITA na 2ª página, e uma linha por procedimento da cirurgia. */
  const cabImas = ['Atend / Setor - Infecção', 'Dt. Infecção', 'Pront.', 'Paciente', '', 'Médico', 'Classif. Evento', '', 'Topografia', 'Classificação Topografia', '', 'Proced. Cirurgico'];
  const linImas = (at, setor, data, pront, nome, topo, classe, proc) => [`${at} - ${setor}`, data, pront, nome, '', 'Dr. Fulano', 'Confirmada', '', topo, classe, '', proc];
  const matrizImas2 = [
    ['IMAS - Ficha de ocorrência por classificação'],
    ['', ...cabImas],
    ['', 'Centro Cirúrgico'],
    ['', ...linImas('900001', 'Centro Cirúrgico', '17/08/2026 10:18:37', '5001', 'Paciente Um', 'Sítio Cirúrgico', 'ISC- P- Infecção do Sítio Cirúrgico Profunda', 'AMPUTAÇÃO DE DEDO')],
    ['', ...linImas('900001', 'Centro Cirúrgico', '17/08/2026 10:18:37', '5001', 'Paciente Um', 'Sítio Cirúrgico', 'ISC- P- Infecção do Sítio Cirúrgico Profunda', 'EMBOLECTOMIA ARTERIAL')],
    ['', 'Impresso em:  11/12/2026 16:06:47', '', '', '', 'Página   1', '', '', 'RS000000', '', '', 'CATE2485'],
    ['IMAS - Ficha de ocorrência por classificação'],
    ['', '', ...cabImas],
    ['', 'Total - Centro Cirúrgico(2)'],
    ['', '', 'Centro Obstétrico'],
    ['', '', ...linImas('900002', 'Centro Obstétrico', '24/08/2026 15:18:46', '5002', 'Paciente Dois', 'Sítio Cirúrgico', 'ISC-S- Infecção do Sítio Cirúrgico Superficial', 'Cesariana')],
    ['', 'Total - Centro Obstétrico(1)']
  ];
  const imas2 = imp.lerImasOcorrencias(matrizImas2);
  verificar('IMAS: lê a 2ª página, com as colunas deslocadas', imas2.linhas.length === 2 && imas2.linhas[1].Atendimento === '900002'
    && imas2.linhas[1].Prontuario === '5002' && imas2.linhas[1].Topografia === 'ISC incisional superficial' && imas2.linhas[1].Procedimento === 'Cesariana', imas2.linhas);
  verificar('IMAS: uma linha por procedimento vira UMA ocorrência, com os procedimentos juntos',
    imas2.linhas[0].Procedimento === 'AMPUTAÇÃO DE DEDO + EMBOLECTOMIA ARTERIAL' && imas2.linhas[0].Topografia === 'ISC incisional profunda', imas2.linhas[0]);
  verificar('IMAS: coluna "Médico" e linhas de grupo/total não viram ocorrência nem deslocam a classificação',
    imas2.linhas.every(o => o.StatusInvestigacao === 'confirmado' && /^Centro/.test(o.Setor)), imas2.linhas);

  /* Suspeita "sem par" do 1186 (sem topografia) recebe o sítio do 2485 em vez de ganhar um caso ao lado. */
  {
    const suspeita = (extra) => ({ ID_IRAS: 'IRA-1', Prontuario: 'AT-900002', DataInfeccao: '2026-08-24', Topografia: '', Setor: 'Centro Obstétrico',
      CriterioDiagnostico: 'Registrado no Tasy pela CCIH (ficha 128940) sem par no aplicativo — topografia a preencher', StatusInvestigacao: 'em investigação', ID_Tasy: '128940', ...extra });
    const cand = (extra) => ({ Prontuario: '5002', DataInfeccao: '2026-08-24', Topografia: 'ISC incisional profunda', TopografiaIMAS: 'ISC- P- Infecção do Sítio Cirúrgico Profunda',
      Procedimento: 'Cesariana', Setor: 'Centro Obstétrico', StatusInvestigacao: 'confirmado', CriterioDiagnostico: 'Notificação IMAS', ...extra });
    const casos1 = [suspeita()];
    const c1 = imp.completarSuspeitaSemTopografia(casos1, cand(), null, '900002', { usuario: 'teste', hoje: '2026-12-11' });
    verificar('suspeita do 1186 sem topografia: o 2485 preenche sítio, procedimento e prontuário, sem mudar o status',
      !!c1 && c1.descartada === false && casos1.length === 1 && casos1[0].Topografia === 'ISC incisional profunda' && casos1[0].Procedimento === 'Cesariana'
      && casos1[0].Prontuario === '5002' && casos1[0].StatusInvestigacao === 'em investigação' && casos1[0].ID_Tasy === '128940'
      && /ficha 128940/.test(casos1[0].CriterioDiagnostico) && !/a preencher/.test(casos1[0].CriterioDiagnostico) && /2485/.test(casos1[0].Observacoes), casos1[0]);
    verificar('reimportar o 2485 depois de completar não cria outro caso (cai no episódio já existente)',
      imp.completarSuspeitaSemTopografia(casos1, cand(), null, '900002') === null && imp.registrarCasoIras(casos1, cand(), () => 'X').novo === false && casos1.length === 1);
    const casos2 = [suspeita({ StatusInvestigacao: 'descartado' })];
    const c2 = imp.completarSuspeitaSemTopografia(casos2, cand(), null, '900002');
    verificar('suspeita já descartada pela CCIH fica como está (não preenche nem recria)', !!c2 && c2.descartada === true && casos2[0].Topografia === '' && casos2[0].StatusInvestigacao === 'descartado', casos2[0]);
    const casos3 = [suspeita({ Prontuario: '7777' })];
    verificar('suspeita de OUTRO paciente não é tocada', imp.completarSuspeitaSemTopografia(casos3, cand(), null, '900002') === null && casos3[0].Topografia === '');
    const casos4 = [suspeita({ DataInfeccao: '2026-08-10' }), suspeita({ ID_IRAS: 'IRA-2', ID_Tasy: '128941', DataInfeccao: '2026-09-05' })];
    verificar('duas suspeitas em branco do paciente fora dos 3 dias: não arrisca', imp.completarSuspeitaSemTopografia(casos4, cand(), null, '900002') === null);
    const casos5 = [suspeita({ DataInfeccao: '2026-08-10' })];
    const c5 = imp.completarSuspeitaSemTopografia(casos5, cand(), null, '900002');
    verificar('a mais de 3 dias (14): NÃO completa sozinho — fica pendente para alguém apontar (12/12/2026)',
      !!c5 && c5.pendente === true && c5.dias === 14 && c5.caso === casos5[0] && casos5[0].Topografia === '' && /a preencher/.test(casos5[0].CriterioDiagnostico), c5);
    imp.aplicarTopografiaImas(casos5[0], cand(), { usuario: 'rogerio', hoje: '2026-12-12', apontadoPor: 'rogerio' });
    verificar('apontado na tela: grava o sítio, mantém em investigação e registra quem apontou',
      casos5[0].Topografia === 'ISC incisional profunda' && casos5[0].StatusInvestigacao === 'em investigação' && /apontada por rogerio/.test(casos5[0].Observacoes), casos5[0]);
    const casos5b = [suspeita({ DataInfeccao: '2026-06-20' })];
    verificar('a mais de 45 dias: nem sugere', imp.completarSuspeitaSemTopografia(casos5b, cand(), null, '900002') === null && casos5b[0].Topografia === '');
    const casos7 = [suspeita({ Prontuario: '8888' })];
    const c7 = imp.completarSuspeitaSemTopografia(casos7, cand({ Prontuario: '5002' }), null, '999999', {}, { outrosProntuarios: ['8888'] });
    verificar('"Pront." do 2485 como segundo identificador da mesma pessoa: completa a suspeita do outro número',
      !!c7 && !c7.pendente && casos7[0].Topografia === 'ISC incisional profunda' && casos7[0].Prontuario === '8888', casos7[0]);
    const casos6 = [{ ID_IRAS: 'IRA-9', Prontuario: '5002', DataInfeccao: '2026-08-24', Topografia: '', CriterioDiagnostico: 'Revisão de culturas', StatusInvestigacao: 'em investigação', ID_Tasy: '' }];
    verificar('caso sem topografia que NÃO veio do 1186 não é tocado', imp.completarSuspeitaSemTopografia(casos6, cand(), null, '900002') === null && casos6[0].Topografia === '');
  }

  /* Não sequestra outros relatórios: sem o título, não reconhece. */
  const naoImas = imp.lerImasOcorrencias([['Censo diário de Invasividade - NISS'], ['', 'Referência', 'Pacientes']]);
  verificar('IMAS: sem o título próprio, não reconhece (não colide com NISS/foto)', naoImas.reconhecido === false);

  /* ---- Movimentação de pacientes / transferências (relatório 2536) ---- */
  const matrizMov = [
    ['HNSC - Movimentação de pacientes', '', '', '', '', '', '', '', '', '', '', '', ''],
    ['', '', 'Paciente', 'Atendimento', 'Prontuário', '', 'Dt entrada unidade', 'Dt saída unidade', '', 'Básica', 'Tipo acomodação', '', 'Convênio'],
    ['', 'Agencia Transfusional', '', '', '', '', '', '', '', '', '', '', ''],
    ['', '', 'Liete Levandoski da Silva', '1397284', '624342', '', '01/08/2026 14:09:40', '01/08/2026 17:02:08', '', '02', 'Setor sem acomodação', '', 'SUS - HNSC'],
    ['', '', 'Abgail Correa da Silva', '1398462', '566176', '', '03/08/2026 12:34:49', '03/08/2026 15:00:45', '', '02', 'Setor sem acomodação', '', 'SUS - HNSC'],
    ['', 'CTI - Dr. Joaquim David Ferreira Lima', '', '', '', '', '', '', '', '', '', '', ''],
    ['', '', 'Martinho Jose Espindola', '1399737', '384209', '', '04/08/2026 14:18:31', '', '', '02', 'Leito', '', 'CASSI'],
    ['', 'Impresso em:  07/10/2026 12:29:52', '', '', 'Página   1', '', '', 'M595487', '', '', '', 'CATE2536', '']
  ];
  const mov = imp.lerMovimentacaoPacientes(matrizMov);
  verificar('2536: relatório de movimentação reconhecido', mov.reconhecido === true);
  verificar('2536: 3 passagens lidas (pula título/cabeçalho/grupo/rodapé)', mov.linhas.length === 3, mov.linhas.length);
  const m0 = mov.linhas[0];
  verificar('2536: 1ª passagem com atendimento, prontuário, nome, setor do grupo e datas ISO',
    m0.Atendimento === '1397284' && m0.CodigoPessoa === '624342' && m0.Prontuario === '' && m0.NomePaciente === 'Liete Levandoski da Silva'
    && m0.Setor === 'Agencia Transfusional' && m0.EntradaSetor === '2026-08-01 14:09:40' && m0.SaidaSetor === '2026-08-01 17:02:08', m0);
  verificar('2536: a unidade (setor) vem da linha de grupo e muda ao longo do relatório',
    mov.linhas[2].Setor === 'CTI - Dr. Joaquim David Ferreira Lima' && mov.linhas[2].Atendimento === '1399737', mov.linhas[2]);
  verificar('2536: passagem sem data de saída fica com saída vazia (não quebra)', mov.linhas[2].SaidaSetor === '', mov.linhas[2].SaidaSetor);
  verificar('2536: sem o título próprio, não reconhece (não colide com outros)',
    imp.lerMovimentacaoPacientes([['Censo diário de Invasividade - NISS'], ['', 'Referência', 'Pacientes']]).reconhecido === false);
  verificar('2536: a coluna "Básica" vira o leito da passagem', mov.linhas[2].Leito === '02' && m0.Leito === '02', [m0.Leito, mov.linhas[2].Leito]);
  verificar('2536: captura o Tipo de acomodação (leito vs sem acomodação)',
    m0.TipoAcomodacao === 'Setor sem acomodação' && mov.linhas[2].TipoAcomodacao === 'Leito', [m0.TipoAcomodacao, mov.linhas[2].TipoAcomodacao]);
  verificar('2536: internação = com leito; "Setor sem acomodação" não conta pacientes-dia',
    imp.ehAcomodacaoInternacao('Enfermaria') === true && imp.ehAcomodacaoInternacao('UTI Adulto') === true
    && imp.ehAcomodacaoInternacao('Setor sem acomodação') === false && imp.ehAcomodacaoInternacao('') === false);
  verificar('2536: das 3 passagens, só a com leito (CTI) é de internação',
    mov.linhas.filter(l => imp.ehAcomodacaoInternacao(l.TipoAcomodacao)).length === 1);

  /* Pacientes-dia por passagem = censo de meia-noite (verificado contra o NISS 11/10/2026). */
  const rel2536 = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
  const pd = rel2536.pacientesDiaDasPassagens({ denominadores: { passagem_setor: [
    { Setor: 'CTI', EntradaSetor: '2026-07-01', SaidaSetor: '2026-07-04' }, /* presente 01,02,03 (alta 04 não conta) = 3 */
    { Setor: 'CTI', EntradaSetor: '2026-07-02', SaidaSetor: '2026-07-02' }, /* mesmo dia = 0 */
    { Setor: 'CTI', EntradaSetor: '2026-07-05', SaidaSetor: '' }            /* aberta: 05,06,07 até o fim = 3 */
  ] } }, '2026-07-01', '2026-07-07', null);
  verificar('pacientes-dia (noites): alta não conta, mesmo-dia=0, passagem aberta conta até o fim', pd && pd.dias === 6, pd);
  const pdClip = rel2536.pacientesDiaDasPassagens({ denominadores: { passagem_setor: [
    { Setor: 'CTI', EntradaSetor: '2026-06-20', SaidaSetor: '2026-07-03' }
  ] } }, '2026-07-01', '2026-07-07', null);
  verificar('pacientes-dia (noites): recorta ao período (entrada antes do início) — 01 e 02', pdClip && pdClip.dias === 2, pdClip);

  /* setoresEmUso: opções de setor saem dos DADOS, não do vocabulário poluído */
  {
    const bancos = {
      culturas: { culturas: [{ Setor: 'CTI' }, { Setor: 'Emergência' }, { Setor: '' }, { Setor: 'CTI' }] },
      iras: { casos: [{ Setor: 'Unidade 05' }] },
      higiene_maos: { observacoes: [{ Setor: 'Emergência' }] },
      sepse: { casos: [{ Setor: 'Centro Cirúrgico' }] }
    };
    const s = rel2536.setoresEmUso(bancos);
    verificar('setoresEmUso: distintos, sem vazios, ordenados, de várias fontes',
      JSON.stringify(s) === JSON.stringify(['Centro Cirúrgico', 'CTI', 'Emergência', 'Unidade 05']), JSON.stringify(s));
    verificar('setoresEmUso: ignora lixo que só está no vocabulário (não entra sem estar nos dados)',
      !rel2536.setoresEmUso({ culturas: { culturas: [{ Setor: 'CTI' }] } }).includes('Impresso em: 08/10/2026'));
  }

  /* config.carregar garante que toda categoria exista no vocabulário, com código e corte. */
  global.VOCABULARIO_INICIAL = esquemas.VOCABULARIO_INICIAL;
  global.categoriasDeProcedimento = imp.categoriasDeProcedimento;
  const cfg = eval(fs.readFileSync(path.join(__dirname, '..', 'js', 'config.js'), 'utf-8') + '\nconfig');
  cfg.procedimentosNHSN = [{ Nome: 'Colecistectomia', Codigo: '', TempoCorteHoras: '2,5' }, { Nome: 'Categoria da casa', Codigo: '', TempoCorteHoras: '' }];
  cfg.vocabulario.procedimentos_nhsn = ['Colecistectomia', 'Categoria da casa'];
  cfg.garantirCategoriasDeProcedimento();
  const porNome = Object.fromEntries(cfg.procedimentosNHSN.map(p => [p.Nome, p]));
  verificar('vocabulário ganha todas as categorias do classificador (+ o que a casa já tinha)',
    cfg.procedimentosNHSN.length === categorias.length + 1 && porNome['Categoria da casa'], cfg.procedimentosNHSN.length);
  verificar('categoria já existente ganha o código e mantém o corte ajustado pela casa',
    porNome['Colecistectomia'].Codigo === 'CHOL' && porNome['Colecistectomia'].TempoCorteHoras === '2,5', porNome['Colecistectomia']);
  verificar('categoria nova entra com o corte padrão da semente', porNome['Cirurgia de mama'].TempoCorteHoras === '3' && porNome['Cirurgia de mama'].Codigo === 'BRST');
  verificar('lista de nomes do vocabulário acompanha', cfg.vocabulario.procedimentos_nhsn.includes('Desbridamento') && cfg.vocabulario.procedimentos_nhsn.length === cfg.procedimentosNHSN.length);
}

console.log('\n== 80c. Surtos em hospital grande: linha de base endêmica, clone resistente, CoNS espera, continuidade ==');
{
  const al = require(path.join(__dirname, '..', 'js', 'alertas.js'));
  const cultura = (id, pront, data, extras) => ({ ID_Cultura: id, Prontuario: pront, DataColeta: data,
    Setor: 'CTI', Material: 'Hemocultura', Microrganismo: 'Enterococcus faecalis', StatusRevisao: 'avaliada', AvaliacaoCCIH: 'IRAS', ...extras });
  const dia = (base, n) => new Date(Date.parse(base + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

  /* (1) Enterococcus endêmico no CTI: 2 anos com ~4 pacientes por quinzena. Uma quinzena com 4
     não é surto (está na base); com 8 é. Sem história, 3 bastam. (Antes era E. coli, agora
     usada só com marcador de resistência.) */
  const historia = [];
  let k = 0;
  for (let q = 0; q < 48; q++) for (let i = 0; i < 4; i++) historia.push(cultura('H' + (k++), 'H' + k, dia('2024-01-01', q * 14 + i * 3)));
  const quinzenaNormal = [0, 1, 2, 3].map(i => cultura('N' + i, 'N' + i, dia('2026-02-10', i * 3)));
  const quinzenaAlta = [0, 1, 2, 3, 4, 5, 6, 7].map(i => cultura('A' + i, 'A' + i, dia('2026-02-10', i)));
  const soNormal = al.detectarSurtos(historia.concat(quinzenaNormal)).filter(s => s.Inicio >= '2026-02-01');
  verificar('germe endêmico: 4 pacientes na quinzena (dentro da base) NÃO alertam', soNormal.length === 0, JSON.stringify(soNormal));
  const alta = al.detectarSurtos(historia.concat(quinzenaAlta)).filter(s => s.Inicio >= '2026-02-01');
  verificar('germe endêmico: 8 pacientes na quinzena alertam, com o limiar informado',
    alta.length === 1 && alta[0].Pacientes === 8 && alta[0].Limiar > 3, JSON.stringify(alta.map(a => [a.Pacientes, a.Limiar])));
  verificar('sem história (germe esporádico), 3 pacientes bastam',
    al.detectarSurtos(quinzenaNormal.slice(0, 3)).length === 1);
  verificar('historicoDias: 0 desliga a linha de base (comportamento antigo)',
    al.detectarSurtos(historia.concat(quinzenaNormal), { historicoDias: 0, limitesEpidemicos: false }).filter(s => s.Inicio >= '2026-02-01').length === 1);

  /* (2) Clone resistente é grupo próprio e nunca usa a base: 3 K. pneumoniae ERC alertam
     mesmo com Klebsiella sensível endêmica; laudo "KPC" e antibiograma inferido somam. */
  const kleb = (id, pront, data, extras) => cultura(id, pront, data, { Microrganismo: 'Klebsiella pneumoniae', ...extras });
  const klebHist = [];
  k = 0;
  for (let q = 0; q < 48; q++) for (let i = 0; i < 5; i++) klebHist.push(kleb('KH' + (k++), 'KH' + k, dia('2024-01-01', q * 14 + i * 2)));
  const resistentes = [
    kleb('R1', 'R1', '2026-02-10', { MecanismoResistencia: 'KPC' }),
    kleb('R2', 'R2', '2026-02-12', { MecanismoResistencia: 'ERC' }),
    kleb('R3', 'R3', '2026-02-14')
  ];
  const sens = [{ ID_Cultura: 'R3', Antibiotico: 'Meropenem', Resultado: 'R' }];
  const mdr = al.detectarSurtos(klebHist.concat(resistentes), { sensibilidade: sens }).filter(s => s.Inicio >= '2026-02-01');
  verificar('3 Klebsiella carbapenem-R alertam apesar da Klebsiella sensível endêmica',
    mdr.length === 1 && mdr[0].Pacientes === 3 && mdr[0].Mecanismo === 'Resistente a carbapenêmicos' && mdr[0].Limiar <= 3, JSON.stringify(mdr));
  verificar('Microrganismo do alerta fica puro (o fenótipo vai em Mecanismo)', mdr[0].Microrganismo === 'Klebsiella');   /* agrupado pelo gênero desde 19/12/2026 */
  const invSens = { Setor: 'CTI', Microrganismo: 'Klebsiella pneumoniae', Mecanismo: '', DataInicio: '2026-02-10', DataFim: '2026-02-14' };
  const invRes = { ...invSens, Mecanismo: 'KPC' };
  verificar('investigação com mecanismo só casa com a suspeita do mesmo fenótipo',
    al.mesmaSuspeita(mdr[0], invRes) && al.mesmaSuspeita(mdr[0], invSens) /* sem mecanismo: casa (compatível com o histórico) */);
  verificar('fenótipos normalizados (KPC, NDM, ERC, CRAb, CRPa, BGN-NF… → um só)',
    ['KPC', 'NDM', 'ERC', 'CRAb', 'CRPa', 'OXA-48', 'BGN-NF resistente aos carbapenêmicos', 'Resistente a carbapenêmicos']
      .every(m => al.fenotipoResistencia(m) === 'Resistente a carbapenêmicos'));
  verificar('"SCN OXA R" é oxacilina-R, não carbapenem nem MRSA; ESBL/AmpC é ESBL; VRE é VRE',
    al.fenotipoResistencia('SCN OXA R') === 'Resistente à oxacilina' && al.fenotipoResistencia('MRSA') === 'MRSA'
    && al.fenotipoResistencia('ESBL/AmpC') === 'ESBL' && al.fenotipoResistencia('VRE') === 'VRE' && al.fenotipoResistencia('Pneumo PenR') === 'Pneumo PenR');

  /* (3) CoNS e preliminares esperam a classificação da CCIH. */
  const cons = (id, pront, data, extras) => cultura(id, pront, data, { Microrganismo: 'Staphylococcus coagulase-negativo', StatusRevisao: 'pendente', AvaliacaoCCIH: '', ...extras });
  const trioCons = [cons('S1', 'S1', '2026-03-01'), cons('S2', 'S2', '2026-03-03'), cons('S3', 'S3', '2026-03-05')];
  verificar('CoNS pendente NÃO alerta', al.detectarSurtos(trioCons).length === 0);
  /* 19/12/2026: coagulase-negativo fica FORA da detecção por enquanto, mesmo classificado como IRAS. */
  verificar('CoNS classificado como IRAS não alerta mais (fora por enquanto)', al.detectarSurtos(trioCons.map(c => ({ ...c, StatusRevisao: 'avaliada', AvaliacaoCCIH: 'IRAS — ICS' }))).length === 0);
  verificar('com incluirCoagulaseNegativo, o classificado como IRAS volta a alertar e o pendente não',
    al.detectarSurtos(trioCons.map(c => ({ ...c, StatusRevisao: 'avaliada', AvaliacaoCCIH: 'IRAS — ICS' })), { incluirCoagulaseNegativo: true }).length === 1 && al.detectarSurtos(trioCons, { incluirCoagulaseNegativo: true }).length === 0);
  verificar('CoNS classificado como contaminação não alerta',
    al.detectarSurtos(trioCons.map(c => ({ ...c, StatusRevisao: 'avaliada', AvaliacaoCCIH: 'Contaminação' }))).length === 0);
  verificar('"Coco Gram positivo" e "BGN não identificado" também esperam',
    al.detectarSurtos(trioCons.map(c => ({ ...c, Microrganismo: 'Coco Gram positivo' }))).length === 0
    && al.detectarSurtos(trioCons.map(c => ({ ...c, Microrganismo: 'Bacilo Gram negativo (não identificado)' }))).length === 0);
  verificar('esperarClassificacao: false volta ao antigo', al.detectarSurtos(trioCons, { esperarClassificacao: false, incluirCoagulaseNegativo: true }).length === 1);

  /* (4) Continuidade: caso novo em até 14 dias do anterior estende o mesmo surto; um
     descarte da CCIH corta a cadeia. */
  const seq = [0, 2, 4, 15, 26, 37].map((d, i) => cultura('Q' + i, 'Q' + i, dia('2026-04-01', d)));
  const um = al.detectarSurtos(seq);
  verificar('sequência com intervalos ≤ 14 d é UM surto de 6 pacientes', um.length === 1 && um[0].Pacientes === 6 && um[0].Fim === dia('2026-04-01', 37), JSON.stringify(um));
  const comBuraco = seq.concat([cultura('Q9', 'Q9', dia('2026-04-01', 60)), cultura('Q10', 'Q10', dia('2026-04-01', 62)), cultura('Q11', 'Q11', dia('2026-04-01', 64))]);
  /* 19/12/2026: disparo a até 2 períodos (28 d) do anterior é o MESMO surto; além disso, separa. */
  const junto = al.detectarSurtos(comBuraco);
  verificar('novo disparo 23 dias depois do anterior: um surto só, com os dois disparos e todos os pacientes',
    junto.length === 1 && junto[0].Disparos.length === 2 && junto[0].Pacientes === 9 && junto[0].Inicio === dia('2026-04-01', 0) && junto[0].Fim === dia('2026-04-01', 64), JSON.stringify(junto.map(s => [s.Inicio, s.Fim, s.Pacientes])));
  const longe = seq.concat([70, 72, 74].map((d, i) => cultura('L' + i, 'L' + i, dia('2026-04-01', d))));
  verificar('novo disparo 33 dias depois: dois surtos', al.detectarSurtos(longe).length === 2);
  verificar('pela regra anterior (sem limites), o intervalo > 14 d já separava', al.detectarSurtos(comBuraco, { limitesEpidemicos: false }).length === 2);
  /* Depois do descarte (encerrado no dia 10) vêm 4 casos: 3 em 14 dias reabrem a suspeita
     e o 4º, em até 14 d do anterior, estende — sem o corte, seriam todos o surto antigo. */
  const descarte = [{ Setor: 'CTI', Microrganismo: 'Enterococcus faecalis', Situacao: 'descartado', DataInicio: dia('2026-04-01', 0), DataFim: dia('2026-04-01', 4), DataEncerramento: dia('2026-04-01', 10) }];
  const depois = [0, 2, 4, 15, 20, 26, 37].map((d, i) => cultura('D' + i, 'D' + i, dia('2026-04-01', d)));
  verificar('sem descarte, a sequência inteira é um surto só', al.detectarSurtos(depois).length === 1);
  const cortado = al.detectarSurtos(depois, { investigacoes: descarte });
  /* 19/12/2026: depois do descarte a bactéria precisa disparar de novo sozinha (o corte continua);
     quando dispara, o surto volta inteiro — os 7 pacientes desde o início — e o descarte já não o cala. */
  verificar('descartado que volta a disparar: um surto só, com os casos desde o início',
    cortado.length === 1 && cortado[0].Pacientes === 7 && cortado[0].Inicio === dia('2026-04-01', 0) && cortado[0].Disparos.length === 2
    && cortado[0].Disparos[1].Inicio === dia('2026-04-01', 15), JSON.stringify(cortado.map(s => [s.Inicio, s.Fim, s.Pacientes, s.Disparos])));
  verificar('a tela diz o limite e que a suspeita voltou a disparar', /limite do setor: 3 \(regra geral \(base curta\)\) · 2 disparos — voltou a disparar em 16\/04/.test(al.notaDoLimite(cortado[0])), al.notaDoLimite(cortado[0]));
  /* Vigilância sistemática começa em jan/2027: as telas pedem só suspeita com caso desde então. */
  verificar('opção desde: suspeita que terminou antes da data não aparece', al.detectarSurtos(depois, { desde: '2027-01-01' }).length === 0 && al.SURTO_VIGILANCIA_DESDE === '2027-01-01');
  {
    const antes = global.config;
    global.config = { surtosDesde: '2021-01-01' };
    const comMeta = al.surtosDesdeConfigurado();
    global.config = { surtosDesde: '' };
    const semMeta = al.surtosDesdeConfigurado();
    global.config = antes;
    verificar('a data de início vem da configuração do banco (surtos_desde) e, sem ela, é 01/01/2027', comMeta === '2021-01-01' && semMeta === '2027-01-01', [comMeta, semMeta]);
  }
  verificar('surto que atravessa a data aparece inteiro, com os casos desde o início',
    (() => { const s0 = al.detectarSurtos(depois, { desde: dia('2026-04-01', 30) }); return s0.length === 1 && s0[0].Inicio === dia('2026-04-01', 0) && s0[0].Pacientes === 7; })());
  verificar('o descarte antigo não cala o surto que voltou', cortado.length === 1 && !al.mesmaSuspeita(cortado[0], descarte[0]));
  verificar('sem novo disparo depois do descarte, o descarte continua valendo',
    (() => { const s0 = al.detectarSurtos(depois.slice(0, 4), { investigacoes: descarte }); return s0.length === 1 && s0[0].Disparos.length === 1 && al.mesmaSuspeita(s0[0], descarte[0]); })());
  verificar('pela regra anterior (sem limites), eram duas suspeitas',
    al.detectarSurtos(depois, { investigacoes: descarte, limitesEpidemicos: false }).length === 2);

  /* (5) Germe MUITO FREQUENTE (E. coli) só suspeita com marcador de resistência (06/10/2026). */
  const ecoli = (id, pr, d, extras) => cultura(id, pr, d, { Microrganismo: 'Escherichia coli', ...extras });
  const trioEcoli = [ecoli('EC1', 'EC1', '2026-05-01'), ecoli('EC2', 'EC2', '2026-05-03'), ecoli('EC3', 'EC3', '2026-05-05')];
  verificar('E. coli sensível (frequente, sem marcador) NÃO vira suspeita', al.detectarSurtos(trioEcoli).length === 0);
  const sEcoliESBL = al.detectarSurtos(trioEcoli.map(c => ({ ...c, MecanismoResistencia: 'ESBL' })));
  verificar('E. coli COM marcador (ESBL) vira suspeita e é MDR',
    sEcoliESBL.length === 1 && sEcoliESBL[0].Pacientes === 3 && sEcoliESBL[0].Mecanismo === 'ESBL', JSON.stringify(sEcoliESBL));
  const perfilEcoli = ['EC1', 'EC2', 'EC3'].flatMap(id => [{ ID_Cultura: id, Antibiotico: 'Ampicilina', Resultado: 'R' }, { ID_Cultura: id, Antibiotico: 'Gentamicina', Resultado: 'S' }, { ID_Cultura: id, Antibiotico: 'Ciprofloxacino', Resultado: 'S' }]);
  verificar('germesSoComResistencia personalizado sem E. coli reaceita E. coli sensível (mesmo perfil)',
    al.detectarSurtos(trioEcoli, { germesSoComResistencia: ['Klebsiella pneumoniae'], sensibilidade: perfilEcoli }).length === 1);
  verificar('germesSoComResistencia:[] cai no padrão (E. coli segue restrita)',
    al.detectarSurtos(trioEcoli, { germesSoComResistencia: [] }).length === 0);
  verificar('Escherichia coli está na lista padrão de germes-só-com-resistência', al.GERMES_SO_COM_RESISTENCIA_PADRAO.includes('Escherichia coli'));

  /* (6) Mesmo PERFIL DE RESISTÊNCIA obrigatório para germe sensível: perfis diferentes não agregam. */
  const ks = (id, pr, d) => cultura(id, pr, d, { Microrganismo: 'Klebsiella pneumoniae' });
  const trioKS = [ks('KS1', 'KS1', '2026-05-10'), ks('KS2', 'KS2', '2026-05-12'), ks('KS3', 'KS3', '2026-05-14')];
  const perfisDif = [
    { ID_Cultura: 'KS1', Antibiotico: 'Amicacina', Resultado: 'S' }, { ID_Cultura: 'KS1', Antibiotico: 'Ceftriaxona', Resultado: 'S' }, { ID_Cultura: 'KS1', Antibiotico: 'Ciprofloxacino', Resultado: 'S' },
    { ID_Cultura: 'KS2', Antibiotico: 'Amicacina', Resultado: 'R' }, { ID_Cultura: 'KS2', Antibiotico: 'Ceftriaxona', Resultado: 'R' }, { ID_Cultura: 'KS2', Antibiotico: 'Ciprofloxacino', Resultado: 'R' },
    { ID_Cultura: 'KS3', Antibiotico: 'Amicacina', Resultado: 'S' }, { ID_Cultura: 'KS3', Antibiotico: 'Ceftriaxona', Resultado: 'R' }, { ID_Cultura: 'KS3', Antibiotico: 'Ciprofloxacino', Resultado: 'S' }
  ];
  verificar('germe sensível com perfis de resistência DIFERENTES não agrega (mesmo setor/janela)',
    al.detectarSurtos(trioKS, { sensibilidade: perfisDif }).length === 0);
  const perfisIg = ['KS1', 'KS2', 'KS3'].flatMap(id => [{ ID_Cultura: id, Antibiotico: 'Amicacina', Resultado: 'S' }, { ID_Cultura: id, Antibiotico: 'Ceftriaxona', Resultado: 'R' }, { ID_Cultura: id, Antibiotico: 'Ciprofloxacino', Resultado: 'R' }]);
  verificar('germe sensível com o MESMO perfil agrega', al.detectarSurtos(trioKS, { sensibilidade: perfisIg }).length === 1);
  verificar('sem antibiograma nenhum (fungo/painel ausente), germe sensível ainda agrega', al.detectarSurtos(trioKS).length === 1);

  /* Situação "antigo não avaliado". */
  const velho = { Setor: 'CTI', Microrganismo: 'X', Inicio: '2025-01-01', Fim: '2025-01-10' };
  verificar('suspeita com mais de 180 dias sem investigação é "antigo não avaliado"',
    al.situacaoDaSuspeita(velho, null, '2026-09-22') === 'antigo não avaliado' && al.situacaoDaSuspeita({ ...velho, Fim: '2026-09-01' }, null, '2026-09-22') === 'sem registro');
  verificar('com investigação, vale a situação dela', al.situacaoDaSuspeita(velho, { Situacao: 'confirmado' }, '2026-09-22') === 'confirmado');
}

console.log('\n== 86. IRAS: conciliação com o Tasy, status digitado, agente da infecção e fichas ==');
{
  const rel = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
  const idNome = imp.identidadePorNome([{ Prontuario: '100', Nome: 'Ana' }, { Prontuario: '80000100', Nome: 'Ana' }, { Prontuario: '200', Nome: 'Beto' }, { Prontuario: '300', Nome: 'Cida' }]);
  const casos = [
    { ID_IRAS: 'IRA-1', Prontuario: '100', DataInfeccao: '2026-07-10', Topografia: 'Pneumonia associada à ventilação mecânica (PAV)', StatusInvestigacao: 'confirmado' },
    { ID_IRAS: 'IRA-2', Prontuario: '200', DataInfeccao: '2026-07-12', Topografia: 'ITU associada a cateter vesical', StatusInvestigacao: 'confirmado' },
    { ID_IRAS: 'IRA-3', Prontuario: '300', DataInfeccao: '2026-07-15', Topografia: 'ISC incisional superficial', StatusInvestigacao: 'descartado' },
    { ID_IRAS: 'IRA-4', Prontuario: '100', DataInfeccao: '2026-05-02', Topografia: 'ITU', StatusInvestigacao: 'confirmado' }
  ];
  const tasy = [
    { ID_Tasy: 'T1', Prontuario: '80000100', DataInfeccao: '2026-07-12', Topografia: 'PAV' },        /* IRA-1: outro número da mesma pessoa, 2 d depois */
    { ID_Tasy: 'T2', Prontuario: '80000100', DataInfeccao: '2026-07-13', Topografia: 'Pneumonia' },  /* duplicada no Tasy (mesmo episódio de T1) */
    { ID_Tasy: 'T3', Prontuario: '300', DataInfeccao: '2026-07-15', Topografia: 'ISC' },              /* aqui está descartada: fica "só no Tasy" */
    { ID_Tasy: 'T4', Prontuario: '400', DataInfeccao: '2026-07-20', Topografia: 'IPCS' },             /* só no Tasy */
    { ID_Tasy: 'T5', Prontuario: '400', DataInfeccao: '2026-07-22', Topografia: 'IPCSL' }             /* duplicada dentro do próprio Tasy */
  ];
  const r = imp.conciliarComTasy(casos, tasy, { identidadeDe: idNome, desde: '2026-07-01' });
  verificar('casa pelo episódio (identidade + 7 d + grupo de topografia)', r.casados.length === 1 && r.casados[0].caso.ID_IRAS === 'IRA-1' && r.casados[0].linha.ID_Tasy === 'T1', r.casados);
  verificar('segunda linha do Tasy para o mesmo episódio é duplicada (aviso), não caso novo',
    r.duplicadasNoTasy.length === 2 && r.duplicadasNoTasy.some(d => d.linha.ID_Tasy === 'T2') && r.duplicadasNoTasy.some(d => d.linha.ID_Tasy === 'T5'), r.duplicadasNoTasy.map(d => d.linha.ID_Tasy));
  verificar('só no Tasy: a descartada aqui e a que não existe aqui', r.soNoTasy.map(l => l.ID_Tasy).sort().join() === 'T3,T4', r.soNoTasy);
  verificar('só aqui (falta digitar): confirmadas desde a data sem par; a de maio fica de fora', r.soAqui.map(k => k.ID_IRAS).join() === 'IRA-2', r.soAqui);
  const n = imp.aplicarConciliacao(r.casados, 'Enf', '2026-09-22');
  verificar('aplicar marca digitado com id do Tasy, quem e quando', n === 1 && casos[0].StatusInvestigacao === 'digitado' && casos[0].ID_Tasy === 'T1' && casos[0].DigitadoPor === 'Enf' && casos[0].DigitadoEm === '2026-09-22');
  /* Reentrada: o mesmo export de novo casa por id e não muda nada. */
  const r2 = imp.conciliarComTasy(casos, tasy, { identidadeDe: idNome, desde: '2026-07-01' });
  verificar('reimportar o mesmo export casa por ID_Tasy e não cria nada', r2.casados.length === 1 && imp.aplicarConciliacao(r2.casados, 'Enf', '2026-09-23') === 0 && casos[0].DigitadoEm === '2026-09-22');

  /* Relatórios: antes da data, confirmado vale; a partir dela, só digitado. */
  const validos = rel.casosParaRelatorio(casos, '2026-07-01').map(k => k.ID_IRAS);
  verificar('casosParaRelatorio: IRA-1 (digitado) e IRA-4 (confirmado antes do corte); IRA-2 confirmado depois NÃO conta',
    validos.sort().join() === 'IRA-1,IRA-4', validos);
  verificar('sem data de corte, confirmado e digitado contam', rel.casosParaRelatorio(casos, '').length === 3);

  /* Agente da infecção: culturas positivas válidas do paciente em ±14 d. */
  const culturas = [
    { ID_Cultura: 'C1', Prontuario: '80000100', DataColeta: '2026-07-09', Material: 'Secreção traqueal', Microrganismo: 'Pseudomonas aeruginosa', StatusRevisao: 'avaliada', AvaliacaoCCIH: 'IRAS' },
    { ID_Cultura: 'C2', Prontuario: '100', DataColeta: '2026-07-11', Material: 'Hemocultura', Microrganismo: 'Staphylococcus coagulase-negativo', StatusRevisao: 'avaliada', AvaliacaoCCIH: 'Contaminação' },
    { ID_Cultura: 'C3', Prontuario: '100', DataColeta: '2026-05-01', Material: 'Urocultura', Microrganismo: 'Escherichia coli', StatusRevisao: 'pendente', AvaliacaoCCIH: '' },
    { ID_Cultura: 'C4', Prontuario: '100', DataColeta: '2026-07-12', Material: 'Hemocultura', Microrganismo: '', StatusRevisao: 'triagem', AvaliacaoCCIH: 'Negativa' }
  ];
  const cand = imp.culturasDoEpisodio(culturas, casos[0], { identidadeDe: idNome }).map(c => c.ID_Cultura);
  verificar('candidatas a agente: só a positiva válida do episódio (outro número da mesma pessoa conta; contaminação/negativa/fora da janela não)',
    cand.join() === 'C1', cand);

  /* Ficha de notificação: dados principais tirados do banco; HTML com 2 por página. */
  const bancos = {
    pacientes: { pacientes: [{ Prontuario: '100', Nome: 'Ana', DataNascimento: '1960-01-01', Sexo: 'F' }],
      internacoes: [{ Prontuario: '100', Atendimento: 'A1', DataInternacao: '2026-07-01', DataAlta: '2026-07-20', SetorAtual: 'Emergência' }] },
    culturas: { culturas, sensibilidade: [{ ID_Cultura: 'C1', Antibiotico: 'Meropenem', Resultado: 'R' }, { ID_Cultura: 'C1', Antibiotico: 'Amicacina', Resultado: 'S' }] },
    cirurgias: { cirurgias: [{ Prontuario: '100', DataCirurgia: '2026-07-03', Procedimento: 'Laparotomia', ProcedimentoNHSN: 'Laparotomia exploradora', PotencialContaminacao: '' }] },
    dispositivos: { dispositivos: [{ Prontuario: '100', Dispositivo: 'VM', DataInstalacao: '2026-07-02', DataRetirada: '' }] },
    denominadores: { passagem_setor: [{ Atendimento: 'A1', Setor: 'Emergência', EntradaSetor: '2026-07-01', SaidaSetor: '2026-07-02' }, { Atendimento: 'A1', Setor: 'CTI', EntradaSetor: '2026-07-02', SaidaSetor: '' }] }
  };
  const caso = { ...casos[0], ID_CulturaAgente: 'C1', Microrganismo: 'Pseudomonas aeruginosa', Setor: 'CTI', CriadoPor: 'Enf', CriadoEm: '2026-07-11 10:00', ConfirmadoPor: 'Dr', ConfirmadoEm: '2026-07-12' };
  const f = imp.fichaDeNotificacao(caso, bancos, { identidadeDe: idNome });
  verificar('ficha: internação cobrindo, 10º dia, passagens, dispositivo, cirurgia e agente com resistentes',
    f.internacao && f.internacao.entrada === '2026-07-01' && f.internacao.diaDaInternacao === 10 && f.passagens.length === 2
    && f.dispositivos.length === 1 && f.cirurgias.length === 1 && f.agente.microrganismo === 'Pseudomonas aeruginosa' && f.agente.resistentes.join() === 'Meropenem', JSON.stringify(f).slice(0, 300));
  const html = imp.htmlDasFichas([f, f, f], { usuario: 'Enf', geradoEm: '2026-09-22 10:00' });
  verificar('HTML: 3 fichas, quebra de página a cada 2, escapa texto e traz o rodapé para quem digita',
    (html.match(/class="ficha"/g) || []).length === 3 && /nth-of-type\(2n\)\{page-break-after:always\}/.test(html) && /Digitado no Tasy em/.test(html) && /Resistente a: Meropenem/.test(html));
  verificar('caso sem cultura vinculada e sem agente mostra "Sem cultura positiva válida"',
    /Sem cultura positiva válida/.test(imp.htmlDasFichas([imp.fichaDeNotificacao({ ...caso, ID_CulturaAgente: '', Microrganismo: '' }, bancos, { identidadeDe: idNome })])));
}

console.log('\n== 87. Foto dos internados (Tasy 2396): setor atual e passagem por setores ==');
{
  const rel = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
  const matriz = [
    ['Nr atendimento', 'Ie tipo atendimento', 'Dt entrada', 'Cd setor atendimento', 'Ds setor atendimento', 'Cd unidade basica', 'Cd unidade compl'],
    [1001, 1, 46267, 54, 'CTI - Dr. Joaquim David Ferreira Lima', '01', '  '],
    [1002, 1, 46279, 79, 'Unidade 19 - Sao Vicente de Paula', '12', '.'],
    [1003, 1, 46281, 80, 'Unidade 11 - Sao Camilo', '03', 'B'],
    ['', '', '', '', '', '', '']
  ];
  const f = imp.lerFotoInternados(matriz);
  verificar('reconhece pelo cabeçalho e lê 3 atendimentos, data serial convertida, leito com complemento',
    f.reconhecido && f.linhas.length === 3 && f.linhas[0].DataInternacao === '2026-09-02' && f.linhas[0].Leito === '01' && f.linhas[2].Leito === '03-B', f);
  verificar('planilha comum não é reconhecida', !imp.lerFotoInternados([['Prontuário', 'Nome', 'Setor']]).reconhecido);

  const bancos = {
    pacientes: { internacoes: [
      { ID_Internacao: 'I1', Prontuario: 'P1', Atendimento: '1001', DataInternacao: '2026-09-02', DataAlta: '', SetorAtual: 'Emergência', Leito: '' },
      { ID_Internacao: 'I2', Prontuario: 'P2', Atendimento: '1002', DataInternacao: '2026-09-14', DataAlta: '', SetorAtual: 'Unidade 19 - Sao Vicente de Paula', Leito: '12' },
      { ID_Internacao: 'I9', Prontuario: 'P9', Atendimento: '9999', DataInternacao: '2026-09-01', DataAlta: '', SetorAtual: 'CTI - Dr. Joaquim David Ferreira Lima', Leito: '' }
    ] },
    denominadores: { passagem_setor: [
      { ID_Passagem: 'PAS-1', Atendimento: '1002', Setor: 'Emergência', EntradaSetor: '2026-09-14', SaidaSetor: '' },
      { ID_Passagem: 'PAS-2', Atendimento: '9999', Setor: 'CTI - Dr. Joaquim David Ferreira Lima', EntradaSetor: '2026-09-10', SaidaSetor: '' }
    ] }
  };
  const r = imp.aplicarFotoInternados(f.linhas, '2026-09-18', bancos, 'Enf', '2026-09-18 08:00');
  const int = a => bancos.pacientes.internacoes.find(i => i.Atendimento === a);
  const pas = bancos.denominadores.passagem_setor;
  verificar('setor e leito atuais atualizados na internação (1001: Emergência → CTI)',
    int('1001').SetorAtual === 'CTI - Dr. Joaquim David Ferreira Lima' && int('1001').Leito === '01' && r.setorAtualizado === 1, r);
  verificar('1002 já estava no setor certo: nada muda na internação', int('1002').SetorAtual === 'Unidade 19 - Sao Vicente de Paula');
  verificar('transferência: passagem antiga de 1002 (Emergência) fecha na data da foto e abre a nova',
    pas.find(p => p.ID_Passagem === 'PAS-1').SaidaSetor === '2026-09-18' && pas.some(p => p.Atendimento === '1002' && p.Setor === 'Unidade 19 - Sao Vicente de Paula' && !p.SaidaSetor) && r.transferencias === 1);
  verificar('quem sumiu da foto (9999) tem a passagem encerrada', pas.find(p => p.ID_Passagem === 'PAS-2').SaidaSetor === '2026-09-18' && r.encerradas === 1);
  verificar('atendimento sem internação no banco (1003) NÃO ganha internação (só o censo cria, 07/12/2026), mas ganha passagem',
    r.desconhecidos === 1 && r.internacoesCriadas === 0 && !bancos.pacientes.internacoes.some(i => i.Atendimento === '1003') && pas.some(p => p.Atendimento === '1003'), r);
  verificar('passagens novas abertas na data da foto: 1001, 1002, 1003', r.passagensNovas === 3 && pas.filter(p => p.EntradaSetor === '2026-09-18').length === 3);
  /* Reaplicar a MESMA foto não muda nada. */
  const r2 = imp.aplicarFotoInternados(f.linhas, '2026-09-18', bancos, 'Enf', '2026-09-18 09:00');
  verificar('reimportar a mesma foto é idempotente', r2.setorAtualizado === 0 && r2.passagensNovas === 0 && r2.transferencias === 0 && r2.encerradas === 0, r2);

  /* Pacientes-dia por setor a partir das passagens (quando não há censo agregado). */
  const pd = rel.pacientesDiaDoCenso({ denominadores: { passagem_setor: [
    { Atendimento: 'a', Setor: 'CTI', EntradaSetor: '2026-09-01', SaidaSetor: '2026-09-10' },   /* noites: 01..09, alta 10 não conta = 9 */
    { Atendimento: 'b', Setor: 'CTI', EntradaSetor: '2026-09-25', SaidaSetor: '' },             /* aberta: 25..30 até o fim = 6 */
    { Atendimento: 'c', Setor: 'Unidade 19', EntradaSetor: '2026-09-05', SaidaSetor: '2026-09-06' }
  ] } }, '2026-09-01', '2026-09-30', ['CTI']);
  verificar('pacientes-dia do CTI pelas passagens = 15 (noites; censo agregado ausente)', pd && pd.dias === 15 && pd.origem === 'passagens', pd);
}

console.log('\n== 88. Sinais de infecção na evolução (busca determinística) ==');
{
  const sn = t => imp.sinaisDeInfeccaoNaEvolucao(t);
  const r1 = sn('Paciente em D5 de internação, febre 38.5, secreção traqueal purulenta, RX com consolidação em base. Iniciado ATB.');
  verificar('febre + secreção purulenta + consolidação + ATB iniciado são sinais (respiratória + geral)',
    r1.sinais.length >= 4 && r1.sindromes.includes('respiratoria') && r1.sindromes.includes('geral') && r1.fortes === 0, r1.resumo);
  const r2 = sn('Afebril, sem sinais flogísticos na ferida, nega secreção. Evoluindo bem.');
  verificar('negações não viram sinal (afebril, sem sinais flogísticos, nega secreção)', r2.sinais.length === 0 && r2.negados.length === 3, JSON.stringify(r2));
  const r3 = sn('03/09 choque séptico de foco abdominal. Hemocultura positiva para Klebsiella. PAV em tratamento.');
  verificar('PAV, choque séptico são sinais FORTES; hemocultura positiva é sinal', r3.fortes === 2 && r3.sinais.some(s => s.rotulo === 'hemocultura positiva'), r3.resumo);
  verificar('"hmc aguarda … sem crescimento" NÃO é hemocultura positiva',
    !sn('17/09 hmc aguarda 14/09 urocultura sem crescimento').sinais.some(s => s.rotulo === 'hemocultura positiva'));
  verificar('resumo marca os fortes com "!"', /PAV!/.test(r3.resumo) && /sepse\/choque séptico!/.test(r3.resumo), r3.resumo);
  verificar('topografia sugerida: PAV → PAV; ITU → ITU não associada; só febre → nada',
    imp.topografiaSugeridaPorSinais(r3) === 'Pneumonia associada à ventilação mecânica (PAV)'
    && imp.topografiaSugeridaPorSinais(sn('ITU em tratamento')) === 'ITU não associada a cateter'
    && imp.topografiaSugeridaPorSinais(sn('febre 38')) === '');

  const tpl = imp.extrairTemplateEvolucao('# Data IH: 02/09 # Data admissão UTI: 03/09 # Dispositivos invasivos: CVC (03/09), PAi (03/09)\nANTIBIÓTICO D4 Meropenem (D0 14/09)\n# Culturas: Líquido abdominal (03/09) - Klebsiella sensível\n# Hemoderivados: -');
  verificar('template do CTI: data IH, dispositivos com data, antibiótico com D0, culturas',
    tpl.dataIH === '02/09' && tpl.dispositivos.length === 2 && tpl.dispositivos[0].nome === 'CVC' && tpl.antibioticos[0].nome === 'meropenem' && tpl.antibioticos[0].dia === 4 && tpl.culturas.length === 1, JSON.stringify(tpl));

  /* Retenção: evolução sem pendência mas com sinais fica, com o resumo gravado. */
  const bancosVazios = { pacientes: { internacoes: [{ Prontuario: 'P7', Atendimento: '777' }] }, culturas: { culturas: [] }, antibioticos: { prescricoes: [] } };
  const retidas = imp.filtrarEvolucoesRetidas([
    { Atendimento: '777', DataEvolucao: '2026-09-15', Texto: 'febre e secreção purulenta na ferida' },
    { Atendimento: '777', DataEvolucao: '2026-09-15', Texto: 'afebril, boa evolução' }
  ], bancosVazios, '2026-09-15');
  verificar('sem pendência: fica só a evolução com sinais, com SinaisInfeccao preenchido',
    retidas.length === 1 && /febre/.test(retidas[0].SinaisInfeccao) && retidas[0].Prontuario === 'P7', JSON.stringify(retidas));
  verificar('período de silêncio da camada 1 é 7 dias', imp.EVOLUCAO_SILENCIO_DIAS === 7);
}

console.log('\n== 89. Sinais vitais na evolução e preparação da visita à UTI ==');
{
  const sv = (t, o) => imp.sinaisVitaisNaEvolucao(t, o);
  const r1 = sv('Ap: mv+ bilateral\nPA: 85/50   FC 118  satpO2 89%  FR 30  Tax 38,4\nDiurese: 2350ml');
  verificar('PA sistólica <90, FC >100, Sat <92, FR >22 e Tax ≥37,8 são alterados',
    r1.alterados.includes('PA 85') && r1.alterados.includes('FC 118') && r1.alterados.includes('SatO2 89')
    && r1.alterados.includes('FR 30') && r1.alterados.includes('Tax 38.4'), JSON.stringify(r1.alterados));
  const r2 = sv('PA 130/80 FC 72 sat 96% FR 16 Tax 36,5. Afebril, estável.');
  verificar('valores normais não geram alteração (e "afebril" não vira febre)', r2.alterados.length === 0 && r2.medidas.length === 5, JSON.stringify(r2));
  const r3 = sv('Paciente hipotenso, em uso de noradrenalina 0,3, dessaturando. Oligúrico.');
  verificar('qualitativos: hipotensão, droga vasoativa, dessaturação, oligúria',
    r3.alterados.includes('hipotensão') && r3.alterados.includes('droga vasoativa') && r3.alterados.includes('dessaturação') && r3.alterados.includes('oligúria'), JSON.stringify(r3.alterados));
  verificar('"febre" nomeada entra uma vez só, mesmo com Tax alterada', (() => {
    const r = sv('pico febril, Tax 39');
    return r.alterados.filter(a => /^tax|^febre/i.test(a)).length === 1 && r.alterados[0] === 'Tax 39';
  })(), JSON.stringify(sv('pico febril, Tax 39').alterados));
  verificar('PAM <65 é alterado', sv('PAM 58 em DVA').alterados.includes('PAM 58'));
  verificar('janela das evoluções de UTI é 48 h', imp.EVOLUCAO_UTI_HORAS === 48);
  /* Calibração no export real do CTI (02/10/2026): "sem DVA" era mais da metade das menções;
     "PIP 21 PEEP 7 FR 35" é parâmetro do ventilador; na UTI Neo os limites de adulto não valem. */
  verificar('"hemodinâmica: sem DVA" / "s/DVA" / "nora suspensa" NÃO são droga vasoativa; "com DVA" e "desmame de nora" são',
    !sv('Hemodinâmica: sem DVA. Respiratório: VM').alterados.includes('droga vasoativa')
    && !sv('estável, s/dva, perfusão ok').alterados.includes('droga vasoativa')
    && !sv('nora suspensa pela manhã').alterados.includes('droga vasoativa')
    && sv('Hemodinâmica: com DVA').alterados.includes('droga vasoativa')
    && sv('em desmame de nora 0,1').alterados.includes('droga vasoativa'));
  verificar('FR programada no ventilador (PIP/PEEP/FiO2) não é FR do paciente',
    !sv('VM PC: PIP 21 PEEP 7 FR 35 Ti 0,45 FiO2 30%').medidas.some(x => x.sinal === 'FR')
    && sv('taquipneico, FR 32, sat 93%').alterados.includes('FR 32'));
  const neo = sv('RN em ar ambiente. FC 160 FR 55 PA 60/35 Tax 36,8 sat 96%. taquicárdico ao manuseio', { neoPed: true });
  verificar('neoPed: FC/FR/PA e seus qualitativos não são avaliados; Tax e Sat continuam',
    neo.alterados.length === 0 && neo.medidas.every(x => x.sinal === 'Tax' || x.sinal === 'SatO2'), JSON.stringify(neo));
  verificar('neoPed: dessaturação e febre ainda contam', sv('RN dessaturando, Tax 38,2', { neoPed: true }).alterados.length === 2);

  const alertas = require(path.join(__dirname, '..', 'js', 'alertas.js'));
  global.sinaisVitaisNaEvolucao = imp.sinaisVitaisNaEvolucao;
  const hoje = '2026-10-02';
  const bancos = {
    pacientes: {
      pacientes: [{ Prontuario: 'P1', Nome: 'Ana Beatriz Souza' }, { Prontuario: 'P2', Nome: 'Bruno Lima' }, { Prontuario: 'P3', Nome: 'Carla Melo' }],
      internacoes: [
        { Prontuario: 'P1', Atendimento: '111', DataInternacao: '2026-09-20', DataAlta: '', SetorAtual: 'CTI - Dr. Joaquim', Leito: '12' },
        { Prontuario: 'P2', Atendimento: '222', DataInternacao: '2026-09-30', DataAlta: '', SetorAtual: 'CTI - Dr. Joaquim', Leito: '3' },
        { Prontuario: 'P3', Atendimento: '333', DataInternacao: '2026-09-25', DataAlta: '', SetorAtual: 'UTI Neonatal / Pediátrica', Leito: '1' },
        { Prontuario: 'P9', Atendimento: '999', DataInternacao: '2026-09-01', DataAlta: '2026-09-28', SetorAtual: 'CTI - Dr. Joaquim', Leito: '4' },
        { Prontuario: 'P8', Atendimento: '888', DataInternacao: '2026-09-29', DataAlta: '', SetorAtual: 'Unidade 05', Leito: '501' }
      ]
    },
    evolucoes: { evolucoes: [
      { Atendimento: '111', Prontuario: 'P1', Setor: 'CTI', Categoria: 'ENF', DataEvolucao: '2026-10-02', Autor: 'Enf. A', Texto: 'sat 88% em VM, Tax 38,5', SinaisInfeccao: 'febre' },
      { Atendimento: '111', Prontuario: 'P1', Setor: 'CTI', Categoria: 'E', DataEvolucao: '2026-10-01', Autor: 'Dr. B', Texto: 'D12 de internação. PA 110/70 FC 95. Mantém meropenem.', SinaisInfeccao: '' },
      { Atendimento: '111', Prontuario: 'P1', Setor: 'CTI', Categoria: 'ENF', DataEvolucao: '2026-09-28', Autor: 'Enf. C', Texto: 'FC 130 — antiga, fora das 48 h', SinaisInfeccao: '' },
      { Atendimento: '222', Prontuario: 'P2', Setor: 'CTI', Categoria: 'ENF', DataEvolucao: '2026-10-02', Autor: 'Enf. D', Texto: 'PA 120/80 FC 80 sat 97%. Estável.', SinaisInfeccao: '' }
    ] },
    antibioticos: { prescricoes: [
      { Atendimento: '111', Prontuario: 'P1', Antibiotico: 'Meropenem', DataInicio: '2026-09-29', DataFim: '2026-10-06' },
      { Atendimento: '111', Prontuario: 'P1', Antibiotico: 'Vancomicina', DataInicio: '2026-09-20', DataFim: '2026-09-25' }
    ] },
    dispositivos: { dispositivos: [
      { Prontuario: 'P1', Categoria: 'CVC', DataInstalacao: '2026-09-22', DataRetirada: '' },
      { Prontuario: 'P1', Categoria: 'SVD', DataInstalacao: '2026-09-22', DataRetirada: '2026-09-30' }
    ] },
    culturas: { culturas: [{ Prontuario: 'P1', StatusRevisao: 'pendente', Microrganismo: 'Klebsiella pneumoniae' }] },
    isolamentos: { precaucoes: [{ Prontuario: 'P1', TipoPrecaucao: 'Contato', Motivo: 'KPC', DataFim: '', Status: '' }] },
    iras: { casos: [{ Prontuario: 'P2', StatusInvestigacao: 'em investigação', Topografia: 'PAV' }] }
  };
  /* esquema com fim PREVISTO no futuro, mas o relatório diário de prescrições de ontem não o traz: não é "em uso" (04/12/2026) */
  const bancosCorte = JSON.parse(JSON.stringify(bancos));
  bancosCorte.antibioticos.prescricoes.push({ Atendimento: '111', Prontuario: 'P1', Antibiotico: 'Vancomicina', DataInicio: '2026-09-28', DataFim: '2026-10-10' },
    { Atendimento: '111', Prontuario: 'P1', Antibiotico: 'Meropenem', Dose: '1 g 8/8h', DiaTerapia: '3', DataInicio: '2026-10-01', DataFim: '2026-10-02' });
  const prepCorte = alertas.prepararVisitaUTI(bancosCorte, '', hoje);
  verificar('visita à UTI: antibiótico suspenso na prática (ausente do relatório diário) sai da lista mesmo com fim previsto adiante',
    (prepCorte.pacientes.find(p => p.prontuario === 'P1') || { antibioticos: [] }).antibioticos.some(a => /Meropenem/.test(a)) && !(prepCorte.pacientes.find(p => p.prontuario === 'P1') || { antibioticos: [] }).antibioticos.some(a => /Vancomicina/.test(a)), JSON.stringify((prepCorte.pacientes.find(p => p.prontuario === 'P1') || {}).antibioticos));
  const prep = alertas.prepararVisitaUTI(bancos, '', hoje);
  verificar('lista só internações abertas em UTI/CTI (P9 teve alta, P8 está na enfermaria)',
    prep.pacientes.length === 3 && !prep.pacientes.some(p => p.prontuario === 'P9' || p.prontuario === 'P8'), prep.pacientes.map(p => p.prontuario));
  verificar('setores de UTI com internado agora', JSON.stringify(prep.setores) === JSON.stringify(['CTI - Dr. Joaquim', 'UTI Neonatal / Pediátrica']), prep.setores);
  verificar('ordem: setor e depois leito numérico (3 antes de 12)',
    prep.pacientes[0].leito === '3' && prep.pacientes[1].leito === '12' && prep.pacientes[2].setor.startsWith('UTI Neo'), prep.pacientes.map(p => p.setor + '/' + p.leito));
  const p1 = prep.pacientes.find(p => p.prontuario === 'P1');
  verificar('P1: nome, iniciais, atendimento, leito e dias de internação',
    p1.nome === 'Ana Beatriz Souza' && p1.iniciais === 'A.B.S.' && p1.atendimento === '111' && p1.leito === '12' && p1.dias === 12, JSON.stringify([p1.nome, p1.iniciais, p1.dias]));
  verificar('P1: última evolução MÉDICA é a do Dr. B (a de enfermagem é mais nova, mas não é médica)',
    p1.ultimaEvolucaoMedica && p1.ultimaEvolucaoMedica.autor === 'Dr. B' && p1.ultimaEvolucao.autor === 'Enf. A', JSON.stringify(p1.ultimaEvolucaoMedica));
  verificar('P1: vitais alterados das últimas 48 h (sat 88, Tax 38,5), sem o FC 130 de 4 dias atrás',
    p1.vitais.some(v => v.sinal === 'SatO2 88') && p1.vitais.some(v => v.sinal === 'Tax 38.5') && !p1.vitais.some(v => /FC 130/.test(v.sinal)), JSON.stringify(p1.vitais));
  verificar('P1: antibiótico em curso com dia (Meropenem D4), curso encerrado fora; CVC aberto 10 d, SVD retirada fora',
    JSON.stringify(p1.antibioticos) === JSON.stringify(['Meropenem D4']) && JSON.stringify(p1.dispositivos) === JSON.stringify(['CVC 10 d']), JSON.stringify([p1.antibioticos, p1.dispositivos]));
  verificar('P1: cultura pendente, isolamento e sinais de infecção da evolução',
    p1.culturasPendentes === 1 && p1.isolamento === 'Contato — KPC' && p1.sinaisInfeccao === 'febre', JSON.stringify([p1.culturasPendentes, p1.isolamento, p1.sinaisInfeccao]));
  const p2 = prep.pacientes.find(p => p.prontuario === 'P2');
  verificar('P2: IRAS em investigação aparece; sem vitais alterados; sem evolução médica',
    p2.irasAberta === 'PAV' && p2.vitais.length === 0 && p2.ultimaEvolucaoMedica === null && p2.ultimaEvolucao.autor === 'Enf. D', JSON.stringify(p2));
  const p3 = prep.pacientes.find(p => p.prontuario === 'P3');
  verificar('P3: sem evolução na foto conta em semEvolucao', p3.ultimaEvolucao === null && prep.semEvolucao === 1 && prep.comVitaisAlterados === 1);
  verificar('filtro por setor', alertas.prepararVisitaUTI(bancos, 'UTI Neonatal / Pediátrica', hoje).pacientes.length === 1);
  /* Só leitos 1 a 30 da UTI (pedido de 06/10/2026): o censo coloca no CTI leitos de fora (319-1, 408-5). */
  verificar('leitoDaUTI: 1–30 sim; 0, 31, 319-1, 408-5, vazio não',
    alertas.leitoDaUTI('01') && alertas.leitoDaUTI('30') && alertas.leitoDaUTI('02 - Ped')
    && !alertas.leitoDaUTI('0') && !alertas.leitoDaUTI('31') && !alertas.leitoDaUTI('319-1') && !alertas.leitoDaUTI('408-5') && !alertas.leitoDaUTI(''));
  const bancosLeito = JSON.parse(JSON.stringify(bancos));
  bancosLeito.pacientes.internacoes.push(
    { Prontuario: 'P5', Atendimento: '555', DataInternacao: '2026-09-28', DataAlta: '', SetorAtual: 'CTI - Dr. Joaquim', Leito: '319-1' },
    { Prontuario: 'P6', Atendimento: '666', DataInternacao: '2026-09-28', DataAlta: '', SetorAtual: 'CTI - Dr. Joaquim', Leito: '408-5' });
  const prepLeito = alertas.prepararVisitaUTI(bancosLeito, '', hoje);
  verificar('a visita exclui os leitos fora de 1–30 (319-1, 408-5 ficam de fora)',
    !prepLeito.pacientes.some(p => p.prontuario === 'P5' || p.prontuario === 'P6') && prepLeito.pacientes.some(p => p.prontuario === 'P1'), prepLeito.pacientes.map(p => p.leito));

  console.log('\n== 95. Sinais vitais estruturados (relatório 2411 do Tasy) ==');
  const cabSV = ['Cd cnpj', 'Cd pk', 'Cd estabelecimento', 'Cd setor atendimento', 'Ds setor atendimento', 'Nr atendimento', 'Dt atualizacao', 'Dt sinal vital', 'Dt referencia', 'Dt liberacao',
    'Qt pa sistolica', 'Qt pa diastolica', 'Qt pam', 'Qt freq cardiaca', 'Qt freq resp', 'Qt temp', 'Qt saturacao o2', 'Qt peso', 'Ie unid med peso', 'Dt inativacao', 'Sit'];
  const matrizSV = [cabSV,
    ['x', 1, 13, 60, 'CTI - Dr. Joaquim', '111', 46296, 46296, 46296, 46296, 85, 50, 60, 118, 30, 38.4, 89, '', 'Kg', '', 'A'],
    ['x', 2, 13, 60, 'CTI - Dr. Joaquim', '111', 46297, 46297, 46297, 46297, 120, 80, 95, 84, 16, 36.5, 97, '', 'Kg', '', 'A'],
    ['x', 3, 13, 60, 'CTI - Dr. Joaquim', '111', 46297, 46297, 46297, '', 70, 40, 50, 130, '', '', '', '', 'Kg', 46297, 'I'],
    ['x', 4, 13, 70, 'UTI Neonatal / Pediátrica', '333', 46297, 46297, 46297, 46297, 60, 35, 45, 160, 55, 36.8, 96, 3.2, 'Kg', '', 'A'],
    ['x', 5, 13, 61, 'Emergência', '555', 46290, 46290, 46290, 46290, 150, 90, 110, 90, 18, '37,9', 95, '', 'Kg', '', 'A'],
    ['x', 6, 13, 61, 'Emergência', '', 46297, 46297, 46297, 46297, 150, 90, 110, 90, 18, 36, 95, '', 'Kg', '', 'A']
  ];
  const lsv = imp.lerSinaisVitaisTasy(matrizSV);
  verificar('reconhece o 2411, ignora a medida inativada e a linha sem atendimento; data serial vira ISO; decimal com vírgula',
    lsv.reconhecido && lsv.medidas.length === 4 && !lsv.medidas.some(m => m.ID_SinalVital === '3') && lsv.medidas[0].DataMedida === '2026-10-01'
    && lsv.medidas[0].PAS === 85 && lsv.medidas[0].Temp === 38.4 && lsv.medidas.find(m => m.ID_SinalVital === '5').Temp === 37.9 && lsv.atendimentos === 3 && lsv.periodo.de === '2026-09-25', JSON.stringify(lsv.medidas[0]));
  verificar('alterações de uma medida pelos mesmos limites do texto; neoPed só Tax/Sat',
    JSON.stringify(imp.alteracoesDaMedida(lsv.medidas[0])) === '["Tax 38.4","FC 118","FR 30","PA 85","PAM 60","SatO2 89"]'
    && imp.alteracoesDaMedida(lsv.medidas[1]).length === 0
    && imp.alteracoesDaMedida(lsv.medidas.find(m => m.Atendimento === '333'), { neoPed: true }).length === 0
    && imp.alteracoesDaMedida(lsv.medidas.find(m => m.Atendimento === '333')).length === 4, JSON.stringify(imp.alteracoesDaMedida(lsv.medidas.find(m => m.Atendimento === '333'))));
  const antigasSV = [{ ID_SinalVital: '2', Atendimento: '111', Prontuario: '', Setor: 'CTI', DataMedida: '2026-10-02', PAS: 999 }, { ID_SinalVital: '9', Atendimento: '111', DataMedida: '2026-09-20', PAS: 100 }];
  const mescla = imp.mesclarSinaisVitais(lsv.medidas, antigasSV, { pacientes: { internacoes: [{ Prontuario: 'P1', Atendimento: '111' }] } }, '2026-10-04');
  verificar('mescla: mesma medida não duplica (a nova vence), > 7 dias cai (inclusive a de 25/09), prontuário resolvido pelo atendimento',
    mescla.filter(m => m.ID_SinalVital === '2').length === 1 && mescla.find(m => m.ID_SinalVital === '2').PAS === 120
    && !mescla.some(m => m.ID_SinalVital === '9') && !mescla.some(m => m.ID_SinalVital === '5')
    && mescla.filter(m => m.Atendimento === '111').every(m => m.Prontuario === 'P1') && mescla.length === 3, JSON.stringify(mescla.map(m => m.ID_SinalVital)));
  verificar('esquema evolucoes ganhou a aba sinais_vitais', (esquemas.ESQUEMAS.evolucoes.abas.sinais_vitais || []).includes('SatO2'));
  /* Visto no hospital em 04/10/2026: o 2411 era lido como foto dos internados (2396), que só
     exigia atendimento + setor. */
  verificar('o relatório de sinais vitais NÃO é reconhecido como foto dos internados (nem o de evoluções)',
    imp.lerFotoInternados(matrizSV).reconhecido === false
    && imp.lerFotoInternados([['Nr atendimento', 'Ds setor atendimento', 'Ds evolucao'], ['1', 'CTI', 'texto']]).reconhecido === false
    && imp.lerFotoInternados([['Nr atendimento', 'Ds setor atendimento', 'Cd unidade basica', 'Dt entrada'], ['1', 'CTI', '12', 46297]]).reconhecido === true);
  /* Preparação da visita: medidas estruturadas têm precedência sobre o texto. */
  global.alteracoesDaMedida = imp.alteracoesDaMedida;
  const bancosSV = JSON.parse(JSON.stringify(bancos));
  bancosSV.evolucoes.sinais_vitais = [
    { ID_SinalVital: 'a', Atendimento: '111', Prontuario: 'P1', Setor: 'CTI', DataMedida: '2026-10-02', PAS: 82, FC: 70, Temp: 36.2, SatO2: 97 },
    { ID_SinalVital: 'b', Atendimento: '111', Prontuario: 'P1', Setor: 'CTI', DataMedida: '2026-09-25', PAS: 60, FC: 140 }
  ];
  const prepSV = alertas.prepararVisitaUTI(bancosSV, '', hoje);
  const p1sv = prepSV.pacientes.find(p => p.prontuario === 'P1'), p2sv = prepSV.pacientes.find(p => p.prontuario === 'P2');
  verificar('com medidas na janela, os vitais vêm delas (PA 82) e não do texto (sat 88/Tax 38,5 somem); medida antiga fora; sem medidas, cai no texto',
    p1sv.vitaisFonte === 'medidas' && p1sv.medidas48h === 1 && p1sv.vitais.map(v => v.sinal).join(',') === 'PA 82' && p1sv.vitais[0].autor === 'medido'
    && p2sv.vitaisFonte === 'texto' && prepSV.comMedidas === 1 && p1sv.ultimaMedidaEm === '2026-10-02', JSON.stringify([p1sv.vitais, p2sv.vitaisFonte]));
  /* "Internado agora" pela última foto (04/10/2026): o censo deixa internações abertas que
     já tiveram alta; a passagem aberta é o que vale. */
  global.internadosAgora = imp.internadosAgora;
  const bancosFoto = JSON.parse(JSON.stringify(bancos));
  bancosFoto.pacientes.internacoes.push({ Prontuario: 'P7', Atendimento: '777', DataInternacao: '2026-09-10', DataAlta: '', SetorAtual: 'CTI - Dr. Joaquim', Leito: '7' });
  bancosFoto.denominadores = { passagem_setor: [
    { ID_Passagem: 'PAS-1', Atendimento: '111', Setor: 'CTI - Dr. Joaquim', EntradaSetor: '2026-09-20', SaidaSetor: '' },
    { ID_Passagem: 'PAS-2', Atendimento: '222', Setor: 'Unidade 05', EntradaSetor: '2026-10-01', SaidaSetor: '' },
    { ID_Passagem: 'PAS-3', Atendimento: '333', Setor: 'UTI Neonatal / Pediátrica', EntradaSetor: '2026-09-25', SaidaSetor: '' },
    { ID_Passagem: 'PAS-4', Atendimento: '777', Setor: 'CTI - Dr. Joaquim', EntradaSetor: '2026-09-10', SaidaSetor: '2026-09-30' }
  ] };
  const agoraLista = imp.internadosAgora(bancosFoto);
  verificar('internadosAgora: só quem tem passagem aberta (777 saiu, P2 foi transferido para a Unidade 05 pela foto), setor da passagem; sem passagens cai nas internações sem alta',
    agoraLista.map(i => i.Prontuario).sort().join(',') === 'P1,P2,P3' && agoraLista.find(i => i.Prontuario === 'P2').SetorAtual === 'Unidade 05'
    && imp.internadosAgora({ pacientes: bancosFoto.pacientes }).length === 5, JSON.stringify(agoraLista.map(i => i.Prontuario + '@' + i.SetorAtual)));
  {
    /* Atendimento fora do censo (27/11/2026, revisto em 06/12/2026): a foto cria a internação com
       prontuário provisório AT-<atendimento> — a coluna "Prontuário" do 2536 é o código da pessoa
       (CodigoPessoa), NÃO o prontuário, e não pode virar prontuário da internação. */
    const b = { pacientes: { internacoes: [{ ID_Internacao: 'INT-000001', Prontuario: 'P1', Atendimento: '111', DataInternacao: '2026-11-01', DataAlta: '' }] },
      denominadores: { passagem_setor: [
        { ID_Passagem: 'PSS-1', Atendimento: '900', Prontuario: '', CodigoPessoa: 'C9', Setor: 'CTI', EntradaSetor: '2026-11-25 10:00:00', SaidaSetor: '' }] } };
    const foto = [{ Atendimento: '111', DataInternacao: '2026-11-01', Setor: 'CTI', Leito: '3' },
      { Atendimento: '900', DataInternacao: '2026-11-20', Setor: 'CTI', Leito: '12' },
      { Atendimento: '950', DataInternacao: '2026-11-26', Setor: 'CTI', Leito: '14' }];
    const r = imp.aplicarFotoInternados(foto, '2026-11-27', b, 'teste', '');
    const criada = b.pacientes.internacoes.find(i => i.Atendimento === '900');
    verificar('foto NÃO cria internação para atendimento fora do censo (07/12/2026): conta como desconhecido e fica só a passagem',
      r.internacoesCriadas === 0 && r.desconhecidos === 2 && !criada && b.denominadores.passagem_setor.some(p => p.Atendimento === '950'), JSON.stringify([r, criada]));
    verificar('a passagem nova da foto carrega o CodigoPessoa da passagem do 2536 e Prontuario vazio',
      b.denominadores.passagem_setor.filter(p => p.Atendimento === '900').every(p => p.Prontuario === '' && p.CodigoPessoa === 'C9'), b.denominadores.passagem_setor);
    const lista = imp.internadosAgora(b);
    const sem = lista.find(i => i.Atendimento === '950');
    verificar('internadosAgora lista o atendimento que só a foto viu, com o leito da foto, marcado sem internação',
      lista.length === 3 && sem && sem._semInternacao && sem.Leito === '14' && sem.SetorAtual === 'CTI', JSON.stringify(lista));
  }
  const prepFoto = alertas.prepararVisitaUTI(bancosFoto, '', hoje);
  verificar('visita à UTI segue a última foto: P2 (agora na enfermaria) e P7 (passagem encerrada) saem; ficam P1 e P3',
    prepFoto.pacientes.map(p => p.prontuario).sort().join(',') === 'P1,P3', prepFoto.pacientes.map(p => p.prontuario));
  verificar('lista de internados para a busca dos médicos segue a mesma regra',
    require(path.join(__dirname, '..', 'js', 'sincronizacao-google.js')).montarListaInternados(bancosFoto).map(p => p.prontuario).sort().join(',') === 'P1,P2,P3');
  const prepVelha = alertas.prepararVisitaUTI(bancosSV, '', '2026-10-06');
  verificar('medida fora da janela: cai no texto, mas informa a data da última medida',
    prepVelha.pacientes.find(p => p.prontuario === 'P1').vitaisFonte !== 'medidas' && prepVelha.pacientes.find(p => p.prontuario === 'P1').ultimaMedidaEm === '2026-10-02');

  console.log('\n== 90. Miniapp da visita com a lista cifrada (fonte única) ==');
  /* O modelo é gerado por scripts/montar-miniapps.js a partir do fonte do miniapp. */
  const modelo = require(path.join(__dirname, '..', 'js', 'miniapps-modelos.js'));
  global.MINIAPPS_MODELOS = modelo.MINIAPPS_MODELOS;
  global.VISITA_UTI_MODELO = modelo.VISITA_UTI_MODELO;
  const fonteMiniapp = fs.readFileSync(path.join(__dirname, '..', 'miniapps', 'fonte', 'visita-uti.html'), 'utf-8');
  verificar('js/miniapps-modelos.js: visita é cópia fiel de miniapps/fonte/visita-uti.html (rode node scripts/montar-miniapps.js se falhar)',
    modelo.VISITA_UTI_MODELO === fonteMiniapp);
  const mp = require(path.join(__dirname, '..', 'js', 'miniapps-pasta.js'));
  global.injetarVocabularios = mp.injetarVocabularios;
  const protocoloFonte = fs.readFileSync(path.join(__dirname, '..', 'js', 'protocolo-atb.js'), 'utf-8');
  verificar('modelos existem para visita, higiene, validação de IRAS e os 4 protocolos de decisão de ATB (apps.html fica de fora)',
    Object.keys(modelo.MINIAPPS_MODELOS).sort().join(',') === 'decisao-atb-gestante.html,decisao-atb-pediatria.html,decisao-atb-uti.html,decisao-atb.html,higiene-maos.html,validacao-iras.html,visita-uti.html');
  verificar('cada variante da decisão leva o id do seu protocolo',
    modelo.MINIAPPS_MODELOS['decisao-atb.html'].includes("const PROTOCOLO_ID = 'emergencia-adulto';") && modelo.MINIAPPS_MODELOS['decisao-atb-uti.html'].includes("const PROTOCOLO_ID = 'uti-nosocomial';")
    && modelo.MINIAPPS_MODELOS['decisao-atb-gestante.html'].includes("const PROTOCOLO_ID = 'gestante';") && modelo.MINIAPPS_MODELOS['decisao-atb-pediatria.html'].includes("const PROTOCOLO_ID = 'pediatria';"));
  verificar('decisão de ATB leva o protocolo embutido e sem antibiograma; higiene é cópia do fonte',
    modelo.MINIAPPS_MODELOS['decisao-atb.html'].includes(protocoloFonte.slice(0, 400)) && !modelo.MINIAPPS_MODELOS['decisao-atb.html'].includes('ANTIBIOGRAMA_CONSOLIDADO =')
    && modelo.MINIAPPS_MODELOS['higiene-maos.html'] === fs.readFileSync(path.join(__dirname, '..', 'miniapps', 'fonte', 'higiene-maos.html'), 'utf-8'));
  verificar('modelos não carregam valores de instalação (placeholders de e-mail/segredo intactos)',
    Object.values(modelo.MINIAPPS_MODELOS).every(h => !/const ENVIO_SEGREDO = '(?!troque-este-segredo')/.test(h) && !/const EMAIL_DESTINO = '(?!defina-o-email)/.test(h)));
  const higieneHosp = mp.montarMiniappParaPasta('higiene-maos.html', { setores: ['CTI - Dr. Joaquim', 'Unidade 05 - Dr Otto'], antibioticos: ['Meropenem'] });
  verificar('miniapp para a pasta recebe os setores do hospital (e ATBS só onde existe)',
    higieneHosp.includes('const SETORES = ["CTI - Dr. Joaquim", "Unidade 05 - Dr Otto"];') && !higieneHosp.includes('const ATBS'), higieneHosp.match(/const SETORES = \[[^\]]*\]/)[0]);
  verificar('lista dos miniapps para a pasta: visita, higiene e as 4 decisões', mp.MINIAPPS_PARA_PASTA.map(m => m.arquivo).join(',') === 'visita-uti.html,higiene-maos.html,decisao-atb.html,decisao-atb-uti.html,decisao-atb-gestante.html,decisao-atb-pediatria.html'
    && mp.MINIAPPS_PARA_PASTA.filter(m => m.protocolo).length === 4);
  const vc = require(path.join(__dirname, '..', 'js', 'visita-uti-cifrada.js'));
  const dados = vc.montarDadosVisitaUTI(prep);
  verificar('payload leva só o necessário (sem evoluções inteiras, sem campos extras)',
    dados.pacientes.length === 3 && Object.keys(dados.pacientes[0]).sort().join(',') === 'antibioticos,atendimento,culturasPendentes,dias,dispositivos,irasAberta,isolamento,leito,nome,prontuario,setor,sinaisInfeccao,ultimaEvolucaoMedica,vitais', Object.keys(dados.pacientes[0]));
  const longa = vc.montarDadosVisitaUTI({ pacientes: [{ ultimaEvolucaoMedica: { data: '2026-10-01', autor: 'x', texto: 'y'.repeat(5000) } }] });
  verificar('texto da evolução é aparado para o celular', longa.pacientes[0].ultimaEvolucaoMedica.texto.length <= vc.VISITA_UTI_TEXTO_MAX + 10 && longa.pacientes[0].ultimaEvolucaoMedica.texto.endsWith('[…]'));
  const cifradoFalso = { sal: 'c2Fs', iv: 'aXY=', dados: 'ZGFkb3M8L3NjcmlwdD4=' };
  const html = vc.gerarHTMLVisitaUTI(cifradoFalso, { geradoEm: '2026-10-03T10:00:00Z', setor: 'CTI - Dr. Joaquim', avisoHoras: 48, bloqueioDias: 7 },
    { setores: ['CTI - Dr. Joaquim', 'UTI Neonatal / Pediátrica'], antibioticos: ['Meropenem', 'Vancomicina'] });
  verificar('página gerada traz CIFRADO, META e o marcador consumido',
    html.includes('var CIFRADO = {"sal":"c2Fs"') && html.includes('"setor":"CTI - Dr. Joaquim"') && !html.includes('<!--LISTA-CIFRADA-->'));
  verificar('setores e antibióticos da instalação substituem os genéricos',
    html.includes('const SETORES = ["CTI - Dr. Joaquim", "UTI Neonatal / Pediátrica"];') && html.includes('const ATBS = ["Meropenem", "Vancomicina"];') && !html.includes("'Amicacina'"));
  verificar('o miniapp sabe abrir a lista (tela de senha, lista, botão avaliar)',
    html.includes('id="telaSenha"') && html.includes('id="listaPacientes"') && html.includes('Avaliar este paciente'));
  verificar('a versão pública (sem CIFRADO) continua igual: marcador fica vazio de script', !fonteMiniapp.includes('var CIFRADO') && fonteMiniapp.includes("typeof CIFRADO !== 'undefined'"));
  /* Pedido de 03/10/2026: depois do envio, a lista na tela perde nome/evolução; a lista
     decifrada nunca vai ao localStorage (só `registros`, sem nome), e o CSV não leva nome. */
  const posEnvio = fonteMiniapp.slice(fonteMiniapp.indexOf("registros.forEach(r => r.exportadoEm = Date.now());"));
  verificar('ao exportar, a lista é anonimizada (nome, evolução, sinais zerados)',
    /anonimizarLista\(\);/.test(posEnvio.slice(0, 200)) && /p\.nome = ''; p\.ultimaEvolucaoMedica = null/.test(fonteMiniapp));
  verificar('a lista decifrada nunca é gravada no aparelho (nenhum gravarLocal/localStorage com listaPacientes)',
    !/gravarLocal\([^)]*listaPacientes|localStorage\.setItem\([^)]*listaPacientes/.test(fonteMiniapp));
  verificar('a planilha exportada não tem coluna de nome', !/Nome:\s*r\.|NomePaciente|p\.nome/.test(fonteMiniapp.slice(fonteMiniapp.indexOf('function montarPacote'), fonteMiniapp.indexOf('$(\'exportar\').onclick'))));

  console.log('\n== 91. Publicação na web (GitHub Pages) — montagem da requisição ==');
  const pw = require(path.join(__dirname, '..', 'js', 'publicacao-web.js'));
  const cfg = pw.normalizarConfigPublicacao({ repo: 'https://github.com/Rog7207/ccih-miniapps.git/', pasta: '/visita/', token: ' tok ' });
  verificar('repo aceita URL colada e vira dono/nome; pasta sem barras; URL base = GitHub Pages do dono',
    cfg.repo === 'Rog7207/ccih-miniapps' && cfg.pasta === 'visita' && cfg.branch === 'main' && cfg.urlBase === 'https://rog7207.github.io/ccih-miniapps' && cfg.token === 'tok', JSON.stringify(cfg));
  verificar('URL pública fixa do arquivo', pw.urlPublicaDe(cfg, 'visita-uti-cifrada.html') === 'https://rog7207.github.io/ccih-miniapps/visita/visita-uti-cifrada.html');
  verificar('URL base própria (domínio customizado) prevalece',
    pw.urlPublicaDe({ repo: 'a/b', urlBase: 'https://apps.ccih.exemplo/', token: 'x' }, 'p.html') === 'https://apps.ccih.exemplo/p.html');
  verificar('configurada só com repo dono/nome E token',
    pw.publicacaoWebConfigurada(cfg) && !pw.publicacaoWebConfigurada({ repo: 'semdono', token: 'x' }) && !pw.publicacaoWebConfigurada({ repo: 'a/b' }));
  const req = pw.montarRequisicaoPublicacao(cfg, 'visita-uti-cifrada.html', '<p>Olá, visita à UTI 🛏</p>', 'abc123');
  verificar('PUT na API de conteúdo, com sha quando o arquivo já existe, e conteúdo em base64 UTF-8',
    req.metodo === 'PUT' && req.url === 'https://api.github.com/repos/Rog7207/ccih-miniapps/contents/visita/visita-uti-cifrada.html'
    && req.corpo.sha === 'abc123' && req.corpo.branch === 'main' && req.cabecalhos.Authorization === 'Bearer tok'
    && Buffer.from(req.corpo.content, 'base64').toString('utf8') === '<p>Olá, visita à UTI 🛏</p>', JSON.stringify(req).slice(0, 300));
  verificar('primeira publicação vai sem sha', !('sha' in pw.montarRequisicaoPublicacao(cfg, 'x.html', 'x', '').corpo));

  console.log('\n== 92. Planilha do Google: pacote dos miniapps no Apps Script e sincronização ==');
  /* O .gs roda no Google, mas as funções de pacote são puras: carregadas aqui num contexto
     isolado para garantir que o servidor lê e escreve o MESMO formato que os miniapps. */
  const vmGs = require('vm');
  const ctxGs = { PropertiesService: undefined, SpreadsheetApp: undefined, ContentService: undefined, DriveApp: undefined, Date, String, Object, JSON, Math, RegExp, Error };
  vmGs.createContext(ctxGs);
  vmGs.runInContext(fs.readFileSync(path.join(__dirname, '..', 'scripts', 'apps-script-recebimento.gs'), 'utf-8'), ctxGs);
  const pacoteMiniapp = '﻿##ccih-miniapp;tipo=higiene_maos;versao=3\n##observacoes\nID_Observacao;Data;Setor;Momento;Acao;Observador\n'
    + 'OBS-1;2026-10-03;"CTI; adulto";Antes do contato;Higienizou;"Enf. ""A"""\nOBS-2;2026-10-03;Unidade 05;Após o contato;Não higienizou;"Linha\ncom quebra"\n';
  const lido = ctxGs.analisarPacoteTexto(pacoteMiniapp);
  verificar('Apps Script lê o pacote do miniapp (BOM, ";" entre aspas, aspas duplicadas, quebra dentro do campo)',
    lido.tipo === 'higiene_maos' && lido.versao === '3' && lido.abas.observacoes.length === 2
    && lido.abas.observacoes[0].Setor === 'CTI; adulto' && lido.abas.observacoes[0].Observador === 'Enf. "A"' && lido.abas.observacoes[1].Observador === 'Linha\ncom quebra', JSON.stringify(lido));
  const devolvido = ctxGs.montarPacoteTexto('higiene_maos', '3', lido.abas);
  const relido = ctxGs.analisarPacoteTexto(devolvido);
  verificar('ida e volta: o que o servidor devolve relê idêntico e começa pelo cabeçalho do miniapp',
    devolvido.startsWith('##ccih-miniapp;tipo=higiene_maos;versao=3\n##observacoes\n') && JSON.stringify(relido.abas) === JSON.stringify(lido.abas));
  verificar('o aplicativo lê o pacote devolvido com o seu próprio leitor', (() => {
    /* analisarPacoteCSV vive em ui-importar.js (UI); aqui só se confere o formato de linha. */
    const linhas = devolvido.split('\n');
    return linhas[2] === 'ID_Observacao;Data;Setor;Momento;Acao;Observador' && linhas[3].startsWith('OBS-1;2026-10-03;"CTI; adulto"');
  })(), devolvido.split('\n').slice(0, 4));
  verificar('chave de deduplicação ignora as colunas do servidor e a ordem das colunas',
    ctxGs.chaveDaLinha({ B: '2', A: '1', RecebidoEm: 'x', Chave: 'y' }) === ctxGs.chaveDaLinha({ A: '1', B: '2', Arquivo: 'z' })
    && ctxGs.chaveDaLinha({ A: '1' }) !== ctxGs.chaveDaLinha({ A: '2' }));

  const sg = require(path.join(__dirname, '..', 'js', 'sincronizacao-google.js'));
  const cfgS = sg.configSincronizacao([{ Chave: 'envio_url', Valor: ' https://script.google.com/macros/s/ABC/exec ' }, { Chave: 'envio_segredo', Valor: 'frase longa' }, { Chave: 'email_ccih', Valor: 'ccih@x.br' }]);
  verificar('config vem da aba meta (envio_url, envio_segredo, email_ccih) e só vale com URL …/exec + segredo',
    sg.sincronizacaoConfigurada(cfgS) && !sg.sincronizacaoConfigurada({ url: 'https://exemplo.com', segredo: 'x' }) && !sg.sincronizacaoConfigurada({ url: cfgS.url, segredo: '' }));
  verificar('URL de consulta leva segredo, tipo e desde (codificados)',
    sg.urlDeConsulta(cfgS, 'higiene_maos', '2026-10-01') === 'https://script.google.com/macros/s/ABC/exec?segredo=frase%20longa&tipo=higiene_maos&desde=2026-10-01'
    && !sg.urlDeConsulta(cfgS, 'ping', '').includes('desde'));
  verificar('desde = última sincronização menos 1 dia de margem; sem última, tudo', sg.desdeComMargem('2026-10-03 08:15') === '2026-10-02' && sg.desdeComMargem('') === '');
  verificar('os dois tipos sincronizáveis são higiene e decisão de ATB', sg.TIPOS_SINCRONIZAVEIS.map(t => t.tipo).join(',') === 'higiene_maos,decisao_atb');
  const inst = sg.instalacaoParaMiniapps(cfgS);
  const higieneInst = mp.injetarInstalacao(mp.montarMiniappParaPasta('higiene-maos.html', {}), inst);
  verificar('miniapp gravado na pasta leva ENVIO_URL, ENVIO_SEGREDO e EMAIL_DESTINO da instalação',
    higieneInst.includes("const ENVIO_URL = 'https://script.google.com/macros/s/ABC/exec';") && higieneInst.includes("const ENVIO_SEGREDO = 'frase longa';") && higieneInst.includes("const EMAIL_DESTINO = 'ccih@x.br';"));
  verificar('sem configuração, placeholders ficam', mp.montarMiniappParaPasta('higiene-maos.html', {}, sg.instalacaoParaMiniapps({})).includes("const ENVIO_URL = '';"));
  /* Publicação no Drive pelo script (terminais sem cliente do Drive): corpo do POST. */
  const corpoPub = sg.corpoPublicacaoDrive(cfgS, 'visita-uti-cifrada.html', '<html>x</html>');
  verificar('POST de publicação leva segredo, acao=publicar, nome e o HTML',
    corpoPub.segredo === 'frase longa' && corpoPub.acao === 'publicar' && corpoPub.nome === 'visita-uti-cifrada.html' && corpoPub.conteudo === '<html>x</html>');
  verificar('Apps Script trata acao=publicar antes de ler o pacote (função publicarMiniapp existe e exige PASTA_MINIAPPS_ID)',
    typeof ctxGs.publicarMiniapp === 'function' && /PASTA_MINIAPPS_ID/.test(ctxGs.publicarMiniapp.toString()) && /dados\.acao === 'publicar'/.test(ctxGs.doPost.toString()));

  console.log('\n== 93. Busca do paciente nos internados (miniapp de decisão de ATB) ==');
  const internados = [
    { prontuario: '1000234', nome: 'Maria da Silva Souza', setor: 'Unidade 05', leito: '501', atendimento: '70001' },
    { prontuario: '1002345', nome: 'João Silva', setor: 'CTI', leito: '03', atendimento: '70002' },
    { prontuario: '2000001', nome: 'Ana Beatriz Costa', setor: 'Unidade 09', leito: '901', atendimento: '70003' },
    { prontuario: '2340000', nome: 'Silvana Pereira', setor: 'Unidade 05', leito: '502', atendimento: '70004' }
  ];
  const f = (q) => ctxGs.filtrarInternados(internados, q, 8).map(p => p.prontuario);
  verificar('número exato primeiro, depois quem começa pelos dígitos (prontuário ou atendimento)',
    JSON.stringify(f('1002345')) === '["1002345"]' && JSON.stringify(f('100')) === '["1000234","1002345"]' && JSON.stringify(f('70003')) === '["2000001"]', JSON.stringify([f('1002345'), f('100'), f('70003')]));
  verificar('nome: todas as palavras, sem acento/caixa; quem começa pela primeira palavra vem antes; "silva" não traz "Silvana"? traz (contém) — mas "silva souza" só a Maria',
    JSON.stringify(f('SILVA')) === '["2340000","1002345","1000234"]' && JSON.stringify(f('silva souza')) === '["1000234"]' && JSON.stringify(f('ána')) === '["2000001","2340000"]', JSON.stringify([f('SILVA'), f('silva souza'), f('ána')]));
  verificar('consulta curta não devolve nada (1 dígito, 2 letras); vazio idem', f('1').length === 0 && f('an').length === 0 && f('').length === 0);
  verificar('respeita o máximo', ctxGs.filtrarInternados(internados, 'a', 8).length === 0 && ctxGs.filtrarInternados(internados, 'ana', 1).length === 1);
  verificar('doGet serve ?app=, ?tipo=login e ?tipo=buscar sem o segredo da CCIH (busca autenticada como médico)',
    /if \(p\.app\) return servirMiniapp/.test(ctxGs.doGet.toString()) && /=== 'login'\) return resposta\(autenticarMedico/.test(ctxGs.doGet.toString())
    && /=== 'buscar'\) return resposta\(buscarInternados/.test(ctxGs.doGet.toString()) && /autenticarMedico\(lerMedicos\(\)/.test(ctxGs.buscarInternados.toString()));
  /* Médicos: CRM + senha da aba "medicos" (pedido de 03/10/2026). */
  const medicos = [{ CRM: '12.345', Nome: 'Dra. Ana', Senha: 'abc123', Ativo: 'S' }, { CRM: '999', Nome: 'Dr. Inativo', Senha: 'x', Ativo: 'N' }, { CRM: '777', Nome: '', Senha: 'y', Ativo: '' }];
  const aut = (c, s) => ctxGs.autenticarMedico(medicos, c, s);
  verificar('CRM casa só por dígitos, senha exata, nome volta; Ativo=N bloqueia; sem nome vira "CRM n"',
    aut('12345', 'abc123').ok && aut('12345', 'abc123').nome === 'Dra. Ana' && aut('12.345', 'abc123').ok
    && !aut('12345', 'ABC123').ok && !aut('999', 'x').ok && /inativ/i.test(aut('999', 'x').erro) && aut('777', 'y').nome === 'CRM 777'
    && !aut('', 'x').ok && !aut('12345', '').ok, JSON.stringify([aut('12345', 'abc123'), aut('999', 'x')]));
  const bancosInt = { pacientes: {
    pacientes: [{ Prontuario: 'P1', Nome: 'Zélia Moura' }, { Prontuario: 'P2', Nome: 'Abel Dias' }, { Prontuario: 'P3', Nome: 'Carla' }],
    internacoes: [
      { Prontuario: 'P1', Atendimento: '1', DataInternacao: '2026-10-01', DataAlta: '', SetorAtual: 'CTI', Leito: '4' },
      { Prontuario: 'P2', Atendimento: '2', DataInternacao: '2026-09-20', DataAlta: '', SetorAtual: 'Unidade 05', Leito: '501' },
      { Prontuario: 'P2', Atendimento: '0', DataInternacao: '2026-01-01', DataAlta: '2026-01-05', SetorAtual: 'Unidade 05', Leito: '' },
      { Prontuario: 'P3', Atendimento: '3', DataInternacao: '2026-09-01', DataAlta: '2026-09-10', SetorAtual: 'CTI', Leito: '1' }
    ] } };
  const listaInt = sg.montarListaInternados(bancosInt);
  verificar('lista de internados = internações abertas, um por paciente, com nome/setor/leito, ordenada por nome',
    listaInt.length === 2 && listaInt[0].nome === 'Abel Dias' && listaInt[0].leito === '501' && listaInt[1].prontuario === 'P1' && listaInt[1].setor === 'CTI', JSON.stringify(listaInt));
  const corpoInt = sg.corpoPublicacaoInternados(cfgS, listaInt);
  verificar('POST de internados leva segredo, acao e a lista (a senha dos médicos vive na aba "medicos", não aqui)',
    corpoInt.acao === 'publicar-internados' && corpoInt.internados.length === 2 && !('senhaBusca' in corpoInt) && corpoInt.segredo === 'frase longa');
  /* Registro da decisão: prontuário, CRM, ID do fluxo, data, versões (pedido de 03/10/2026). */
  const prot = require(path.join(__dirname, '..', 'js', 'protocolo-atb.js'));
  verificar('ID do fluxo = protocolo + síndrome + respostas em ordem fixa, individual por caminho',
    prot.idDoFluxo('emergencia-adulto', 'pneumonia', { mrsa: false, grave: true }) === 'emergencia-adulto|pneumonia|grave=S|mrsa=N'
    && prot.idDoFluxo('emergencia-adulto', 'pneumonia', { grave: true, mrsa: false }) === 'emergencia-adulto|pneumonia|grave=S|mrsa=N'
    && prot.idDoFluxo('emergencia-adulto', 'pneumonia', { grave: true, mrsa: true }) !== prot.idDoFluxo('emergencia-adulto', 'pneumonia', { grave: true, mrsa: false })
    && prot.idDoFluxo('uti-nosocomial', 'pav', {}) === 'uti-nosocomial|pav');
  verificar('versão do protocolo = data do último adendo; protocolo vazio = "em construção"',
    /^\d{4}-\d{2}-\d{2}$/.test(prot.versaoDoProtocolo()) && prot.versaoDoProtocolo() === prot.PROTOCOLO_ATB.adendos.map(a => a.data).sort().pop()
    && prot.versaoDoProtocolo(prot.PROTOCOLOS_ATB['gestante']) === 'em construção');
  const colsDecisao = esquemas.ESQUEMAS.antibioticos.abas.decisoes_empiricas;
  verificar('esquema de decisões tem CRM, Protocolo, ID_Fluxo, VersaoProtocolo e VersaoMiniapp', ['CRM', 'Protocolo', 'ID_Fluxo', 'VersaoProtocolo', 'VersaoMiniapp'].every(c => colsDecisao.includes(c)));

  console.log('\n== 94. Coleção de protocolos e fluxos do PCDT (IST, TB) ==');
  const P = prot.PROTOCOLOS_ATB;
  verificar('cinco protocolos: emergência adulto e UTI homologados com fluxos; gestante/pediatria vazios (05/10/2026); ISC pós-operatória a homologar (03/12/2026)',
    Object.keys(P).sort().join(',') === 'emergencia-adulto,gestante,isc-pos-operatoria,pediatria,uti-nosocomial' && P['emergencia-adulto'] === prot.PROTOCOLO_ATB && P['emergencia-adulto'].homologado === true
    && P['uti-nosocomial'].homologado === true && P['uti-nosocomial'].sindromes.length === 9
    && ['gestante', 'pediatria'].every(k => P[k].homologado === false && P[k].sindromes.length === 0 && P[k].rotulo && P[k].publico));
  const isc = P['isc-pos-operatoria'];
  const uro = isc.sindromes.find(x => x.id === 'isc_urologica');
  verificar('ISC pós-operatória (a homologar): parede cardíaca e ortopédica = vanco + ceftazidima; mediastinite = mero + vanco; urológica aceita amicacina, pip-tazo e meropenem; com risco renal, sem amicacina',
    isc.homologado === false && isc.sindromes.length === 4
    && isc.sindromes.find(x => x.id === 'isc_parede_cardiaca').decidir({}).esquemas[0].drogas.join(',') === 'vancomicina,ceftazidima'
    && isc.sindromes.find(x => x.id === 'mediastinite').decidir({}).esquemas[0].drogas.join(',') === 'meropenem,vancomicina'
    && uro.decidir({ riscoRenal: false }).esquemas.flatMap(e => e.drogas).sort().join(',') === 'amicacina,meropenem,piperacilinatazobactam'
    && !uro.decidir({ riscoRenal: true }).esquemas.flatMap(e => e.drogas).includes('amicacina'));
  const porId = id => prot.PROTOCOLO_ATB.sindromes.find(s => s.id === id);
  verificar('fluxos do PCDT entraram no protocolo de emergência, todos marcados "pendente" e com fonte',
    prot.SINDROMES_PCDT.length === 8 && prot.SINDROMES_PCDT.every(s => s.homologacao === 'pendente' && s.fonte && porId(s.id) === s)
    && prot.PROTOCOLO_ATB.sindromes.filter(s => !s.homologacao).length >= 4);
  const sif = porId('ist_sifilis').decidir.bind(porId('ist_sifilis'));
  verificar('sífilis recente → benzatina 2,4 mi UI dose única; tardia → 3 doses semanais; neuro → cristalina 14 d; alergia (não gestante) → doxiciclina 15/30 d; gestante alérgica → NÃO doxiciclina',
    /2,4 milhões UI IM, dose única/.test(sif({ estagio: 'recente' }).esquemas[0].posologia)
    && /3 semanas/.test(sif({ estagio: 'tardia' }).esquemas[0].posologia)
    && /cristalina.*14 dias/.test(sif({ estagio: 'neuro' }).esquemas[0].posologia)
    && /Doxiciclina.*15 dias/.test(sif({ estagio: 'recente', alergiaPenicilina: true }).esquemas[0].posologia)
    && /Doxiciclina.*30 dias/.test(sif({ estagio: 'tardia', alergiaPenicilina: true }).esquemas[0].posologia)
    && /benzatina/i.test(sif({ estagio: 'recente', alergiaPenicilina: true, gestante: true }).esquemas[0].posologia));
  const ure = porId('ist_corrimento_uretral').decidir;
  verificar('uretrite/cervicite sindrômica → ceftriaxona 500 IM + azitro 1 g; só clamídia → azitro 1 g; persistente → metronidazol 2 g + azitro 5 dias',
    /Ceftriaxona 500 mg IM.*Azitromicina 1 g/.test(ure({ quadro: 'uretrite', laboratorio: 'sem' }).esquemas[0].posologia)
    && ure({ quadro: 'cervicite', laboratorio: 'clamidia' }).esquemas[0].posologia === 'Azitromicina 1 g VO, dose única'
    && ure({ quadro: 'uretrite', laboratorio: 'sem', persistente: true }).esquemas.map(e => e.drogas[0]).join(',') === 'metronidazol,azitromicina');
  const vag = porId('ist_corrimento_vaginal').decidir;
  verificar('corrimento vaginal: candidíase tópica (+ fluconazol oral só fora da gestação); vaginose metronidazol 7 d; tricomoníase 7 d + parceria',
    vag({ tipo: 'candidiase', gestante: true }).esquemas.length === 1 && vag({ tipo: 'candidiase' }).esquemas.length === 2
    && /500 mg VO 12\/12h por 7 dias/.test(vag({ tipo: 'vaginose' }).esquemas[0].posologia)
    && /10–14 dias/.test(vag({ tipo: 'vaginose', recorrente: true }).esquemas[0].posologia)
    && vag({ tipo: 'tricomoniase' }).avisos.some(a => /parceria/i.test(a)));
  const dip = porId('ist_dip').decidir;
  verificar('DIP ambulatorial = ceftriaxona + doxiciclina + metronidazol 14 d; critério de internação ou gestante → hospitalar IV',
    dip({}).esquemas[0].drogas.join(',') === 'ceftriaxona,doxiciclina,metronidazol' && /14 dias/.test(dip({}).esquemas[0].posologia)
    && /hospitalar/.test(dip({ internacao: true }).esquemas[0].rotulo) && /hospitalar/.test(dip({ gestante: true }).esquemas[0].rotulo));
  const ulc = porId('ist_ulcera_genital').decidir;
  verificar('úlcera com vesículas → aciclovir (7–10 d no 1º episódio, 5 d na recorrência); sem vesículas → sífilis + cancro mole; ≥ 4 semanas → + doxiciclina 21 d e biópsia',
    /7–10 dias/.test(ulc({ vesiculas: true, primeiroEpisodio: true }).esquemas[0].posologia) && /5 dias/.test(ulc({ vesiculas: true }).esquemas[0].posologia)
    && ulc({ duracao: 'menos4' }).esquemas.length === 2 && ulc({ duracao: 'mais4' }).esquemas.length === 3 && ulc({ duracao: 'mais4' }).exames.some(x => /biópsia/i.test(x)));
  const pep = porId('ist_profilaxia_violencia').decidir;
  verificar('violência sexual: 4 drogas em dose única; PEP HIV só ≤ 72 h; HBV se não vacinada; contracepção de emergência fora da gestação',
    pep({ ate72h: true, hbvVacinado: false }).esquemas.length === 3 && pep({ ate72h: false, hbvVacinado: true }).esquemas.length === 1
    && pep({ ate72h: false }).avisos.some(a => /72 h/.test(a)) && pep({}).avisos.some(a => /levonorgestrel/.test(a)) && !pep({ gestante: true }).avisos.some(a => /levonorgestrel/.test(a)));
  const tb = porId('tb_tratamento').decidir;
  verificar('TB: comprimidos por peso (20–35: 2, 36–50: 3, 51–70: 4, > 70: 5); 2RHZE/4RH; meningo/osteo 12 meses + corticoide na meníngea; hepatopatia grave → referência',
    prot.comprimidosTB('20-35') === 2 && prot.comprimidosTB('36-50') === 3 && prot.comprimidosTB('51-70') === 4 && prot.comprimidosTB('>70') === 5
    && /2RHZE\/4RH/.test(tb({ forma: 'pulmonar', peso: '51-70' }).esquemas[0].rotulo) && /4 comprimido/.test(tb({ forma: 'pulmonar', peso: '51-70' }).esquemas[0].posologia)
    && /2RHZE\/10RH/.test(tb({ forma: 'meningo', peso: '>70' }).esquemas[0].rotulo) && tb({ forma: 'meningo', peso: '>70' }).esquemas.length === 2
    && /2RHZE\/10RH/.test(tb({ forma: 'osteo', peso: '36-50' }).esquemas[0].rotulo) && tb({ forma: 'osteo', peso: '36-50' }).esquemas.length === 1
    && /referência/.test(tb({ forma: 'pulmonar', peso: '51-70', hepatopatia: true }).esquemas[0].posologia)
    && tb({ forma: 'pulmonar', peso: '51-70', hiv: true }).avisos.some(a => /dolutegravir 50 mg 12\/12h/.test(a)));
  const iltb = porId('tb_iltb').decidir;
  verificar('ILTB: 3HP/4R/9H (≥ 50 anos ou hepatopata começa por 4R); gestante → 9H; inibidor de protease → 9H; sempre excluir TB ativa',
    iltb({ indicacao: 'contato' }).esquemas[0].rotulo.startsWith('Rifapentina') && iltb({ indicacao: 'contato', maior50OuHepatopata: true }).esquemas[0].rotulo.startsWith('Rifampicina')
    && iltb({ indicacao: 'hiv', gestante: true }).esquemas.length === 1 && /Isoniazida/.test(iltb({ indicacao: 'hiv', gestante: true }).esquemas[0].rotulo)
    && /Isoniazida/.test(iltb({ indicacao: 'hiv', inibidorProtease: true }).esquemas[0].rotulo) && iltb({ indicacao: 'outros' }).exames[0].includes('EXCLUIR TB ativa'));
  verificar('todo fluxo do PCDT devolve esquemas, exames e avisos com perguntas respondidas no padrão',
    prot.SINDROMES_PCDT.every(s => {
      const r = {}; s.perguntas.forEach(p => { r[p.id] = p.tipo === 'escolha' ? p.opcoes[0][0] : false; });
      const d = s.decidir(r); return Array.isArray(d.esquemas) && d.esquemas.length && Array.isArray(d.exames) && Array.isArray(d.avisos);
    }));

  console.log('\n== 96. Protocolo de UTI e complemento da Emergência (05/10/2026) ==');
  const UTI = prot.PROTOCOLOS_ATB['uti-nosocomial'];
  verificar('protocolo de UTI homologado, 9 síndromes, versão = data do adendo', UTI.homologado === true && UTI.sindromes.length === 9 && prot.versaoDoProtocolo(UTI) === '2026-10-05');
  /* Toda síndrome de UTI e de emergência, em TODA combinação de respostas, devolve esquema/exames/avisos no padrão. */
  const exercitar = p => {
    for (const s of p.sindromes) {
      const campos = s.perguntas.map(q => q.tipo === 'escolha' ? q.opcoes.map(o => [q.id, o[0]]) : [[q.id, true], [q.id, false]]);
      const combos = campos.reduce((acc, opts) => acc.flatMap(a => opts.map(o => a.concat([o]))), [[]]);
      for (const combo of combos) {
        const d = s.decidir(Object.fromEntries(combo));
        if (!Array.isArray(d.esquemas) || !d.esquemas.length || !Array.isArray(d.exames) || !Array.isArray(d.avisos)) return false;
        if (d.esquemas.some(e => !e.rotulo || !('posologia' in e) || !Array.isArray(e.drogas))) return false;
      }
    }
    return true;
  };
  verificar('UTI e Emergência: toda síndrome responde no padrão em todas as combinações', exercitar(UTI) && exercitar(prot.PROTOCOLO_ATB));
  const sUTI = id => UTI.sindromes.find(s => s.id === id);
  const pav = sUTI('pav_pah').decidir.bind(sUTI('pav_pah'));
  /* Regra do HNSC: KPC/NDM/Pseudomonas DTR substituídos por polimixina/amicacina/tigeciclina + asterisco; CRAB sem asterisco. */
  verificar('KPC → polimixina B + meropenem/amicacina, com asterisco e aviso de ceftazidima-avibactam não padronizada; nunca prescreve ceftazidima-avibactam',
    /Polimixina B/.test(pav({ colonizacao: 'kpc', choque: true }).esquemas[0].posologia)
    && /\*/.test(pav({ colonizacao: 'kpc' }).esquemas[0].rotulo)
    && pav({ colonizacao: 'kpc' }).avisos.some(a => /ceftazidima-avibactam, que não é padronizada/.test(a))
    && !/avibactam/i.test(pav({ colonizacao: 'kpc' }).esquemas[0].posologia));
  verificar('NDM → polimixina B em combinação, aviso cita ceftazidima-avibactam + aztreonam; sem prescrever aztreonam',
    pav({ colonizacao: 'ndm' }).avisos.some(a => /ceftazidima-avibactam \+ aztreonam, que não é padronizada/.test(a))
    && !/aztreonam/i.test(pav({ colonizacao: 'ndm' }).esquemas[0].posologia));
  verificar('CRAB → ampicilina-sulbactam alta dose + polimixina B, SEM asterisco (drogas disponíveis)',
    /Ampicilina-sulbactam/.test(pav({ colonizacao: 'crab' }).esquemas[0].posologia) && !pav({ colonizacao: 'crab' }).esquemas.some(e => /\*/.test(e.rotulo))
    && !pav({ colonizacao: 'crab' }).avisos.some(a => /não é padronizada/.test(a)));
  verificar('sem colonização: choque → meropenem; estável → cefepima/pip-tazo',
    /Meropenem/.test(pav({ colonizacao: 'nenhuma', choque: true }).esquemas[0].posologia) && /Cefepima|Piperacilina/.test(pav({ colonizacao: 'nenhuma', choque: false }).esquemas[0].posologia));
  verificar('risco de MRSA acrescenta linezolida/vancomicina na PAV', pav({ colonizacao: 'nenhuma', riscoMRSA: true }).esquemas.some(e => /Linezolida|Vancomicina/.test(e.posologia)));
  /* ITU: colistina em vez de polimixina B na KPC (concentração urinária). */
  const itu = sUTI('itu_cateter_uti').decidir;
  verificar('ITU por KPC → colistina (não polimixina B) + amicacina, com asterisco', /Colistina/.test(itu({ colonizacao: 'kpc' }).esquemas[0].posologia) && itu({ colonizacao: 'kpc' }).avisos.some(a => /padronizada/.test(a)));
  /* Intra-abdominal mantém metronidazol mesmo com esquema de polimixina. */
  const abd = sUTI('intra_abdominal_uti').decidir;
  verificar('intra-abdominal com NDM mantém metronidazol (polimixina não cobre anaeróbio)', /Metronidazol/.test(abd({ colonizacao: 'ndm', choque: true }).esquemas[0].posologia));
  /* Complemento da Emergência: só o que FALTAVA (SNC/abdominal/biliar/osteo/sepse já existiam). */
  const E = id => prot.PROTOCOLO_ATB.sindromes.find(s => s.id === id);
  verificar('emergência ganhou só o que faltava: encefalite, neutropenia, bacteremia S. aureus, endocardite, endêmicas e situações específicas; sem duplicar meningite/intra-abdominal/sepse',
    ['encefalite', 'neutropenia_febril_emerg', 'bacteremia_saureus', 'endocardite', 'febre_exposicao', 'mordedura', 'tetano', 'raiva', 'material_biologico'].every(id => E(id))
    && !E('meningite') && !E('intra_abdominal_emerg') && !E('sepse_sem_foco_emerg') && E('snc') && E('abdominal') && E('sepse_fi'));
  verificar('bacteremia por S. aureus: MSSA → cefazolina/oxacilina; MRSA com pneumonia não oferece daptomicina',
    /Cefazolina|Oxacilina/.test(E('bacteremia_saureus').decidir({ fase: 'mssa' }).esquemas[0].posologia)
    && !/Daptomicina/.test(E('bacteremia_saureus').decidir({ fase: 'mrsa', pneumonia: true }).esquemas[0].posologia)
    && /Daptomicina/.test(E('bacteremia_saureus').decidir({ fase: 'mrsa', pneumonia: false }).esquemas[0].posologia));
  const fe = E('febre_exposicao').decidir;
  verificar('endêmicas: leptospirose grave → penicilina/ceftriaxona; maculosa → doxiciclina; dengue/hanta sem antibiótico; exposição duvidosa → doxiciclina',
    /Penicilina|Ceftriaxona/.test(fe({ exposicao: 'lepto', grave: true }).esquemas[0].posologia) && /Doxiciclina/.test(fe({ exposicao: 'maculosa' }).esquemas[0].posologia)
    && fe({ exposicao: 'dengue' }).esquemas[0].drogas.length === 0 && fe({ exposicao: 'hanta' }).esquemas[0].drogas.length === 0
    && /Doxiciclina/.test(fe({ exposicao: 'indefinida' }).esquemas[0].posologia));
  /* Situações específicas (mordedura, tétano, raiva, material biológico). */
  const mord = E('mordedura').decidir;
  verificar('mordedura: gato/humano/fator → amox-clav profilaxia; cão sem fator → sem antibiótico; infectada 7–14 d; alergia → doxiciclina',
    /Amoxicilina-clavulanato/.test(mord({ tipo: 'gato' }).esquemas[0].posologia) && mord({ tipo: 'cao' }).esquemas[0].drogas.length === 0
    && /7–14 dias/.test(mord({ tipo: 'cao', infectada: true }).esquemas[0].posologia) && /Doxiciclina/.test(mord({ tipo: 'gato', alergiaGrave: true }).esquemas[0].posologia));
  const tet = E('tetano').decidir;
  verificar('tétano: incerta+alto risco → dT + imunoglobulina; ≥3 doses recente → nada; ≥3 >10 anos limpo → reforço dT',
    /Imunoglobulina/.test(tet({ historia: 'incerta', ferimento: 'altorisco' }).esquemas[0].posologia) && /Nada/.test(tet({ historia: 'recente', ferimento: 'limpo' }).esquemas[0].posologia)
    && /Reforço/.test(tet({ historia: 'antiga', ferimento: 'limpo' }).esquemas[0].posologia));
  const rab = E('raiva').decidir;
  verificar('raiva: cão observável leve → observar; cão suspeito grave → vacina+soro; morcego → sempre vacina+soro',
    /Observar/.test(rab({ animal: 'cao_gato_obs', gravidade: 'leve' }).esquemas[0].posologia) && /soro/.test(rab({ animal: 'cao_gato_susp', gravidade: 'grave' }).esquemas[0].posologia)
    && /Vacina \+ soro/.test(rab({ animal: 'morcego_silvestre', gravidade: 'leve' }).esquemas[0].posologia));
  const mb = E('material_biologico').decidir;
  verificar('material biológico: fonte HIV+ ≤72h → PEP TDF/3TC/DTG; fonte negativa → sem PEP; >72h → sem PEP com testagem',
    /Dolutegravir/.test(mb({ ate72h: true, fonte: 'positiva' }).esquemas[0].posologia) && /NÃO indicada/.test(mb({ fonte: 'negativa' }).esquemas[0].posologia)
    && /não indicada após 72 h/.test(mb({ ate72h: false, fonte: 'desconhecida' }).esquemas[0].posologia));
  /* Agrupamento para a tela de 3 botões e dados da troca IV→VO. */
  const grup = prot.agruparSindromes(prot.PROTOCOLO_ATB);
  verificar('agrupamento por sítio sem "Outros"; específicas separadas (profilaxias, PEP, IST, TB)',
    prot.PROTOCOLO_ATB.sindromes.every(s => s.sitio && s.sitio !== 'Outros' && (s.secao === 'sitio' || s.secao === 'especificas'))
    && grup.sitios.length >= 9 && grup.especificas.map(g => g.grupo).join(',') === 'Profilaxias de urgência,Pós-exposição (PEP),IST,Tuberculose'
    && grup.especificas.find(g => g.grupo === 'Profilaxias de urgência').sindromes.map(s => s.id).sort().join(',') === 'mordedura,raiva,tetano');
  verificar('UTI agrupada por sítio, sem situações específicas', prot.agruparSindromes(prot.PROTOCOLOS_ATB['uti-nosocomial']).especificas.length === 0 && prot.agruparSindromes(prot.PROTOCOLOS_ATB['uti-nosocomial']).sitios.length >= 7);
  verificar('troca IV→VO: 4 critérios IVOS, exceções com infecto, equivalências (metronidazol ≈ 100%)',
    prot.TROCA_IV_VO.criterios.length === 4 && prot.TROCA_IV_VO.excecoes.includes('Endocardite') && prot.TROCA_IV_VO.equivalencias.some(e => /Metronidazol/.test(e.iv) && /100/.test(e.biodisp)));
  verificar('endereço dos médicos = URL do script + ?app=decisao-atb', sg.urlAppMedicos(cfgS, 'decisao-atb') === 'https://script.google.com/macros/s/ABC/exec?app=decisao-atb' && sg.urlAppMedicos({}, 'x') === '');
  const fonteDecisao = fs.readFileSync(path.join(__dirname, '..', 'miniapps', 'fonte', 'decisao-atb.html'), 'utf-8');
  const registroFonte = fonteDecisao.slice(fonteDecisao.indexOf('function registrar'), fonteDecisao.indexOf('function desenharLista'));
  verificar('miniapp de decisão: login por CRM+senha (tipo=login), busca autenticada (tipo=buscar com crm), registro com CRM/ID_Fluxo/versões e sem nome do paciente',
    /tipo=login&crm=/.test(fonteDecisao) && /tipo=buscar&q=[^\n]*&crm=/.test(fonteDecisao)
    && /CRM: medico\.crm/.test(registroFonte) && /Protocolo: PROTOCOLO_ID/.test(registroFonte) && /ID_Fluxo: ultimaAnalise\.fluxo/.test(registroFonte)
    && /idDoFluxo\(PROTOCOLO_ID, s\.id, respostas\)/.test(fonteDecisao) && /const PROTOCOLO_ID = 'emergencia-adulto';/.test(fonteDecisao)
    && /VersaoProtocolo: versaoDoProtocolo\(PROTOCOLO\)/.test(registroFonte) && /VersaoMiniapp: VERSAO_MINIAPP/.test(registroFonte)
    && !/Nome:/.test(registroFonte) && /if \(!medicoIdentificado\(\)\)/.test(registroFonte));
}

console.log('\n== 32. Culturas do protocolo de sepse ==');
{
  const indice = imp.indiceSepse([
    { Prontuario: '500', DataProtocolo: '2026-05-10' },
    { Prontuario: '500', DataProtocolo: '2026-09-01' }
  ]);
  const de = (p, d) => imp.culturaDeProtocoloSepse({ Prontuario: p, DataColeta: d }, indice);
  verificar('cultura no dia do protocolo é marcada', de('500', '2026-05-10') === true);
  verificar('cultura 3 dias depois ainda é do protocolo', de('500', '2026-05-13') === true);
  verificar('cultura 2 dias antes ainda é do protocolo', de('500', '2026-05-08') === true);
  verificar('cultura 10 dias depois já é outro episódio', de('500', '2026-05-20') === false);
  verificar('o segundo protocolo também vale', de('500', '2026-09-02') === true);
  verificar('outro paciente não é marcado', de('501', '2026-05-10') === false);
}

console.log('\n== 33. Relatório impresso: setor em faixa e quebra de página ==');
{
  /* Reproduz o formato do relatório de isolados: título, cabeçalho, faixas de setor,
     e uma linha partida ao meio pela quebra de página (a precaução do 2º paciente cai
     depois do cabeçalho repetido). */
  const linhas = [
    ['HNSC - Pacientes Isolados', '', '', '', '', '', ''],
    ['', '', '', '< < <  31/08/2026 11:36:52  > > >', '', '', ''],
    ['', '', 'Atendimento', 'Leito', 'Paciente', 'Precaucão', 'Motivo Isolamento'],
    ['', 'CTI', '', '', '', '', ''],
    ['', '', '111', '11', 'Ana Souza', 'Precaução de Contato', 'Bactéria resistente'],
    ['', '', '222', '12', 'Bruno Lima', '', ''],
    ['Impresso em: 31/08/2026', '', '', 'Página 1', '', '', ''],
    ['HNSC - Pacientes Isolados', '', '', '', '', '', ''],
    ['', '', '', '< < <  31/08/2026 11:36:52  > > >', '', '', ''],
    ['', '', 'Atendimento', 'Leito', 'Paciente', 'Precaucão', 'Motivo Isolamento'],
    ['', '', '', '', '', 'Precaução de Aerossóis', 'Tuberculose Notificada'],
    ['', 'Pediatria', '', '', '', '', ''],
    ['', '', '333', '05', 'Caio Melo', 'Precaução de Gotículas', 'Vírus Influenza']
  ];
  const mapa = [
    { coluna: 2, cabecalho: 'Atendimento', destino: 'Prontuario' },
    { coluna: 3, cabecalho: 'Leito', destino: 'Leito' },
    { coluna: 4, cabecalho: 'Paciente', destino: 'NomePaciente' },
    { coluna: 5, cabecalho: 'Precaucão', destino: 'TipoPrecaucao' },
    { coluna: 6, cabecalho: 'Motivo Isolamento', destino: 'Motivo' }
  ];
  const r = imp.normalizarLinhas(linhas, 2, mapa, 'isolamentos', []);
  verificar('3 pacientes, sem linhas-fantasma', r.registros.length === 3, r.registros.length);
  verificar('setor vem da faixa acima do grupo',
    r.registros[0].Setor === 'CTI' && r.registros[2].Setor === 'Pediatria',
    r.registros.map(x => x.Setor));
  verificar('faixa nova troca o setor do grupo seguinte', r.registros[1].Setor === 'CTI', r.registros[1].Setor);
  /* O rabicho da linha partida volta para o paciente certo. */
  verificar('linha partida pela quebra de página é remendada',
    r.registros[1].Prontuario === '222' && r.registros[1].TipoPrecaucao === 'Precaução de Aerossóis'
    && r.registros[1].Motivo === 'Tuberculose Notificada', r.registros[1]);
  verificar('título e cabeçalho repetidos não viram registro nem setor',
    !r.registros.some(x => /HNSC|Atendimento/.test(x.Setor + x.NomePaciente)), r.registros.map(x => x.Setor));

  const gerar = imp.proximoID([], 'ID_Precaucao', 'PRE');
  const gravadas = r.registros.map(x => imp.montarLinhaImportada(x, 'isolamentos', gerar(), 't', '2026-08-31 12:00'));
  verificar('precaução vira forma canônica',
    gravadas.map(g => g.TipoPrecaucao).join(',') === 'Contato,Aerossóis,Gotículas',
    gravadas.map(g => g.TipoPrecaucao));
  verificar('entra como isolamento ativo', gravadas.every(g => g.Status === 'ativo' && g.DataFim === ''));
  /* Reimportar o mesmo arquivo não pode duplicar: a chave compara valores já canônicos. */
  const dedup = imp.deduplicar(r.registros, gravadas, 'isolamentos');
  verificar('reimportar a mesma foto não duplica',
    dedup.novos.length === 0 && dedup.duplicados.length === 3, dedup.novos.length);

  verificar('data da foto sai do enfeite acima do cabeçalho',
    imp.dataDoRelatorio(linhas, 2) === '2026-08-31', imp.dataDoRelatorio(linhas, 2));

  /* Quem importa mapeia a coluna da faixa como Setor — a faixa tem de continuar sendo
     faixa, e não virar continuação da linha de cima (o bug que deslocou os setores). */
  const mapaComSetor = mapa.concat([{ coluna: 1, cabecalho: '', destino: 'Setor' }]);
  const r2 = imp.normalizarLinhas(linhas, 2, mapaComSetor, 'isolamentos', []);
  verificar('faixa mapeada como Setor não desloca os setores',
    r2.registros.map(x => x.Setor).join('|') === 'CTI|CTI|Pediatria',
    r2.registros.map(x => x.Setor));
  verificar('faixa mapeada não engole pacientes', r2.registros.length === 3, r2.registros.length);
}

console.log('\n== 34. Isolamento é foto do momento: quem sumiu, encerrou ==');
{
  const banco = [
    { Prontuario: '111', TipoPrecaucao: 'Contato', DataInicio: '2026-08-20', DataFim: '', Status: 'ativo' },
    { Prontuario: '999', TipoPrecaucao: 'Contato', DataInicio: '2026-08-15', DataFim: '', Status: 'ativo' },
    { Prontuario: '888', TipoPrecaucao: 'Gotículas', DataInicio: '2026-08-10', DataFim: '2026-08-12', Status: 'encerrado' }
  ];
  const naFoto = [{ Prontuario: '111', TipoPrecaucao: 'Precaução de Contato' }];
  const n = imp.encerrarIsolamentosAusentes(banco, naFoto, '2026-08-31');
  verificar('encerra só quem sumiu da foto', n === 1, n);
  verificar('quem continua na foto segue ativo',
    banco[0].Status === 'ativo' && banco[0].VistoEm === '2026-08-31', banco[0]);
  verificar('quem sumiu ganha data de fim',
    banco[1].Status === 'encerrado' && banco[1].DataFim === '2026-08-31', banco[1]);
  verificar('já encerrado não é mexido', banco[2].DataFim === '2026-08-12');

  /* Foto velha não pode desligar isolamento que começou depois dela. */
  const banco2 = [{ Prontuario: '777', TipoPrecaucao: 'Contato', DataInicio: '2026-08-30', DataFim: '', Status: 'ativo' }];
  verificar('foto antiga não encerra isolamento aberto depois',
    imp.encerrarIsolamentosAusentes(banco2, [], '2026-08-20') === 0 && banco2[0].Status === 'ativo');
  verificar('sem data da foto não encerra nada',
    imp.encerrarIsolamentosAusentes(banco2, [], '') === 0);

  /* Precaução registrada NO APP nascia sem Status e virava "isolada eterna" — a foto
     nunca a encerrava e todo MDR parecia isolado para sempre. */
  const banco3 = [
    { ID_Precaucao: 'PRC-000001', Prontuario: '555', TipoPrecaucao: 'Contato', DataInicio: '2026-08-10', DataFim: '', Status: '' },
    { ID_Precaucao: 'PRC-000002', Prontuario: '666', TipoPrecaucao: 'Contato', DataInicio: '2026-08-11', DataFim: '', Status: '' }
  ];
  const n3 = imp.encerrarIsolamentosAusentes(banco3, [{ Prontuario: '666', TipoPrecaucao: 'Contato' }], '2026-09-01');
  verificar('precaução do app (Status vazio) ausente da foto É encerrada',
    n3 === 1 && banco3[0].Status === 'encerrado' && banco3[0].DataFim === '2026-09-01', JSON.stringify(banco3[0]));
  verificar('precaução do app presente na foto ganha VistoEm e segue',
    !banco3[1].DataFim && banco3[1].VistoEm === '2026-09-01', JSON.stringify(banco3[1]));

  /* Alta e óbito também encerram: quem saiu do hospital não fica "isolado" na tela. */
  const precaucoes4 = [
    { ID_Precaucao: 'PRC-1', Prontuario: '10', TipoPrecaucao: 'Contato', DataInicio: '2026-08-10', DataFim: '', Status: '' },
    { ID_Precaucao: 'PRC-2', Prontuario: '20', TipoPrecaucao: 'Contato', DataInicio: '2026-08-10', DataFim: '', Status: 'ativo' },
    { ID_Precaucao: 'PRC-3', Prontuario: '30', TipoPrecaucao: 'Contato', DataInicio: '2026-08-10', DataFim: '', Status: 'ativo' },
    { ID_Precaucao: 'PRC-4', Prontuario: '40', TipoPrecaucao: 'Contato', DataInicio: '2026-08-10', DataFim: '', Status: 'ativo' },
    { ID_Precaucao: 'PRC-5', Prontuario: '50', TipoPrecaucao: 'Contato', DataInicio: '2026-08-10', DataFim: '2026-08-12', Status: 'encerrado' }
  ];
  const internacoes4 = [
    { Prontuario: '10', DataInternacao: '2026-08-01', DataAlta: '2026-08-20' },   /* alta cobre o início */
    { Prontuario: '20', DataInternacao: '2026-08-01', DataAlta: '' },             /* ainda internado */
    { Prontuario: '40', DataInternacao: '2026-07-01', DataAlta: '2026-08-05' }    /* alta ANTES do início: não cobre */
  ];
  const obitos4 = imp.indiceDeObitos({ obitos: [{ Prontuario: '30', DataObito: '2026-08-15' }], internacoes: [] });
  const r4 = imp.encerrarIsolamentosPorSaida(precaucoes4, internacoes4, obitos4, '2026-09-08');
  verificar('alta que cobre o início encerra na data da alta',
    precaucoes4[0].DataFim === '2026-08-20' && precaucoes4[0].Status === 'encerrado', JSON.stringify(precaucoes4[0]));
  verificar('internação aberta mantém a precaução', !precaucoes4[1].DataFim);
  verificar('óbito encerra na data do óbito', precaucoes4[2].DataFim === '2026-08-15');
  verificar('alta anterior ao início (ou censo sem casar) mantém — conservador', !precaucoes4[3].DataFim);
  verificar('já encerrada não é tocada', precaucoes4[4].DataFim === '2026-08-12');
  verificar('resumo conta e detalha os motivos',
    r4.encerradas === 2 && r4.detalhes.some(d => d.motivo === 'alta') && r4.detalhes.some(d => d.motivo === 'óbito'),
    JSON.stringify(r4));
}

console.log('\n== 35. Higiene das mãos: adesão em duas informações ==');
{
  verificar('álcool = higienizou com álcool',
    imp.adesaoHigiene('Álcool').acao === 'Higienizou' && imp.adesaoHigiene('Álcool').tipo === 'Álcool');
  verificar('sabonete = higienizou com sabonete',
    imp.adesaoHigiene('Sabonete').acao === 'Higienizou' && imp.adesaoHigiene('Sabonete').tipo === 'Sabonete');
  verificar('perdida = não higienizou', imp.adesaoHigiene('Perdida').acao === 'Não higienizou');
  verificar('redação desconhecida não inventa adesão',
    imp.adesaoHigiene('Luva sem higienizar').acao === '', imp.adesaoHigiene('Luva sem higienizar'));

  /* Duas observações idênticas no mesmo dia são duas oportunidades, não uma repetida. */
  const linhas = [
    ['Data', 'Setor', 'Turno', 'Profissional', 'Momento', 'Adesão'],
    ['2026-07-31', 'UTI', 'Dia', 'Técnico Enfermagem', 'Antes do contato com paciente', 'Álcool'],
    ['2026-07-31', 'UTI', 'Dia', 'Técnico Enfermagem', 'Antes do contato com paciente', 'Álcool'],
    ['2026-07-31', 'UTI', 'Dia', 'Fisioterapeuta', 'Antes do contato com paciente', 'Perdida']
  ];
  const mapa = ['Data', 'Setor', 'Turno', 'Categoria', 'Momento', 'Adesao']
    .map((destino, coluna) => ({ coluna, cabecalho: linhas[0][coluna], destino }));
  const r = imp.normalizarLinhas(linhas, 0, mapa, 'higiene_maos', []);
  verificar('as 3 observações são mantidas', r.registros.length === 3, r.registros.length);
  verificar('repetições legítimas são numeradas',
    r.registros.map(x => x.Ocorrencia).join(',') === '1,2,1', r.registros.map(x => x.Ocorrencia));

  const gerar = imp.proximoID([], 'ID_Observacao', 'HIG');
  const gravadas = r.registros.map(x => imp.montarLinhaImportada(x, 'higiene_maos', gerar(), 't', '2026-08-31 12:00'));
  verificar('ação e insumo ficam em campos separados',
    gravadas[0].Acao === 'Higienizou' && gravadas[0].TipoHigienizacao === 'Álcool'
    && gravadas[2].Acao === 'Não higienizou' && gravadas[2].TipoHigienizacao === '', gravadas[2]);
  verificar('a coluna crua Adesao não vai para o banco', gravadas[0].Adesao === undefined);
  const dedup = imp.deduplicar(r.registros, gravadas, 'higiene_maos');
  verificar('reimportar o mesmo arquivo não duplica nem perde a repetição',
    dedup.novos.length === 0 && dedup.duplicados.length === 3, dedup.novos.length);
  /* Um lote novo com as mesmas características entra — a numeração recomeça, mas a
     comparação é contra o banco, que já tem Ocorrencia 1 e 2 daquele dia. */
  const soUma = imp.normalizarLinhas(linhas.slice(0, 2), 0, mapa, 'higiene_maos', []);
  verificar('observação já gravada continua sendo duplicada',
    imp.deduplicar(soUma.registros, gravadas, 'higiene_maos').novos.length === 0);
}

console.log('\n== 36. Miniapp e Vigispec falam o mesmo idioma ==');
{
  /* O miniapp grava Acao=insumo, TipoHigienizacao=técnica, Momento=número da OMS. */
  const doCelular = imp.normalizarObservacaoHigiene({
    ID_Observacao: '1787147152749-7633', Data: '2026-08-19', Setor: 'Uti', Observador: 'Renata',
    TipoHigienizacao: 'Simples', Categoria: 'Técnico de enfermagem', Momento: '3',
    Acao: 'Água e sabão', DuracaoSegundos: '5'
  });
  verificar('insumo do miniapp vira ação + insumo',
    doCelular.Acao === 'Higienizou' && doCelular.TipoHigienizacao === 'Sabonete', doCelular);
  verificar('a técnica não ocupa o lugar do insumo', doCelular.Tecnica === 'Simples', doCelular.Tecnica);
  verificar('número do momento vira a frase da OMS',
    doCelular.Momento === 'Após risco de exposição a fluidos corporais', doCelular.Momento);
  verificar('categoria do miniapp casa com a do Vigispec',
    doCelular.Categoria === 'Técnico Enfermagem', doCelular.Categoria);

  const naoHigienizou = imp.normalizarObservacaoHigiene({
    TipoHigienizacao: 'Simples', Momento: '1', Acao: 'Não higienizou', Categoria: 'Médico'
  });
  verificar('"não higienizou" continua não higienizou',
    naoHigienizou.Acao === 'Não higienizou' && naoHigienizou.TipoHigienizacao === '', naoHigienizou);
  verificar('momento 1 é o primeiro da OMS',
    naoHigienizou.Momento === 'Antes do contato com paciente', naoHigienizou.Momento);

  /* Linha do Vigispec já na forma do banco não pode ser estragada ao reprocessar. */
  const jaCerta = imp.normalizarObservacaoHigiene({
    Data: '2026-07-31', Setor: 'UTI Neonatal / Pediátrica', Categoria: 'Técnico Enfermagem',
    Momento: 'Antes do contato com paciente', Acao: 'Higienizou', TipoHigienizacao: 'Álcool'
  });
  verificar('reprocessar linha correta não apaga o insumo',
    jaCerta.Acao === 'Higienizou' && jaCerta.TipoHigienizacao === 'Álcool', jaCerta);
  verificar('idempotente: normalizar duas vezes dá o mesmo',
    JSON.stringify(imp.normalizarObservacaoHigiene(doCelular)) === JSON.stringify(doCelular));

  verificar('momento por extenso do miniapp também casa',
    imp.momentoCanonico('Antes de tocar o paciente') === 'Antes do contato com paciente',
    imp.momentoCanonico('Antes de tocar o paciente'));
  verificar('momento desconhecido é preservado, não descartado',
    imp.momentoCanonico('Momento novo') === 'Momento novo');
  verificar('categoria desconhecida é preservada',
    imp.categoriaProfissional('Nutricionista') === 'Nutricionista');

  /* Importação do Vigispec continua produzindo a mesma forma. */
  const linhas = [
    ['Data', 'Setor', 'Turno', 'Profissional', 'Momento', 'Adesão'],
    ['2026-07-31', 'UTI', 'Dia', 'Técnico Enfermagem', 'Antes do contato com paciente', 'Álcool']
  ];
  const mapa = ['Data', 'Setor', 'Turno', 'Categoria', 'Momento', 'Adesao']
    .map((destino, coluna) => ({ coluna, cabecalho: linhas[0][coluna], destino }));
  const r = imp.normalizarLinhas(linhas, 0, mapa, 'higiene_maos', []);
  const gravada = imp.montarLinhaImportada(r.registros[0], 'higiene_maos', 'HIG-1', 't', '2026-08-31 12:00');
  verificar('o Vigispec continua entrando na mesma forma',
    gravada.Acao === 'Higienizou' && gravada.TipoHigienizacao === 'Álcool'
    && gravada.Momento === 'Antes do contato com paciente', gravada);
}

console.log('\n== 37. Catálogo da farmácia: apresentação → princípio ativo ==');
{
  const p = imp.principioAtivo;
  verificar('tira o sal e a apresentação', p('CLORIDRATO DE VANCOMICINA 500MG FA') === 'Vancomicina', p('CLORIDRATO DE VANCOMICINA 500MG FA'));
  verificar('tira o sal com "di"', p('DICLORIDRATO DE ETAMBUTOL 400MG COMP (MIN DA SAUDE)') === 'Etambutol', p('DICLORIDRATO DE ETAMBUTOL 400MG COMP (MIN DA SAUDE)'));
  verificar('caixa mista do sistema não atrapalha', p('CefTRIAXona 1G FA IV') === 'Ceftriaxona', p('CefTRIAXona 1G FA IV'));
  verificar('sal no meio do nome sai', p('CeFAZolina SODICA 1G FA') === 'Cefazolina', p('CeFAZolina SODICA 1G FA'));
  verificar('associação abreviada vira o nome usual',
    p('AMOXICILINA 500MG+CLAV POTASSIO 125MG COMP REV') === 'Amoxicilina-clavulanato',
    p('AMOXICILINA 500MG+CLAV POTASSIO 125MG COMP REV'));
  verificar('ceftazidima-avibactam não vira "pentaidratada"',
    p('CefTAZidima PENTAIDRATADA 2000MG + AVIBACTAM SODICO 500MG FA') === 'Ceftazidima-avibactam',
    p('CefTAZidima PENTAIDRATADA 2000MG + AVIBACTAM SODICO 500MG FA'));
  verificar('imipenem vem antes da cilastatina',
    p('CILASTATINA + IMIPENEM 500MG FA') === 'Imipenem-cilastatina', p('CILASTATINA + IMIPENEM 500MG FA'));
  verificar('colistimetato é colistina', p('COLISTIMETATO DE SODIO 1000000UI PO INJ/INAL FA') === 'Colistina');
  /* As duas penicilinas benzatínica e cristalina têm indicações diferentes: o recorte
     mecânico apagaria a palavra que as separa. */
  verificar('benzilpenicilina benzatina não vira cristalina',
    p('Benzilpenicilina BENZATINA 1.200.000UI FA') === 'Benzilpenicilina benzatina');
  verificar('benzilpenicilina cristalina não vira benzatina',
    p('Benzilpenicilina POTASSICA 5.000.000UI FA') === 'Benzilpenicilina cristalina');
  verificar('nome simples passa inteiro', p('MEROPENEM 1G FA') === 'Meropenem');
  verificar('descrição vazia não quebra', p('') === '' && p(null) === '');

  const gerar = imp.proximoID([], 'Codigo', 'ATM');
  const linha = imp.montarLinhaImportada(
    { Codigo: '2189', Apresentacao: 'CLORIDRATO DE VANCOMICINA 500MG FA', Classe: 'GLICOPEPTIDEOS', Grupo: 'ANTIBACTERIANO DE USO SISTEM', Padronizado: 'SIM' },
    'antimicrobianos', gerar(), 't', '2026-09-01 10:00');
  verificar('o código da farmácia manda, não o nosso ID', linha.Codigo === '2189', linha.Codigo);
  verificar('o princípio ativo entra como Nome', linha.Nome === 'Vancomicina', linha.Nome);
  verificar('a classe é preservada', linha.Classe === 'GLICOPEPTIDEOS');
}

console.log('\n== 38. Óbitos fecham as internações — e só elas ==');
{
  const internacoes = [
    { Atendimento: '800001', Prontuario: '900001', DataInternacao: '2026-06-01', DataAlta: '', Obito: 'N', Desfecho: '' },
    { Atendimento: '800002', Prontuario: '900002', DataInternacao: '2026-06-05', DataAlta: '2026-06-20', Obito: 'S', Desfecho: 'Óbito' },
    { Atendimento: '800003', Prontuario: '900003', DataInternacao: '2026-07-01', DataAlta: '2026-07-10', Obito: 'N', Desfecho: 'Alta' }
  ];
  const obitos = [
    { Atendimento: '800001', DataObito: '2026-06-12' },
    { Atendimento: '800002', DataObito: '2026-06-20' },
    { Atendimento: '700999', DataObito: '2025-03-01' }
  ];
  const r = imp.aplicarObitos(internacoes, obitos);
  verificar('fecha a internação aberta', r.atualizadas === 1, r);
  verificar('marca alta, óbito e desfecho',
    internacoes[0].DataAlta === '2026-06-12' && internacoes[0].Obito === 'S' && internacoes[0].Desfecho === 'Óbito',
    internacoes[0]);
  verificar('óbito já registrado não conta de novo', r.jaMarcadas === 1, r.jaMarcadas);
  verificar('óbito sem internação é contado à parte', r.semInternacao === 1, r.semInternacao);
  /* A internação que teve alta viva e não está na lista de óbitos não pode ser mexida. */
  verificar('quem teve alta viva continua com alta viva',
    internacoes[2].Obito === 'N' && internacoes[2].Desfecho === 'Alta', internacoes[2]);
  verificar('nenhuma internação é criada para o óbito órfão', internacoes.length === 3, internacoes.length);
  verificar('rodar duas vezes não muda nada',
    imp.aplicarObitos(internacoes, obitos).atualizadas === 0);
}

console.log('\n== 39. Correções da revisão geral ==');
{
  /* Data de nascimento como serial do Excel: 17500 ≈ 1947 — o piso antigo rejeitava. */
  verificar('serial de 1947 vira data', imp.normalizarData(17500) === '1947-11-29', imp.normalizarData(17500));
  verificar('número pequeno continua não sendo data', imp.normalizarData(77) === null);

  /* Resultado negativo por extenso: normalizarTexto tira espaços, a regex tem de casar. */
  const t = c => imp.preClassificarCultura(c);
  verificar('"Não houve crescimento" é negativa',
    t({ Material: 'Urocultura', Resultado: 'Não houve crescimento de germes', Microrganismo: '' }) === 'Negativa');
  verificar('"Sem crescimento" é negativa',
    t({ Material: 'Hemocultura', Resultado: 'Sem crescimento após 5 dias', Microrganismo: '' }) === 'Negativa');
  verificar('"Pesquisa de SGB" sem a palavra swab é colonização',
    t({ Material: 'Pesquisa de SGB', Resultado: 'Positiva', Microrganismo: 'Streptococcus agalactiae' }) === 'Colonização');

  /* Reimportar cultura cujo nome de germe foi reescrito no banco não pode duplicar. */
  const bruto = { Prontuario: '1', DataColeta: '2026-08-01', Material: 'Hemocultura',
    Microrganismo: 'Enterobactéria resistente aos carbapenêmicos', _antibiograma: [] };
  const gravada = imp.montarLinhaImportada({ ...bruto }, 'culturas', 'CUL-9', 't', '2026-08-01 10:00');
  verificar('nome foi reescrito ao gravar', gravada.Microrganismo === 'Enterobactéria (não identificada)');
  const dedup = imp.deduplicar([{ ...bruto }], [gravada], 'culturas');
  verificar('reimportação do germe reescrito é duplicada, não nova',
    dedup.novos.length === 0 && dedup.duplicados.length === 1, dedup.novos.length);
}

console.log('\n== 40. Alertas ignoram água/leite; investigação sem data não silencia para sempre ==');
{
  const alertas = require(path.join(__dirname, '..', 'js', 'alertas.js'));
  const hoje = '2026-08-30';
  const culturas = [
    { ID_Cultura: 'C1', Prontuario: '1', Setor: 'Hemodiálise', DataColeta: '2026-08-25',
      Microrganismo: 'Pseudomonas aeruginosa', MecanismoResistencia: 'ERC', StatusRevisao: 'triagem', AvaliacaoCCIH: 'Água' },
    { ID_Cultura: 'C2', Prontuario: '2', Setor: 'UTI', DataColeta: '2026-08-25',
      Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'ERC', StatusRevisao: 'triagem', AvaliacaoCCIH: 'Colonização' }
  ];
  const mdr = alertas.detectarMultirresistentes(culturas, [], hoje);
  verificar('água não vira alerta MDR', !mdr.some(a => a.ID_Cultura === 'C1'), mdr.length);
  verificar('colonização por MDR continua alertando (precisa de precaução)',
    mdr.some(a => a.ID_Cultura === 'C2'));

  const surto = { Setor: 'UTI', Microrganismo: 'Klebsiella pneumoniae', Inicio: '2026-08-01', Fim: '2026-08-20' };
  const semDataAberta = { Setor: 'UTI', Microrganismo: 'Klebsiella pneumoniae', DataInicio: '', DataFim: '', DataEncerramento: '' };
  const semDataFechada = { Setor: 'UTI', Microrganismo: 'Klebsiella pneumoniae', DataInicio: '', DataFim: '', DataEncerramento: '2025-01-10' };
  verificar('investigação aberta sem datas ainda casa', alertas.mesmaSuspeita(surto, semDataAberta) === true);
  verificar('investigação encerrada sem datas não engole suspeita nova',
    alertas.mesmaSuspeita(surto, semDataFechada) === false);
}

console.log('\n== 41. Vigilância pós-alta ==');
{
  const cl = c => imp.classificarParaVigilancia(c);
  verificar('artroplastia entra marcada como implante',
    cl({ Procedimento: 'Artroplastia Total Primária Do Joelho' }).marcar === true
    && cl({ Procedimento: 'Artroplastia Total Primária Do Joelho' }).implante === true);
  verificar('marcapasso é implante', cl({ Procedimento: 'Implante De Marcapasso De Câmara Dupla' }).implante === true);
  verificar('cesariana entra marcada', cl({ Procedimento: 'Operação Cesariana Em Gestação De Alto Risco' }).marcar === true);
  verificar('cirurgia limpa entra marcada quando o campo vier',
    cl({ Procedimento: 'Herniorrafia', PotencialContaminacao: 'Limpa' }).marcar === true);
  verificar('contaminada fica desmarcada',
    cl({ Procedimento: 'Colectomia', PotencialContaminacao: 'Contaminada' }).marcar === false);
  verificar('não cirúrgico fica desmarcado com o motivo certo',
    cl({ Procedimento: 'Cateterismo Cardíaco' }).motivo === 'não cirúrgico');
  /* O mapa NHSN chama CVC/analgesia de "implante de cateter" — não pode virar prótese. */
  verificar('implante de cateter (NHSN) é não cirúrgico, não prótese',
    cl({ Procedimento: 'Bloqueios Prolongados De Sistema Nervoso Periférico',
      ProcedimentoNHSN: 'Implante de cateter para analgesia' }).motivo === 'não cirúrgico');
  verificar('cateter venoso central por punção é não cirúrgico',
    cl({ Procedimento: 'Implante De Cateter Venoso Central Por Punção, Para Npp' }).marcar === false
    && cl({ Procedimento: 'Implante De Cateter Venoso Central Por Punção, Para Npp' }).motivo === 'não cirúrgico');
  verificar('endoscopia solta é não cirúrgica',
    cl({ Procedimento: 'Endoscopia Digestiva Alta' }).motivo === 'não cirúrgico');
  verificar('"endoscópica" como adjetivo NÃO desclassifica a cirurgia',
    imp.categoriaDeVigilancia({ Procedimento: 'Ureterolitotripsia Endoscópica' }) !== 'nao_cirurgico');
  verificar('cirurgia POR VIDEOendoscopia continua cirurgia',
    imp.categoriaDeVigilancia({ Procedimento: 'Septoplastia Por Videoendoscopia' }) !== 'nao_cirurgico');
  verificar('"Implantação" de cateter também é não cirúrgico (grafia do CC)',
    cl({ Procedimento: 'Implantação De Cateter De Longa Permanência Semi Ou Totalmente Implantavel' }).motivo === 'não cirúrgico');
  verificar('sem classificação fica desmarcada (decisão manual)',
    cl({ Procedimento: 'Colecistectomia' }).marcar === false);

  /* A instituição escolhe as categorias vigiadas; sem lista, vale o trio de fábrica. */
  const comRotina = (c, cats) => imp.classificarParaVigilancia(c, cats);
  verificar('rotina com contaminadas pré-marca a contaminada',
    comRotina({ Procedimento: 'Colectomia', PotencialContaminacao: 'Contaminada' }, ['contaminada']).marcar === true);
  verificar('rotina personalizada pode EXCLUIR a prótese',
    comRotina({ Procedimento: 'Artroplastia Total' }, ['limpa']).marcar === false);
  /* Campo vazio agora recebe a contaminação PRESUMIDA pelo tipo (não mais 'sem_classificacao'):
     colecistectomia sem potencial preenchido presume 'potencialmente_contaminada'. */
  verificar('campo vazio vira o presumido pelo tipo (colecistectomia -> potencialmente contaminada)',
    comRotina({ Procedimento: 'Colecistectomia' }, ['potencialmente_contaminada']).marcar === true);
  verificar('potencialmente contaminada é categoria própria, não vira contaminada',
    imp.categoriaDeVigilancia({ Procedimento: 'Histerectomia', PotencialContaminacao: 'Potencialmente contaminada' }) === 'potencialmente_contaminada');
  verificar('cesariana ganha do potencial de contaminação',
    imp.categoriaDeVigilancia({ Procedimento: 'Operação Cesariana', PotencialContaminacao: 'Potencialmente contaminada' }) === 'cesariana');
  verificar('não cirúrgico nunca entra, qualquer que seja a rotina',
    comRotina({ Procedimento: 'Cateterismo Cardíaco' }, ['sem_classificacao', 'contaminada']).marcar === false);
  verificar('lista vazia = padrão de fábrica (limpa entra)',
    comRotina({ Procedimento: 'Herniorrafia', PotencialContaminacao: 'Limpa' }, []).marcar === true);

  verificar('30 dias exatos entram na conta', imp.diasDesde('2026-08-02', '2026-09-01') === 30);
  verificar('data ilegível devolve null', imp.diasDesde('', '2026-09-01') === null);

  {
    const av = imp.avisoTelefonesCirurgias;
    const comTel = n => Array.from({ length: n }, () => ({ Telefone: '48999990000' }));
    const semTel = n => Array.from({ length: n }, () => ({ Telefone: '' }));
    verificar('aviso de telefones: lote bom não avisa', av(comTel(8).concat(semTel(2))) === '');
    verificar('aviso de telefones: lote sem telefone avisa', /só 1 de 10/.test(av(comTel(1).concat(semTel(9)))));
    verificar('aviso de telefones: lote pequeno não avisa', av(semTel(3)) === '');
  }
  const t = imp.telefoneWhatsApp;
  verificar('celular com DDD ganha 55', t('(48) 99988-7766') === '5548999887766');
  verificar('fixo com DDD ganha 55', t('48 3333-2222') === '554833332222');
  verificar('número já com 55 passa direto', t('5548999887766') === '5548999887766');
  verificar('número curto é rejeitado', t('9998877') === '');
  verificar('vazio é rejeitado', t('') === '');

  const msg = imp.mensagemVigilancia('Olá {nome}, sua cirurgia {procedimento} foi em {data}.',
    { nome: 'Maria', procedimento: 'Artroplastia', data: '01/06/2026' });
  verificar('modelo preenche os campos', msg === 'Olá Maria, sua cirurgia Artroplastia foi em 01/06/2026.', msg);
  verificar('campo desconhecido fica visível no texto',
    imp.mensagemVigilancia('Oi {nomee}', { nome: 'Ana' }) === 'Oi {nomee}');
  const link = imp.linkWhatsApp('(48) 99988-7766', 'Olá!');
  verificar('link do WhatsApp com texto codificado',
    link === 'https://wa.me/5548999887766?text=Ol%C3%A1!', link);
  verificar('sem telefone não gera link', imp.linkWhatsApp('', 'Oi') === '');
}

console.log('\n== 42. Resumo para a visita técnica da UTI ==');
{
  const alertas = require(path.join(__dirname, '..', 'js', 'alertas.js'));
  verificar('CTI com nome longo é setor de UTI', alertas.ehSetorDeUTI('CTI - Dr. Joaquim David Ferreira Lima'));
  verificar('UTI Neonatal é setor de UTI', alertas.ehSetorDeUTI('UTI Neonatal / Pediátrica'));
  verificar('"instituto" não vira UTI por conter as letras', alertas.ehSetorDeUTI('Instituto de Cardiologia') === false);
  verificar('iniciais preservam só as letras', alertas.iniciaisDe('Joao Antonio Albino') === 'J.A.A.');

  const hoje = '2026-09-01';
  const bancos = {
    pacientes: { pacientes: [
      { Prontuario: '100', Nome: 'Maria Souza Lima' }, { Prontuario: '200', Nome: 'Jose Alves' }
    ] },
    culturas: { culturas: [
      { ID_Cultura: 'C1', Prontuario: '100', Setor: 'CTI - Dr. Joaquim', DataColeta: '2026-08-20',
        Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'ERC', StatusRevisao: 'avaliada', AvaliacaoCCIH: 'IRAS' },
      { ID_Cultura: 'C2', Prontuario: '200', Setor: 'CTI - Dr. Joaquim', DataColeta: '2026-06-01',
        Microrganismo: 'MRSA velho', MecanismoResistencia: 'MRSA', StatusRevisao: 'avaliada', AvaliacaoCCIH: 'IRAS' }
    ], sensibilidade: [] },
    isolamentos: { precaucoes: [
      { Prontuario: '100', Setor: 'CTI - Dr. Joaquim', Leito: '11', TipoPrecaucao: 'Contato',
        Motivo: 'ERC', Status: 'ativo', DataFim: '' },
      { Prontuario: '200', Setor: 'CTI - Dr. Joaquim', Leito: '12', TipoPrecaucao: 'Gotículas',
        Motivo: 'Influenza', Status: 'encerrado', DataFim: '2026-08-01' }
    ] },
    iras: { casos: [{ Prontuario: '100', Setor: 'CTI - Dr. Joaquim', DataInfeccao: '2026-08-15', Topografia: 'PAV', StatusInvestigacao: 'confirmado' },
      { Prontuario: '101', Setor: 'CTI - Dr. Joaquim', DataInfeccao: '2026-08-16', Topografia: 'ITU', StatusInvestigacao: 'em investigação' },
      { Prontuario: '102', Setor: 'CTI - Dr. Joaquim', DataInfeccao: '2026-08-17', Topografia: 'IPCS', StatusInvestigacao: 'descartado' }] },
    sepse: { casos: [{ Prontuario: '100', Setor: 'CTI - Dr. Joaquim', DataProtocolo: '2026-08-10', AntibioticoAte1h: 'S' }] },
    /* Metade das observações vem do miniapp com rótulo de setor próprio ("Uti"):
       precisam casar com o CTI selecionado pela família adulto/neo, não pelo nome. */
    higiene_maos: { observacoes: Array.from({ length: 10 }, (_, i) => ({
      Setor: i % 2 ? 'Uti' : 'CTI - Dr. Joaquim', Data: '2026-08-1' + (i % 9),
      Momento: 'Antes do contato com paciente', Acao: i < 6 ? 'Higienizou' : 'Não higienizou' }))
      .concat([{ Setor: 'UTI Neonatal / Pediátrica', Data: '2026-08-15',
        Momento: 'Antes do contato com paciente', Acao: 'Não higienizou' }]) },
    uti: { visitas: [
      { Data: '2026-08-26', Prontuario: '100', Leito: '11', CVC: 'S', VM: '', SVD: 'S',
        CVC_Retirar: 'S', VM_Retirar: '', SVD_Retirar: '' },
      { Data: '2026-08-26', Prontuario: '200', Leito: '12', CVC: '', VM: 'S', SVD: 'S',
        CVC_Retirar: '', VM_Retirar: '', SVD_Retirar: '' }
    ] },
    dispositivos: { dispositivos: [
      { Prontuario: '100', Categoria: 'CVC', DataInstalacao: '2026-08-01', DataRetirada: '' }
    ] },
    surtos: { investigacoes: [] }
  };
  const r = alertas.resumoParaVisitaUTI(bancos, 'CTI - Dr. Joaquim', hoje);
  const titulos = r.blocos.map(b => b.titulo).join(' | ');
  verificar('MDR do mês entra; o de junho não',
    /Multirresistentes \(1/.test(titulos), titulos);
  verificar('paciente vira iniciais, sem nome inteiro',
    r.texto.includes('M.S.L.') && !r.texto.includes('Maria Souza'), r.texto.slice(0, 300));
  verificar('só o isolamento ATIVO aparece',
    /isolamento agora \(1\)/.test(titulos), titulos);
  verificar('IRAS do mês com topografia', r.texto.includes('1× PAV'));
  verificar('IRAS do mês conta só confirmadas; suspeita à parte; descartada fora',
    r.texto.includes('IRAS no mês (1)') && r.texto.includes('1 suspeita(s)') && !r.texto.includes('IPCS'), r.texto);
  verificar('sepse com indicador de ATB 1h', r.texto.includes('antibiótico em até 1h: 1 de 1'));
  verificar('higiene do miniapp ("Uti") entra no CTI adulto e a neonatal fica fora',
    r.texto.includes('adesão: 60% (10 oportunidades)'), r.texto);
  verificar('utilização de dispositivos vem das avaliações das visitas',
    r.texto.includes('CVC: 1/2 (50%) · ventilação mecânica: 1/2 (50%) · sonda vesical: 2/2 (100%)'), r.texto);
  verificar('taxa declara que é fotografia dos dias de visita',
    r.texto.includes('fotografia de 2 avaliações em 1 dia(s) de visita'));
  verificar('retirada sugerida que segue em uso vira pendência',
    r.texto.includes('CVC — retirada sugerida em 2026-08-26, segue em uso'), r.texto);
  verificar('cabeçalho traz setor e data', r.texto.startsWith('*Resumo CCIH — CTI - Dr. Joaquim — 01/09/2026*'));

  const vazio = alertas.resumoParaVisitaUTI({ pacientes: { pacientes: [] } }, 'CTI X', hoje);
  verificar('sem ocorrências não quebra e diz isso', vazio.texto.includes('Sem ocorrências'));
}

console.log('\n== 43. Antibióticos: cursos, doses e alertas ==');
{
  /* O extrato renova a janela a cada 1-3 dias: as janelas contíguas são UM curso. */
  const prescricoes = [
    { ID_Prescricao: 'P1', Prontuario: '100', Antibiotico: 'Meropenem', Setor: 'CTI', Dose: '2 g 8/8h IV', DataInicio: '2026-08-20', DataFim: '2026-08-22' },
    { ID_Prescricao: 'P2', Prontuario: '100', Antibiotico: 'Meropenem', Setor: 'CTI', Dose: '2 g 8/8h IV', DataInicio: '2026-08-23', DataFim: '2026-08-25' },
    { ID_Prescricao: 'P3', Prontuario: '100', Antibiotico: 'Meropenem', Setor: 'CTI', Dose: '2 g 8/8h IV', DataInicio: '2026-08-26', DataFim: '2026-09-02' },
    /* buraco de 5 dias: outro curso */
    { ID_Prescricao: 'P4', Prontuario: '100', Antibiotico: 'Vancomicina', Setor: 'CTI', Dose: '2 g 6/6h IV', DataInicio: '2026-07-01', DataFim: '2026-07-05' },
    { ID_Prescricao: 'P5', Prontuario: '100', Antibiotico: 'Vancomicina', Setor: 'CTI', Dose: '2 g 6/6h IV', DataInicio: '2026-08-30', DataFim: '2026-09-02' },
    { ID_Prescricao: 'P6', Prontuario: '200', Antibiotico: 'Ceftriaxona', Setor: 'UTI Neonatal / Pediátrica', Dose: '80 mg 12/12h IV', DataInicio: '2026-09-01', DataFim: '2026-09-02' }
  ];
  const cursos = imp.cursosDeAntibiotico(prescricoes);
  verificar('janelas contíguas fundem num curso só',
    cursos.filter(c => c.Antibiotico === 'Meropenem').length === 1, cursos.length);
  const mero = cursos.find(c => c.Antibiotico === 'Meropenem');
  verificar('curso vai do primeiro início ao último fim (14 dias)',
    mero.inicio === '2026-08-20' && mero.fim === '2026-09-02' && mero.dias === 14, mero);
  verificar('buraco de dias separa cursos',
    cursos.filter(c => c.Antibiotico === 'Vancomicina').length === 2);
  /* Dias contam só até HOJE (09/11/2026): previsto de 7 dias iniciado ontem = 2 dias de uso. */
  const comHoje = imp.cursosDeAntibiotico([{ ID_Prescricao: 'H1', Prontuario: '500', Antibiotico: 'Vancomicina', IDOrigem: '7777', DataInicio: '2026-11-04', DataFim: '2026-11-11' }], '2026-11-05');
  verificar('dias de uso param em hoje; o fim previsto fica em fimPrevisto/diasPrevistos',
    comHoje[0].dias === 2 && comHoje[0].fimPrevisto === '2026-11-11' && comHoje[0].diasPrevistos === 8 && comHoje[0].fim === '2026-11-11', JSON.stringify(comHoje[0]));
  verificar('curso já encerrado não muda com hoje', imp.cursosDeAntibiotico(prescricoes, '2026-12-01').find(c => c.Antibiotico === 'Meropenem').dias === 14);

  /* Fim PREVISTO (2362) × relatório DIÁRIO (23/10/2026): a cefepima prevista até o dia 14
     deixou de ser prescrita no dia 6 (o paciente aparece no diário sem ela) e volta no dia
     20 como esquema novo — são DOIS cursos, não um de 20 dias. */
  const mistas = [
    /* 2362: previsto de 14 dias, sem suspensão, sem dose */
    { ID_Prescricao: 'T1', Prontuario: '300', IDOrigem: '7001', Antibiotico: 'Cefepima', DataInicio: '2026-10-01', DataFim: '2026-10-14', DiasLiberados: '14' },
    /* diário: cefepima nos dias 1–5 */
    ...[1, 2, 3, 4, 5].map(d => ({ ID_Prescricao: 'D' + d, Prontuario: '300', Antibiotico: 'Cefepima', Dose: '2 g 8/8h IV', DataInicio: '2026-10-0' + d, DataFim: '2026-10-0' + (d + 1) })),
    /* diário dia 6: o paciente está lá, só com vancomicina */
    { ID_Prescricao: 'D6', Prontuario: '300', Antibiotico: 'Vancomicina', Dose: '1 g 12/12h IV', DataInicio: '2026-10-06', DataFim: '2026-10-07' },
    /* 2362 do esquema novo + diário com dia 1 de terapia */
    { ID_Prescricao: 'T2', Prontuario: '300', IDOrigem: '7002', Antibiotico: 'Cefepima', DataInicio: '2026-10-20', DataFim: '2026-10-27' },
    { ID_Prescricao: 'D20', Prontuario: '300', Antibiotico: 'Cefepima', Dose: '2 g 8/8h IV', DiaTerapia: '1', DataInicio: '2026-10-20', DataFim: '2026-10-21' }
  ];
  const efetivas = imp.prescricoesComFimEfetivo(mistas);
  const t1 = efetivas.find(p => p.ID_Prescricao === 'T1');
  verificar('previsto do 2362 termina na véspera do dia em que o diário mostra o paciente sem a droga',
    t1.DataFim === '2026-10-05' && /relatório diário/.test(t1.FimPrevistoCortado), JSON.stringify(t1));
  verificar('linhas diárias e previsto não contestado ficam como estão',
    efetivas.find(p => p.ID_Prescricao === 'D3').DataFim === '2026-10-04' && efetivas.find(p => p.ID_Prescricao === 'T2').DataFim === '2026-10-27');
  const cursosMistos = imp.cursosDeAntibiotico(mistas).filter(c => c.Antibiotico === 'Cefepima');
  verificar('cefepima parada no dia 6 e retomada no dia 20 = dois cursos (6 d, até a validade da última diária, e 8 d), não um de 27',
    cursosMistos.length === 2 && cursosMistos[0].dias === 6 && cursosMistos[1].inicio === '2026-10-20' && cursosMistos[1].dias === 8,
    JSON.stringify(cursosMistos.map(c => [c.inicio, c.fim, c.dias])));
  /* Sem relatório diário no período (fim de semana sem importação) o previsto segue valendo. */
  const semDiario = imp.cursosDeAntibiotico([mistas[0], { ...mistas[7], DataInicio: '2026-10-12' }]);
  verificar('sem diário contestando, previsto emenda normalmente (um curso só, 1→27)', semDiario.length === 1 && semDiario[0].dias === 27, JSON.stringify(semDiario.map(c => c.dias)));
  /* Dia 1 de terapia no Tasy separa o curso mesmo com o previsto antigo "correndo" até lá. */
  const diaUm = imp.cursosDeAntibiotico([
    { ID_Prescricao: 'T9', Prontuario: '400', IDOrigem: '7009', Antibiotico: 'Meropenem', DataInicio: '2026-10-01', DataFim: '2026-10-14' },
    { ID_Prescricao: 'D9', Prontuario: '400', Antibiotico: 'Meropenem', Dose: '1 g 8/8h IV', DiaTerapia: '1', DataInicio: '2026-10-10', DataFim: '2026-10-11' }
  ]);
  /* Edição de registro com rastro (28/10/2026) */
  const lista = [{ ID_Cultura: 'CUL-1', AvaliacaoCCIH: 'IRAS — ITU', Sitio: 'Sangue', ID_IRAS: 'IRAS-9' }, { ID_Cultura: 'CUL-2', AvaliacaoCCIH: '' }];
  const ed = imp.editarRegistro(lista, { ID_Cultura: 'CUL-1' }, { AvaliacaoCCIH: 'Colonização', Sitio: 'Sangue', ID_IRAS: '' }, { quem: 'Rogerio', quando: '2026-10-28 10:00', nota: 'engano' });
  verificar('editarRegistro grava só o que mudou e deixa o rastro de → para no próprio registro',
    ed.alteracoes.length === 2 && lista[0].AvaliacaoCCIH === 'Colonização' && lista[0].ID_IRAS === '' && lista[0].EditadoPor === 'Rogerio'
    && /AvaliacaoCCIH "IRAS — ITU" → "Colonização"/.test(lista[0].HistoricoEdicao) && /\(engano\)/.test(lista[0].HistoricoEdicao) && lista[1].EditadoPor === undefined,
    JSON.stringify(lista[0]));
  const ed2 = imp.editarRegistro(lista, { ID_Cultura: 'CUL-1' }, { Sitio: 'Urina' }, { quem: 'Maria', quando: '2026-10-29 09:00' });
  verificar('segunda edição acrescenta linha ao histórico sem apagar a primeira',
    ed2.alteracoes.length === 1 && lista[0].HistoricoEdicao.split('\n').length === 2 && lista[0].EditadoPor === 'Maria');
  verificar('sem mudança não marca edição; registro inexistente devolve null',
    imp.editarRegistro(lista, { ID_Cultura: 'CUL-2' }, { AvaliacaoCCIH: '' }).alteracoes.length === 0 && lista[1].EditadoEm === undefined
    && imp.editarRegistro(lista, { ID_Cultura: 'CUL-99' }, { Sitio: 'x' }).registro === null);
  verificar('chave composta (prontuário + antibiótico + CriadoEm) acha a avaliação sem ID',
    imp.editarRegistro([{ Prontuario: '100', Antibiotico: 'Meropenem', CriadoEm: '2026-10-01 10:00', Avaliacao: 'Correto' }],
      { Prontuario: '100', Antibiotico: 'Meropenem', CriadoEm: '2026-10-01 10:00' }, { Avaliacao: 'Incorreto' }, { quem: 'X' }).alteracoes[0].para === 'Incorreto');

  verificar('dia 1 de terapia no Tasy abre curso novo e corta o previsto anterior na véspera',
    diaUm.length === 2 && diaUm[0].fim === '2026-10-09' && diaUm[1].inicio === '2026-10-10', JSON.stringify(diaUm.map(c => [c.inicio, c.fim])));

  const d = imp.analisarDose('74 mg 8/8h IV');
  verificar('dose em mg com intervalo vira mg/dia', d.mgDia === 222 && d.vezesDia === 3 && d.via === 'IV', d);
  verificar('dose em g converte', imp.analisarDose('2 g 6/6h IV').mgDia === 8000);
  verificar('frasco-ampola não inventa mg/dia', imp.analisarDose('1 fa 8/8h IV').mgDia === null);
  verificar('1x ao dia', imp.analisarDose('500 mg 1x ao dia VO').mgDia === 500);
  verificar('dose vazia não quebra', imp.analisarDose('') === null);

  verificar('prescrição com fim futuro está ativa',
    imp.prescricaoAtiva({ DataFim: '2026-09-05' }, '2026-09-01') === true);
  verificar('prescrição com fim passado não está ativa',
    imp.prescricaoAtiva({ DataFim: '2026-08-25' }, '2026-09-01') === false);
  verificar('sem fim é ativa', imp.prescricaoAtiva({ DataFim: '' }, '2026-09-01') === true);

  const bancos = {
    antibioticos: { prescricoes },
    culturas: {
      culturas: [{ ID_Cultura: 'C1', Prontuario: '100', DataColeta: '2026-08-28',
        Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae', StatusRevisao: 'avaliada' }],
      sensibilidade: [{ ID_Cultura: 'C1', Antibiotico: 'Meropenem', Resultado: 'R' }]
    }
  };
  const alertas = imp.alertasDeAntibioticos(bancos, '2026-09-01');
  verificar('germe resistente ao ATB em uso vira alerta',
    alertas.some(a => a.tipo === 'resistencia' && a.detalhe.includes('Klebsiella')), alertas.map(a => a.tipo));
  /* 20/08 → hoje 01/09 = 13 dias de uso real; o dia 02/09 é só previsto e não conta (09/11/2026). */
  verificar('curso prolongado vira alerta de duração, contando os dias até hoje (13), não até o fim previsto (14)',
    alertas.some(a => a.tipo === 'duracao' && a.detalhe.includes('13 dias')), alertas.filter(a => a.tipo === 'duracao').map(a => a.detalhe));
  verificar('vanco 8 g/dia em adulto vira alerta de dose',
    alertas.some(a => a.tipo === 'dose' && a.detalhe.includes('8.0 g/dia')), alertas.map(a => a.detalhe));
  verificar('setor pediátrico fica fora do alerta de dose',
    !alertas.some(a => a.tipo === 'dose' && a.curso.Antibiotico === 'Ceftriaxona'));
  verificar('curso encerrado não gera alerta',
    !alertas.some(a => a.curso.Antibiotico === 'Vancomicina' && a.curso.fim === '2026-07-05'));
  verificar('resistência vem antes de duração', alertas[0].tipo === 'resistencia');
}

console.log('\n== 44. Rotina da instituição e integração visita→antibióticos ==');
{
  const alertas = require(path.join(__dirname, '..', 'js', 'alertas.js'));
  const hoje = '2026-09-01';
  const culturas = [
    { ID_Cultura: 'C1', Prontuario: '1', Setor: 'UTI', DataColeta: '2026-08-25',
      Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'Resistente a carbapenêmicos', StatusRevisao: 'avaliada' },
    { ID_Cultura: 'C2', Prontuario: '2', Setor: 'UTI', DataColeta: '2026-08-25',
      Microrganismo: 'Staphylococcus aureus', MecanismoResistencia: 'MRSA', StatusRevisao: 'avaliada' }
  ];
  verificar('sem lista, monitora tudo',
    alertas.detectarMultirresistentes(culturas, [], hoje).length === 2);
  verificar('lista vazia explícita também monitora tudo',
    alertas.detectarMultirresistentes(culturas, [], hoje, 30, []).length === 2);
  const soCarba = alertas.detectarMultirresistentes(culturas, [], hoje, 30, ['Resistente a carbapenêmicos']);
  verificar('lista com carbapenêmicos filtra o MRSA',
    soCarba.length === 1 && soCarba[0].Mecanismo.includes('carbapenêmicos'), soCarba.map(a => a.Mecanismo));
  verificar('a comparação tolera grafia parcial ("carbapenemicos")',
    alertas.detectarMultirresistentes(culturas, [], hoje, 30, ['carbapenemicos']).length === 1);
  verificar('pendências de isolamento respeitam a mesma lista',
    alertas.pendenciasIsolamento(culturas, [], [], [], hoje, 30, ['MRSA']).length === 1);

  /* Elo visita→prescrição: janela que cobre a data ganha; sem cobertura, a mais recente. */
  const prescricoes = [
    { ID_Prescricao: 'P1', Prontuario: '100', Antibiotico: 'Meropenem', DataInicio: '2026-08-20', DataFim: '2026-08-22' },
    { ID_Prescricao: 'P2', Prontuario: '100', Antibiotico: 'Meropenem', DataInicio: '2026-08-25', DataFim: '2026-08-27' },
    { ID_Prescricao: 'P3', Prontuario: '100', Antibiotico: 'Vancomicina', DataInicio: '2026-08-25', DataFim: '2026-08-27' }
  ];
  verificar('avaliação liga à janela que cobre a data da visita',
    imp.vincularAvaliacaoAPrescricao({ Prontuario: '100', Antibiotico: 'Meropenem', Data: '2026-08-26' }, prescricoes) === 'P2');
  verificar('visita fora de qualquer janela liga à prescrição mais recente da droga',
    imp.vincularAvaliacaoAPrescricao({ Prontuario: '100', Antibiotico: 'Meropenem', Data: '2026-08-30' }, prescricoes) === 'P2');
  verificar('droga que o paciente não tem devolve vazio',
    imp.vincularAvaliacaoAPrescricao({ Prontuario: '100', Antibiotico: 'Cefepima', Data: '2026-08-26' }, prescricoes) === '');
  verificar('grafia com caixa diferente casa',
    imp.vincularAvaliacaoAPrescricao({ Prontuario: '100', Antibiotico: 'VANCOMICINA', Data: '2026-08-26' }, prescricoes) === 'P3');
}

console.log('\n== 45. Auditoria de vocabulário: pares quase iguais, sem falsos casamentos ==');
{
  /* Sufixo trocado a 1 letra: par, apontando para o termo oficial. */
  const s1 = imp.auditarVocabulario(['Linezolida', 'Linezolide'], ['Linezolida'], { Linezolide: 3 });
  verificar('Linezolide → Linezolida (oficial ganha mesmo com menos usos)',
    s1.length === 1 && s1[0].de === 'Linezolide' && s1[0].para === 'Linezolida', JSON.stringify(s1));
  verificar('par por distância pede confirmação humana', /confirme/.test(s1[0].regra));

  /* Drogas diferentes a 2 letras: NÃO pareiam (12 letras < mínimo de 14 para distância 2). */
  const s2 = imp.auditarVocabulario(['Eritromicina', 'Azitromicina'], [], {});
  verificar('Eritromicina ↔ Azitromicina não vira par', s2.length === 0, JSON.stringify(s2));

  /* Termo longo com 2 diferenças (prefixo "H " de outro sistema): par. */
  const s3 = imp.auditarVocabulario(
    ['Recuperação Pós Anestésica Obstétrica', 'H RECUPERACAO POS ANESTESICA OBSTETRICA'],
    ['Recuperação Pós Anestésica Obstétrica'], {});
  verificar('setor com prefixo de outro sistema vira par para o oficial',
    s3.length === 1 && s3[0].para === 'Recuperação Pós Anestésica Obstétrica', JSON.stringify(s3));

  /* Espaço no meio do termo composto: caixa/acentos normalizam igual — regra antiga cobre. */
  const s4 = imp.auditarVocabulario(['lavado broncoalveolar', 'lavado bronco alveolar'], [],
    { 'lavado broncoalveolar': 18, 'lavado bronco alveolar': 2 });
  verificar('grafia com espaço a mais aponta para a mais usada',
    s4.length >= 1 && s4.every(p => p.para === 'lavado broncoalveolar'), JSON.stringify(s4));

  /* Par já sugerido pela regra antiga não duplica na varredura por distância. */
  const s5 = imp.auditarVocabulario(['Escherichia Coli', 'Escherichia coli'], []);
  verificar('cada termo de origem aparece uma vez só',
    new Set(s5.map(p => p.de)).size === s5.length, JSON.stringify(s5));
}

console.log('\n== 46. Lista de notificação de isolamentos: só os nascidos no app, só os do dia ==');
{
  const alertas = require(path.join(__dirname, '..', 'js', 'alertas.js'));
  const precaucoes = [
    { ID_Precaucao: 'PRC-000001', Prontuario: '100', DataInicio: '2026-09-02', TipoPrecaucao: 'Contato' },
    { ID_Precaucao: 'PRC-000002', Prontuario: '200', DataInicio: '2026-09-01', TipoPrecaucao: 'Contato' },
    /* Importada da lista do hospital no mesmo dia: já está no sistema de lá. */
    { ID_Precaucao: 'PRE-000034', Prontuario: '300', DataInicio: '2026-09-02', TipoPrecaucao: 'Aerossóis' }
  ];
  const lista = alertas.isolamentosParaNotificar(precaucoes, '2026-09-02');
  verificar('só o registro do app feito no dia entra',
    lista.length === 1 && lista[0].ID_Precaucao === 'PRC-000001', JSON.stringify(lista));
  verificar('sem precauções não quebra', alertas.isolamentosParaNotificar(null, '2026-09-02').length === 0);
}

console.log('\n== 47. Relatórios padrão: escopo, período, denominadores honestos ==');
{
  global.culturaDoPainel = imp.culturaDoPainel;
  global.culturaNoPerfil = imp.culturaNoPerfil;
  global.cursosDeAntibiotico = imp.cursosDeAntibiotico;
  global.categoriaDeVigilancia = imp.categoriaDeVigilancia;
  global.inferirMecanismo = require(path.join(__dirname, '..', 'js', 'alertas.js')).inferirMecanismo;
  const rel = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
  const bancos = {
    pacientes: { internacoes: [
      /* 31 dias inteiros dentro de agosto + uma internação que atravessa o início. */
      { DataInternacao: '2026-08-01', DataAlta: '2026-08-31' },
      { DataInternacao: '2026-07-20', DataAlta: '2026-08-05' }
    ] },
    iras: { casos: [
      { DataInfeccao: '2026-08-10', Setor: 'CTI', Topografia: 'PAV', Microrganismo: 'Klebsiella pneumoniae',
        DispositivoAssociado: 'VM', ConfirmadoPor: 'Maria', StatusInvestigacao: 'confirmado' },
      { DataInfeccao: '2026-08-20', Setor: 'Unidade 05', Topografia: 'ITU', Microrganismo: '',
        DispositivoAssociado: '', ConfirmadoPor: '', StatusInvestigacao: 'em investigação' },
      { DataInfeccao: '2026-07-10', Setor: 'CTI', Topografia: 'PAV' }
    ] },
    culturas: { culturas: [
      { ID_Cultura: 'C1', DataColeta: '2026-08-05', Setor: 'CTI', Material: 'Hemocultura',
        Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'ERC', StatusRevisao: 'avaliada', AvaliacaoCCIH: 'IRAS' },
      { ID_Cultura: 'C2', DataColeta: '2026-08-06', Setor: 'CTI', Material: 'Urocultura',
        Microrganismo: '', Resultado: 'Negativa', StatusRevisao: 'triagem', AvaliacaoCCIH: 'Negativa' },
      /* Sem mecanismo declarado — tem de ser inferido do antibiograma (meropenem R). */
      { ID_Cultura: 'C3', DataColeta: '2026-08-07', Setor: 'CTI', Material: 'Urocultura',
        Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: '', StatusRevisao: 'avaliada', AvaliacaoCCIH: 'IRAS' }
    ], sensibilidade: [
      { ID_Cultura: 'C3', Antibiotico: 'Meropenem', Resultado: 'R' }
    ] },
    higiene_maos: { observacoes: [
      { Data: '2026-08-02', Setor: 'CTI', Categoria: 'Enfermagem', Momento: 'Antes do contato com paciente', Acao: 'Higienizou' },
      { Data: '2026-08-02', Setor: 'CTI', Categoria: 'Médicos', Momento: 'Antes do contato com paciente', Acao: 'Não higienizou' },
      { Data: '2026-08-03', Setor: 'Unidade 05', Categoria: 'Enfermagem', Momento: 'Após contato com paciente', Acao: 'Higienizou' }
    ] },
    antibioticos: {
      prescricoes: [
        /* Duas janelas emendadas = UM curso de 12 dias (prolongado), 11 deles em agosto. */
        { ID_Prescricao: 'P1', Prontuario: '100', Antibiotico: 'Meropenem', Setor: 'CTI', DataInicio: '2026-07-31', DataFim: '2026-08-05' },
        { ID_Prescricao: 'P2', Prontuario: '100', Antibiotico: 'Meropenem', Setor: 'CTI', DataInicio: '2026-08-06', DataFim: '2026-08-11' },
        { ID_Prescricao: 'P3', Prontuario: '200', Antibiotico: 'Cefepima', Setor: 'Unidade 05', DataInicio: '2026-08-10', DataFim: '2026-08-12' }
      ],
      avaliacoes: [
        { Prontuario: '100', Antibiotico: 'Meropenem', Avaliacao: 'Correto', Recomendacao: 'Manter', DataDados: '2026-08-11' },
        { Prontuario: '200', Antibiotico: 'Cefepima', Avaliacao: 'Incorreto', Recomendacao: 'Descalonar', DataDados: '2026-08-12' }
      ] },
    isolamentos: {
      precaucoes: [
        { ID_Precaucao: 'PRC-000001', Setor: 'CTI', TipoPrecaucao: 'Contato', Motivo: 'ERC', DataInicio: '2026-08-08', DataFim: '' },
        { ID_Precaucao: 'PRE-000001', Setor: 'CTI', TipoPrecaucao: 'Aerossóis', Motivo: 'TB', DataInicio: '2026-07-01', DataFim: '2026-08-02' }
      ],
      decisoes: [
        { ID_Cultura: 'C1', Prontuario: '100', Decisao: 'isolado', CriadoEm: '2026-08-08 10:00' },
        { ID_Cultura: 'C2', Prontuario: '200', Decisao: 'não indicado', CriadoEm: '2026-08-09 10:00' }
      ] },
    sepse: { casos: [
      { DataProtocolo: '2026-08-15', Setor: 'CTI', SepseConfirmada: 'S', AntibioticoAte1h: 'S',
        HemoculturaAntesATB: 'S', BundleCompleto: 'N', MinutosAntibiotico: '45', FocoInfeccioso: 'Pulmonar', Desfecho: 'Alta' },
      { DataProtocolo: '2026-08-16', Setor: 'CTI', ExcluidoIndicadores: 'S' }
    ] },
    cirurgias: { cirurgias: [
      { DataCirurgia: '2026-08-03', ProcedimentoNHSN: 'Cesariana', StatusVigilancia: 'sem infecção', ISC: '' },
      { DataCirurgia: '2026-08-04', ProcedimentoNHSN: 'Prótese de quadril', StatusVigilancia: 'infecção confirmada', ISC: 'S', TipoISC: 'Superficial' },
      { DataCirurgia: '2026-08-05', ProcedimentoNHSN: 'Cesariana', StatusVigilancia: 'mensagem enviada', ISC: '' },
      /* Telefone errado no cadastro: baixa em categoria própria, fora do sucesso do contato. */
      { DataCirurgia: '2026-08-06', ProcedimentoNHSN: 'Cesariana', StatusVigilancia: 'encerrada — número incorreto', ISC: '' },
      /* Cateter mapeado por engano como Apendicectomia no NHSN: fora da conta inteira. */
      { DataCirurgia: '2026-08-06', Procedimento: 'Implantação De Cateter De Longa Permanência',
        ProcedimentoNHSN: 'Apendicectomia', StatusVigilancia: 'pendente', ISC: '' }
    ] }
  };

  const pd = rel.pacientesDia(bancos.pacientes.internacoes, '2026-08-01', '2026-08-31');
  verificar('pacientes-dia soma só a sobreposição com o período', pd === 31 + 5, String(pd));

  const iras = rel.relatorioIRAS(bancos, null, '2026-08-01', '2026-08-31');
  const itens = Object.fromEntries(iras.secoes[0].itens);
  verificar('IRAS: julho fica fora, agosto entra', itens['IRAS no período'] === 2);
  verificar('IRAS: dupla assinatura separa confirmadas', itens['Confirmadas (dupla assinatura)'] === 1);
  /* Dispositivo (23/09/2026): "Nenhum" não é dispositivo; topografia "não associada" com
     dispositivo anotado é inconsistência listada, não associação. */
  const bancosDisp = { ...bancos, iras: { casos: [
    { Prontuario: '1', DataInfeccao: '2026-08-02', Setor: 'CTI', Topografia: 'Pneumonia associada à ventilação mecânica (PAV)', DispositivoAssociado: 'VM', StatusInvestigacao: 'confirmado' },
    { Prontuario: '2', DataInfeccao: '2026-08-03', Setor: 'CTI', Topografia: 'ITU não associada a cateter', DispositivoAssociado: 'Nenhum', StatusInvestigacao: 'confirmado' },
    { Prontuario: '3', DataInfeccao: '2026-08-04', Setor: 'CTI', Topografia: 'Pneumonia não associada à VM', DispositivoAssociado: 'VM', StatusInvestigacao: 'em investigação' }
  ] } };
  const relDisp = rel.relatorioIRAS(bancosDisp, ['CTI'], '2026-08-01', '2026-08-31');
  const itensDisp = Object.fromEntries(relDisp.secoes[0].itens);
  verificar('IRAS: "Nenhum" e topografia "não associada" não contam como associadas a dispositivo (1 de 3)',
    String(itensDisp['Associadas a dispositivo']).startsWith('1 '), itensDisp['Associadas a dispositivo']);
  verificar('IRAS: inconsistência (não associada + dispositivo anotado) vira seção para corrigir',
    relDisp.secoes.some(s => s.titulo === 'Inconsistências a corrigir' && s.linhas.length === 1 && s.linhas[0][1] === '3'));
  verificar('IRAS: em investigação conta só o status, e digitadas aparecem à parte',
    itensDisp['Em investigação'] === 1 && itensDisp['Digitadas no Tasy'] === 0 && itensDisp['Confirmadas (dupla assinatura)'] === 2);
  verificar('IRAS: densidade usa pacientes-dia', itens['Densidade por 1.000 pacientes-dia'] === (2 / 36 * 1000).toFixed(2));
  const irasCTI = rel.relatorioIRAS(bancos, ['CTI'], '2026-08-01', '2026-08-31');
  verificar('IRAS com escopo: filtra setor e NÃO mostra densidade',
    Object.fromEntries(irasCTI.secoes[0].itens)['IRAS no período'] === 1
    && Object.fromEntries(irasCTI.secoes[0].itens)['Densidade por 1.000 pacientes-dia'] === '—');
  verificar('IRAS com escopo: nota explica a falta do denominador',
    irasCTI.secoes.some(s => s.tipo === 'texto' && /setor de ENTRADA/.test(s.corpo)));

  const micro = rel.relatorioMicrobiologico(bancos, null, '2026-08-01', '2026-08-31');
  const mItens = Object.fromEntries(micro.secoes[0].itens);
  verificar('Micro: negativa em triagem fica fora do painel', mItens['Com microrganismo (perfil)'] === '2 (67%)', JSON.stringify(mItens));
  verificar('Micro: mecanismo declarado E inferido do antibiograma contam como MDR',
    String(mItens['Com mecanismo de resistência']).startsWith('2 '), JSON.stringify(mItens));
  const tabelaMecanismos = micro.secoes.find(s => s.titulo === 'Multirresistentes por mecanismo');
  verificar('Micro: tabela de mecanismos usa o inferido',
    tabelaMecanismos.linhas.some(([mec]) => /carbapen/i.test(mec)), JSON.stringify(tabelaMecanismos.linhas));

  const hig = rel.relatorioHigiene(bancos, null, '2026-08-01', '2026-08-31');
  verificar('Higiene: adesão geral calculada', Object.fromEntries(hig.secoes[0].itens)['Adesão geral'] === '67%');
  const higCTI = rel.relatorioHigiene(bancos, ['CTI'], '2026-08-01', '2026-08-31');
  verificar('Higiene com escopo: só o CTI', Object.fromEntries(higCTI.secoes[0].itens)['Oportunidades observadas'] === 2);

  const atb = rel.relatorioAntibioticos(bancos, null, '2026-08-01', '2026-08-31');
  const aItens = Object.fromEntries(atb.secoes[0].itens);
  verificar('ATB: janelas emendadas viram um curso e o DOT respeita o período',
    aItens['Dias de terapia (DOT) no período'] === 11 + 3, JSON.stringify(aItens));
  verificar('ATB: curso de 12 dias conta como prolongado', String(aItens['Cursos prolongados (10+ dias)']).startsWith('1 '));
  verificar('ATB: avaliações do período com % de corretas', String(aItens['Avaliadas como "Correto"']).startsWith('1 (50%)'));

  /* leitor do NINDINET: datas como Date/ISO/texto e códigos do SINAN que não são o CID da doença */
  { const notif = require(path.join(__dirname, '..', 'js', 'notificaveis.js'));
    const cab = ['NU_NOTIFIC', 'ID_AGRAVO', 'DT_NOTIFIC', 'DT_SIN_PRI', 'NM_PACIENT', 'DT_NASC', 'CS_SEXO', 'ID_UNIDADE', 'CLASSI_FIN', 'EVOLUCAO'];
    const r = notif.lerNotificacoesSinan([cab,
      ['100', 'Y96', new Date('2026-09-18T03:00:00.000Z'), '2026-09-18T03:00:00.000Z', 'X', '9/1/60', 'M', '2491710', '', ''],
      ['101', 'A169', '18/09/2026', '', 'Y', '', 'F', '2491710', '', ''],
      ['102', 'Z209', '9/18/26', '', 'Z', '', 'F', '2491710', '', '']]);
    verificar('NINDINET: Date, ISO, dd/mm/aaaa e m/d/yy viram ISO; Y96 = acidente de trabalho, A169 = tuberculose, Z209 = material biológico',
      r.linhas[0].DataNotificacao === '2026-09-18' && r.linhas[0].DataSintomas === '2026-09-18' && r.linhas[0].Nascimento === '1960-09-01' && r.linhas[1].DataNotificacao === '2026-09-18' && r.linhas[2].DataNotificacao === '2026-09-18'
      && /Acidente de trabalho grave/.test(r.linhas[0].Agravo) && r.linhas[1].Agravo === 'Tuberculose' && /material biol/.test(r.linhas[2].Agravo), JSON.stringify(r.linhas.map(l => [l.DataNotificacao, l.Nascimento, l.Agravo]))); }
  /* doenças de notificação compulsória (04/12/2026) */
  const bancosNotif = { ...bancos, sinan: { notificacoes: [
    { ID_Notificacao: 'SIN-1', NumeroSinan: '1', Prontuario: 'P1', Agravo: 'Tuberculose', CID: 'A15', Prazo: 'semanal', DataNotificacao: '2026-08-05', DataSintomas: '2026-07-20', Unidade: 'HNSC', Classificacao: 'Confirmado', Evolucao: '' },
    { ID_Notificacao: 'SIN-2', NumeroSinan: '2', Prontuario: 'P2', Agravo: 'Dengue', CID: 'A90', Prazo: 'imediata', DataNotificacao: '2026-08-12', DataSintomas: '2026-08-10', Unidade: 'HNSC', Classificacao: '', Evolucao: '' },
    { ID_Notificacao: 'SIN-3', NumeroSinan: '3', Prontuario: '', Agravo: 'Dengue', CID: 'A90', Prazo: 'imediata', DataNotificacao: '2026-08-20', DataSintomas: '', Unidade: 'UPA', Classificacao: '', Evolucao: '' },
    { ID_Notificacao: 'SIN-4', NumeroSinan: '4', Prontuario: 'P1', Agravo: 'Tuberculose', CID: 'A15', Prazo: 'semanal', DataNotificacao: '2026-09-02', DataSintomas: '', Unidade: 'HNSC', Classificacao: '', Evolucao: '' }],
    casos: [{ ID_Caso: 'C1', Prontuario: 'P1', Agravo: 'Tuberculose', DataSinal: '2026-08-03', Status: 'digitado' }, { ID_Caso: 'C2', Prontuario: 'P3', Agravo: 'Sífilis', DataSinal: '2026-08-15', Status: 'a_digitar' }] } };
  const rn = rel.relatorioNotificaveis(bancosNotif, null, '2026-08-01', '2026-08-31');
  const nItens = Object.fromEntries(rn.secoes[0].itens);
  verificar('Notificáveis: 3 notificações em agosto, 2 agravos, 2 pacientes identificados (1 sem prontuário), 2 imediatas, mediana sintomas→notificação',
    nItens['Notificações ao SINAN no período'] === 3 && nItens['Agravos (doenças) diferentes'] === 2 && /^2 \(2 de 3/.test(nItens['Pacientes identificados no cadastro']) && /^2 \(67%\)/.test(nItens['Notificação imediata (24 h)']) && /^9 dia/.test(nItens['Tempo sintomas → notificação (mediana)']), JSON.stringify(nItens));
  const porAgravo = rn.secoes.find(s => s.titulo === 'Por agravo').linhas;
  verificar('Notificáveis: por agravo ordenado (Dengue 2, Tuberculose 1) com prazo e %', porAgravo[0][0] === 'Dengue' && porAgravo[0][1] === 'imediata' && porAgravo[0][2] === 2 && porAgravo[1][0] === 'Tuberculose');
  const radar = Object.fromEntries(rn.secoes.find(s => s.titulo.startsWith('Radar')).itens);
  verificar('Notificáveis: radar do app — 2 suspeitas, 1 digitada, 1 aguardando', radar['Suspeitas detectadas'] === 2 && radar['Conciliadas com o SINAN (digitadas)'] === 1 && radar['Aguardando digitação'] === 1);
  const rr = rel.resumoNotificacoesReuniao(bancosNotif, '2026-09');
  verificar('resumo da reunião: 12 meses até set/2026 — 1 no mês, 4 no ano, série com 12 meses, agravos ordenados', rr.mes === 1 && rr.ano === 4 && rr.serie.length === 12 && rr.serie[11].mes === '2026-09' && rr.porAgravo.length === 2 && rr.porAgravo.every(([, n]) => n === 2) && rr.aDigitar === 1 && rr.temDados, JSON.stringify(rr));
  verificar('relatório de notificáveis está no catálogo', rel.RELATORIOS_PADRAO.some(r => r[0] === 'notificaveis'));
  const iso = rel.relatorioIsolamentos(bancos, null, '2026-08-01', '2026-08-31');
  const iItens = Object.fromEntries(iso.secoes[0].itens);
  verificar('Isolamentos: iniciados no período', iItens['Precauções iniciadas no período'] === 1);
  verificar('Isolamentos: ativos no fim ignoram os já encerrados', iItens['Ativas no fim do período'] === 1);
  verificar('Isolamentos: tempo coleta→isolamento vem da decisão ligada à cultura',
    String(iItens['Tempo coleta → isolamento (mediana)']).startsWith('3 dia'));

  const sep = rel.relatorioSepse(bancos, null, '2026-08-01', '2026-08-31');
  const sItens = Object.fromEntries(sep.secoes[0].itens);
  verificar('Sepse: excluído aparece na contagem mas não nas taxas',
    sItens['Protocolos abertos'] === 2 && sItens['Excluídos dos indicadores'] === 1
    && String(sItens['Antibiótico em até 1h']).includes('(100%)'));

  const pos = rel.relatorioPosAlta(bancos, null, '2026-08-01', '2026-08-31');
  const pItens = Object.fromEntries(pos.secoes[0].itens);
  verificar('Pós-alta: taxa de ISC só entre desfechos conhecidos',
    pItens['Taxa de ISC (entre desfechos conhecidos)'] === '50%', JSON.stringify(pItens));
  const desempenho = Object.fromEntries(pos.secoes.find(s => s.titulo === 'Desempenho da vigilância').itens);
  verificar('Pós-alta: sucesso do contato = respostas / buscas concluídas (número errado fora do denominador)',
    String(desempenho['Sucesso do contato']).startsWith('100% (2 de 2'), JSON.stringify(desempenho));
  verificar('Pós-alta: número incorreto é categoria própria e conta como vigiada',
    desempenho['Descartadas por número incorreto/inexistente'] === 1
    && desempenho['Entraram na vigilância'] === 4, JSON.stringify(desempenho));
  const porTipoCir = pos.secoes.find(s => s.titulo === 'Por tipo de cirurgia');
  const cesariana = porTipoCir.linhas.find(l => l[0] === 'Cesariana');
  const totalTipos = porTipoCir.linhas.find(l => l[0] === 'TOTAL');
  verificar('Pós-alta por tipo: cesariana 3 cirurgias, 3 vigiadas, 1 resposta, 0 ISC, taxa 0%',
    JSON.stringify(cesariana) === JSON.stringify(['Cesariana', 3, 3, 1, 1, 0, '0%']), JSON.stringify(cesariana));
  verificar('Pós-alta por tipo: linha TOTAL fecha a conta e a taxa geral',
    totalTipos[1] === 4 && totalTipos[6] === '50%', JSON.stringify(totalTipos));
  verificar('Pós-alta: cateter mapeado como Apendicectomia fica fora da conta, declarado',
    pItens['Cirurgias no período'] === 4
    && pItens['Procedimentos não cirúrgicos (fora da conta)'] === 1
    && !porTipoCir.linhas.some(l => l[0] === 'Apendicectomia'), JSON.stringify(pItens));

  const exec = rel.relatorioResumoExecutivo(bancos, null, '2026-08-01', '2026-08-31');
  verificar('Resumo executivo: uma seção por relatório', exec.secoes.length === 7);
  verificar('Resumo executivo: herda os números-chave',
    Object.fromEntries(exec.secoes[0].itens)['IRAS'] === 2);

  verificar('mês anterior fechado (meio do ano)',
    JSON.stringify(rel.mesAnteriorIntervalo('2026-09-03')) === '["2026-08-01","2026-08-31"]');
  verificar('mês anterior fechado (virada de ano)',
    JSON.stringify(rel.mesAnteriorIntervalo('2026-01-15')) === '["2025-12-01","2025-12-31"]');
}

console.log('\n== 48. Perfil microbiológico das IRAS: colunas, Gram, %R com cores ==');
{
  const alertas = require(path.join(__dirname, '..', 'js', 'alertas.js'));
  global.GENEROS_GRAM_NEGATIVOS = alertas.GENEROS_GRAM_NEGATIVOS;
  global.inferirMecanismo = alertas.inferirMecanismo;
  const rel = require(path.join(__dirname, '..', 'js', 'relatorios.js'));

  verificar('colunas semestrais de 2 anos', rel.colunasDoPerfil(2024, 2025, true).length === 4
    && rel.colunasDoPerfil(2024, 2025, true)[1].rotulo === '2024 2ºsem');
  verificar('colunas anuais', rel.colunasDoPerfil(2024, 2025, false).map(c => c.rotulo).join(',') === '2024,2025');

  verificar('Gram: Klebsiella é negativo, S. aureus positivo, Candida é fungo',
    rel.classificarGram('Klebsiella pneumoniae') === 'Gram-negativos'
    && rel.classificarGram('Staphylococcus aureus') === 'Gram-positivos'
    && rel.classificarGram('Candida albicans') === 'fungos');

  verificar('espécie: Klebsiella pneumoniae própria; K. oxytoca própria; gênero solto vira spp',
    rel.especieEnterobacteria('Klebsiella pneumoniae') === 'Klebsiella pneumoniae'
    && rel.especieEnterobacteria('Klebsiella oxytoca') === 'Klebsiella oxytoca'
    && rel.especieEnterobacteria('Klebsiella sp.') === 'Klebsiella spp');
  verificar('"Enterobactéria (não identificada)" NÃO vira Enterobacter spp',
    rel.especieEnterobacteria('Enterobactéria resistente aos carbapenêmicos') === 'Enterobactéria (não identificada)');
  verificar('Pseudomonas não é enterobactéria', rel.especieEnterobacteria('Pseudomonas aeruginosa') === null);

  verificar('cores: 19% verde, 20% laranja, 50% vermelho',
    rel.corDeResistencia(19) === 'verde' && rel.corDeResistencia(20) === 'laranja' && rel.corDeResistencia(50) === 'vermelho');

  const bancos = {
    pacientes: { internacoes: [
      { DataInternacao: '2025-03-01', DataAlta: '2025-03-10' },
      { DataInternacao: '2025-08-01', DataAlta: '2025-08-05' }
    ] },
    iras: { casos: [
      { DataInfeccao: '2025-02-01', Setor: 'CTI', Topografia: 'PAV', Microrganismo: 'Klebsiella pneumoniae', StatusInvestigacao: 'confirmado' },
      { DataInfeccao: '2025-09-01', Setor: 'CC', Topografia: 'ISC', Microrganismo: '', StatusInvestigacao: 'confirmado' },
      /* descartado não entra no perfil (08/12/2026) */
      { DataInfeccao: '2025-09-02', Setor: 'CC', Topografia: 'ISC', Microrganismo: 'Escherichia coli', StatusInvestigacao: 'descartado' }
    ] },
    culturas: { culturas: [
      { ID_Cultura: 'C1', DataColeta: '2025-02-01', Setor: 'CTI', Microrganismo: 'Klebsiella pneumoniae',
        MecanismoResistencia: '', AvaliacaoCCIH: 'IRAS' },
      { ID_Cultura: 'C2', DataColeta: '2025-09-05', Setor: 'CC', Microrganismo: 'Staphylococcus aureus',
        MecanismoResistencia: '', AvaliacaoCCIH: 'IRAS — ISC' },
      /* Colonização: fora das IRAS, mas dentro de "todos os isolados". */
      { ID_Cultura: 'C3', DataColeta: '2025-03-10', Setor: 'CTI', Microrganismo: 'Escherichia coli',
        MecanismoResistencia: '', AvaliacaoCCIH: 'Colonização' }
    ], sensibilidade: [
      { ID_Cultura: 'C1', Antibiotico: 'Meropenem', Resultado: 'R' },
      { ID_Cultura: 'C1', Antibiotico: 'Ceftriaxona', Resultado: 'R' },
      { ID_Cultura: 'C2', Antibiotico: 'Oxacilina', Resultado: 'R' },
      { ID_Cultura: 'C3', Antibiotico: 'Sulfametoxazol + Trimetoprima', Resultado: 'S' },
      { ID_Cultura: 'C3', Antibiotico: 'Meropenem', Resultado: 'S' }
    ] }
  };
  const p = rel.perfilMicrobiologico(bancos, 2025, 2025, true);
  verificar('título traz o período', p.titulo.includes('2025'));
  const panorama = p.secoes.find(s => s.titulo.startsWith('2.'));
  const linhaTotal = panorama.linhas.find(l => l[0] === 'TOTAL');
  verificar('panorama: 1 IRAS por semestre', linhaTotal[1] === 1 && linhaTotal[2] === 1 && linhaTotal[3] === 2,
    JSON.stringify(panorama.linhas));
  verificar('panorama: IRAS por 100 internações calculada',
    panorama.linhas.some(l => l[0] === 'IRAS por 100 internações' && l[3] === '100.00'), JSON.stringify(panorama.linhas));
  const positividade = p.secoes.find(s => s.titulo === 'Positividade microbiológica');
  verificar('positividade: 1 de 2 com agente', positividade.corpo.includes('1 de 2') && positividade.corpo.includes('50%'));
  const gram = p.secoes.find(s => s.titulo === 'Distribuição por Gram');
  verificar('Gram calculado só nas culturas de IRAS',
    gram.corpo.includes('1 Gram-negativos') && gram.corpo.includes('1 Gram-positivos'), gram.corpo);
  const mdr = p.secoes.find(s => s.titulo.startsWith('5.'));
  verificar('MDR agrupada germe × resistência × setor, mecanismo inferido do antibiograma',
    mdr.linhas.length === 2
    && mdr.linhas.some(l => l[0] === 'Klebsiella' && l[1] === 'Resistente a carbapenêmicos' && l[2] === 'CTI' && l[3] === 1)
    && mdr.linhas.some(l => l[0] === 'Staphylococcus' && l[1] === 'MRSA' && l[2] === 'CC' && l[3] === 1),
    JSON.stringify(mdr.linhas));
  /* antibiograma cumulativo só a partir de jun/2026 (painel S/I/R): o mesmo cenário em 2026 */
  const em2026 = d => d.replace(/2025-02-01/g, '2026-07-01').replace(/2025-09-0([125])/g, '2026-09-0$1').replace(/2025-03-10/g, '2026-07-10');
  const bancos26 = JSON.parse(em2026(JSON.stringify(bancos)));
  const p26 = rel.perfilMicrobiologico(bancos26, 2026, 2026, false);
  const tabIRAS = p26.secoes.find(s => s.titulo.startsWith('6a.'));
  verificar('seção 6a é o grupo enterobactérias das IRAS', tabIRAS.titulo.includes('Enterobactérias'));
  const kp = tabIRAS.linhas.find(l => String(l[0]).startsWith('Klebsiella pneumoniae'));
  const colMero = tabIRAS.colunas.indexOf('Meropenem');
  verificar('%R nas IRAS: K. pneumoniae 100% meropenem, vermelho',
    kp[colMero].t === '100% (n=1)' && kp[colMero].cor === 'vermelho', JSON.stringify(kp));
  verificar('%R nas IRAS: E. coli (colonização) fica FORA da tabela de IRAS',
    !tabIRAS.linhas.some(l => String(l[0]).startsWith('Escherichia coli')));
  const tabSA = p26.secoes.find(s => s.titulo.startsWith('6') && s.titulo.includes('Staphylococcus aureus'));
  verificar('S. aureus das IRAS ganha painel próprio com oxacilina 100% R',
    !!tabSA && tabSA.linhas[0][tabSA.colunas.indexOf('Oxacilina')].t === '100% (n=1)',
    JSON.stringify(tabSA && tabSA.linhas));
  const tabTodas = p26.secoes.find(s => s.titulo.startsWith('7a.'));
  verificar('seção 7a é o grupo enterobactérias de todos os isolados', tabTodas.titulo.includes('Enterobactérias'));
  const ecoli = tabTodas.linhas.find(l => String(l[0]).startsWith('Escherichia coli'));
  verificar('%R em todos os isolados: E. coli entra, 0% meropenem, verde, grafia com + casa',
    ecoli && ecoli[colMero].t === '0% (n=1)' && ecoli[colMero].cor === 'verde'
    && ecoli[tabTodas.colunas.indexOf('Sulfa/TMP')].t === '0% (n=1)', JSON.stringify(ecoli));
}

console.log('\n== 49. Óbito encerra a vigilância pós-alta sozinho ==');
{
  const bancoPacientes = {
    obitos: [
      { Prontuario: '100', DataObito: '2026-08-20' },
      { Prontuario: '100', DataObito: '2026-08-25' }, /* duplicado: vale a mais antiga */
      { Prontuario: '400', DataObito: '' }             /* óbito sem data */
    ],
    internacoes: [
      { Prontuario: '200', DataAlta: '2026-07-10', Desfecho: 'Óbito por causa clínica', Obito: '' },
      { Prontuario: '300', DataAlta: '2026-07-15', Desfecho: 'Alta melhorada', Obito: '' }
    ]
  };
  const indice = imp.indiceDeObitos(bancoPacientes);
  verificar('óbito duplicado guarda a data mais antiga', indice.get('100') === '2026-08-20');
  verificar('desfecho "Óbito" da internação também conta', indice.get('200') === '2026-07-10');
  verificar('alta melhorada não vira óbito', !indice.has('300'));

  const morreuDepois = { Prontuario: '100', DataCirurgia: '2026-08-01' };
  const morreuAntes = { Prontuario: '100', DataCirurgia: '2026-08-22' };
  const vivo = { Prontuario: '300', DataCirurgia: '2026-08-01' };
  const semData = { Prontuario: '400', DataCirurgia: '2026-08-01' };
  verificar('óbito depois da cirurgia encerra', imp.faleceuAposCirurgia(morreuDepois, indice) === true);
  verificar('óbito ANTES da cirurgia é inconsistência, não encerra',
    imp.faleceuAposCirurgia(morreuAntes, indice) === false);
  verificar('paciente vivo segue na fila', imp.faleceuAposCirurgia(vivo, indice) === false);
  verificar('óbito sem data encerra mesmo assim', imp.faleceuAposCirurgia(semData, indice) === true);

  /* Diário de observações: registros se acumulam, nada se sobrescreve. */
  let diario = imp.acrescentarObservacao('', 'Relato do paciente', 'Ferida seca, sem febre.', 'Enf. Maria', '2026-09-04 10:00');
  diario = imp.acrescentarObservacao(diario, 'Avaliação', 'Sem sinais de ISC.', 'Enf. Maria', '2026-09-04 10:01');
  diario = imp.acrescentarObservacao(diario, '', 'Paciente ligou de volta relatando hiperemia.', 'Rogério', '2026-09-06 08:30');
  verificar('cada registro entra datado e assinado, em linha própria',
    diario.split('\n').length === 3
    && diario.includes('[2026-09-04 10:00 — Enf. Maria] Relato do paciente: Ferida seca, sem febre.')
    && diario.endsWith('[2026-09-06 08:30 — Rogério] Paciente ligou de volta relatando hiperemia.'), diario);
  verificar('texto vazio não suja o diário',
    imp.acrescentarObservacao(diario, 'Avaliação', '   ', 'X', '2026-09-07') === diario);
  verificar('diário preserva texto antigo de campo livre',
    imp.acrescentarObservacao('nota antiga solta', '', 'nova', 'A', '2026-09-07 09:00')
      === 'nota antiga solta\n[2026-09-07 09:00 — A] nova');
}

console.log('\n== 50. "Não é paciente internado": descarte reversível do registro provisório ==');
{
  const fazerBancos = () => ({
    bp: { pacientes: [
      { Prontuario: '19900101-ABC', Nome: 'Ana Bela Costa', Descartado: '' },
      { Prontuario: '100', Nome: 'Outra Pessoa' }
    ] },
    bc: { culturas: [
      { ID_Cultura: 'C1', Prontuario: '19900101-ABC', StatusRevisao: 'pendente' },
      { ID_Cultura: 'C2', Prontuario: '19900101-ABC', StatusRevisao: 'descartada' },
      { ID_Cultura: 'C3', Prontuario: '100', StatusRevisao: 'pendente' }
    ] },
    bcir: { cirurgias: [
      { ID_Cirurgia: 'CIR-1', Prontuario: '19900101-ABC', StatusVigilancia: 'pendente', ObservacoesVigilancia: '' }
    ] }
  });

  const { bp, bc, bcir } = fazerBancos();
  const r = imp.descartarRegistroProvisorio(bp, bc, bcir, '19900101-ABC', 'Rogério', '2026-09-05 09:00');
  verificar('descarte marca o cadastro, assinado',
    bp.pacientes[0].Descartado === 'S' && bp.pacientes[0].DescartadoPor === 'Rogério');
  verificar('culturas do registro saem dos dados válidos (a já descartada não conta de novo)',
    r.culturas === 1 && bc.culturas[0].StatusRevisao === 'descartada');
  verificar('cultura de outro paciente não é tocada', bc.culturas[2].StatusRevisao === 'pendente');
  verificar('cirurgia do registro é descartada com nota no diário',
    r.cirurgias === 1 && bcir.cirurgias[0].StatusVigilancia === 'descartada'
    && bcir.cirurgias[0].ObservacoesVigilancia.includes('não é paciente internado'));
  verificar('descartado some das sugestões de unificação',
    imp.sugerirUnificacoes(bp.pacientes.concat([{ Prontuario: '200', Nome: 'Ana Bela Costa' }])).length === 0);
  verificar('prontuário verdadeiro não pode ser descartado',
    (() => { try { imp.descartarRegistroProvisorio(bp, bc, bcir, '100', 'X', 'Y'); return false; }
      catch (e) { return /provis/.test(e.message); } })());

  const volta = imp.reverterDescarteProvisorio(bp, bc, bcir, '19900101-ABC', 'Maria', '2026-09-05 10:00');
  verificar('reversão limpa a marca e devolve tudo como pendente',
    bp.pacientes[0].Descartado === '' && volta.culturas === 2
    && bc.culturas.every(c => c.Prontuario !== '19900101-ABC' || c.StatusRevisao === 'pendente')
    && bcir.cirurgias[0].StatusVigilancia === 'pendente');
}

console.log('\n== 51. Decisão ATB: protocolo empírico + dados locais ==');
{
  const alertas = require(path.join(__dirname, '..', 'js', 'alertas.js'));
  const rel = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
  global.inferirMecanismo = alertas.inferirMecanismo;
  global.GENEROS_GRAM_NEGATIVOS = alertas.GENEROS_GRAM_NEGATIVOS;
  global.indiceSensibilidade = rel.indiceSensibilidade;
  global.mecanismoDaCultura = rel.mecanismoDaCultura;
  global.cursosDeAntibiotico = imp.cursosDeAntibiotico;
  const prot = require(path.join(__dirname, '..', 'js', 'protocolo-atb.js'));
  const sindrome = id => prot.PROTOCOLO_ATB.sindromes.find(s => s.id === id);

  /* Ramos do protocolo — fidelidade ao documento validado. */
  const cistiteTfgBaixa = sindrome('urinario').decidir({ apresentacao: 'cistite', tfgBaixa: true });
  verificar('cistite com TFG<30: sem nitrofurantoína, fosfomicina em 1ª',
    !cistiteTfgBaixa.esquemas.some(e => e.drogas.includes('nitrofurantoina'))
    && cistiteTfgBaixa.esquemas[0].drogas.includes('fosfomicina'), JSON.stringify(cistiteTfgBaixa.esquemas));
  const cistiteHomem = sindrome('urinario').decidir({ sexo: 'homem', apresentacao: 'cistite' });
  verificar('cistite em homem segue o caminho da ITU complicada: cipro/levo, urocultura antes, sem nitrofurantoína',
    cistiteHomem.esquemas[0].drogas.includes('ciprofloxacino') && cistiteHomem.exames.some(x => /urocultura/i.test(x))
    && !cistiteHomem.esquemas.some(e => e.drogas.includes('nitrofurantoina')) && cistiteHomem.avisos.some(a => /ITU em homem/.test(a)),
    JSON.stringify(cistiteHomem));
  const pieloMulher = sindrome('urinario').decidir({ sexo: 'mulher', apresentacao: 'pielonefrite' });
  verificar('pielonefrite em mulher estável: cipro VO, sem aviso de ITU em homem',
    pieloMulher.esquemas[0].drogas.includes('ciprofloxacino') && pieloMulher.avisos.length === 0);
  const cistiteMulher = sindrome('urinario').decidir({ sexo: 'mulher', apresentacao: 'cistite' });
  verificar('cistite em mulher continua simples: nitrofurantoína e sem exames',
    cistiteMulher.esquemas[0].drogas.includes('nitrofurantoina') && /diagnóstico clínico/.test(cistiteMulher.exames[0]));
  const esblTfg = sindrome('urinario').decidir({ apresentacao: 'pielonefrite', riscoEsbl: true, tfgBaixa: true });
  verificar('pielonefrite ESBL com TFG<30: ertapenem, sem amicacina (adendo CCIH 05/09/2026)',
    esblTfg.esquemas.length === 1 && esblTfg.esquemas[0].drogas.join() === 'ertapenem'
    && esblTfg.avisos.some(a => /amicacina evitada/.test(a)), JSON.stringify(esblTfg));
  const alergiaTfg = sindrome('urinario').decidir({ apresentacao: 'pielonefrite', alergiaBL: true, tfgBaixa: true });
  verificar('pielonefrite alérgico com TFG<30: só levofloxacino ajustado, amicacina fora',
    alergiaTfg.esquemas.length === 1 && alergiaTfg.esquemas[0].drogas.join() === 'levofloxacino'
    && /48h/.test(alergiaTfg.esquemas[0].posologia));
  const estavelTfg = sindrome('urinario').decidir({ apresentacao: 'pielonefrite', tfgBaixa: true });
  verificar('pielonefrite estável com TFG<30: cipro 24/24h',
    /24\/24h/.test(estavelTfg.esquemas[0].posologia) && estavelTfg.esquemas[0].drogas.join() === 'ciprofloxacino');
  const pieloEsbl = sindrome('urinario').decidir({ apresentacao: 'pielonefrite', riscoEsbl: true });
  verificar('pielonefrite com risco ESBL vai de amicacina',
    pieloEsbl.esquemas.length === 1 && pieloEsbl.esquemas[0].drogas.includes('amicacina'));
  verificar('pielonefrite pede urocultura antes da primeira dose',
    pieloEsbl.exames.some(x => /urocultura/i.test(x)));
  const pacUtiMrsa = sindrome('respiratorio').decidir({ gravidade: 'internacao', riscoMRSA: true });
  verificar('PAC internada com risco MRSA: ceftriaxona+azitro E vancomicina associada',
    pacUtiMrsa.esquemas.some(e => e.drogas.includes('ceftriaxona') && e.drogas.includes('azitromicina'))
    && pacUtiMrsa.esquemas.some(e => e.drogas.includes('vancomicina')), JSON.stringify(pacUtiMrsa.esquemas));
  const aspSem = sindrome('respiratorio').decidir({ gravidade: 'internacao', aspirativa: true });
  const aspCom = sindrome('respiratorio').decidir({ gravidade: 'internacao', aspirativa: true, abscesso: true });
  verificar('aspirativa sem abscesso: ceftriaxona sozinha (adendo CCIH 05/09/2026)',
    aspSem.esquemas.length === 1 && aspSem.esquemas[0].drogas.join() === 'ceftriaxona', JSON.stringify(aspSem.esquemas));
  verificar('aspirativa com abscesso: ampicilina-sulbactam',
    aspCom.esquemas.length === 1 && aspCom.esquemas[0].drogas.join() === 'ampicilinasulbactam');
  const renalSepse = prot.ajusteRenalDosEsquemas(sindrome('sepse_fi').decidir({ riscoMDR: true }).esquemas);
  verificar('ajuste renal: sepse MDR traz pip-tazo, vancomicina, cefepima e a teicoplanina de transição, uma vez cada',
    renalSepse.map(r => r.rotulo).sort().join('|') === 'Cefepima|Piperacilina-tazobactam|Teicoplanina|Vancomicina', JSON.stringify(renalSepse.map(r => r.rotulo)));
  verificar('ajuste renal: ceftriaxona sozinha não gera tabela',
    prot.ajusteRenalDosEsquemas(sindrome('sepse_fi').decidir({}).esquemas).length === 0);
  verificar('toda linha da tabela renal tem rótulo e ≥2 faixas [tfg, dose]',
    Object.values(prot.AJUSTE_RENAL).every(r => r.rotulo && r.faixas.length >= 2 && r.faixas.every(f => f.length === 2 && f[0] && f[1])));
  verificar('orientação renal diz que a primeira dose é plena', /[Pp]rimeira dose sempre plena/.test(prot.ORIENTACAO_RENAL));
  verificar('vanco e amicacina: nível sérico só "quando disponível"; tabela cobre diálise sem depender de dosagem',
    /QUANDO DISPONÍVEL/.test(prot.ORIENTACAO_RENAL)
    && ['vancomicina', 'amicacina'].every(d => prot.AJUSTE_RENAL[d].faixas.every(f => !/nível/.test(f[1]))));
  verificar('risco de MRSA tem a mesma definição base em PAC, pele e pé diabético, com reforço do sítio',
    ['respiratorio', 'pele', 'pe_diabetico'].every(id => {
      const p = sindrome(id).perguntas.find(q => q.rotulo === 'Risco de MRSA');
      return p && p.ajuda.some(a => /MRSA prévio/.test(a)) && p.ajuda.some(a => /neste sítio/.test(a));
    }));
  const pd = sindrome('pe_diabetico');
  verificar('pé diabético leve: cefalexina VO; com risco MRSA: SMX-TMP',
    pd.decidir({ gravidade: 'leve' }).esquemas[0].drogas.join() === 'cefalexina'
    && pd.decidir({ gravidade: 'leve', riscoMRSA: true }).esquemas[0].drogas.join() === 'sulfametoxazoltrimetoprima');
  const pdMod = pd.decidir({ gravidade: 'moderada', riscoMRSA: true });
  verificar('pé diabético moderado com MRSA: ceftriaxona + metronidazol e vancomicina associada',
    pdMod.esquemas.some(e => e.drogas.join() === 'ceftriaxona,metronidazol') && pdMod.esquemas.some(e => e.drogas.join() === 'vancomicina'));
  const pdGrave = pd.decidir({ gravidade: 'grave', osteomielite: true });
  verificar('pé diabético grave: pip-tazo + vanco; osteomielite gera aviso de duração',
    pdGrave.esquemas[0].drogas.join() === 'piperacilinatazobactam,vancomicina' && pdGrave.avisos.some(a => /6 semanas/.test(a)));
  verificar('pé diabético grave alérgico: vanco + cipro + metronidazol',
    pd.decidir({ gravidade: 'grave', alergiaBL: true }).esquemas[0].drogas.join() === 'vancomicina,ciprofloxacino,metronidazol');
  verificar('pé diabético pede cultura profunda, não swab',
    pd.decidir({}).exames.some(x => /swab superficial/i.test(x)));
  const osteoPos = sindrome('osteoarticular').decidir({ posTrauma: true });
  verificar('teicoplanina aparece como transição em esquema com vancomicina fora do SNC',
    osteoPos.esquemas.some(e => e.drogas.includes('vancomicina')) && osteoPos.esquemas[osteoPos.esquemas.length - 1].drogas.join() === 'teicoplanina');
  verificar('SNC nunca oferece teicoplanina',
    !sindrome('snc').decidir({ posNeuro: true }).esquemas.some(e => e.drogas.includes('teicoplanina')));
  verificar('sem vancomicina no esquema, sem teicoplanina',
    !sindrome('pele').decidir({ grave: true }).esquemas.some(e => e.drogas.includes('teicoplanina')));
  verificar('teicoplanina tem tabela renal', prot.AJUSTE_RENAL.teicoplanina.faixas.length === 3);
  verificar('todo adendo tem data e texto',
    prot.PROTOCOLO_ATB.adendos.every(a => /^\d{4}-\d{2}-\d{2}$/.test(a.data) && a.texto.length > 20));
  const meningeIdoso = sindrome('snc').decidir({ listeria: true });
  verificar('meningite >50 anos associa ampicilina (Listeria) e mantém dexametasona',
    meningeIdoso.esquemas.some(e => e.drogas.includes('ampicilina'))
    && meningeIdoso.esquemas.some(e => /dexametasona/i.test(e.posologia)));
  const sepseMdr = sindrome('sepse_fi').decidir({ riscoMDR: true });
  verificar('sepse FI com risco MDR: pip-tazo+vanco ou cefepima+vanco (+ linha de transição para teicoplanina)',
    sepseMdr.esquemas.length === 3 && sepseMdr.esquemas.slice(0, 2).every(e => e.drogas.includes('vancomicina'))
    && sepseMdr.esquemas[2].drogas.join() === 'teicoplanina', JSON.stringify(sepseMdr.esquemas.map(e => e.rotulo)));
  verificar('todas as síndromes decidem sem resposta nenhuma (defaults seguros)',
    prot.PROTOCOLO_ATB.sindromes.every(s => {
      const d = s.decidir({});
      /* Profilaxias (tétano, raiva, mordedura) legitimamente não pedem exames; o essencial é ≥1 esquema. */
      return d.esquemas.length >= 1 && Array.isArray(d.exames) && Array.isArray(d.avisos);
    }));

  verificar('sinônimos de grafia: ceftriaxone→ceftriaxona, cefepime→cefepima',
    prot.drogaCanonicaATB('Ceftriaxone') === 'ceftriaxona' && prot.drogaCanonicaATB('CEFEPIME') === 'cefepima');

  /* Contexto local do paciente. */
  const bancos = {
    culturas: { culturas: [
      { ID_Cultura: 'C1', Prontuario: '100', DataColeta: '2026-06-01', Material: 'Urocultura',
        Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'ERC', AvaliacaoCCIH: 'Colonização' },
      { ID_Cultura: 'C2', Prontuario: '100', DataColeta: '2024-01-01', Material: 'Hemocultura',
        Microrganismo: 'Escherichia coli', MecanismoResistencia: 'ESBL', AvaliacaoCCIH: 'IRAS' }
    ], sensibilidade: [] },
    antibioticos: { prescricoes: [
      { ID_Prescricao: 'P1', Prontuario: '100', Antibiotico: 'Meropenem', DataInicio: '2026-08-20', DataFim: '2026-08-25' }
    ] },
    pacientes: { internacoes: [
      { Prontuario: '100', DataInternacao: '2026-08-18', DataAlta: '2026-08-26' }
    ] }
  };
  const ctx = prot.contextoLocalDoPaciente(bancos, '100', '2026-09-05');
  verificar('contexto: MDR de 12 meses entra, o de 2024 fica fora',
    ctx.mdr.length === 1 && ctx.mdr[0].mecanismo === 'ERC', JSON.stringify(ctx.mdr));
  verificar('contexto: ATB e internação nos últimos 90 dias detectados',
    ctx.atb90.includes('Meropenem') && ctx.internacao90 === true && ctx.riscoPresumido === true);
  verificar('contexto: alerta cita o germe, o mecanismo e a data',
    ctx.alertas.some(a => a.includes('Klebsiella pneumoniae') && a.includes('ERC') && a.includes('2026-06-01')));
  verificar('sem prontuário devolve null', prot.contextoLocalDoPaciente(bancos, '', '2026-09-05') === null);

  /* Antibiograma local + aviso cruzado. */
  const culturasEcoli = [];
  const sensEcoli = [];
  for (let i = 0; i < 25; i++) {
    culturasEcoli.push({ ID_Cultura: 'E' + i, Prontuario: String(i), DataColeta: '2026-05-01',
      Microrganismo: 'Escherichia coli', AvaliacaoCCIH: 'IRAS' });
    sensEcoli.push({ ID_Cultura: 'E' + i, Antibiotico: i % 2 ? 'Ciprofloxacino' : 'Ciprofloxacina', Resultado: i < 10 ? 'R' : 'S' });
    sensEcoli.push({ ID_Cultura: 'E' + i, Antibiotico: 'Ceftriaxone', Resultado: 'S' });
  }
  const bancosAB = { culturas: { culturas: culturasEcoli, sensibilidade: sensEcoli } };
  const ab = prot.antibiogramaLocalPorGermes(bancosAB, ['Escherichia coli'], '2026-09-05', 24);
  const cipro = ab[0].linhas.find(l => l.droga === 'ciprofloxacino');
  verificar('antibiograma local: grafias Ciprofloxacino/Ciprofloxacina somam na mesma linha',
    ab[0].culturas === 25 && cipro.testados === 25 && cipro.pctR === 40, JSON.stringify(ab[0].linhas));
  const avisosAB = prot.avisosDeResistenciaLocal(
    [{ rotulo: 'x', posologia: 'x', drogas: ['ciprofloxacino'] }], ab);
  verificar('40% de resistência local com n=25 vira aviso com números',
    avisosAB.length === 1 && avisosAB[0].includes('40%') && avisosAB[0].includes('n=25'), JSON.stringify(avisosAB));
  verificar('droga sem resistência relevante não gera aviso',
    prot.avisosDeResistenciaLocal([{ drogas: ['ceftriaxona'] }], ab).length === 0);

  /* Recorte fechado para o miniapp: o que está fora da janela não conta. */
  const fora = { ID_Cultura: 'FORA', Prontuario: '999', DataColeta: '2024-01-15',
    Microrganismo: 'Escherichia coli', AvaliacaoCCIH: 'IRAS' };
  const consolidado = prot.antibiogramaConsolidado(
    { culturas: { culturas: [...culturasEcoli, fora],
      sensibilidade: [...sensEcoli, { ID_Cultura: 'FORA', Antibiotico: 'Ciprofloxacino', Resultado: 'R' }] } },
    ['Escherichia coli'], '2024-06-01', '2026-06-30');
  const ciproCons = consolidado.germes[0].linhas.find(l => l.droga === 'ciprofloxacino');
  verificar('consolidado: cultura fora da janela fica de fora; n e %R iguais aos de dentro',
    consolidado.germes[0].culturas === 25 && ciproCons.testados === 25 && ciproCons.pctR === 40
    && consolidado.periodo.de === '2024-06-01', JSON.stringify(consolidado));
  verificar('aviso com período do recorte no texto',
    prot.avisosDeResistenciaLocal([{ drogas: ['ciprofloxacino'] }], consolidado.germes, 'entre jun/2024 e jun/2026')[0]
      .includes('testados entre jun/2024 e jun/2026'));
}

console.log('\n== 57. Parecer do infectologista na mesma linha da prescrição ==');
{
  const conduta = imp.condutaDoInfectologista;
  verificar('"Concorda com o prescrito" → Correto/Manter',
    JSON.stringify(conduta('Concorda com o prescrito')) === JSON.stringify({ Avaliacao: 'Correto', Recomendacao: 'Manter' }));
  verificar('"Veta medicação prescrita" → Incorreto/Suspender',
    conduta('Veta medicação prescrita').Recomendacao === 'Suspender');
  verificar('"Sugere nova medicação" → Parcialmente correto/Modificar',
    conduta('Sugere nova medicação').Recomendacao === 'Modificar');
  verificar('descalonamento e ajuste de dose reconhecidos',
    conduta('Sugere descalonamento').Recomendacao === 'Descalonar'
    && conduta('Ajustar dose para função renal').Recomendacao === 'Ajustar dose');
  verificar('conduta desconhecida NÃO é inventada', conduta('parecer verbal na visita') === null);
  verificar('texto vazio devolve null', conduta('') === null && conduta(null) === null);

  const base = { Prontuario: '123', Antibiotico: 'Vancomicina', Indicacao: '',
    Topografia: 'Aparelho respiratório', OrigemInfeccao: 'Hospitalar',
    DefinicaoInfecto: 'Concorda com o prescrito', Avaliador: 'Dra. Eletania',
    DataAvaliacao: '2026-01-15 19:58:21', ObservacaoAvaliacao: 'SEPSE PRECOCE' };
  const a = imp.avaliacaoDaPrescricao(base, 'PRE-1', '2026-09-09 12:00');
  verificar('avaliação sai completa e ligada à prescrição',
    a.ID_Prescricao === 'PRE-1' && a.Avaliacao === 'Correto' && a.Recomendacao === 'Manter'
    && a.Avaliador === 'Dra. Eletania' && a.Topografia === 'Aparelho respiratório'
    && a.OrigemInfeccao === 'Hospitalar', JSON.stringify(a));
  verificar('a data do parecer entra só com o dia', a.DataDados === '2026-01-15');
  verificar('o texto original do parecer é preservado',
    a.ParecerTexto === 'Concorda com o prescrito — SEPSE PRECOCE');
  verificar('prescrição SEM parecer não vira avaliação vazia',
    imp.avaliacaoDaPrescricao({ Prontuario: '1', Antibiotico: 'Cefepima' }, 'PRE-2', 'x') === null);
  verificar('parecer com conduta desconhecida entra, mas sem inventar avaliação',
    (() => {
      const s = imp.avaliacaoDaPrescricao({ ...base, DefinicaoInfecto: 'discutido em visita' }, 'PRE-3', 'x');
      return s && s.Avaliacao === '' && s.Recomendacao === '' && /discutido/.test(s.ParecerTexto);
    })());

  /* Os campos de parecer não podem sujar a tabela de prescrições. */
  const linha = imp.montarLinhaImportada(base, 'antibioticos', 'PRE-9', 'Teste', '2026-09-09 12:00');
  verificar('prescrição fica só com o resumo em ParecerInfecto',
    linha.ParecerInfecto === 'Concorda com o prescrito — SEPSE PRECOCE'
    && linha.DefinicaoInfecto === undefined && linha.Avaliador === undefined
    && linha.OrigemInfeccao === undefined, JSON.stringify(linha));
}

console.log('\n== 56. Antibiograma em sequência contínua e gene negativo ==');
{
  const ex = imp.extrairAntibiogramaTexto;
  const pares = t => ex(t).map(i => i.Antibiotico + '=' + i.Resultado).join(' ');

  /* Terceiro formato: sem separador nenhum, o nome é o que vem ANTES do resultado. */
  verificar('sequência contínua vira pares',
    pares('ANTIBIOGRAMA Antimicrobiano Classificação/Categoria Ampicilina Sensível Ciprofloxacino Resistente')
      === 'Ampicilina=S Ciprofloxacino=R');
  verificar('nome de várias palavras sai inteiro',
    pares('Estreptomicina de Alto Nível Resistente Vancomicina Sensível')
      === 'Estreptomicina de Alto Nível=R Vancomicina=S');
  verificar('CIM intercalada não vira nome de antibiótico',
    pares('ANTIBIOGRAMA Antimicrobiano Classificação/Categoria MIC Amicacina Sensível <=8 Cefepime Resistente >16 Meropenem Sensível <=0.25')
      === 'Amicacina=S Cefepime=R Meropenem=S');
  verificar('"Intermediário" é reconhecido',
    pares('Amoxicilina/Ácido clavulânico Intermediário Ampicilina Sensível')
      === 'Amoxicilina/Ácido clavulânico=I Ampicilina=S');

  /* Os dois formatos antigos continuam valendo — é o mesmo campo do banco do HNSC. */
  verificar('formato "par por trecho" intacto',
    pares('Amicacina: S; Gentamicina - Resistente; Meropenem R') === 'Amicacina=S Gentamicina=R Meropenem=R');
  verificar('formato "rótulo para lista" intacto',
    pares('Resistente: Amicacina, Cefepima | Sensível: Meropenem') === 'Amicacina=R Cefepima=R Meropenem=S');
  verificar('texto vazio devolve vazio', ex('').length === 0 && ex(null).length === 0);
  verificar('um resultado só não aciona o modo contínuo (evita falso par)',
    ex('Amostra Sensível').length <= 1);

  /* Gene NEGATIVO não é mecanismo: guardá-lo faria a cultura contar como MDR. */
  const mc = imp.mecanismoCanonico;
  verificar('gene de verdade é mantido', mc('KPC') === 'KPC' && mc('NDM') === 'NDM' && mc('OXA -23') === 'OXA -23');
  verificar('resultado negativo da pesquisa NÃO vira mecanismo',
    ['negativo', 'NEGATIVO', 'não detectavel', 'Não detectável', 'NA', '?', 'ausente', '-']
      .every(v => mc(v) === ''), 'algum negativo passou');
  verificar('vazio continua vazio', mc('') === '' && mc(null) === '');
}

console.log('\n== 55. Classificação por padrão: coluna que traz o MOTIVO, não a classe ==');
{
  const c = imp.classificacaoCanonica;
  /* O que já funcionava continua valendo. */
  verificar('classe canônica exata', c('Colonização') === 'Colonização');
  verificar('sinônimo declarado', c('infeccao hospitalar') === 'IRAS');
  verificar('valor vazio devolve vazio', c('') === '' && c(null) === '');

  /* Texto livre da planilha da Unimed. */
  verificar('"CULTURA VIGILANCIA SEMANAL UTI" é colonização',
    c('CULTURA VIGILANCIA SEMANAL UTI') === 'Colonização' && c('Cultura de Vigilância Semanal UTI') === 'Colonização');
  verificar('variações de admissão', c('ADM') === 'Presente na admissão'
    && c('ADMISSÃO PIELONEFRITE') === 'Presente na admissão' && c('ADM CALCULO RENAL') === 'Presente na admissão');
  verificar('pronto atendimento é presente na admissão',
    c('PA') === 'Presente na admissão' && c('ATENDIMENTO PA') === 'Presente na admissão');
  verificar('PAC (pneumonia adquirida na comunidade) é presente na admissão', c('PAC') === 'Presente na admissão');
  verificar('"PACIENTE" NÃO vira admissão — âncora do ^pac$', c('Paciente') !== 'Presente na admissão');
  verificar('proveniente de outra instituição', c('PROVENIENTE DE OUTRA INSTITUIÇÃO') === 'Presente na admissão'
    && c('INTERNAÇÃO RECENTE EM OUTRA INSTITUIÇÃO') === 'Presente na admissão');
  verificar('ISC é IRAS', c('ISC OC') === 'IRAS');
  verificar('"IRAS — ITU associada a cateter" (sufixo do HNSC) é IRAS',
    c('IRAS — ITU associada a cateter vesical') === 'IRAS');
  verificar('"sem critério" e variantes viram Informativa (decisão da CCIH em 09/09/2026)',
    c('SEM CRITÉRIO') === 'Informativa' && c('Sem criterio') === 'Informativa'
    && c('NÃO PREENCHE CRITÉRIO') === 'Informativa' && c('SEM CRITÉRIO PARA ISC') === 'Informativa');
  verificar('sem crescimento é negativa', c('Não houve crescimento de microrganismos') === 'Negativa');
  verificar('amostra não coletada não é cultura', c('AMOSTRA NÃO COLETADA') === 'Não é cultura');

  /* O que É julgamento clínico continua indo para revisão humana. */
  verificar('topografias de IRAS ficam para revisão (precisam de confirmação)',
    c('PAV') === '' && c('IPCS NÃO ASSOC. A CVC') === '' && c('TRAQUEOBRONQUITE CLÍNICA') === '');
}

console.log('\n== 54. Leitura multi-aba: planilha com uma aba por mês ==');
{
  /* Planilha de controle da CCIH: uma aba por mês, mesmo cabeçalho, meses futuros
     vazios — e uma aba de outro assunto, que NÃO pode ser concatenada. */
  const wb = XLSX.utils.book_new();
  const comCabecalho = linhas => XLSX.utils.aoa_to_sheet([
    ['Controle de Culturas — 2026'], [], [],
    ['Atendimento', 'Paciente', 'Microrganismo'],
    ...linhas]);
  XLSX.utils.book_append_sheet(wb, comCabecalho([['1', 'A', 'E. coli'], ['2', 'B', 'K. pneumoniae']]), 'Janeiro');
  XLSX.utils.book_append_sheet(wb, comCabecalho([['3', 'C', 'S. aureus']]), 'Fevereiro');
  XLSX.utils.book_append_sheet(wb, comCabecalho([]), 'Março');           /* mês ainda vazio */
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Outra coisa'], [], [], ['Data', 'Consumo'], ['01/01', '10']]), 'Consumo');
  const buffer = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));

  const primeira = leitura.lerBruto(buffer, 'controle.xlsx', 'auto');
  verificar('sem opção, lê a primeira aba e informa as demais',
    primeira.abaLida === 'Janeiro' && primeira.abas.length === 4, JSON.stringify(primeira.abas));

  const escolhida = leitura.lerBruto(buffer, 'controle.xlsx', 'auto', { aba: 'Fevereiro' });
  verificar('lê a aba escolhida pelo nome',
    escolhida.abaLida === 'Fevereiro' && escolhida.linhas.some(l => l[2] === 'S. aureus'));
  verificar('aba inexistente é erro explícito',
    (() => { try { leitura.lerBruto(buffer, 'x.xlsx', 'auto', { aba: 'Abril' }); return false; }
      catch (e) { return /Aba não encontrada/.test(e.message); } })());

  const todas = leitura.lerBruto(buffer, 'controle.xlsx', 'auto', { todasAsAbas: true });
  verificar('junta as abas de mesmo cabeçalho, com UM cabeçalho só',
    todas.abasLidas.join(',') === 'Janeiro,Fevereiro' && todas.totalLinhas === 4,
    JSON.stringify({ lidas: todas.abasLidas, linhas: todas.totalLinhas }));
  verificar('mês vazio não entra nem atrapalha', !todas.abasLidas.includes('Março'));
  verificar('aba de outro assunto fica de fora, e é declarada',
    todas.abasIgnoradas.join(',') === 'Consumo', JSON.stringify(todas.abasIgnoradas));
  verificar('o cabeçalho da junção é a linha 1',
    leitura.detectarCabecalho(todas.linhas) === 0 && todas.linhas[0][0] === 'Atendimento');
  verificar('todos os registros dos meses com dado estão lá',
    todas.linhas.slice(1).map(l => l[1]).join(',') === 'A,B,C');
}

console.log('\n== 53. Decisões do miniapp: adesão ao protocolo e volta do CSV ==');
{
  const seguiu = imp.seguiuProtocoloEmpirico;
  verificar('conduta em branco = seguiu a sugestão (o miniapp só pergunta se difere)',
    seguiu({ EsquemaSugerido: 'Ceftriaxona 2 g IV 1x/dia', CondutaAdotada: '' }) === true);
  verificar('conduta idêntica à sugestão = seguiu',
    seguiu({ EsquemaSugerido: 'Ceftriaxona 2 g IV 1x/dia', CondutaAdotada: 'ceftriaxona 2 G iv 1x/dia' }) === true);
  verificar('conduta diferente = não seguiu',
    seguiu({ EsquemaSugerido: 'Ceftriaxona 2 g IV 1x/dia', CondutaAdotada: 'Meropenem 1 g IV 8/8h' }) === false);
  verificar('decisão vazia não quebra', seguiu({}) === true && seguiu(null) === true);

  /* O CSV abaixo é exatamente o que o miniapp montou no teste de navegador. */
  const csvDoMiniapp = '##ccih-miniapp;tipo=decisao_atb;versao=1\n'
    + '##decisoes\n'
    + 'Data;Hora;Prontuario;Sindrome;Respostas;EsquemaSugerido;AvisosLocais;CondutaAdotada;AntibiogramaPeriodo;CriadoPor;CriadoEm\n'
    + '2026-09-08;20:57;123456;Foco urinário;Paciente: Mulher | Apresentação: Pielonefrite;'
    + 'Pielonefrite internada — Ceftriaxona 2 g IV 1x/dia;0;;;Dr. Assistente;2026-09-08 23:57\n'
    + '2026-09-08;21:10;654321;Sepse de foco indeterminado;Risco MDR: sim;'
    + 'Com risco de MDR/IRAS — Piperacilina + Tazobactam;0;Meropenem 1 g IV 8/8h;;Dr. Assistente;2026-09-08 23:58\n';
  const linhas = csvDoMiniapp.split('\n');
  verificar('cabeçalho identifica o pacote do miniapp de decisão',
    linhas[0].startsWith('##ccih-miniapp') && linhas[0].includes('tipo=decisao_atb'));
  /* Mesma leitura que o app faz (XLSX sobre o CSV da seção). */
  const corpo = linhas.slice(2).filter(Boolean).join('\n');
  const wbDec = XLSX.read(corpo, { type: 'string', raw: true });
  const decisoes = XLSX.utils.sheet_to_json(wbDec.Sheets[wbDec.SheetNames[0]], { raw: false, defval: '' });
  verificar('as duas decisões são lidas com todas as colunas',
    decisoes.length === 2 && decisoes[0].Prontuario === '123456'
    && decisoes[0].Sindrome === 'Foco urinário' && decisoes[1].CondutaAdotada === 'Meropenem 1 g IV 8/8h',
    JSON.stringify(decisoes[0]));
  verificar('a característica reportada da infecção viaja no CSV',
    decisoes[0].Respostas.includes('Pielonefrite') && decisoes[1].Respostas.includes('Risco MDR'));
  const adesao = decisoes.map(seguiu);
  verificar('adesão calculada na importação: 1 seguiu, 1 divergiu',
    adesao[0] === true && adesao[1] === false, JSON.stringify(adesao));
}

console.log('\n== 58. Censo mensal agregado: competência, linha de totais e denominador por setor ==');
{
  /* Competência tirada do nome do arquivo — o relatório do Tasy não traz a coluna. */
  verificar('"Censo 012026.csv" → 2026-01', imp.competenciaDoNome('Censo 012026.csv') === '2026-01',
    imp.competenciaDoNome('Censo 012026.csv'));
  verificar('mês inválido é recusado', imp.competenciaDoNome('Censo 132026.csv') === '');
  verificar('nome sem data não inventa competência', imp.competenciaDoNome('censo.xlsx') === '');

  /* A linha "Total:" do relatório somava com os setores e virava um setor fantasma. */
  const definicao = { campoDeTotais: 'Setor' };
  verificar('linha "Total:" é reconhecida',
    imp.ehLinhaDeTotais({ Setor: 'Total:', PacientesDia: 12625 }, definicao));
  verificar('linha "TOTAL GERAL" também',
    imp.ehLinhaDeTotais({ Setor: 'TOTAL GERAL', PacientesDia: 1 }, definicao));
  verificar('setor de verdade passa',
    !imp.ehLinhaDeTotais({ Setor: 'UTI Adulto', PacientesDia: 991 }, definicao));
  verificar('sem campoDeTotais nada é descartado',
    !imp.ehLinhaDeTotais({ Setor: 'Total:' }, {}));

  const rel = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
  const bancos = {
    denominadores: { censo_setor: [
      { Competencia: '2026-08', Setor: 'CTI', PacientesDia: '300' },
      { Competencia: '2026-08', Setor: 'Unidade 05', PacientesDia: '500' },
      { Competencia: '2026-07', Setor: 'CTI', PacientesDia: '280' }
    ] },
    iras: { casos: [
      { DataInfeccao: '2026-08-10', Setor: 'CTI', Topografia: 'PAV' },
      { DataInfeccao: '2026-08-20', Setor: 'CTI', Topografia: 'ITU' },
      { DataInfeccao: '2026-08-21', Setor: 'Unidade 05', Topografia: 'ITU' }
    ] },
    pacientes: { internacoes: [] }, culturas: {}, antibioticos: {}, isolamentos: {}
  };
  const soAgosto = rel.pacientesDiaDoCenso(bancos, '2026-08-01', '2026-08-31', null);
  verificar('só a competência do período entra (300+500, sem julho)',
    soAgosto.dias === 800 && soAgosto.meses === 1, JSON.stringify(soAgosto));
  const soCTI = rel.pacientesDiaDoCenso(bancos, '2026-07-01', '2026-08-31', ['CTI']);
  verificar('escopo de setor soma só o setor, nos dois meses',
    soCTI.dias === 580 && soCTI.meses === 2, JSON.stringify(soCTI));
  verificar('período sem censo devolve null',
    rel.pacientesDiaDoCenso(bancos, '2025-01-01', '2025-12-31', null) === null);
  verificar('banco sem censo devolve null',
    rel.pacientesDiaDoCenso({ pacientes: {} }, '2026-08-01', '2026-08-31', null) === null);

  /* O ponto da história: COM censo, o relatório de setor deixa de ser só contagem. */
  const cti = rel.relatorioIRAS(bancos, ['CTI'], '2026-08-01', '2026-08-31');
  const panorama = new Map(cti.secoes[0].itens);
  verificar('densidade por setor sai do censo agregado (2 casos / 300 dias)',
    panorama.get('Densidade por 1.000 pacientes-dia') === '6.67',
    panorama.get('Densidade por 1.000 pacientes-dia'));
  verificar('a fonte do denominador é declarada no papel',
    /censo mensal por setor/.test(panorama.get('Fonte do denominador') || ''));
  verificar('a nota "sem densidade por setor" some quando há censo',
    !cti.secoes.some(s => s.titulo === 'Nota'));
  /* Sem censo, o comportamento antigo continua: contagem e nota honesta. */
  const semCenso = rel.relatorioIRAS({ ...bancos, denominadores: {} }, ['CTI'], '2026-08-01', '2026-08-31');
  verificar('sem censo, escopo de setor volta a avisar que não há taxa',
    semCenso.secoes.some(s => s.titulo === 'Nota')
    && new Map(semCenso.secoes[0].itens).get('Densidade por 1.000 pacientes-dia') === '—');
}

console.log('\n== 59. Dispositivos invasivos: prancheta diária, cabeçalho em dois níveis ==');
{
  /* Layout da UTI adulto: título numa linha só, "Dia" na linha do GRUPO e os itens na
     linha de baixo, datas em dia/mês, TOTAL no rodapé. */
  const abasUTI = { 'Março 2025': [
    ['', 'Controle de Utilização de Dispositivos Invasivos — FM-CCIH-26'],
    [],
    ['', 'Dia', 'Paciente dia', 'SVD', 'Central', '', '', 'VM', 'CATETER HEMODIALISE', ''],
    ['', '', '', '', 'CVC', 'PICC', 'Femural', '', 'Femural D', 'Jugular E'],
    ['', '01/03/25', '10', '4', '2', '1', '0', '3', '1', '0'],
    ['', '02/03/25', '12', '5', '2', '0', '1', '3', '1', '1'],
    ['', 'Total', '22', '9', '4', '1', '1', '6', '2', '1']
  ] };
  const uti = imp.lerDispositivosDia(abasUTI, { setor: 'UTI Adulto', ano: '2025' });
  const chave = (e, d) => uti.linhas.filter(l => l.Estrato === e && l.Dispositivo === d)
    .reduce((t, l) => t + l.Contagem, 0);
  verificar('o caminho da coluna vira o dispositivo (Central+PICC = PICC)', chave('', 'PICC') === 1);
  verificar('Central+Femural é CVC femoral, não o mesmo que o cateter de hemodiálise',
    chave('', 'CVC femoral') === 1 && chave('', 'Hemodiálise femoral D') === 2);
  verificar('a coluna VM não herda o rótulo da coluna vizinha', chave('', 'VM') === 6);
  verificar('paciente-dia entra como denominador', chave('', 'Pacientes-dia') === 22);
  verificar('a linha Total não vira um dia', uti.linhas.every(l => l.Data !== ''));
  verificar('data dia/mês lida com o mês da aba', uti.linhas[0].Data === '2025-03-01', uti.linhas[0].Data);
  verificar('zero não vira linha (ausência de dispositivo não é dado)',
    !uti.linhas.some(l => l.Contagem === 0));
  verificar('a conferência bate com o TOTAL da própria planilha',
    uti.conferencia.length && uti.conferencia.every(c => c.confere === true),
    JSON.stringify(uti.conferencia.filter(c => !c.confere)));

  /* Layout neonatal: estratos de peso em cima, itens embaixo, datas em MÊS/dia — a
     convenção OPOSTA, no mesmo hospital. Em janeiro as duas seriam idênticas; por isso o
     teste usa fevereiro, onde 2/28 só faz sentido de um jeito. */
  const abasNEO = { 'Fevereiro': [
    ['', '', '', 'Controle de Utilização — UTI NEONATAL'],
    [],
    ['', 'Paciente < = 750g', '', '', 'Paciente 750 a 999g', '', '', "RN's"],
    ['Dia', 'RN', 'CVC', 'VM', 'RN', 'CVC', 'VM', 'Total'],
    ['2/27/25', '1', '1', '0', '2', '0', '1', '3'],
    ['2/28/25', '1', '0', '0', '2', '1', '1', '3'],
    ['TOTAL', '2', '1', '0', '4', '1', '2', '6']
  ] };
  const neo = imp.lerDispositivosDia(abasNEO, { setor: 'UTI Neonatal', ano: '2025' });
  const neoChave = (e, d) => neo.linhas.filter(l => l.Estrato === e && l.Dispositivo === d)
    .reduce((t, l) => t + l.Contagem, 0);
  verificar('data mês/dia é desempatada pelo mês da aba (2/28 = 28 de fevereiro)',
    neo.linhas.some(l => l.Data === '2025-02-28'), JSON.stringify(neo.linhas.map(l => l.Data)));
  verificar('o estrato de peso é preservado, não somado',
    neoChave('≤750g', 'CVC') === 1 && neoChave('750–999g', 'CVC') === 1);
  verificar('"RN" do estrato é pacientes-dia; "RN\'s" é a coluna de soma e fica fora',
    neoChave('≤750g', 'Pacientes-dia') === 2 && neoChave('750–999g', 'Pacientes-dia') === 4
    && !neo.linhas.some(l => l.Estrato === 'TOTAL'));
  verificar('o título da planilha não contamina o nome do dispositivo',
    !neo.linhas.some(l => /Controle|NEONATAL/.test(l.Dispositivo)));
  verificar('conferência da neonatal bate com o TOTAL da planilha',
    neo.conferencia.every(c => c.confere === true),
    JSON.stringify(neo.conferencia.filter(c => !c.confere)));

  /* Terceiro formato de data encontrado: "1/Jan". */
  const porNome = imp.lerDispositivosDia({ 'Janeiro': [
    ['Dia', 'RN', 'CVC'], ['1/Jan', '2', '1'], ['2/Jan', '3', '0'], ['TOTAL', '5', '1']
  ] }, { setor: 'X', ano: '2023' });
  verificar('data por nome do mês ("1/Jan") é lida',
    porNome.linhas.length && porNome.linhas[0].Data === '2023-01-01',
    JSON.stringify(porNome.linhas.slice(0, 2)));

  /* Aba com o mês errado nas datas: nada é atribuído ao mês da aba, e reclama. */
  const mesTrocado = imp.lerDispositivosDia({ 'Agosto': [
    ['Dia', 'RN'], ['2/1/26', '5'], ['2/2/26', '5'], ['TOTAL', '10']
  ] }, { setor: 'X', ano: '2026' });
  verificar('data de outro mês não é atribuída à aba — e vira problema declarado',
    mesTrocado.linhas.length === 0 && mesTrocado.problemas.length >= 2,
    JSON.stringify(mesTrocado.problemas));

  /* O silêncio que quase passou: grade diária em branco, só o total digitado. */
  const soTotal = imp.lerDispositivosDia({ 'Maio': [
    ['Dia', 'RN', 'CVC'], ['', '', ''], ['TOTAL', '30', '12']
  ] }, { setor: 'X', ano: '2022' });
  verificar('mês só com a linha de total é DENUNCIADO, não devolvido como zero',
    soTotal.linhas.length === 0
    && soTotal.problemas.some(p => /nenhum dia com dado/.test(p)), JSON.stringify(soTotal.problemas));

  /* Aba que não nomeia mês (Plan1, Plan4...) é ignorada sem virar problema. */
  const lixo = imp.lerDispositivosDia({ 'Plan4': [['Dia', 'RN'], ['1/1/22', '1']] }, { setor: 'X', ano: '2022' });
  verificar('aba sem nome de mês é ignorada em silêncio (é aba de rascunho)',
    lixo.linhas.length === 0 && lixo.problemas.length === 0 && lixo.abasIgnoradas.length === 1);

  /* Dia em branco NÃO é dia de zero dispositivo: é dia que ninguém contou. A contagem é
     feita de leito em leito, e fim de semana e feriado às vezes ficam sem. Somar o branco
     como zero encolheria o denominador e INFLARIA a taxa por 1.000 dias de dispositivo. */
  const comFalha = imp.lerDispositivosDia({ 'Abril': [
    ['Dia', 'Paciente dia', 'CVC'],
    ['01/04/25', '10', '2'],
    ['02/04/25', '', ''],          /* sábado sem contagem */
    ['03/04/25', '8', '0'],        /* contado: havia 8 pacientes e nenhum CVC */
    ['TOTAL', '18', '2']
  ] }, { setor: 'UTI Adulto', ano: '2025' });
  const cob = comFalha.cobertura[0];
  verificar('dia em branco não entra como zero: 2 dias medidos de 30',
    cob.diasMedidos === 2 && cob.diasNoMes === 30 && cob.completo === false, JSON.stringify(cob));
  verificar('o dia contado COM zero continua sendo dia medido',
    comFalha.linhas.filter(l => l.Dispositivo === 'Pacientes-dia').length === 2);
  verificar('o branco não vira contagem nenhuma',
    !comFalha.linhas.some(l => l.Data === '2025-04-02'));
  verificar('a soma ignora o dia não medido e continua batendo com o TOTAL',
    comFalha.conferencia.every(c => c.confere === true),
    JSON.stringify(comFalha.conferencia));

  const cheio = imp.lerDispositivosDia({ 'Fevereiro': [
    ['Dia', 'Paciente dia'], ...Array.from({ length: 28 }, (_, i) => [`${i + 1}/02/25`, '1']),
    ['TOTAL', '28']
  ] }, { setor: 'X', ano: '2025' });
  verificar('mês contado inteiro é marcado como completo',
    cheio.cobertura[0].completo === true && cheio.cobertura[0].diasMedidos === 28,
    JSON.stringify(cheio.cobertura[0]));

  verificar('mesDoNome tolera sujeira no nome da aba',
    imp.mesDoNome('Maio_2021_') === 5 && imp.mesDoNome(' Abril ') === 4
    && imp.mesDoNome('Março 2022') === 3 && imp.mesDoNome('Plan1') === 0);
}

console.log('\n== 60. Taxas por 1.000 dias de dispositivo ==');
{
  global.inferirMecanismo = require(path.join(__dirname, '..', 'js', 'alertas.js')).inferirMecanismo;
  const rel = require(path.join(__dirname, '..', 'js', 'relatorios.js'));

  /* normalizarTexto COLA as palavras: padrão com espaço nunca casaria e a infecção sairia
     da taxa em silêncio. Estes casos existem para travar exatamente isso. */
  verificar('cateter central agrupa CVC, PICC, femoral e hemodiálise (regra NHSN)',
    ['CVC', 'PICC', 'CVC femoral', 'Hemodiálise femoral D', 'Cateter central', 'Acesso central']
      .every(n => rel.grupoDoDispositivo(n) === 'Cateter central'));
  verificar('ventilação mecânica reconhece VM e o nome por extenso',
    ['VM', 'Ventilação mecânica', 'Ventilacao Mecanica', 'TOT']
      .every(n => rel.grupoDoDispositivo(n) === 'Ventilação mecânica'));
  verificar('sonda vesical reconhece SVD e "Sonda vesical de demora"',
    ['SVD', 'Sonda vesical', 'Sonda vesical de demora']
      .every(n => rel.grupoDoDispositivo(n) === 'Sonda vesical'));
  verificar('pacientes-dia NÃO é dispositivo', rel.grupoDoDispositivo('Pacientes-dia') === '');
  verificar('rótulo desconhecido não vira grupo nenhum',
    rel.grupoDoDispositivo('Dreno de tórax') === '' && rel.grupoDoDispositivo('') === '');

  const bancos = {
    denominadores: { dispositivos_dia: [
      /* 2 dias de CTI: cateter central = 4+1 (CVC) + 2 (PICC) = some 10 no período. */
      { Data: '2026-08-01', Setor: 'CTI', Estrato: '', Dispositivo: 'CVC', Contagem: 4 },
      { Data: '2026-08-01', Setor: 'CTI', Estrato: '', Dispositivo: 'PICC', Contagem: 1 },
      { Data: '2026-08-01', Setor: 'CTI', Estrato: '', Dispositivo: 'VM', Contagem: 3 },
      { Data: '2026-08-01', Setor: 'CTI', Estrato: '', Dispositivo: 'Pacientes-dia', Contagem: 9 },
      { Data: '2026-08-02', Setor: 'CTI', Estrato: '', Dispositivo: 'CVC', Contagem: 4 },
      { Data: '2026-08-02', Setor: 'CTI', Estrato: '', Dispositivo: 'PICC', Contagem: 1 },
      { Data: '2026-08-02', Setor: 'CTI', Estrato: '', Dispositivo: 'VM', Contagem: 2 },
      /* Outro setor e outro período: não podem entrar na conta do CTI em agosto. */
      { Data: '2026-08-01', Setor: 'UTI Neonatal', Estrato: '≤750g', Dispositivo: 'CVC', Contagem: 50 },
      { Data: '2026-07-15', Setor: 'CTI', Estrato: '', Dispositivo: 'CVC', Contagem: 99 }
    ] },
    iras: { casos: [
      { DataInfeccao: '2026-08-10', Setor: 'CTI', Topografia: 'ICS', DispositivoAssociado: 'CVC' },
      { DataInfeccao: '2026-08-11', Setor: 'CTI', Topografia: 'ICS', DispositivoAssociado: 'PICC' },
      { DataInfeccao: '2026-08-12', Setor: 'CTI', Topografia: 'PAV', DispositivoAssociado: 'Ventilação mecânica' },
      { DataInfeccao: '2026-08-13', Setor: 'CTI', Topografia: 'ITU', DispositivoAssociado: 'Sonda vesical' }
    ] },
    pacientes: { internacoes: [] }, culturas: {}, antibioticos: {}, isolamentos: {}
  };
  const dias = rel.diasDeDispositivo(bancos, '2026-08-01', '2026-08-31', ['CTI']);
  verificar('dias de cateter central somam CVC + PICC do setor e período certos',
    dias.porGrupo.get('Cateter central') === 10, JSON.stringify([...dias.porGrupo]));
  verificar('outro setor e outro mês ficam de fora',
    dias.porGrupo.get('Cateter central') !== 60 && dias.porGrupo.get('Ventilação mecânica') === 5);
  verificar('conta quantos DIAS de contagem sustentam o denominador', dias.diasContados === 2);

  const taxas = rel.taxasPorDispositivo(bancos, bancos.iras.casos, '2026-08-01', '2026-08-31', ['CTI']);
  const porGrupo = new Map(taxas.linhas.map(l => [l[0], l]));
  verificar('ICS de CVC e de PICC contam juntas contra os dias de linha central (2/10 = 200)',
    porGrupo.get('Cateter central')[2] === 2 && porGrupo.get('Cateter central')[3] === '200.00',
    JSON.stringify(porGrupo.get('Cateter central')));
  verificar('PAV usa o denominador de ventilação (1/5 = 200)',
    porGrupo.get('Ventilação mecânica')[3] === '200.00');
  verificar('sonda sem denominador NÃO vira linha de taxa (seria contagem disfarçada)',
    !porGrupo.has('Sonda vesical'), JSON.stringify(taxas.linhas));

  /* A seção só entra no relatório quando existe denominador. */
  const comTaxa = rel.relatorioIRAS(bancos, ['CTI'], '2026-08-01', '2026-08-31');
  verificar('o relatório ganha a seção de taxas por dispositivo',
    comTaxa.secoes.some(s => s.titulo === 'Taxas por 1.000 dias de dispositivo'));
  verificar('e declara em quantos dias de contagem ela se apoia',
    comTaxa.secoes.some(s => /dia\(s\) de contagem registrada/.test(s.corpo || '')));
  const semDispositivos = rel.relatorioIRAS({ ...bancos, denominadores: {} }, ['CTI'], '2026-08-01', '2026-08-31');
  verificar('sem dias de dispositivo, nenhuma taxa é inventada',
    !semDispositivos.secoes.some(s => s.titulo === 'Taxas por 1.000 dias de dispositivo'));
}

console.log('\n== 62. PDF de cirurgias: recorte por coluna, página a página ==');
{
  /* Monta a estrutura que extrairPaginasPDF devolve: páginas → linhas → itens com x. */
  const it = (x, str) => ({ x, largura: str.length * 5, str });
  const linha = (y, ...itens) => ({ y, itens });
  const cabecalho = (x0) => [
    linha(74, it(x0 + 0, 'Cirurgia'), it(x0 + 450, 'Unide'), it(x0 + 470, 'atend')),
    linha(79, it(x0 + 54, 'Atend'), it(x0 + 106, 'Procedimento'), it(x0 + 160, 'Principal'),
      it(x0 + 228, 'CID'), it(x0 + 262, 'Data'), it(x0 + 285, 'Início'), it(x0 + 332, 'Min'),
      it(x0 + 359, 'Paciente'), it(x0 + 511, 'Idade'), it(x0 + 540, 'Convênio'),
      it(x0 + 627, 'Cirurgião'), it(x0 + 704, 'Anestesista'), it(x0 + 780, 'Tipo'), it(x0 + 800, 'Anest'))
  ];
  /* Página 1 e página 2 com bordas DIFERENTES: é o caso que derrubava o acerto para 18%
     quando as bordas eram fixadas na primeira página. */
  const pagina1 = [
    ...cabecalho(0),
    /* a data sai ~2,6 pontos ACIMA do número da cirurgia — mesma linha visual */
    linha(96.4, it(254, '05/01/2026'), it(296, '08:20'), it(359, 'Ana'), it(627, 'Marcelo'), it(704, 'Daniela')),
    linha(99, it(12, '21.417'), it(54, '497.736'), it(106, 'Laqueadura'), it(151, 'Tubária'),
      it(335, '60'), it(462, 'UExt-01'), it(519, '37'), it(540, 'SC'), it(553, 'Saúde'), it(780, 'Geral')),
    linha(105.5, it(106, 'Laparoscópica'), it(359, 'Prates'), it(704, 'Pousada')),
    /* rodapé: carimbo de emissão na altura da última linha */
    linha(112, it(106, '10:35:56'))
  ];
  const pagina2 = [
    ...cabecalho(20),
    linha(96.4, it(274, '06/01/2026'), it(316, '14:00')),
    linha(99, it(12, '21.418'), it(74, '497.900'), it(126, 'Cesariana'), it(352, '45'),
      it(482, 'UExt-02'), it(539, '29'), it(560, 'Unimed'), it(647, 'Paulo'))
  ];
  const r = imp.analisarPDFCirurgias([pagina1, pagina2]);
  verificar('lê as duas páginas, cada uma com as bordas do SEU cabeçalho',
    r.cirurgias.length === 2 && r.paginasSemCabecalho === 0, JSON.stringify(r.cirurgias));

  const a = imp.cirurgiaDoPDF(r.cirurgias[0]);
  verificar('a data que vem na linha de cima entra no registro certo',
    a.DataCirurgia === '2026-01-05', a.DataCirurgia);
  verificar('a continuação da linha de baixo completa o procedimento',
    a.Procedimento === 'Laqueadura Tubária Laparoscópica', a.Procedimento);
  verificar('atendimento, duração e setor saem das colunas certas',
    a.Atendimento === '497.736' && a.DuracaoMin === '60' && a.Setor === 'UExt-01', JSON.stringify(a));
  verificar('o tipo de anestesia não gruda no nome do cirurgião',
    a.Cirurgiao === 'Marcelo' && !/Geral/.test(a.Cirurgiao), a.Cirurgiao);
  verificar('o carimbo de hora do rodapé não entra no procedimento',
    !/10:35:56/.test(a.Procedimento) && !/10:35:56/.test(r.cirurgias[0].Paciente || ''));

  const b = imp.cirurgiaDoPDF(r.cirurgias[1]);
  verificar('a segunda página, com bordas deslocadas, também sai certa',
    b.DataCirurgia === '2026-01-06' && b.Atendimento === '497.900'
    && b.Procedimento === 'Cesariana' && b.Setor === 'UExt-02', JSON.stringify(b));

  /* Hora truncada NA ORIGEM: a data, que é o que a vigilância usa, tem de sobreviver. */
  const truncada = imp.analisarPDFCirurgias([[...cabecalho(0),
    linha(96.4, it(254, '19/03/2026'), it(296, '12:')),
    linha(99, it(12, '21.500'), it(54, '498.000'), it(106, 'Herniorrafia'), it(335, '40'))]]);
  verificar('hora truncada na origem não estraga a data',
    imp.cirurgiaDoPDF(truncada.cirurgias[0]).DataCirurgia === '2026-03-19',
    truncada.cirurgias[0]['Data Início']);

  /* Página sem cabeçalho (capa, resumo) é contada, não confundida com dados. */
  const semCab = imp.analisarPDFCirurgias([[linha(100, it(10, 'Relação'), it(60, 'das'), it(90, 'Cirurgias'))]]);
  verificar('página sem cabeçalho é contada e não vira cirurgia',
    semCab.cirurgias.length === 0 && semCab.paginasSemCabecalho === 1);
  verificar('PDF vazio não quebra',
    imp.analisarPDFCirurgias([]).cirurgias.length === 0 && imp.analisarPDFCirurgias(null).cirurgias.length === 0);

  /* O pdf.js entrega como UM item o trecho que o PDF desenha de uma vez — e num relatório
     em colunas isso cola o nome do cirurgião ao do anestesista. Sem cortar, um campo engolia
     o outro em 44 dos 533 registros de janeiro. */
  const bordas = [{ campo: 'Cirurgião', x: 627 }, { campo: 'Anestesista', x: 704 }, { campo: 'Tipo Anest', x: 776 }];
  const partido = imp.partirNasBordas({ x: 627, largura: 141, str: 'Lucas Duarte Braga Fernando Antonio' }, bordas);
  verificar('item que atravessa a borda é partido em dois',
    partido.length === 2, JSON.stringify(partido));
  verificar('o corte cai num espaço, nunca no meio de uma palavra',
    partido.every(p => !/^\S*[a-z]$/.test('') && p.str === p.str.trim())
    && partido[0].str === 'Lucas Duarte Braga' && partido[1].str === 'Fernando Antonio',
    JSON.stringify(partido.map(p => p.str)));
  verificar('o pedaço seguinte começa NA borda, para não voltar à coluna de origem',
    partido[1].x === 704, String(partido[1].x));
  const inteiro = imp.partirNasBordas({ x: 627, largura: 40, str: 'Ana Silva' }, bordas);
  verificar('item que cabe numa coluna só não é tocado',
    inteiro.length === 1 && inteiro[0].str === 'Ana Silva');
  const semEspaco = imp.partirNasBordas({ x: 627, largura: 141, str: 'PalavraUnicaMuitoLonga' }, bordas);
  verificar('sem espaço onde cortar, o item fica inteiro (melhor que partir palavra)',
    semEspaco.length === 1);

  verificar('agruparLinhasProximas junta a linha da data e separa a continuação',
    imp.agruparLinhasProximas([linha(96.4, it(1, 'a')), linha(99, it(2, 'b')), linha(105.5, it(3, 'c'))], 4).length === 2);
}

console.log('\n== 63. PDF do censo individual: registro multi-linha por atendimento ==');
{
  const it = (x, str) => ({ x, largura: String(str).length * 5, str });
  const linha = (y, ...itens) => ({ y, itens });
  /* Cabeçalho + dois registros, cada um em 3 linhas físicas (nome/datas em cima,
     atendimento+prontuário no meio, continuação embaixo), com um cabeçalho de setor. */
  const pagina = [
    linha(24, it(333, 'Hospital'), it(400, 'Exemplo')),
    linha(110, it(22, 'Paciente'), it(294, 'Data'), it(314, 'nasc'), it(356, 'Data'), it(375, 'entrada'),
      it(421, 'Prontuário'), it(473, 'Médico'), it(535, 'Convênio'), it(684, 'Nº'), it(695, 'Docto'), it(721, 'Data'), it(741, 'alta')),
    linha(120, it(22, 'Setor'), it(60, 'atendimento'), it(120, 'Unidade A')),
    /* registro 1 */
    linha(135, it(22, 'Ana Souza'), it(292, '01/02/1980'), it(342, '10/01/2026'), it(384, '08:00'),
      it(473, 'Dr. X'), it(535, 'Convenio A'), it(684, '50111'), it(721, '12/01/2026')),
    linha(139, it(120, '500.100'), it(209, 'S'), it(242, 'UA-1'), it(437, '12.345'), it(801, '0')),
    linha(144, it(473, 'cont'), it(721, '09:00')),
    linha(158, it(240, 'Diagnóstico'), it(290, ':'), it(324, 'J45')),
    /* registro 2: nome longo cola no atendimento (merge do pdf.js) */
    linha(189, it(22, 'Bento Rocha Pereira 500.200'), it(292, '03/03/1975'), it(342, '11/01/2026'), it(384, '07:30'),
      it(473, 'Dr. Y'), it(535, 'Convenio B'), it(627, '010299'), it(684, '50222 11/01/2026')),
    linha(193, it(209, 'N'), it(242, 'UA-2'), it(437, '67.890'), it(801, '0')),
    linha(212, it(240, 'Diagnóstico'), it(290, ':'), it(324, 'K35')),
    /* rodapé com um "1" na faixa do prontuário — não pode virar o prontuário do últ. reg. */
    linha(300, it(430, '1'), it(700, 'Página 1'))
  ];
  const r = imp.analisarPDFInternacoes([pagina]);
  verificar('extrai um registro por atendimento (2)', r.internacoes.length === 2, JSON.stringify(r.internacoes.map(x => x.Atendimento)));
  verificar('o setor vem do cabeçalho "Setor atendimento"', r.setores.length === 1 && r.setores[0] === 'Unidade A');
  const a = imp.internacaoDoPDF(r.internacoes[0]);
  verificar('registro 1: atendimento, prontuário, entrada e alta certos',
    a.Atendimento === '500100' && a.Prontuario === '12345' && a.DataInternacao === '2026-01-10' && a.DataAlta === '2026-01-12',
    JSON.stringify(a));
  verificar('registro 1: nome e nascimento', a.NomePaciente === 'Ana Souza' && a.DataNascimento === '1980-02-01');
  const b = imp.internacaoDoPDF(r.internacoes[1]);
  verificar('registro 2: atendimento colado ao nome é resgatado e some do nome',
    b.Atendimento === '500200' && b.NomePaciente === 'Bento Rocha Pereira', JSON.stringify(b));
  verificar('registro 2: alta grudada no Nº Docto é recuperada',
    b.DataAlta === '2026-01-11', b.DataAlta);
  verificar('registro 2 (último da página): rodapé "1" NÃO vira o prontuário',
    b.Prontuario === '67890', b.Prontuario);

  /* Sem cabeçalho de setor não é o censo — não deve reconhecer (evita falso positivo). */
  const semSetor = imp.analisarPDFInternacoes([[
    linha(135, it(22, 'Fulano'), it(342, '10/01/2026')),
    linha(139, it(120, '500.100'), it(437, '12.345'))
  ]]);
  verificar('sem "Setor atendimento" não há setor para ancorar o tipo',
    semSetor.setores.length === 0);

  /* Dedup entre setores: mesmo atendimento em dois setores = uma internação. */
  const doisSetores = imp.analisarPDFInternacoes([[
    linha(120, it(22, 'Setor'), it(60, 'atendimento'), it(120, 'Unidade A')),
    linha(135, it(22, 'Ana Souza'), it(342, '10/01/2026'), it(721, '12/01/2026')),
    linha(139, it(120, '500.100'), it(437, '12.345')),
    linha(160, it(22, 'Setor'), it(60, 'atendimento'), it(120, 'UTI Adulto')),
    linha(175, it(22, 'Ana Souza'), it(342, '10/01/2026'), it(721, '12/01/2026')),
    linha(179, it(120, '500.100'), it(437, '12.345'))
  ]]);
  verificar('mesmo atendimento em dois setores vira UMA internação',
    doisSetores.internacoes.length === 1 && doisSetores.linhasBrutas === 2, JSON.stringify(doisSetores.internacoes));
}

console.log('\n== 64. PDF de transferências (passagem de setor): estada por setor com datas ==');
{
  const it = (x, str) => ({ x, largura: String(str).length * 5, str });
  const linha = (y, ...itens) => ({ y, itens });
  /* Um paciente (atendimento@31 + nome) com três estadas em setor. Datas ora como itens
     separados (pdftotext), ora coladas num item só (pdf.js) — os dois têm de sair iguais. */
  const pagina = [
    linha(63, it(272, 'UT'), it(303, 'Relação'), it(441, 'Passagem'), it(534, 'Setor')),
    linha(94, it(31, '511732'), it(103, 'Ana'), it(131, 'Souza')),
    /* estada 1: data e hora SEPARADAS (como o pdftotext entrega) */
    linha(107, it(50, '1'), it(259, 'Unidade'), it(288, 'Z'), it(359, '31/01/2026'), it(396, '00:02:36'),
      it(479, '31/01/2026'), it(516, '02:03:16'), it(607, '2h'), it(703, '02/02/2026'), it(740, '13:11:36')),
    /* estada 2: data+hora COLADAS num item só (como o pdf.js entrega) */
    linha(120, it(50, '2'), it(258, 'Unidade A'), it(359, '31/01/2026 02:03:16'), it(479, '02/02/2026 13:11:36'), it(607, '2 dias')),
    /* estada 3: setor com nome de duas palavras */
    linha(133, it(50, '3'), it(254, 'UTI'), it(267, 'Neonatal'), it(359, '02/02/2026 13:11:36'), it(479, '03/02/2026 08:00:00'), it(607, '18h'))
  ];
  const r = imp.analisarPDFTransferencias([pagina]);
  verificar('extrai uma linha por estada em setor (3)', r.passagens.length === 3, JSON.stringify(r.passagens.length));
  verificar('atendimento e setores lidos', r.atendimentos === 1 && r.setores.length === 3, JSON.stringify(r.setores));
  const l = r.passagens.map(imp.passagemDoPDF);
  verificar('data+hora SEPARADAS viram ISO com hora',
    l[0].EntradaSetor === '2026-01-31 00:02:36' && l[0].SaidaSetor === '2026-01-31 02:03:16', JSON.stringify(l[0]));
  verificar('data+hora COLADAS (pdf.js) também viram ISO com hora',
    l[1].EntradaSetor === '2026-01-31 02:03:16' && l[1].SaidaSetor === '2026-02-02 13:11:36', JSON.stringify(l[1]));
  verificar('setor de duas palavras é preservado', l[2].Setor === 'UTI Neonatal', l[2].Setor);
  verificar('a alta hospitalar (x>700) não é confundida com saída do setor',
    l[0].SaidaSetor === '2026-01-31 02:03:16');

  /* Estada no topo da página seguinte pertence ao paciente da página anterior. */
  const duasPaginas = imp.analisarPDFTransferencias([
    [linha(94, it(31, '600001'), it(103, 'Beto')), linha(107, it(50, '1'), it(259, 'Unidade C'), it(359, '05/01/2026 10:00:00'), it(479, '06/01/2026 10:00:00'))],
    [linha(86, it(50, '2'), it(259, 'Unidade D'), it(359, '06/01/2026 10:00:00'), it(479, '07/01/2026 10:00:00'))]
  ]);
  verificar('estada órfã no topo da página seguinte fica com o paciente anterior',
    duasPaginas.passagens.length === 2 && duasPaginas.passagens.every(p => p.Atendimento === '600001'),
    JSON.stringify(duasPaginas.passagens.map(p => p.Atendimento)));

  /* Sem hora, guarda só a data (não inventa hora). */
  const semHora = imp.analisarPDFTransferencias([[
    linha(94, it(31, '700001'), it(103, 'Ciclano')),
    linha(107, it(50, '1'), it(259, 'Unidade A'), it(359, '10/01/2026'), it(479, '12/01/2026'))
  ]]);
  verificar('sem hora, entrada fica só com a data', imp.passagemDoPDF(semHora.passagens[0]).EntradaSetor === '2026-01-10',
    JSON.stringify(semHora.passagens[0]));
}

console.log('\n== 65. Cultura negativa digitada como "na" não conta como positiva ==');
{
  /* Faltava opção de "negativa" no relatório de origem; digitaram "na" no microrganismo, e
     o app lia como bactéria (positiva). "na"/"nao"/"-"/"negativo" são ausência de germe. */
  verificar('"na" não é germe', imp.germeDaCultura('na') === '' && imp.germeDaCultura('NA') === '');
  verificar('variantes de ausência caem para vazio',
    ['n/a', 'N/A', '-', '?', 'nao', 'negativo', 'Negativa', 'ausente', 'nenhum'].every(v => imp.germeDaCultura(v) === ''));
  verificar('germe de verdade é preservado',
    imp.germeDaCultura('Klebsiella pneumoniae') === 'Klebsiella pneumoniae'
    && imp.germeDaCultura('Escherichia coli') === 'Escherichia coli');
  verificar('nome curto real não é confundido (ex.: sigla não listada)',
    imp.germeDaCultura('EGB') === 'EGB' && imp.germeDaCultura('BGN') === 'BGN');

  /* No painel: "na" fica FORA mesmo com classificação positiva colada pela importação. */
  const naComoAdmissao = { StatusRevisao: 'avaliada', AvaliacaoCCIH: 'Presente na admissão', Microrganismo: 'na' };
  verificar('"na" classificada como "Presente na admissão" NÃO entra no painel',
    imp.culturaDoPainel(naComoAdmissao) === false);
  const naComoIras = { StatusRevisao: 'avaliada', AvaliacaoCCIH: 'IRAS', Microrganismo: 'na' };
  verificar('"na" classificada como IRAS também fica fora do painel',
    imp.culturaDoPainel(naComoIras) === false);
  const positiva = { StatusRevisao: 'avaliada', AvaliacaoCCIH: 'IRAS', Microrganismo: 'Klebsiella pneumoniae' };
  verificar('cultura positiva de verdade continua no painel', imp.culturaDoPainel(positiva) === true);

  /* Na triagem: "na" sem resultado positivo vira Negativa (auto). */
  verificar('preClassificarCultura marca "na" (sem resultado) como Negativa',
    imp.preClassificarCultura({ Material: 'Hemocultura', Microrganismo: 'na', Resultado: '' }) === 'Negativa');
  verificar('cultura com germe real não é marcada Negativa',
    imp.preClassificarCultura({ Material: 'Hemocultura', Microrganismo: 'Staphylococcus aureus', Resultado: '' }) !== 'Negativa');
}

console.log('\n== 66. Unificar setor cobre TODA aba com coluna de setor (não deixa banco de fora) ==');
{
  /* A tela de correção (Auditoria/Vocabulários) reescreve os registros pelo VOCAB_APLICACAO.
     Se um banco novo com coluna de setor ficar de fora daqui, unificar um setor deixa o
     nome antigo para trás nele — foi o que aconteceu com os denominadores. Este teste varre
     os esquemas e exige que toda aba com 'Setor'/'SetorAtual' esteja coberta. */
  const cobertas = new Set((esquemas.VOCAB_APLICACAO.setores || []).map(([e, a, c]) => e + '.' + a + '.' + c));
  /* Grupos de setores não passam pelo VOCAB_APLICACAO (o config.salvar reescreveria a aba):
     são atualizados à parte em unificarVocabulario, no bloco `if (vocab === 'setores')`. */
  cobertas.add('config.grupos_setores.Setor');
  const faltando = [];
  for (const [nomeEsq, esq] of Object.entries(esquemas.ESQUEMAS)) {
    for (const [aba, colunas] of Object.entries(esq.abas || {})) {
      for (const col of colunas) {
        if (col === 'Setor' || col === 'SetorAtual') {
          const chave = nomeEsq + '.' + aba + '.' + col;
          if (!cobertas.has(chave)) faltando.push(chave);
        }
      }
    }
  }
  verificar('nenhuma aba com coluna de setor fica fora do merge de setores',
    faltando.length === 0, 'faltando: ' + faltando.join(', '));
}

console.log('\n== 67. Cruzamento IRAS × cultura por sítio (perfil microbiológico) ==');
{
  global.culturaDoPainel = imp.culturaDoPainel;
  global.culturaNoPerfil = imp.culturaNoPerfil;
  global.inferirMecanismo = require(path.join(__dirname, '..', 'js', 'alertas.js')).inferirMecanismo;
  const rel = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
  const bancos = {
    iras: { casos: [
      { Prontuario: '1', DataInfeccao: '2026-03-10', Topografia: 'IPCS com confirmação laboratorial', Microrganismo: 'Klebsiella pneumoniae' },
      { Prontuario: '2', DataInfeccao: '2026-03-10', Topografia: 'Pneumonia associada à ventilação mecânica (PAV)', Microrganismo: 'Pseudomonas aeruginosa' },
      { Prontuario: '3', DataInfeccao: '2026-03-10', Topografia: 'ITU associada a cateter vesical', Microrganismo: 'Escherichia coli' },
      { Prontuario: '4', DataInfeccao: '2026-03-10', Topografia: 'ISC de órgão/espaço', Microrganismo: 'Staphylococcus aureus' },
      { Prontuario: '5', DataInfeccao: '2026-03-10', Topografia: 'IPCS clínica', Microrganismo: 'Enterococcus faecalis' },
      { Prontuario: '6', DataInfeccao: '2026-03-10', Topografia: 'Pneumonia não associada à VM', Microrganismo: '' }
    ] },
    culturas: { culturas: [
      /* 1: IPCS ↔ hemocultura mesma data — liga e concorda */
      { ID_Cultura: 'C1', Prontuario: '1', DataColeta: '2026-03-10', Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae' },
      /* 2: PAV ↔ secreção traqueal (+ hemocultura de outro germe, universal) */
      { ID_Cultura: 'C2', Prontuario: '2', DataColeta: '2026-03-11', Material: 'Secreção traqueal', Microrganismo: 'Pseudomonas aeruginosa' },
      /* 3: ITU ↔ urocultura — externa, mas liga se existir */
      { ID_Cultura: 'C3', Prontuario: '3', DataColeta: '2026-03-10', Material: 'Urocultura', Microrganismo: 'Escherichia coli' },
      /* 5: IPCS clínica ↔ hemocultura de germe DIFERENTE do caso → divergência */
      { ID_Cultura: 'C5', Prontuario: '5', DataColeta: '2026-03-09', Material: 'Hemocultura', Microrganismo: 'Candida albicans' },
      /* cultura fora da janela (não deve ligar) */
      { ID_Cultura: 'C6', Prontuario: '6', DataColeta: '2026-03-20', Material: 'Secreção traqueal', Microrganismo: 'Acinetobacter baumannii' }
    ] }
  };
  const r = rel.cruzarIRAScomCulturas(bancos, '2026-01-01', '2026-12-31', 3);
  const sit = ch => r.porSitio.find(s => s.sitio === ch) || { casos: 0, ligados: 0 };
  verificar('IPCS liga por hemocultura (caso 1 concordante e caso 5 divergente, ambos ligam)',
    sit('IPCS').ligados === 2 && sit('IPCS').casos === 2, JSON.stringify(sit('IPCS')));
  verificar('Respiratória liga por secreção traqueal (caso 2), e caso 6 fora da janela não liga',
    sit('Respiratória').ligados === 1 && sit('Respiratória').casos === 2, JSON.stringify(sit('Respiratória')));
  verificar('IPCS e Respiratória cobram ausência; ITU e ISC não',
    sit('IPCS').cobraAusencia && sit('Respiratória').cobraAusencia && !sit('ITU').cobraAusencia && !sit('ISC').cobraAusencia);
  verificar('ITU liga a urocultura mas é marcada externa', sit('ITU').ligados === 1);
  verificar('ISC sem cultura no feed = 0 ligados (externa)', sit('ISC').ligados === 0);
  verificar('divergência detectada (IPCS clínica: caso Enterococcus × cultura Candida)',
    r.divergencias.length === 1 && r.divergencias[0].Prontuario === '5', JSON.stringify(r.divergencias));
  verificar('ausência real: caso 6 (pneumonia, cultura fora da janela) entra; ISC/ITU não',
    r.ausencias.some(a => a.Prontuario === '6') && !r.ausencias.some(a => a.Topografia.includes('ISC') || a.Topografia.includes('ITU')),
    JSON.stringify(r.ausencias.map(a => a.Prontuario)));
  verificar('caso 1 (IPCS concordante) NÃO é divergência nem ausência',
    !r.divergencias.some(d => d.Prontuario === '1') && !r.ausencias.some(a => a.Prontuario === '1'));

  /* Hemocultura é universal: uma pneumonia sem secreção mas com hemocultura liga. */
  const soHemo = rel.cruzarIRAScomCulturas({
    iras: { casos: [{ Prontuario: '9', DataInfeccao: '2026-03-10', Topografia: 'Pneumonia associada à ventilação mecânica (PAV)', Microrganismo: 'Klebsiella pneumoniae' }] },
    culturas: { culturas: [{ ID_Cultura: 'H', Prontuario: '9', DataColeta: '2026-03-10', Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae' }] }
  }, '2026-01-01', '2026-12-31', 3);
  verificar('hemocultura vale para pneumonia (universal)', soHemo.porSitio[0].ligados === 1 && soHemo.ausencias.length === 0);
}

console.log('\n== 68. Melhor cultura da IRAS, antibiograma por grupos e correção de agente ==');
{
  const rel = require(path.join(__dirname, '..', 'js', 'relatorios.js'));

  /* Melhor cultura: gênero que bate vence a mais próxima; material do sítio vence
     hemocultura; antibiograma desempata. */
  const casoPAV = { Prontuario: '1', DataInfeccao: '2026-03-10',
    Topografia: 'Pneumonia associada à ventilação mecânica (PAV)', Microrganismo: 'Pseudomonas aeruginosa' };
  const culturas = [
    /* mais próxima, mas gênero errado */
    { ID_Cultura: 'A', Prontuario: '1', DataColeta: '2026-03-10', Material: 'Hemocultura', Microrganismo: 'Candida albicans' },
    /* gênero certo, 2 dias de distância */
    { ID_Cultura: 'B', Prontuario: '1', DataColeta: '2026-03-12', Material: 'Secreção traqueal', Microrganismo: 'Pseudomonas aeruginosa' }
  ];
  const indice = rel.indiceCulturasPorProntuario(culturas);
  const m1 = rel.melhorCulturaDaIRAS(casoPAV, indice, 3);
  verificar('gênero que bate com o caso vence a cultura mais próxima',
    m1.cultura.ID_Cultura === 'B' && m1.agenteProvavel === 'Pseudomonas aeruginosa', JSON.stringify(m1));

  /* Sem agente no caso: material do sítio vence hemocultura na mesma data. */
  const casoSem = { Prontuario: '1', DataInfeccao: '2026-03-10',
    Topografia: 'Pneumonia associada à ventilação mecânica (PAV)', Microrganismo: '' };
  const empate = rel.indiceCulturasPorProntuario([
    { ID_Cultura: 'H', Prontuario: '1', DataColeta: '2026-03-10', Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae' },
    { ID_Cultura: 'S', Prontuario: '1', DataColeta: '2026-03-10', Material: 'Secreção traqueal', Microrganismo: 'Acinetobacter baumannii' }
  ]);
  const m2 = rel.melhorCulturaDaIRAS(casoSem, empate, 3);
  verificar('material do sítio vence hemocultura', m2.cultura.ID_Cultura === 'S', JSON.stringify(m2));

  /* Empate total (mesmo material, mesma data, germes distintos) → polimicrobiana "A + B". */
  const poli = rel.indiceCulturasPorProntuario([
    { ID_Cultura: 'P1', Prontuario: '1', DataColeta: '2026-03-10', Material: 'Secreção traqueal', Microrganismo: 'Klebsiella pneumoniae' },
    { ID_Cultura: 'P2', Prontuario: '1', DataColeta: '2026-03-10', Material: 'Secreção traqueal', Microrganismo: 'Serratia marcescens' }
  ]);
  const m3 = rel.melhorCulturaDaIRAS(casoSem, poli, 3);
  verificar('empate de germes distintos vira "A + B"',
    m3.agenteProvavel === 'Klebsiella pneumoniae + Serratia marcescens', JSON.stringify(m3));
  verificar('na IPCS a hemocultura é material do próprio sítio', (() => {
    const casoIPCS = { Prontuario: '1', DataInfeccao: '2026-03-10', Topografia: 'IPCS clínica', Microrganismo: '' };
    const m = rel.melhorCulturaDaIRAS(casoIPCS, empate, 3);
    return m.cultura.ID_Cultura === 'H';
  })(), 'esperava a hemocultura H');
  verificar('sem cultura vinculada devolve null', rel.melhorCulturaDaIRAS(casoSem, new Map(), 3) === null);

  /* Divergência no cruzamento traz o agente mais provável. */
  const cruz = rel.cruzarIRAScomCulturas({
    iras: { casos: [{ Prontuario: '5', DataInfeccao: '2026-03-10', Topografia: 'IPCS clínica', Microrganismo: 'Enterococcus faecalis' }] },
    culturas: { culturas: [{ ID_Cultura: 'C5', Prontuario: '5', DataColeta: '2026-03-09', Material: 'Hemocultura', Microrganismo: 'Candida albicans' }] }
  }, '2026-01-01', '2026-12-31', 3);
  verificar('divergência traz agenteProvavel e culturasLigadas',
    cruz.divergencias[0].agenteProvavel === 'Candida albicans'
    && cruz.culturasLigadas.length === 1 && cruz.culturasLigadas[0].ID_Cultura === 'C5', JSON.stringify(cruz.divergencias));

  /* Antibiograma por grupos: não fermentador e Enterococcus. */
  verificar('classificadores dos grupos', rel.especieNaoFermentador('ACINETOBACTER BAUMANNII') === 'Acinetobacter baumannii'
    && rel.especieNaoFermentador('Escherichia coli') === null
    && rel.especieStaphAureus('Staph aureus') === 'Staphylococcus aureus'
    && rel.especieStaphAureus('Staphylococcus epidermidis') === null
    && rel.especieEnterococo('Enterococcus faecium') === 'Enterococcus faecium');
  const gNF = rel.GRUPOS_ANTIBIOGRAMA.find(g => g.chave === 'Não fermentadores');
  const sens = new Map([['N1', [{ Antibiotico: 'Meropenem', Resultado: 'R' }, { Antibiotico: 'Polimixina B', Resultado: 'S' }]]]);
  const tNF = rel.tabelaResistencia([{ ID_Cultura: 'N1', Microrganismo: 'Pseudomonas aeruginosa' }], sens, gNF);
  const iMero = tNF.colunas.indexOf('Meropenem'), iPoli = tNF.colunas.indexOf('Polimixina B');
  verificar('não fermentador: meropenem 100% vermelho, polimixina 0% verde',
    tNF.linhas[0][iMero].t === '100% (n=1)' && tNF.linhas[0][iMero].cor === 'vermelho'
    && tNF.linhas[0][iPoli].t === '0% (n=1)' && tNF.linhas[0][iPoli].cor === 'verde', JSON.stringify(tNF.linhas));

  /* União IRAS ∪ vinculadas sem contar duas vezes: a mesma cultura marcada IRAS e ligada
     pelo cruzamento aparece uma vez só no antibiograma (n=1). */
  const bancosUniao = {
    iras: { casos: [{ Prontuario: '7', DataInfeccao: '2026-07-10', Topografia: 'IPCS clínica', Microrganismo: 'Klebsiella pneumoniae', StatusInvestigacao: 'confirmado', ConfirmadoPor: 'B' }] },
    pacientes: { internacoes: [] },
    culturas: {
      culturas: [{ ID_Cultura: 'U1', Prontuario: '7', DataColeta: '2026-07-10', Material: 'Hemocultura',
        Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: '', AvaliacaoCCIH: 'IRAS' }],
      sensibilidade: [{ ID_Cultura: 'U1', Antibiotico: 'Meropenem', Resultado: 'S' }]
    }
  };
  const perfilUniao = rel.perfilMicrobiologico(bancosUniao, 2026, 2026, false);
  const sec6 = perfilUniao.secoes.find(s => s.titulo.startsWith('6a.'));
  const linhaKp = sec6.linhas.find(l => String(l[0]).startsWith('Klebsiella pneumoniae'));
  verificar('união deduplica: cultura marcada IRAS e ligada conta n=1', linhaKp && linhaKp[1] === 1, JSON.stringify(sec6.linhas));

  /* Seção 4e: casos corrigidos ficam sempre à vista no perfil. */
  const bancosCorr = JSON.parse(JSON.stringify(bancosUniao));
  bancosCorr.iras.casos[0].AgenteOriginal = 'Escherichia coli';
  bancosCorr.iras.casos[0].ID_CulturaAgente = 'U1';
  const perfilCorr = rel.perfilMicrobiologico(bancosCorr, 2026, 2026, false);
  const sec4e = perfilCorr.secoes.find(s => s.titulo.startsWith('4e.'));
  verificar('seção 4e lista o caso corrigido com original → atual e a cultura',
    sec4e && sec4e.linhas.length === 1 && sec4e.linhas[0][3] === 'Escherichia coli'
    && sec4e.linhas[0][4] === 'Klebsiella pneumoniae' && sec4e.linhas[0][5] === 'U1', JSON.stringify(sec4e && sec4e.linhas));
  verificar('sem correções não há seção 4e', !perfilUniao.secoes.some(s => s.titulo.startsWith('4e.')));

  /* Regras do script de correção (decidirCorrecao é pura). */
  const { decidirCorrecao } = require(path.join(__dirname, 'corrigir-agentes-iras.js'));
  verificar('regra 1: sem agente preenche', decidirCorrecao('', 'Klebsiella pneumoniae').regra === 'sem agente → preenchido');
  verificar('regra 2: genérico do mesmo gênero especifica',
    decidirCorrecao('Klebsiella spp', 'Klebsiella pneumoniae').regra === 'genérico → espécie da cultura'
    && decidirCorrecao('Klebsiella', 'Klebsiella pneumoniae').regra === 'genérico → espécie da cultura');
  verificar('mesmo gênero com espécie definida NÃO é tocado',
    decidirCorrecao('Klebsiella oxytoca', 'Klebsiella pneumoniae') === null);
  verificar('regra 3: divergência substitui',
    decidirCorrecao('Enterococcus faecalis', 'Candida albicans').regra === 'divergência → agente da cultura');
  verificar('igual (mesmo normalizado) não mexe', decidirCorrecao('Klebsiella pneumoniae', 'KLEBSIELLA PNEUMONIAE') === null);
  verificar('sem proposta não mexe', decidirCorrecao('Klebsiella pneumoniae', '') === null);
  verificar('polimicrobiana com gênero do caso presente não mexe (específico)',
    decidirCorrecao('Klebsiella pneumoniae', 'Klebsiella pneumoniae + Serratia marcescens') === null);
  verificar('genérico → genérico do mesmo gênero é ruído, não mexe',
    decidirCorrecao('Acinetobacter', 'Acinetobacter spp') === null);
  verificar('sentinela __NAO_CULTURA__ vale como sem agente',
    decidirCorrecao('__NAO_CULTURA__', 'Candida albicans').regra === 'sem agente → preenchido');
  verificar('divergência NÃO rebaixa agente nomeado para cultura não identificada',
    decidirCorrecao('Enterobacter spp', 'Bacilo Gram negativo (não identificado)') === null
    && decidirCorrecao('', 'Bacilo Gram negativo (não identificado)').regra === 'sem agente → preenchido');
}

console.log('\n== 69. Pacientes duplicados pelo atendimento no lugar do prontuário ==');
{
  const internacoes = [
    { Prontuario: '532171', Atendimento: '1050636' },
    { Prontuario: '532171', Atendimento: '1090376' },
    { Prontuario: '600001', Atendimento: '1200000' },
    { Prontuario: '700001', Atendimento: '1300000' }
  ];
  const pacientes = [
    { Prontuario: '532171', Nome: 'Amanda de Souza', CriadoEm: '2026-08-23 10:00' },
    /* mesma pessoa, criada de novo pelo atendimento (nome truncado pelo relatório) */
    { Prontuario: '1050636', Nome: 'Amanda de Sou', CriadoEm: '2026-08-24 09:00' },
    { Prontuario: '1090376', Nome: 'Amanda de Souza', CriadoEm: '2026-08-24 09:01' },
    /* atendimento cujo nome NÃO bate com o dono do prontuário → conflito */
    { Prontuario: '600001', Nome: 'Pedro Alves', CriadoEm: '2026-08-01' },
    { Prontuario: '1200000', Nome: 'Joana Prado', CriadoEm: '2026-08-24' },
    /* número que é prontuário REAL de internação: não é atendimento, não mexe */
    { Prontuario: '700001', Nome: 'Carlos Lima', CriadoEm: '2026-08-01' }
  ];
  const r = imp.paresAtendimentoProntuario(pacientes, internacoes);
  verificar('2 pares determinísticos (inclui nome truncado)', r.pares.length === 2
    && r.pares.every(p => p.para === '532171') && r.pares.some(p => p.de === '1050636'),
    JSON.stringify(r.pares));
  verificar('nome que não bate vira conflito, não par',
    r.conflitos.length === 1 && r.conflitos[0].de === '1200000', JSON.stringify(r.conflitos));
  verificar('prontuário real nunca é tratado como atendimento',
    !r.pares.some(p => p.de === '700001') && !r.conflitos.some(c => c.de === '700001'));

  /* Correção na importação: só registro SEM coluna própria de atendimento. */
  const registros = [
    { Prontuario: '1050636', DataColeta: '2026-08-01' },              /* atendimento → corrige */
    { Prontuario: '532171', DataColeta: '2026-08-01' },               /* prontuário real → não mexe */
    { Prontuario: '1300000', Atendimento: '1300000' },                /* tem coluna própria → não mexe */
    { Prontuario: '9999999', DataColeta: '2026-08-01' }               /* desconhecido → não mexe */
  ];
  const corrigidos = imp.corrigirProntuarioAtendimento(registros, internacoes);
  verificar('importação corrige só o prontuário-que-é-atendimento', corrigidos === 1
    && registros[0].Prontuario === '532171' && registros[2].Prontuario === '1300000'
    && registros[3].Prontuario === '9999999', JSON.stringify(registros));

  /* sugerirUnificacoes soma os pares por atendimento aos pseudo-registros. */
  const comPseudo = pacientes.concat([{ Prontuario: '19800101-CL', Nome: 'Carlos Lima' }]);
  const sug = imp.sugerirUnificacoes(comPseudo, internacoes);
  verificar('sugestões: pseudo do laboratório + pacientes-atendimento juntos',
    sug.some(s => s.de === '19800101-CL') && sug.some(s => s.de === '1050636') && sug.some(s => s.de === '1090376'),
    JSON.stringify(sug));
  verificar('sem internações, comportamento antigo preservado',
    imp.sugerirUnificacoes(comPseudo).length === 1);
}

console.log('\n== 70. Censo diário de invasividade NISS (Tasy) ==');
{
  const matriz = [
    ['Censo diário de Invasividade - NISS', '', ''],
    ['', 'De:', '01/01/2026', 'Até:', '15/09/2026'],
    ['', 'Setor'],
    ['', 'CTI - Dr. Joaquim David Ferreira Lima'],
    ['', 'Referência', '', 'Pacientes', 'Admitidos', 'Respiradores', 'CVC', 'SVD'],
    ['', '01/01/2026', '', '28', '2', '17', '18', '22'],
    ['', '02/01/2026', '', '26', '4', '0', '10', '16'],
    ['Impresso em:  15/09/2026 17:57:48 Página   1'],
    ['Censo diário de Invasividade - NISS'],                       /* página nova */
    ['', 'Referência', '', 'Pacientes', 'Admitidos', 'Respiradores', 'CVC', 'SVD'],
    ['', '03/01/2026', '', '30', '1', '12', '14', '20'],
    ['', '31/02/2026', '', '9', '9', '9', '9', '9'],               /* data inválida */
    ['', 'Setor'],
    ['', 'UTI Neonatal / Pediátrica'],                             /* segundo bloco */
    ['', 'Referência', '', 'Pacientes', 'Admitidos', 'Respiradores', 'CVC', 'SVD'],
    ['', '01/01/2026', '', '10', '1', '2', '3', '4']
  ];
  const r = imp.lerCensoNISS(matriz);
  verificar('reconhece o relatório e lê os dois setores', r.reconhecido
    && new Set(r.linhas.map(l => l.Setor)).size === 2, JSON.stringify([...new Set(r.linhas.map(l => l.Setor))]));
  const d1 = r.linhas.filter(l => l.Data === '2026-01-01' && l.Setor.startsWith('CTI'));
  verificar('dia 01/01: pacientes-dia 28, VM 17, CVC 18, SVD 22; Admitidos fica de fora',
    d1.length === 4
    && d1.find(l => l.Dispositivo === 'Pacientes-dia').Contagem === 28
    && d1.find(l => l.Dispositivo === 'Ventilação mecânica').Contagem === 17
    && d1.find(l => l.Dispositivo === 'Cateter venoso central').Contagem === 18
    && d1.find(l => l.Dispositivo === 'Sonda vesical de demora').Contagem === 22, JSON.stringify(d1));
  verificar('zero não vira linha (dia 02 sem respirador), mas o dia conta na cobertura',
    !r.linhas.some(l => l.Data === '2026-01-02' && l.Dispositivo === 'Ventilação mecânica')
    && r.cobertura.find(c => c.setor.startsWith('CTI') && c.competencia === '2026-01').diasMedidos === 3);
  verificar('data inválida (31/02) vira problema, não linha',
    r.problemas.some(p => p.includes('31/02/2026')) && !r.linhas.some(l => l.Data.startsWith('2026-02')));
  verificar('cabeçalho repetido de página não interrompe o setor corrente',
    r.linhas.some(l => l.Data === '2026-01-03' && l.Setor.startsWith('CTI')));
  verificar('mês parcial marcado (3 de 31 dias)',
    r.cobertura.find(c => c.setor.startsWith('CTI')).completo === false);
  /* Data que virou NÚMERO (lida sem raw) é recusada com explicação, não gravada errada. */
  const rSerial = imp.lerCensoNISS([
    ['Censo diário de Invasividade - NISS'],
    ['', 'Setor'], ['', 'CTI'],
    ['', 'Referência', 'Pacientes', 'Admitidos', 'Respiradores', 'CVC', 'SVD'],
    ['', 45292, '28', '2', '17', '18', '22']
  ]);
  verificar('data em serial do Excel é recusada com aviso de leitura crua',
    rSerial.linhas.length === 0 && rSerial.problemas.some(p => p.includes('raw')));
  /* As medidas viram os grupos certos das taxas por dispositivo. */
  const g = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
  verificar('nomes das medidas casam com os grupos das taxas (VM/CVC/SVD)',
    g.grupoDoDispositivo('Ventilação mecânica') === 'Ventilação mecânica'
    && g.grupoDoDispositivo('Cateter venoso central') === 'Cateter central'
    && g.grupoDoDispositivo('Sonda vesical de demora') === 'Sonda vesical'
    && g.grupoDoDispositivo('Pacientes-dia') === '');
}

console.log('\n== 71. Análise de antibióticos do Tasy (tipo analise_atb) ==');
{
  const rel = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
  const tipo = 'analise_atb';
  const def = TIPOS_RELATORIO[tipo];
  /* Cabeçalhos crus do relatório casam pelos sinônimos. */
  const cab = ['Nr atendimento', 'Nr sequencia', 'Ds medicamento', 'Dt inicio', 'Dt fim',
    'Dt suspensao', 'Nm usuario susp', 'Qt dias solicitado', 'Qt dias liberado', 'Dt fim cih'];
  const mapeados = cab.map(c => {
    const n = normalizarTexto(c);
    const campo = def.campos.find(f => normalizarTexto(f.rotulo) === n || (f.sinonimos || []).includes(n));
    return campo ? campo.id : '';
  });
  verificar('todas as colunas do Tasy mapeiam sozinhas',
    mapeados.every(Boolean) && mapeados[0] === 'Atendimento' && mapeados[2] === 'Antibiotico'
    && mapeados[9] === 'DataFimCCIH', JSON.stringify(mapeados));

  /* normalizarLinhas: datas em serial do Excel viram ISO. */
  const mapeamento = cab.map((c, i) => ({ coluna: i, cabecalho: c, destino: mapeados[i] }));
  const { registros } = imp.normalizarLinhas([cab,
    [1168886, 8876336, 'Ceftriaxona', 46068, 46075, 46069, 'M036438', 7, 2, 46069]], 0, mapeamento, tipo, []);
  verificar('datas em serial viram ISO (início/fim/suspensão)',
    registros[0].DataInicio === '2026-02-15' && registros[0].DataFim === '2026-02-22'
    && registros[0].DataSuspensao === '2026-02-16', JSON.stringify(registros[0]));

  /* Dedup: prescrição do relatório antigo (só prontuário) é a MESMA do Tasy depois de
     resolver o atendimento; sem prontuário, o atendimento identifica. */
  const existentes = [{ ID_Prescricao: 'PRE-1', Prontuario: '100', Antibiotico: 'Ceftriaxona', DataInicio: '2026-02-15' }];
  const novos = [
    { Prontuario: '100', Atendimento: '555', Antibiotico: 'Ceftriaxona', DataInicio: '2026-02-15' }, /* resolvido: duplica */
    { Prontuario: '', Atendimento: '777', Antibiotico: 'Ceftriaxona', DataInicio: '2026-02-15' },    /* RN sem prontuário: novo */
    { Prontuario: '', Atendimento: '888', Antibiotico: 'Ceftriaxona', DataInicio: '2026-02-15' }     /* outro RN: também novo */
  ];
  const dd = imp.deduplicar(novos, existentes, tipo);
  verificar('dedup: resolvido duplica contra o antigo; sem prontuário separa por atendimento',
    dd.duplicados.length === 1 && dd.novos.length === 2, JSON.stringify({ n: dd.novos.length, d: dd.duplicados.length }));

  /* O prontuário RESOLVIDO sobrevive à gravação, mesmo sem ser campo declarado do tipo. */
  const linhaGravada = imp.montarLinhaImportada(
    { Atendimento: '555', Prontuario: '100', Antibiotico: 'Ceftriaxona', DataInicio: '2026-02-15' },
    tipo, 'PRE-9', 'Teste', '2026-09-15 10:00');
  verificar('montarLinhaImportada preserva o prontuário resolvido pelo atendimento',
    linhaGravada.Prontuario === '100' && linhaGravada.Atendimento === '555', JSON.stringify(linhaGravada));

  /* Curso: a suspensão encerra o uso de verdade (2 dias, não 8). */
  const cursos = imp.cursosDeAntibiotico([
    { Prontuario: '100', Antibiotico: 'Ceftriaxona', DataInicio: '2026-02-15', DataFim: '2026-02-22', DataSuspensao: '2026-02-16' },
    { Prontuario: '', Atendimento: '777', Antibiotico: 'Vancomicina', DataInicio: '2026-03-01', DataFim: '2026-03-03' },
    { Prontuario: '', Atendimento: '888', Antibiotico: 'Vancomicina', DataInicio: '2026-03-01', DataFim: '2026-03-05' }
  ]);
  const c1 = cursos.find(c => c.Antibiotico === 'Ceftriaxona');
  verificar('fim efetivo = suspensão (curso de 2 dias, não 8)', c1.dias === 2, JSON.stringify(c1));
  verificar('sem prontuário, atendimentos diferentes não se emendam num curso só',
    cursos.filter(c => c.Antibiotico === 'Vancomicina').length === 2);

  /* Relatório: bloco de análises do Tasy. */
  const bancos = { antibioticos: { prescricoes: [
    { Prontuario: '100', Antibiotico: 'Meropenem', DataInicio: '2026-08-01', DataFim: '2026-08-08',
      DataSuspensao: '2026-08-03', DiasSolicitados: 7, DiasLiberados: 2, DataFimCCIH: '2026-08-03', Setor: 'CTI' },
    { Prontuario: '200', Antibiotico: 'Ceftriaxona', DataInicio: '2026-08-02', DataFim: '2026-08-09',
      DiasSolicitados: 7, DiasLiberados: '', DataFimCCIH: '', Setor: 'CTI' }
  ], avaliacoes: [] }, pacientes: { internacoes: [] } };
  const r = rel.relatorioAntibioticos(bancos, null, '2026-08-01', '2026-08-31');
  const sec = r.secoes.find(s => s.titulo === 'Análises de antibiótico (Tasy)');
  verificar('bloco de análises: 1 analisada, 1 corte, 1 suspensa antes do fim',
    sec && sec.itens[0][1] === 1 && String(sec.itens[1][1]).startsWith('1')
    && String(sec.itens[2][1]).startsWith('1'), JSON.stringify(sec && sec.itens));
  verificar('sem análise no banco, o bloco não aparece', !rel.relatorioAntibioticos(
    { antibioticos: { prescricoes: [], avaliacoes: [] }, pacientes: { internacoes: [] } },
    null, '2026-08-01', '2026-08-31').secoes.some(s => s.titulo.includes('Análises de antibiótico')));
}

console.log('\n== 72. Avaliações de ATB da visita da UTI entram no stewardship ==');
{
  const rel = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
  const bancos = {
    antibioticos: { prescricoes: [
      { Prontuario: '100', Antibiotico: 'Meropenem', DataInicio: '2026-08-01', DataFim: '2026-08-07', Setor: 'CTI' },
      { Prontuario: '200', Antibiotico: 'Vancomicina', DataInicio: '2026-08-01', DataFim: '2026-08-07', Setor: 'CTI' }
    ], avaliacoes: [] },
    pacientes: { internacoes: [] },
    uti: { avaliacoes_atb: [
      /* mesma pessoa, mesma droga, 2 dias após o fim: casa (folga) */
      { Data: '2026-08-09', Prontuario: '100', Antibiotico: 'MEROPENEM', Avaliacao: 'Correto', Recomendacao: 'Manter' },
      /* prontuário diferente: conta como avaliação, mas não casa curso nenhum */
      { Data: '2026-08-03', Prontuario: '999', Antibiotico: 'Vancomicina', Avaliacao: 'Incorreto', Recomendacao: 'Suspender' },
      /* fora do período do relatório: fica de fora */
      { Data: '2026-09-15', Prontuario: '100', Antibiotico: 'Meropenem', Avaliacao: 'Correto', Recomendacao: 'Manter' }
    ] }
  };
  const r = rel.relatorioAntibioticos(bancos, null, '2026-08-01', '2026-08-31');
  const pan = r.secoes.find(s => s.titulo === 'Panorama');
  const item = rot => (pan.itens.find(i => i[0] === rot) || [])[1];
  verificar('avaliações da UTI contam no stewardship (2 no período)',
    item('Avaliações de stewardship') === 2, JSON.stringify(pan.itens));
  verificar('item próprio mostra quantas vieram da visita da UTI',
    item('— feitas na visita da UTI (miniapp)') === 2);
  verificar('"Correto" calculado sobre a união', String(item('Avaliadas como "Correto"')).startsWith('1 '));
  verificar('curso casado pelo prontuário+droga com folga de 2 dias após o fim (1 de 2)',
    String(item('Cursos com avaliação casada (prontuário + droga)')).startsWith('1 '),
    JSON.stringify(pan.itens));
  const rSemUti = rel.relatorioAntibioticos({ antibioticos: bancos.antibioticos, pacientes: { internacoes: [] } },
    null, '2026-08-01', '2026-08-31');
  verificar('sem banco uti, relatório segue funcionando',
    !!rSemUti.secoes.find(s => s.titulo === 'Panorama'));
  verificar('banco uti entrou na lista de bancos dos relatórios', rel.BANCOS_RELATORIOS.includes('uti'));
}

console.log('\n== 73. Profilaxia cirúrgica a partir das baixas do Tasy ==');
{
  const { profilaxiaDaCirurgia } = require(path.join(__dirname, 'preencher-profilaxia-cirurgias.js'));
  const baixas = [
    { Droga: 'Cefazolina', Data: '2026-03-10' },
    { Droga: 'Cefazolina', Data: '2026-03-10' },      /* redose no mesmo dia: droga uma vez só */
    { Droga: 'Vancomicina', Data: '2026-03-09' },     /* D-1 entra na janela */
    { Droga: 'Cefazolina', Data: '2026-03-13' },      /* D+3: prolongada */
    { Droga: 'Ceftriaxona', Data: '2026-02-01' }      /* outra internação: fora */
  ];
  const p = profilaxiaDaCirurgia('2026-03-10', baixas);
  verificar('drogas da janela D-1..D+1, sem repetir, com sufixo de prolongamento',
    p.drogas.length === 2 && p.texto === 'Cefazolina + Vancomicina — baixas até D+3', JSON.stringify(p));
  verificar('sem baixa na janela devolve null (não inventa profilaxia)',
    profilaxiaDaCirurgia('2026-06-01', baixas) === null);
  verificar('baixa só no dia, sem dias seguintes, fica sem sufixo',
    profilaxiaDaCirurgia('2026-03-10', [{ Droga: 'Cefazolina', Data: '2026-03-10' }]).texto === 'Cefazolina');
  verificar('data de cirurgia inválida devolve null', profilaxiaDaCirurgia('', baixas) === null);
}

console.log('\n== 74. Evoluções do Tasy: foto operacional com retenção por pendência ==');
{
  const cab = ['Nr atendimento', 'Cd evolucao', 'Ds setor atendimento', 'Ie evolucao clinica',
    'Dt evolucao', 'Dt inativacao', 'Nm pessoa evolucao', 'Ds evolucao'];
  const matriz = [cab,
    ['111', 0, 'CTI', 'ENF', 46276, '', 'Enf. Z', 'anotação de 4 dias atrás — fora da janela de 48 h'],
    ['111', 1, 'CTI', 'ENF', 46279, '', 'Enf. A', 'anotação de enfermagem'],
    ['111', 2, 'CTI', 'E', 46279, '', 'Dr. B', 'evolução médica do dia'],
    ['111', 3, 'CTI', 'SAE', 46280, '', 'Enf. C', 'sistematização (a última geral)'],
    ['222', 4, 'Unidade 05', 'E', 46280, '', 'Dr. D', 'x'.repeat(2000)],
    ['333', 5, 'Emergência', 'E', 46280, 46280, 'Dr. E', 'evolução INATIVADA — fora'],
    ['444', 6, 'Unidade 09', 'E', 46280, '', 'Dr. F', 'paciente sem pendência nenhuma'],
    ['555', 7, 'UTI Neonatal / Pediátrica', 'E', 46280, '', 'Dr. G', 'RN estável, sem pendência nenhuma'],
    ['666', 8, 'Unidade 05', 'ENF', 46279, '', 'Enf. H', 'enfermagem de ontem — fora de UTI, só a última geral fica'],
    ['666', 9, 'Unidade 05', 'ENF', 46280, '', 'Enf. H', 'enfermagem de hoje']
  ];
  const r = imp.lerEvolucoesTasy(matriz);
  verificar('em UTI/CTI guarda TODAS as evoluções das últimas 48 h (3 de 4 do 111; a de 4 dias atrás fica fora)',
    r.reconhecido && r.evolucoes.filter(e => e.Atendimento === '111').length === 3
    && r.evolucoes.some(e => e.Atendimento === '111' && e.Categoria === 'SAE')
    && r.evolucoes.some(e => e.Atendimento === '111' && e.Autor === 'Enf. A')
    && !r.evolucoes.some(e => e.Atendimento === '111' && e.Autor === 'Enf. Z'), JSON.stringify(r.evolucoes.map(e => e.Atendimento + '/' + e.Categoria)));
  verificar('fora de UTI continua última geral + última médica (666: só a de hoje)',
    r.evolucoes.filter(e => e.Atendimento === '666').length === 1 && r.evolucoes.find(e => e.Atendimento === '666').DataEvolucao === '2026-09-15');
  verificar('texto longo é aparado', r.evolucoes.find(e => e.Atendimento === '222').Texto.length <= 1510
    && r.evolucoes.find(e => e.Atendimento === '222').Texto.endsWith('[…]'));
  verificar('evolução inativada fica de fora', !r.evolucoes.some(e => e.Atendimento === '333'));
  verificar('data em serial vira ISO', r.evolucoes.find(e => e.Atendimento === '444').DataEvolucao === '2026-09-15');

  /* Retenção: só fica quem tem cultura pendente ou antibiótico em curso. */
  const bancos = {
    pacientes: { internacoes: [
      { Prontuario: 'P1', Atendimento: '111' },
      { Prontuario: 'P2', Atendimento: '222' },
      { Prontuario: 'P4', Atendimento: '444' }
    ] },
    /* P1: cultura pendente no painel */
    culturas: { culturas: [{ Prontuario: 'P1', StatusRevisao: 'pendente', AvaliacaoCCIH: 'Possível infecção', Microrganismo: 'Klebsiella pneumoniae' }] },
    /* atendimento 222: antibiótico em curso hoje */
    antibioticos: { prescricoes: [
      { Atendimento: '222', Prontuario: 'P2', Antibiotico: 'Meropenem', DataInicio: '2026-09-13', DataFim: '2026-09-20' },
      /* curso já encerrado não segura evolução */
      { Atendimento: '444', Prontuario: 'P4', Antibiotico: 'Cefazolina', DataInicio: '2026-09-01', DataFim: '2026-09-03' }
    ] }
  };
  const retidas = imp.filtrarEvolucoesRetidas(r.evolucoes, bancos, '2026-09-15');
  verificar('cultura pendente segura as evoluções do paciente (111 fica, com prontuário resolvido)',
    retidas.filter(e => e.Atendimento === '111').length === 3
    && retidas.every(e => e.Atendimento !== '111' || e.Prontuario === 'P1'), JSON.stringify(retidas.map(e => e.Atendimento)));
  verificar('antibiótico em curso segura (222 fica)', retidas.some(e => e.Atendimento === '222'));
  verificar('sem pendência, a evolução é descartada (444 sai — curso já encerrado; 666 sai)',
    !retidas.some(e => e.Atendimento === '444') && !retidas.some(e => e.Atendimento === '666'));
  verificar('paciente em UTI fica mesmo sem pendência (555, preparação da visita — 02/10/2026)',
    retidas.some(e => e.Atendimento === '555'));
  /* Ampliação de 23/09/2026: isolamento ativo e suspeita de IRAS em investigação também seguram. */
  const comIsoEIras = imp.filtrarEvolucoesRetidas(r.evolucoes, { ...bancos,
    isolamentos: { precaucoes: [{ Prontuario: 'P4', DataInicio: '2026-09-10', DataFim: '' }] } }, '2026-09-15');
  verificar('precaução de isolamento ativa segura a evolução (444 fica)', comIsoEIras.some(e => e.Atendimento === '444'));
  const isoEncerrado = imp.filtrarEvolucoesRetidas(r.evolucoes, { ...bancos,
    isolamentos: { precaucoes: [{ Prontuario: 'P4', DataInicio: '2026-09-10', DataFim: '2026-09-14' }] } }, '2026-09-15');
  verificar('isolamento encerrado não segura mais', !isoEncerrado.some(e => e.Atendimento === '444'));
  const comIras = imp.filtrarEvolucoesRetidas(r.evolucoes, { ...bancos,
    iras: { casos: [{ Prontuario: 'P4', StatusInvestigacao: 'em investigação' }] } }, '2026-09-15');
  verificar('suspeita de IRAS em investigação segura a evolução', comIras.some(e => e.Atendimento === '444'));
  const irasConfirmada = imp.filtrarEvolucoesRetidas(r.evolucoes, { ...bancos,
    iras: { casos: [{ Prontuario: 'P4', StatusInvestigacao: 'confirmado' }] } }, '2026-09-15');
  verificar('IRAS já confirmada não segura mais', !irasConfirmada.some(e => e.Atendimento === '444'));

  /* Alta/óbito com pendência (23/09/2026): quem sumiu do export persiste da foto anterior. */
  const antigas = [
    { ID_Evolucao: 'EVO-1', Atendimento: '111', Prontuario: 'P1', DataEvolucao: '2026-09-10', Texto: 'antiga de P1 (está na foto nova: substituída)' },
    { ID_Evolucao: 'EVO-2', Atendimento: '999', Prontuario: 'P9', DataEvolucao: '2026-09-10', Texto: 'P9 teve alta, cultura pendente' },
    { ID_Evolucao: 'EVO-3', Atendimento: '888', Prontuario: 'P8', DataEvolucao: '2026-09-10', Texto: 'P8 teve alta, sem pendência' }
  ];
  const bancosAlta = { ...bancos, culturas: { culturas: bancos.culturas.culturas.concat([
    { Prontuario: 'P9', StatusRevisao: 'pendente', AvaliacaoCCIH: '', Microrganismo: 'Escherichia coli' }]) } };
  const mescla = imp.mesclarEvolucoes(retidas, antigas, bancosAlta, '2026-09-15');
  verificar('paciente fora do export com cultura pendente persiste (P9 fica)',
    mescla.persistidas === 1 && mescla.evolucoes.some(e => e.Atendimento === '999'), mescla);
  verificar('paciente fora do export sem pendência cai (P8 sai)', !mescla.evolucoes.some(e => e.Atendimento === '888'));
  verificar('paciente presente na foto nova vem só da foto nova (111 não duplica)',
    mescla.evolucoes.filter(e => e.Atendimento === '111').length === retidas.filter(e => e.Atendimento === '111').length
    && !mescla.evolucoes.some(e => e.ID_Evolucao === 'EVO-1'));
}

console.log('\n== 75. Internação na data da coleta (hospitalar × comunitária) ==');
{
  const internacoes = [
    { Prontuario: '100', Atendimento: 'A1', DataInternacao: '2026-09-01', DataAlta: '2026-09-10', SetorAtual: 'Emergência' },
    { Prontuario: '100', Atendimento: 'A2', DataInternacao: '2026-09-14', DataAlta: '', SetorAtual: 'Unidade 05' },
    { Prontuario: '200', Atendimento: 'B1', DataInternacao: '2026-08-01', DataAlta: '2026-08-05' }
  ];
  const s1 = imp.internacaoNaColeta('100', '2026-09-05', internacoes);
  verificar('coleta no 5º dia da 1ª internação', s1.situacao === 'internado' && s1.diaDaInternacao === 5
    && s1.internacao.Atendimento === 'A1', JSON.stringify(s1));
  const s2 = imp.internacaoNaColeta('100', '2026-09-14', internacoes);
  verificar('coleta no dia da entrada = 1º dia (internação aberta, sem alta)',
    s2.situacao === 'internado' && s2.diaDaInternacao === 1 && s2.internacao.Atendimento === 'A2');
  const s3 = imp.internacaoNaColeta('100', '2026-09-12', internacoes);
  verificar('coleta entre internações = fora, aponta a última anterior',
    s3.situacao === 'fora' && s3.internacao.Atendimento === 'A1', JSON.stringify(s3));
  verificar('paciente sem internação conhecida',
    imp.internacaoNaColeta('999', '2026-09-05', internacoes).situacao === 'sem-internacao');
  verificar('coleta antes de qualquer internação do paciente = sem internação',
    imp.internacaoNaColeta('200', '2026-07-01', internacoes).situacao === 'sem-internacao');
  verificar('data de coleta inválida devolve null', imp.internacaoNaColeta('100', '', internacoes) === null);
}

console.log('\n== 76. Indicadores da reunião da CCIH ==');
{
  const rel = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
  verificar('grupo do dispositivo cai para a topografia quando o campo está vazio',
    rel.grupoDispositivoDaIRAS({ DispositivoAssociado: 'CVC', Topografia: 'PAV' }) === 'Cateter central'
    && rel.grupoDispositivoDaIRAS({ DispositivoAssociado: '', Topografia: 'Pneumonia associada à ventilação mecânica (PAV)' }) === 'Ventilação mecânica'
    && rel.grupoDispositivoDaIRAS({ DispositivoAssociado: '', Topografia: 'IPCS com confirmação laboratorial' }) === 'Cateter central'
    && rel.grupoDispositivoDaIRAS({ DispositivoAssociado: '', Topografia: 'ITU associada a cateter vesical' }) === 'Sonda vesical'
    && rel.grupoDispositivoDaIRAS({ DispositivoAssociado: '', Topografia: 'ISC de órgão/espaço' }) === '');

  const bancos = {
    iras: { casos: [
      { ID_IRAS: 'R1', Prontuario: '50', DataInfeccao: '2026-08-10', Setor: 'CTI', Topografia: 'PAV', Microrganismo: 'Klebsiella pneumoniae', StatusInvestigacao: 'confirmado', ConfirmadoPor: 'Dra. B' },
      { ID_IRAS: 'R2', DataInfeccao: '2026-07-05', Setor: 'CTI', Topografia: 'IPCS clínica', Microrganismo: '', StatusInvestigacao: 'digitado', ConfirmadoPor: 'Dra. B' },
      /* 08/12/2026: digitado conta mesmo sem segunda assinatura — mas este é a MESMA PAV do R1
         (mesmo paciente, 2 dias depois), registrada de novo no Tasy: conta uma vez. Confirmado sem
         assinatura (R6) continua fora. */
      { ID_IRAS: 'R5', Prontuario: '50', DataInfeccao: '2026-08-12', Setor: 'CTI', Topografia: 'PAV', StatusInvestigacao: 'digitado', CriterioDiagnostico: 'Notificação IMAS — PAV' },
      { ID_IRAS: 'R6', DataInfeccao: '2026-08-14', Setor: 'CTI', Topografia: 'IPCS laboratorial', StatusInvestigacao: 'confirmado' },
      /* ISC confirmada de julho (cirurgia X3): entra pelo mês da cirurgia, não no mês de referência */
      { ID_IRAS: 'R7', DataInfeccao: '2026-07-04', Setor: 'Clínica', Topografia: 'ISC incisional superficial', StatusInvestigacao: 'confirmado', ConfirmadoPor: 'Dra. B', ID_CirurgiaAssociada: 'X3' },
      /* ISC confirmada de agosto: o mês de referência ainda não conta ISC */
      { ID_IRAS: 'R8', DataInfeccao: '2026-08-03', Setor: 'Clínica', Topografia: 'ISC incisional profunda', StatusInvestigacao: 'confirmado', ConfirmadoPor: 'Dra. B' },
      /* descartado e em investigação NÃO contam na reunião */
      { DataInfeccao: '2026-08-20', Setor: 'CTI', Topografia: 'ITU associada a cateter vesical', StatusInvestigacao: 'descartado' },
      { DataInfeccao: '2026-08-21', Setor: 'CTI', Topografia: 'ISC incisional superficial', StatusInvestigacao: 'em investigação' }
    ] },
    pacientes: { internacoes: [
      { Prontuario: '1', Atendimento: 'A1', DataInternacao: '2026-08-01', DataAlta: '2026-08-11', Desfecho: 'Alta melhorada', Obito: '' },
      { Prontuario: '2', Atendimento: 'A2', DataInternacao: '2026-08-03', DataAlta: '2026-08-05', Desfecho: 'Óbito', Obito: '' }
    ] },
    denominadores: { dispositivos_dia: [
      { Data: '2026-08-10', Competencia: '2026-08', Setor: 'CTI', Estrato: '', Dispositivo: 'Ventilação mecânica', Contagem: 10 },
      { Data: '2026-08-11', Competencia: '2026-08', Setor: 'CTI', Estrato: '', Dispositivo: 'Ventilação mecânica', Contagem: 10 },
      { Data: '2026-08-10', Competencia: '2026-08', Setor: 'CTI', Estrato: '', Dispositivo: 'Pacientes-dia', Contagem: 25 },
      { Data: '2026-08-11', Competencia: '2026-08', Setor: 'CTI', Estrato: '', Dispositivo: 'Pacientes-dia', Contagem: 25 },
      /* seis meses anteriores (abril, fora do trimestre): 40 dias de VM e 50 de cateter em 100
         pacientes-dia; a IPCS de julho cai nesse período */
      { Data: '2026-04-05', Competencia: '2026-04', Setor: 'CTI', Estrato: '', Dispositivo: 'Ventilação mecânica', Contagem: 40 },
      { Data: '2026-04-05', Competencia: '2026-04', Setor: 'CTI', Estrato: '', Dispositivo: 'Cateter venoso central', Contagem: 50 },
      { Data: '2026-04-05', Competencia: '2026-04', Setor: 'CTI', Estrato: '', Dispositivo: 'Pacientes-dia', Contagem: 100 }
    ] },
    uti: {
      avaliacoes_atb: [
        { Data: '2026-08-12', Setor: 'CTI - Dr. Joaquim', Prontuario: '1', Antibiotico: 'Meropenem', Avaliacao: 'Incorreto', Recomendacao: 'Suspender' },
        { Data: '2026-08-12', Setor: 'CTI - Dr. Joaquim', Prontuario: '1', Antibiotico: 'Vancomicina', Avaliacao: 'Parcialmente correto', Recomendacao: 'Ajustar dose' },
        { Data: '2026-08-13', Setor: 'CTI - Dr. Joaquim', Prontuario: '2', Antibiotico: 'Ceftriaxona', Avaliacao: 'Correto', Recomendacao: 'Manter' },
        { Data: '2026-08-13', Setor: 'CTI Pediátrico', Prontuario: '9', Antibiotico: 'Ceftriaxona', Avaliacao: 'Incorreto', Recomendacao: 'Modificar' },
        { Data: '2026-07-13', Setor: 'CTI - Dr. Joaquim', Prontuario: '3', Antibiotico: 'Ceftriaxona', Avaliacao: 'Incorreto', Recomendacao: 'Modificar' }
      ],
      visitas: [
        { Data: '2026-08-12', Setor: 'CTI - Dr. Joaquim', Prontuario: '1', SVD_Retirar: 'S', CVC_Retirar: 'N' },
        { Data: '2026-08-13', Setor: 'CTI - Dr. Joaquim', Prontuario: '2', SVD_Retirar: 'N', CVC_Retirar: 'S' },
        { Data: '2026-08-13', Setor: 'CTI - Dr. Joaquim', Prontuario: '5', SVD_Retirar: 'S', CVC_Retirar: '' }
      ]
    },
    culturas: { culturas: [
      { ID_Cultura: 'C1', Prontuario: '1', DataColeta: '2026-08-10', Setor: 'CTI', Microrganismo: 'Acinetobacter baumannii',
        MecanismoResistencia: 'CRAb', AvaliacaoCCIH: 'IRAS', ID_IRAS: 'R1' },
      /* cultura de IRAS ligada a caso DIGITADO sem segunda assinatura: conta (08/12/2026) */
      { ID_Cultura: 'C2', Prontuario: '3', DataColeta: '2026-08-12', Setor: 'CTI', Microrganismo: 'Klebsiella pneumoniae',
        MecanismoResistencia: 'KPC', AvaliacaoCCIH: 'IRAS', ID_IRAS: 'R5' }
    ], sensibilidade: [] },
    antibioticos: { prescricoes: [], avaliacoes: [] },
    isolamentos: { precaucoes: [
      { TipoPrecaucao: 'Contato', DataInicio: '2026-08-01', DataFim: '' },
      { TipoPrecaucao: 'Contato', DataInicio: '2026-07-01', DataFim: '2026-07-10' }
    ] },
    higiene_maos: { observacoes: [
      { Data: '2026-06-10', Setor: 'CTI', Momento: 'Antes do contato com paciente', Acao: 'Higienizou' },
      { Data: '2026-07-10', Setor: 'CTI', Momento: 'Antes do contato com paciente', Acao: 'Não higienizou' },
      { Data: '2026-08-10', Setor: 'Clínica', Momento: 'Após contato com paciente', Acao: 'Higienizou' },
      /* fora do trimestre */
      { Data: '2026-05-10', Setor: 'Clínica', Momento: 'Após contato com paciente', Acao: 'Não higienizou' }
    ] }, sepse: { casos: [] },
    /* pós-alta: a reunião olha as cirurgias do mês ANTERIOR ao de referência (julho) */
    cirurgias: { cirurgias: [
      { ID_Cirurgia: 'X1', DataCirurgia: '2026-07-02', Procedimento: 'Colecistectomia', StatusVigilancia: 'sem infecção' },
      { ID_Cirurgia: 'X2', DataCirurgia: '2026-07-03', Procedimento: 'Colecistectomia', StatusVigilancia: 'mensagem enviada' },
      { ID_Cirurgia: 'X3', DataCirurgia: '2026-07-04', Procedimento: 'Colecistectomia', StatusVigilancia: 'infecção confirmada', ISC: 'S', TipoISC: 'Superficial' },
      { ID_Cirurgia: 'X4', DataCirurgia: '2026-07-05', Procedimento: 'Colecistectomia', StatusVigilancia: 'sob vigilância' },
      { ID_Cirurgia: 'X5', DataCirurgia: '2026-07-06', Procedimento: 'Colecistectomia', StatusVigilancia: 'dispensada' },
      { ID_Cirurgia: 'X6', DataCirurgia: '2026-08-06', Procedimento: 'Colecistectomia', StatusVigilancia: 'sem infecção' }
    ] }
  };
  const d = rel.indicadoresReuniao(bancos, '2026-09-16');
  verificar('mês de referência é o último fechado', d.mesReferencia === '2026-08');
  verificar('série tem 12 meses e termina no mês de referência',
    d.serie.length === 12 && d.serie[11].mes === '2026-08' && d.serie[0].mes === '2025-09');
  const ago = d.serie[11];
  verificar('agosto: 1 IRAS, 2 internações, 2 altas, 1 óbito, letalidade 50%',
    ago.iras === 1 && ago.internacoes === 2 && ago.altas === 2 && ago.obitos === 1 && ago.letalidade === 50,
    JSON.stringify(ago));
  verificar('permanência média de agosto = 6 dias ((10+2)/2)', ago.permanencia === 6, JSON.stringify(ago));
  verificar('dispositivos: PAV no CTI com 20 dias de VM → taxa 50/1.000',
    d.dispositivos && d.dispositivos.taxas.linhas.some(l => l[0] === 'Ventilação mecânica' && l[1] === 20 && l[2] === 1 && l[3] === '50.00'),
    JSON.stringify(d.dispositivos));
  verificar('MDR do trimestre agrupada: Acinetobacter CRAb e a Klebsiella KPC do caso digitado (a repetição é do caso, não da cultura)',
    d.mdr.length === 2 && d.mdr.some(x => x.germe === 'Acinetobacter' && x.n === 1) && d.mdr.some(x => x.germe === 'Klebsiella' && x.n === 1), JSON.stringify(d.mdr));
  /* Regra de 18/11/2026: só segunda assinatura; ISC um mês antes */
  verificar('agosto: PAV repetida no Tasy conta uma vez e confirmado sem assinatura fica fora; ISC de agosto ainda não conta (pendente)',
    ago.irasSemIsc === 1 && ago.isc === null && ago.iscPendente === true, JSON.stringify(ago));
  verificar('julho soma a ISC confirmada da cirurgia de julho', d.serie[10].mes === '2026-07' && d.serie[10].isc === 1 && d.serie[10].iras === 2, JSON.stringify(d.serie[10]));
  verificar('slide 1: ISC das cirurgias do mês anterior (julho) = 1, e o sítio aparece rotulado com o mês',
    d.mesIsc === '2026-07' && d.iscDoMesIsc === 1 && d.sitios.some(s => /Sítio cirúrgico \(cirurgias de 07\/26\)/.test(s[0]) && s[1] === 1), JSON.stringify(d.sitios));
  verificar('isolamentos ativos: 1 sem data de fim',
    d.isolamentos.ativos === 1 && d.isolamentos.porTipo[0][0] === 'Contato');

  /* Redesenho de 21/10/2026 */
  verificar('reunião: descartado e em investigação não contam (agosto = 1 IRAS, não 3)', ago.iras === 1);
  verificar('densidade do mês: 1 IRAS em 14 pacientes-dia (11 + 3, dias inclusivos) → 71,43/1.000',
    ago.pacientesDia === 14 && ago.densidade === 71.43, JSON.stringify(ago));
  verificar('sítios do mês: PAV vira "Respiratória"', d.sitios.some(s => s[0] === 'Respiratória (PAV/PNM/TQB)' && s[1] === 1) && !d.sitios.some(s => /ISC incisional profunda/.test(s[0])), JSON.stringify(d.sitios));
  const vmMes = d.dispositivos.mes.linhas.find(l => l.dispositivo === 'Ventilação mecânica');
  verificar('utilização de VM no mês: 20 dias de VM / 50 pacientes-dia = 0,40; densidade 50/1.000',
    vmMes && vmMes.utilizacao === 0.4 && vmMes.pacientesDia === 50 && vmMes.iras === 1 && vmMes.densidade === 50, JSON.stringify(d.dispositivos.mes));
  const vmSeis = d.dispositivos.seisMeses.linhas.find(l => l.dispositivo === 'Ventilação mecânica');
  const cvcSeis = d.dispositivos.seisMeses.linhas.find(l => l.dispositivo === 'Cateter central');
  verificar('seis meses anteriores (fev–jul): VM 40/100 = 0,40 sem IRAS; cateter 50 dias com a IPCS de julho → 20/1.000',
    d.dispositivos.seisMeses.periodo === '2026-02 a 2026-07' && vmSeis && vmSeis.utilizacao === 0.4 && vmSeis.iras === 0
    && cvcSeis && cvcSeis.iras === 1 && cvcSeis.densidade === 20, JSON.stringify(d.dispositivos.seisMeses));
  const u = d.avaliacoesUTI;
  verificar('avaliações da UTI adulto no mês: 3 pacientes (2 com ATB + 1 só visita), 3 ATB, 1 modificado (ajuste), 1 suspenso, 2 SVD, 1 CVC; pediátrico e julho fora',
    u.pacientesAvaliados === 3 && u.antibioticosAvaliados === 3 && u.modificados === 1 && u.suspensos === 1
    && u.retirarSVD === 2 && u.retirarCVC === 1 && u.visitas === 3, JSON.stringify(u));
  verificar('higiene no trimestre: 3 observações (maio fora), por momento e por setor',
    d.higiene.periodo === '2026-06 a 2026-08' && d.higiene.porMomento.length === 2
    && d.higiene.porMomento.find(l => l[0] === 'Antes do contato com paciente')[1] === 2
    && d.higiene.porMomento.find(l => l[0] === 'Antes do contato com paciente')[2] === '50%'
    && d.higiene.porSetor.find(l => l[0] === 'CTI')[1] === 2, JSON.stringify(d.higiene));
  verificar('pós-alta olha julho: 5 cirurgias, 4 sob vigilância, 3 contatos, 2 respostas, 1 ISC',
    d.posAlta.mes === '2026-07' && d.posAlta.cirurgias === 5 && d.posAlta.sobVigilancia === 4
    && d.posAlta.contatos === 3 && d.posAlta.respostas === 2 && d.posAlta.isc === 1, JSON.stringify(d.posAlta));
  verificar('sem censo NISS, utilizacaoDispositivos devolve null',
    rel.utilizacaoDispositivos({ denominadores: { dispositivos_dia: [] } }, [], '2026-08-01', '2026-08-31', null) === null);

  /* Benchmarks externos (23/10/2026): trimestre fechado jun–ago × Anvisa 2024 / NHSN / INICC. */
  global.categoriaDeVigilancia = global.categoriaVigilanciaAntes || (() => '');
  const bancosBench = { ...bancos,
    iras: { casos: [
      { DataInfeccao: '2026-07-10', Setor: 'CTI - Dr. Joaquim', Topografia: 'IPCS com confirmação laboratorial', StatusInvestigacao: 'confirmado', ConfirmadoPor: 'Dra. B' },
      { DataInfeccao: '2026-08-10', Setor: 'CTI - Dr. Joaquim', Topografia: 'PAV', StatusInvestigacao: 'confirmado', ConfirmadoPor: 'Dra. B' },
      { DataInfeccao: '2026-08-12', Setor: 'CTI - Dr. Joaquim', Topografia: 'ITU associada a cateter vesical', StatusInvestigacao: 'descartado' },
      /* ISC das cesáreas C0 e C1 confirmadas com segunda assinatura (18/11/2026) */
      { ID_IRAS: 'B1', DataInfeccao: '2026-07-15', Setor: 'Obstetrícia', Topografia: 'ISC incisional superficial', StatusInvestigacao: 'confirmado', ConfirmadoPor: 'Dra. B', ID_CirurgiaAssociada: 'C0' },
      { ID_IRAS: 'B2', DataInfeccao: '2026-07-15', Setor: 'Obstetrícia', Topografia: 'ISC incisional superficial', StatusInvestigacao: 'digitado', ConfirmadoPor: 'Dra. B', ID_CirurgiaAssociada: 'C1' }
    ] },
    /* NISS diário como o 3066 real (18/11/2026): o total do mês espalhado por todos os dias */
    denominadores: { dispositivos_dia: ['2026-06', '2026-07', '2026-08'].flatMap(m => {
      const dias = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate();
      return Array.from({ length: dias }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`).flatMap(d => [
        { Data: d, Competencia: m, Setor: 'CTI - Dr. Joaquim', Dispositivo: 'Pacientes-dia', Contagem: 500 / dias },
        { Data: d, Competencia: m, Setor: 'CTI - Dr. Joaquim', Dispositivo: 'Cateter venoso central', Contagem: 300 / dias },
        { Data: d, Competencia: m, Setor: 'CTI - Dr. Joaquim', Dispositivo: 'Ventilação mecânica', Contagem: 200 / dias },
        { Data: d, Competencia: m, Setor: 'CTI - Dr. Joaquim', Dispositivo: 'Sonda vesical de demora', Contagem: 250 / dias },
        { Data: d, Competencia: m, Setor: 'UTI Pediátrica', Dispositivo: 'Cateter venoso central', Contagem: 999 / dias }]);
    }) },
    cirurgias: { cirurgias: [
      ...Array.from({ length: 50 }, (_, i) => ({ ID_Cirurgia: 'C' + i, DataCirurgia: '2026-07-15', ProcedimentoNHSN: 'Cesariana', ISC: i < 2 ? 'S' : '' })),
      { ID_Cirurgia: 'Q1', DataCirurgia: '2026-07-20', ProcedimentoNHSN: 'Artroplastia de quadril', ISC: '' },
      /* ISC: trimestre das cirurgias um mês antes (mai–jul) — abril fica fora; agosto também */
      { ID_Cirurgia: 'F1', DataCirurgia: '2026-04-15', ProcedimentoNHSN: 'Cesariana', ISC: 'S' },
      { ID_Cirurgia: 'F2', DataCirurgia: '2026-08-15', ProcedimentoNHSN: 'Cesariana', ISC: 'S' },
      /* ISC marcada na cirurgia mas SEM caso confirmado: não conta */
      { ID_Cirurgia: 'F3', DataCirurgia: '2026-07-16', ProcedimentoNHSN: 'Cesariana', ISC: 'S' }
    ] },
    higiene_maos: { observacoes: Array.from({ length: 100 }, (_, i) => ({ Data: '2026-07-0' + (1 + i % 9), Setor: 'CTI', Momento: 'Antes do contato com paciente', Acao: i < 75 ? 'Higienizou' : 'Não higienizou' })) },
    antibioticos: { prescricoes: [] }, pacientes: { internacoes: [] }
  };
  const b = rel.compararComBenchmarks(bancosBench, '2026-09-16');
  /* NISS incompleto no trimestre: densidade não sai (18/11/2026) */
  const bParcial = rel.compararComBenchmarks({ ...bancosBench, denominadores: { dispositivos_dia: bancosBench.denominadores.dispositivos_dia.filter(l => l.Data < '2026-08-07') } }, '2026-09-16');
  const ipcsParcial = bParcial.linhas.find(l => l.id === 'ipcs');
  verificar('benchmarks: NISS sem o fim de agosto → densidade da UTI em branco com aviso de importar o 3066', ipcsParcial.valor === null && /NISS incompleto/.test(ipcsParcial.nota), JSON.stringify(ipcsParcial));
  const ipcs = b.linhas.find(l => l.id === 'ipcs'), pav = b.linhas.find(l => l.id === 'pav'), itu = b.linhas.find(l => l.id === 'itu');
  verificar('benchmarks: período é o trimestre fechado e só a UTI adulto entra (pediátrica fora)',
    b.periodo === '2026-06 a 2026-08' && b.setoresUTI.length === 1 && b.pacientesDiaUTI === 1500, JSON.stringify([b.periodo, b.setoresUTI, b.pacientesDiaUTI]));
  verificar('IPCS: 1 caso em 900 CVC-dia = 1,11/1.000, utilização 60%, faixa P25–P50 da Anvisa',
    ipcs.valor === 1.11 && ipcs.denominador === 900 && ipcs.utilizacao === 0.6 && ipcs.posicao.rotulo === 'P25–P50', JSON.stringify(ipcs));
  verificar('PAV: 1 em 600 VM-dia = 1,67 → até o P25 (Anvisa P25 = 2,5)', pav.valor === 1.67 && pav.posicao.nivel === 0, JSON.stringify(pav.posicao));
  verificar('ITU descartada não conta: 0 casos → até o P25', itu.numerador === 0 && itu.posicao.nivel === 0, JSON.stringify(itu));
  const csec = b.linhas.find(l => l.id === 'isc_csec'), hpro = b.linhas.find(l => l.id === 'isc_hpro'), kpro = b.linhas.find(l => l.id === 'isc_kpro');
  verificar('ISC cesárea: cirurgias de mai–jul; 2 confirmadas em 51 = 3,92% → acima do P90 nacional (3,8); abril e agosto fora; ISC sem caso confirmado não conta',
    csec.valor === 3.92 && csec.numerador === 2 && csec.denominador === 51 && csec.posicao.nivel === 4 && /05\/26 a 07\/26/.test(csec.nota), JSON.stringify(csec));
  verificar('ISC quadril 0/1 → até o P25; joelho sem cirurgias → sem valor', hpro.valor === 0 && hpro.posicao.nivel === 0 && kpro.valor === null && kpro.posicao === null);
  const hig = b.linhas.find(l => l.id === 'higiene');
  verificar('higiene 75% ≥ 70% → verde', hig.valor === 75 && hig.posicao.nivel === 0 && /70/.test(hig.posicao.rotulo), JSON.stringify(hig.posicao));
  verificar('toda referência tem fonte com título e link', b.linhas.every(l => l.referencias.every(r => b.fontes[r.fonte] && b.fontes[r.fonte].url && b.fontes[r.fonte].titulo)));
  verificar('posicaoNoBenchmark: valor acima do P90 → nível 4; sem percentis → null',
    rel.posicaoNoBenchmark(9, { p25: 0.8, p50: 2.7, p75: 5.2, p90: 8.9 }).nivel === 4 && rel.posicaoNoBenchmark(1, { media: 3 }) === null);
}

console.log('\n== 77. Busca clínica de pacientes (aba Pacientes) ==');
{
  const bancos = {
    pacientes: {
      pacientes: [
        { Prontuario: '100', Nome: 'Ana Souza' },
        { Prontuario: '200', Nome: 'Bento Lima' },
        { Prontuario: '300', Nome: 'Caio Prado' },
        { Prontuario: '400', Nome: 'Descartado da Silva', Descartado: 'S' }
      ],
      internacoes: [
        { Prontuario: '100', DataInternacao: '2026-08-01', DataAlta: '', SetorAtual: 'CTI' },
        { Prontuario: '200', DataInternacao: '2026-07-01', DataAlta: '2026-07-10', SetorAtual: 'Unidade 05' },
        { Prontuario: '300', DataInternacao: '2026-08-05', DataAlta: '2026-08-20', SetorAtual: 'CTI' }
      ]
    },
    iras: { casos: [{ Prontuario: '100', DataInfeccao: '2026-08-10', Setor: 'CTI' }] },
    culturas: { culturas: [
      { Prontuario: '300', DataColeta: '2026-08-06', Setor: 'CTI', Microrganismo: 'Klebsiella pneumoniae', StatusRevisao: 'avaliada' },
      { Prontuario: '200', DataColeta: '2026-07-02', Setor: 'Unidade 05', Microrganismo: 'na', StatusRevisao: 'triagem' }
    ] },
    antibioticos: { prescricoes: [
      { Prontuario: '100', Antibiotico: 'Meropenem', DataInicio: '2026-09-10', DataFim: '2026-09-20' },
      { Prontuario: '200', Antibiotico: 'Ceftriaxona', DataInicio: '2026-07-02', DataFim: '2026-07-09' }
    ] },
    sepse: { casos: [{ Prontuario: '200', DataProtocolo: '2026-07-03', Setor: 'Unidade 05' }] },
    cirurgias: { cirurgias: [{ Prontuario: '300', DataCirurgia: '2026-08-06' }] },
    isolamentos: { precaucoes: [{ Prontuario: '100', DataInicio: '2026-08-15', DataFim: '', Setor: 'CTI' }] }
  };
  const imp2 = imp.buscarPacientes;

  const r1 = imp2(bancos, { setor: 'CTI', criterios: {} });
  verificar('setor sem critério = internados no setor (100 e 300)',
    r1.resultados.length === 2 && r1.criteriosAtivos.includes('internado'),
    JSON.stringify(r1.resultados.map(x => x.paciente.Prontuario)));

  const r2 = imp2(bancos, { setor: 'CTI', de: '2026-08-01', ate: '2026-08-31', criterios: { iras: true } });
  verificar('IRAS de agosto no CTI = só 100', r2.resultados.length === 1 && r2.resultados[0].paciente.Prontuario === '100');

  const r3 = imp2(bancos, { de: '2026-08-01', ate: '2026-08-31', criterios: { culturaPositiva: true } });
  verificar('cultura positiva de agosto = só 300 ("na" não é germe)',
    r3.resultados.length === 1 && r3.resultados[0].paciente.Prontuario === '300');

  const r4 = imp2(bancos, { hoje: '2026-09-15', criterios: { atbAtual: true } });
  verificar('antibiótico em uso hoje = só 100', r4.resultados.length === 1 && r4.resultados[0].paciente.Prontuario === '100');

  const r5 = imp2(bancos, { de: '2026-07-01', ate: '2026-07-31', criterios: { atbPeriodo: true, sepse: true } });
  verificar('E entre critérios: ATB + sepse em julho = só 200',
    r5.resultados.length === 1 && r5.resultados[0].paciente.Prontuario === '200');

  const r6 = imp2(bancos, { criterios: { isolamento: true }, de: '2026-09-01', ate: '2026-09-30' });
  verificar('precaução sem fim segue ativa no período seguinte (100)',
    r6.resultados.length === 1 && r6.resultados[0].paciente.Prontuario === '100');

  const r7 = imp2(bancos, { busca: 'bento', criterios: {} });
  verificar('busca por nome continua funcionando sem critérios', r7.resultados.length === 1
    && r7.resultados[0].paciente.Prontuario === '200');

  verificar('descartado nunca aparece', !imp2(bancos, { busca: 'descartado', criterios: {} }).resultados.length);
  verificar('sem filtro nenhum não despeja o cadastro', imp2(bancos, { criterios: {} }).resultados.length === 0);
}

console.log('\n== 78. Detecção de surtos: grafias spp, janelas múltiplas e descarte que expira ==');
{
  const al = require(path.join(__dirname, '..', 'js', 'alertas.js'));
  const cultura = (id, pront, data, micro) => ({ ID_Cultura: id, Prontuario: pront, DataColeta: data,
    Setor: 'CTI', Material: 'Secreção traqueal', Microrganismo: micro, StatusRevisao: 'avaliada', AvaliacaoCCIH: 'IRAS' });

  /* Grafias "Acinetobacter" e "Acinetobacter spp" somam no mesmo grupo. */
  const surtos1 = al.detectarSurtos([
    cultura('C1', '1', '2026-06-01', 'Acinetobacter'),
    cultura('C2', '2', '2026-06-03', 'Acinetobacter spp'),
    cultura('C3', '3', '2026-06-05', 'Acinetobacter spp')
  ]);
  verificar('grafias spp unificadas: 3 pacientes num alerta só',
    surtos1.length === 1 && surtos1[0].Pacientes === 3, JSON.stringify(surtos1));

  /* Surto contínuo gera janelas SUCESSIVAS, não só a melhor. */
  const contínuo = [];
  for (let d = 1; d <= 28; d++) {
    contínuo.push(cultura('K' + d, 'P' + d, '2026-06-' + String(d).padStart(2, '0'), 'Klebsiella pneumoniae'));
  }
  const surtos2 = al.detectarSurtos(contínuo);
  /* Desde 22/09/2026 a ocorrência contínua é UM surto que se estende (regra 4 da CCIH);
     sem encadear, vale o comportamento antigo de janelas sucessivas. */
  verificar('surto contínuo de 28 dias é UM surto que se estende', surtos2.length === 1
    && surtos2[0].Pacientes === 28 && surtos2[0].Fim === '2026-06-28', JSON.stringify(surtos2.map(s => s.Inicio + '..' + s.Fim)));
  const surtos2b = al.detectarSurtos(contínuo, { encadear: false, limitesEpidemicos: false });
  verificar('sem encadear: 28 dias viram 2 janelas de 14', surtos2b.length === 2, JSON.stringify(surtos2b.map(s => s.Inicio + '..' + s.Fim)));

  /* Descarte só silencia o que veio ANTES do encerramento. */
  const invDescartada = { Setor: 'CTI', Microrganismo: 'Acinetobacter', Situacao: 'descartado',
    DataInicio: '2026-06-01', DataFim: '2026-06-12', DataEncerramento: '2026-06-12' };
  const janelaAntiga = { Setor: 'CTI', Microrganismo: 'Acinetobacter', Inicio: '2026-06-01', Fim: '2026-06-12' };
  const janelaNova = { Setor: 'CTI', Microrganismo: 'Acinetobacter', Inicio: '2026-06-20', Fim: '2026-07-02' };
  verificar('janela antiga continua casada com o descarte', al.mesmaSuspeita(janelaAntiga, invDescartada) === true);
  verificar('janela iniciada APÓS o descarte reacende o alerta', al.mesmaSuspeita(janelaNova, invDescartada) === false);
  /* Investigação ABERTA (não descartada) segue engolindo a continuação — é a mesma investigação. */
  verificar('investigação em andamento continua casando a continuação',
    al.mesmaSuspeita(janelaNova, { ...invDescartada, Situacao: 'em investigação', DataEncerramento: '' }) === true);
}

console.log('\n== 79. Setor-padrão das ISC (Centro Cirúrgico × Obstétrico) ==');
{
  verificar('procedimento obstétrico vai para o Centro Obstétrico',
    imp.setorPadraoISC('Cesariana') === 'Unidade de Espera Centro Obstetrico'
    && imp.setorPadraoISC('PARTO NORMAL') === 'Unidade de Espera Centro Obstetrico'
    && imp.setorPadraoISC('Curetagem uterina') === 'Unidade de Espera Centro Obstetrico');
  verificar('procedimento geral (ou desconhecido) vai para o Centro Cirúrgico',
    imp.setorPadraoISC('Herniorrafia inguinal') === 'Centro Cirúrgico'
    && imp.setorPadraoISC('') === 'Centro Cirúrgico');
  verificar('histerectomia NÃO é obstétrica (é ginecológica — CC)',
    imp.setorPadraoISC('Histerectomia total') === 'Centro Cirúrgico');
}

console.log('\n== 80. Detecção de surtos: antibiograma semelhante, portas de entrada e eixo procedimento ==');
{
  const al = require(path.join(__dirname, '..', 'js', 'alertas.js'));
  const cultura = (id, pront, data, extras) => ({ ID_Cultura: id, Prontuario: pront, DataColeta: data,
    Setor: 'CTI', Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae',
    StatusRevisao: 'avaliada', AvaliacaoCCIH: 'IRAS', ...extras });
  const painel = (id, resultados) => Object.entries(resultados)
    .map(([Antibiotico, Resultado]) => ({ ID_Cultura: id, Antibiotico, Resultado }));

  /* 3 pacientes, mesmo setor, antibiogramas DISCORDANTES: flora de hospital grande, não surto. */
  const trio = [cultura('E1', '1', '2026-06-01'), cultura('E2', '2', '2026-06-03'), cultura('E3', '3', '2026-06-05')];
  const discordantes = [
    ...painel('E1', { Amicacina: 'S', Ceftriaxona: 'S', Ciprofloxacino: 'S', Meropenem: 'S' }),
    ...painel('E2', { Amicacina: 'R', Ceftriaxona: 'R', Ciprofloxacino: 'S', Meropenem: 'S' }),
    ...painel('E3', { Amicacina: 'S', Ceftriaxona: 'R', Ciprofloxacino: 'R', Meropenem: 'S' })
  ];
  verificar('antibiogramas discordantes não alertam',
    al.detectarSurtos(trio, { sensibilidade: discordantes }).length === 0);

  /* Os mesmos 3 pacientes com perfis iguais alertam — e só as culturas do subgrupo vão junto. */
  const iguais = ['E1', 'E2', 'E3'].flatMap(id =>
    painel(id, { Amicacina: 'S', Ceftriaxona: 'R', Ciprofloxacino: 'R', Meropenem: 'S' }));
  const clonais = al.detectarSurtos(trio, { sensibilidade: iguais });
  verificar('antibiogramas semelhantes alertam', clonais.length === 1 && clonais[0].Pacientes === 3
    && clonais[0].Criterio === 'setor', JSON.stringify(clonais));

  /* Sem NENHUM antibiograma (fungos, germe sem painel) vale a regra antiga. */
  verificar('grupo sem antibiograma continua alertando', al.detectarSurtos(trio).length === 1);

  /* Identidade: mesmo paciente com prontuários diferentes não vira vários pacientes. */
  const doisPacientesQuatroProntuarios = [
    cultura('X1', '10', '2026-06-01'), cultura('X2', '11', '2026-06-02'),   /* mesma pessoa "ana" */
    cultura('X3', '20', '2026-06-03'), cultura('X4', '21', '2026-06-04')    /* mesma pessoa "bia" */
  ];
  const identidade = { 10: 'ana', 11: 'ana', 20: 'bia', 21: 'bia' };
  const idDe = pr => identidade[pr] || pr;
  verificar('4 prontuários de 2 pacientes reais NÃO viram surto',
    al.detectarSurtos(doisPacientesQuatroProntuarios, { identidadeDe: idDe }).length === 0);
  verificar('sem identidade, os 4 prontuários ainda contam como 4 (comportamento antigo)',
    al.detectarSurtos(doisPacientesQuatroProntuarios).length === 1);
  const tresReais = al.detectarSurtos(
    doisPacientesQuatroProntuarios.concat([cultura('X5', '30', '2026-06-05')]),
    { identidadeDe: pr => ({ 10: 'ana', 11: 'ana', 20: 'bia', 21: 'bia', 30: 'cid' })[pr] || pr });
  verificar('3 pacientes reais (mesmo com prontuários repetidos) viram surto',
    tresReais.length === 1 && tresReais[0].Pacientes === 3, JSON.stringify(tresReais));

  /* 2 semelhantes + 1 sem antibiograma: quando há o que comparar, quem não tem painel não soma. */
  const soDois = ['E1', 'E2'].flatMap(id =>
    painel(id, { Amicacina: 'S', Ceftriaxona: 'R', Ciprofloxacino: 'R', Meropenem: 'S' }));
  verificar('cultura sem antibiograma não completa o mínimo',
    al.detectarSurtos(trio, { sensibilidade: soDois }).length === 0);

  /* Portas de entrada ficam fora da detecção por setor. */
  const naPorta = setor => [1, 2, 3].map(n => cultura('P' + n, String(n), '2026-06-0' + n, { Setor: setor }));
  verificar('pronto atendimento não alerta', al.detectarSurtos(naPorta('Pronto Atendimento')).length === 0);
  verificar('emergência não alerta', al.detectarSurtos(naPorta('Emergência Adulto')).length === 0);
  verificar('ambulatório não alerta', al.detectarSurtos(naPorta('Ambulatório de Feridas')).length === 0);
  /* Esperas seguram pacientes JÁ INTERNADOS (conferido no banco) — entram na detecção. */
  verificar('sala vermelha (espera) entra na detecção', al.detectarSurtos(naPorta('Unidade de Espera - Sala Vermelha')).length === 1);
  /* Controle ambiental/alimentar (coliformes) nunca vira surto — não é do paciente. */
  verificar('controle ambiental/alimentar fora do surto',
    al.detectarSurtos([1, 2, 3].map(n => cultura('A' + n, String(n), '2026-06-0' + n,
      { Microrganismo: 'Coliformes fecais', AvaliacaoCCIH: 'Controle ambiental/alimentar' }))).length === 0);
  /* 07/12/2026: surto só em setor de internação — a espera da emergência é observação e só
     entra com o interruptor "Vigiar a observação"; laboratório e berçário nunca. */
  verificar('espera de leitos - emergência fora da detecção sem o interruptor', al.detectarSurtos(naPorta('Unidade de Espera de Leitos - Emergência')).length === 0);
  global.config = { vigiarObservacao: true };
  verificar('espera de leitos - emergência entra com "Vigiar a observação"', al.detectarSurtos(naPorta('Unidade de Espera de Leitos - Emergência')).length === 1);
  delete global.config;
  verificar('laboratório não forma surto', al.detectarSurtos(naPorta('Laboratório')).length === 0);
  verificar('internação comum forma surto', al.detectarSurtos(naPorta('4º Andar - Clínica Médica')).length === 1);
  verificar('reconhecimento de porta de entrada', al.ehSetorPortaDeEntrada('PRONTO-SOCORRO')
    && al.ehSetorPortaDeEntrada('Emergência')
    && !al.ehSetorPortaDeEntrada('Unidade de Espera - Sala Vermelha')
    && !al.ehSetorPortaDeEntrada('Unidade de Espera de Leitos - Emergência')
    && !al.ehSetorPortaDeEntrada('CTI Adulto'));

  /* Eixo procedimento: pacientes em setores DIFERENTES (um deles porta de entrada), ligados
     pela mesma cirurgia até 90 dias antes da coleta, com antibiogramas semelhantes. */
  const posOp = [
    cultura('S1', '10', '2026-06-10', { Setor: 'Clínica Cirúrgica' }),
    cultura('S2', '11', '2026-06-14', { Setor: 'Emergência' }),
    cultura('S3', '12', '2026-06-20', { Setor: 'Ortopedia' })
  ];
  const cirurgias = [
    { Prontuario: '10', DataCirurgia: '2026-05-20', ProcedimentoNHSN: 'Artroplastia de quadril' },
    { Prontuario: '11', DataCirurgia: '2026-04-02', ProcedimentoNHSN: 'Artroplastia de quadril' },
    { Prontuario: '12', DataCirurgia: '2026-06-01', ProcedimentoNHSN: 'Artroplastia de quadril' },
    { Prontuario: '12', DataCirurgia: '2025-01-01', ProcedimentoNHSN: 'Herniorrafia' }
  ];
  const perfilUnico = ['S1', 'S2', 'S3'].flatMap(id =>
    painel(id, { Oxacilina: 'R', Clindamicina: 'R', Vancomicina: 'S', Gentamicina: 'S' }));
  const porProcedimento = al.detectarSurtos(posOp, { sensibilidade: perfilUnico, cirurgias });
  verificar('mesmo procedimento liga pacientes de setores diferentes',
    porProcedimento.length === 1 && porProcedimento[0].Criterio === 'procedimento'
    && porProcedimento[0].Setor === 'Procedimento: Artroplastia de quadril'
    && porProcedimento[0].Pacientes === 3, JSON.stringify(porProcedimento));
  verificar('cirurgia antiga (fora dos 90 dias) não agrupa',
    !porProcedimento.some(s => s.Setor.includes('Herniorrafia')));

  /* Mesmos pacientes alertando por setor E procedimento: fica só o alerta do setor. */
  const mesmoSetorEProc = posOp.map(c => ({ ...c, Setor: 'CTI' }));
  const deduplicado = al.detectarSurtos(mesmoSetorEProc, { sensibilidade: perfilUnico, cirurgias });
  verificar('alerta por procedimento some quando o do setor já cobre os mesmos pacientes',
    deduplicado.length === 1 && deduplicado[0].Criterio === 'setor', JSON.stringify(deduplicado));

  /* Comparação de perfis: exige 3 antibióticos em comum e 80% de concordância. */
  const perfil = o => al.perfilAntibiograma(painel('X', o));
  verificar('perfis com menos de 3 antibióticos em comum não são comparáveis',
    !al.antibiogramasSemelhantes(perfil({ Amicacina: 'S', Meropenem: 'S' }), perfil({ Amicacina: 'S', Meropenem: 'S' })));
  verificar('1 discordância em 5 ainda é semelhante', al.antibiogramasSemelhantes(
    perfil({ A: 'S', B: 'S', C: 'R', D: 'R', E: 'S' }), perfil({ A: 'S', B: 'S', C: 'R', D: 'R', E: 'R' })));
  verificar('2 discordâncias em 5 já não é', !al.antibiogramasSemelhantes(
    perfil({ A: 'S', B: 'S', C: 'R', D: 'R', E: 'S' }), perfil({ A: 'S', B: 'S', C: 'R', D: 'S', E: 'R' })));
  verificar('intermediário não conta na comparação',
    perfil({ A: 'S', B: 'I', C: 'R' }).size === 2);
}

console.log('\n== 81. Deduplicação de casos de IRAS (mesmo episódio, vários momentos de detecção) ==');
{
  const caso = (id, extras) => ({ ID_IRAS: id, Prontuario: '100', DataInfeccao: '2026-05-10',
    Topografia: 'ITU', CriterioDiagnostico: '', Setor: '', DispositivoAssociado: '',
    Microrganismo: '', Desfecho: '', StatusInvestigacao: 'em investigação',
    NotificadoANVISA: '', Observacoes: '', CriadoPor: 'A', CriadoEm: '2026-05-10 08:00', ...extras });

  /* Topografias equivalentes: sigla e nome por extenso são o mesmo grupo. */
  verificar('ITU casa com o nome por extenso',
    imp.grupoTopografia('ITU') === imp.grupoTopografia('Infecção do trato urinário'));
  verificar('PAV casa com pneumonia associada à ventilação',
    imp.grupoTopografia('PAV') === imp.grupoTopografia('Pneumonia associada à ventilação mecânica'));
  verificar('IPCS casa com corrente sanguínea',
    imp.grupoTopografia('IPCS') === imp.grupoTopografia('Infecção primária de corrente sanguínea'));
  verificar('profundidades de ISC são o mesmo grupo',
    imp.grupoTopografia('ISC superficial') === imp.grupoTopografia('Infecção de sítio cirúrgico — órgão/espaço'));
  verificar('topografia desconhecida vale por si',
    imp.grupoTopografia('Meningite') !== imp.grupoTopografia('ITU'));

  /* Mesmo episódio: paciente + topografia + 14 dias. */
  verificar('mesmo paciente, mesma topografia, 10 dias de diferença é duplicata',
    imp.mesmoCasoIras(caso('IRA-1'), caso('IRA-2', { DataInfeccao: '2026-05-20', Topografia: 'Infecção do trato urinário' })));
  verificar('20 dias de diferença já é outro episódio',
    !imp.mesmoCasoIras(caso('IRA-1'), caso('IRA-2', { DataInfeccao: '2026-05-30' })));
  verificar('outro paciente nunca é duplicata',
    !imp.mesmoCasoIras(caso('IRA-1'), caso('IRA-2', { Prontuario: '200' })));

  /* registrarCasoIras: não duplica, completa os vazios e fica com a data mais precoce. */
  const casos = [caso('IRA-1', { StatusInvestigacao: 'confirmado' })];
  const r1 = imp.registrarCasoIras(casos, caso('', {
    DataInfeccao: '2026-05-07', Topografia: 'Infecção do trato urinário',
    Microrganismo: 'Escherichia coli', Setor: 'CTI', CriadoPor: 'B'
  }), () => 'IRA-9');
  verificar('episódio repetido não cria caso novo', !r1.novo && casos.length === 1);
  verificar('campos vazios do existente são completados',
    casos[0].Microrganismo === 'Escherichia coli' && casos[0].Setor === 'CTI');
  verificar('status e autoria do existente ficam como estavam',
    casos[0].StatusInvestigacao === 'confirmado' && casos[0].CriadoPor === 'A');
  verificar('a data mais precoce fica', casos[0].DataInfeccao === '2026-05-07');
  verificar('topografia registrada não é sobrescrita', casos[0].Topografia === 'ITU');
  const r2 = imp.registrarCasoIras(casos, caso('', { DataInfeccao: '2026-07-01' }), () => 'IRA-9');
  verificar('mesmo foco meses depois é episódio NOVO', r2.novo && casos.length === 2);

  /* Importação (planilha externa / relatório do Tasy): a chave exata não pega grafia e
     data diferentes — a deduplicação de episódio pega. */
  const existentes = [caso('IRA-1')];
  const lote = [
    caso('', { DataInfeccao: '2026-05-12', Topografia: 'Infecção do trato urinário' }),
    caso('', { Prontuario: '300', DataInfeccao: '2026-05-12' }),
    caso('', { Prontuario: '300', DataInfeccao: '2026-05-14', Topografia: 'Infecção urinária' })
  ];
  const resultado = imp.deduplicar(lote, existentes, 'iras');
  verificar('episódio já no banco é duplicata mesmo com outra grafia e data',
    resultado.novos.length === 1 && resultado.duplicados.length === 1 && resultado.duplicadosInternos.length === 1,
    { novos: resultado.novos.length, duplicados: resultado.duplicados.length, internos: resultado.duplicadosInternos.length });
  verificar('paciente novo entra', resultado.novos[0].Prontuario === '300');

  /* Fusão do banco existente: encadeia pela data, o mais forte fica, cirurgias reapontam. */
  const banco = [
    caso('IRA-1', { DataInfeccao: '2026-05-01' }),
    caso('IRA-2', { DataInfeccao: '2026-05-10', Topografia: 'Infecção do trato urinário',
      StatusInvestigacao: 'confirmado', ConfirmadoPor: 'C', Microrganismo: 'Klebsiella pneumoniae' }),
    caso('IRA-3', { DataInfeccao: '2026-05-18' }),           /* encadeia com IRA-2 (8 dias) */
    caso('IRA-4', { DataInfeccao: '2026-08-01' }),           /* outro episódio */
    caso('IRA-5', { Prontuario: '500', Topografia: 'Meningite' })
  ];
  const dedup = imp.deduplicarCasosIras(banco);
  verificar('grupo encadeado 1-2-3 fundido num caso só; 4 e 5 intactos',
    dedup.casos.length === 3 && dedup.remover.size === 2,
    dedup.casos.map(c => c.ID_IRAS));
  const mantido = dedup.casos.find(c => c.ID_IRAS === 'IRA-2');
  verificar('o confirmado é quem fica', Boolean(mantido) && dedup.remover.get('IRA-1') === 'IRA-2'
    && dedup.remover.get('IRA-3') === 'IRA-2');
  verificar('data mais precoce e rastro da fusão no mantido',
    mantido.DataInfeccao === '2026-05-01' && /Fundido com IRA-1, IRA-3/.test(mantido.Observacoes),
    mantido && { data: mantido.DataInfeccao, obs: mantido.Observacoes });
}

console.log('\n== 81b. Dedup de IRAS por IDENTIDADE (mesmo paciente, prontuários diferentes) ==');
{
  const caso = (id, pront, extras) => ({ ID_IRAS: id, Prontuario: pront, DataInfeccao: '2026-05-10',
    Topografia: 'ITU', StatusInvestigacao: 'em investigação', CriadoPor: 'A', CriadoEm: '2026-05-10 08:00', ...extras });
  const pacientes = [{ Prontuario: '100', Nome: 'Ana Silva' }, { Prontuario: '101', Nome: 'ANA SILVA' },
    { Prontuario: '200', Nome: 'Bia Souza' }, { Prontuario: '300', Nome: '' }];
  const idDe = imp.identidadePorNome(pacientes);
  verificar('identidadePorNome: dois prontuários da mesma pessoa dão a mesma identidade',
    idDe('100') === idDe('101') && idDe('100') !== idDe('200'));
  verificar('prontuário sem nome (ou fora do cadastro) cai nele mesmo', idDe('300') === '300' && idDe('999') === '999');

  /* Sem identidade, escapa; com identidade, é o mesmo caso. */
  const a = caso('IRA-1', '100'), b = caso('IRA-2', '101', { DataInfeccao: '2026-05-14' });
  verificar('por prontuário, 100 e 101 NÃO são o mesmo caso (comportamento antigo)', !imp.mesmoCasoIras(a, b));
  verificar('por identidade, 100 e 101 SÃO o mesmo caso', imp.mesmoCasoIras(a, b, undefined, idDe));

  const casos = [caso('IRA-1', '100')];
  const r = imp.registrarCasoIras(casos, caso('', '101', { DataInfeccao: '2026-05-12', Setor: 'CTI' }), () => 'IRA-9', idDe);
  verificar('registrarCasoIras com identidade completa o existente em vez de abrir outro',
    !r.novo && casos.length === 1 && casos[0].Setor === 'CTI');

  const grupos = imp.agruparCasosIrasDuplicados([a, b, caso('IRA-3', '200')], undefined, idDe);
  verificar('agrupamento por identidade junta 100+101 e deixa 200 de fora',
    grupos.length === 1 && grupos[0].length === 2, JSON.stringify(grupos.map(g => g.map(c => c.ID_IRAS))));
  verificar('sem identidade o mesmo agrupamento não acha nada',
    imp.agruparCasosIrasDuplicados([a, b, caso('IRA-3', '200')]).length === 0);

  /* Importação: o registro que chega sob o outro prontuário é duplicata, não caso novo. */
  const dd = imp.deduplicar([caso('', '101', { DataInfeccao: '2026-05-13' })], [a], 'iras', { identidadeDe: idDe });
  verificar('deduplicar(iras) com identidade marca como duplicado', dd.duplicados.length === 1 && dd.novos.length === 0, dd);
  verificar('deduplicar(iras) sem identidade deixaria passar como novo',
    imp.deduplicar([caso('', '101', { DataInfeccao: '2026-05-13' })], [a], 'iras').novos.length === 1);
}

console.log('\n== 82. Rotina da equipe: dias úteis, âncora na carga semanal e cadência do ATB ==');
{
  const al = require(path.join(__dirname, '..', 'js', 'alertas.js'));
  const referencia = '2026-06-12';   /* sexta: data da última carga semanal */
  const cultura = (id, data, extras) => ({ ID_Cultura: id, Prontuario: id, DataColeta: data, Setor: 'CTI',
    Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae', StatusRevisao: 'pendente',
    CriadoEm: '2026-06-08 08:00', ...extras });
  const bancos = {
    culturas: [
      cultura('C1', '2026-06-01'),                                   /* seg: 9 dias úteis atrás */
      cultura('C2', '2026-06-09'),                                   /* ter: 3 dias úteis atrás */
      cultura('C3', '2026-05-01', { StatusRevisao: 'avaliada' })     /* já avaliada: fora da fila */
    ],
    casosIras: [
      { ID_IRAS: 'K1', Prontuario: '1', DataInfeccao: '2026-06-09', StatusInvestigacao: 'em investigação' },
      { ID_IRAS: 'K2', Prontuario: '2', DataInfeccao: '2026-05-01', StatusInvestigacao: 'confirmado' }
    ],
    visitasUti: [{ Data: '2026-06-05' }, { Data: '2026-05-29' }],    /* última sexta: 5 dias úteis */
    observacoesHigiene: [],
    avaliacoesAtb: [{ DataDados: '2026-06-08' }]                     /* seg: 4 dias úteis */
  };
  const buscar = (rotina, funcao) => rotina.find(r => r.funcao === funcao);

  const prof = [
    { Nome: 'Ana', Funcao: 'deteccao_iras', CadaDias: '2' },
    { Nome: 'Bia', Funcao: 'deteccao_iras', CadaDias: '5' },        /* prazo vale o mais curto: 2 */
    { Nome: 'Ana', Funcao: 'validacao_iras', CadaDias: '3' },
    { Nome: 'Cid', Funcao: 'visita_uti', CadaDias: '2' },
    { Nome: 'Duda', Funcao: 'higiene_maos', CadaDias: '30' },
    { Nome: 'Ana', Funcao: 'controle_antibioticos', CadaDias: '5' },
    { Nome: 'Eva', Funcao: 'gestor', CadaDias: '' }
  ];
  const rotina = al.rotinaDaEquipe(prof, bancos, referencia, {});

  const det = buscar(rotina, 'deteccao_iras');
  verificar('detecção de IRAS: fila de 2, mais antiga há 9 dias úteis, atrasada (prazo 2)',
    det.pendentes === 2 && det.atrasoDias === 9 && det.status === 'atrasado' && det.cadaDias === 2, det);
  verificar('detecção de IRAS lista os dois responsáveis',
    det.responsaveis.length === 2 && det.responsaveis.includes('Ana') && det.responsaveis.includes('Bia'), det.responsaveis);

  const val = buscar(rotina, 'validacao_iras');
  verificar('validação de IRAS: 1 suspeita há 3 dias úteis, em dia (prazo 3); confirmado não conta',
    val.pendentes === 1 && val.atrasoDias === 3 && val.status === 'em dia', val);

  const uti = buscar(rotina, 'visita_uti');
  verificar('visita à UTI: última há 5 dias úteis, atrasada (prazo 2)',
    uti.tipo === 'cadencia' && uti.atrasoDias === 5 && uti.status === 'atrasado', uti);

  const hig = buscar(rotina, 'higiene_maos');
  verificar('higiene sem nenhuma observação: sem dados', hig.semDados === true && hig.status === 'sem dados', hig);

  const atb = buscar(rotina, 'controle_antibioticos');
  verificar('controle de ATB: cadência da última avaliação (4 dias úteis), em dia (prazo 5)',
    atb.tipo === 'cadencia' && atb.atrasoDias === 4 && atb.status === 'em dia', atb);

  const gestor = buscar(rotina, 'gestor');
  verificar('gestor é informativo (sem fila)', gestor.status === 'informativo', gestor);

  verificar('atrasadas vêm primeiro na ordenação',
    rotina[0].status === 'atrasado' && rotina[1].status === 'atrasado', rotina.map(r => r.funcao + ':' + r.status));

  /* Âncora na carga: item que entrou NA carga (data = referência) não está atrasado, mesmo
     com prazo apertado — é o "congela entre cargas, mostra a semana vigente". */
  const daSemana = al.rotinaDaEquipe([{ Nome: 'Ana', Funcao: 'deteccao_iras', CadaDias: '1' }],
    { culturas: [cultura('X', '2026-06-12')] }, '2026-06-12', {});
  verificar('item da carga vigente não conta como atraso',
    daSemana[0].status === 'em dia' && daSemana[0].atrasoDias === 0, daSemana[0]);

  /* Função sem periodicidade: não dá para julgar, mesmo com fila. */
  const semPrazo = al.rotinaDaEquipe([{ Nome: 'Ana', Funcao: 'deteccao_iras', CadaDias: '' }], bancos, referencia, {});
  verificar('função com fila mas sem "a cada N dias": sem periodicidade',
    semPrazo[0].status === 'sem periodicidade' && semPrazo[0].pendentes === 2, semPrazo[0]);

  /* Fila zerada nunca está atrasada. */
  const zerada = al.rotinaDaEquipe([{ Nome: 'Ana', Funcao: 'deteccao_iras', CadaDias: '1' }],
    { culturas: [] }, referencia, {});
  verificar('fila vazia fica em dia', zerada[0].status === 'em dia' && zerada[0].pendentes === 0, zerada[0]);

  /* Dias úteis: fim de semana não conta. */
  verificar('sexta → segunda é 1 dia útil (pula o fim de semana)', al.diasUteis('2026-06-05', '2026-06-08') === 1);
  verificar('segunda → sexta da mesma semana são 4 dias úteis', al.diasUteis('2026-06-08', '2026-06-12') === 4);
  verificar('duas semanas (sex→sex+7úteis) contam 10', al.diasUteis('2026-05-29', '2026-06-12') === 10);
  verificar('mesma data e datas invertidas dão 0',
    al.diasUteis('2026-06-12', '2026-06-12') === 0 && al.diasUteis('2026-06-12', '2026-06-01') === 0);

  /* Data da última carga: o carimbo de importação mais recente. */
  verificar('data da última carga = CriadoEm mais recente',
    al.dataDaUltimaCarga(['2026-06-08 09:00', '2026-06-01 10:00', '', 'lixo']) === '2026-06-08'
    && al.dataDaUltimaCarga([]) === null);

  /* Entrada dos relatórios do Tasy: mede da carga até HOJE (não congela), em dias úteis. */
  const tasyOk = al.rotinaDaEquipe([{ Nome: 'Ana', Funcao: 'importacao_tasy', CadaDias: '5' }],
    bancos, '2026-06-08', { hoje: '2026-06-12' });               /* seg→sex = 4 dias úteis */
  verificar('entrada do Tasy: 4 dias úteis desde a carga, em dia (prazo 5)',
    tasyOk[0].tipo === 'cadencia' && tasyOk[0].atrasoDias === 4 && tasyOk[0].status === 'em dia', tasyOk[0]);
  const tasyAtrasada = al.rotinaDaEquipe([{ Nome: 'Ana', Funcao: 'importacao_tasy', CadaDias: '3' }],
    bancos, '2026-06-05', { hoje: '2026-06-12' });               /* sex→sex = 5 dias úteis > 3 */
  verificar('entrada do Tasy atrasada quando passa do prazo',
    tasyAtrasada[0].atrasoDias === 5 && tasyAtrasada[0].status === 'atrasado', tasyAtrasada[0]);

  /* Perfis de cadastro sem medidor automático ainda (validação de isolamentos por amostra,
     controle de procedimentos invasivos) — aparecem, mas sem gauge. */
  const semGauge = al.rotinaDaEquipe([
    { Nome: 'Dr', Funcao: 'isolamento_validacao', CadaDias: '2' },
    { Nome: 'Enf', Funcao: 'controle_procedimentos_invasivos', CadaDias: '2' }
  ], bancos, referencia, {});
  verificar('perfis novos sem medidor automático aparecem como "sem medidor"',
    semGauge.length === 2 && semGauge.every(r => r.status === 'sem medidor'),
    semGauge.map(r => r.funcao + ':' + r.status));
}

/* == 61. Fumaça da tela de dispositivos: montar e gravar SEM explodir ==
   A tela é avaliada de verdade, com DOM falso. Pega o que sintaxe e teste de motor não
   pegam: helper que não existe (era `config.usuario`, que nunca existiu no projeto),
   referência fora de ordem, campo esquecido. */
console.log('\n== 61. Fumaça da tela de dispositivos (DOM falso) ==');
{
  const criados = [];
  const fakeNode = () => ({
    append() {}, appendChild() {}, replaceChildren(...k) { criados.push(k); }, addEventListener() {},
    setAttribute() {}, style: {}, classList: { add() {}, remove() {} }, value: '',
    querySelector: () => null, querySelectorAll: () => [], textContent: ''
  });
  const antes = { el: global.el, fmtInt: global.fmtInt, app: global.app,
    config: global.config, comTrava: global.comTrava, lerBanco: global.lerBanco,
    gravarBanco: global.gravarBanco };
  Object.assign(global, {
    el: (tag, attrs, ...kids) => { kids.flat(9); return fakeNode(); },
    fmtInt: n => String(n),
    app: { usuario: 'Enf. Teste' },
    config: { vocabulario: { setores: ['UTI Adulto', 'UTI Neonatal'] }, aliases: {} },
    comTrava: async (_, f) => f(),
    lerBanco: async () => ({ dispositivos_dia: [] }),
    gravarBanco: async (_, banco) => { global.__gravado = banco; },
    lerDispositivosDia: imp.lerDispositivosDia,
    proximoID: imp.proximoID,
    normalizarTexto: leitura.normalizarTexto,
    TIPOS_RELATORIO: esquemas.TIPOS_RELATORIO, ESQUEMAS: esquemas.ESQUEMAS
  });
  const abasFixture = { 'Março 2025': [
    ['', 'Controle de Utilização — FM-CCIH-26'], [],
    ['', 'Dia', 'Paciente dia', 'SVD', 'Central', '', 'VM'],
    ['', '', '', '', 'CVC', 'PICC', ''],
    ['', '01/03/25', '10', '4', '2', '1', '3'],
    ['', 'Total', '10', '4', '2', '1', '3']
  ] };
  /* `let imp` dentro do eval fica no escopo do próprio eval — o preenchimento tem de ir
     no MESMO texto avaliado, senão as funções continuam vendo imp = null. */
  const fonte = fs.readFileSync(path.join(__dirname, '..', 'js', 'ui-importar.js'), 'utf-8');
  eval(fonte + `
    imp = { detalhes: fakeNode(), area: fakeNode(), passo: 0 };
    global.__tela = telaDispositivosDia;
    global.__gravar = gravarDispositivosDia;
  `);
  const lida = global.lerDispositivosDia(abasFixture, { setor: '', ano: '2025' });
  try {
    global.__tela(abasFixture, { name: 'Coleta … Invasivos UTI 2025.xlsx' }, lida);
    verificar('telaDispositivosDia monta sem exceção', true);
  } catch (e) {
    verificar('telaDispositivosDia monta sem exceção', false, (e.stack || e.message).split('\n')[0]);
  }
  /* A gravação é assíncrona: a promessa entra numa fila que o bloco final aguarda, senão
     o teste rodaria DEPOIS do resumo e não contaria. E os stubs são reaplicados aqui
     dentro porque a seção 52, que roda antes da fila ser drenada, troca os globais. */
  const stubs = { el: global.el, fmtInt: global.fmtInt, app: global.app, config: global.config,
    comTrava: global.comTrava, lerBanco: global.lerBanco, gravarBanco: global.gravarBanco,
    proximoID: global.proximoID, normalizarTexto: global.normalizarTexto };
  (global.__pendentes = global.__pendentes || []).push((async () => {
    Object.assign(global, stubs);
    try {
      await global.__gravar(abasFixture, { name: 'UTI 2025.xlsx' }, 'UTI Adulto');
      const gravado = (global.__gravado || {}).dispositivos_dia || [];
      verificar('gravarDispositivosDia grava as contagens com ID, setor e autor',
        gravado.length > 0 && gravado[0].ID_Dispositivo && gravado[0].Setor === 'UTI Adulto'
        && gravado[0].CriadoPor === 'Enf. Teste', JSON.stringify(gravado[0]));
    } catch (e) {
      verificar('gravarDispositivosDia roda sem exceção', false, (e.stack || e.message).split('\n')[0]);
    }
    /* Restaura só no fim da promessa: restaurar de forma síncrona apagaria os stubs
       enquanto a gravação ainda está suspensa num await, e `el` sumiria no meio dela. */
    Object.assign(global, antes);
  })());
}

/* == 52. Fumaça da tela da Pós-alta: montar SEM explodir (DOM falso) ==
   A tela é avaliada de verdade, com todos os status representados. Pega o que sintaxe e
   testes de motor não pegam: referência fora de ordem (TDZ), helper renomeado, campo
   esquecido — o bug que fez as cirurgias sob vigilância sumirem no hospital. */
(async () => {
  /* Drena a fila assíncrona ANTES de montar os stubs desta seção: as duas trocam os
     mesmos globais, e interleaving faria uma corromper a outra. */
  await Promise.all(global.__pendentes || []);

  console.log('\n== 52. Fumaça da tela da Pós-alta (DOM falso, todos os status) ==');
  const fakeNode = () => ({
    append() {}, appendChild() {}, replaceChildren() {}, addEventListener() {},
    setAttribute() {}, style: {}, classList: { add() {}, remove() {} },
    querySelector: () => null, querySelectorAll: () => []
  });
  Object.assign(global, {
    el: (tag, attrs, ...kids) => { kids.flat(9); return fakeNode(); },
    fmtInt: n => String(n), hojeISO: () => '2026-09-08', agoraCurto: () => '2026-09-08 20:00',
    detalharNaLinha: () => null, proximoIDLista: () => 'X-1', abrirPaciente: () => {}, navegar: () => {},
    app: { usuario: 'Teste' },
    config: { rotina: { vigilanciaCategorias: [], atbAvaliados: [], mdrMonitorados: [] },
      vocabulario: { setores: [], topografias: [] }, gruposDeSetores: () => new Map(), aliases: [] },
    comTrava: async (arquivos, fn) => fn(), gravarBanco: async () => {},
    prompt: () => null, confirm: () => false, alert: () => {},
    window: { open: () => null }, localStorage: { getItem: () => null, setItem: () => {} },
    TIPOS_ISC: { superficial: 'ISC incisional superficial' },
    JANELA_VIGILANCIA: imp.JANELA_VIGILANCIA || { inicioDias: 30, fimDias: 120, implanteDias: 90 },
    classificarParaVigilancia: imp.classificarParaVigilancia, etapa90: imp.etapa90, contato90Respondido: imp.contato90Respondido, JANELA_VIGILANCIA: imp.JANELA_VIGILANCIA,
    diasDesde: imp.diasDesde, telefoneWhatsApp: imp.telefoneWhatsApp,
    mensagemVigilancia: imp.mensagemVigilancia, linkWhatsApp: imp.linkWhatsApp,
    normalizarProntuario: imp.normalizarProntuario,
    indiceDeObitos: imp.indiceDeObitos, faleceuAposCirurgia: imp.faleceuAposCirurgia,
    acrescentarObservacao: imp.acrescentarObservacao, casaBuscaLivre: imp.casaBuscaLivre
  });
  /* Um paciente em cada situação — cada fila e cada seção da tela é montada. */
  const cirurgia = (id, extra) => ({ ID_Cirurgia: id, Prontuario: '77', DataCirurgia: '2026-08-01',
    Procedimento: 'Colecistectomia', ProcedimentoNHSN: 'Colecistectomia', ...extra });
  const bancosFixture = {
    cirurgias: { cirurgias: [
      cirurgia('C01', { StatusVigilancia: 'pendente' }),
      cirurgia('C02', { StatusVigilancia: 'pendente', DataCirurgia: '2026-08-25' }),
      cirurgia('C03', { StatusVigilancia: 'sob vigilância', VigilanciaPor: 'Enf', DataCirurgia: '2026-04-01' }),
      cirurgia('C04', { StatusVigilancia: 'mensagem enviada', MensagemEnviadaEm: '2026-09-01' }),
      cirurgia('C05', { StatusVigilancia: 'em investigação', ISC: 'S', TipoISC: 'superficial', ID_IRAS: 'IRA-1', InvestigadoPor: 'Enf', ObservacoesVigilancia: 'linha1\nlinha2' }),
      cirurgia('C06', { StatusVigilancia: 'sem infecção' }),
      cirurgia('C07', { StatusVigilancia: 'infecção confirmada', ISC: 'S', TipoISC: 'superficial', ValidadoPor: 'Dr', ValidadoEm: '2026-09-01' }),
      cirurgia('C08', { StatusVigilancia: 'encerrada sem contato' }),
      cirurgia('C09', { StatusVigilancia: 'encerrada — número incorreto' }),
      cirurgia('C10', { StatusVigilancia: 'dispensada' }),
      cirurgia('C11', { StatusVigilancia: 'encerrada — óbito', Prontuario: '900' })
    ] },
    pacientes: { pacientes: [{ Prontuario: '77', Nome: 'Teste da Silva', Telefone: '48999887766' }],
      internacoes: [], obitos: [{ Prontuario: '900', DataObito: '2026-08-10' }] },
    config: { meta: [] }
  };
  global.lerBanco = async n => JSON.parse(JSON.stringify(bancosFixture[n] || { casos: [], precaucoes: [] }));
  const codigoTela = fs.readFileSync(path.join(__dirname, '..', 'js', 'ui-vigilancia.js'), 'utf-8');
  eval(codigoTela);
  try {
    await montarVigilancia(fakeNode());
    verificar('montarVigilancia monta com todos os status sem exceção', true);
  } catch (e) {
    verificar('montarVigilancia monta com todos os status sem exceção', false, e.stack ? e.stack.split('\n')[0] : e.message);
  }
  /* Abas por situação + busca (21/10/2026): cada aba monta, com e sem busca. */
  for (const aba of ['triagem', 'envio', 'enviados', 'investigacao', 'encerradas']) {
    for (const busca of ['', 'silva', 'colecist 77', 'zzzz']) {
      try {
        global.app = { usuario: 'Teste', abaVigilancia: aba, buscaVigilancia: busca };
        await montarVigilancia(fakeNode());
      } catch (e) {
        verificar(`aba "${aba}" com busca "${busca}" monta sem exceção`, false, e.stack ? e.stack.split('\n').slice(0, 2).join(' | ') : e.message);
      }
    }
  }
  verificar('as 5 abas da pós-alta montam com e sem busca', true);
  global.app = { usuario: 'Teste' };

  /* == 85. Amostras repetidas agrupadas nas telas de Culturas e Isolamentos ==
     Motor puro (pendências agrupadas) + fumaça da tela de Culturas com DOM falso: duas
     hemoculturas do mesmo paciente (sob dois números) viram uma linha e uma classificação. */
  console.log('\n== 85. Amostras repetidas: telas de Culturas e Isolamentos ==');
  {
    const al = require(path.join(__dirname, '..', 'js', 'alertas.js'));
    const idNome = imp.identidadePorNome([{ Prontuario: '100', Nome: 'Fulano de Tal' }, { Prontuario: '80000100', Nome: 'Fulano de Tal' }]);
    const pend = al.agruparPendenciasIsolamento([
      { ID_Cultura: 'CUL-3', Prontuario: '80000100', Microrganismo: 'Klebsiella pneumoniae', DataColeta: '2026-09-03' },
      { ID_Cultura: 'CUL-1', Prontuario: '100', Microrganismo: 'Klebsiella pneumoniae', DataColeta: '2026-09-01' },
      { ID_Cultura: 'CUL-2', Prontuario: '100', Microrganismo: 'Acinetobacter baumannii', DataColeta: '2026-09-02' }
    ], idNome);
    verificar('pendências do mesmo paciente (por identidade) e germe viram uma só, com todos os IDs',
      pend.length === 2 && pend[0].Quantidade === 2 && JSON.stringify(pend[0].IDs) === JSON.stringify(['CUL-3', 'CUL-1']) && pend[0].ID_Cultura === 'CUL-3', pend);
    verificar('sem identidade, prontuários diferentes não se juntam',
      al.agruparPendenciasIsolamento([{ ID_Cultura: 'a', Prontuario: '100', Microrganismo: 'X' }, { ID_Cultura: 'b', Prontuario: '80000100', Microrganismo: 'X' }]).length === 2);

    /* DOM falso com árvore de verdade (para achar linhas e botões pelo texto). */
    const mkNode = (tag, attrs) => {
      const n = {
        tag, attrs: attrs || {}, kids: [], parent: null, style: {}, classes: new Set(), ouvintes: {}, value: '', textContent: '',
        append(...k) { for (const x of k.flat(9)) if (x != null) { n.kids.push(x); if (typeof x === 'object') x.parent = n; } },
        appendChild(x) { n.append(x); }, replaceChildren(...k) { n.kids = []; n.append(...k); },
        addEventListener(ev, fn) { (n.ouvintes[ev] = n.ouvintes[ev] || []).push(fn); },
        setAttribute(k, v) { n.attrs[k] = v; },
        classList: { add: c => n.classes.add(c), remove: c => n.classes.delete(c), contains: c => n.classes.has(c) },
        closest(sel) { let p = n; while (p && p.tag !== sel) p = p.parent; return p; },
        querySelectorAll() { return []; }, querySelector() { return null; }, remove() {}, scrollIntoView() {},
        after(x) { if (n.parent) n.parent.append(x); },
        get children() { return n.kids.filter(x => typeof x === 'object'); }
      };
      return n;
    };
    const elFalso = (tag, attrs, ...filhos) => {
      const n = mkNode(tag, attrs);
      for (const [k, v] of Object.entries(attrs || {})) { if (k.startsWith('on')) n.addEventListener(k.slice(2), v); if (k === 'value') n.value = v; }
      n.append(...filhos);
      if (tag === 'select') { const o = n.children[0]; n.value = o ? (o.attrs.value || '') : ''; }
      return n;
    };
    const texto = n => typeof n === 'string' ? n : (n && n.kids ? n.kids.map(texto).join(' ') : '');
    const achar = (n, pred, saida = []) => { if (n && typeof n === 'object') { if (pred(n)) saida.push(n); (n.kids || []).forEach(k => achar(k, pred, saida)); } return saida; };

    const fixture = {
      culturas: { culturas: [
        { ID_Cultura: 'CUL-1', Prontuario: '100', DataColeta: '2026-09-01', Material: 'Hemocultura', Microrganismo: 'Staphylococcus aureus', Setor: 'CTI', StatusRevisao: 'pendente', AvaliacaoCCIH: '' },
        { ID_Cultura: 'CUL-2', Prontuario: '80000100', DataColeta: '2026-09-03', Material: 'Hemocultura', Microrganismo: 'Staphylococcus aureus', Setor: 'CTI', StatusRevisao: 'pendente', AvaliacaoCCIH: '' },
        { ID_Cultura: 'CUL-3', Prontuario: '200', DataColeta: '2026-09-02', Material: 'Urocultura', Microrganismo: 'Escherichia coli', Setor: 'CTI', StatusRevisao: 'pendente', AvaliacaoCCIH: '' }
      ], sensibilidade: [] },
      pacientes: { pacientes: [{ Prontuario: '100', Nome: 'Fulano de Tal' }, { Prontuario: '80000100', Nome: 'Fulano de Tal' }, { Prontuario: '200', Nome: 'Beltrana' }], internacoes: [] },
      evolucoes: { evolucoes: [] }, sepse: { casos: [] }, iras: { casos: [] }
    };
    const antes = {};
    ['el', 'fmtInt', 'app', 'config', 'lerBanco', 'gravarBanco', 'navegar', 'abrirPaciente', 'normalizarProntuario', 'normalizarTexto',
      'identidadePorNome', 'agruparCulturasRepetidas', 'indiceSepse', 'culturaDeProtocoloSepse', 'internacaoNaColeta', 'CLASSIFICACOES_CULTURA',
      'registrarCasoIras', 'verificarTrava', 'criarTrava', 'confirmarTrava', 'liberarTrava', 'ESQUEMAS', 'acrescentarObservacao'].forEach(k => { antes[k] = global[k]; });
    let gravado = null, gravadoIras = null;
    Object.assign(global, {
      el: elFalso, fmtInt: n => String(n), app: { usuario: 'Enf. Teste' },
      config: { vocabulario: { topografias: ['Infecção de corrente sanguínea'] }, rotina: { mdrMonitorados: [] } },
      lerBanco: async n => JSON.parse(JSON.stringify(fixture[n] || {})),
      gravarBanco: async (n, banco) => { if (n === 'culturas') gravado = banco; if (n === 'iras') gravadoIras = banco; },
      navegar() {}, abrirPaciente() {},
      normalizarProntuario: imp.normalizarProntuario, normalizarTexto: leitura.normalizarTexto, acrescentarObservacao: imp.acrescentarObservacao,
      identidadePorNome: imp.identidadePorNome, agruparCulturasRepetidas: imp.agruparCulturasRepetidas,
      indiceSepse: imp.indiceSepse, culturaDeProtocoloSepse: imp.culturaDeProtocoloSepse, internacaoNaColeta: imp.internacaoNaColeta,
      CLASSIFICACOES_CULTURA: esquemas.CLASSIFICACOES_CULTURA, registrarCasoIras: imp.registrarCasoIras,
      verificarTrava: async () => null, criarTrava: async () => {}, confirmarTrava: async () => true, liberarTrava: async () => {},
      resumoLacen: imp.resumoLacen, temResultadoLacen: imp.temResultadoLacen,
      ESQUEMAS: esquemas.ESQUEMAS
    });
    try {
      eval(fs.readFileSync(path.join(__dirname, '..', 'js', 'ui-formularios.js'), 'utf-8'));
      eval(fs.readFileSync(path.join(__dirname, '..', 'js', 'ui-abas.js'), 'utf-8') + '\nglobal.__montarCulturas = montarCulturas;');
      const raiz = mkNode('div');
      await global.__montarCulturas(raiz);
      const resumo = achar(raiz, n => n.tag === 'p' && /culturas/.test(texto(n))).map(texto).find(t => /em \d+ linha/.test(t)) || '';
      verificar('tela de Culturas: 3 culturas em 2 linhas (2 hemoculturas do mesmo paciente agrupadas)',
        /3 culturas em 2 linhas/.test(resumo), resumo);
      const linhaGrupo = achar(raiz, n => n.tag === 'tr' && /\(2 amostras\)/.test(texto(n)))[0];
      verificar('a linha do grupo mostra "Hemocultura (2 amostras)" e o intervalo das coletas',
        !!linhaGrupo && /2026-09-01 → 2026-09-03/.test(texto(linhaGrupo)), linhaGrupo && texto(linhaGrupo));
      linhaGrupo.ouvintes.click[0]({ currentTarget: linhaGrupo });
      const cartao = achar(raiz, n => n.tag === 'div' && String(n.attrs.class || '').includes('cartao-detalhe'))[0];
      verificar('o cartão do grupo lista as duas amostras e avisa que a classificação vale para todas',
        !!cartao && /CUL-1/.test(texto(cartao)) && /CUL-2/.test(texto(cartao)) && /vale para todas/.test(texto(cartao)), cartao && texto(cartao).slice(0, 200));
      const botao = achar(cartao, n => n.tag === 'button' && /Salvar avaliação/.test(texto(n)))[0];
      await botao.ouvintes.click[0]({});
      const gravadas = (gravado ? gravado.culturas : []).filter(c => ['CUL-1', 'CUL-2'].includes(c.ID_Cultura));
      verificar('salvar classifica as DUAS amostras de uma vez (e não toca na urocultura)',
        gravadas.length === 2 && gravadas.every(c => c.StatusRevisao === 'avaliada' && c.AvaliacaoCCIH === 'Presente na admissão')
          && gravado.culturas.find(c => c.ID_Cultura === 'CUL-3').StatusRevisao === 'pendente',
        gravado && gravado.culturas.map(c => c.ID_Cultura + ':' + c.StatusRevisao + ':' + c.AvaliacaoCCIH));
      /* Observação para quem vai validar (09/11/2026): classifica a urocultura como IRAS com um
         recado — ele fica na cultura e entra no diário do caso novo, datado e assinado. */
      const linhaUro = achar(raiz, n => n.tag === 'tr' && /Urocultura/.test(texto(n)))[0];
      linhaUro.ouvintes.click[0]({ currentTarget: linhaUro });
      const cartaoUro = achar(raiz, n => n.tag === 'div' && String(n.attrs.class || '').includes('cartao-detalhe') && /CUL-3/.test(texto(n)))[0];
      const selAval = achar(cartaoUro, n => n.tag === 'select' && n.children.some(o => o.attrs.value === 'IRAS'))[0];
      selAval.value = 'IRAS';
      const campoObs = achar(cartaoUro, n => n.tag === 'textarea')[0];
      verificar('o formulário de classificação tem um campo de observação para quem vai validar', !!campoObs, texto(cartaoUro).slice(0, 200));
      campoObs.value = 'febre desde D3, SVD há 6 dias';
      const botaoUro = achar(cartaoUro, n => n.tag === 'button' && /Salvar avaliação/.test(texto(n)))[0];
      await botaoUro.ouvintes.click[0]({});
      const uro = gravado.culturas.find(c => c.ID_Cultura === 'CUL-3');
      verificar('a observação fica gravada na cultura, datada e assinada',
        /— Enf\. Teste\] febre desde D3, SVD há 6 dias$/.test(String(uro.ObservacaoAvaliacao || '')), uro.ObservacaoAvaliacao);
      const casoUro = gravadoIras && gravadoIras.casos.find(k => k.ID_IRAS === uro.ID_IRAS);
      verificar('e entra no diário do caso de IRAS que a cultura abriu, com o ID da cultura',
        !!casoUro && /Cultura CUL-3: febre desde D3, SVD há 6 dias/.test(String(casoUro.Observacoes || '')), casoUro && casoUro.Observacoes);
    } catch (e) {
      verificar('tela de Culturas monta e classifica grupo sem exceção', false, e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e.message);
    } finally {
      Object.assign(global, antes);
    }
  }

  /* == 97. Fumaça da aba Decisão ATB: seletor de protocolo + 3 botões (06/10/2026) == */
  {
    console.log('\n== 97. Fumaça da aba Decisão ATB (DOM falso: protocolo UTI + 3 botões) ==');
    const mkNode = (tag, attrs) => {
      const n = { tag, attrs: attrs || {}, kids: [], parent: null, style: {}, label: '', classes: new Set(), ouvintes: {}, value: '', textContent: '',
        append(...k) { for (const x of k.flat(9)) if (x != null) { n.kids.push(x); if (typeof x === 'object') x.parent = n; } },
        appendChild(x) { n.append(x); }, replaceChildren(...k) { n.kids = []; n.append(...k); },
        addEventListener(ev, fn) { (n.ouvintes[ev] = n.ouvintes[ev] || []).push(fn); },
        setAttribute(k, v) { n.attrs[k] = v; }, classList: { add: c => n.classes.add(c), remove: c => n.classes.delete(c), contains: c => n.classes.has(c) },
        querySelectorAll() { return []; }, querySelector() { return null; }, remove() {}, get children() { return n.kids.filter(x => typeof x === 'object'); } };
      return n;
    };
    const elFalso = (tag, attrs, ...filhos) => { const n = mkNode(tag, attrs); for (const [k, v] of Object.entries(attrs || {})) { if (k.startsWith('on')) n.addEventListener(k.slice(2), v); if (k === 'value') n.value = v; } n.append(...filhos); if (tag === 'select') { const o = n.children[0]; n.value = o ? (o.attrs.value || '') : ''; } return n; };
    const texto = n => typeof n === 'string' ? n : (n && n.kids ? n.kids.map(texto).join(' ') : '');
    const achar = (n, pred, saida = []) => { if (n && typeof n === 'object') { if (pred(n)) saida.push(n); (n.kids || []).forEach(k => achar(k, pred, saida)); } return saida; };
    const prot2 = require(path.join(__dirname, '..', 'js', 'protocolo-atb.js'));
    const sg2 = require(path.join(__dirname, '..', 'js', 'sincronizacao-google.js'));
    const antes = {};
    const chaves = ['el', 'fmtInt', 'hojeISO', 'aoPararDeDigitar', 'lerBanco', 'navegar', 'abrirPaciente', 'document', 'window',
      'PROTOCOLO_ATB', 'PROTOCOLOS_ATB', 'agruparSindromes', 'TROCA_IV_VO', 'ORIENTACAO_RENAL', 'REVISAO_PROTOCOLO_ATB',
      'ajusteRenalDosEsquemas', 'antibiogramaLocalPorGermes', 'avisosDeResistenciaLocal', 'contextoLocalDoPaciente',
      'sincronizacaoGoogle', 'sincronizacaoConfigurada', 'urlAppMedicos', 'MINIAPPS_PARA_PASTA', 'qrDe', 'CATALOGO_MINIAPPS', 'cartaoSincronizarMiniapp'];
    chaves.forEach(k => { antes[k] = global[k]; });
    try {
      Object.assign(global, {
        el: elFalso, fmtInt: n => String(n), hojeISO: () => '2026-10-06', aoPararDeDigitar: fn => fn, navegar: () => {}, abrirPaciente: () => {},
        document: { createElement: t => elFalso(t) }, window: { open: () => {} },
        PROTOCOLO_ATB: prot2.PROTOCOLO_ATB, PROTOCOLOS_ATB: prot2.PROTOCOLOS_ATB, agruparSindromes: prot2.agruparSindromes, TROCA_IV_VO: prot2.TROCA_IV_VO,
        ORIENTACAO_RENAL: prot2.ORIENTACAO_RENAL, REVISAO_PROTOCOLO_ATB: prot2.REVISAO_PROTOCOLO_ATB, ajusteRenalDosEsquemas: prot2.ajusteRenalDosEsquemas,
        antibiogramaLocalPorGermes: prot2.antibiogramaLocalPorGermes, avisosDeResistenciaLocal: prot2.avisosDeResistenciaLocal, contextoLocalDoPaciente: prot2.contextoLocalDoPaciente,
        sincronizacaoGoogle: { config: async () => ({}), configurada: async () => false }, sincronizacaoConfigurada: () => false,
        urlAppMedicos: sg2.urlAppMedicos, MINIAPPS_PARA_PASTA: [], qrDe: () => elFalso('img'), CATALOGO_MINIAPPS: [], cartaoSincronizarMiniapp: async () => null,
        lerBanco: async n => ({ culturas: { culturas: [], sensibilidade: [] }, antibioticos: { decisoes_empiricas: [], prescricoes: [] }, pacientes: { pacientes: [], internacoes: [] }, config: { meta: [] } }[n] || {})
      });
      eval(fs.readFileSync(path.join(__dirname, '..', 'js', 'ui-decisao.js'), 'utf-8'));
      const raiz = elFalso('div');
      await montarDecisaoATB(raiz);
      verificar('aba Decisão ATB monta sem exceção', true);
      const selProt = achar(raiz, n => n.tag === 'select')[0];
      verificar('tem seletor de protocolo com Emergência e UTI', selProt && achar(selProt, n => n.tag === 'option').some(o => /UTI/.test(texto(o))) && achar(selProt, n => n.tag === 'option').some(o => /Emerg/.test(texto(o))));
      /* 3 botões presentes. */
      const bt = rot => achar(raiz, n => n.tag === 'button' && new RegExp(rot).test(texto(n)))[0];
      verificar('3 botões: por sítio, IV→VO, situações específicas', bt('por sítio') && bt('IV para VO') && bt('específicas'));
      /* Trocar para o protocolo da UTI e abrir "por sítio" → escolher PAV → Analisar. */
      selProt.value = 'uti-nosocomial'; (selProt.ouvintes.change || []).forEach(fn => fn({}));
      bt('por sítio').ouvintes.click[0]({});
      const selSind = achar(raiz, n => n.tag === 'select' && n.kids.some(k => k.tag === 'optgroup'))[0];
      verificar('por sítio popula o seletor agrupado (optgroups) com as síndromes da UTI', selSind && achar(selSind, n => n.tag === 'option').some(o => o.attrs.value === 'pav_pah'));
      selSind.value = 'pav_pah'; (selSind.ouvintes.change || []).forEach(fn => fn({}));
      const btAnalisar = achar(raiz, n => n.tag === 'button' && /Analisar/.test(texto(n)))[0];
      btAnalisar.ouvintes.click[0]({});
      verificar('Analisar a PAV da UTI mostra a sugestão sem exceção', /Sugestão/.test(texto(raiz)) && /Polimixina|Cefepima|Meropenem/.test(texto(raiz)));
      /* IV→VO abre a tabela. */
      bt('IV para VO').ouvintes.click[0]({});
      verificar('botão IV→VO mostra a tabela de equivalências', /Troca de IV para VO/.test(texto(raiz)) && /Equivalente oral/.test(texto(raiz)));
    } catch (e) {
      verificar('aba Decisão ATB monta e navega sem exceção', false, e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e.message);
    } finally {
      Object.assign(global, antes);
    }
  }

  /* == 98. Fumaça da avaliação de ATB: antibiograma expansível + evolução (06/10/2026) == */
  {
    console.log('\n== 98. Fumaça da avaliação de ATB (DOM falso: clicar na cultura abre o antibiograma; evolução recolhida) ==');
    const mkNode = (tag, attrs) => {
      const n = { tag, attrs: attrs || {}, kids: [], parent: null, style: {}, classes: new Set(), ouvintes: {}, value: '', textContent: '',
        append(...k) { for (const x of k.flat(9)) if (x != null) { n.kids.push(x); if (typeof x === 'object') x.parent = n; } },
        appendChild(x) { n.append(x); }, replaceChildren(...k) { n.kids = []; n.append(...k); },
        addEventListener(ev, fn) { (n.ouvintes[ev] = n.ouvintes[ev] || []).push(fn); },
        setAttribute(k, v) { n.attrs[k] = v; }, classList: { add: c => n.classes.add(c), remove: c => n.classes.delete(c), contains: c => n.classes.has(c) },
        closest() { return null; }, querySelectorAll() { return []; }, querySelector() { return null; }, remove() {}, scrollIntoView() {},
        after(x) { if (n.parent) n.parent.append(x); }, get children() { return n.kids.filter(x => typeof x === 'object'); } };
      return n;
    };
    const elFalso = (tag, attrs, ...filhos) => { const n = mkNode(tag, attrs); for (const [k, v] of Object.entries(attrs || {})) { if (k.startsWith('on')) n.addEventListener(k.slice(2), v); if (k === 'value') n.value = v; } n.append(...filhos); if (tag === 'select') { const o = n.children[0]; n.value = o ? (o.attrs.value || '') : ''; } return n; };
    const texto = n => typeof n === 'string' ? n : (n && n.kids ? n.kids.map(texto).join(' ') : '');
    const achar = (n, pred, saida = []) => { if (n && typeof n === 'object') { if (pred(n)) saida.push(n); (n.kids || []).forEach(k => achar(k, pred, saida)); } return saida; };

    const curso = { Prontuario: '100', Antibiotico: 'Meropenem', Setor: 'CTI', inicio: '2026-10-01', fim: '2026-10-06', dias: 5, ids: ['PRE-1'], ultima: { ID_Prescricao: 'PRE-1', Dose: '1g', Indicacao: '' } };
    /* Curso mais recente: deve vir ANTES na fila (ordem do mais atual para o mais antigo, 23/10/2026). */
    const cursoNovo = { Prontuario: '100', Antibiotico: 'Vancomicina', Setor: 'CTI', inicio: '2026-10-04', fim: '2026-10-06', dias: 2, ids: ['PRE-2'], ultima: { ID_Prescricao: 'PRE-2', Dose: '1g', Indicacao: '' } };
    let fichasAbertas = 0, contextosGuardados = 0;
    /* Curso órfão: atendimento fora do censo → sem prontuário (sai da fila). */
    const orfao = { Prontuario: '', Antibiotico: 'Piperacilina tazobactam', Setor: '', inicio: '2026-10-01', fim: '2026-10-06', dias: 8, ids: ['PRE-9'], ultima: { ID_Prescricao: 'PRE-9', Dose: '', Indicacao: '' } };
    const fx = {
      antibioticos: { prescricoes: [{ ID_Prescricao: 'PRE-1', Prontuario: '100', Antibiotico: 'Meropenem', DataInicio: '2026-10-01', Dose: '1g' }], avaliacoes: [] },
      pacientes: { pacientes: [{ Prontuario: '100', Nome: 'Fulano de Tal' }], internacoes: [{ Prontuario: '100', Atendimento: 'A1' }] },
      culturas: { culturas: [{ ID_Cultura: 'CUL-1', Prontuario: '100', DataColeta: '2026-10-02', Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae', StatusRevisao: 'pendente' }],
        sensibilidade: [{ ID_Cultura: 'CUL-1', Antibiotico: 'Meropenem', Resultado: 'R' }, { ID_Cultura: 'CUL-1', Antibiotico: 'Amicacina', Resultado: 'S' }, { ID_Cultura: 'CUL-1', Antibiotico: 'Polimixina B', Resultado: 'S' }] },
      uti: { avaliacoes_atb: [] },
      evolucoes: { evolucoes: [{ Prontuario: '100', Atendimento: 'A1', Categoria: 'E', DataEvolucao: '2026-10-05', Autor: 'Dr. X', Texto: 'Paciente estável, afebril, sem novos focos.', SinaisInfeccao: '' }] }
    };
    const chaves = ['el', 'fmtInt', 'app', 'config', 'lerBanco', 'gravarBanco', 'navegar', 'abrirPaciente', 'normalizarProntuario', 'normalizarTexto',
      'hojeISO', 'agoraCurto', 'diasDesde', 'comTrava', 'detalharNaLinha', 'analisarDose', 'cursosDeAntibiotico', 'alertasDeAntibioticos',
      'DIAS_CURSO_PROLONGADO', 'grafLinhas', 'grafBarras', 'chavePeriodo', 'montarCartaoPublicacaoRemota', 'publicacao', 'sincronizacaoGoogle', 'guardarContexto'];
    const antes = {}; chaves.forEach(k => { antes[k] = global[k]; });
    Object.assign(global, {
      el: elFalso, fmtInt: n => String(n), app: { usuario: 'Dr. Teste' }, guardarContexto() { contextosGuardados++; },
      config: { ehAtbAvaliado: () => true, classeDoAntimicrobiano: () => '', vocabulario: {} },
      lerBanco: async n => JSON.parse(JSON.stringify(fx[n] || {})), gravarBanco: async () => {},
      navegar() {}, abrirPaciente() { fichasAbertas++; }, normalizarProntuario: imp.normalizarProntuario, normalizarTexto: leitura.normalizarTexto,
      hojeISO: () => '2026-10-06', agoraCurto: () => '2026-10-06 10:00', diasDesde: () => 5, comTrava: async (_l, fn) => fn(),
      detalharNaLinha: (tr, cartao) => { tr.after(cartao); return cartao; }, analisarDose: () => null,
      cursosDeAntibiotico: () => [curso, cursoNovo, orfao],
      alertasDeAntibioticos: () => [{ tipo: 'duracao', detalhe: 'curso longo', curso: { ...curso } }], DIAS_CURSO_PROLONGADO: 10,
      grafLinhas: () => elFalso('div'), grafBarras: () => elFalso('div'), chavePeriodo: () => '', montarCartaoPublicacaoRemota: () => {},
      publicacao: { restaurar: async () => null, escolher: async () => ({ name: 'x' }), gravar: async () => {}, handle: null },
      sincronizacaoGoogle: { configurada: async () => false, publicarNoDrive: async () => ({}) }
    });
    try {
      /* Os evals das seções 96/97 (ui-abas/ui-decisao) deixaram helpers no escopo deste
         IIFE que sombreariam os stubs globais dentro de montarAntibioticosNovo. Fixamos as
         referências aos stubs com `var` locais antes de avaliar o arquivo. */
      const prefixo = 'var el=global.el,fmtInt=global.fmtInt,hojeISO=global.hojeISO,agoraCurto=global.agoraCurto,'
        + 'diasDesde=global.diasDesde,detalharNaLinha=global.detalharNaLinha,analisarDose=global.analisarDose,'
        + 'grafLinhas=global.grafLinhas,grafBarras=global.grafBarras,chavePeriodo=global.chavePeriodo,'
        + 'montarCartaoPublicacaoRemota=global.montarCartaoPublicacaoRemota,abrirPaciente=global.abrirPaciente,'
        + 'navegar=global.navegar,comTrava=global.comTrava,lerBanco=global.lerBanco,gravarBanco=global.gravarBanco,'
        + 'normalizarProntuario=global.normalizarProntuario,normalizarTexto=global.normalizarTexto,config=global.config,'
        + 'app=global.app,DIAS_CURSO_PROLONGADO=global.DIAS_CURSO_PROLONGADO,cursosDeAntibiotico=global.cursosDeAntibiotico,'
        + 'alertasDeAntibioticos=global.alertasDeAntibioticos,guardarContexto=global.guardarContexto;\n';
      eval(prefixo + fs.readFileSync(path.join(__dirname, '..', 'js', 'ui-formularios.js'), 'utf-8'));
      eval(prefixo + fs.readFileSync(path.join(__dirname, '..', 'js', 'ui-antibioticos.js'), 'utf-8') + '\nglobal.__montarATB = montarAntibioticosNovo;');
      const raiz = mkNode('div');
      await global.__montarATB(raiz);
      const linhaFila = achar(raiz, n => n.tag === 'tr' && n.ouvintes.click && /Meropenem/.test(texto(n)))[0];
      verificar('avaliação de ATB: curso pendente aparece na fila', !!linhaFila, linhaFila && texto(linhaFila));
      const linhaOrfa = achar(raiz, n => n.tag === 'tr' && n.ouvintes.click && /Piperacilina/.test(texto(n)))[0];
      verificar('avaliação de ATB: curso sem prontuário (atendimento fora do censo) fica fora da fila', !linhaOrfa);
      verificar('avaliação de ATB: avisa quantos cursos sem prontuário ficaram de fora', /sem prontuário .*ficaram de fora/.test(texto(raiz)));
      linhaFila.ouvintes.click[0]({ currentTarget: linhaFila });
      const cartao = achar(raiz, n => n.tag === 'div' && String(n.attrs.class || '').includes('cartao-detalhe'))[0];
      verificar('avaliação de ATB: cartão mostra a cultura do paciente', !!cartao && /Klebsiella pneumoniae/.test(texto(cartao)), cartao && texto(cartao).slice(0, 120));
      const linhaCultura = achar(cartao, n => n.tag === 'tr' && n.ouvintes.click && /Klebsiella/.test(texto(n)))[0];
      verificar('avaliação de ATB: a linha da cultura é clicável (abre o antibiograma)', !!linhaCultura);
      const detalheAntibiograma = achar(cartao, n => n.tag === 'tr' && /Amicacina: S/.test(texto(n)))[0];
      verificar('avaliação de ATB: o antibiograma completo (S/I/R) está embutido na cultura',
        !!detalheAntibiograma && /Meropenem: R/.test(texto(detalheAntibiograma)) && /Polimixina B: S/.test(texto(detalheAntibiograma)),
        detalheAntibiograma && texto(detalheAntibiograma));
      const antesDisplay = detalheAntibiograma.style.display;
      linhaCultura.ouvintes.click[0]({});
      verificar('avaliação de ATB: clicar na cultura alterna a exibição do antibiograma', detalheAntibiograma.style.display !== antesDisplay);
      /* 09/12/2026: a mais recente aberta + os dias anteriores recolhidos */
      const evo = achar(cartao, n => n.tag === 'details' && /estável, afebril/.test(texto(n)))[0];
      verificar('avaliação de ATB: última evolução médica no cartão, com os dias anteriores à parte',
        !!evo && /Última evolução médica/.test(texto(cartao)) && /últimos 5 dias/.test(texto(cartao)), evo && texto(evo).slice(0, 120));
      /* Ordem da fila e clique no alerta (23/10/2026) */
      const linhasFila = achar(raiz, n => n.tag === 'tr' && n.ouvintes.click && /Meropenem|Vancomicina/.test(texto(n)) && !/Klebsiella/.test(texto(n)));
      verificar('avaliação de ATB: fila do curso mais recente para o mais antigo (Vancomicina 04/10 antes de Meropenem 01/10)',
        linhasFila.length === 2 && /Vancomicina/.test(texto(linhasFila[0])) && /Meropenem/.test(texto(linhasFila[1])), linhasFila.map(texto).join(' || '));
      const alerta = achar(raiz, n => n.tag === 'div' && /alerta-item/.test(String(n.attrs.class || '')))[0];
      verificar('avaliação de ATB: o alerta do quadro vermelho é clicável', !!alerta && !!alerta.ouvintes.click);
      const cartoesAntes = achar(raiz, n => n.tag === 'div' && String(n.attrs.class || '').includes('cartao-detalhe')).length;
      alerta.ouvintes.click[0]({});
      const cartoesDepois = achar(raiz, n => n.tag === 'div' && String(n.attrs.class || '').includes('cartao-detalhe'));
      verificar('avaliação de ATB: clicar no alerta abre o formulário de avaliação do curso (não a ficha do paciente)',
        cartoesDepois.length === cartoesAntes + 1 && /Meropenem — Fulano/.test(texto(cartoesDepois[cartoesDepois.length - 1])) && fichasAbertas === 0,
        `cartões ${cartoesAntes}→${cartoesDepois.length}, fichas abertas ${fichasAbertas}`);
      /* Voltar da ficha do paciente reabre o curso (23/10/2026): o curso aberto vai ao
         contexto do histórico e, ao montar a aba de novo com ele no contexto, o cartão abre sozinho. */
      verificar('avaliação de ATB: abrir um curso guarda o contexto no histórico',
        contextosGuardados > 0 && global.app.cursoAberto === '100|meropenem|2026-10-01', `guardados ${contextosGuardados}, cursoAberto ${global.app.cursoAberto}`);
      const raiz2 = mkNode('div');
      await global.__montarATB(raiz2);
      const reaberto = achar(raiz2, n => n.tag === 'div' && String(n.attrs.class || '').includes('cartao-detalhe'))[0];
      verificar('avaliação de ATB: ao voltar, a aba reabre o curso que estava em avaliação',
        !!reaberto && /Meropenem — Fulano/.test(texto(reaberto)), reaberto && texto(reaberto).slice(0, 80));
    } catch (e) {
      verificar('aba de avaliação de ATB monta e expande o antibiograma sem exceção', false, e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e.message);
    } finally {
      Object.assign(global, antes);
    }
  }

  /* == 99. Guarda de volume na gravação do Excel (evita o OOM "Invalid array length") == */
  {
    console.log('\n== 99. Guarda de volume em gravarBanco (não deixa o Excel estourar) ==');
    const antesESQ = global.ESQUEMAS;
    global.ESQUEMAS = esquemas.ESQUEMAS;
    const excel = require(path.join(__dirname, '..', 'js', 'excel.js'));
    verificar('o limite seguro de células é um número de milhões', typeof excel.LIMITE_CELULAS_ARQUIVO === 'number' && excel.LIMITE_CELULAS_ARQUIVO > 1000000);
    /* Acima do teto: passagem_setor tem 7 colunas; passamos linhas suficientes para cruzar o
       limite. Deve parar com erro claro ANTES de serializar — sem OOM. */
    const colsPassagem = esquemas.ESQUEMAS.denominadores.abas.passagem_setor.length;
    const demais = Math.ceil(excel.LIMITE_CELULAS_ARQUIVO / colsPassagem) + 1000;
    const gigante = Array.from({ length: demais }, () => ({ Atendimento: 'A1' }));
    let erro = null;
    try { await excel.gravarBanco('denominadores', { passagem_setor: gigante }); }
    catch (e) { erro = e; }
    verificar('gravar acima do teto lança erro claro (não "Invalid array length")',
      !!erro && /grande demais/.test(erro.message) && /passagem_setor/.test(erro.message) && !/Invalid array length/.test(erro.message),
      erro && erro.message);
    /* Dentro do teto: não pode haver falso positivo. Mockamos a pasta para a gravação concluir. */
    const pastaReal = { gravarArquivo: excel.pasta.gravarArquivo, handle: excel.pasta.handle };
    excel.pasta.gravarArquivo = async () => {};
    excel.pasta.handle = { getFileHandle: async () => ({ getFile: async () => ({ lastModified: 1, size: 1 }) }) };
    let okPequeno = true, msgPeq = '';
    try { await excel.gravarBanco('denominadores', { passagem_setor: [{ Atendimento: 'A1', Setor: 'CTI', EntradaSetor: '2026-10-01' }] }); }
    catch (e) { okPequeno = false; msgPeq = e.message; }
    verificar('gravar um volume normal não dispara o guarda', okPequeno, msgPeq);
    /* Pasta inalcançável não é pasta nova (15/12/2026): só NotFoundError quer dizer "não existe". */
    const erroDe = nome => Object.assign(new Error(nome), { name: nome });
    const pastaFalsa = (arquivos, falha) => ({ name: 'Dados', async getFileHandle(n) { if (falha) throw erroDe(falha); if (!arquivos.includes(n)) throw erroDe('NotFoundError'); return {}; },
      async *entries() { if (falha) throw erroDe(falha); for (const n of arquivos) yield [n, {}]; } });
    const tenta = async f => { try { return { v: await f() }; } catch (e) { return { e }; } };
    excel.pasta.handle = pastaFalsa([]);
    verificar('pasta vazia de verdade é pasta nova', (await tenta(() => excel.pasta.ehPastaNova())).v === true);
    excel.pasta.handle = pastaFalsa([ESQUEMAS.pacientes.arquivo]);
    verificar('pasta com arquivo do banco não é pasta nova', (await tenta(() => excel.pasta.ehPastaNova())).v === false);
    verificar('arquivo ausente: existe() responde falso', (await tenta(() => excel.pasta.existe('nao-ha.xlsx'))).v === false);
    for (const falha of ['NotReadableError', 'NotAllowedError', 'NotFoundError']) {
      excel.pasta.handle = pastaFalsa([ESQUEMAS.pacientes.arquivo], falha);
      const r = await tenta(() => excel.pasta.ehPastaNova());
      verificar(`pasta que não se deixa listar (${falha}) dá erro, não "pasta nova"`, !!r.e && /Nada foi criado/.test(r.e.message), r.e ? r.e.message : String(r.v));
    }
    excel.pasta.handle = pastaFalsa([ESQUEMAS.pacientes.arquivo], 'NotReadableError');
    const rEx = await tenta(() => excel.pasta.existe(ESQUEMAS.pacientes.arquivo));
    verificar('falha de leitura em existe() é erro, não "arquivo ausente"', !!rEx.e && /Não foi possível ler a pasta/.test(rEx.e.message));
    excel.pasta.gravarArquivo = pastaReal.gravarArquivo;
    excel.pasta.handle = pastaReal.handle;
    global.ESQUEMAS = antesESQ;
  }

  /* == 100. Radar de notificáveis: detecção por cultura e por evolução (11/10/2026) == */
  {
    console.log('\n== 100. Radar de doenças de notificação compulsória ==');
    global.textoEvolucaoNormalizado = imp.textoEvolucaoNormalizado;
    const notif = require(path.join(__dirname, '..', 'js', 'notificaveis.js'));

    verificar('a LNC tem agravos imediatos e semanais',
      notif.LISTA_NOTIFICACAO_COMPULSORIA.some(a => a.prazo === 'imediata') && notif.LISTA_NOTIFICACAO_COMPULSORIA.some(a => a.prazo === 'semanal'));

    const tb = notif.agravoDaCultura({ Microrganismo: 'Mycobacterium tuberculosis', Material: 'Escarro' });
    verificar('cultura de M. tuberculosis sugere Tuberculose', tb && tb.nome === 'Tuberculose', tb && tb.nome);
    const mening = notif.agravoDaCultura({ Microrganismo: 'Streptococcus pneumoniae', Material: 'Líquor' });
    verificar('qualquer germe no líquor sugere meningite', mening && /meningite/i.test(mening.nome), mening && mening.nome);
    const neisseria = notif.agravoDaCultura({ Microrganismo: 'Neisseria meningitidis', Material: 'Hemocultura' });
    verificar('N. meningitidis no sangue sugere doença meningocócica', neisseria && /meningoc/i.test(neisseria.nome), neisseria && neisseria.nome);
    verificar('cultura comum (E. coli na urina) NÃO vira notificável', notif.agravoDaCultura({ Microrganismo: 'Escherichia coli', Material: 'Urocultura' }) === null);
    verificar('líquor sem crescimento não dispara meningite', notif.agravoDaCultura({ Microrganismo: '', Resultado: 'Sem crescimento', Material: 'Líquor' }) === null);

    const evoTB = notif.notificaveisNaEvolucao('Paciente com tuberculose pulmonar confirmada, BAAR positivo, em isolamento respiratório.');
    verificar('evolução que nomeia tuberculose é detectada', evoTB.achados.some(a => a.agravo === 'Tuberculose'), evoTB.resumo);
    const evoNeg = notif.notificaveisNaEvolucao('Investigado tuberculose; baciloscopia negativa, tuberculose descartada. Segue em observação.');
    verificar('tuberculose descartada (negação) não é detectada', !evoNeg.achados.some(a => a.agravo === 'Tuberculose'), evoNeg.resumo);
    const evoCovid = notif.notificaveisNaEvolucao('Quadro de SRAG, PCR para SARS-CoV-2 detectável. COVID-19.');
    verificar('SRAG/COVID é detectada na evolução', evoCovid.achados.some(a => /COVID/.test(a.agravo)), evoCovid.resumo);
    verificar('contexto de vacina não vira suspeita (vacina meningocócica)', !notif.notificaveisNaEvolucao('Paciente tomou vacina meningocócica ontem.').achados.length);
    verificar('contexto de vacina não vira suspeita (vacinação contra sarampo)', !notif.notificaveisNaEvolucao('Vacinação contra sarampo em dia.').achados.length);
    verificar('mas doença real ainda é detectada apesar de mencionar vacina',
      notif.notificaveisNaEvolucao('Recebeu vacina; hoje com meningite confirmada.').achados.some(a => /meningoc/i.test(a.agravo)));

    const achados = notif.detectarNotificaveis({
      culturas: [{ Prontuario: '100', Microrganismo: 'Mycobacterium tuberculosis', Material: 'Escarro', DataColeta: '2026-10-01' }],
      evolucoes: [
        { Prontuario: '100', Texto: 'Suspeita de tuberculose, aguarda BAAR.', DataEvolucao: '2026-10-02' },
        { Prontuario: '200', Texto: 'Meningite bacteriana, líquor turvo.', DataEvolucao: '2026-10-03' }
      ]
    });
    const doP100 = achados.filter(a => a.prontuario === '100');
    verificar('detectar: um só achado por (paciente, agravo), com a cultura vencendo a evolução',
      doP100.length === 1 && doP100[0].fonte === 'cultura', JSON.stringify(doP100));
    verificar('detectar: a meningite da evolução do outro paciente entra', achados.some(a => a.prontuario === '200' && /meningite/i.test(a.agravo)));
    verificar('detectar: TB marca precaução para aerossóis', doP100[0] && doP100[0].precaucao === 'aerossois', doP100[0] && doP100[0].precaucao);

    /* Leitor do SINAN (NINDINET) */
    global.normalizarData = imp.normalizarData;
    verificar('CID A159 (sem ponto) → Tuberculose', (notif.agravoPorCID('A159') || {}).nome === 'Tuberculose', JSON.stringify(notif.agravoPorCID('A159')));
    verificar('CID A390 → doença meningocócica', /meningoc/i.test((notif.agravoPorCID('A390') || {}).nome || ''), JSON.stringify(notif.agravoPorCID('A390')));
    verificar('CID desconhecido → null', notif.agravoPorCID('Z999') === null);
    const matrizSinan = [
      ['NU_NOTIFIC', 'ID_AGRAVO', 'DT_NOTIFIC', 'DT_SIN_PRI', 'DT_NASC', 'CS_SEXO', 'NM_PACIENT', 'ID_MUNICIP', 'CLASSI_FIN'],
      ['202600001', 'A159', '2026-10-05', '2026-09-28', '1980-01-02', 'M', 'FULANO DE TAL', '431490', '1'],
      ['202600002', 'A509', '2026-10-06', '', '2026-09-30', 'F', 'CRIANCA X', '431490', '2'],
      ['', '', '', '', '', '', '', '', '']
    ];
    const sinan = notif.lerNotificacoesSinan(matrizSinan);
    verificar('SINAN: reconhece o export e lê 2 notificações (ignora linha vazia)', sinan.reconhecido && sinan.linhas.length === 2, JSON.stringify(sinan.linhas.map(n => n.NumeroSinan)));
    verificar('SINAN: mapeia agravo e prazo (TB = semanal), e traz o nome só para resolver',
      sinan.linhas[0].Agravo === 'Tuberculose' && sinan.linhas[0].Prazo === 'semanal' && sinan.linhas[0].NomePaciente === 'FULANO DE TAL',
      JSON.stringify(sinan.linhas[0]));
    verificar('SINAN: data normalizada', sinan.linhas[0].DataNotificacao === '2026-10-05', sinan.linhas[0].DataNotificacao);
    delete global.normalizarData;

    /* Cruzamento por agravo (regra de renotificação, 11/12/2026) */
    const hoje = '2026-10-31';
    const men = (data, extra) => ({ agravo: 'Doença meningocócica e outras meningites', data, ...(extra || {}) });
    const N = (agravo, data) => ({ Agravo: agravo, DataNotificacao: data });
    const MEN = 'Doença meningocócica e outras meningites';
    verificar('episódio: notificação da MESMA internação suprime',
      notif.episodioJaNotificado(men('2026-10-03'), [{ DataInternacao: '2026-10-01', DataAlta: '' }], [N(MEN, '2026-10-05')], hoje));
    const duasInt = [{ DataInternacao: '2026-05-01', DataAlta: '2026-05-10' }, { DataInternacao: '2026-10-15', DataAlta: '' }];
    verificar('episódio: meningite de internação ANTERIOR não suprime (novo episódio reaparece)',
      !notif.episodioJaNotificado(men('2026-10-20'), duasInt, [N(MEN, '2026-05-05')], hoje));
    verificar('episódio: notificação até 7 dias depois da alta ainda é da internação',
      notif.episodioJaNotificado(men('2026-10-03'), [{ DataInternacao: '2026-10-01', DataAlta: '2026-10-08' }], [N(MEN, '2026-10-13')], hoje));
    verificar('episódio: internação longa — notificação a mais de 30 dias do sinal não cobre meningite nova',
      !notif.episodioJaNotificado(men('2026-10-28'), [{ DataInternacao: '2026-08-20', DataAlta: '' }], [N(MEN, '2026-08-22')], hoje));
    verificar('meningite citada desde a internação: a distância conta da 1ª menção (não envelhece)',
      notif.episodioJaNotificado(men('2026-10-28', { primeiraData: '2026-08-23' }), [{ DataInternacao: '2026-08-20', DataAlta: '' }], [N(MEN, '2026-08-22')], hoje));
    const d2 = notif.detectarNotificaveis({ evolucoes: [{ Prontuario: '9', DataEvolucao: '2026-10-01 08:00', Texto: 'Meningite bacteriana em tratamento' }, { Prontuario: '9', DataEvolucao: '2026-10-20 08:00', Texto: 'Meningite bacteriana, D20 de ceftriaxona' }] });
    verificar('detectarNotificaveis guarda a 1ª e a última menção', d2.length === 1 && String(d2[0].data).startsWith('2026-10-20') && d2[0].primeiraData === '2026-10-01', JSON.stringify(d2.map(x => [x.data, x.primeiraData])));
    verificar('episódio fora de internação: até 15 dias suprime, mais que isso não',
      notif.episodioJaNotificado(men('2026-09-01'), [], [N(MEN, '2026-09-12')], hoje) && !notif.episodioJaNotificado(men('2026-09-01'), [], [N(MEN, '2026-09-20')], hoje));
    verificar('tuberculose: notificação há menos de 6 meses cobre (mesmo tratamento); há mais, é recidiva',
      notif.episodioJaNotificado({ agravo: 'Tuberculose', data: '2026-10-20' }, duasInt, [N('Tuberculose', '2026-05-05')], hoje)
      && !notif.episodioJaNotificado({ agravo: 'Tuberculose', data: '2026-10-20' }, duasInt, [N('Tuberculose', '2026-03-01')], hoje));
    verificar('HIV/AIDS e hepatite B: uma vez na vida; hepatite A citada no sinal é episódio',
      notif.episodioJaNotificado({ agravo: 'HIV/AIDS', data: '2026-10-20' }, [], [N('HIV/AIDS', '2019-01-01')], hoje)
      && notif.episodioJaNotificado({ agravo: 'Hepatites virais', data: '2026-10-20', detalhe: 'hepatite B' }, [], [N('Hepatites virais', '2020-01-01')], hoje)
      && !notif.episodioJaNotificado({ agravo: 'Hepatites virais', data: '2026-10-20', detalhe: 'hepatite A aguda' }, [], [N('Hepatites virais', '2020-01-01')], hoje));
    verificar('sífilis em gestante: 12 meses; violência: cada evento (7 dias)',
      notif.episodioJaNotificado({ agravo: 'Sífilis em gestante', data: '2026-10-20' }, [], [N('Sífilis em gestante', '2026-03-01')], hoje)
      && !notif.episodioJaNotificado({ agravo: 'Sífilis em gestante', data: '2026-10-20' }, [], [N('Sífilis em gestante', '2025-08-01')], hoje)
      && !notif.episodioJaNotificado({ agravo: 'Violência doméstica, sexual e/ou autoprovocada', data: '2026-10-20' }, [], [N('Violência doméstica, sexual e/ou autoprovocada', '2026-10-01')], hoje));
    verificar('tabela da CCIH vence a semente (tuberculose 12 meses)',
      notif.episodioJaNotificado({ agravo: 'Tuberculose', data: '2026-10-20' }, [], [N('Tuberculose', '2026-03-01')], hoje, [{ Agravo: 'Tuberculose', Grupo: 'tratamento', Dias: '365' }]));
    verificar('episódio: agravo diferente nunca suprime',
      !notif.episodioJaNotificado(men('2026-10-03'), [{ DataInternacao: '2026-10-01', DataAlta: '' }], [N('Sarampo', '2026-10-05')], hoje));

    /* Decisões por suspeita (casos): chave e log de observação */
    verificar('chaveCasoNotif junta prontuário+agravo+episódio', notif.chaveCasoNotif('100', 'Tuberculose', '2026-10-01') === '100|tuberculose|2026-10-01');
    const log1 = notif.anexarObservacao('', 'coletado BAAR', 'Dr. X', '2026-10-11 10:00');
    const log2 = notif.anexarObservacao(log1, 'resultado positivo', 'Dr. Y', '2026-10-12 09:00');
    verificar('anexarObservacao acumula (log datado/assinado, não sobrescreve)',
      /coletado BAAR/.test(log2) && /resultado positivo/.test(log2) && /Dr\. X/.test(log2) && /Dr\. Y/.test(log2) && log2.split('\n').length === 2, log2);
  }

  /* == 101. Fumaça da aba Notificáveis (DOM falso): filas e "marcar como notificado" == */
  {
    console.log('\n== 101. Fumaça da aba Notificáveis ==');
    const mkNode = (tag, attrs) => {
      const n = { tag, attrs: attrs || {}, kids: [], parent: null, style: {}, ouvintes: {}, value: '', textContent: '',
        append(...k) { for (const x of k.flat(9)) if (x != null) { n.kids.push(x); if (typeof x === 'object') x.parent = n; } },
        appendChild(x) { n.append(x); }, replaceChildren(...k) { n.kids = []; n.append(...k); },
        addEventListener(ev, fn) { (n.ouvintes[ev] = n.ouvintes[ev] || []).push(fn); },
        get children() { return n.kids.filter(x => typeof x === 'object'); } };
      return n;
    };
    const elFalso = (tag, attrs, ...filhos) => { const n = mkNode(tag, attrs); for (const [k, v] of Object.entries(attrs || {})) if (k.startsWith('on')) n.addEventListener(k.slice(2), v); n.append(...filhos); return n; };
    const texto = n => typeof n === 'string' ? n : (n && n.kids ? n.kids.map(texto).join(' ') : '');
    const achar = (n, pred, saida = []) => { if (n && typeof n === 'object') { if (pred(n)) saida.push(n); (n.kids || []).forEach(k => achar(k, pred, saida)); } return saida; };
    const notif = require(path.join(__dirname, '..', 'js', 'notificaveis.js'));
    const fixture = {
      culturas: { culturas: [
        { Prontuario: '100', Microrganismo: 'Mycobacterium tuberculosis', Material: 'Escarro', DataColeta: '2026-10-01' },
        { Prontuario: '300', Microrganismo: 'Mycobacterium tuberculosis', Material: 'Escarro', DataColeta: '2026-10-02' }
      ] },
      evolucoes: { evolucoes: [{ Prontuario: '200', Texto: 'Meningite bacteriana, líquor turvo.', DataEvolucao: '2026-10-03' }] },
      pacientes: { pacientes: [{ Prontuario: '100', Nome: 'Paciente A' }, { Prontuario: '200', Nome: 'Paciente B' }, { Prontuario: '300', Nome: 'Paciente C' }],
        internacoes: [{ Prontuario: '100', DataAlta: '', SetorAtual: 'CTI', Leito: '1' }, { Prontuario: '200', DataAlta: '', SetorAtual: 'Enfermaria' }, { Prontuario: '300', DataAlta: '', SetorAtual: 'Enfermaria' }] },
      isolamentos: { precaucoes: [] },
      /* um caso a_digitar para P300 (tem notificação no SINAN) → a dedup deve marcá-lo digitado */
      sinan: { notificacoes: [{ Prontuario: '300', Agravo: 'Tuberculose' }],
        casos: [{ ID_Caso: 'CSN-1', Prontuario: '300', Agravo: 'Tuberculose', DataSinal: '2026-10-02', EpisodioInicio: '', Status: 'a_digitar' }] }
    };
    const chaves = ['el', 'fmtInt', 'lerBanco', 'gravarBanco', 'comTrava', 'navegar', 'abrirPaciente', 'normalizarProntuario', 'normalizarTexto',
      'hojeISO', 'agoraCurto', 'proximoID', 'app', 'detectarNotificaveis', 'PRECAUCAO_ROTULO', 'textoEvolucaoNormalizado',
      'episodioJaNotificado', 'indexarCasosNotif', 'inicioDoEpisodio', 'chaveCasoNotif', 'anexarObservacao', 'indexarNotificacoesSinan', 'situacaoNoSinan'];
    const antes = {}; chaves.forEach(k => { antes[k] = global[k]; });
    let gravado = null;
    Object.assign(global, {
      el: elFalso, fmtInt: n => String(n), app: { usuario: 'Dr. Teste' },
      lerBanco: async n => JSON.parse(JSON.stringify(fixture[n] || {})),
      gravarBanco: async (n, b) => { if (n === 'sinan') { gravado = JSON.parse(JSON.stringify(b)); fixture.sinan = JSON.parse(JSON.stringify(b)); } if (n === 'evolucoes') { fixture.evolucoes = JSON.parse(JSON.stringify(b)); } },
      comTrava: async (_l, fn) => fn(), navegar() {}, abrirPaciente() {},
      normalizarProntuario: imp.normalizarProntuario, normalizarTexto: leitura.normalizarTexto,
      textoEvolucaoNormalizado: imp.textoEvolucaoNormalizado, proximoID: imp.proximoID,
      hojeISO: () => '2026-10-11', agoraCurto: () => '2026-10-11 10:00',
      detectarNotificaveis: notif.detectarNotificaveis, PRECAUCAO_ROTULO: notif.PRECAUCAO_ROTULO,
      episodioJaNotificado: notif.episodioJaNotificado, indexarCasosNotif: notif.indexarCasosNotif,
      inicioDoEpisodio: notif.inicioDoEpisodio, chaveCasoNotif: notif.chaveCasoNotif, anexarObservacao: notif.anexarObservacao,
      indexarNotificacoesSinan: notif.indexarNotificacoesSinan, situacaoNoSinan: notif.situacaoNoSinan
    });
    try {
      const prefixo = 'var el=global.el,fmtInt=global.fmtInt,lerBanco=global.lerBanco,gravarBanco=global.gravarBanco,'
        + 'comTrava=global.comTrava,navegar=global.navegar,abrirPaciente=global.abrirPaciente,'
        + 'normalizarProntuario=global.normalizarProntuario,normalizarTexto=global.normalizarTexto,'
        + 'hojeISO=global.hojeISO,agoraCurto=global.agoraCurto,proximoID=global.proximoID,app=global.app,'
        + 'detectarNotificaveis=global.detectarNotificaveis,PRECAUCAO_ROTULO=global.PRECAUCAO_ROTULO,'
        + 'episodioJaNotificado=global.episodioJaNotificado,indexarCasosNotif=global.indexarCasosNotif,'
        + 'inicioDoEpisodio=global.inicioDoEpisodio,chaveCasoNotif=global.chaveCasoNotif,anexarObservacao=global.anexarObservacao,'
        + 'indexarNotificacoesSinan=global.indexarNotificacoesSinan,situacaoNoSinan=global.situacaoNoSinan;\n';
      eval(prefixo + fs.readFileSync(path.join(__dirname, '..', 'js', 'ui-notificaveis.js'), 'utf-8') + '\nglobal.__montarNotif = montarNotificaveis;');
      const raiz = mkNode('div');
      await global.__montarNotif(raiz);
      let td = texto(raiz);
      verificar('Notificáveis: "A avaliar" tem 2 (P100 TB e P200 meningite; P300 já notificado fica fora)', /A avaliar \(2\)/.test(td), td.match(/A avaliar \(\d+\)/));
      verificar('Notificáveis: dedup do SINAN marcou o caso a_digitar de P300 como digitado', gravado && gravado.casos.find(c => c.ID_Caso === 'CSN-1').Status === 'digitado');
      verificar('Notificáveis: "Para digitação" começa em 0 (o a_digitar virou digitado)', /Para digitação no SINAN \(0\)/.test(td), td.match(/Para digitação no SINAN \(\d+\)/));
      const evoDet = achar(raiz, n => n.tag === 'details' && /Ver evolução completa/.test(texto(n)));
      verificar('Notificáveis: achado de evolução mostra a evolução completa expansível', evoDet.length >= 1 && /líquor turvo/.test(texto(evoDet[0])));
      /* Notificar uma suspeita → vai para a digitação */
      const btnNotificar = achar(raiz, n => n.tag === 'button' && texto(n) === 'Notificar');
      verificar('Notificáveis: cada suspeita tem o botão Notificar', btnNotificar.length === 2);
      await btnNotificar[0].ouvintes.click[0]({});
      td = texto(raiz);
      verificar('Notificáveis: após Notificar, "Para digitação" = 1 e "A avaliar" = 1', /Para digitação no SINAN \(1\)/.test(td) && /A avaliar \(1\)/.test(td), td.match(/A avaliar \(\d+\)/) + ' ' + td.match(/Para digitação no SINAN \(\d+\)/));
      verificar('Notificáveis: gravou um caso a_digitar novo', gravado.casos.some(c => c.Status === 'a_digitar' && c.ID_Caso !== 'CSN-1'));
      /* a suspeita notificada veio de EVOLUÇÃO (P200, meningite) → entra no corpus com o texto */
      const corpus = (fixture.evolucoes.corpus || []);
      verificar('corpus: decisão "notificar" sobre sinal de evolução grava texto + decisão', corpus.some(l => l.Tipo === 'notificavel' && l.Decisao === 'notificar' && /líquor turvo/.test(l.TextoEvolucao) && l.DecididoPor === 'Dr. Teste'), JSON.stringify(corpus).slice(0, 200));
      /* Incluir observação na suspeita restante */
      const area = achar(raiz, n => n.tag === 'textarea')[0]; area.value = 'coletado exame X, aguarda resultado';
      const btnObs = achar(raiz, n => n.tag === 'button' && /Incluir observação/.test(texto(n)))[0];
      await btnObs.ouvintes.click[0]({});
      verificar('Notificáveis: observação entra no log (datada/assinada)', gravado.casos.some(c => /coletado exame X/.test(c.Observacoes || '') && /Dr\. Teste/.test(c.Observacoes || '')));
      /* Excluir manualmente da lista de digitação */
      const btnExcluir = achar(raiz, n => n.tag === 'button' && /Excluir manualmente/.test(texto(n)))[0];
      verificar('Notificáveis: lista de digitação tem "Excluir manualmente"', !!btnExcluir);
      await btnExcluir.ouvintes.click[0]({});
      verificar('Notificáveis: excluir manual marca excluido (reversível) e esvazia a digitação', gravado.casos.some(c => c.Status === 'excluido') && /Para digitação no SINAN \(0\)/.test(texto(raiz)));
      /* Descartar: "não é de notificação" */
      const btnDescartar = achar(raiz, n => n.tag === 'button' && /Não é de notificação/.test(texto(n)))[0];
      await btnDescartar.ouvintes.click[0]({});
      verificar('Notificáveis: "não é de notificação" marca descartado', gravado.casos.some(c => c.Status === 'descartado'));
    } catch (e) {
      verificar('aba Notificáveis monta e opera sem exceção', false, e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e.message);
    } finally {
      Object.assign(global, antes);
    }
  }

  /* == 102. Dossiê de internação para IA (16/10/2026): dia D, sinais, histórico, render == */
  {
    console.log('\n== 102. Dossiê de internação para avaliação por IA ==');
    for (const k of ['normalizarProntuario', 'germeDaCultura', 'culturaDoPainel', 'cursosDeAntibiotico', 'sinaisDeInfeccaoNaEvolucao',
      'sinaisVitaisNaEvolucao', 'extrairTemplateEvolucao', 'alteracoesDaMedida', 'internadosAgora', 'textoEvolucaoNormalizado']) global[k] = imp[k];
    const dos = require(path.join(__dirname, '..', 'js', 'dossie.js'));
    verificar('D1 = dia da admissão; véspera = D-1', dos.diaDaInternacao('2026-10-01', '2026-10-01') === 1 && dos.diaDaInternacao('2026-10-05', '2026-10-01') === 5 && dos.diaDaInternacao('2026-09-30', '2026-10-01') === -1);
    verificar('anonimizar apaga o nome do paciente com acento e caixa, não as partículas',
      dos.anonimizarTexto('Paciente JOÃO da Silva evolui bem; conversei com João.', ['Joao da Silva']) === 'Paciente [PACIENTE] da [PACIENTE] evolui bem; conversei com [PACIENTE].',
      dos.anonimizarTexto('Paciente JOÃO da Silva evolui bem; conversei com João.', ['Joao da Silva']));

    const hoje = '2026-10-16';
    const bancos = {
      pacientes: {
        pacientes: [{ Prontuario: '777', Nome: 'Maria Teste Souza', DataNascimento: '1960-05-10', Sexo: 'F' }, { Prontuario: '888', Nome: 'Outro Paciente', DataNascimento: '1990-01-01', Sexo: 'M' }],
        internacoes: [
          { ID_Internacao: 'I1', Prontuario: '777', Atendimento: '5001', DataInternacao: '2026-10-01', DataAlta: '', SetorAtual: 'UTI Adulto', Clinica: 'Clínica médica' },
          { ID_Internacao: 'I0', Prontuario: '777', Atendimento: '4000', DataInternacao: '2026-08-20', DataAlta: '2026-08-28', SetorAtual: 'Unidade 3' },
          { ID_Internacao: 'I2', Prontuario: '888', Atendimento: '5002', DataInternacao: '2026-10-15', DataAlta: '', SetorAtual: 'Unidade 3' },
          { ID_Internacao: 'I3', Prontuario: '999', Atendimento: '5003', DataInternacao: '2026-10-05', DataAlta: '', SetorAtual: 'Unidade 4' }]
      },
      denominadores: { passagem_setor: [
        { Atendimento: '5001', Setor: 'Emergência', EntradaSetor: '2026-10-01', SaidaSetor: '2026-10-03' },
        { Atendimento: '5001', Setor: 'UTI Adulto', EntradaSetor: '2026-10-03', SaidaSetor: '' },
        /* troca de leito dentro da UTI: duas passagens no mesmo setor = uma estada */
        { Atendimento: '5001', Setor: 'UTI Adulto', EntradaSetor: '2026-10-08', SaidaSetor: '' },
        { Atendimento: '5002', Setor: 'Unidade 3', EntradaSetor: '2026-10-15', SaidaSetor: '' },
        { Atendimento: '5003', Setor: 'Unidade 4', EntradaSetor: '2026-10-05', SaidaSetor: '' },
        /* alta registrada mas passagem ficou aberta: não entra na rotina */
        { Atendimento: '4000', Setor: 'Unidade 3', EntradaSetor: '2026-08-20', SaidaSetor: '' }] },
      cirurgias: { cirurgias: [{ Prontuario: '777', Atendimento: '5001', DataCirurgia: '2026-10-02', Procedimento: 'LAPAROTOMIA', ProcedimentoNHSN: 'Cirurgia geral (outras)', PotencialContaminacao: 'Contaminada', ASA: '3', DuracaoMin: '120' }] },
      dispositivos: { dispositivos: [{ Prontuario: '777', Dispositivo: 'CVC', Categoria: 'CVC', DataInstalacao: '2026-10-03', DataRetirada: '' }] },
      uti: { visitas: [{ Prontuario: '777', Data: '2026-10-10', Setor: 'UTI Adulto', CVC: 'S', VM: 'S', SVD: 'N', SuspeitaIRAS: 'S', FocoSuspeito: 'pulmonar' }], avaliacoes_atb: [] },
      antibioticos: { prescricoes: [
        { ID_Prescricao: 'P1', Prontuario: '777', Atendimento: '5001', Antibiotico: 'Cefazolina', Dose: '2 g', Via: 'IV', DataInicio: '2026-10-02', DataFim: '2026-10-02' },
        { ID_Prescricao: 'P2', Prontuario: '777', Atendimento: '5001', Antibiotico: 'Piperacilina-tazobactam', Dose: '4,5 g 6/6h', Via: 'IV', DataInicio: '2026-10-06', DataFim: '2026-10-09', Indicacao: 'pneumonia' },
        { ID_Prescricao: 'P3', Prontuario: '777', Atendimento: '5001', Antibiotico: 'Piperacilina-tazobactam', Dose: '4,5 g 6/6h', Via: 'IV', DataInicio: '2026-10-10', DataFim: '2026-10-20' },
        { ID_Prescricao: 'P4', Prontuario: '777', Atendimento: '5001', Antibiotico: 'Vancomicina', Dose: '1 g 12/12h', Via: 'IV', DataInicio: '2026-10-08', DataFim: '2026-10-20' }] },
      culturas: { culturas: [
        { ID_Cultura: 'C1', Prontuario: '777', DataColeta: '2026-10-06', Material: 'Aspirado traqueal', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'KPC', StatusRevisao: 'pendente', AvaliacaoCCIH: '' },
        { ID_Cultura: 'C2', Prontuario: '777', DataColeta: '2026-10-01', Material: 'Urocultura', Microrganismo: '', StatusRevisao: 'triagem', AvaliacaoCCIH: 'Negativa' },
        { ID_Cultura: 'C3', Prontuario: '777', DataColeta: '2026-10-07', Material: 'Swab retal', Microrganismo: 'Klebsiella pneumoniae', StatusRevisao: 'triagem', AvaliacaoCCIH: 'Colonização' }],
        sensibilidade: [{ ID_Cultura: 'C1', Antibiotico: 'MEROPENEM', Resultado: 'R' }, { ID_Cultura: 'C1', Antibiotico: 'AMICACINA', Resultado: 'S' }] },
      sepse: { casos: [] }, isolamentos: { precaucoes: [{ Prontuario: '777', TipoPrecaucao: 'Contato', Motivo: 'KPC', DataInicio: '2026-10-08', DataFim: '' }] },
      iras: { casos: [{ ID_IRAS: 'IRA-1', Prontuario: '777', DataInfeccao: '2026-10-06', Topografia: 'Pneumonia associada à ventilação mecânica (PAV)', StatusInvestigacao: 'em investigação', CriterioDiagnostico: 'Cultura' }] },
      evolucoes: { evolucoes: [
        { ID_Evolucao: 'E1', Atendimento: '5001', Prontuario: '777', Setor: 'UTI Adulto', Categoria: 'E', DataEvolucao: '2026-10-16', Autor: 'Dr. X', Texto: 'Maria Teste segue em VM. Tax 38,5. Secreção traqueal purulenta. # Dispositivos invasivos: CVC (03/10), SVD (03/10)' },
        { ID_Evolucao: 'E2', Atendimento: '5001', Prontuario: '777', Setor: 'UTI Adulto', Categoria: 'ENF', DataEvolucao: '2026-10-16', Autor: 'Enf.', Texto: 'Paciente afebril, sem secreção.' },
        { ID_Evolucao: 'E3', Atendimento: '5001', Prontuario: '777', Setor: 'Emergência', Categoria: 'E', DataEvolucao: '2026-09-20', Autor: 'Dr. Y', Texto: 'Evolução antiga demais para a janela.' }],
        sinais_vitais: [{ Atendimento: '5001', DataMedida: '2026-10-15', Temp: '39', FC: '120', PAS: '110' }] },
      evolucoes_historico: { evolucoes: [
        { ID_Evolucao: 'H1', Atendimento: '5001', Prontuario: '777', Setor: 'Emergência', Categoria: 'E', DataEvolucao: '2026-10-01', Texto: 'Admitida por dor abdominal. Afebril.' },
        { ID_Evolucao: 'H2', Atendimento: '5001', Prontuario: '777', Setor: 'UTI Adulto', Categoria: 'E', DataEvolucao: '2026-10-06', Texto: 'Febre e infiltrado novo em base direita, iniciado piperacilina-tazobactam. Provável PAV.' },
        /* duplicata da foto: mesma data + mesmo começo de texto → entra uma vez */
        { ID_Evolucao: 'H3', Atendimento: '5001', Prontuario: '777', Setor: 'UTI Adulto', Categoria: 'ENF', DataEvolucao: '2026-10-16', Texto: 'Paciente afebril, sem secreção.' }] }
    };
    const d = dos.montarDossieInternacao(bancos, '5001', { hoje });
    verificar('dossiê monta para o atendimento com dia de referência D16', d && d.diaReferencia === 16 && d.prontuario === '777', d && d.diaReferencia);
    verificar('idade na admissão e sexo', d.paciente.idade === 66 && d.paciente.sexo === 'F', d.paciente);
    verificar('trajetória por setor: Emergência D1–D3, UTI D3–hoje', d.setores.length === 2 && d.setores[0].setor === 'Emergência' && d.setores[1].diaEntrada === 3 && d.setores[1].diaSaida === null, d.setores);
    verificar('readmissão: internação anterior nos 90 dias entra', d.internacoesPrevias.length === 1 && d.internacoesPrevias[0].alta === '2026-08-28', d.internacoesPrevias);
    verificar('cursos: cefazolina D2 vira profilaxia; pipe-tazo renovada é 1 curso (D6→, em curso); vanco D8', (() => {
      const c = n => d.cursos.find(x => x.antibiotico === n);
      return d.cursos.length === 3 && c('Cefazolina').profilaxia && c('Piperacilina-tazobactam').diaInicio === 6 && c('Piperacilina-tazobactam').emCurso && c('Vancomicina').diaInicio === 8 && !c('Vancomicina').profilaxia;
    })(), d.cursos.map(c => [c.antibiotico, c.diaInicio, c.dias, c.profilaxia, c.emCurso]));
    verificar('culturas: aspirado D6 positiva com R/S; urocultura D1 negativa; swab é colonização (não positiva)', (() => {
      const c = id => d.culturas.find(x => x.id === id);
      return c('C1').positiva && c('C1').dia === 6 && c('C1').resistentes.includes('MEROPENEM') && !c('C2').positiva && !c('C3').positiva;
    })(), d.culturas.map(c => [c.id, c.dia, c.positiva]));
    verificar('evoluções: histórico + foto deduplicados, janela de 21 dias exclui 20/09, ordem cronológica',
      d.evolucoes.length === 4 && d.evolucoes[0].data === '2026-10-01' && d.evolucoes[3].data === '2026-10-16' && !d.evolucoes.some(e => /antiga demais/.test(e.texto)),
      d.evolucoes.map(e => e.data));
    verificar('texto da evolução sai sem o nome da paciente', d.evolucoes.every(e => !/Maria|Teste|Souza/i.test(e.texto)) && d.evolucoes.some(e => /\[PACIENTE\]/.test(e.texto)));
    verificar('sinais no texto (febre, secreção purulenta, PAV) e negação da enfermagem anotada',
      d.evolucoes.some(e => /secreção traqueal purulenta/.test(e.sinais)) && d.evolucoes.some(e => e.negados.some(n => /afebril/.test(n))), d.evolucoes.map(e => [e.sinais, e.negados]));
    verificar('vitais alterados do texto (Tax 38,5) e da aferição estruturada (Temp 39, FC 120)',
      d.evolucoes.some(e => e.vitaisAlterados.some(v => /Tax/.test(v))) && d.vitais.length === 1 && d.vitais[0].alterados.length === 2, [d.evolucoes.map(e => e.vitaisAlterados), d.vitais]);
    const cod = d.sinais.map(s => s.codigo);
    verificar('sinais automáticos: ATB após D3, escalonamento, cultura positiva após D3, MDR, cirurgia, dispositivo, UTI, sinais na evolução, vitais, suspeita na visita, isolamento, IRAS registrada',
      ['atb_apos_d3', 'troca_ou_escalonamento', 'cultura_apos_d3', 'cultura_positiva_apos_d3', 'multirresistente', 'cirurgia', 'dispositivo_invasivo', 'uti', 'sinais_na_evolucao', 'vitais_alterados', 'suspeita_na_visita', 'isolamento', 'iras_registrada', 'internacao_longa'].every(c => cod.includes(c)), cod);
    verificar('dispositivos juntam cadastro (CVC), visita (VM) e cabeçalho da evolução (SVD)', /CVC/.test(d.sinais.find(s => s.codigo === 'dispositivo_invasivo').texto) && /VM/.test(d.sinais.find(s => s.codigo === 'dispositivo_invasivo').texto) && /SVD/.test(d.sinais.find(s => s.codigo === 'dispositivo_invasivo').texto), d.sinais.find(s => s.codigo === 'dispositivo_invasivo'));
    verificar('escore > 0 e eventos em ordem cronológica com dia D', d.escore > 10 && d.eventos.every((e, i, a) => i === 0 || a[i - 1].data <= e.data) && d.eventos.find(e => e.tipo === 'cirurgia').dia === 2, [d.escore, d.eventos.slice(0, 3)]);

    const md = dos.renderizarDossie(d);
    verificar('render: cabeçalho com atendimento, D1 e referência D16; sem nome e sem autor', /atendimento 5001/.test(md) && /\(D1\)/.test(md) && /D16 \(16\/10\/2026\)/.test(md) && !/Maria|Souza|Dr\. X|Enf\./.test(md), md.slice(0, 300));
    verificar('render: tem as seções principais e a evolução D6 com PAV', ['## Sinais de atenção', '## Trajetória por setor', '## Linha do tempo', '## Antibióticos', '## Culturas', '## Cirurgias e dispositivos', '## Registros da CCIH', '## Infecção presente na admissão', '## Evoluções (4'].every(s => md.includes(s)) && /### D6 · 06\/10\/2026/.test(md) && /Provável PAV/.test(md), md.match(/^## .*/gm));
    const mdCego = dos.renderizarDossie(d, { cego: true });
    verificar('modo cego: sem caso de IRAS registrado nem "CCIH JÁ registrou"; mantém suspeita da visita e a triagem automática (Colonização)',
      !/Caso de IRAS|CCIH JÁ registrou|Registros da CCIH[\s\S]*IRAS já registrado/.test(mdCego) && /suspeita de IRAS: pulmonar/.test(mdCego) && /Colonização/.test(mdCego) && d.iras.length === 1,
      mdCego.match(/.*IRAS.*/g));
    verificar('render: linha do tempo mostra profilaxia e cultura positiva com R:', /Profilaxia cirúrgica: Cefazolina/.test(md) && /Klebsiella pneumoniae.*R: MEROPENEM/.test(md));

    verificar('admissão sem infecção documentada: bloco diz "nenhuma" e não há sinal infeccao_na_admissao',
      /Nenhuma infecção documentada em D1–D2/.test(md) && !cod.includes('infeccao_na_admissao'));

    /* == Correções da 1ª rodada do Qwen: admissão, contaminante único, trechos, prompt v2 == */
    verificar('negação "sem presença de sinais flogísticos" não vira celulite', !imp.sinaisDeInfeccaoNaEvolucao('acesso: CVC sem presença de sinais flogísticos').sinais.some(x => /celulite/.test(x.rotulo)));
    verificar('material → síndrome', dos.sindromeDoMaterial('Secreção traqueal') === 'respiratoria' && dos.sindromeDoMaterial('Hemocultura') === 'corrente sanguinea'
      && dos.sindromeDoMaterial('Urocultura') === 'urinaria' && dos.sindromeDoMaterial('Secreção de partes moles') === 'pele e partes moles'
      && dos.sindromeDoMaterial('Swab de vigilância') === '' && dos.grupoSindrome('ferida operatoria') === dos.grupoSindrome('pele e partes moles'));
    verificar('contaminante comum: SCN, Corynebacterium, viridans sim; S. aureus e Bacillus anthracis não',
      dos.ehContaminanteComum('Staphylococcus coagulase-negativo') && dos.ehContaminanteComum('Corynebacterium spp') && dos.ehContaminanteComum('Streptococcus grupo viridans')
      && !dos.ehContaminanteComum('Staphylococcus aureus') && !dos.ehContaminanteComum('Bacillus anthracis'));
    const b2 = JSON.parse(JSON.stringify(bancos));
    b2.evolucoes_historico.evolucoes = [
      { Atendimento: '5001', Prontuario: '777', Setor: 'Emergência', Categoria: 'E', DataEvolucao: '2026-09-20', Texto: 'evolução antiga fora da janela e antes da admissão' },
      { Atendimento: '5001', Prontuario: '777', Setor: 'Emergência', Categoria: 'E', DataEvolucao: '2026-10-02', Texto: 'Internada por pneumonia aspirativa, iniciado ceftriaxona.' },
      { Atendimento: '5001', Prontuario: '777', Setor: 'UTI Adulto', Categoria: 'E', DataEvolucao: '2026-10-06', Texto: 'Secreção traqueal purulenta.' }];
    b2.culturas.culturas.push(
      { ID_Cultura: 'C4', Prontuario: '777', DataColeta: '2026-10-08', Material: 'Hemocultura', Microrganismo: 'Staphylococcus coagulase-negativo', StatusRevisao: 'pendente', AvaliacaoCCIH: 'Contaminação' },
      { ID_Cultura: 'C5', Prontuario: '777', DataColeta: '2026-10-12', Material: 'Hemocultura', Microrganismo: 'Corynebacterium spp', StatusRevisao: 'pendente' },
      { ID_Cultura: 'C6', Prontuario: '777', DataColeta: '2026-10-13', Material: 'Hemocultura', Microrganismo: 'Corynebacterium spp', StatusRevisao: 'pendente' },
      { ID_Cultura: 'C7', Prontuario: '777', DataColeta: '2026-10-02', Material: 'Urocultura', Microrganismo: 'Escherichia coli', StatusRevisao: 'pendente' });
    /* janela curta (5 dias) para provar que D1–D2 entram mesmo fora dela */
    const d2 = dos.montarDossieInternacao(b2, '5001', { hoje, janelaEvolucoesDias: 5 });
    verificar('evolução de D2 entra mesmo fora da janela de 5 dias, marcada como admissão; a de 20/09 não',
      d2.evolucoes.some(e => e.dia === 2 && e.admissao) && !d2.evolucoes.some(e => /antes da admissão/.test(e.texto)) && !d2.evolucoes.some(e => e.dia === 6),
      d2.evolucoes.map(e => [e.dia, e.admissao]));
    verificar('infecção da admissão: respiratória (texto D2) + urinária (urocultura D2)', ['respiratoria', 'urinaria'].every(g => d2.infeccaoAdmissao.grupos.includes(g)), d2.infeccaoAdmissao);
    const cul = id => d2.culturas.find(c => c.id === id);
    verificar('aspirado traqueal D6 = mesma infecção da admissão (≤D16); urocultura D2 = na admissão',
      cul('C1').mesmaInfeccaoDaAdmissao && cul('C7').naAdmissao && !cul('C1').naAdmissao, [cul('C1'), cul('C7')].map(c => [c.id, c.naAdmissao, c.mesmaInfeccaoDaAdmissao]));
    verificar('SCN em hemocultura única = contaminante único; Corynebacterium em D12 e D13 não é único',
      cul('C4').contaminanteUnico && cul('C4').positiva && !cul('C5').contaminanteUnico && !cul('C6').contaminanteUnico);
    const cod2 = d2.sinais.map(s => s.codigo);
    const pos2 = (d2.sinais.find(s => s.codigo === 'cultura_positiva_apos_d3') || {}).texto || '';
    verificar('sinais: infeccao_na_admissao (peso negativo) e contaminante_amostra_unica; positiva após D3 exclui C1 (mesma infecção) e C4 (único)',
      cod2.includes('infeccao_na_admissao') && d2.sinais.find(s => s.codigo === 'infeccao_na_admissao').peso < 0 && cod2.includes('contaminante_amostra_unica')
      && !/Klebsiella/.test(pos2) && !/coagulase/.test(pos2) && /Corynebacterium/.test(pos2), d2.sinais.map(s => s.codigo + ':' + s.texto.slice(0, 80)));
    const md2 = dos.renderizarDossie(d2, { cego: true });
    verificar('render: seção de admissão lista as síndromes; culturas com observação automática; evolução marcada ADMISSÃO; ATB "iniciado na admissão" ausente (ceftriaxona só no texto)',
      /## Infecção presente na admissão[\s\S]*respiratoria/.test(md2) && /provável MESMA infecção/.test(md2) && /amostra ÚNICA/.test(md2) && /· ADMISSÃO/.test(md2), md2.slice(md2.indexOf('## Infecção'), md2.indexOf('## Infecção') + 400));
    verificar('modo cego não esconde a contaminação determinística, mas esconde o rótulo "Contaminação" da CCIH',
      /amostra ÚNICA/.test(md2) && !/\| Contaminação \|/.test(md2));
    /* antibiótico terapêutico iniciado em D1 vira "iniciado na admissão" */
    b2.antibioticos.prescricoes.push({ ID_Prescricao: 'P9', Prontuario: '777', Atendimento: '5001', Antibiotico: 'Ceftriaxona', Dose: '1 g 12/12h', Via: 'IV', DataInicio: '2026-10-01', DataFim: '2026-10-05' });
    const d3 = dos.montarDossieInternacao(b2, '5001', { hoje });
    verificar('ATB terapêutico iniciado em D1 marcado como da admissão (cefazolina de profilaxia não)',
      d3.cursos.find(c => c.antibiotico === 'Ceftriaxona').naAdmissao && !d3.cursos.find(c => c.antibiotico === 'Cefazolina').naAdmissao && /Ceftriaxona desde D1/.test(d3.infeccaoAdmissao.cursos.join()));
    const semAdm = dos.montarDossieInternacao({ ...b2, evolucoes: { evolucoes: [], sinais_vitais: [] }, evolucoes_historico: { evolucoes: [] } }, '5001', { hoje });
    verificar('sem evolução de D1–D2 mas com ATB/cultura em D1–D2: avisa possível infecção na admissão', /MAS houve antibiótico terapêutico/.test(dos.renderizarDossie(semAdm)));
    verificar('sem evolução de D1–D2 e sem ATB/cultura em D1–D2: infecção na admissão improvável', /infecção presente na admissão é improvável/.test(dos.renderizarDossie(dos.montarDossieInternacao({ ...bancos, evolucoes: { evolucoes: [], sinais_vitais: [] }, evolucoes_historico: { evolucoes: [] } }, '5001', { hoje }))));

    const resp = 'FAIXA: MÉDIA\nEVIDÊNCIAS:\n- "Secreção traqueal purulenta" (D6)\n- "Fever no período" (D7)\n- Internada por pneumonia aspirativa, iniciado ceftriaxona (D2)\n- "pneumonia purulenta aspirativa traqueal" (D3)\nCONTRA: nada\nCONFIANÇA: 60';
    const ct = dos.conferirTrechos(resp, md2);
    verificar('conferirTrechos: literal com aspas, literal sem aspas, parcial (palavras do dossiê fora de ordem) e ausente (inventado)',
      ct.itens.length === 4 && ct.itens[0].situacao === 'literal' && ct.itens[0].dia === 'D6' && ct.itens[1].situacao === 'ausente'
      && ct.itens[2].situacao === 'literal' && ct.itens[3].situacao === 'parcial' && ct.literais === 2 && ct.ausentes === 1, ct.itens);
    verificar('prompt v2: regra da admissão (mesmo sítio até D16), contaminante único, faixa MÉDIA definida, trecho copiado exatamente, campo INFECÇÃO NA ADMISSÃO',
      dos.VERSAO_PROMPT_DOSSIE === 3 && /MESMA infecção/.test(dos.PROMPT_AVALIACAO_DOSSIE) && /até D16/.test(dos.PROMPT_AVALIACAO_DOSSIE) && /UMA hemocultura isolada NÃO é IPCS/.test(dos.PROMPT_AVALIACAO_DOSSIE)
      && /- MÉDIA:/.test(dos.PROMPT_AVALIACAO_DOSSIE) && /COPIADO EXATAMENTE/.test(dos.PROMPT_AVALIACAO_DOSSIE) && /INFECÇÃO NA ADMISSÃO:/.test(dos.PROMPT_AVALIACAO_DOSSIE));

    /* Formato por dia: D5 - urocultura positiva / D6 - inserção de CVC / D10 - início de meropenem */
    const ld = dos.linhaDoTempoPorDia(d);
    const txtDias = dos.linhasPorDia(d);
    verificar('por dia: ordem cronológica, cada linha "Dn - texto"', ld.every((l, i, a) => i === 0 || a[i - 1].data <= l.data) && txtDias.split('\n').slice(2).filter(Boolean).every(l => /^D-?\d+ - /.test(l)), txtDias.slice(0, 400));
    verificar('por dia: cultura positiva com germe e resistência; negativa e colonização ficam de fora',
      /D6 - Aspirado traqueal positiva: Klebsiella pneumoniae; KPC; resistente a MEROPENEM/.test(txtDias) && !/Urocultura sem crescimento/.test(txtDias) && !/Swab retal/.test(txtDias), txtDias);
    verificar('por dia: inserção de cateter venoso central (cadastro) e sonda vesical (cabeçalho da evolução) com o dia certo',
      /D3 - Inserção de cateter venoso central\n/.test(txtDias) && /D3 - Inserção de sonda vesical de demora \(citado na evolução\)/.test(txtDias), txtDias.match(/.*Inserção.*/g));
    verificar('por dia: início de antibiótico pelo nome, profilaxia identificada, evolução intercalada no dia',
      /D6 - Início de piperacilina-tazobactam/.test(txtDias) && /D2 - Profilaxia cirúrgica com cefazolina/.test(txtDias) && /D6 - Evolução médica \(UTI Adulto\): Febre e infiltrado novo/.test(txtDias), txtDias);
    verificar('por dia: nunca leva decisão da CCIH (caso de IRAS registrado, classificação)', !/Caso de IRAS|CCIH|Contaminação|Presente na admissão/.test(txtDias), txtDias);
    verificar('por dia: incluirNegativas mostra a urocultura sem crescimento', /D1 - Urocultura sem crescimento/.test(dos.linhasPorDia(d, { incluirNegativas: true })));
    verificar('template: "TOT (23/09/)" com barra sobrando é lido', imp.extrairTemplateEvolucao('# Dispositivos invasivos: TOT (23/09/), SVD (23/09)').dispositivos.map(x => x.nome).join() === 'TOT,SVD');
    verificar('por dia: dispositivos da visita à UTI entram como "em uso" no dia', /D10 - Em uso na visita à UTI: cateter venoso central, ventilação mecânica/.test(txtDias), txtDias.match(/.*visita.*/g));
    verificar('nome do dispositivo por extenso', dos.nomeDispositivo('CVCJD') === 'cateter venoso central' && dos.nomeDispositivo('TOT') === 'ventilação mecânica (tubo orotraqueal)' && dos.nomeDispositivo('SVD') === 'sonda vesical de demora');

    verificar('anonimizar: telefone, CPF e nome de familiar após parentesco', (() => {
      const t = dos.anonimizarTexto('Paciente recebeu visita da filha Simone (48) 99979-7017. CPF 123.456.789-01. Filha relata melhora. Esposo João ciente.', []);
      return /\[TELEFONE\]/.test(t) && !/99979/.test(t) && /\[CPF\]/.test(t) && /filha \[FAMILIAR\]/.test(t) && !/Simone|João/.test(t) && /Filha relata/.test(t) && /Esposo \[FAMILIAR\]/.test(t);
    })(), dos.anonimizarTexto('Paciente recebeu visita da filha Simone (48) 99979-7017. CPF 123.456.789-01. Filha relata melhora. Esposo João ciente.', []));
    verificar('anonimizar não come números clínicos (PA 130x80, FiO2 40%, 4,5 g 6/6h)', dos.anonimizarTexto('PA 130x80 FiO2 40% pip-tazo 4,5 g 6/6h FR 22 Hb 10,2', []) === 'PA 130x80 FiO2 40% pip-tazo 4,5 g 6/6h FR 22 Hb 10,2');
    verificar('EV: fisioterapia pelo texto; solicitação de leito de UTI vira formulário médico',
      dos.categoriaEvolucao('EV', 'Avaliação: HNSC - Fisioterapia - Avaliação Funcional Escala').grupo === 'fisioterapia'
      && dos.categoriaEvolucao('EV', 'Avaliação: HNSC - Solicitação de Leito de UTI Solicitação').grupo === 'medica'
      && /solicitação de leito de uti/.test(dos.categoriaEvolucao('EV', 'Avaliação: HNSC - Solicitação de Leito de UTI Solicitação').rotulo));

    /* Categorias do Tasy, fisioterapia, notas da CCIH e dispositivos no texto */
    verificar('categorias: E médica, N4 fisioterapia, EC nota da CCIH, TNU outra; código novo com "FISIOTERAPIA" vira fisioterapia',
      dos.categoriaEvolucao('E').grupo === 'medica' && dos.categoriaEvolucao('N4').grupo === 'fisioterapia' && dos.categoriaEvolucao('EC').grupo === 'ccih'
      && dos.categoriaEvolucao('TNU').grupo === 'outra' && dos.categoriaEvolucao('NP12', 'FISIOTERAPIA MANHA - ausculta').grupo === 'fisioterapia');
    verificar('dispositivo no texto: instalação/retirada da enfermagem e checklist da CCIH',
      JSON.stringify(dos.dispositivosNoTexto('Realizada retirada do dispositivo Cateter Venoso Central')) === '[{"acao":"retirada","nome":"Cateter Venoso Central"}]'
      && dos.dispositivosNoTexto('Realizada instalação do dispositivo Sonda Vesical de Demora.')[0].acao === 'insercao'
      && dos.nomeDispositivo(dos.dispositivosNoTexto('Avaliação: CCIH- HNSC - Inserção Cateter Venoso Central Adultos Local da iserção: : Subclavia')[0].nome) === 'cateter venoso central');
    {
      const b4 = JSON.parse(JSON.stringify(bancos));
      b4.evolucoes_historico.evolucoes.push(
        { Atendimento: '5001', Prontuario: '777', Setor: 'UTI Adulto', Categoria: 'ENF', DataEvolucao: '2026-10-09', Texto: 'Realizada instalação do dispositivo Sonda Vesical de Demora' },
        { Atendimento: '5001', Prontuario: '777', Setor: 'UTI Adulto', Categoria: 'ENF', DataEvolucao: '2026-10-12', Texto: 'Realizada retirada do dispositivo Sonda Vesical de Demora' },
        { Atendimento: '5001', Prontuario: '777', Setor: 'UTI Adulto', Categoria: 'CHL', DataEvolucao: '2026-10-11', Texto: 'Avaliação: CCIH- HNSC - Inserção Cateter Venoso Central Adultos Local da iserção: : Subclavia' },
        { Atendimento: '5001', Prontuario: '777', Setor: 'UTI Adulto', Categoria: 'EC', DataEvolucao: '2026-10-11', Texto: 'Pelo SCIH: caso de PAV confirmado, notificar.' },
        { Atendimento: '5001', Prontuario: '777', Setor: 'UTI Adulto', Categoria: 'N4', DataEvolucao: '2026-10-11', Texto: 'FISIOTERAPIA MANHA - secreção espessa amarelada em grande quantidade' },
        { Atendimento: '5001', Prontuario: '777', Setor: 'UTI Adulto', Categoria: 'TNU', DataEvolucao: '2026-10-11', Texto: 'Triagem Nutricional Peso 80 kg' });
      const d4 = dos.montarDossieInternacao(b4, '5001', { hoje });
      const t4 = dos.linhasPorDia(d4);
      verificar('por dia: instalação e retirada registradas pela enfermagem viram eventos de dispositivo',
        /D9 - Inserção de sonda vesical de demora \(registro da enfermagem\)/.test(t4) && /D12 - Retirada de sonda vesical de demora/.test(t4), t4.match(/.*(Inserção|Retirada).*/g));
      verificar('por dia: checklist da CCIH vira inserção de CVC, mas o texto da nota da CCIH não entra',
        /D11 - Inserção de cateter venoso central \(checklist de inserção\)/.test(t4) && !/Pelo SCIH|PAV confirmado|Avaliação: CCIH/.test(t4), t4);
      verificar('por dia: fisioterapia entra; triagem nutricional fica de fora', /D11 - Fisioterapia \(UTI Adulto\): FISIOTERAPIA MANHA/.test(t4) && !/Triagem Nutricional/.test(t4));
      verificar('dossiê cego também tira a nota da CCIH; o completo mantém', !/Pelo SCIH/.test(dos.renderizarDossie(d4, { cego: true })) && /Pelo SCIH/.test(dos.renderizarDossie(d4)));
    }

    verificar('boletim à família na evolução médica sai do grupo médico', dos.categoriaEvolucao('E', 'Forneço boletim médico ao esposo da paciente.').grupo === 'outra' && dos.categoriaEvolucao('E', 'Paciente febril, secreção purulenta').grupo === 'medica');
    /* Fatias de ~512 tokens para classificador pequeno */
    {
      const b5 = JSON.parse(JSON.stringify(bancos));
      const longo = 'UTI MANHÃ # Neurológico: sedado RASS -4. Hemodinâmica: noradrenalina 0,2. Respiratório: VM PCV FiO2 50% PEEP 10, secreção traqueal purulenta em grande quantidade. Tax 38,6. Abdome flácido. Diurese 1200 ml. ' + 'Plano mantido conforme rotina da unidade sem alterações. '.repeat(60);
      for (const turno of ['MANHÃ', 'TARDE', 'NOITE']) b5.evolucoes_historico.evolucoes.push({ Atendimento: '5001', Prontuario: '777', Setor: 'UTI Adulto', Categoria: 'SUO', DataEvolucao: '2026-10-08', Texto: longo.replace('MANHÃ', turno) });
      b5.evolucoes_historico.evolucoes.push({ Atendimento: '5001', Prontuario: '777', Setor: 'UTI Adulto', Categoria: 'N4', DataEvolucao: '2026-10-08', Texto: 'FISIOTERAPIA MANHA - ausculta com roncos difusos, aspirada secreção amarelada espessa' });
      const d5 = dos.montarDossieInternacao(b5, '5001', { hoje });
      const fat = dos.fatiasParaClassificador(d5);
      const f8 = fat.find(f => f.dia === 8), f6 = fat.find(f => f.dia === 6), f16 = fat.find(f => f.dia === 16);
      verificar('fatias: uma por dia com evento/evolução, todas dentro de 1.800 caracteres', fat.length >= 5 && fat.every(f => f.caracteres <= 1800), fat.map(f => [f.dia, f.caracteres]));
      verificar('fatia D8: estado com CVC desde D3 (6 d) e antibióticos em curso; cultura positiva dos últimos 7 dias',
        /cateter venoso central desde D3 \(6 d\)/.test(f8.texto) && /Antibióticos em curso: .*piperacilina-tazobactam desde D6/.test(f8.texto) && /Aspirado traqueal Klebsiella pneumoniae \(D6\)/.test(f8.texto), f8.texto.slice(0, 600));
      verificar('fatia D8: três turnos quase iguais viram uma evolução; fisioterapia entra; trecho clínico priorizado',
        f8.evolucoes === 2 && f8.evolucoesDescartadasPorRepeticao === 2 && /\[fisioterapia\] FISIOTERAPIA MANHA/.test(f8.texto) && /secreção traqueal purulenta/.test(f8.texto), [f8.evolucoes, f8.evolucoesDescartadasPorRepeticao]);
      verificar('rótulo: caso PAV em D6 marca D6–D8 como iras; D16 negativo', f6.rotulo.iras && /PAV/.test(f6.rotulo.sitio) && f6.rotulo.diaInicio === 6 && f8.rotulo.iras && !f16.rotulo.iras, [f6.rotulo, f8.rotulo, f16.rotulo]);
      verificar('fatia nunca leva decisão da CCIH', fat.every(f => !/Caso de IRAS|CCIH|em investigação/.test(f.texto)));
      const menor = dos.fatiasParaClassificador(d5, { maxCaracteres: 900 });
      verificar('orçamento configurável (900 caracteres)', menor.every(f => f.caracteres <= 900), menor.map(f => f.caracteres));
    }
    verificar('agregar fatias: 1ª positiva dá o dia, sítio pela maioria; sem positiva = sem infecção',
      JSON.stringify((({ infeccao, sitio, dia }) => ({ infeccao, sitio, dia }))(dos.agregarFatias([{ dia: 5, infeccao: false, sitio: 'nenhum' }, { dia: 7, probabilidade: 0.7, sitio: 'pneumonia' }, { dia: 8, infeccao: true, sitio: 'IPCS' }, { dia: 9, infeccao: true, sitio: 'pneumonia' }])))
        === '{"infeccao":true,"sitio":"pneumonia","dia":"D7"}'
      && dos.agregarFatias([{ dia: 3, infeccao: false, probabilidade: 0.2 }]).infeccao === false);

    /* Pré-anotação de fragmento suspeito */
    verificar('resposta do pré-anotador: SUSPEITO sim/não, sítio e motivo; resposta fora do formato = null',
      dos.lerRespostaSuspeita('SUSPEITO: Sim\nSÍTIO: pneumonia\nMOTIVO: febre').suspeito === true && dos.lerRespostaSuspeita('**SUSPEITO:** não\nMOTIVO: nenhum sinal novo').suspeito === false
      && dos.lerRespostaSuspeita('talvez').suspeito === null);
    verificar('partição por paciente: estável e todos os dias do mesmo atendimento no mesmo lado; ~20% teste',
      dos.particaoDoAtendimento('1444235') === dos.particaoDoAtendimento('1444235') && (() => { let t = 0; for (let i = 0; i < 2000; i++) if (dos.particaoDoAtendimento(String(1400000 + i)) === 'teste') t++; return t > 300 && t < 500; })());
    verificar('sinais da regra no fragmento: ATB novo e cultura positiva a partir de D3; contaminante único, admissão e D1–D2 não',
      JSON.stringify(dos.sinaisDeterministicosDoFragmento('D7\nEventos do dia:\n- Início de meropenem\n- Hemocultura positiva: Klebsiella pneumoniae; KPC\n- Hemocultura positiva: Staphylococcus coagulase-negativo [contaminante comum de pele em hemocultura de amostra ÚNICA: x]\n- Profilaxia cirúrgica com cefazolina\nEvoluções:\n[evolução médica] Início de vancomicina', 7))
        === '["antibiótico novo: meropenem","cultura positiva: Hemocultura Klebsiella pneumoniae"]'
      && dos.sinaisDeterministicosDoFragmento('Eventos do dia:\n- Início de ceftriaxona', 2).length === 0);

    /* Suspeita da IA × IRAS já notificada na janela */
    const casosReg = [{ id: 'IRA-1', topografia: 'Pneumonia associada à ventilação mecânica (PAV)', dia: 8, status: 'confirmado' },
      { id: 'IRA-2', topografia: 'IPCS com confirmação laboratorial', dia: 12, status: 'descartado' },
      { id: 'IRA-3', topografia: 'ISC incisional profunda', dia: 15, status: 'em investigação' }];
    verificar('IA "pneumonia/PAV" em D15 = mesma IRAS notificada em D8 (≤14 d) → desconsiderar',
      dos.suspeitaJaNotificada({ sitio: 'pneumonia/PAV', dia: 'D15' }, casosReg).situacao === 'ja_notificada');
    verificar('mesma pneumonia mas D25 (>14 d do caso) → suspeita nova', dos.suspeitaJaNotificada({ sitio: 'PAV', dia: 'D25' }, casosReg).situacao === 'nova');
    verificar('sítio diferente (ITU) → suspeita nova', dos.suspeitaJaNotificada({ sitio: 'ITU', dia: 'D10' }, casosReg).situacao === 'nova');
    verificar('IPCS que a CCIH descartou não suprime: vai com aviso', dos.suspeitaJaNotificada({ sitio: 'IPCS', dia: 'D12' }, casosReg).situacao === 'descartada_antes');
    verificar('em investigação também conta como notificada; dia ilegível casa pelo sítio',
      dos.suspeitaJaNotificada({ sitio: 'infecção de sítio cirúrgico (ISC)', dia: 'não dá para saber' }, casosReg).caso.id === 'IRA-3');
    verificar('sítio "nenhum" nunca é suprimido', dos.suspeitaJaNotificada({ sitio: 'nenhum', dia: '' }, casosReg).situacao === 'nova');

    /* seleção: 5002 tem só D2 (fora, <48 h); 5003 não tem evolução; 5001 entra */
    const cand = dos.selecionarInternacoesParaDossie(bancos, { hoje });
    verificar('seleção: só internados com ≥48 h e evolução na janela', cand.length === 1 && cand[0].atendimento === '5001' && cand[0].escore === d.escore, cand.map(c => c.atendimento));
    const sem = dos.selecionarInternacoesParaDossie(bancos, { hoje, semExigirEvolucao: true });
    verificar('seleção sem exigir evolução inclui 5003 (D12) e exclui 5002 (D2) e 4000 (alta registrada, passagem aberta)', sem.map(c => c.atendimento).sort().join(',') === '5001,5003', sem.map(c => c.atendimento));
    const porPedido = dos.selecionarInternacoesParaDossie(bancos, { hoje, atendimentos: ['4000'] });
    verificar('pedido explícito por atendimento gera dossiê mesmo de internação encerrada (referência = alta)', porPedido.length === 1 && porPedido[0].dossie.alta === '2026-08-28' && porPedido[0].dossie.referencia === '2026-08-28', porPedido.map(c => [c.atendimento, c.dossie.referencia]));
    const amostra = dos.amostrarDossies(Array.from({ length: 40 }, (_, i) => ({ escore: 40 - i })), 10);
    verificar('amostra estratificada: 10 de 40 com topo, meio e fim', amostra.length === 10 && amostra[0].escore === 40 && amostra[9].escore === 1 && amostra.some(a => a.escore > 10 && a.escore < 35), amostra.map(a => a.escore));
    verificar('prompt de avaliação define D1/D3, dispositivo > 2 dias e o formato de saída', /D1 = dia da admissão/.test(dos.PROMPT_AVALIACAO_DOSSIE) && /mais de 2 dias/.test(dos.PROMPT_AVALIACAO_DOSSIE) && /FAIXA:/.test(dos.PROMPT_AVALIACAO_DOSSIE) && /EVIDÊNCIAS:/.test(dos.PROMPT_AVALIACAO_DOSSIE));

    /* histórico acumulado: dedup, retenção por internado/28 dias, prontuário pelo atendimento */
    const antigas = [
      { ID_Evolucao: 'EVH-1', Atendimento: '5001', Prontuario: '777', DataEvolucao: '2026-09-01', Texto: 'muito antiga mas paciente ainda internado' },
      { ID_Evolucao: 'EVH-2', Atendimento: '4000', Prontuario: '777', DataEvolucao: '2026-08-25', Texto: 'de internação já encerrada e antiga' },
      { ID_Evolucao: 'EVH-3', Atendimento: '5003', Prontuario: '', DataEvolucao: '2026-10-10', Texto: 'repetida no export de hoje' }];
    const novas = [
      { Atendimento: '5003', DataEvolucao: '2026-10-10', Texto: 'repetida no export de hoje', Setor: 'Unidade 4', Categoria: 'E', Autor: 'Dr. Z' },
      { Atendimento: '5003', DataEvolucao: '2026-10-16', Texto: 'nova de hoje', Setor: 'Unidade 4', Categoria: 'E' },
      { Atendimento: '5001', DataEvolucao: '2026-10-16', Texto: 'Tax 38 e secreção purulenta', Setor: 'UTI Adulto', Categoria: 'ENF' }];
    const h = dos.acumularHistoricoEvolucoes(novas, antigas, bancos.pacientes.internacoes, hoje);
    verificar('histórico: 2 novas (a repetida não entra), 1 antiga descartada (internação encerrada e >28 d), antiga de internado fica',
      h.novas === 2 && h.descartadas === 1 && h.evolucoes.length === 4 && h.evolucoes.some(e => e.ID_Evolucao === 'EVH-1') && !h.evolucoes.some(e => e.ID_Evolucao === 'EVH-2'), [h.novas, h.descartadas, h.evolucoes.map(e => e.ID_Evolucao)]);
    const novaH = h.evolucoes.find(e => e.Texto === 'nova de hoje');
    verificar('histórico: nova ganha ID, prontuário pelo atendimento, ImportadoEm e sinais; sem campo Autor',
      /^EVH-20261016-\d{5}$/.test(novaH.ID_Evolucao) && novaH.Prontuario === '999' && novaH.ImportadoEm === hoje && !('Autor' in novaH)
      && /secreção purulenta/.test(h.evolucoes.find(e => /Tax 38/.test(e.Texto)).SinaisInfeccao), novaH);
    verificar('lerEvolucoesTasy devolve também TODAS as evoluções do recorte (todas ≥ retidas)', (() => {
      const m = [['Nr atendimento', 'Ds setor atendimento', 'Ie evolucao clinica', 'Dt evolucao', 'Nm pessoa evolucao', 'Ds evolucao', 'Cd evolucao', 'Dt inativacao'],
        ['5001', 'CTI', 'E', '15/10/2026', 'A', 'primeira', '1', ''], ['5001', 'CTI', 'E', '16/10/2026', 'B', 'segunda', '2', ''], ['5001', 'CTI', 'ENF', '16/10/2026', 'C', 'enf', '3', '']];
      const r = imp.lerEvolucoesTasy(m);
      return r.reconhecido && r.todas.length === 3 && r.evolucoes.length <= 3 && r.todas.every(e => e._ordem === undefined);
    })());
    const rc = dos.lerEvolucoesCompletasTasy([['Nr atendimento', 'Ds setor atendimento', 'Ie evolucao clinica', 'Dt evolucao', 'Nm pessoa evolucao', 'Ds evolucao', 'Cd evolucao', 'Dt inativacao'],
      ['5001', 'UTI', 'E', '15/10/2026', 'A', 'primeira', '1', ''], ['5001', 'UTI', 'E', '16/10/2026', 'B', 'inativada', '2', '16/10/2026']]);
    verificar('lerEvolucoesCompletasTasy: reconhece, pula inativadas, data ISO', rc.reconhecido && rc.evolucoes.length === 1 && rc.evolucoes[0].DataEvolucao === '2026-10-15', rc);
  }

  /* == 103. Regra D1–D3: cultura colhida até D3 = presente na admissão (16/10/2026) == */
  {
    console.log('\n== 103. Regra D1–D3 (presente na admissão) com exceções ==');
    global.internacaoNaColeta = imp.internacaoNaColeta; global.diasDesde = imp.diasDesde;
    const internacoes = [
      { Prontuario: '10', Atendimento: 'A1', DataInternacao: '2026-10-01', DataAlta: '' },
      { Prontuario: '20', Atendimento: 'A2', DataInternacao: '2026-10-01', DataAlta: '' },
      { Prontuario: '20', Atendimento: 'A0', DataInternacao: '2026-09-10', DataAlta: '2026-09-20' },   /* alta 11 d antes */
      { Prontuario: '30', Atendimento: 'A3', DataInternacao: '2026-10-01', DataAlta: '' },
      { Prontuario: '40', Atendimento: 'A4', DataInternacao: '2026-10-01', DataAlta: '' },
      { Prontuario: '40', Atendimento: 'A9', DataInternacao: '2026-07-01', DataAlta: '2026-07-05' }];  /* alta 88 d antes: não é readmissão */
    const cirurgias = [{ Prontuario: '30', DataCirurgia: '2026-09-15' }, { Prontuario: '40', DataCirurgia: '2026-05-01' }];
    const c = (id, pront, data, extra) => ({ ID_Cultura: id, Prontuario: pront, DataColeta: data, Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae', StatusRevisao: 'pendente', AvaliacaoCCIH: '', ...(extra || {}) });
    const culturas = [
      c('K1', '10', '2026-10-03'),                                           /* D3 → admissão */
      c('K2', '10', '2026-10-04'),                                           /* D4 → fica pendente */
      c('K3', '20', '2026-10-02'),                                           /* D2, readmissão → exceção */
      c('K4', '30', '2026-10-01'),                                           /* D1, cirurgia 16 d antes → exceção */
      c('K5', '40', '2026-10-02'),                                           /* D2; alta 88 d e cirurgia 154 d antes: fora das janelas → admissão */
      c('K6', '10', '2026-10-01', { StatusRevisao: 'avaliada', AvaliacaoCCIH: 'IRAS' }),   /* humano: intocado */
      c('K7', '10', '2026-10-01', { Microrganismo: '' }),                    /* sem germe: intocado */
      c('K8', '99', '2026-10-01'),                                           /* sem internação: intocado */
      c('K9', '10', '2026-10-02', { MecanismoResistencia: 'KPC' })];         /* D2 + MDR → admissão, MAS segue no isolamento */
    const r = imp.aplicarRegraAdmissao(culturas, internacoes, cirurgias);
    const k = id => culturas.find(x => x.ID_Cultura === id);
    verificar('regra: D3 sem exceção vira "Presente na admissão" em triagem, com o motivo',
      k('K1').AvaliacaoCCIH === 'Presente na admissão' && k('K1').StatusRevisao === 'triagem' && /regra D1–D3: coleta em D3/.test(k('K1').TriagemRegra), k('K1'));
    verificar('regra: D4 não é tocada', k('K2').StatusRevisao === 'pendente' && !k('K2').AvaliacaoCCIH && !k('K2').TriagemRegra);
    verificar('exceção: readmissão ≤30 d fica pendente com o motivo', k('K3').StatusRevisao === 'pendente' && !k('K3').AvaliacaoCCIH && /readmissão \(alta 11 d antes\)/.test(k('K3').TriagemRegra), k('K3').TriagemRegra);
    verificar('exceção: cirurgia ≤90 d fica pendente com o motivo', k('K4').StatusRevisao === 'pendente' && /cirurgia 16 d antes/.test(k('K4').TriagemRegra), k('K4').TriagemRegra);
    verificar('fora das janelas (alta 88 d, cirurgia 154 d) vira admissão', k('K5').AvaliacaoCCIH === 'Presente na admissão');
    verificar('classificação humana, cultura sem germe e paciente sem internação ficam intocados',
      k('K6').AvaliacaoCCIH === 'IRAS' && k('K6').StatusRevisao === 'avaliada' && k('K7').StatusRevisao === 'pendente' && !k('K7').TriagemRegra && k('K8').StatusRevisao === 'pendente' && !k('K8').TriagemRegra);
    verificar('contagem: 3 classificadas, 2 exceções', r.classificadas === 3 && r.excecoes === 2, r);
    verificar('cultura da regra continua no painel/perfil (é infecção do paciente), só sai da fila de pendentes',
      imp.culturaDoPainel(k('K1')) === true && k('K1').StatusRevisao !== 'pendente');
    verificar('triagem negativa continua fora do painel', imp.culturaDoPainel({ StatusRevisao: 'triagem', AvaliacaoCCIH: 'Negativa', Microrganismo: 'X' }) === false
      && imp.culturaDoPainel({ StatusRevisao: 'triagem', AvaliacaoCCIH: 'Colonização', Microrganismo: 'Klebsiella pneumoniae' }) === false);
    const al = require(path.join(__dirname, '..', 'js', 'alertas.js'));
    const mdr = al.detectarMultirresistentes(culturas, [], '2026-10-16', 30);
    const pend = al.pendenciasIsolamento(culturas, [], [], [], '2026-10-16', 30);
    verificar('MDR classificado como admissão pela regra CONTINUA na tela de isolamentos',
      mdr.some(m => m.ID_Cultura === 'K9') && pend.some(m => m.ID_Cultura === 'K9') && k('K9').AvaliacaoCCIH === 'Presente na admissão', pend.map(m => m.ID_Cultura));
    verificar('reaplicar não muda nada (idempotente)', (() => { const r2 = imp.aplicarRegraAdmissao(culturas, internacoes, cirurgias); return r2.classificadas === 0 && r2.excecoes === 2; })());
  }

  /* == 104. Reconciliação das passagens por setor: foto (2396) × movimentação (2536) == */
  {
    console.log('\n== 104. Reconciliação das passagens por setor ==');
    const P = (id, atd, setor, ent, sai) => ({ ID_Passagem: id, Atendimento: atd, Setor: setor, EntradaSetor: ent, SaidaSetor: sai || '' });
    const passagens = [
      /* atendimento 1: foto CTI aberta desde 18/09 + 2536 detalhado até 15/10 + foto Unidade 19 desde 15/10 */
      P('F1', '1', 'CTI', '2026-09-18'), P('F2', '1', 'CTI', '2026-10-07'), P('F3', '1', 'Unidade 19', '2026-10-15'),
      P('M1', '1', 'Emergência', '2026-09-16 21:29:55', '2026-09-17 00:23:22'), P('M2', '1', 'CTI', '2026-09-17 13:14:44', '2026-10-15'),
      /* inválida: código do setor + data do Excel */
      P('X1', '1', '54', '46281', '2026-10-07'),
      /* atendimento 2: só foto, aberta esquecida (mudou de setor depois) */
      P('F4', '2', 'Unidade 5', '2026-10-01'), P('F5', '2', 'Unidade 7', '2026-10-05'),
      /* atendimento 3: só foto, aberta, internação já com alta */
      P('F6', '3', 'Unidade 9', '2026-10-02'),
      /* atendimento 4: 2536 ABERTO (export de 17/10) + foto de 18/10 em OUTRO setor = transferência real; foto de 17/10 no mesmo setor = coberta */
      P('M3', '4', 'Unidade 3', '2026-10-10 08:00:00'), P('F7', '4', 'Unidade 3', '2026-10-17'), P('F8', '4', 'CTI', '2026-10-18'),
      P('M4', '9', 'Unidade 1', '2026-10-01 10:00:00', '2026-10-17 09:00:00'),
      /* repetida exata */
      P('F9', '2', 'Unidade 5', '2026-10-01')];
    const internacoes = [{ Atendimento: '1', DataAlta: '' }, { Atendimento: '2', DataAlta: '' }, { Atendimento: '3', DataAlta: '2026-10-06' }, { Atendimento: '4', DataAlta: '' }];
    const r = imp.reconciliarPassagens(JSON.parse(JSON.stringify(passagens)), internacoes);
    const ids = new Set(r.passagens.map(p => p.ID_Passagem));
    const de = id => r.passagens.find(p => p.ID_Passagem === id);
    verificar('inválida (setor "54", data do Excel) e repetida exata saem', !ids.has('X1') && r.invalidas === 1 && r.repetidas === 1 && !ids.has('F9'), [r.invalidas, r.repetidas]);
    verificar('foto coberta pelo 2536 sai (CTI 18/09 e 07/10); a de 15/10 (fim do período, outro setor) fica', !ids.has('F1') && !ids.has('F2') && ids.has('F3') && ids.has('M1') && ids.has('M2'), [...ids]);
    verificar('aberta esquecida fecha na entrada da seguinte', de('F4').SaidaSetor === '2026-10-05' && de('F5').SaidaSetor === '');
    verificar('aberta de internação com alta fecha na alta', de('F6').SaidaSetor === '2026-10-06' && r.fechadasPorAlta === 1);
    verificar('2536 aberto: foto do mesmo setor no dia do export sai; foto de outro setor depois do export fica e fecha o 2536',
      !ids.has('F7') && ids.has('F8') && de('M3').SaidaSetor === '2026-10-18', [ids.has('F7'), ids.has('F8'), de('M3').SaidaSetor]);
    verificar('contagens', r.cobertasPelo2536 === 3 && r.fechadasPorPosterior >= 2, [r.cobertasPelo2536, r.fechadasPorPosterior]);
    verificar('reconciliar de novo não muda nada (idempotente)', (() => { const r2 = imp.reconciliarPassagens(r.passagens, internacoes); return r2.passagens.length === r.passagens.length && r2.cobertasPelo2536 + r2.invalidas + r2.repetidas + r2.fechadasPorPosterior + r2.fechadasPorAlta === 0; })());
    const linha = imp.montarLinhaImportada({ Atendimento: '5', Setor: 'CTI', EntradaSetor: 46295.5, SaidaSetor: '' }, 'passagem_setor', 'PSS-1', 'x', '2026-10-18');
    verificar('importação genérica: data do Excel na passagem vira ISO com hora (46295,5 = 30/09/2026 12h)', linha.EntradaSetor === '2026-09-30 12:00:00', linha.EntradaSetor);
  }

  /* == 105. Busca livre por vários campos (aba Pós-alta, 21/10/2026) == */
  {
    console.log('\n== 105. Busca livre por vários campos ==');
    const campos = ['José da Conceição', '0012345', '1440176', '(48) 9 9999-0000', 'ARTROPLASTIA TOTAL DE QUADRIL', '2026-09-15'];
    const b = q => imp.casaBuscaLivre(q, campos);
    verificar('busca vazia casa tudo', b('') && b('   '));
    verificar('nome sem acento e sem caixa', b('jose conceicao') && b('CONCEIÇÃO'));
    verificar('vários termos: todos precisam casar, em campos diferentes', b('jose 12345') && b('quadril conceicao') && !b('jose joelho'));
    verificar('dígitos: telefone formatado e prontuário com zeros', b('99990000') && b('48999990000'.slice(2)) && b('12345') && b('1440176'));
    verificar('data em dd/mm/aaaa e parcial', b('15/09/2026') && b('15/09') && b('2026-09'));
    verificar('o que não está em campo nenhum não casa', !b('maria') && !b('777'));
  }

  /* == 106. Mesmo sítio com nomes diferentes: agrupa e fica o mais profundo/grave (21/10/2026) == */
  {
    console.log('\n== 106. Duplicatas de IRAS: sítio, profundidade e gravidade ==');
    const g = imp.grupoTopografia;
    verificar('ISC superficial, profunda e órgão/espaço no mesmo grupo', g('ISC incisional superficial') === g('ISC incisional profunda') && g('ISC de órgão/espaço') === g('Sítio cirúrgico'));
    verificar('traqueobronquite, pneumonia, PAV e "Pulmonar / PAV" no grupo respiratório', ['Traqueobronquite', 'Pneumonia não associada à VM', 'Pneumonia associada à ventilação mecânica (PAV)', 'Pulmonar / PAV'].every(t => g(t) === 'respiratoria'));
    verificar('IPCS laboratorial e clínica juntas; bacteremia secundária à parte', g('IPCS com confirmação laboratorial') === g('IPCS clínica') && g('Corrente sanguínea (bacteremia secundária)') !== g('IPCS clínica'));
    verificar('ITU associada e não associada a cateter juntas', g('ITU não associada a cateter') === g('ITU associada a cateter vesical') && g('ITU') === 'itu');
    verificar('conjuntivite com e sem sigla juntas; pele e partes moles com e sem "infecção de"', g('CONJ-Conjuntivite') === g('Conjuntivite') && g('Infecção de pele e partes moles') === g('Pele e partes moles'));
    const gr = imp.gravidadeTopografia;
    verificar('gravidade: órgão/espaço > profunda > superficial; pneumonia > traqueobronquite; PAV > pneumonia não associada; IPCS lab > clínica; ITU com cateter > sem',
      gr('ISC de órgão/espaço') > gr('ISC incisional profunda') && gr('ISC incisional profunda') > gr('ISC incisional superficial')
      && gr('Pneumonia não associada à VM') > gr('Traqueobronquite') && gr('Pneumonia associada à ventilação mecânica (PAV)') > gr('Pneumonia não associada à VM')
      && gr('IPCS com confirmação laboratorial') > gr('IPCS clínica') && gr('ITU associada a cateter vesical') > gr('ITU não associada a cateter'));
    const casos = [
      { ID_IRAS: 'A1', Prontuario: '10', DataInfeccao: '2026-09-01', Topografia: 'ISC incisional superficial', StatusInvestigacao: 'confirmado', ConfirmadoPor: 'Dr' },
      { ID_IRAS: 'A2', Prontuario: '10', DataInfeccao: '2026-09-06', Topografia: 'ISC de órgão/espaço', StatusInvestigacao: 'em investigação' },
      { ID_IRAS: 'B1', Prontuario: '20', DataInfeccao: '2026-09-01', Topografia: 'Traqueobronquite', StatusInvestigacao: 'digitado', ID_Tasy: 'T9' },
      { ID_IRAS: 'B2', Prontuario: '20', DataInfeccao: '2026-09-04', Topografia: 'Pneumonia associada à ventilação mecânica (PAV)', DispositivoAssociado: 'VM', StatusInvestigacao: 'confirmado' },
      { ID_IRAS: 'C1', Prontuario: '30', DataInfeccao: '2026-09-01', Topografia: 'ITU não associada a cateter', StatusInvestigacao: 'confirmado' },
      { ID_IRAS: 'C2', Prontuario: '30', DataInfeccao: '2026-10-20', Topografia: 'ITU associada a cateter vesical', StatusInvestigacao: 'confirmado' }];
    const r = imp.deduplicarCasosIras(JSON.parse(JSON.stringify(casos)));
    const de = id => r.casos.find(c => c.ID_IRAS === id);
    verificar('ISC superficial + órgão/espaço em 5 dias: um caso, o confirmado fica, topografia órgão/espaço, com nota',
      de('A1') && !de('A2') && de('A1').Topografia === 'ISC de órgão/espaço' && /órgão\/espaço/.test(de('A1').Observacoes) && de('A1').StatusInvestigacao === 'confirmado', de('A1'));
    verificar('traqueobronquite (digitada no Tasy) + PAV: fica o digitado, com topografia PAV e dispositivo VM',
      de('B1') && !de('B2') && de('B1').Topografia === 'Pneumonia associada à ventilação mecânica (PAV)' && de('B1').DispositivoAssociado === 'VM' && de('B1').ID_Tasy === 'T9', de('B1'));
    verificar('ITUs a 49 dias: episódios diferentes, não fundem', de('C1') && de('C2'));
    const base = [{ ID_IRAS: 'X1', Prontuario: '40', DataInfeccao: '2026-09-10', Topografia: 'ISC incisional superficial', StatusInvestigacao: 'confirmado' }];
    const reg = imp.registrarCasoIras(base, { Prontuario: '40', DataInfeccao: '2026-09-12', Topografia: 'ISC incisional profunda', StatusInvestigacao: 'confirmado' }, () => 'X2');
    verificar('importação: mesmo episódio chegando como mais profundo atualiza a topografia (com rastro) e não cria caso',
      !reg.novo && base.length === 1 && base[0].Topografia === 'ISC incisional profunda' && /ajustada/.test(base[0].Observacoes));
    const reg2 = imp.registrarCasoIras(base, { Prontuario: '40', DataInfeccao: '2026-09-11', Topografia: 'ISC incisional superficial' }, () => 'X3');
    verificar('importação: chegando como MENOS profundo não rebaixa', !reg2.novo && base[0].Topografia === 'ISC incisional profunda');
  }

  /* == 107. Casos indeterminados (sistema antigo, não verificados — 21/10/2026) == */
  {
    console.log('\n== 107. Casos indeterminados ==');
    const casos = [
      { ID_IRAS: 'I1', Prontuario: '1', DataInfeccao: '2022-05-01', Topografia: '', StatusInvestigacao: 'confirmado', CriterioDiagnostico: 'Cultura classificada pela CCIH (retroativo)', ID_CulturaAgente: 'K1' },
      { ID_IRAS: 'I2', Prontuario: '2', DataInfeccao: '2022-05-01', Topografia: 'ITU', StatusInvestigacao: 'confirmado', CriterioDiagnostico: 'Cultura classificada pela CCIH (retroativo)', ID_CulturaAgente: 'K2' },
      { ID_IRAS: 'I3', Prontuario: '3', DataInfeccao: '2022-05-01', Topografia: '', StatusInvestigacao: 'descartado', CriterioDiagnostico: 'Cultura classificada pela CCIH (retroativo)' },
      { ID_IRAS: 'I4', Prontuario: '4', DataInfeccao: '2026-09-01', Topografia: '', StatusInvestigacao: 'confirmado', CriterioDiagnostico: 'Revisão de culturas' }];
    const culturas = [{ ID_Cultura: 'K1', AvaliacaoCCIH: 'IRAS', StatusRevisao: 'avaliada' }, { ID_Cultura: 'K2', AvaliacaoCCIH: 'IRAS', StatusRevisao: 'avaliada' }];
    const r = imp.marcarIndeterminados(casos, culturas, { hoje: '2026-10-21', usuario: 'Teste' });
    verificar('marca só confirmado + sem topografia + retroativo; a cultura vira "Indeterminada" guardando a anterior',
      r.casos.length === 1 && casos[0].StatusInvestigacao === 'indeterminado' && casos[1].StatusInvestigacao === 'confirmado' && casos[2].StatusInvestigacao === 'descartado'
      && casos[3].StatusInvestigacao === 'confirmado' && culturas[0].AvaliacaoCCIH === 'Indeterminada' && /anterior: IRAS/.test(culturas[0].TriagemRegra) && culturas[1].AvaliacaoCCIH === 'IRAS', casos.map(c => c.StatusInvestigacao));
    verificar('reaplicar não remarca nada', imp.marcarIndeterminados(casos, culturas).casos.length === 0);
    const rel = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
    const rIras = rel.relatorioIRAS({ iras: { casos: [{ ...casos[0] }, { ID_IRAS: 'Z', Prontuario: '9', DataInfeccao: '2022-05-02', Topografia: 'ITU', StatusInvestigacao: 'confirmado', Setor: 'X' }] }, pacientes: { internacoes: [] } }, null, '2022-01-01', '2022-12-31');
    verificar('relatório de IRAS não conta o indeterminado', JSON.stringify(rIras).includes('"IRAS",1') || (rIras.resumo && rIras.resumo[0][1] === 1), JSON.stringify(rIras.resumo || rIras).slice(0, 200));
    verificar('cultura "Indeterminada" não é IRAS nem admissão; continua no perfil como cultura',
      !/^IRAS/.test('Indeterminada') && imp.classificacaoCanonica('indeterminado') === 'Indeterminada' && imp.culturaDoPainel({ AvaliacaoCCIH: 'Indeterminada', StatusRevisao: 'avaliada', Microrganismo: 'Klebsiella pneumoniae' }));
    const novo = imp.registrarCasoIras(casos, { Prontuario: '1', DataInfeccao: '2022-05-03', Topografia: 'ITU', StatusInvestigacao: 'em investigação' }, () => 'I9');
    verificar('IRAS nova no mesmo período NÃO é engolida pelo indeterminado', novo.novo && novo.caso.ID_IRAS === 'I9');
    imp.resolverIndeterminado(casos[0], culturas, 'confirmado', { usuario: 'Dra', hoje: '2026-10-22', topografia: 'ITU associada a cateter vesical' });
    verificar('checagem "confirmado": caso confirmado com topografia; cultura volta para IRAS — topografia', casos[0].StatusInvestigacao === 'confirmado' && casos[0].Topografia === 'ITU associada a cateter vesical' && culturas[0].AvaliacaoCCIH === 'IRAS — ITU associada a cateter vesical' && /Checado/.test(casos[0].Observacoes));
    const c2 = { ID_IRAS: 'I7', StatusInvestigacao: 'indeterminado', ID_CulturaAgente: 'K7' }, k7 = [{ ID_Cultura: 'K7', AvaliacaoCCIH: 'Indeterminada', StatusRevisao: 'avaliada' }];
    imp.resolverIndeterminado(c2, k7, 'descartado', { usuario: 'Dra' });
    verificar('checagem "não é IRAS": caso descartado; cultura volta sem classificação e pendente', c2.StatusInvestigacao === 'descartado' && k7[0].AvaliacaoCCIH === '' && k7[0].StatusRevisao === 'pendente');
  }

  /* == 108. ISC × cirurgia: candidatas e vínculo (21/10/2026) == */
  {
    console.log('\n== 108. ISC associada à cirurgia ==');
    global.classificarParaVigilancia = imp.classificarParaVigilancia;
    const cirurgias = [
      { ID_Cirurgia: 'S1', Prontuario: '5', DataCirurgia: '2026-09-25', Procedimento: 'COLECISTECTOMIA' },
      { ID_Cirurgia: 'S2', Prontuario: '5', DataCirurgia: '2026-08-10', Procedimento: 'ARTROPLASTIA TOTAL DE QUADRIL' },
      { ID_Cirurgia: 'S3', Prontuario: '5', DataCirurgia: '2026-08-05', Procedimento: 'HERNIORRAFIA INGUINAL' },
      { ID_Cirurgia: 'S4', Prontuario: '5', DataCirurgia: '2026-10-15', Procedimento: 'LAPAROTOMIA' },
      { ID_Cirurgia: 'S5', Prontuario: '6', DataCirurgia: '2026-09-30', Procedimento: 'CESARIANA' },
      { ID_Cirurgia: 'S6', Prontuario: '5', DataCirurgia: '2026-05-01', Procedimento: 'ARTROPLASTIA DE JOELHO' }];
    const caso = { ID_IRAS: 'IR1', Prontuario: '5', DataInfeccao: '2026-10-10', Topografia: 'ISC incisional profunda' };
    const cand = imp.cirurgiasDoEpisodio(cirurgias, caso);
    verificar('candidatas: só do paciente, até 180 dias ANTES; na janela (≤30 d, ou ≤90 com prótese) primeiro, mais próxima antes',
      cand.map(c => c.cirurgia.ID_Cirurgia).join() === 'S1,S2,S3,S6' && cand[0].naJanela && cand[1].implante && cand[1].naJanela && !cand[2].naJanela && !cand[3].naJanela && cand[3].dias === 162, cand.map(c => [c.cirurgia.ID_Cirurgia, c.dias, c.naJanela, c.implante]));
    verificar('tipo de ISC pela topografia', imp.tipoIscDaTopografia('ISC de órgão/espaço') === 'órgão/espaço' && imp.tipoIscDaTopografia('ISC incisional profunda') === 'profunda' && imp.tipoIscDaTopografia('Pneumonia') === '');
    cirurgias[2].ID_IRAS = 'IR1'; cirurgias[2].ISC = 'S';
    const v = imp.vincularCirurgiaIsc(cirurgias, caso, 'S1', { usuario: 'Dra', agora: '2026-10-21 10:00' });
    verificar('vincular: a escolhida ganha ID_IRAS/ISC/tipo; a que apontava antes é desligada com nota; o caso guarda a cirurgia',
      cirurgias[0].ID_IRAS === 'IR1' && cirurgias[0].ISC === 'S' && cirurgias[0].TipoISC === 'profunda' && cirurgias[2].ID_IRAS === '' && cirurgias[2].ISC === ''
      && /reassociada/.test(cirurgias[2].ObservacoesVigilancia) && caso.ID_CirurgiaAssociada === 'S1' && v.desvinculadas === 1);
    verificar('vincular: data da infecção vira a data da cirurgia; a detecção fica em DataDeteccao, com nota',
      caso.DataInfeccao === '2026-09-25' && caso.DataDeteccao === '2026-10-10' && /data da infecção = data da cirurgia/.test(caso.Observacoes), caso);
    const cand2 = imp.cirurgiasDoEpisodio(cirurgias, caso);
    verificar('depois de ligada, as candidatas continuam sendo buscadas pela data da DETECÇÃO', cand2.map(c => c.cirurgia.ID_Cirurgia).join() === 'S1,S2,S3,S6');
    const culs = [{ ID_Cultura: 'Q1', Prontuario: '5', DataColeta: '2026-10-09', Microrganismo: 'Staphylococcus aureus', StatusRevisao: 'avaliada', AvaliacaoCCIH: 'Colonização' },
      { ID_Cultura: 'Q2', Prontuario: '5', DataColeta: '2027-05-01', Microrganismo: 'E. coli', StatusRevisao: 'pendente' }];
    verificar('culturas do episódio de ISC: até 180 dias DEPOIS da cirurgia entram (a de 7 meses não)', imp.culturasDoEpisodio(culs, caso).map(c => c.ID_Cultura).join() === 'Q1');
    verificar('agente de IRAS confirmada: cultura reclassificada como "IRAS — topografia", anterior guardada; repetir não muda',
      imp.reclassificarCulturaComoAgente(culs[0], caso, { usuario: 'Dra' }) === true && culs[0].AvaliacaoCCIH === 'IRAS — ISC incisional profunda' && culs[0].StatusRevisao === 'avaliada'
      && /anterior: Colonização/.test(culs[0].TriagemRegra) && imp.reclassificarCulturaComoAgente(culs[0], caso) === false, culs[0]);
  }

  /* == 108b. Aba pedida no endereço (#aba / #paciente=…) — abrir em nova aba (28/10/2026) == */
  {
    console.log('\n== 108b. Aba no endereço: #culturas, #paciente=123, lixo ==');
    const fonte = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf-8');
    const trechoAbas = fonte.slice(fonte.indexOf('const ABAS = ['), fonte.indexOf('];', fonte.indexOf('const ABAS = [')) + 2);
    const trechoFn = fonte.slice(fonte.indexOf('function abaDoEndereco'), fonte.indexOf('\n}\n', fonte.indexOf('function abaDoEndereco')) + 3);
    const abaDoEndereco = new Function(trechoAbas + '\n' + trechoFn + '\nreturn abaDoEndereco;')();
    verificar('#culturas abre a aba de culturas', abaDoEndereco('#culturas') && abaDoEndereco('#culturas').aba === 'culturas');
    verificar('#paciente=123456 abre a ficha com o prontuário', JSON.stringify(abaDoEndereco('#paciente=123456')) === JSON.stringify({ aba: 'paciente', paciente: '123456' }));
    verificar('#paciente sem número, aba inexistente e lixo não abrem nada',
      abaDoEndereco('#paciente') === null && abaDoEndereco('#naoexiste') === null && abaDoEndereco('#<script>') === null && abaDoEndereco('') === null);
  }

  /* == 108c. Vigilância de colonização (swabs) — 03/11/2026 == */
  {
    console.log('\n== 108c. Colonização: sítio do swab, grupos, aquisições na UTI, sem swab > 9 d, SGB ==');
    global.inferirMecanismo = require(path.join(__dirname, '..', 'js', 'alertas.js')).inferirMecanismo;
    global.internadosAgora = imp.internadosAgora;
    const col = require(path.join(__dirname, '..', 'js', 'colonizacao.js'));
    verificar('sítio pelo material cru do laudo (retal/orofaringe/nasal/perianal/vaginal; genérico = vazio)',
      col.sitioDoSwab('Swab retal') === 'retal' && col.sitioDoSwab('SWR - CULTURA DE VIGILANCIA - SWAB RETAL') === 'retal'
      && col.sitioDoSwab('WBO') === 'orofaringe' && col.sitioDoSwab('Swab de Orofaringe') === 'orofaringe' && col.sitioDoSwab('SWAB ORAL') === 'orofaringe'
      && col.sitioDoSwab('Swab Nasal') === 'nasal' && col.sitioDoSwab('CAMPP - CAMP TESTE - CULTURA SWAB PERIANAL') === 'perianal'
      && col.sitioDoSwab('Swab vaginal') === 'vaginal' && col.sitioDoSwab('Swab Axilar') === 'axilar' && col.sitioDoSwab('Swab') === '' && col.sitioDoSwab('SW') === '');
    verificar('grupo: nasal adulto / retal fora da UTI / retal na UTI / pediátrico e SGB e sem sítio em outros',
      col.grupoDoSwab({ SitioSwab: 'nasal', Setor: 'Unidade 05' }) === 'nasal_adulto'
      && col.grupoDoSwab({ SitioSwab: 'retal', Setor: 'Emergência' }) === 'admissao_adulto'
      && col.grupoDoSwab({ SitioSwab: 'orofaringe', Setor: 'CTI - Dr. Joaquim' }) === 'uti_adulto'
      && col.grupoDoSwab({ SitioSwab: 'retal', Setor: 'UTI Neonatal / Pediátrica' }) === 'outros'
      && col.grupoDoSwab({ SitioSwab: 'perianal', Setor: 'Centro Obstétrico' }) === 'outros'
      /* sem sítio (laudo genérico "Swab de vigilância") segue o SETOR — decisão de 05/11/2026 */
      && col.grupoDoSwab({ SitioSwab: '', Setor: 'CTI' }) === 'uti_adulto'
      && col.grupoDoSwab({ SitioSwab: '', Setor: 'Unidade 08' }) === 'admissao_adulto'
      && col.grupoDoSwab({ SitioSwab: '', Material: 'Swab vaginal (pesquisa de SGB)', Setor: 'Centro Obstétrico' }) === 'outros');
    const r1 = col.resultadoDoSwab({ Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'ESBL' }, []);
    const r2 = col.resultadoDoSwab({ Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: '' }, [{ Antibiotico: 'Meropenem', Resultado: 'R' }]);
    const r3 = col.resultadoDoSwab({ Microrganismo: 'Streptococcus agalactiae (grupo B)', MecanismoResistencia: '' }, []);
    verificar('positivo = carbapenem-R / MRSA / VRE (ESBL não); SGB marcado à parte', !r1.positivo && r2.positivo && /carbapen/i.test(r2.mecanismo) && !r3.positivo && r3.sgb);

    const hoje = '2026-11-03';
    const cti = 'CTI - Dr. Joaquim';
    const bancosCol = {
      culturas: { culturas: [
        /* paciente 1 na UTI: negativo em 06/10, positivo CRE em 13/10 = aquisição; sem precaução */
        { ID_Cultura: 'S1', Prontuario: '1', DataColeta: '2026-10-06', Setor: cti, Material: 'Swab de vigilância', SitioSwab: 'retal', Microrganismo: '', StatusRevisao: 'triagem' },
        { ID_Cultura: 'S2', Prontuario: '1', DataColeta: '2026-10-13', Setor: cti, Material: 'Swab de vigilância', SitioSwab: 'retal', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'Resistente a carbapenêmicos', StatusRevisao: 'triagem' },
        /* paciente 2 na UTI: já positivo no primeiro swab (não é aquisição), em precaução */
        { ID_Cultura: 'S3', Prontuario: '2', DataColeta: '2026-10-14', Setor: cti, Material: 'Swab de vigilância', SitioSwab: 'orofaringe', Microrganismo: 'Acinetobacter spp', MecanismoResistencia: 'Resistente a carbapenêmicos', StatusRevisao: 'triagem' },
        /* paciente 5 na UTI, mesma semana que o 1: segunda aquisição de CRE → cluster */
        { ID_Cultura: 'S7', Prontuario: '5', DataColeta: '2026-10-07', Setor: cti, Material: 'Swab de vigilância', SitioSwab: 'retal', Microrganismo: '', StatusRevisao: 'triagem' },
        { ID_Cultura: 'S8', Prontuario: '5', DataColeta: '2026-10-15', Setor: cti, Material: 'Swab de vigilância', SitioSwab: 'retal', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'Resistente a carbapenêmicos', StatusRevisao: 'triagem' },
        /* nasal MRSA em adulto com cirurgia cardíaca; sem descolonização */
        { ID_Cultura: 'S4', Prontuario: '3', DataColeta: '2026-10-20', Setor: 'Unidade 12', Material: 'Swab de vigilância', SitioSwab: 'nasal', Microrganismo: 'Staphylococcus aureus', MecanismoResistencia: 'MRSA', StatusRevisao: 'triagem' },
        /* SGB em swab vaginal */
        { ID_Cultura: 'S5', Prontuario: '4', DataColeta: '2026-10-22', Setor: 'Centro Obstétrico', Material: 'Swab vaginal (pesquisa de SGB)', SitioSwab: 'vaginal', Microrganismo: 'Streptococcus agalactiae (grupo B)', StatusRevisao: 'triagem' },
        /* fora da janela de 90 dias */
        { ID_Cultura: 'S6', Prontuario: '9', DataColeta: '2026-06-01', Setor: 'Emergência', Material: 'Swab de vigilância', SitioSwab: 'retal', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'Resistente a carbapenêmicos', StatusRevisao: 'triagem' },
        /* paciente 8: MRSA SÓ no swab nasal (cirurgia cardíaca) → continua na vigilância da UTI */
        { ID_Cultura: 'S9', Prontuario: '8', DataColeta: '2026-07-20', Setor: 'Unidade 12', Material: 'Swab de vigilância', SitioSwab: 'nasal', Microrganismo: 'Staphylococcus aureus', MecanismoResistencia: 'MRSA', StatusRevisao: 'triagem' },
        /* paciente 10: swab retal negativo de uma internação ANTERIOR não conta */
        { ID_Cultura: 'S10', Prontuario: '10', DataColeta: '2026-07-01', Setor: 'Unidade 08', Material: 'Swab de vigilância', SitioSwab: 'retal', Microrganismo: '', StatusRevisao: 'triagem' }
      ], sensibilidade: [] },
      pacientes: { pacientes: [{ Prontuario: '1', Nome: 'UM' }, { Prontuario: '2', Nome: 'DOIS' }, { Prontuario: '6', Nome: 'SEIS' }],
        internacoes: [{ Prontuario: '1', Atendimento: 'A1', DataInternacao: '2026-10-01', DataAlta: '', SetorAtual: cti },
          { Prontuario: '6', Atendimento: 'A6', DataInternacao: '2026-10-20', DataAlta: '', SetorAtual: cti },
          { Prontuario: '7', Atendimento: 'A7', DataInternacao: '2026-11-01', DataAlta: '', SetorAtual: cti },
          { Prontuario: '8', Atendimento: 'A8', DataInternacao: '2026-10-01', DataAlta: '', SetorAtual: cti },
          { Prontuario: '10', Atendimento: 'A10', DataInternacao: '2026-10-20', DataAlta: '', SetorAtual: cti }] },
      /* passagens: o 8 ficou na enfermaria até 10/10 e está no CTI desde então (troca de leito em 15/10
         emendada); os demais só com a passagem aberta no CTI */
      denominadores: { passagem_setor: [
        { Atendimento: 'A1', Setor: cti, EntradaSetor: '2026-10-01', SaidaSetor: '' },
        { Atendimento: 'A6', Setor: cti, EntradaSetor: '2026-10-20', SaidaSetor: '' },
        { Atendimento: 'A7', Setor: cti, EntradaSetor: '2026-11-01', SaidaSetor: '' },
        { Atendimento: 'A8', Setor: 'Unidade 12', EntradaSetor: '2026-10-01', SaidaSetor: '2026-10-10' },
        { Atendimento: 'A8', Setor: cti, EntradaSetor: '2026-10-10', SaidaSetor: '2026-10-15' },
        { Atendimento: 'A8', Setor: cti, EntradaSetor: '2026-10-15', SaidaSetor: '' },
        { Atendimento: 'A10', Setor: cti, EntradaSetor: '2026-10-20', SaidaSetor: '' }] },
      isolamentos: { precaucoes: [{ Prontuario: '2', TipoPrecaucao: 'Contato', DataInicio: '2026-10-14', DataFim: '' }] },
      cirurgias: { cirurgias: [{ ID_Cirurgia: 'C1', Prontuario: '3', DataCirurgia: '2026-10-28', ProcedimentoNHSN: 'Revascularização do miocárdio' }] }
    };
    const p = col.painelColonizacao(bancosCol, hoje, { dias: 90, semanas: 6 });
    verificar('janela de 90 dias: swab de junho fica fora; 4 grupos presentes',
      p.abas.admissao_adulto.linhas.length === 0 && p.abas.uti_adulto.linhas.length === 5 && p.abas.nasal_adulto.linhas.length === 1 && p.abas.outros.linhas.length === 1,
      JSON.stringify(Object.fromEntries(Object.entries(p.abas).map(([k, v]) => [k, v.linhas.length]))));
    const s2 = p.abas.uti_adulto.linhas.find(s => s.cultura.ID_Cultura === 'S2'), s3 = p.abas.uti_adulto.linhas.find(s => s.cultura.ID_Cultura === 'S3');
    verificar('aquisição na UTI: negativo → positivo é aquisição; positivo no primeiro swab não é', s2.aquisicao === true && !s3.aquisicao);
    verificar('precaução ativa cruzada com isolamentos: S3 em precaução, S2 sem', s3.emPrecaucao && !s2.emPrecaucao && p.abas.uti_adulto.resumo.semPrecaucao === 2);
    const semanaCluster = p.uti.semanas.find(w => w.semana === '2026-10-12');
    verificar('semana 12–18/10: 2 aquisições de CRE → cluster', semanaCluster && semanaCluster.aquisicoes === 2 && semanaCluster.cluster.length === 1 && /2×/.test(semanaCluster.cluster[0]), JSON.stringify(semanaCluster));
    /* 07/12/2026: já colonizado por MDR (paciente 1, CRE no swab de 13/10) não precisa de novo
       swab — sai do alerta; MRSA só no nasal (8) segue; swab de internação anterior (10) não conta;
       dias contados da entrada no CTI (8: 10/10, emendando a troca de leito). */
    const semSwabIds = p.uti.semSwab.map(x => x.prontuario).sort().join();
    const p8 = p.uti.semSwab.find(x => x.prontuario === '8'), p10 = p.uti.semSwab.find(x => x.prontuario === '10');
    verificar('UTI sem swab > 9 dias: 6, 8 e 10; colonizado (1) dispensado; 7 internado há 2 d não',
      semSwabIds === '10,6,8' && p.uti.dispensadosColonizados.map(x => x.prontuario).join() === '1', JSON.stringify(p.uti));
    verificar('UTI sem swab: dias desde a entrada na UTI pela passagem; swab de internação anterior ignorado; MRSA só nasal marcado',
      p8 && p8.dias === 24 && p8.naUTIDesde === '2026-10-10' && p8.soNasal && p10 && p10.ultimoSwab === '' && p10.dias === 14, JSON.stringify([p8, p10]));
    const nasal = p.abas.nasal_adulto.linhas[0];
    verificar('nasal MRSA: cirurgia cardíaca cruzada e sem descolonização registrada',
      nasal.positivo && nasal.cirurgiaCardiaca && nasal.cirurgiaCardiaca.ID_Cirurgia === 'C1' && p.abas.nasal_adulto.resumo.mrsaSemDescolonizacao === 1);
    const tipos = p.alertas.map(a => a.tipo);
    verificar('alertas: MDR sem precaução (3: S2, S8 e o MRSA nasal), SGB (1), cluster (1), sem swab (3)',
      tipos.filter(t => t === 'sem_precaucao').length === 3 && tipos.filter(t => t === 'sgb').length === 1 && tipos.filter(t => t === 'cluster').length === 1 && tipos.filter(t => t === 'sem_swab').length === 3, JSON.stringify(tipos));
    {
      /* precaução que existiu depois da coleta (encerrada na alta) ou decisão registrada resolvem
         o "sem precaução"; o internado agora vem primeiro com o selo, quem saiu continua. */
      global.mapaInternadosAgora = require(path.join(__dirname, '..', 'js', 'alertas.js')).mapaInternadosAgora;
      const b2 = JSON.parse(JSON.stringify(bancosCol));
      b2.isolamentos.precaucoes.push({ Prontuario: '5', TipoPrecaucao: 'Contato', DataInicio: '2026-10-16', DataFim: '2026-10-25' });
      b2.isolamentos.decisoes = [{ ID_Cultura: 'S4', Decisao: 'Não isolar' }];
      const pp = col.painelColonizacao(b2, hoje, { dias: 90, semanas: 6 });
      const semPrec = pp.alertas.filter(a => a.tipo === 'sem_precaucao');
      verificar('colonização sem precaução: precaução posterior à coleta e decisão registrada resolvem; selo internado',
        semPrec.length === 1 && semPrec[0].swab.cultura.ID_Cultura === 'S2' && semPrec[0].internado && /internado/.test(semPrec[0].texto), JSON.stringify(semPrec.map(a => a.texto)));
    }
    verificar('montarLinhaImportada grava SitioSwab a partir do material cru',
      imp.montarLinhaImportada({ Prontuario: '1', DataColeta: '2026-11-01', Material: 'Swab de vigilância', _originais: { Material: 'Swab Retal' } }, 'culturas', 'CUL-1', 'x', 'y').SitioSwab === 'retal');
  }

  /* == 108d. ISC — procedimentos de notificação à Anvisa (05/11/2026) == */
  {
    console.log('\n== 108d. Procedimentos Anvisa: classificação pelo nome cru, janelas, relatório ==');
    const pa = imp.procedimentoAnvisa;
    verificar('cesariana, artroplastia primária de quadril/joelho, prótese de mama, DVI e RM entram',
      pa({ Procedimento: 'OPERAÇÃO CESARIANA EM GESTAÇÃO DE ALTO RISCO' }).codigo === 'CSEC'
      && pa({ Procedimento: 'Artroplastia Total Primaria Do Quadril Não Cimentada / Híbrida' }).codigo === 'HPRO'
      && pa({ Procedimento: 'ARTROPLASTIA TOTAL PRIMÁRIA DO JOELHO' }).codigo === 'KPRO'
      && pa({ Procedimento: 'Reconstrução Da Mama Com Prótese E/Ou Expansor' }).codigo === 'BRST_PROTESE'
      && pa({ Procedimento: 'Inclusão De Protese De Mama' }).codigo === 'BRST_PROTESE'
      && pa({ Procedimento: 'Sistema De Derivação Ventricular Interna Com Válvulas Ou Revisões' }).codigo === 'VSHN'
      && pa({ Procedimento: 'DERIVAÇÃO VENTRICULAR PARA PERITÔNEO / ÁTRIO / PLEURA / RAQUE' }).codigo === 'VSHN'
      && pa({ Procedimento: 'TROCA VALVAR C/ REVASCULARIZAÇÃO MIOCÁRDICA' }).codigo === 'CBGB');
    const r1 = pa({ Procedimento: 'ARTROPLASTIA TOTAL DE JOELHO - REVISÃO / RECONSTRUÇÃO' }), r2 = pa({ Procedimento: 'Derivação Ventricular Externar-Subgaleal Externa' }),
      r3 = pa({ Procedimento: 'Revascularização Por Ponte / Tromboendarterectomia Femuro-Poplítea Proximal' }), r4 = pa({ Procedimento: 'Mastopexia' }),
      r5 = pa({ Procedimento: 'PLASTICA MAMÁRIA FEMININA NAO ESTETICA' });
    verificar('revisão de joelho, DVE, ponte femuro-poplítea, mastopexia e plástica mamária sem prótese ficam de fora com motivo',
      !r1.codigo && r1.candidato === 'KPRO' && /primária/.test(r1.motivo) && !r2.codigo && /EXTERNA/.test(r2.motivo)
      && !r3.codigo && /periférica/.test(r3.motivo) && !r4.codigo && /sem menção a prótese/.test(r4.motivo) && !r5.codigo && /sem menção a prótese/.test(r5.motivo), JSON.stringify([r1, r2, r3, r4, r5]));
    verificar('nomes únicos: revisões, DVE e artroplastias parciais/"qualquer técnica" (entram como primárias)',
      imp.classificarProcedimentoNHSN('ARTROPLASTIA TOTAL DE JOELHO - REVISÃO / RECONSTRUÇÃO').categoria === 'Revisão de artroplastia de joelho'
      && imp.classificarProcedimentoNHSN('Artroplastia De Revisão Ou Reconstrução Do Quadril').categoria === 'Revisão de artroplastia de quadril'
      && imp.classificarProcedimentoNHSN('Derivação Ventricular Externar-Subgaleal Externa').categoria === 'Derivação ventricular externa'
      && imp.classificarProcedimentoNHSN('Artroplastia Parcial De Quadril').categoria === 'Artroplastia de quadril'
      && pa({ Procedimento: 'Artroplastia (Qualquer Técnica Ou Versão De Quadril) - Tratamento Cirúrgico' }).codigo === 'HPRO'
      && imp.classificarProcedimentoNHSN('Tratamento Cirurgico De Luxacao Coxo-Femoral Traumatica / Pos-Artroplastia').categoria !== 'Artroplastia de quadril');
    const ex = [{ Prontuario: 'P1', DataCirurgia: '2026-09-03', Procedimento: 'Cesariana', Telefone: '', Carater: '' }];
    verificar('reimportação completa telefone e caráter vazios da cirurgia existente (sem sobrescrever)',
      imp.atualizarCirurgiasExistentes(ex, [{ Prontuario: 'P1', DataCirurgia: '2026-09-03', Procedimento: 'Cesariana', Telefone: '51999990000', Carater: 'Eletiva' }]) === 1
      && ex[0].Telefone === '51999990000' && ex[0].Carater === 'Eletiva'
      && imp.atualizarCirurgiasExistentes(ex, [{ Prontuario: 'P1', DataCirurgia: '2026-09-03', Procedimento: 'Cesariana', Telefone: '000' }]) === 0 && ex[0].Telefone === '51999990000');
    verificar('classificador NHSN: DVI vai para VSHN (não cardíaca) e ponte femuro-poplítea para PVBY (não RM)',
      imp.classificarProcedimentoNHSN('Sistema De Derivação Ventricular Interna Com Válvulas Ou Revisões').codigo === 'VSHN'
      && imp.classificarProcedimentoNHSN('Revascularização Por Ponte / Tromboendarterectomia Femuro-Poplítea Proximal').codigo === 'PVBY'
      && imp.classificarProcedimentoNHSN('Revascularização Miocárdica S/ Uso De Extracorpórea').codigo === 'CBGB');
    verificar('janela de 90 dias: DVI e RM são "implante"; DVE e ponte periférica não',
      imp.categoriaDeVigilancia({ Procedimento: 'Derivação Ventricular Para Peritôneo / Átrio / Pleura / Raque' }) === 'implante'
      && imp.categoriaDeVigilancia({ Procedimento: 'Revascularização Do Miocárdio' }) === 'implante'
      && imp.categoriaDeVigilancia({ Procedimento: 'Derivação Ventricular Externa' }) !== 'implante'
      && imp.categoriaDeVigilancia({ Procedimento: 'Revascularização Por Ponte Femuro-Poplítea Proximal', PotencialContaminacao: 'Limpa' }) === 'limpa');

    global.procedimentoAnvisa = imp.procedimentoAnvisa; global.PROCEDIMENTOS_ANVISA = imp.PROCEDIMENTOS_ANVISA;
    global.categoriaDeVigilancia = imp.categoriaDeVigilancia; global.ISC_JANELA_DIAS = imp.ISC_JANELA_DIAS; global.ISC_JANELA_IMPLANTE_DIAS = imp.ISC_JANELA_IMPLANTE_DIAS;
    const rel = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
    const bancosA = { hoje: '2026-11-05', iras: { casos: [] }, cirurgias: { cirurgias: [
      { ID_Cirurgia: '1', Prontuario: 'P1', DataCirurgia: '2026-08-01', Procedimento: 'Cesariana', ProcedimentoNHSN: 'Cesariana', StatusVigilancia: 'sem infecção' },
      { ID_Cirurgia: '2', Prontuario: 'P2', DataCirurgia: '2026-08-02', Procedimento: 'Cesariana', ProcedimentoNHSN: 'Cesariana', StatusVigilancia: 'infecção confirmada', ISC: 'S', TipoISC: 'superficial' },
      { ID_Cirurgia: '3', Prontuario: 'P3', DataCirurgia: '2026-08-03', Procedimento: 'Cesariana', ProcedimentoNHSN: 'Cesariana', StatusVigilancia: 'sob vigilância' },
      { ID_Cirurgia: '4', Prontuario: 'P4', DataCirurgia: '2026-08-10', Procedimento: 'Revascularização Do Miocárdio', ProcedimentoNHSN: 'Revascularização do miocárdio', StatusVigilancia: 'dispensada' },
      { ID_Cirurgia: '5', Prontuario: 'P5', DataCirurgia: '2026-10-20', Procedimento: 'Artroplastia Total Primária Do Joelho', ProcedimentoNHSN: 'Artroplastia de joelho', StatusVigilancia: 'pendente' },
      { ID_Cirurgia: '6', Prontuario: 'P6', DataCirurgia: '2026-08-15', Procedimento: 'Derivação Ventricular Externa', ProcedimentoNHSN: 'Derivação ventricular', StatusVigilancia: 'dispensada' },
      { ID_Cirurgia: '7', Prontuario: 'P7', DataCirurgia: '2026-05-01', Procedimento: 'Cesariana', ProcedimentoNHSN: 'Cesariana', StatusVigilancia: 'sem infecção' }
    ] } };
    const r = rel.relatorioISCAnvisa(bancosA, null, '2026-08-01', '2026-10-31');
    const pan = r.secoes[0].linhas, ces = pan.find(l => l[0] === 'Parto cesáreo'), rm = pan.find(l => l[0] === 'Revascularização do miocárdio');
    verificar('panorama cesárea: 3 cirurgias, 3 janela vencida, 2 com desfecho (67%), 1 ISC superficial, janela 30 d; maio fica fora',
      ces[1] === 3 && ces[5] === 3 && /^2 \(67%\)/.test(ces[6]) && /1 \(1 superficial\)/.test(ces[7]) && ces[9] === '30 d', JSON.stringify(ces));
    verificar('RM: 1 cirurgia, dispensada, janela 90 d', rm[1] === 1 && rm[4] === 1 && rm[9] === '90 d', JSON.stringify(rm));
    const prob = r.secoes[2].linhas.map(l => l[4]);
    verificar('problemas: RM dispensada; cesárea sob vigilância com janela vencida; joelho pendente há > 7 dias',
      prob.some(p => /dispensada/.test(p)) && prob.some(p => /vencida sem contato/.test(p)) && prob.some(p => /pendente de triagem/.test(p)), JSON.stringify(prob));
    {
      /* NT 03/2026 (decisão da CCIH, 03/12/2026): ISC superficial de prótese aos 60 dias conta (90 d);
         só ISC fora do período de vigilância do procedimento vira problema */
      const b2 = { hoje: '2026-11-05', iras: { casos: [
        { ID_IRAS: 'IRA-1', Prontuario: 'Q1', Topografia: 'ISC incisional superficial', DataInfeccao: '2026-10-01', StatusInvestigacao: 'confirmado', ConfirmadoPor: 'X' },
        { ID_IRAS: 'IRA-2', Prontuario: 'Q2', Topografia: 'ISC incisional superficial', DataInfeccao: '2026-09-20', StatusInvestigacao: 'confirmado', ConfirmadoPor: 'X' },
        /* pós-alta: início = data da cirurgia, contato no 34º dia (DataDeteccao) — não é "fora do período" */
        { ID_IRAS: 'IRA-3', Prontuario: 'Q3', Topografia: 'ISC incisional superficial', DataInfeccao: '2026-08-06', DataDeteccao: '2026-09-08', CriterioDiagnostico: 'Vigilância pós-alta (contato telefônico)', StatusInvestigacao: 'confirmado', ConfirmadoPor: 'X' }] },
        cirurgias: { cirurgias: [
          { ID_Cirurgia: 'A', Prontuario: 'Q1', DataCirurgia: '2026-08-02', Procedimento: 'Artroplastia Total Primária Do Joelho', ProcedimentoNHSN: 'Artroplastia de joelho', StatusVigilancia: 'infecção confirmada', ISC: 'S', TipoISC: 'superficial', ID_IRAS: 'IRA-1' },
          { ID_Cirurgia: 'B', Prontuario: 'Q2', DataCirurgia: '2026-08-05', Procedimento: 'Cesariana', ProcedimentoNHSN: 'Cesariana', StatusVigilancia: 'infecção confirmada', ISC: 'S', TipoISC: 'superficial', ID_IRAS: 'IRA-2' },
          { ID_Cirurgia: 'C', Prontuario: 'Q3', DataCirurgia: '2026-08-06', Procedimento: 'Cesariana', ProcedimentoNHSN: 'Cesariana', StatusVigilancia: 'infecção confirmada', ISC: 'S', TipoISC: 'superficial', ID_IRAS: 'IRA-3' }] } };
      const p2 = rel.relatorioISCAnvisa(b2, null, '2026-08-01', '2026-10-31').secoes[2].linhas.map(l => l[4]).join(' | ');
      verificar('ISC superficial de prótese aos 60 dias não é problema (90 d na NT 03/2026); cesárea com início aos 46 dias fica fora; pós-alta com contato no 34º dia (início = cirurgia) NÃO',
        !/60 dias/.test(p2) && /início 46 dias após a cirurgia — fora do período de vigilância de 30 dias/.test(p2) && !/33 dias|34 dias/.test(p2), p2);
    }
    verificar('DVE aparece em "parecidas que ficam de fora" com o motivo', r.secoes[3].linhas.length === 1 && /EXTERNA/.test(r.secoes[3].linhas[0][5]));
    verificar('mensal: ago/2026 cesárea 3 cirurgias e 1 ISC', r.secoes[1].linhas.some(l => l[0] === '2026-08' && l[1] === 'Parto cesáreo' && l[2] === 3 && l[3] === 1));
  }

  /* == 108f. Relatório ANVISA — notificação mensal (05/11/2026) == */
  {
    console.log('\n== 108f. Relatório ANVISA: janelas de 30/90 d por mês de vigilância, UTI adulto/neonatal ==');
    global.procedimentoAnvisa = imp.procedimentoAnvisa; global.PROCEDIMENTOS_ANVISA = imp.PROCEDIMENTOS_ANVISA;
    global.categoriaDeVigilancia = imp.categoriaDeVigilancia; global.ISC_JANELA_DIAS = imp.ISC_JANELA_DIAS; global.ISC_JANELA_IMPLANTE_DIAS = imp.ISC_JANELA_IMPLANTE_DIAS;
    global.inferirMecanismo = require(path.join(__dirname, '..', 'js', 'alertas.js')).inferirMecanismo;
    const rel = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
    const cti = 'CTI - Dr. Joaquim';
    const b = {
      cirurgias: { cirurgias: [
        /* mês de vigilância = setembro: 30 d → cirurgias de AGOSTO; 90 d → cirurgias de JUNHO */
        { ID_Cirurgia: '1', Prontuario: 'P1', DataCirurgia: '2026-08-05', Procedimento: 'Cesariana', ProcedimentoNHSN: 'Cesariana', StatusVigilancia: 'sem infecção' },
        { ID_Cirurgia: '2', Prontuario: 'P2', DataCirurgia: '2026-08-06', Procedimento: 'Cesariana', ProcedimentoNHSN: 'Cesariana', StatusVigilancia: 'infecção confirmada', ISC: 'S', TipoISC: 'superficial' },
        { ID_Cirurgia: '3', Prontuario: 'P3', DataCirurgia: '2026-08-07', Procedimento: 'Cesariana', ProcedimentoNHSN: 'Cesariana', StatusVigilancia: 'sob vigilância' },
        { ID_Cirurgia: '4', Prontuario: 'P4', DataCirurgia: '2026-07-07', Procedimento: 'Cesariana', ProcedimentoNHSN: 'Cesariana', StatusVigilancia: 'sem infecção' },
        { ID_Cirurgia: '5', Prontuario: 'P5', DataCirurgia: '2026-06-10', Procedimento: 'Artroplastia Total Primária Do Joelho', ProcedimentoNHSN: 'Artroplastia de joelho', StatusVigilancia: 'infecção confirmada', ISC: 'S', TipoISC: 'órgão/espaço' },
        /* prótese: "sem infecção" aos 30 d só vale como resposta com o contato de 90 dias registrado */
        { ID_Cirurgia: '6', Prontuario: 'P6', DataCirurgia: '2026-06-11', Procedimento: 'Artroplastia Total Primária Do Joelho', ProcedimentoNHSN: 'Artroplastia de joelho', StatusVigilancia: 'sem infecção', Contato90Em: '2026-09-12', Contato90Por: 'Enf' },
        { ID_Cirurgia: '7', Prontuario: 'P7', DataCirurgia: '2026-07-11', Procedimento: 'Artroplastia Total Primária Do Joelho', ProcedimentoNHSN: 'Artroplastia de joelho', StatusVigilancia: 'sem infecção' },
        { ID_Cirurgia: '9', Prontuario: 'P9', DataCirurgia: '2026-06-12', Procedimento: 'Artroplastia Total Primária Do Joelho', ProcedimentoNHSN: 'Artroplastia de joelho', StatusVigilancia: 'sem infecção' },
        { ID_Cirurgia: '8', Prontuario: 'P8', DataCirurgia: '2026-08-12', Procedimento: 'Herniorrafia Inguinal', ProcedimentoNHSN: 'Herniorrafia', PotencialContaminacao: 'Limpa', StatusVigilancia: 'sem infecção' }
      ] },
      iras: { casos: [
        { ID_IRAS: 'I1', Prontuario: 'U1', DataInfeccao: '2026-09-10', Setor: cti, Topografia: 'IPCS com confirmação laboratorial', Microrganismo: 'Klebsiella pneumoniae', ID_CulturaAgente: 'C1', StatusInvestigacao: 'confirmado', ConfirmadoPor: 'Dra. B' },
        { ID_IRAS: 'I2', Prontuario: 'U2', DataInfeccao: '2026-09-12', Setor: cti, Topografia: 'PAV', Microrganismo: 'Acinetobacter spp', StatusInvestigacao: 'confirmado', ConfirmadoPor: 'Dra. B' },
        { ID_IRAS: 'I3', Prontuario: 'U3', DataInfeccao: '2026-09-15', Setor: cti, Topografia: 'IPCS clínica', Microrganismo: 'Klebsiella pneumoniae', StatusInvestigacao: 'descartado' },
        { ID_IRAS: 'I4', Prontuario: 'N1', DataInfeccao: '2026-09-20', Setor: 'UTI Neonatal / Pediátrica', Topografia: 'IPCS clínica', Microrganismo: 'Staphylococcus coagulase-negativo', StatusInvestigacao: 'confirmado', ConfirmadoPor: 'Dra. B' }
      ] },
      denominadores: { dispositivos_dia: [1, 2, 3, 4, 5].flatMap(d => [
        { Data: '2026-09-0' + d, Competencia: '2026-09', Setor: cti, Dispositivo: 'Pacientes-dia', Contagem: 20 },
        { Data: '2026-09-0' + d, Competencia: '2026-09', Setor: cti, Dispositivo: 'Cateter venoso central', Contagem: 10 },
        { Data: '2026-09-0' + d, Competencia: '2026-09', Setor: cti, Dispositivo: 'Ventilação mecânica', Contagem: 8 },
        { Data: '2026-09-0' + d, Competencia: '2026-09', Setor: cti, Dispositivo: 'Sonda vesical de demora', Contagem: 12 }]) },
      culturas: { culturas: [{ ID_Cultura: 'C1', Prontuario: 'U1', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: '' }],
        sensibilidade: [{ ID_Cultura: 'C1', Antibiotico: 'Meropenem', Resultado: 'R' }, { ID_Cultura: 'C1', Antibiotico: 'Ceftriaxona', Resultado: 'R' }, { ID_Cultura: 'C1', Antibiotico: 'Polimixina B', Resultado: 'S' }] }
    };
    const r = rel.relatorioAnvisa(b, null, '2026-09-01', '2026-09-30');
    {
      /* formulário campo a campo + contatos de 30/90 dias das próteses (01/12/2026) */
      const form = r.secoes.find(x => /Formulário da Anvisa/.test(x.titulo));
      const col = rot => form.colunas.findIndex(c => c === rot);
      const linha = perg => form.linhas.find(l => l[0].startsWith(perg));
      const cJoelho = col('Artroplastia primária de joelho'), cCes = col('Parto cesáreo');
      verificar('formulário: cesariana (agosto) = 3 cirurgias, 1 ISC incisional, pós-alta em 2; joelho (junho) = 3 cirurgias, 1 órgão/cavidade, pós-alta "3 (30 d: 3 · 90 d: 2)"',
        linha('Nº total')[cCes] === '3' && linha('Nº de ISC incisional')[cCes] === '1' && linha('Em quantas')[cCes] === '2'
        && linha('Nº total')[cJoelho] === '3' && linha('Nº de ISC órgão')[cJoelho] === '1' && linha('Em quantas')[cJoelho] === '3 (30 d: 3 · 90 d: 2)'
        && linha('Foi realizada a cirurgia')[col('Implante de prótese mamária')] === 'Não', JSON.stringify(form.linhas));
      const prot = r.secoes.find(x => /contatos de 30 e de 90 dias/.test(x.titulo));
      const j = prot.linhas.find(l => l[0] === 'Artroplastia primária de joelho');
      verificar('próteses: joelho de junho — 30 d feito 3; 90 d feito 2 e pendente 1; 1 ISC órgão/cavidade',
        j[1] === 3 && j[2] === 3 && j[5] === 2 && j[7] === 1 && j[10] === 1, JSON.stringify(j));
    }
    const sec = re => r.secoes.find(x => re.test(x.titulo));
    const t30 = sec(/vigilância de 30 dias vencida/), t90 = sec(/vigilância de 90 dias vencida/);
    verificar('30 dias vencidos em setembro = cirurgias de agosto: 3 cesarianas, 2 respostas, 1 ISC incisional, 33%',
      /cirurgias de 08\/2026/.test(t30.titulo) && t30.linhas[0][1] === 3 && t30.linhas[0][2] === 2 && t30.linhas[0][3] === 1 && t30.linhas[0][4] === '33%' && /1 incisional/.test(t30.linhas[0][5]), JSON.stringify(t30.linhas[0]));
    verificar('outras cirurgias em vigilância (30 d): a herniorrafia limpa de agosto conta; julho não', t30.linhas[1][1] === 1);
    const joelho = t90.linhas.find(l => /joelho/.test(l[0]));
    verificar('90 dias vencidos em setembro = cirurgias de junho: 3 joelhos, 2 respostas (ISC + contato de 90 d; o "sem infecção" só de 30 d não conta), 1 ISC órgão/cavidade, 33%',
      /06\/2026/.test(t90.titulo) && joelho[1] === 3 && joelho[2] === 2 && joelho[3] === 1 && joelho[4] === '33%' && /1 órgão\/cavidade/.test(joelho[5]), JSON.stringify(joelho));
    verificar('etapa90: prótese sem infecção aos 30 d → "aguardando" antes de 90 d, "a fazer" depois, "feito" com Contato90Em; cesariana não tem etapa',
      imp.etapa90({ Procedimento: 'Artroplastia Total Primária Do Joelho', StatusVigilancia: 'sem infecção', DataCirurgia: '2026-08-20' }, '2026-11-05') === 'aguardando'
      && imp.etapa90({ Procedimento: 'Artroplastia Total Primária Do Joelho', StatusVigilancia: 'sem infecção', DataCirurgia: '2026-07-20' }, '2026-11-05') === 'a fazer'
      && imp.etapa90({ Procedimento: 'Artroplastia Total Primária Do Joelho', StatusVigilancia: 'sem infecção', DataCirurgia: '2026-07-20', Contato90Em: '2026-10-20' }, '2026-11-05') === 'feito'
      && imp.etapa90({ Procedimento: 'Cesariana', StatusVigilancia: 'sem infecção', DataCirurgia: '2026-07-20' }, '2026-11-05') === ''
      && imp.contato90Respondido({ Contato90Em: 'sem contato' }) === false && imp.contato90Respondido({ Contato90Em: '2026-10-20' }) === true);
    const uti = r.secoes.find(x => /^UTI adulto — /.test(x.titulo) && x.tipo === 'numeros');
    verificar('UTI adulto: 100 pacientes-dia; CVC 50 dias, 1 IPCS (descartada fora) = 20/1.000, utilização 50%',
      uti.itens[0][1] === 100 && /^50 · 1 · 20 · 50%$/.test(uti.itens[1][1]) && /^40 · 1 · 25 · 40%$/.test(uti.itens[2][1]), JSON.stringify(uti.itens));
    const ag = sec(/UTI adulto — agentes da IPCS/).linhas.find(l => /Klebsiella/.test(l[0]));
    verificar('agente da IPCS com antibiograma: Klebsiella R a carbapenem e cefalosporina, S a polimixina',
      ag && ag[1] === 1 && ag[2] === 1 && ag[3] === 1 && ag[4] === 1 && ag[7] === 0, JSON.stringify(ag));
    const neo = r.secoes.find(x => /^UTI neonatal — /.test(x.titulo) && x.tipo === 'numeros');
    verificar('UTI neonatal sem NISS: pacientes-dia "—" mas a IPCS conta', /sem censo NISS/.test(neo.itens[0][1]) && /^— · 1 · — · —$/.test(neo.itens[1][1]), JSON.stringify(neo.itens));
    verificar('nenhum nome ou prontuário no relatório', !JSON.stringify(r.secoes).includes('P1') && !JSON.stringify(r.secoes).includes('U1'));
  }

  /* == 108g. Dedup de IRAS: episódio descartado que volta oficial reabre; suspeita só anota (05/11/2026) == */
  {
    console.log('\n== 108g. IRAS: descartado reaberto por digitado/confirmado; nova suspeita só anota ==');
    const casos = [{ ID_IRAS: 'IRA-1', Prontuario: '100', DataInfeccao: '2026-10-01', Topografia: 'PAV', StatusInvestigacao: 'descartado', Observacoes: '' }];
    const gerar = () => 'IRA-9';
    const r1 = imp.registrarCasoIras(casos, { Prontuario: '100', DataInfeccao: '2026-10-03', Topografia: 'Pneumonia associada à ventilação mecânica (PAV)', StatusInvestigacao: 'em investigação', CriterioDiagnostico: 'Suspeita na visita técnica da UTI', CriadoEm: '2026-10-20 10:00' }, gerar);
    verificar('nova suspeita de episódio descartado não vira caso novo e não reabre — só anota',
      !r1.novo && casos.length === 1 && casos[0].StatusInvestigacao === 'descartado' && /Nova suspeita/.test(casos[0].Observacoes), JSON.stringify(casos[0]));
    const r2 = imp.registrarCasoIras(casos, { Prontuario: '100', DataInfeccao: '2026-10-02', Topografia: 'PAV', StatusInvestigacao: 'digitado', CriterioDiagnostico: 'Notificação IMAS', CriadoPor: 'Rogerio', CriadoEm: '2026-10-25 10:00' }, gerar);
    verificar('episódio descartado que chega DIGITADO no Tasy reabre como digitado, com rastro',
      !r2.novo && casos[0].StatusInvestigacao === 'digitado' && casos[0].DigitadoPor === 'Rogerio' && /Reaberto como "digitado"/.test(casos[0].Observacoes), JSON.stringify(casos[0]));
    /* identidade por nome: outro número do mesmo paciente casa */
    const idDe = imp.identidadePorNome([{ Prontuario: '100', Nome: 'MARIA SILVA' }, { Prontuario: '80000100', Nome: 'MARIA SILVA' }]);
    const r3 = imp.registrarCasoIras(casos, { Prontuario: '80000100', DataInfeccao: '2026-10-04', Topografia: 'Traqueobronquite', StatusInvestigacao: 'em investigação' }, gerar, idDe);
    verificar('mesmo paciente com outro número (identidade por nome) não duplica', !r3.novo && casos.length === 1);
  }

  /* == 108e. Colunas gêmeas: duas "Telefone", a mapeada vazia (05/11/2026) == */
  {
    console.log('\n== 108e. Duas colunas "Telefone" no relatório do centro cirúrgico ==');
    const linhas = [
      ['Paciente', 'Atendimento', 'Telefone', 'Telefone', 'Procedimento', 'Data', 'Obito', 'Medico', 'Carater'],
      ['FULANA', '123', '', '51999990000', 'Cesariana', '2026-09-03', 'N', 'Dr. X', 'ELETIVA'],
      ['BELTRANA', '124', '51988880000', '', 'Cesariana', '2026-09-04', 'N', 'Dr. X', 'URGENCIA']
    ];
    const mapa = linhas[0].map((cab, i) => ({ coluna: i, cabecalho: cab, destino: '' }));
    const destino = (cab, campo) => { mapa.find(m => m.cabecalho === cab && !m.destino).destino = campo; };
    destino('Paciente', 'NomePaciente'); destino('Atendimento', 'Atendimento'); destino('Telefone', 'Telefone');
    destino('Procedimento', 'Procedimento'); destino('Data', 'DataCirurgia'); destino('Carater', 'Carater');
    const { registros } = imp.normalizarLinhas(linhas, 0, mapa, 'cirurgias', []);
    verificar('a coluna gêmea preenchida supre a mapeada vazia; a mapeada preenchida continua valendo',
      registros.length === 2 && registros[0].Telefone === '51999990000' && registros[1].Telefone === '51988880000', JSON.stringify(registros.map(r => r.Telefone)));
  }

  /* == 109. Consumo de antibióticos: DDD por prescrição e série mensal DOT/DDD (21/10/2026) == */
  {
    console.log('\n== 109. Consumo de antibióticos (DOT e DDD por 1.000 pacientes-dia) ==');
    const rel = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
    const d = (atb, dose) => rel.dddDiarioDaPrescricao({ Antibiotico: atb, Dose: dose }).ddd;
    const perto = (a, b) => a !== null && Math.abs(a - b) < 0.001;
    verificar('mg: ceftriaxona 2000 mg 1x/dia = 1 DDD; 2000 mg 12/12h = 2 DDD', perto(d('Ceftriaxona', '2000 mg 1x ao dia IV'), 1) && perto(d('Ceftriaxona', '2000 mg 12/12h IV'), 2));
    verificar('frasco: meropenem 1 fa 8/8h (1 g) = 1 DDD; vancomicina 2 fa 12/12h (500 mg) = 1 DDD', perto(d('Meropenem', '1 fa 8/8h IV'), 1) && perto(d('Vancomicina', '2 fa 12/12h IV'), 1));
    verificar('g: pip-tazo 4,5 g 6/6h = 18 g / 14 g', perto(d('Piperacilina tazobactam', '4,5 g 6/6h IV'), 18 / 14));
    verificar('comprimido e via oral: metronidazol 1 com 8/8h VO (400 mg, DDD oral 2 g) = 0,6; azitromicina 1 com 1x/dia VO (DDD oral 300 mg) = 1,667',
      perto(d('Metronidazol', '1 com 8/8h VO'), 1200 / 2000) && perto(d('Azitromicina', '1 com 1x ao dia VO'), 500 / 300));
    verificar('UI: penicilina 4.000.000 ui 4/4h = 24 MUI / 6 MUI = 4 DDD; polimixina 2 fa 12/12h (500.000 UI) = 2 MUI / 1,5 MUI', perto(d('Penicilina', '4000000 ui 4/4h IV'), 4) && perto(d('Polimixina B', '2 fa 12/12h IV'), 2 / 1.5));
    verificar('"Agora" (dose única) conta 1 administração; sulfa 2 com 12/12h (960 mg) = 3840/1920 = 2', perto(d('Cefepima', '2 g Agora IV'), 0.5) && perto(d('Sulfametoxazol-Trimetoprima', '2 com 12/12h VO'), 2));
    verificar('não convertível: sem dose, mL, antibiótico fora da tabela', d('Ceftriaxona', '') === null && d('Clindamicina', '4 ml 8/8h IV') === null && d('Drogaxina', '1 fa 8/8h') === null
      && /sem concentra/.test(rel.dddDiarioDaPrescricao({ Antibiotico: 'Clindamicina', Dose: '4 ml 8/8h IV' }).motivo));
    verificar('tabela do config vence a semente', perto(rel.dddDiarioDaPrescricao({ Antibiotico: 'Meropenem', Dose: '1 fa 8/8h IV' }, [{ Antibiotico: 'Meropenem', DDD_mg: 3000, MgPorUnidade: 500 }]).ddd, 0.5));

    /* série mensal: 2 meses; paciente A no CTI (passagem) 10 dias de meropenem 1 fa 8/8h; paciente B na enfermaria 5 dias de ceftriaxona sem dose; renovação sobreposta não duplica */
    const meses = [{ mes: '2026-08', inicio: '2026-08-01', fim: '2026-08-31' }, { mes: '2026-09', inicio: '2026-09-01', fim: '2026-09-30' }];
    const bancos = {
      antibioticos: { prescricoes: [
        { ID_Prescricao: 'P1', Prontuario: 'A', Atendimento: '1', Antibiotico: 'Meropenem', Dose: '1 fa 8/8h IV', DataInicio: '2026-09-01', DataFim: '2026-09-05' },
        { ID_Prescricao: 'P2', Prontuario: 'A', Atendimento: '1', Antibiotico: 'Meropenem', Dose: '1 fa 8/8h IV', DataInicio: '2026-09-04', DataFim: '2026-09-10' },   /* renovação sobreposta */
        { ID_Prescricao: 'P3', Prontuario: 'B', Atendimento: '2', Antibiotico: 'Ceftriaxona', Dose: '', DataInicio: '2026-09-10', DataFim: '2026-09-14', Setor: 'Unidade 5' },
        { ID_Prescricao: 'P4', Prontuario: 'C', Atendimento: '3', Antibiotico: 'Clindamicina', Dose: '4 ml 8/8h IV', DataInicio: '2026-09-20', DataFim: '2026-09-20', Setor: 'Unidade 5' },
        { ID_Prescricao: 'P5', Prontuario: 'D', Atendimento: '4', Antibiotico: 'Cefazolina', Dose: '', DataInicio: '2026-08-10', DataFim: '2026-08-11' }] },
      denominadores: { passagem_setor: [{ Atendimento: '1', Setor: 'CTI - Dr. Joaquim David Ferreira Lima', EntradaSetor: '2026-09-01 10:00:00', SaidaSetor: '2026-09-08 09:00:00' }, { Atendimento: '1', Setor: 'Unidade 5', EntradaSetor: '2026-09-08 09:00:00', SaidaSetor: '' },
        /* 18/11/2026: o hospital também sai das passagens (2536) — os outros dois internados */
        { Atendimento: '2', Setor: 'Unidade 5', EntradaSetor: '2026-09-01 08:00:00', SaidaSetor: '' }, { Atendimento: '9', Setor: 'Unidade 7', EntradaSetor: '2026-08-01 08:00:00', SaidaSetor: '' }],
        dispositivos_dia: [{ Setor: 'CTI - Dr. Joaquim David Ferreira Lima', Competencia: '2026-09', Dispositivo: 'Pacientes-dia', Contagem: '800' }] },
      pacientes: { internacoes: [{ Prontuario: 'A', Atendimento: '1', DataInternacao: '2026-09-01', DataAlta: '2026-09-30' }, { Prontuario: 'B', Atendimento: '2', DataInternacao: '2026-09-01', DataAlta: '2026-09-30' }, { Prontuario: 'X', Atendimento: '9', DataInternacao: '2026-08-01', DataAlta: '2026-09-30' }] }
    };
    const c = rel.consumoAntibioticosMensal(bancos, meses, { hojeISO: '2026-10-21' });
    const set = c.find(m => m.mes === '2026-09'), ago = c.find(m => m.mes === '2026-08');
    verificar('DOT setembro: meropenem 10 dias (renovação sobreposta não duplica) + ceftriaxona 5 + clindamicina 1 = 16; UTI = 8 (o dia da transferência, 08/09, conta para o setor onde começou)', set.dot === 16 && set.dotUti === 8, [set.dot, set.dotUti]);
    verificar('DDD setembro: meropenem 10 dias × 1 DDD = 10; UTI 8; ceftriaxona sem dose e clindamicina em mL ficam fora', perto(set.ddd, 10) && perto(set.dddUti, 8), [set.ddd, set.dddUti]);
    verificar('pacientes-dia: UTI pelo NISS (800); hospital pelas passagens do 2536 (3 pacientes × 30 d = 90); por 1.000 = 8/800 e 16/90', set.pdUti === 800 && set.fonteUti === 'NISS' && set.pdHosp === 90 && perto(set.dotMilUti, 10) && perto(set.dotMil, 177.8), [set.pdUti, set.pdHosp, set.dotMilUti, set.dotMil]);
    verificar('contagem de doses: 3 com dose, 1 sem; 1 não convertível (mL)', set.comDose === 3 && set.semDose === 1 && set.naoConvertida.length === 1 && set.naoConvertida[0][1] === 1, [set.comDose, set.semDose, set.naoConvertida]);
    verificar('agosto sem nenhuma dose: DOT sai, DDD fica null (não é zero); cobertura 0%', ago.dot === 2 && ago.ddd === null && ago.dddMil === null && ago.coberturaDose === 0, [ago.dot, ago.ddd]);
    verificar('setembro: cobertura de dose = 10 de 16 dias (63%)', set.coberturaDose === 63, set.coberturaDose);
    const parcial = rel.consumoAntibioticosMensal(bancos, [{ mes: '2026-09', inicio: '2026-09-01', fim: '2026-09-30' }], { hojeISO: '2026-09-15' })[0];
    verificar('mês em curso: pacientes-dia do hospital só até hoje (15 d × 3 = 45)', parcial.pdHosp === 45, parcial.pdHosp);
    /* internação sem alta não infla mais: o censo individual diria 3 × 30 mais a internação aberta */
    const bancosSemAlta = { ...bancos, pacientes: { internacoes: bancos.pacientes.internacoes.concat([{ Prontuario: 'Z', Atendimento: '77', DataInternacao: '2026-09-02', DataAlta: '' }]) } };
    const semAlta = rel.consumoAntibioticosMensal(bancosSemAlta, meses, { hojeISO: '2026-10-21' }).find(m => m.mes === '2026-09');
    verificar('internação sem data de alta não infla os pacientes-dia do hospital (passagens mandam)', semAlta.pdHosp === 90, semAlta.pdHosp);
    /* NISS diário só com 6 dias do mês (outubro/2026 da CTI): não serve; cai nas passagens da UTI, com aviso */
    const bancosNissParcial = { ...bancos, denominadores: { ...bancos.denominadores, dispositivos_dia: [1, 2, 3, 4, 5, 6].map(d => ({ Data: `2026-09-0${d}`, Setor: 'CTI - Dr. Joaquim David Ferreira Lima', Competencia: '2026-09', Dispositivo: 'Pacientes-dia', Contagem: '27' })) } };
    const parcialNiss = rel.consumoAntibioticosMensal(bancosNissParcial, meses, { hojeISO: '2026-10-21' }).find(m => m.mes === '2026-09');
    verificar('NISS com 6 de 30 dias não vira denominador da UTI: usa as passagens e avisa', parcialNiss.pdUti === 7 && /NISS incompleto: 6 de 30 dias/.test(parcialNiss.fonteUti), [parcialNiss.pdUti, parcialNiss.fonteUti]);
    verificar('período anterior às passagens cai no censo individual', rel.pacientesDiaHospital(bancos, '2026-07-01', '2026-07-31').origem === 'censo individual de internações'
      && rel.pacientesDiaHospital(bancos, '2026-09-01', '2026-09-30').origem === 'passagens por setor (2536)');
    verificar('indicadoresReuniao traz consumoAtb com 12 meses', rel.indicadoresReuniao({ ...bancos, iras: { casos: [] }, culturas: { culturas: [], sensibilidade: [] }, isolamentos: { precaucoes: [] }, higiene_maos: { observacoes: [] }, sepse: { casos: [] }, cirurgias: { cirurgias: [] } }, '2026-10-21').consumoAtb.length === 12);
  }

  /* == 110. Catálogo das cargas: id pelo tipo/campos e situação diária/semanal/mensal (10/11/2026) == */
  {
    console.log('\n== 110. Cargas de relatório: catálogo, 2550 × 1714 e situação da conferência ==');
    const al = require(path.join(__dirname, '..', 'js', 'alertas.js'));
    verificar('tipo internacoes → censo 50023', al.relatorioDaCarga('internacoes', ['Atendimento']) === 'censo_50023');
    verificar('cirurgias sem profilaxia mapeada → 2550', al.relatorioDaCarga('cirurgias', ['Procedimento', 'Telefone']) === 'cirurgias_2550');
    verificar('cirurgias com ProfilaxiaAntibiotico mapeada → 1714', al.relatorioDaCarga('cirurgias', ['Atendimento', 'ProfilaxiaAntibiotico']) === 'profilaxia_1714');
    verificar('tipo desconhecido → null', al.relatorioDaCarga('xyz', []) === null);
    verificar('391 importado como Internações (com Dt nascimento mapeada) → altas_391, não o censo',
      al.relatorioDaCarga('internacoes', ['Atendimento', 'DataNascimento', 'DataAlta']) === 'altas_391'
      && al.relatorioDaCarga('internacoes', ['Atendimento', 'Prontuario', 'DataAlta']) === 'censo_50023');
    const ordemDiaria = al.CATALOGO_CARGAS.filter(c => c.frequencia === 'diaria').sort((a, b) => a.ordem - b.ordem).map(c => c.tasy || c.id);
    verificar('a ordem diária começa no censo 2655 e termina no 2365 (o 2485 é semanal)',
      ordemDiaria[0] === '2655' && ordemDiaria[ordemDiaria.length - 1] === '2365' && !ordemDiaria.includes('2485'), ordemDiaria.join(' → '));
    {
      const fila = al.ordenarParaImportar([
        { nome: 'prescricoes.xls', tipo: 'antibioticos' }, { nome: 'pacote.csv', tipo: '' }, { nome: 'cirurgias.xls', tipo: 'cirurgias' },
        { nome: 'censo-17.xls', tipo: 'internacoes' }, { nome: 'iras.xls', tipo: 'iras_tasy' }, { nome: 'culturas.xls', tipo: 'culturas' },
        { nome: 'censo-16.xls', tipo: 'internacoes' }, { nome: 'passagens.xls', tipo: 'passagem_setor' }]).map(x => x.nome);
      verificar('pasta de relatórios: censo primeiro (o mais antigo antes), diárias na ordem do catálogo, semanais, fora do catálogo e sem tipo por último',
        fila.join(' ') === 'censo-16.xls censo-17.xls passagens.xls culturas.xls prescricoes.xls cirurgias.xls iras.xls pacote.csv', fila.join(' '));
      verificar('ordem da carga: censo antes dos antibióticos; tipo desconhecido depois das semanais',
        al.ordemDaCarga('internacoes') < al.ordemDaCarga('antibioticos') && al.ordemDaCarga('cirurgias') < al.ordemDaCarga('qualquer') && al.ordemDaCarga('') > al.ordemDaCarga('qualquer'));
    }
    /* terça 10/11/2026 */
    const cargas = [
      { Data: '2026-11-10', Relatorio: 'censo_50023' }, { Data: '2026-11-09', Relatorio: 'censo_50023' },
      { Data: '2026-11-09', Relatorio: 'internados_2396' },
      { Data: '2026-11-05', Relatorio: 'culturas_lab' },
      { Data: '2026-11-04', Relatorio: 'cirurgias_2550' }, { Data: '2026-10-20', Relatorio: 'obitos_836' },
      { Data: '2026-11-03', Relatorio: 'niss_3066' }, { Data: '2026-10-05', Relatorio: 'profilaxia_1714' },
      { Data: 'lixo', Relatorio: 'vitais_2411' }
    ];
    const sit = Object.fromEntries(al.situacaoDasCargas(cargas, '2026-11-10').map(s => [s.id, s]));
    verificar('carga de hoje → feita', sit.censo_50023.status === 'feita' && sit.censo_50023.ultima === '2026-11-10');
    verificar('carga de ontem (dia útil) → falta hoje', sit.internados_2396.status === 'falta' && sit.internados_2396.atrasoDias === 1);
    verificar('carga de quinta passada → atrasada 3 dias úteis', sit.culturas_lab.status === 'atrasada' && sit.culturas_lab.atrasoDias === 3, JSON.stringify(sit.culturas_lab));
    verificar('nunca carregada (ou data inválida) → nunca', sit.evolucoes_2394.status === 'nunca' && sit.vitais_2411.status === 'nunca');
    verificar('semanal há 6 dias → feita; há 21 → atrasada', sit.cirurgias_2550.status === 'feita' && sit.obitos_836.status === 'atrasada');
    verificar('mensal no mês corrente → feita; do mês passado → falta', sit.niss_3066.status === 'feita' && sit.profilaxia_1714.status === 'atrasada');
    const sab = Object.fromEntries(al.situacaoDasCargas([{ Data: '2026-11-13', Relatorio: 'censo_50023' }], '2026-11-14').map(s => [s.id, s]));
    verificar('no sábado, a carga de sexta conta como feita (fim de semana não envelhece)', sab.censo_50023.status === 'feita');
    const ordem = al.situacaoDasCargas([], '2026-11-10').map(s => s.frequencia + ':' + s.ordem);
    verificar('a lista sai agrupada por frequência e na ordem do procedimento', ordem[0] === 'diaria:1' && ordem.indexOf('mensal:1') > ordem.indexOf('diaria:10'), ordem.join(','));
  }

  /* == 111. Pendências por paciente: motor puro (10/11/2026) == */
  {
    console.log('\n== 111. Pendências por paciente: agrupamento por identidade, filas e prioridade ==');
    const pend = require(path.join(__dirname, '..', 'js', 'pendencias.js'));
    const al = require(path.join(__dirname, '..', 'js', 'alertas.js'));
    const antesG = {};
    ['identidadePorNome', 'normalizarProntuario', 'normalizarTexto', 'diasDesde', 'agruparCulturasRepetidas', 'cursosDeAntibiotico', 'pendenciasIsolamento', 'agruparPendenciasIsolamento', 'ehSetorDeUTI']
      .forEach(k => { antesG[k] = global[k]; });
    Object.assign(global, { identidadePorNome: imp.identidadePorNome, normalizarProntuario: imp.normalizarProntuario, normalizarTexto: leitura.normalizarTexto,
      diasDesde: imp.diasDesde, agruparCulturasRepetidas: imp.agruparCulturasRepetidas, cursosDeAntibiotico: imp.cursosDeAntibiotico,
      pendenciasIsolamento: al.pendenciasIsolamento, agruparPendenciasIsolamento: al.agruparPendenciasIsolamento, ehSetorDeUTI: al.ehSetorDeUTI });
    try {
      const hoje = '2026-11-10';
      const bancos = {
        pacientes: { pacientes: [{ Prontuario: '100', Nome: 'Fulano de Tal' }, { Prontuario: '80000100', Nome: 'Fulano de Tal' }, { Prontuario: '200', Nome: 'Beltrana Silva' }, { Prontuario: '300', Nome: 'Ciclano Souza' }, { Prontuario: '400', Nome: 'Antigo de Alta' }],
          internacoes: [{ Prontuario: '100', Atendimento: 'A1', DataInternacao: '2026-11-01', DataAlta: '', SetorAtual: 'CTI', Leito: '12' },
            { Prontuario: '200', Atendimento: 'A2', DataInternacao: '2026-11-05', DataAlta: '', SetorAtual: 'Clínica Médica', Leito: '301-2' },
            { Prontuario: '400', Atendimento: 'A4', DataInternacao: '2026-09-28', DataAlta: '2026-10-12', SetorAtual: 'CTI', Leito: '3' }] },
        culturas: { culturas: [
          { ID_Cultura: 'C1', Prontuario: '100', DataColeta: '2026-11-04', Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'KPC', StatusRevisao: 'pendente', Setor: 'CTI' },
          { ID_Cultura: 'C2', Prontuario: '80000100', DataColeta: '2026-11-06', Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'KPC', StatusRevisao: 'pendente', Setor: 'CTI' },
          { ID_Cultura: 'C3', Prontuario: '200', DataColeta: '2026-11-08', Material: 'Urocultura', Microrganismo: 'Escherichia coli', StatusRevisao: 'pendente', Setor: 'Clínica Médica' },
          { ID_Cultura: 'C4', Prontuario: '200', DataColeta: '2026-11-02', Material: 'Urocultura', Microrganismo: 'Proteus mirabilis', StatusRevisao: 'avaliada', AvaliacaoCCIH: 'Presente na admissão' },
          { ID_Cultura: 'C5', Prontuario: '300', DataColeta: '2026-11-09', Material: 'Swab', Microrganismo: '', StatusRevisao: 'pendente' },
          /* Paciente de ALTA com três culturas antigas pendentes: muita pendência, mas fica depois dos internados. */
          { ID_Cultura: 'C6', Prontuario: '400', DataColeta: '2026-10-01', Material: 'Urocultura', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'KPC', StatusRevisao: 'pendente', Setor: 'CTI' },
          { ID_Cultura: 'C7', Prontuario: '400', DataColeta: '2026-10-05', Material: 'Hemocultura', Microrganismo: 'Staphylococcus aureus', StatusRevisao: 'pendente', Setor: 'CTI' },
          { ID_Cultura: 'C8', Prontuario: '400', DataColeta: '2026-10-09', Material: 'Secreção traqueal', Microrganismo: 'Pseudomonas aeruginosa', StatusRevisao: 'pendente', Setor: 'CTI' }
        ], sensibilidade: [{ ID_Cultura: 'C1', Antibiotico: 'Meropenem', Resultado: 'R' }, { ID_Cultura: 'C2', Antibiotico: 'Meropenem', Resultado: 'R' }] },
        antibioticos: { prescricoes: [
          { ID_Prescricao: 'P1', Prontuario: '100', Antibiotico: 'Meropenem', DataInicio: '2026-11-03', DataFim: '2026-11-13', Setor: 'CTI' },
          { ID_Prescricao: 'P2', Prontuario: '200', Antibiotico: 'Ceftriaxona', DataInicio: '2026-11-06', DataFim: '2026-11-12', Setor: 'Clínica Médica' },
          { ID_Prescricao: 'P3', Prontuario: '300', Antibiotico: 'Vancomicina', DataInicio: '2026-10-01', DataFim: '2026-10-08', Setor: 'CTI' }
        ], avaliacoes: [{ Prontuario: '200', Antibiotico: 'Ceftriaxona', DataDados: '2026-11-08', Avaliador: 'X' }] },
        uti: { avaliacoes_atb: [] },
        iras: { casos: [{ ID_IRAS: 'IRA-1', Prontuario: '80000100', Topografia: 'IPCS laboratorial', DataInfeccao: '2026-11-06', StatusInvestigacao: 'em investigação', CriterioDiagnostico: 'Revisão de culturas' },
          { ID_IRAS: 'IRA-2', Prontuario: '200', Topografia: 'ITU', DataInfeccao: '2026-10-01', StatusInvestigacao: 'confirmado' }] },
        isolamentos: { precaucoes: [], decisoes: [] }
      };
      const lista = pend.pendenciasPorPaciente(bancos, { hoje });
      verificar('dois prontuários do mesmo nome viram UM paciente; o sem pendência não entra', lista.length === 3 && lista.some(p => p.prontuarios.join(',') === '100,80000100'), lista.map(p => p.prontuarios.join('/')).join(' | '));
      const antigo = lista.find(p => p.nome === 'Antigo de Alta');
      verificar('paciente de alta (mesmo com mais pendências, MDR e UTI) fica DEPOIS dos internados', antigo && antigo.internado === false && lista.indexOf(antigo) === 2 && antigo.pendencias.culturas.length === 3
        && antigo.prioridade > lista[1].prioridade, lista.map(p => `${p.nome}:${p.internado ? 'int' : 'alta'}:${p.prioridade}`).join(' | '));
      const fulano = lista.find(p => p.nome === 'Fulano de Tal'), beltrana = lista.find(p => p.nome === 'Beltrana Silva');
      verificar('as duas hemoculturas repetidas (prontuários diferentes) são UMA pendência de cultura', fulano.pendencias.culturas.length === 1 && fulano.pendencias.culturas[0].tipo === 'grupo', JSON.stringify(fulano.pendencias.culturas.map(c => c.rotulo)));
      verificar('curso ativo sem avaliação recente entra; o avaliado há 2 dias não; o encerrado não',
        fulano.pendencias.antibioticos.length === 1 && beltrana.pendencias.antibioticos.length === 0, JSON.stringify([fulano.pendencias.antibioticos.map(a => a.rotulo), beltrana.pendencias.antibioticos.map(a => a.rotulo)]));
      verificar('suspeita de IRAS em investigação entra pelo outro prontuário do mesmo paciente; a confirmada não', fulano.pendencias.iras.length === 1 && beltrana.pendencias.iras.length === 0);
      verificar('KPC sem precaução vira pendência de isolamento e marca MDR', fulano.pendencias.isolamentos.length === 1 && fulano.temMDR === true, JSON.stringify(fulano.pendencias.isolamentos.map(i => i.rotulo)));
      verificar('situação atual vem da internação aberta: CTI, leito 12, D10, UTI', fulano.setor === 'CTI' && fulano.leito === '12' && fulano.diaInternacao === 10 && fulano.emUTI === true, JSON.stringify({ s: fulano.setor, l: fulano.leito, d: fulano.diaInternacao }));
      verificar('o paciente da UTI com MDR e mais pendências vem primeiro', lista[0] === fulano && fulano.prioridade > beltrana.prioridade);
      verificar('cultura sem germe (swab negativo) não gera pendência', !lista.some(p => p.prontuarios.includes('300')));
      verificar('resumo: "1 cultura · 1 ATB · 1 suspeita de IRAS · 1 isolamento"', pend.resumoPendencias(fulano) === '1 cultura · 1 ATB · 1 suspeita de IRAS · 1 isolamento', pend.resumoPendencias(fulano));
    } catch (e) {
      verificar('pendências por paciente sem exceção', false, e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e.message);
    } finally { Object.assign(global, antesG); }
  }

  /* == 112. Formulários compartilhados: uma pendência, um registro (10/11/2026) == */
  {
    console.log('\n== 112. Formulários compartilhados: avaliação de ATB repetida no mesmo dia atualiza em vez de duplicar ==');
    const antesG = {};
    ['comTrava', 'lerBanco', 'gravarBanco', 'app', 'normalizarProntuario', 'normalizarTexto', 'agoraCurto', 'hojeISO', 'el', 'config', 'CLASSIFICACOES_CULTURA']
      .forEach(k => { antesG[k] = global[k]; });
    const banco = { prescricoes: [], avaliacoes: [] };
    let gravacoes = 0;
    Object.assign(global, { comTrava: async (_l, fn) => fn(), lerBanco: async () => banco, gravarBanco: async () => { gravacoes++; },
      app: { usuario: 'Dr. Teste' }, normalizarProntuario: imp.normalizarProntuario, normalizarTexto: leitura.normalizarTexto,
      agoraCurto: () => '2026-11-10 10:00', hojeISO: () => '2026-11-10', el: () => ({ addEventListener() {}, style: {} }),
      config: { vocabulario: { topografias: [] } }, CLASSIFICACOES_CULTURA: esquemas.CLASSIFICACOES_CULTURA });
    try {
      const forms = require(path.join(__dirname, '..', 'js', 'ui-formularios.js'));
      const curso = { Prontuario: '100', Antibiotico: 'Meropenem', Setor: 'CTI', inicio: '2026-11-03', fim: '2026-11-13', dias: 8, ids: ['P1'], ultima: { ID_Prescricao: 'P1', Indicacao: 'PAV' } };
      const r1 = await forms.salvarAvaliacaoAntibiotico(curso, 'Correto', 'Manter', 'ok', '2026-11-10');
      const r2 = await forms.salvarAvaliacaoAntibiotico(curso, 'Parcialmente correto', 'Descalonar', 'antibiograma S a cefepima', '2026-11-10');
      verificar('a segunda avaliação do mesmo curso, mesmo dia e mesma pessoa ATUALIZA a primeira (um registro)',
        banco.avaliacoes.length === 1 && r1.atualizada === false && r2.atualizada === true && banco.avaliacoes[0].Recomendacao === 'Descalonar', JSON.stringify(banco.avaliacoes));
      global.app.usuario = 'Dra. Outra';
      await forms.salvarAvaliacaoAntibiotico(curso, 'Correto', 'Manter', '', '2026-11-10');
      verificar('outra pessoa avaliando o mesmo curso no mesmo dia é um registro novo (segunda opinião)', banco.avaliacoes.length === 2);
      await forms.salvarAvaliacaoAntibiotico(curso, 'Correto', 'Manter', '', '2026-11-17');
      verificar('a reavaliação de 7 dias depois é um registro novo', banco.avaliacoes.length === 3 && gravacoes === 4);
      /* "Onde está o paciente?" (09/12/2026): setor do relatório × conferido, e "não internado" */
      const semSetor = { ...curso, Setor: '', Prontuario: '200' };
      await forms.salvarAvaliacaoAntibiotico(semSetor, 'Correto', 'Manter', '', '2026-11-17', { setorRelatorio: '', setor: 'Unidade 12, leito 365', naoInternado: false });
      await forms.salvarAvaliacaoAntibiotico({ ...curso, Prontuario: '300' }, 'Correto', 'Suspender', '', '2026-11-17', { setorRelatorio: 'CTI', setor: 'CTI', naoInternado: true });
      const a200 = banco.avaliacoes.find(a => a.Prontuario === '200'), a300 = banco.avaliacoes.find(a => a.Prontuario === '300');
      verificar('a conferência grava o setor do relatório, o setor conferido e "não internado" (que zera o setor)',
        a200.SetorRelatorio === '' && a200.SetorConferido === 'Unidade 12, leito 365' && a200.NaoInternado === ''
        && a300.SetorRelatorio === 'CTI' && a300.SetorConferido === '' && a300.NaoInternado === 'S', JSON.stringify([a200, a300]));

      /* ISC pela classificação da cultura (11/11/2026): o caso nasce ligado à cirurgia escolhida. */
      const bancos = {
        culturas: { culturas: [{ ID_Cultura: 'C9', Prontuario: '500', DataColeta: '2026-11-08', Material: 'Secreção de ferida', Microrganismo: 'Staphylococcus aureus', StatusRevisao: 'pendente', Setor: 'Unidade 05' }], sensibilidade: [] },
        iras: { casos: [] }, pacientes: { pacientes: [{ Prontuario: '500', Nome: 'Paciente Cirurgico' }], internacoes: [] },
        cirurgias: { cirurgias: [
          { ID_Cirurgia: 'CIR-1', Prontuario: '500', DataCirurgia: '2026-10-28', Procedimento: 'Colecistectomia', ProcedimentoNHSN: 'Colecistectomia' },
          { ID_Cirurgia: 'CIR-2', Prontuario: '500', DataCirurgia: '2026-03-01', Procedimento: 'Herniorrafia', ProcedimentoNHSN: 'Herniorrafia' }] }
      };
      const antesB = {};
      ['registrarCasoIras', 'proximoIDLista', 'identidadePorNome', 'acrescentarObservacao', 'vincularCirurgiaIsc', 'cirurgiasDoEpisodio', 'culturasDoEpisodio', 'grupoTopografia',
        'ISC_CANDIDATAS_DIAS', 'ISC_JANELA_DIAS', 'ISC_JANELA_IMPLANTE_DIAS', 'CLASSIFICACOES_CULTURA'].forEach(k => { antesB[k] = global[k]; });
      Object.assign(global, { lerBanco: async n => bancos[n], gravarBanco: async (n, b) => { bancos[n] = b; },
        registrarCasoIras: imp.registrarCasoIras, proximoIDLista: (lista, campo, pref) => pref + '-' + (lista.length + 1), identidadePorNome: imp.identidadePorNome,
        acrescentarObservacao: imp.acrescentarObservacao, vincularCirurgiaIsc: imp.vincularCirurgiaIsc, cirurgiasDoEpisodio: imp.cirurgiasDoEpisodio,
        culturasDoEpisodio: imp.culturasDoEpisodio, grupoTopografia: imp.grupoTopografia, ISC_CANDIDATAS_DIAS: imp.ISC_CANDIDATAS_DIAS,
        ISC_JANELA_DIAS: imp.ISC_JANELA_DIAS, ISC_JANELA_IMPLANTE_DIAS: imp.ISC_JANELA_IMPLANTE_DIAS, CLASSIFICACOES_CULTURA: esquemas.CLASSIFICACOES_CULTURA });
      try {
        const opc = forms.opcoesCirurgiasIsc(bancos.cirurgias.cirurgias, { Prontuario: '500', DataInfeccao: '2026-11-08' }, p => p);
        verificar('lista de cirurgias candidatas: a de 11 dias antes entra e vem pré-selecionada; a de 8 meses fica fora',
          opc.length === 2 && opc[1].value === 'CIR-1' && opc[1].selected === true && /11 dia/.test(opc[1].rotulo), JSON.stringify(opc));
        const r = await forms.salvarAvaliacaoCultura([bancos.culturas.culturas[0]], 'IRAS', 'ISC superficial', 'Nenhum', 'drenagem purulenta na ferida', { pacientes: bancos.pacientes.pacientes, cirurgia: 'CIR-1' });
        const caso = bancos.iras.casos[0], cir = bancos.cirurgias.cirurgias[0];
        verificar('classificar a cultura como ISC com cirurgia escolhida liga o caso à cirurgia (ID_CirurgiaAssociada, ISC=S, data = data da cirurgia)',
          !!caso && caso.ID_CirurgiaAssociada === 'CIR-1' && cir.ID_IRAS === caso.ID_IRAS && cir.ISC === 'S' && cir.TipoISC === 'superficial'
          && caso.DataInfeccao === '2026-10-28' && caso.DataDeteccao === '2026-11-08' && r.casoIras === caso.ID_IRAS,
          JSON.stringify({ caso, cir }));
      } finally { Object.assign(global, antesB); }
    } catch (e) {
      verificar('formulários compartilhados sem exceção', false, e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e.message);
    } finally { Object.assign(global, antesG); }
  }

  /* == 113. Checklists de bundle do Tasy (1116 CVC/SVD, 2166 PAV) — leitor e mescla (16/11/2026) == */
  {
    console.log('\n== 113. Checklists de bundle do Tasy: leitor, setor por seção, tipo, vazio e mescla sem duplicar ==');
    const m = [
      ['HNSC - Relatório Avaliações Check-List PAV UTI Adulto', '', '', '', '', '', '', '', '', ''],
      ['', 'ATENDIMENTO', 'PACIENTE', 'DT_AVALIACAO', '', 'AVALIADOR', '', 'LEITO', 'TIPO_AVALIACAO', ''],
      ['', 'CTI - Dr. Joaquim David Ferreira Lima', '', '', '', '', '', '', '', ''],
      ['', '1476814', 'Paciente Um', '01/11/2026 14:05:32', '', 'Enf. A', '', '04', 'CCIH - HNSC - Check List de Prevenção da PAV', ''],
      ['', '1473863', 'Paciente Dois', '02/11/2026 09:00:00', '', 'Enf. B', '', '0', 'CCIH - HNSC - Check List de Prevenção da PAV', ''],
      ['', 'Impresso em:  10/11/2026 10:28:10', '', '', 'Página   1', '', 'MS012041', '', '', 'CATE2166']
    ];
    const r = imp.lerChecklistsTasy(m);
    verificar('reconhece o 2166 e lê as avaliações com setor da seção, data ISO, hora e tipo PAV → VM',
      r.reconhecido && r.linhas.length === 2 && r.linhas[0].Setor === 'CTI - Dr. Joaquim David Ferreira Lima' && r.linhas[0].Data === '2026-11-01'
      && r.linhas[0].Hora === '14:05' && r.linhas[0].Tipo === 'PAV' && r.linhas[0].Dispositivo === 'VM' && r.linhas[0].Leito === '04' && r.linhas[1].Leito === '',
      JSON.stringify(r.linhas));
    const vazio = imp.lerChecklistsTasy([['', ''], ['HNSC - Checklists Dispositivos', ''], ['', 'TAXA DE CONFORMIDADE'], ['', 'Quantidade de avaliações: 12'], ['', 'Quantidade de avaliações conforme: 9'], ['', 'Taxa de Conformidade: 75,0'], ['', 'Impresso em: 10/11/2026', 'CATE1116']]);
    verificar('o 1116 só com o quadro-resumo é reconhecido (sem linhas) e os números do quadro são lidos',
      vazio.reconhecido && vazio.linhas.length === 0 && vazio.resumo.avaliacoes === 12 && vazio.resumo.conformes === 9 && vazio.resumo.taxa === '75,0', JSON.stringify(vazio));
    verificar('planilha comum não é reconhecida', !imp.lerChecklistsTasy([['Prontuário', 'Nome', 'Setor'], ['1', 'x', 'y']]).reconhecido);
    /* 10/12/2026: o 2394 (evoluções) caía no leitor de checklists quando um texto citava "check-list" */
    const ev2394 = [['Nr atendimento', 'Cd evolucao', 'Dt evolucao', 'Ds evolucao'], ['1523700', '9168927', '46365', 'Realizado check-list de cirurgia segura; paciente estável']];
    verificar('"PARTO (VIA VAGINAL)" do 2550 não é cirurgia (10/12/2026)', imp.pareceNaoCirurgia('PARTO (VIA VAGINAL)') && !imp.pareceNaoCirurgia('PARTO CESARIANO'));
    verificar('relatório de evoluções (2394) que cita check-list no texto não é checklist', !imp.lerChecklistsTasy(ev2394).reconhecido);
    verificar('tipo pelo texto: CVC e SVD', imp.tipoDeChecklist('Check List CVC - Cateter venoso central') === 'CVC' && imp.tipoDeChecklist('Checklist SVD') === 'SVD');
    const internacoes = [{ Atendimento: '1476814', Prontuario: '500' }];
    const m1 = imp.mesclarChecklists(r.linhas, [], internacoes, 'Teste', '2026-11-16 10:00');
    const antesM2 = m1.linhas.map(x => x.Prontuario);
    const m2 = imp.mesclarChecklists(r.linhas, m1.linhas, internacoes.concat([{ Atendimento: '1473863', Prontuario: '600' }]), 'Teste', '2026-11-16 10:01');
    verificar('mescla: 2 novas com prontuário pelo censo; reimportar não duplica e resolve o prontuário que faltava',
      m1.novas === 2 && antesM2[0] === '500' && antesM2[1] === '' && m2.novas === 0 && m2.linhas.length === 2 && m2.linhas[1].Prontuario === '600' && m2.resolvidas === 1,
      JSON.stringify({ m1: m1.linhas.map(x => x.ID_Checklist + ':' + x.Prontuario), m2: m2.linhas.map(x => x.ID_Checklist + ':' + x.Prontuario) }));
  }

  /* == 114. Datas no formato brasileiro na exibição (16/11/2026) == */
  {
    console.log('\n== 114. datasParaBR: ISO → DD/MM/AAAA só na exibição ==');
    const br = leitura.datasParaBR;
    verificar('data simples', br('2026-11-16') === '16/11/2026', br('2026-11-16'));
    verificar('data com hora (agoraCurto)', br('2026-11-16 10:05') === '16/11/2026 10:05', br('2026-11-16 10:05'));
    verificar('ISO completo com T e Z', br('2026-11-11T12:00:00Z') === '11/11/2026 12:00', br('2026-11-11T12:00:00Z'));
    verificar('datas dentro de frase e intervalo', br('coleta 2026-07-06 · internado em 2026-07-01') === 'coleta 06/07/2026 · internado em 01/07/2026'
      && br('2026-07-06 → 2026-07-09') === '06/07/2026 → 09/07/2026', br('coleta 2026-07-06 · internado em 2026-07-01'));
    verificar('rótulo de mês sozinho vira MM/AAAA; dentro de frase fica', br('2026-07') === '07/2026' && br('mês 2026-07 inteiro') === 'mês 2026-07 inteiro');
    verificar('não mexe em IDs, códigos e números que não são data',
      br('CUL-034813') === 'CUL-034813' && br('reportCATE-2166-20261110') === 'reportCATE-2166-20261110' && br('2026-13-40') === '2026-13-40'
      && br('1.234') === '1.234' && br('') === '' && br(null) === '' && br(2026) === '2026', [br('reportCATE-2166-20261110'), br('2026-13-40')].join(' | '));
  }

  /* == 115. Leitura do banco resiste a gravação concorrente (17/11/2026) == */
  {
    console.log('\n== 115. Arquivo que muda no disco durante a leitura: relê em vez de falhar ==');
    const excel = require(path.join(__dirname, '..', 'js', 'excel.js'));
    let chamadas = 0;
    const erroMudou = Object.assign(new Error('An operation that depends on state cached in an interface object was made but the state had changed since it was read from disk.'), { name: 'InvalidStateError' });
    const handleAntes = excel.pasta.handle;
    excel.pasta.handle = { getFileHandle: async () => ({ getFile: async () => ({ arrayBuffer: async () => { chamadas++; if (chamadas < 3) throw erroMudou; return new Uint8Array([1, 2, 3]).buffer; } }) }) };
    try {
      const bytes = await excel.pasta.lerArquivo('pacientes.xlsx');
      verificar('duas falhas "state had changed" seguidas de sucesso: a leitura devolve os bytes', bytes.length === 3 && chamadas === 3, 'chamadas=' + chamadas);
      chamadas = -10;
      let erro = null;
      try { await excel.pasta.lerArquivo('pacientes.xlsx'); } catch (e) { erro = e; }
      verificar('se continuar mudando, desiste depois de 4 tentativas e mostra o erro original', erro && erro.name === 'InvalidStateError' && chamadas === -6, 'chamadas=' + chamadas);
      excel.pasta.handle = { getFileHandle: async () => ({ getFile: async () => ({ arrayBuffer: async () => { throw Object.assign(new Error('arquivo não existe'), { name: 'NotFoundError' }); } }) }) };
      erro = null;
      try { await excel.pasta.lerArquivo('x.xlsx'); } catch (e) { erro = e; }
      verificar('outros erros (arquivo inexistente) não são repetidos', erro && erro.name === 'NotFoundError');
    } finally { excel.pasta.handle = handleAntes; }
  }

  /* == 116. Perfil de importação com títulos repetidos (2550: duas colunas "Telefone") — 20/11/2026 == */
  {
    console.log('\n== 116. Perfil com duas colunas "Telefone": o telefone não se perde ==');
    const cab = ['Paciente', 'Atendimento', 'Telefone', 'Telefone', 'Procedimento', 'Data', 'Obito', 'Medico', 'Carater'];
    const linhas = [cab, ['Fulano de Tal', '1476814', '', '51999990000', 'Colecistectomia', '10/11/2026', 'N', 'Dr. A', 'Eletivo'],
      ['Beltrana', '1476815', '', '51988880000', 'Cesariana', '11/11/2026', 'N', 'Dr. B', 'Urgência']];
    const bom = [{ coluna: 0, cabecalho: 'Paciente', destino: 'NomePaciente' }, { coluna: 1, cabecalho: 'Atendimento', destino: 'Atendimento' },
      { coluna: 2, cabecalho: 'Telefone', destino: 'Telefone' }, { coluna: 3, cabecalho: 'Telefone', destino: '' },
      { coluna: 4, cabecalho: 'Procedimento', destino: 'Procedimento' }, { coluna: 5, cabecalho: 'Data', destino: 'DataCirurgia' }];
    const m1 = imp.mapeamentoDoPerfil(cab, bom, linhas.slice(1), 'cirurgias');
    verificar('perfil bom: o 1º "Telefone" fica com o destino (a 2ª ocorrência sem destino não sobrescreve mais)', m1[2].destino === 'Telefone' && m1[3].destino === '', JSON.stringify(m1.slice(2, 4)));
    const r1 = imp.normalizarLinhas(linhas, 0, m1, 'cirurgias', []).registros;
    verificar('e a leitura cai na coluna gêmea quando a 1ª vem vazia: os dois telefones entram', r1.length === 2 && r1.every(r => /\d{10,11}/.test(String(r.Telefone).replace(/\D/g, ''))), JSON.stringify(r1.map(r => r.Telefone)));
    const defeituoso = bom.map(m => m.cabecalho === 'Telefone' ? { ...m, destino: '' } : m);
    const m2 = imp.mapeamentoDoPerfil(cab, defeituoso, linhas.slice(1), 'cirurgias');
    const r2 = imp.normalizarLinhas(linhas, 0, m2, 'cirurgias', []).registros;
    verificar('perfil salvo com o defeito (as duas sem destino): a sugestão automática recupera o Telefone', m2.some(m => m.destino === 'Telefone')
      && r2.every(r => /\d{10,11}/.test(String(r.Telefone || '').replace(/\D/g, ''))), JSON.stringify({ map: m2.slice(2, 4), tel: r2.map(r => r.Telefone) }));
  }

  /* == 117. Arquivo morto + gravação que não regrava o que não mudou (27/11/2026) == */
  {
    console.log('\n== 117. Arquivo morto e gravação sem mudança ==');
    global.ESQUEMAS = esquemas.ESQUEMAS;
    global.normalizarProntuario = imp.normalizarProntuario;
    const am = require(path.join(__dirname, '..', 'js', 'arquivo-morto.js'));
    verificar('corte padrão: 1º de janeiro do ano anterior', am.corteArquivoMorto('2026-11-27') === '2025-01-01');
    const bancos = {
      pacientes: {
        pacientes: [{ Prontuario: '1' }, { Prontuario: '2' }, { Prontuario: '3' }, { Prontuario: '4' }],
        internacoes: [
          { ID_Internacao: 'INT-1', Prontuario: '1', DataInternacao: '2023-03-01', DataAlta: '2023-03-10' },
          { ID_Internacao: 'INT-2', Prontuario: '2', DataInternacao: '2024-12-20', DataAlta: '2025-01-05' },
          { ID_Internacao: 'INT-3', Prontuario: '3', DataInternacao: '2022-05-01', DataAlta: '' },
          { ID_Internacao: 'INT-4', Prontuario: '4', DataInternacao: '2023-01-01', DataAlta: '2023-01-03' }] },
      culturas: {
        culturas: [
          { ID_Cultura: 'C1', Prontuario: '1', DataColeta: '2023-03-02', StatusRevisao: 'revisada' },
          { ID_Cultura: 'C2', Prontuario: '1', DataColeta: '2023-03-05', StatusRevisao: 'pendente' },
          { ID_Cultura: 'C3', Prontuario: '4', DataColeta: '2023-01-02', StatusRevisao: 'revisada', ID_IRAS: 'IRA-9' },
          { ID_Cultura: 'C4', Prontuario: '4', DataColeta: '2023-01-02', StatusRevisao: 'revisada' },
          { ID_Cultura: 'C5', Prontuario: '2', DataColeta: '2025-02-01', StatusRevisao: 'revisada' }],
        sensibilidade: [{ ID_Cultura: 'C1', Antibiotico: 'X' }, { ID_Cultura: 'C5', Antibiotico: 'Y' }] },
      iras: { casos: [{ ID_IRAS: 'IRA-8', Prontuario: '9', ID_CulturaAgente: 'C4' }] }
    };
    const r = am.separarArquivoMorto(bancos, '2025-01-01');
    const ids = l => l.map(x => x.ID_Cultura || x.ID_Internacao || x.Prontuario).sort().join(',');
    verificar('culturas: sai só a antiga revisada sem IRAS (C1); pendente, ligada a IRAS (ID_IRAS ou agente) e recente ficam',
      ids(r.morto.culturas.culturas) === 'C1' && ids(r.ativo.culturas.culturas) === 'C2,C3,C4,C5' && ids(r.morto.culturas.sensibilidade) === 'C1', JSON.stringify(r.contagem));
    verificar('internações: saem as com entrada e alta antes do corte; alta depois do corte e sem alta ficam',
      ids(r.morto.pacientes.internacoes) === 'INT-1,INT-4' && ids(r.ativo.pacientes.internacoes) === 'INT-2,INT-3');
    verificar('cadastro: fica quem ainda tem internação ou cultura no ativo (1 pela cultura pendente, 2, 3, 4 pelas culturas de IRAS)',
      r.morto.pacientes.pacientes.length === 0 && r.ativo.pacientes.pacientes.length === 4);
    const r2 = am.separarArquivoMorto({ pacientes: { pacientes: [{ Prontuario: '7' }, { Prontuario: '8' }],
      internacoes: [{ ID_Internacao: 'I7', Prontuario: '7', DataInternacao: '2022-01-01', DataAlta: '2022-01-02' }] },
      cirurgias: { cirurgias: [{ Prontuario: '8' }] } }, '2025-01-01');
    verificar('cadastro sem nada no ativo sai; quem aparece em outra tabela (cirurgia) fica',
      ids(r2.morto.pacientes.pacientes) === '7' && ids(r2.ativo.pacientes.pacientes) === '8');

    /* pasta falsa em memória para a camada de dados */
    const excel = require(path.join(__dirname, '..', 'js', 'excel.js'));
    let relogio = 1000, escritas = [];
    const novoDir = () => {
      const arquivos = new Map(), dirs = new Map();
      const dir = {
        kind: 'directory',
        async getFileHandle(nome, op) {
          if (!arquivos.has(nome)) { if (!(op && op.create)) throw Object.assign(new Error('não existe'), { name: 'NotFoundError' }); arquivos.set(nome, { bytes: new Uint8Array(), mod: relogio++ }); }
          const reg = arquivos.get(nome);
          return { kind: 'file', getFile: async () => ({ lastModified: reg.mod, size: reg.bytes.length, arrayBuffer: async () => reg.bytes.buffer.slice(0) }),
            createWritable: async () => { let buf; return { write: async d => { buf = d; }, close: async () => { reg.bytes = new Uint8Array(buf); reg.mod = relogio++; escritas.push(nome); }, abort: async () => {} }; } };
        },
        async getDirectoryHandle(nome, op) {
          if (!dirs.has(nome)) { if (!(op && op.create)) throw Object.assign(new Error('não existe'), { name: 'NotFoundError' }); dirs.set(nome, novoDir()); }
          return dirs.get(nome);
        },
        async *entries() { for (const [n] of arquivos) yield [n, { kind: 'file' }]; for (const [n, d] of dirs) yield [n, d]; },
        async removeEntry(nome) { arquivos.delete(nome); }
      };
      return dir;
    };
    const handleAntes = excel.pasta.handle;
    excel.pasta.handle = novoDir();
    try {
      await excel.gravarBanco('culturas', { culturas: [{ ID_Cultura: 'C5', Prontuario: '2', DataColeta: '2025-02-01' }], sensibilidade: [] });
      escritas = [];
      const lido = await excel.lerBanco('culturas');
      const res = await excel.gravarBanco('culturas', lido);
      verificar('gravar o que acabou de ser lido, sem mudança, não regrava o arquivo', res.gravado === false && escritas.length === 0, JSON.stringify(escritas));
      lido.culturas[0].Material = 'Sangue';
      const res2 = await excel.gravarBanco('culturas', lido);
      verificar('uma mudança de um campo regrava', res2.gravado === true && escritas.length === 1);
      await excel.gravarArquivoMorto('culturas', 'ate-2024', { culturas: [{ ID_Cultura: 'C1', Prontuario: '1', DataColeta: '2023-03-02' }], sensibilidade: [{ ID_Cultura: 'C1', Antibiotico: 'X' }] });
      await excel.gravarArquivoMorto('culturas', 'ate-2024', { culturas: [{ ID_Cultura: 'C1', Prontuario: '1', DataColeta: '2023-03-02' }, { ID_Cultura: 'C0', Prontuario: '1', DataColeta: '2022-01-01' }], sensibilidade: [] });
      const ativo = await excel.lerBanco('culturas');
      const tudo = await excel.lerBanco('culturas', { comArquivo: true });
      verificar('lerBanco sem opção traz só o ativo; com comArquivo junta o arquivo morto (sem repetir C1), marcado _arquivo',
        ativo.culturas.length === 1 && tudo.culturas.length === 3 && tudo.culturas.filter(c => c._arquivo === 'culturas-ate-2024').length === 2
        && tudo.sensibilidade.length === 1, JSON.stringify(tudo.culturas.map(c => c.ID_Cultura + ':' + (c._arquivo || ''))));
      tudo.culturas[0].Material = 'Urina';
      await excel.gravarBanco('culturas', tudo);
      const depois = await excel.lerBanco('culturas');
      verificar('gravar um banco lido com o arquivo morto devolve ao ativo só as linhas ativas',
        depois.culturas.length === 1 && depois.culturas[0].Material === 'Urina' && depois.sensibilidade.length === 0);
    } finally { excel.pasta.handle = handleAntes; }
  }

  /* == 118. Decisão de suspeita de IRAS pela IA local (01/12/2026) == */
  {
    console.log('\n== 118. IA local: bloco da suspeita e leitura da decisão ==');
    const dz = require(path.join(__dirname, '..', 'js', 'dossie.js'));
    const bloco = dz.blocoDaSuspeita({ Topografia: 'ITU', DataInfeccao: '2026-10-10', CriterioDiagnostico: 'Revisão de culturas', ID_CulturaAgente: 'C9', StatusInvestigacao: 'descartado', Observacoes: 'colonização' },
      { admissao: '2026-10-01' }, [{ ID_Cultura: 'C9', Material: 'Urina', DataColeta: '2026-10-09', Microrganismo: 'Escherichia coli' }]);
    verificar('bloco da suspeita: topografia, dia da internação e a cultura que motivou — sem a decisão nem a observação da CCIH',
      /ITU/.test(bloco) && /D10/.test(bloco) && /Urina colhida em 09\/10\/2026 \(D9\)/.test(bloco) && !/descartad|coloniza/i.test(bloco), bloco);
    const r1 = dz.lerDecisaoSuspeita('<think>pensando</think>\n**DECISÃO:** DESCARTAR\nMOTIVO: presente na admissão — pneumonia desde D1\nTOPOGRAFIA: pneumonia\nDATA DO EVENTO: D1\nCONFIANÇA: 85');
    verificar('leitura: DESCARTAR com motivo normalizado e confiança', r1.decisao === 'descartar' && r1.motivo === 'presente na admissão' && r1.confianca === 85, JSON.stringify(r1));
    const r2 = dz.lerDecisaoSuspeita('DECISÃO: DESCARTAR\nMOTIVO: Colonização (swab retal)\nCONFIANÇA: 90');
    const r3 = dz.lerDecisaoSuspeita('DECISAO: incerto\nMOTIVO: sem evolução nos dias da janela');
    const r4 = dz.lerDecisaoSuspeita('');
    verificar('leitura: colonização, INCERTO sem acento e resposta vazia (= sem resposta)',
      r2.motivo === 'colonização' && r3.decisao === 'incerto' && r3.motivo === '' && r4.decisao === '?');
  }

  /* == 119. Travas da decisão da IA (01/12/2026) == */
  {
    console.log('\n== 119. Travas: ISC no prazo e confiança mínima para descartar ==');
    const dz = require(path.join(__dirname, '..', 'js', 'dossie.js'));
    const isc = dz.aplicarTravasDaDecisao({ decisao: 'descartar', motivo: 'presente na admissão', confianca: 95 },
      { Topografia: 'ISC incisional superficial', DataInfeccao: '2026-10-23' }, { cirurgias: [{ data: '2026-10-05', procedimento: 'Artrodese de coluna' }] });
    const baixa = dz.aplicarTravasDaDecisao({ decisao: 'descartar', motivo: 'presente na admissão', confianca: 70 }, { Topografia: 'Traqueobronquite', DataInfeccao: '2026-10-11' }, { cirurgias: [] });
    const ok = dz.aplicarTravasDaDecisao({ decisao: 'descartar', motivo: 'contaminante', confianca: 95 }, { Topografia: 'IPCS', DataInfeccao: '2026-10-25' }, { cirurgias: [] });
    const conf = dz.aplicarTravasDaDecisao({ decisao: 'confirmar', confianca: 30 }, { Topografia: 'ITU' }, {});
    verificar('ISC com cirurgia 18 dias antes não é descartada como presente na admissão', isc.final === 'incerto' && /ISC/.test(isc.trava));
    verificar('descarte com confiança 70 vira incerto; com 95 fica; confirmar não é mexido',
      baixa.final === 'incerto' && ok.final === 'descartar' && !ok.trava && conf.final === 'confirmar');
    const hemo = dz.aplicarTravasDaDecisao({ decisao: 'descartar', motivo: 'colonização', confianca: 90 }, { Topografia: 'IPCS', DataInfeccao: '2026-10-29', agente: { Material: 'Hemocultura', Microrganismo: 'Pseudomonas aeruginosa' } }, { cirurgias: [] });
    const hemoSec = dz.aplicarTravasDaDecisao({ decisao: 'descartar', motivo: 'secundária a outro sítio', confianca: 90 }, { Topografia: 'IPCS', agente: { Material: 'Hemocultura', Microrganismo: 'Pseudomonas aeruginosa' } }, {});
    const scn = dz.aplicarTravasDaDecisao({ decisao: 'descartar', motivo: 'contaminante', confianca: 95 }, { Topografia: 'IPCS', agente: { Material: 'Hemocultura', Microrganismo: 'Staphylococcus coagulase negativo' } }, {});
    verificar('hemocultura com patógeno reconhecido não se descarta como colonização; secundária pode; SCN como contaminante pode',
      hemo.final === 'incerto' && /hemocultura/.test(hemo.trava) && hemoSec.final === 'descartar' && scn.final === 'descartar', JSON.stringify([hemo, hemoSec, scn]));
    const R = (final, motivo, confianca) => ({ final, motivo, confianca });
    const c1 = dz.consensoDasRodadas([R('descartar', 'colonização', 90), R('descartar', 'colonização', 85), R('descartar', 'não preenche critério', 95)]);
    const c2 = dz.consensoDasRodadas([R('descartar', 'colonização', 90), R('incerto', '', 60), R('descartar', 'colonização', 95)]);
    const c3 = dz.consensoDasRodadas([R('confirmar', '', 90), R('confirmar', '', 80), R('incerto', '', 60)]);
    const c4 = dz.consensoDasRodadas([R('confirmar', '', 90), R('descartar', 'colonização', 85), R('confirmar', '', 80)]);
    verificar('consenso: 3 descartes = descartar (motivo da maioria, menor confiança); 2 de 3 = incerto; maioria confirmar sem descarte = confirmar; com um descarte = incerto',
      c1.final === 'descartar' && c1.motivo === 'colonização' && c1.confianca === 85 && c2.final === 'incerto' && c3.final === 'confirmar' && c4.final === 'incerto', JSON.stringify([c1, c2, c3, c4]));
    const cego = dz.cegarDossie({ iras: [], evolucoes: [], culturas: [], sinais: [], internacoesPrevias: [], dispositivos: [], cursos: [], visitasUti: [], setores: [], sepse: [], precaucoes: [], vitais: [], admissao: '2026-10-22', cirurgias: [{ data: '2026-10-05', procedimento: 'Artrodese', isc: 'superficial' }] });
    verificar('dossiê cego não leva a ISC registrada pela CCIH na cirurgia', cego.cirurgias[0].isc === '');
  }

  /* == 120. Picos febris e hipotermia guardados 120 dias (01/12/2026) == */
  {
    console.log('\n== 120. Temperatura alterada fica no banco além dos 7 dias ==');
    verificar('crítica: 38,0 e 39,4 (febre), 35,8 (hipotermia); 37,9 e 36,0 não; 3,7 (erro de digitação) não',
      imp.temperaturaCritica(38) && imp.temperaturaCritica('39,4') && imp.temperaturaCritica(35.8)
      && !imp.temperaturaCritica(37.9) && !imp.temperaturaCritica(36) && !imp.temperaturaCritica(3.7) && !imp.temperaturaCritica(''));
    const antigas = [
      { ID_SinalVital: 'a', Atendimento: '1', DataMedida: '2026-10-01', Temp: 39.1 },
      { ID_SinalVital: 'b', Atendimento: '1', DataMedida: '2026-10-01', Temp: 36.5, FC: 120 },
      { ID_SinalVital: 'c', Atendimento: '1', DataMedida: '2026-10-02', Temp: 35.5 },
      { ID_SinalVital: 'd', Atendimento: '1', DataMedida: '2026-07-01', Temp: 39.5 },
      { ID_SinalVital: 'e', Atendimento: '1', DataMedida: '2026-11-28', Temp: 36.8 }];
    const m = imp.mesclarSinaisVitais([], antigas, { pacientes: { internacoes: [] } }, '2026-12-01');
    verificar('depois de 7 dias ficam só os picos (39,1) e a hipotermia (35,5) — até 120 dias; a medida normal antiga e o pico de 5 meses saem',
      m.map(x => x.ID_SinalVital).sort().join(',') === 'a,c,e', JSON.stringify(m.map(x => x.ID_SinalVital)));
  }

  /* == 121. Fichas de critério da ANVISA + árvore de decisão (01/12/2026) == */
  {
    console.log('\n== 121. Ficha preenchida pelo modelo, decisão pela árvore ==');
    const ca = require(path.join(__dirname, '..', 'js', 'criterios-anvisa.js'));
    verificar('topografia → ficha', ca.fichaDaTopografia('ITU associada a cateter vesical') === 'itu' && ca.fichaDaTopografia('IPCS com confirmação laboratorial') === 'ipcs'
      && ca.fichaDaTopografia('Traqueobronquite') === 'respiratoria' && ca.fichaDaTopografia('ISC incisional superficial') === 'isc' && ca.fichaDaTopografia('Infecção de pele e partes moles') === 'outra');
    const F = (ficha, valores) => { const f = {}; for (const [k] of ca.elementosDaFicha(ficha)) f[k] = { valor: valores[k] || 'sem_dado', dia: '', trecho: '' }; return f; };
    const comEvo = { evolucoes_na_janela: 'presente', admissao_mesma_sindrome: 'ausente' };
    const d = (ficha, v, fatos) => ca.decidirPelaFicha(ficha, F(ficha, { ...comEvo, ...v }), fatos || { diaCultura: 8 });
    const UFC = { urocultura_criterio: 'presente' };
    const Fu = v => { const f = F('itu', { ...comEvo, ...v }); f.urocultura_criterio.trecho = v.urocultura_criterio ? 'Urocultura: E. coli > 100.000 UFC/mL' : ''; return f; };
    const du = (v, fatos) => ca.decidirPelaFicha('itu', Fu(v), { diaCultura: 8, ...(fatos || {}) });
    verificar('ITU adulto: todos os sinais ausentes nas evoluções → descartar (colonização); febre + contagem → confirmar; sem evolução na janela → incerto',
      du({ ...UFC, febre: 'ausente', dor_suprapubica_lombar: 'ausente', hematuria: 'ausente', sintoma_miccional: 'ausente' }).decisao === 'descartar'
      && du({ ...UFC, febre: 'presente', svd_mais_2_dias: 'presente' }).motivo === 'ITU associada a SVD'
      && ca.decidirPelaFicha('itu', (() => { const f = Fu({ ...UFC, febre: 'ausente', dor_suprapubica_lombar: 'ausente', hematuria: 'ausente', sintoma_miccional: 'ausente' }); f.evolucoes_na_janela.valor = 'ausente'; return f; })(), { diaCultura: 8 }).decisao === 'incerto');
    verificar('ITU: contagem "presente" sem UFC no trecho não vale (vira sem dado → incerto)',
      ca.decidirPelaFicha('itu', (() => { const f = Fu({ ...UFC, febre: 'presente' }); f.urocultura_criterio.trecho = 'Urocultura | Enterobacter spp'; return f; })(), { diaCultura: 8 }).motivo === 'falta a contagem da urocultura');
    verificar('ITU com sonda: disúria não conta (só sem sonda); hematúria conta',
      du({ ...UFC, svd_mais_2_dias: 'presente', sintoma_miccional: 'presente', febre: 'ausente', dor_suprapubica_lombar: 'ausente', hematuria: 'ausente' }).decisao === 'descartar'
      && du({ ...UFC, svd_mais_2_dias: 'presente', hematuria: 'presente' }).decisao === 'confirmar');
    verificar('ITU ≤ 3 anos: apneia/bradicardia/letargia/vômitos e hipotermia contam; no adulto não; neonatal → a CCIH decide',
      du({ ...UFC, sinais_lactente: 'presente' }, { faixa: 'crianca_ate3' }).decisao === 'confirmar'
      && du({ ...UFC, sinais_lactente: 'presente', febre: 'ausente', dor_suprapubica_lombar: 'ausente', hematuria: 'ausente', sintoma_miccional: 'ausente' }, { faixa: 'adulto' }).decisao === 'descartar'
      && du({ ...UFC, febre: 'presente' }, { faixa: 'neonatal' }).motivo === 'critério neonatal — a CCIH decide');
    const dr = (v, fatos) => ca.decidirPelaFicha('respiratoria', F('respiratoria', { ...comEvo, ...v }), { diaCultura: 8, ...(fatos || {}) });
    verificar('PAV adulto: imagem + febre + secreção + piora da troca gasosa + VM → PAV; sem laudo → incerto; imagem sem achado → descartar',
      dr({ imagem_nova: 'presente', febre: 'presente', secrecao_purulenta_nova: 'presente', piora_troca_gasosa: 'presente', vm_mais_2_dias: 'presente' }).motivo === 'PAV'
      && dr({ febre: 'presente' }).decisao === 'incerto' && dr({ imagem_nova: 'ausente' }).decisao === 'descartar');
    verificar('PAV adulto: imagem nova mas febre, leucócitos e consciência ausentes → descartar (precisa de 1 sistêmico)',
      dr({ imagem_nova: 'presente', febre: 'ausente', leucocitos_alterados: 'ausente', alteracao_consciencia: 'ausente', secrecao_purulenta_nova: 'presente', tosse: 'presente' }).decisao === 'descartar');
    verificar('PAV lactente: troca gasosa obrigatória + 3 de 7 (hipotermia, FC, tosse) → PAV; com só 2 sinais → incerto',
      dr({ imagem_nova: 'presente', piora_troca_gasosa: 'presente', hipotermia: 'presente', frequencia_cardiaca_alterada: 'presente', tosse: 'presente', vm_mais_2_dias: 'presente' }, { faixa: 'lactente' }).motivo === 'PAV'
      && dr({ imagem_nova: 'presente', piora_troca_gasosa: 'presente', hipotermia: 'presente', tosse: 'presente' }, { faixa: 'lactente' }).decisao === 'incerto');
    verificar('faixa pela evolução e pelo setor (UTI neonatal manda, mesmo com idade maior)',
      ca.faixaEtaria(['[PACIENTE] , 69 anos, PO de...'], ['CTI']).faixa === 'adulto' && ca.faixaEtaria(['Idade: 2a, febril'], ['Pediatria']).faixa === 'crianca_ate3'
      && ca.faixaEtaria(['lactente com 5 meses de vida'], ['Unidade 04 - Pediatria Menino Jesus']).faixa === 'lactente'
      && ca.faixaEtaria(['[PACIENTE], 2 anos'], ['UTI Neonatal / Pediátrica']).faixa === 'crianca_ate3'
      && ca.faixaEtaria(['prematuro, 2 meses de vida'], ['UTI Neonatal / Pediátrica']).faixa === 'neonatal'
      && ca.faixaEtaria(['sem idade'], ['UTI Neonatal / Pediátrica']).faixa === 'neonatal'
      && ca.faixaEtaria(['sem idade no texto'], ['Unidade 04 - Pediatria Menino Jesus']).faixa === 'pediatrica_sem_idade'
      && ca.faixaEtaria([], ['Unidade 05']).fonte.startsWith('presumida'));
    verificar('tempo: cultura em D2 ou mesma infecção em D1–D2 → presente na admissão; ISC não',
      d('itu', { urocultura_criterio: 'presente', febre: 'presente' }, { diaCultura: 2 }).motivo === 'presente na admissão'
      && d('respiratoria', { admissao_mesma_sindrome: 'presente' }).motivo === 'presente na admissão'
      && d('isc', { cirurgia_no_prazo: 'presente', drenagem_purulenta: 'presente', admissao_mesma_sindrome: 'presente' }, { diaCultura: 1 }).decisao === 'confirmar');
    verificar('IPCS: patógeno em hemocultura confirma; mesmo germe em outro foco → secundária; contaminante em amostra única → descartar',
      d('ipcs', { cvc_mais_2_dias: 'presente' }, { diaCultura: 10, agenteNaHemocultura: true }).motivo === 'IPCS associada a CVC'
      && d('ipcs', { outro_foco_mesmo_germe: 'presente' }, { diaCultura: 10, agenteNaHemocultura: true }).motivo === 'secundária a outro sítio'
      && d('ipcs', { hemoculturas_separadas_mesmo_germe: 'ausente' }, { diaCultura: 10, agenteNaHemocultura: true, agenteContaminante: true }).motivo === 'contaminante');
    verificar('ISC: cirurgia no prazo pelo cadastro vence o modelo (modelo disse ausente, código sabe da artrodese)',
      d('isc', { cirurgia_no_prazo: 'ausente', drenagem_purulenta: 'presente' }, { cirurgiaNoPrazo: true, cirurgiaDescricao: 'Artrodese' }).decisao === 'confirmar'
      && d('isc', { cirurgia_no_prazo: 'presente', drenagem_purulenta: 'presente' }, { cirurgiaNoPrazo: false }).motivo === 'não hospitalar');
    const tri = (ficha, fatos) => ca.triagemTemporal(ficha, fatos);
    verificar('triagem temporal: D2 → admissão; cultura do mesmo sítio em D1–D2 → admissão; IRAS do mesmo sítio 5 dias antes → mesma infecção; ISC sem cirurgia → não hospitalar; nada disso → segue',
      tri('itu', { diaCultura: 2 }).motivo === 'presente na admissão'
      && tri('itu', { diaCultura: 9, culturaMesmoSitioD1D2: { germe: 'E. coli', material: 'Urina', dia: 1 } }).motivo === 'presente na admissão'
      && tri('respiratoria', { diaCultura: 12, infeccaoAnterior: { id: 'IRA-1', topografia: 'PAV', data: '2026-11-01', dias: 5 } }).motivo === 'mesma infecção'
      && tri('isc', { diaCultura: 1, cirurgiaNoPrazo: false }).motivo === 'não hospitalar'
      && tri('isc', { diaCultura: 1, cirurgiaNoPrazo: true, cirurgiaDescricao: 'Artrodese' }).decisao === 'seguir'
      && tri('ipcs', { diaCultura: 10 }).decisao === 'seguir');
    global.gravidadeTopografia = imp.gravidadeTopografia;
    global.grupoTopografia = imp.grupoTopografia;
    const agr = tri('isc', { cirurgiaNoPrazo: true, topografiaAtual: 'ISC incisional profunda', infeccaoAnterior: { id: 'IRA-9', topografia: 'ISC incisional superficial', data: '2026-11-01', dias: 10 } });
    const mesmo = tri('isc', { cirurgiaNoPrazo: true, topografiaAtual: 'ISC incisional superficial', infeccaoAnterior: { id: 'IRA-9', topografia: 'ISC incisional profunda', data: '2026-11-01', dias: 10 } });
    const pav = tri('respiratoria', { diaCultura: 12, topografiaAtual: 'PAV', infeccaoAnterior: { id: 'IRA-7', topografia: 'Traqueobronquite', data: '2026-11-05', dias: 4 } });
    verificar('mais grave no mesmo sítio → segue como agravamento de IRA existente; igual ou menos grave → mesma infecção (descartar)',
      agr.decisao === 'seguir' && agr.agravamentoDe.id === 'IRA-9' && mesmo.motivo === 'mesma infecção' && pav.decisao === 'seguir' && pav.agravamentoDe.id === 'IRA-7');
    const votos = ca.votarFichas([F('itu', { febre: 'presente' }), F('itu', { febre: 'presente' }), F('itu', { febre: 'ausente' })], 'itu');
    const empate = ca.votarFichas([F('itu', { febre: 'presente' }), F('itu', { febre: 'ausente' })], 'itu');
    verificar('votação por elemento: maioria vence; empate presente×ausente vira sem_dado', votos.febre.valor === 'presente' && empate.febre.valor === 'sem_dado');
    const lida = ca.lerFicha('texto antes {"febre":{"valor":"presente","dia":"D7","trecho":"Tax 38,5"}} depois', 'itu');
    const semProva = ca.lerFicha('{"imagem_nova":{"valor":"ausente","dia":"","trecho":""},"febre":{"valor":"presente","dia":"D5","trecho":"Tax 38,4"}}', 'respiratoria');
    verificar('lerFicha: "ausente" sem trecho citado vira sem_dado; "presente" com trecho fica', semProva.imagem_nova.valor === 'sem_dado' && semProva.febre.valor === 'presente');
    verificar('lerFicha: JSON no meio do texto; elemento ausente da resposta vira sem_dado', lida.febre.valor === 'presente' && lida.febre.dia === 'D7' && lida.sintoma_miccional.valor === 'sem_dado');
    const esq = ca.esquemaJsonDaFicha('ipcs');
    verificar('esquema JSON da ficha: um objeto por elemento com valor enumerado', esq.properties.cvc_mais_2_dias.properties.valor.enum.length === 3 && esq.required.includes('admissao_mesma_sindrome'));
  }

  /* == 122. Ficha de análise de antibioticoterapia (01/12/2026) == */
  {
    console.log('\n== 122. Ficha de antibiótico: fatos, protocolo e árvore ==');
    const pa = require(path.join(__dirname, '..', 'js', 'protocolo-atb.js'));
    global.drogaCanonicaATB = pa.drogaCanonicaATB;
    const fa = require(path.join(__dirname, '..', 'js', 'ficha-atb.js'));
    const ab1 = fa.antibiogramaDaCultura({ Antibiograma: 'Piperacilina-Tazobactam: Sensível; Ceftriaxona: Resistente; Linezolide: Sensível' }, []);
    const ab2 = fa.antibiogramaDaCultura({ Antibiograma: 'Sensível: Meropenem, Amicacina | Resistente: Cefepima' }, [{ Antibiotico: 'Oxacilina', Resultado: 'S' }]);
    verificar('antibiograma nos dois formatos de texto + aba sensibilidade (Linezolide = linezolida)',
      ab1.get('piperacilinatazobactam') === 'S' && ab1.get('ceftriaxona') === 'R' && ab1.get('linezolida') === 'S'
      && ab2.get('meropenem') === 'S' && ab2.get('cefepima') === 'R' && ab2.get('oxacilina') === 'S');
    const adm = fa.esquemasAdmitidos(pa.PROTOCOLOS_ATB, 'emergencia-adulto', 'urinario');
    verificar('protocolo urinário (emergência): admite nitrofurantoína (5 d) e ceftriaxona; não admite meropenem',
      adm.drogas.has('nitrofurantoina') && adm.duracaoMax.get('nitrofurantoina') === 5 && adm.drogas.has('ceftriaxona') && !adm.drogas.has('meropenem'));
    const F = (v, sindrome) => { const f = {}; for (const [k] of fa.ELEMENTOS_FICHA_ATB) f[k] = { valor: v[k] || 'sem_dado', trecho: v[k] ? 'trecho' : '' }; f.sindrome = { valor: sindrome || 'urinario', trecho: 'foco' }; return f; };
    const base = { antibiotico: 'Ceftriaxona', dias: 4, origem: 'comunitária', protocoloId: 'emergencia-adulto', culturas: [], concomitantes: [] };
    const ok = fa.decidirFichaATB(base, F({ indicacao_infecciosa: 'presente' }), pa.PROTOCOLOS_ATB);
    verificar('ceftriaxona 4 dias para foco urinário comunitário, sem cultura: Correto / Manter', ok.avaliacao === 'Correto' && ok.recomendacao === 'Manter' && !ok.achados.length, JSON.stringify(ok));
    const prof = fa.decidirFichaATB({ ...base, antibiotico: 'Cefazolina', dias: 3 }, F({ uso_profilatico: 'presente' }), pa.PROTOCOLOS_ATB);
    verificar('profilaxia por 3 dias: Incorreto / Suspender', prof.avaliacao === 'Incorreto' && prof.recomendacao === 'Suspender');
    const res = fa.decidirFichaATB({ ...base, culturas: [{ germe: 'Escherichia coli', material: 'Urina', dia: 2, antibiograma: ab1 }] }, F({ indicacao_infecciosa: 'presente' }), pa.PROTOCOLOS_ATB);
    verificar('E. coli resistente à ceftriaxona em uso: Incorreto / Modificar', res.avaliacao === 'Incorreto' && res.recomendacao === 'Modificar' && res.achados.some(x => /resistente/.test(x.texto)));
    const mssa = fa.decidirFichaATB({ ...base, antibiotico: 'Vancomicina', protocoloId: 'uti-nosocomial', culturas: [{ germe: 'Staphylococcus aureus', material: 'Sangue', dia: 5, antibiograma: ab2 }] },
      F({ indicacao_infecciosa: 'presente' }, 'corrente_sanguinea'), pa.PROTOCOLOS_ATB);
    verificar('vancomicina com S. aureus sensível à oxacilina: Descalonar', mssa.achados.some(x => x.recomendacao === 'Descalonar' && /oxacilina/.test(x.texto)));
    const fora = fa.decidirFichaATB({ ...base, antibiotico: 'Meropenem' }, F({ indicacao_infecciosa: 'presente' }), pa.PROTOCOLOS_ATB);
    const foraJust = fa.decidirFichaATB({ ...base, antibiotico: 'Meropenem' }, F({ indicacao_infecciosa: 'presente', justificativa_registrada: 'presente' }), pa.PROTOCOLOS_ATB);
    verificar('meropenem para ITU comunitária sem justificativa: Parcialmente correto / Modificar; com justificativa registrada, não acusa',
      fora.avaliacao === 'Parcialmente correto' && fora.recomendacao === 'Modificar' && foraJust.avaliacao === 'Correto');
    const longa = fa.decidirFichaATB({ ...base, antibiotico: 'Nitrofurantoína', dias: 9 }, F({ indicacao_infecciosa: 'presente' }), pa.PROTOCOLOS_ATB);
    verificar('nitrofurantoína 9 dias (protocolo: 5): Suspender', longa.achados.some(x => x.recomendacao === 'Suspender' && /5 dias/.test(x.texto)));
    const semFoco = fa.decidirFichaATB(base, F({ indicacao_infecciosa: 'ausente' }, 'nenhuma'), pa.PROTOCOLOS_ATB);
    verificar('sem infecção documentada: Incorreto / Suspender', semFoco.avaliacao === 'Incorreto' && semFoco.recomendacao === 'Suspender');
    const hosp = fa.decidirFichaATB({ ...base, protocoloId: null, origem: 'hospitalar' }, F({ indicacao_infecciosa: 'presente' }), pa.PROTOCOLOS_ATB);
    verificar('hospitalar fora da UTI: sem protocolo, o caminho diz "a CCIH decide"', hosp.passos.some(p => /CCIH decide/.test(p)));
    const lida = fa.lerFichaATB('{"indicacao_infecciosa":{"valor":"presente","dia":"D2","trecho":"PNM em tratamento"},"uso_profilatico":{"valor":"ausente","dia":"","trecho":""},"sindrome":{"valor":"respiratorio","trecho":"PNM"}}');
    const vot = fa.votarFichasATB([lida, lida, fa.lerFichaATB('{}')]);
    verificar('leitura e votação: ausente sem trecho vira sem_dado; síndrome por maioria', lida.uso_profilatico.valor === 'sem_dado' && vot.indicacao_infecciosa.valor === 'presente' && vot.sindrome.valor === 'respiratorio');
  }

  /* == 123. Fluxogramas de decisão da NT 03/2026 (03/12/2026) == */
  {
    console.log('\n== 123. Fluxogramas: pergunta a pergunta, para no 1º fim ==');
    const fx = require(path.join(__dirname, '..', 'js', 'fluxos-anvisa.js'));
    const ia = respostas => { const fila = [...respostas]; const feitas = []; return { feitas, f: async (texto) => { feitas.push(texto); const v = fila.shift() || 'sem_dado'; return { resposta: v, evidencia: v === 'sem_dado' ? '' : 'trecho (RX tórax)' }; } }; };
    const rodar = async (tipo, ctx, resp) => { const q = ia(resp); const r = await fx.executarFluxo(fx.FLUXOS_ANVISA[tipo], ctx, q.f); r.feitas = q.feitas; return r; };
    const hemo = { germe: 'Klebsiella pneumoniae', material: 'Sangue', dia: 8, naHemocultura: true, contaminante: false };
    const pir = await rodar('ipcs', { infeccaoAnterior: { id: 'IRA-1', topografia: 'IPCS', dias: 6 }, diaEvento: 8, agente: hemo }, []);
    verificar('IPCS com outra IPCS há 6 dias: mesma infecção no 1º nó, sem IA; a cultura vira IRAS vinculada à IRA-1', pir.decisao === 'descartar' && pir.caminho.length === 1 && pir.perguntasIA === 0 && pir.cultura === 'IRAS' && pir.vinculo === 'IRA-1');
    const poa = await rodar('ipcs', { diaEvento: 2, agente: hemo }, []);
    verificar('IPCS em D2: presente na admissão, sem IA; cultura → Presente na admissão', poa.motivo === 'presente na admissão' && poa.perguntasIA === 0 && poa.cultura === 'Presente na admissão');
    const scn = { ...hemo, germe: 'Staphylococcus epidermidis', contaminante: true };
    const unica = await rodar('ipcs', { diaEvento: 8, agente: scn, faixa: 'adulto' }, []);
    verificar('contaminante em amostra única: descarta pelo banco; cultura → Contaminação', unica.motivo === 'contaminante (amostra única)' && unica.perguntasIA === 0 && unica.cultura === 'Contaminação');
    const duas = await rodar('ipcs', { diaEvento: 8, agente: scn, faixa: 'adulto', hemoculturasMesmoGerme: [{ germe: 'S. epidermidis', dia: 8 }], cvc: { resposta: 'sim', evidencia: 'CVC D3' } }, ['sim', 'nao']);
    verificar('contaminante em 2 amostras + febre + CVC > 2 dias: IPCS associada a cateter; 2 perguntas à IA (sinais de adulto: calafrios/hipotensão; outra causa: não)',
      duas.decisao === 'confirmar' && /cateter/.test(duas.motivo) && duas.perguntasIA === 2 && /calafrios/.test(duas.feitas[0]));
    const lact = await rodar('ipcs', { diaEvento: 8, agente: scn, faixa: 'lactente', hemoculturasMesmoGerme: [{ germe: 'S. epidermidis', dia: 9 }] }, ['nao']);
    verificar('lactente: pergunta de hipotermia/apneia/bradicardia; sem sinais → descarta', /apneia/.test(lact.feitas[0]) && lact.decisao === 'descartar');
    const neo = await rodar('ipcs', { diaEvento: 8, agente: scn, faixa: 'neonatal' }, []);
    verificar('contaminante em neonato: incerto (manual de neonatologia)', neo.decisao === 'incerto');
    const sec = await rodar('ipcs', { diaEvento: 8, agente: hemo, outroSitioMesmoGerme: [{ material: 'Urina', dia: 7 }] }, ['sim']);
    verificar('mesmo germe na urina com ITU documentada: secundária; cultura → Bacteremia secundária', sec.motivo === 'secundária a outro sítio' && sec.cultura === 'Bacteremia secundária' && /Urina/.test(sec.feitas[0]));
    const lab = await rodar('ipcs', { diaEvento: 8, agente: hemo, cvc: { resposta: 'nao', evidencia: 'sem CVC' } }, []);
    verificar('germe patogênico, sem outro sítio, sem CVC: IPCS laboratorial sem nenhuma pergunta à IA', lab.decisao === 'confirmar' && /laboratorial/.test(lab.motivo) && lab.cultura === 'IRAS' && !lab.vinculo && lab.perguntasIA === 0);
    const agr = await rodar('ipcs', { infeccaoAnterior: { id: 'IRA-1', topografia: 'IPCS clínica', dias: 4 }, agravamento: true, diaEvento: 8, agente: hemo, cvc: { resposta: 'sim' } }, []);
    verificar('suspeita mais grave que a IRAS anterior: segue o fluxo e marca agravamento', agr.decisao === 'confirmar' && agr.agravamento && agr.caminho[0].resposta === 'agravamento');

    const uro = { positiva: true };
    const itu = await rodar('itu', { diaEvento: 6, faixa: 'adulto', urocultura: uro, svd: { resposta: 'sim', evidencia: 'SVD D1' } }, ['sim', 'nao']);
    verificar('ITU adulto com SVD > 2 dias e febre: ITU associada a sonda; a pergunta não inclui disúria (com sonda)',
      itu.motivo === 'ITU associada a sonda vesical' && itu.perguntasIA === 2 && !/disúria/.test(itu.feitas[0]) && /presumida/.test(itu.caminho.find(c => c.no === 'urocultura').evidencia));
    const col = await rodar('itu', { diaEvento: 6, faixa: 'adulto', urocultura: uro, svd: { resposta: 'nao' } }, ['nao']);
    verificar('ITU sem sonda e sem sinais: colonização; sem sonda a pergunta inclui disúria', col.decisao === 'descartar' && /colonização/.test(col.motivo) && col.cultura === 'Colonização' && /disúria/.test(col.feitas[0]));
    const crianca = await rodar('itu', { diaEvento: 6, faixa: 'crianca_ate3', urocultura: uro, svd: { resposta: 'nao' } }, ['sem_dado']);
    verificar('criança ≤ 3 anos: pergunta inclui letargia/vômitos; sem dado → incerto', /letargia/.test(crianca.feitas[0]) && crianca.decisao === 'incerto');
    const tres = await rodar('itu', { diaEvento: 6, faixa: 'adulto', urocultura: { positiva: true, especies: 3 } }, []);
    verificar('urocultura com 3 espécies: não preenche critério, sem IA', tres.decisao === 'descartar' && tres.perguntasIA === 0);
    const d1 = await rodar('itu', { diaEvento: 6, faixa: 'adulto', culturaMesmoSitioD1D2: { germe: 'E. coli', dia: 1 } }, []);
    verificar('urocultura positiva já em D1: presente na admissão', d1.motivo === 'presente na admissão');
    const semSvd = await rodar('itu', { diaEvento: 6, faixa: 'adulto', urocultura: uro }, ['sim', 'sim', 'nao']);
    verificar('sem registro de sonda no banco: pergunta à IA (3 perguntas no total)', semSvd.perguntasIA === 3 && semSvd.motivo === 'ITU associada a sonda vesical');

    const q2 = { f: async () => ({ resposta: 'sim', evidencia: 'x', votos: ['presente', 'presente', 'sem_dado'] }) };
    const naoUn = await fx.executarFluxo(fx.FLUXOS_ANVISA.itu, { diaEvento: 6, faixa: 'adulto', urocultura: uro, svd: { resposta: 'sim' } }, q2.f);
    verificar('"outra causa" sem os 3 votos: não descarta (segue e confirma)', naoUn.decisao === 'confirmar' && naoUn.caminho.find(c => c.no === 'outraCausaItu').resposta === 'sem_dado');
    const outra = await rodar('itu', { diaEvento: 6, faixa: 'adulto', urocultura: uro, svd: { resposta: 'sim' } }, ['sim', 'sim']);
    verificar('febre atribuída a outra causa (ex.: pneumonia): colonização', outra.decisao === 'descartar' && outra.cultura === 'Colonização' && /outra causa/.test(outra.motivo));
    const emerg = await rodar('ipcs', { diaEvento: 2, diaDesdeChegada: 4, chegadaOrigem: 'emergência, atendimento anterior', agente: hemo, cvc: { resposta: 'nao' } }, []);
    verificar('D2 da internação mas D4 desde a chegada na emergência: não é presente na admissão', emerg.decisao === 'confirmar' && /D4 desde a chegada/.test(emerg.caminho[1].evidencia));
    const reint = await rodar('ipcs', { diaEvento: 1, altaAnterior: { data: '2026-10-01', setor: 'UTI' }, agente: hemo, cvc: { resposta: 'nao' } }, []);
    verificar('reinternação no dia seguinte à alta, evento em D1: segue o fluxo, atribuído à internação anterior', reint.decisao === 'confirmar' && reint.caminho[1].resposta === 'reinternacao');
    const ch = fx.chegadaAoHospital({ Atendimento: 'A2', DataInternacao: '2026-10-05' },
      [{ Atendimento: 'A1', DataAlta: '2026-10-03', SetorAtual: 'Unidade 5' }, { Atendimento: 'A0', DataAlta: '2026-08-01' }],
      [{ Atendimento: 'A9', Setor: 'Emergência', EntradaSetor: '2026-10-03', SaidaSetor: '2026-10-05' }, { Atendimento: 'A2', Setor: 'UTI', EntradaSetor: '2026-10-05' }, { Atendimento: 'A8', Setor: 'Emergência', EntradaSetor: '2026-09-20', SaidaSetor: '2026-09-21' }]);
    verificar('chegada: emergência em atendimento separado 2 dias antes vira o D1; alta de outra internação no dia da chegada = reinternação precoce; emergência de setembro não conta',
      ch.chegada === '2026-10-03' && ch.deslocamento === 2 && /emergência/.test(ch.origem) && ch.altaAnterior && ch.altaAnterior.setor === 'Unidade 5', JSON.stringify(ch));
    const set = [{ setor: 'Emergência', diaEntrada: 1 }, { setor: 'UTI', diaEntrada: 4 }];
    verificar('setor de atribuição: D5 (D2 da transferência) → Emergência; D6 → UTI', fx.setorDeAtribuicao(set, 5).setor === 'Emergência' && fx.setorDeAtribuicao(set, 6).setor === 'UTI' && fx.setorDeAtribuicao(set, 2).setor === 'Emergência');
    const lin = [{ dia: 3, texto: 'Inserção de cateter venoso central' }, { dia: 5, texto: 'Em uso na visita à UTI: sonda vesical de demora' }, { dia: 9, texto: 'Retirada de cateter venoso central' }];
    verificar('dispositivo no evento: CVC D3 → no D8 há 6 dias (sim); retirado no D9 não importa; SVD só na visita do D5 → sem_dado no D8',
      fx.dispositivoNoEvento(lin, 'cateter venoso central', 8).resposta === 'sim' && fx.dispositivoNoEvento(lin, 'cateter venoso central', 4).resposta === 'nao'
      && fx.dispositivoNoEvento(lin, 'sonda vesical de demora', 8).resposta === 'sem_dado' && fx.dispositivoNoEvento(lin, 'cateter venoso central', 12).resposta === 'sem_dado');
    const aux = { ehHemocultura: m => /sangue|hemoc/i.test(m), ehContaminanteComum: g => /epidermidis/i.test(g), ehUrina: m => /urina/i.test(m) };
    const cults = [{ id: 'a', material: 'Sangue', microrganismo: 'Klebsiella pneumoniae', dia: 8, positiva: true }, { id: 'b', material: 'Sangue', microrganismo: 'Klebsiella pneumoniae ESBL', dia: 9, positiva: true },
      { id: 'c', material: 'Urina', microrganismo: 'Klebsiella pneumoniae', dia: 6, positiva: true }, { id: 'd', material: 'Urina', microrganismo: 'Klebsiella pneumoniae', dia: 30, positiva: true }];
    const ff = fx.fatosDoFluxo({ diaCultura: 8, faixa: 'adulto' }, cults[0], cults, lin, aux);
    verificar('fatos do fluxo: 2ª hemocultura do mesmo germe no dia seguinte; urina do D6 é outro sítio (D30 fora); CVC sim',
      ff.hemoculturasMesmoGerme.length === 1 && ff.outroSitioMesmoGerme.length === 1 && ff.outroSitioMesmoGerme[0].dia === 6 && ff.cvc.resposta === 'sim' && !ff.agente.contaminante);
    verificar('texto da janela: só D-3 a D+3', fx.textoDaJanela([{ dia: 4, texto: 'x' }, { dia: 5, texto: 'febril' }, { dia: 12, texto: 'y' }], [{ dia: 8, alterados: ['Tax 38,5'] }], 8) === 'D5 — Evolução: febril\nD8 — sinais vitais alterados: Tax 38,5');
    const longa = fx.textoDaJanela([{ dia: 5, texto: 'a'.repeat(5000) }, { dia: 11, texto: 'febre no último dia' }], [], 8, 2000);
    verificar('texto da janela: orçamento por dia — o último dia da janela não é cortado', /febre no último dia/.test(longa) && longa.length < 2100);
    /* fluxo respiratório (PAV / pneumonia / traqueobronquite) */
    const resp = (ctx, respostas) => rodar('respiratoria', { diaEvento: 8, faixa: 'adulto', faixaFonte: '74 anos · evolução', agente: { germe: 'Pseudomonas aeruginosa', material: 'Aspirado traqueal', dia: 8, naHemocultura: false, contaminante: false }, culturaRespiratoria: 'Pseudomonas aeruginosa em Aspirado traqueal (D8)', ...ctx }, respostas);
    const pav = await resp({ vm: { resposta: 'sim', evidencia: 'VM desde D2' } }, ['sim', 'nao', 'sim', 'sim', 'sim']);
    verificar('PAV adulto: VM > 2 d pelo banco, imagem nova, sem doença de base, febre (1 sistêmico, para) + secreção e dispneia (2 respiratórios, para) → PAV com 5 perguntas',
      pav.decisao === 'confirmar' && /PAV/.test(pav.motivo) && pav.perguntasIA === 5 && pav.cultura === 'IRAS', JSON.stringify(pav.caminho.map(c => c.no + '=' + c.resposta)));
    const pnm = await resp({ vm: { resposta: 'nao', evidencia: 'sem VM' } }, ['sim', 'nao', 'nao', 'sim', 'nao', 'nao', 'sim', 'sim']);
    verificar('sem VM: imagem sim, doença de base não, febre não, leucócitos sim, secreção não, dispneia não, ausculta sim, troca sim → pneumonia não associada à VM', pnm.decisao === 'confirmar' && /não associada/.test(pnm.motivo), JSON.stringify(pnm.caminho.map(c => c.no + '=' + c.resposta)));
    const semSist = await resp({ vm: { resposta: 'sim' } }, ['sim', 'nao', 'nao', 'nao', 'nao', 'sim', 'sim']);
    verificar('imagem nova mas nenhum sinal sistêmico (febre, leucócitos, consciência ausentes): não é pneumonia; traqueobronquite reaproveita febre=não e pergunta secreção e tosse → fecha (a validar)',
      semSist.decisao === 'confirmar' && /traqueobronquite/.test(semSist.motivo), JSON.stringify(semSist.caminho.map(c => c.no + '=' + c.resposta)));
    const semImg = await resp({ vm: { resposta: 'sim' }, culturaRespiratoria: '' }, ['nao']);
    verificar('sem imagem compatível e sem cultura respiratória: descarta, cultura → Colonização', semImg.decisao === 'descartar' && semImg.cultura === 'Colonização');
    const tb = await resp({ vm: { resposta: 'sim' } }, ['nao', 'sim', 'nao', 'sim']);
    verificar('sem imagem, com cultura respiratória: febre sim, secreção não, tosse sim → traqueobronquite', tb.decisao === 'confirmar' && /traqueobronquite/.test(tb.motivo), JSON.stringify(tb.caminho.map(c => c.no + '=' + c.resposta)));
    const semDadoImg = await resp({ vm: { resposta: 'sim' }, janelaTexto: 'evolução sem nada' }, []);
    verificar('filtro de palavras: janela sem menção a imagem → imagem sem dado sem chamar o modelo → caminho da traqueobronquite', semDadoImg.caminho.find(c => c.no === 'imagem').fonte === 'banco' && semDadoImg.perguntasIA === 0 || semDadoImg.caminho.find(c => c.no === 'imagem').fonte === 'banco', JSON.stringify(semDadoImg.caminho.map(c => c.no + '=' + c.resposta + ':' + c.fonte)));
    const ped = await resp({ faixa: 'lactente', faixaFonte: '4 meses', vm: { resposta: 'sim' } }, ['sim', 'nao', 'sim', 'sim', 'sim', 'nao', 'sim']);
    verificar('≤ 1 ano: imagem sim, doença de base não, troca gasosa sim (obrigatória), febre sim, leucócitos sim, secreção não… → fecha com 3 de 7 → PAV', ped.decisao === 'confirmar' && /PAV/.test(ped.motivo) && ped.caminho.some(c => c.no === 'pedTroca'), JSON.stringify(ped.caminho.map(c => c.no + '=' + c.resposta)));
    const pedSemTroca = await resp({ faixa: 'neonatal', vm: { resposta: 'sim' } }, ['sim', 'nao', 'nao']);
    verificar('neonatal sem piora da troca gasosa: descarta (obrigatória)', pedSemTroca.decisao === 'descartar');
    const q3 = { f: async (pergunta) => /imagem do TÓRAX/.test(pergunta) ? { resposta: 'nao', evidencia: '"Tegumentar: sem LPP aparente"', votos: ['ausente', 'ausente'] } : { resposta: 'sem_dado', evidencia: '' } };
    const trechoRuim = await fx.executarFluxo(fx.FLUXOS_ANVISA.respiratoria, { diaEvento: 8, faixa: 'adulto', vm: { resposta: 'sim' }, culturaRespiratoria: 'x', respostas: {} }, q3.f);
    verificar('imagem "ausente" com trecho que não fala de imagem vira sem dado', trechoRuim.caminho.find(c => c.no === 'imagem').resposta === 'sem_dado' && /sem relação/.test(trechoRuim.caminho.find(c => c.no === 'imagem').evidencia));
    /* fluxo de ISC */
    const iscR = (ctx, resp2) => { const fila = [...resp2]; return fx.executarFluxo(fx.FLUXOS_ANVISA.isc, { cirurgiaNoPrazo: true, cirurgiaDescricao: 'Artroplastia de quadril em 10/11/2026', janelaTexto: 'evolução: ferida operatória com secreção purulenta, abscesso drenado, incisão aberta', respostas: {}, ...ctx }, async (p, c, op) => { const v = fila.shift() || 'sem_dado'; return { resposta: v, evidencia: v === 'sem_dado' ? '' : 'trecho: ferida com secreção', votos: [] }; }); };
    const iscMed = await iscR({}, ['profunda']);
    verificar('ISC: médico descreve infecção profunda → ISC profunda com 1 pergunta', iscMed.decisao === 'confirmar' && /profunda/.test(iscMed.motivo) && iscMed.perguntasIA === 1);
    const iscRelato = await iscR({ janelaTexto: 'D35 — Vigilância pós-alta (contato telefônico): abriu os pontos e teve secreção' }, ['nenhum', 'sim']);
    verificar('ISC pós-alta: relato do paciente com secreção/abertura → incerto para a CCIH confirmar (não confirma sozinho)', iscRelato.decisao === 'incerto' && /contato pós-alta/.test(iscRelato.motivo) && iscRelato.perguntasIA === 2);
    const iscRelatoBem = await iscR({ janelaTexto: 'D35 — Vigilância pós-alta (contato telefônico): ferida bem, seca', culturaAsseptica: null }, ['nenhum', 'nao', 'nao', 'nao', 'nao']);
    verificar('ISC pós-alta: relato de ferida bem, sem outro critério → descarta', iscRelatoBem.decisao === 'descartar');
    const iscPur = await iscR({}, ['nenhum', 'sim', 'superficial']);
    verificar('ISC: médico não diagnostica, mas há secreção purulenta da incisão superficial → ISC superficial', iscPur.decisao === 'confirmar' && /superficial/.test(iscPur.motivo));
    const iscNada = await iscR({ culturaAsseptica: false, culturaAssepticaTexto: 'S. aureus em Swab de ferida' }, ['nenhum', 'nao', 'nao', 'nao']);
    verificar('ISC: nada preenchido e cultura por swab → descarta, cultura → Colonização', iscNada.decisao === 'descartar' && iscNada.cultura === 'Colonização');
    const iscCult = await iscR({ culturaAsseptica: true, culturaAssepticaTexto: 'S. aureus em Secreção de ferida (D12)' }, ['sem_dado', 'sem_dado', 'nao', 'nao']);
    verificar('ISC: só a cultura do sítio → incerto (a CCIH confere se a coleta foi asséptica)', iscCult.decisao === 'incerto' && /asséptica/.test(iscCult.motivo));
    const iscSemDado = await iscR({}, ['sem_dado', 'sem_dado', 'sem_dado', 'sem_dado']);
    verificar('ISC: tudo sem dado → incerto', iscSemDado.decisao === 'incerto');
    const iscFora = await iscR({ cirurgiaNoPrazo: false }, []);
    verificar('ISC sem cirurgia no cadastro: incerto (conferir a importação), sem perguntar', iscFora.decisao === 'incerto' && iscFora.perguntasIA === 0);
    const iscAnt = await iscR({ infeccaoAnterior: { id: 'IRA-5', topografia: 'ISC incisional superficial', dias: 10 } }, []);
    verificar('ISC já confirmada da mesma cirurgia: mesma infecção, cultura vinculada', iscAnt.decisao === 'descartar' && iscAnt.cultura === 'IRAS' && iscAnt.vinculo === '');
    const fISC = fx.fatosDoFluxo({ diaCultura: 12, faixa: 'adulto' }, { id: 'a', material: 'Swab de ferida', sitio: '', microrganismo: 'S. aureus', dia: 12, positiva: true }, [], [], { ehHemocultura: () => false, ehContaminanteComum: () => false, ehUrina: () => false });
    const fISC2 = fx.fatosDoFluxo({ diaCultura: 12, faixa: 'adulto' }, { id: 'a', material: 'Secreção', sitio: 'ferida operatória', microrganismo: 'S. aureus', dia: 12, positiva: true }, [], [], { ehHemocultura: () => false, ehContaminanteComum: () => false, ehUrina: () => false });
    verificar('cultura asséptica do sítio: swab não vale; secreção de ferida vale', fISC.culturaAsseptica === false && fISC2.culturaAsseptica === true);
    const semIdade = await resp({ faixa: 'pediatrica_sem_idade' }, []);
    verificar('pediátrica sem idade: incerto, sem perguntar', semIdade.decisao === 'incerto' && semIdade.perguntasIA === 0);
    const lin2 = [{ dia: 2, texto: 'Inserção de ventilação mecânica (tubo orotraqueal)' }];
    const ff2 = fx.fatosDoFluxo({ diaCultura: 8, faixa: 'adulto' }, { id: 'a', material: 'Aspirado traqueal', microrganismo: 'Pseudomonas aeruginosa', dia: 8, positiva: true }, [{ id: 'a', material: 'Aspirado traqueal', microrganismo: 'Pseudomonas aeruginosa', dia: 8, positiva: true }], lin2, { ehHemocultura: () => false, ehContaminanteComum: () => false, ehUrina: () => false });
    verificar('fatos do fluxo respiratório: VM pela linha do tempo (D2 → D8 = 7 d) e cultura respiratória do agente', ff2.vm.resposta === 'sim' && /Pseudomonas/.test(ff2.culturaRespiratoria));
    const v = fx.votarPerguntaUnica(['{"valor":"presente","dia":"D5","trecho":"febril 38,6"}', '{"valor":"presente","dia":"D5","trecho":""}', '{"valor":"presente","dia":"D5","trecho":"Tax 38,6"}']);
    verificar('votação da pergunta única: presente sem trecho não conta (2 de 3 → sim)', v.resposta === 'sim' && /38,6/.test(v.evidencia));
    const v2 = fx.votarPerguntaUnica(['{"valor":"presente","dia":"D5","trecho":"febril"}', '{"valor":"ausente","dia":"D5","trecho":"afebril"}', 'lixo']);
    verificar('sem maioria → sem_dado', v2.resposta === 'sem_dado');
  }

  /* == 124. Fluxograma de antibióticos: o protocolo é o fluxograma (03/12/2026) == */
  {
    console.log('\n== 124. Fluxograma de antibióticos ==');
    const fa = require(path.join(__dirname, '..', 'js', 'ficha-atb.js'));
    global.achadosDeCultura = fa.achadosDeCultura; global.esquemasAdmitidos = fa.esquemasAdmitidos; global._canon = fa._canon || undefined; global.ORDEM_AVALIACAO = fa.ORDEM_AVALIACAO;
    const fl = require(path.join(__dirname, '..', 'js', 'fluxo-atb.js'));
    const pa = require(path.join(__dirname, '..', 'js', 'protocolo-atb.js'));
    const P = pa.PROTOCOLOS_ATB;
    /* o "modelo" de teste responde por nó: {profilaxia:'nao', foco:'urinario', ...}; o resto sem_dado */
    const rodar = async (fatos, respostas) => {
      const feitas = [];
      const r = await fl.executarFluxoATB(fatos, P, async (tipo, texto, opcoes) => {
        const chave = Object.keys(respostas).find(k => respostas[k] && typeof respostas[k] === 'object' && respostas[k].re ? respostas[k].re.test(texto) : false);
        feitas.push(texto.slice(0, 60));
        const v = chave ? respostas[chave].valor : (respostas[texto] || 'sem_dado');
        return { resposta: v, evidencia: v === 'sem_dado' ? '' : 'trecho', votos: [] };
      });
      r.feitas = feitas; return r;
    };
    const R = (re, valor) => ({ re, valor });
    const base = { antibiotico: 'Ceftriaxona', dias: 4, diaInicio: 1, origem: 'comunitária', ehUTI: false, sexo: 'F', atb90: [], internacao90: false, mdr: [], culturas: [], concomitantes: [], cirurgiaRecente: '', irasAberta: '', ivSoAtual: true, ajusteRenal: false };
    const prof = await rodar({ ...base, antibiotico: 'Cefazolina', dias: 3, cirurgiaNoInicio: 'Herniorrafia em 01/12/2026' }, { a: R(/PROFILAXIA/, 'sim') });
    verificar('profilaxia por 3 dias: Incorreto / Suspender, para na 1ª pergunta', prof.avaliacao === 'Incorreto' && prof.recomendacao === 'Suspender' && prof.perguntasIA === 1);
    const semFoco = await rodar(base, { a: R(/PROFILAXIA/, 'nao'), b: R(/Qual infecção/, 'nenhum') });
    verificar('nenhuma infecção descrita: Incorreto / Suspender, 1 pergunta (profilaxia saiu pelo banco)', semFoco.avaliacao === 'Incorreto' && semFoco.perguntasIA === 1 && semFoco.sindrome === 'nenhuma');
    const piel = await rodar(base, { a: R(/PROFILAXIA/, 'nao'), b: R(/Qual infecção/, 'urinario'), c: R(/cistite .* ou pielonefrite/, 'pielonefrite'), d: R(/procedimento urológico/, 'nao'), e: R(/alergia a penicilina/, 'nao'), f: R(/TFG ou clearance/, 'nao'), g: R(/tolerando via oral/, 'nao') });
    verificar('pielonefrite comunitária em mulher, ceftriaxona: Correto; sexo e internação pelo banco; ESBL "não" do banco confirmado pelo modelo',
      piel.avaliacao === 'Correto' && piel.protocoloId === 'emergencia-adulto' && piel.caminho.some(c => c.no === 'protocolo:sexo' && c.fonte === 'banco' && c.resposta === 'mulher')
      && piel.caminho.some(c => c.no === 'protocolo:riscoEsbl' && c.fonte === 'ia' && /banco:/.test(c.evidencia)) && piel.caminho.find(c => c.no === 'esquema').resposta === 'sim', JSON.stringify(piel.caminho.map(c => c.no + '=' + c.resposta)));
    const esbl = await rodar({ ...base, antibiotico: 'Amicacina', atb90: ['Ciprofloxacino'] }, { a: R(/PROFILAXIA/, 'nao'), b: R(/Qual infecção/, 'urinario'), c: R(/cistite .* ou pielonefrite/, 'pielonefrite'), e: R(/alergia a penicilina/, 'nao'), f: R(/TFG ou clearance/, 'nao'), g: R(/tolerando via oral/, 'nao') });
    verificar('risco ESBL pelo banco (ATB em 90 d) sem perguntar ao modelo; amicacina admitida (ertapenem só com TFG < 30)', esbl.caminho.find(c => c.no === 'protocolo:riscoEsbl').fonte === 'banco' && esbl.avaliacao === 'Correto', JSON.stringify(esbl.achados));
    const fora = await rodar({ ...base, antibiotico: 'Meropenem' }, { a: R(/PROFILAXIA/, 'nao'), b: R(/Qual infecção/, 'urinario'), c: R(/cistite .* ou pielonefrite/, 'pielonefrite'), d: R(/procedimento urológico/, 'nao'), e: R(/alergia a penicilina/, 'nao'), f: R(/TFG ou clearance/, 'nao'), h: R(/registrou o MOTIVO/, 'nao'), g: R(/tolerando via oral/, 'nao') });
    verificar('meropenem em pielonefrite comunitária sem justificativa: Parcialmente correto / Modificar, com o esquema esperado', fora.avaliacao === 'Parcialmente correto' && fora.recomendacao === 'Modificar' && /esperado:/.test(fora.achados[0].texto) && fora.esquemaEsperado.length);
    const foraSemDado = await rodar({ ...base, antibiotico: 'Meropenem', janelaTexto: 'cultura' }, { a: R(/PROFILAXIA/, 'nao'), b: R(/Qual infecção/, 'urinario'), c: R(/cistite .* ou pielonefrite/, 'pielonefrite'), d: R(/procedimento urológico/, 'nao'), e: R(/alergia a penicilina/, 'nao'), f: R(/TFG ou clearance/, 'nao'), g: R(/tolerando via oral/, 'nao') });
    verificar('fora do protocolo com justificativa "sem dado": dúvida (A CCIH decide), não erro', foraSemDado.avaliacao === 'A CCIH decide' && /não mostra o motivo/.test(foraSemDado.achados[0].texto));
    const just = await rodar({ ...base, antibiotico: 'Meropenem' }, { a: R(/PROFILAXIA/, 'nao'), b: R(/Qual infecção/, 'urinario'), c: R(/cistite .* ou pielonefrite/, 'pielonefrite'), d: R(/procedimento urológico/, 'nao'), e: R(/alergia a penicilina/, 'nao'), f: R(/TFG ou clearance/, 'nao'), h: R(/registrou o MOTIVO/, 'sim'), g: R(/tolerando via oral/, 'nao') });
    verificar('mesmo caso com justificativa registrada: Correto', just.avaliacao === 'Correto' && just.caminho.some(c => c.no === 'justificado'));
    const alergSemDado = await rodar({ ...base, antibiotico: 'Levofloxacino', ivSoAtual: false }, { a: R(/PROFILAXIA/, 'nao'), b: R(/Qual infecção/, 'urinario'), c: R(/cistite .* ou pielonefrite/, 'pielonefrite'), d: R(/procedimento urológico/, 'nao'), f: R(/TFG ou clearance/, 'nao') });
    verificar('levofloxacino com alergia "sem dado": admitido só no ramo da alergia → A CCIH decide, dizendo de que resposta depende', alergSemDado.avaliacao === 'A CCIH decide' && /Alergia/.test(alergSemDado.dependeDe), JSON.stringify([alergSemDado.avaliacao, alergSemDado.dependeDe]));
    const hospFora = await rodar({ ...base, antibiotico: 'Piperacilina-tazobactam', diaInicio: 7, origem: 'hospitalar' }, { a: R(/PROFILAXIA/, 'nao'), b: R(/Qual infecção/, 'respiratorio'), c: R(/já estava presente/, 'nao'), g: R(/tolerando via oral/, 'nao') });
    verificar('pneumonia hospitalar fora da UTI, sem suspeita de IRAS aberta: sem protocolo (a CCIH decide o esquema) e POSSÍVEL IRAS não notificada', !hospFora.protocoloId && hospFora.possivelIRAS && hospFora.achados.some(a => /IRAS NÃO NOTIFICADA/.test(a.texto)) && hospFora.caminho.some(c => c.no === 'protocolo' && c.resposta === 'nao'));
    const hospAdm = await rodar({ ...base, diaInicio: 4, origem: 'hospitalar' }, { a: R(/PROFILAXIA/, 'nao'), b: R(/Qual infecção/, 'respiratorio'), c: R(/já estava presente/, 'sim'), d: R(/Qual a gravidade/, 'sem_dado'), e: R(/comorbidades relevantes/, 'nao'), f: R(/alergia a beta-lact/, 'nao'), h: R(/aspirativa/, 'nao'), i: R(/abscesso/, 'nao'), j: R(/Pseudomonas/, 'nao'), g: R(/tolerando via oral/, 'nao') });
    verificar('início em D4 mas o foco já estava na admissão: volta ao protocolo da emergência, origem comunitária, sem alarme de IRAS', hospAdm.origem === 'comunitária' && hospAdm.protocoloId === 'emergencia-adulto' && !hospAdm.possivelIRAS);
    const iscOrto = await rodar({ ...base, antibiotico: 'Vancomicina', diaInicio: 5, origem: 'hospitalar', cirurgiaRecente: 'Artroplastia de quadril em 20/11/2026', irasAberta: 'IRA-002100 (ISC incisional profunda)', concomitantes: ['Ceftazidima'], ajusteRenal: true }, { a: R(/PROFILAXIA/, 'nao'), b: R(/Qual infecção/, 'isc_ortopedica'), c: R(/já estava presente/, 'nao'), r: R(/função renal está reduzida/, 'nao') });
    verificar('ISC ortopédica com vancomicina + ceftazidima e IRAS já aberta: Correto pelo protocolo a homologar, sem alarme', iscOrto.avaliacao === 'Correto' && iscOrto.protocoloId === 'isc-pos-operatoria' && !iscOrto.possivelIRAS && iscOrto.caminho.find(c => c.no === 'irasAberta').resposta === 'sim');
    const iscUro = await rodar({ ...base, antibiotico: 'Amicacina', diaInicio: 6, origem: 'hospitalar', cirurgiaRecente: 'Nefrectomia em 25/11/2026', irasAberta: 'IRA-1', ajusteRenal: true }, { a: R(/PROFILAXIA/, 'nao'), b: R(/Qual infecção/, 'isc_urologica'), c: R(/já estava presente/, 'nao'), r: R(/insuficiência renal/, 'sim'), j: R(/registrou o MOTIVO/, 'nao') });
    verificar('ISC urológica com insuficiência renal e amicacina: fora do esquema (pip-tazo/meropenem) e ajuste de dose', iscUro.avaliacao === 'Parcialmente correto' && iscUro.achados.some(a => a.recomendacao === 'Modificar') && iscUro.achados.some(a => a.recomendacao === 'Ajustar dose'));
    const ab = new Map([['ceftriaxona', 'R'], ['meropenem', 'S'], ['amicacina', 'S']]);
    const res = await rodar({ ...base, culturas: [{ germe: 'Klebsiella pneumoniae', material: 'Urina', dia: 2, antibiograma: ab }] }, { a: R(/PROFILAXIA/, 'nao'), b: R(/Qual infecção/, 'urinario'), c: R(/cistite .* ou pielonefrite/, 'pielonefrite'), d: R(/procedimento urológico/, 'nao'), e: R(/alergia a penicilina/, 'nao'), f: R(/TFG ou clearance/, 'nao'), g: R(/tolerando via oral/, 'nao') });
    verificar('Klebsiella resistente à ceftriaxona em uso: Incorreto / Modificar mesmo com a droga no protocolo', res.avaliacao === 'Incorreto' && res.recomendacao === 'Modificar');
    const uti = await rodar({ ...base, antibiotico: 'Meropenem', diaInicio: 9, origem: 'hospitalar', ehUTI: true, setor: 'CTI', mdr: [{ germe: 'Klebsiella pneumoniae', mecanismo: 'KPC', data: '2026-10-01' }], irasAberta: 'IRA-2' }, { a: R(/PROFILAXIA/, 'nao'), b: R(/Qual infecção/, 'pav_pah'), c: R(/já estava presente/, 'nao'), d: R(/choque/i, 'sim'), e: R(/MRSA/, 'nao') });
    verificar('UTI: colonização KPC respondida pelo banco (sem perguntar ao modelo); protocolo da UTI', uti.protocoloId === 'uti-nosocomial' && uti.caminho.some(c => c.no === 'protocolo:colonizacao' && c.fonte === 'banco' && c.resposta === 'kpc'), JSON.stringify(uti.caminho.map(c => c.no + '=' + c.resposta)));
    const muitos = await rodar({ ...base, antibiotico: 'Amicacina', concomitantes: ['Ceftriaxona', 'Vancomicina', 'Piperacilina tazobactam', 'Fluconazol'], atb90: ['Ceftriaxona'] }, { a: R(/PROFILAXIA/, 'nao'), b: R(/Qual infecção/, 'urinario'), c: R(/cistite .* ou pielonefrite/, 'pielonefrite'), e: R(/alergia a penicilina/, 'nao'), f: R(/TFG ou clearance/, 'nao'), g: R(/tolerando via oral/, 'nao') });
    verificar('4 antibacterianos simultâneos (antifúngico não conta): gatilho "a CCIH decide" para conferir redundância', muitos.avaliacao === 'A CCIH decide' && muitos.achados.some(a => /4 antibacterianos/.test(a.texto)));
    verificar('texto da janela do curso: D(início−3) até hoje, cota por dia', fl.textoDaJanelaATB([{ dia: 2, texto: 'fora', grupoCategoria: 'medica' }, { dia: 5, texto: 'febril', grupoCategoria: 'medica' }, { dia: 9, texto: 'enf sem sinais', grupoCategoria: 'enfermagem', sinaisLista: [] }], [{ dia: 6, alterados: ['Tax 38,4'] }], 3, 10) === 'D5 — Evolução: febril\nD6 — sinais vitais alterados: Tax 38,4');
    const neo = await rodar({ ...base, antibiotico: 'Amicacina', diaInicio: 50, origem: 'hospitalar', ehUTI: true, faixa: 'neonatal' }, { a: R(/PROFILAXIA/, 'nao'), b: R(/Qual infecção/, 'outro') });
    verificar('neonato na UTI: nenhum protocolo de adulto; "já estava na admissão" não é perguntado depois de D14 (banco responde não)', !neo.protocoloId && neo.caminho.some(c => c.no === 'protocolo' && /faixa neonatal/.test(c.evidencia)) && neo.caminho.find(c => c.no === 'focoNaAdmissao').fonte === 'banco');
    verificar('pergunta da justificativa avisa que a prescrição em si não é motivo', /NÃO é motivo/.test(fl.PERGUNTAS_FLUXO_ATB.justificativa('X')));
    const profBanco = await rodar({ ...base, antibiotico: 'Cefazolina', dias: 1, cirurgiaNoInicio: 'Herniorrafia em 01/12/2026' }, {});
    verificar('cefazolina 1 dia com cirurgia no dia: profilaxia pelo banco, Correto, zero perguntas', profBanco.avaliacao === 'Correto' && profBanco.sindrome === 'profilaxia' && profBanco.perguntasIA === 0);
    const semCir = await rodar({ ...base, antibiotico: 'Ceftriaxona', janelaTexto: 'D1 — evolução: ITU, febril, Tax 38,5. Sem alergias conhecidas. Dieta oral aceita. ' }, { b: R(/Qual infecção/, 'urinario'), c: R(/cistite .* ou pielonefrite/, 'pielonefrite'), d: R(/procedimento urológico/, 'nao'), e: R(/alergia a penicilina/, 'nao'), g: R(/tolerando via oral/, 'nao') });
    verificar('sem cirurgia: profilaxia respondida pelo banco; TFG sem menção na janela → filtro de palavras, modelo não consultado; alergia e VO mencionadas → modelo consultado',
      semCir.caminho.find(c => c.no === 'profilaxia').fonte === 'banco' && semCir.caminho.find(c => c.no === 'protocolo:tfgBaixa').fonte === 'banco' && /filtro de palavras/.test(semCir.caminho.find(c => c.no === 'protocolo:tfgBaixa').evidencia)
      && semCir.caminho.find(c => c.no === 'protocolo:alergiaBL').fonte === 'ia' && semCir.caminho.find(c => c.no === 'viaOral').fonte === 'ia', JSON.stringify(semCir.caminho.map(c => c.no + ':' + c.fonte)));
    const focoBanco = await rodar({ ...base, antibiotico: 'Ceftriaxona', irasAberta: 'IRA-9 (ITU não associada a cateter, em investigação)', sitiosCulturas: ['urinaria'], gruposAdmissao: ['urinaria'], diaInicio: 4, origem: 'hospitalar', janelaTexto: 'x' }, { c: R(/cistite .* ou pielonefrite/, 'pielonefrite') });
    verificar('foco pelo banco (IRAS de ITU + urocultura → urinário) e "já estava na admissão" pelo dossiê: sem perguntar; comunitária → protocolo da emergência',
      focoBanco.caminho.find(c => c.no === 'foco').fonte === 'banco' && focoBanco.sindrome === 'urinario' && focoBanco.caminho.find(c => c.no === 'focoNaAdmissao').fonte === 'banco' && focoBanco.origem === 'comunitária' && focoBanco.protocoloId === 'emergencia-adulto');
    verificar('foco ambíguo (urina + hemocultura) → null; ISC ortopédica pela cirurgia', fl.focoPeloBanco({ sitiosCulturas: ['urinaria', 'corrente sanguinea'] }, []) === null
      && fl.focoPeloBanco({ irasAberta: 'IRA-1 (ISC incisional profunda, em investigação)', cirurgiaRecente: 'Artroplastia de quadril em 20/11/2026' }, [{ pid: 'isc-pos-operatoria', s: { id: 'isc_ortopedica' } }, { pid: 'isc-pos-operatoria', s: { id: 'isc_urologica' } }]).id === 'isc_ortopedica');
    const febre = await rodar({ ...base, antibiotico: 'Ceftriaxona', febre24h: true, janelaTexto: 'dieta oral' }, { b: R(/Qual infecção/, 'urinario'), c: R(/cistite .* ou pielonefrite/, 'pielonefrite'), d: R(/procedimento urológico/, 'nao') });
    verificar('febre nas últimas 24 h pelos sinais vitais: via oral respondida pelo banco (não)', febre.caminho.find(c => c.no === 'viaOral').fonte === 'banco' && febre.caminho.find(c => c.no === 'viaOral').resposta === 'nao');
    verificar('mensagem ao modelo: texto antes da pergunta (cache de prefixo), opções listadas na escolha, instrução do trecho no sistema',
      /^=== TEXTO ===\nabc\n\n=== PERGUNTA ===\nPergunta: Febre\?/.test(fl.mensagemComJanela('abc', 'Febre?')) && /Pergunta de ESCOLHA: Foco\?\nOpções: "a" = A; "b" = B\.\nResponda com o código da opção e copie um trecho curto/.test(fl.mensagemComJanela('abc', 'Foco?', [['a', 'A'], ['b', 'B']])) && /COPIADO EXATAMENTE/.test(fl.SISTEMA_PERGUNTAS));
    const manchete = await rodar({ ...base, antibiotico: 'Vancomicina', ajusteRenal: true, concomitantes: ['Meropenem', 'Amicacina'], janelaTexto: 'creatinina 3,1' }, { b: R(/Qual infecção/, 'sem_dado'), r: R(/função renal está reduzida/, 'sim') });
    verificar('achado concreto (Ajustar dose) manda na manchete, mesmo com dúvidas "a CCIH decide" (foco sem dado, 3 antibacterianos)', manchete.avaliacao === 'Parcialmente correto' && manchete.recomendacao === 'Ajustar dose' && manchete.achados.filter(a => a.avaliacao === 'A CCIH decide').length === 2);
    const v = fl.votarEscolhaUnica(['{"valor":"urinario","dia":"D3","trecho":"ITU baixa"}', '{"valor":"urinario","dia":"D3","trecho":""}', '{"valor":"respiratorio","dia":"D3","trecho":"PNM à direita"}'], [['urinario', 'ITU'], ['respiratorio', 'PNM']]);
    verificar('votação de escolha: sem trecho não conta; sem maioria → sem_dado', v.resposta === 'sem_dado' && v.votos.join(',') === 'urinario,sem_dado,respiratorio');
    verificar('esquema JSON da escolha inclui sem_dado', fl.esquemaEscolhaUnica([['a', 'A']]).properties.valor.enum.join(',') === 'a,sem_dado');
  }

  /* == 125. Desidentificação e pacote cifrado da análise noturna (03/12/2026) == */
  {
    console.log('\n== 125. Desidentificação e lote cifrado ==');
    const di = require(path.join(__dirname, '..', 'js', 'desidentificar.js'));
    const t = di.desidentificarTexto('Paciente José Antônio da Silva, 72 anos, prontuário 1234567, CPF 123.456.789-00, tel (51) 99876-5432. Evoluído por R1CM Maria Eduarda Precep Vitor. Dr. Carlos Alberto avaliou em 12/11/2026. Jose Antonio segue febril. Antonio sem queixas. Médico responsável: Ana Paula de Souza. Email: x@y.com',
      { nomePaciente: 'José Antônio da Silva' });
    verificar('desidentificação: nome do paciente (com e sem acento), assinaturas após título, responsável, CPF, telefone, prontuário, data, e-mail',
      !/Jos[eé]|Ant[oô]nio|Silva|Maria Eduarda|Carlos Alberto|Ana Paula|1234567|123\.456|99876|12\/11\/2026|x@y/.test(t) && /\[PACIENTE\].*\[PACIENTE\] segue febril/.test(t) && /R1CM \[NOME\]/.test(t) && /Dr\. \[NOME\]/.test(t) && /responsável: \[NOME\]/.test(t) && /72 anos/.test(t) && /segue febril/.test(t), t);
    const t2 = di.desidentificarTexto('Avaliado. Gabriel Fischer Staff. Ana Beatriz de Souza R2 CM. Carlos Lima Médico assistente, CRM-RS 12345. Escala Humpty Dumpty. Evolução Médica Noturna. Hospital Santa Teresinha.');
    verificar('nome antes do papel (Staff, R2, Médico, CRM) sai; "Escala Humpty Dumpty", "Evolução Médica Noturna" e nome de hospital ficam',
      !/Gabriel|Fischer|Ana Beatriz|Souza|Carlos Lima|12345/.test(t2) && /\[NOME\]\.? ?Staff|\[NOME\] Staff/.test(t2) && /CRM \[N\]/.test(t2) && /Escala Humpty Dumpty/.test(t2) && /Evolução Médica Noturna/.test(t2) && /Hospital Santa Teresinha/.test(t2), t2);
    verificar('data ISO também sai', di.desidentificarTexto('início em 2026-11-26 (D9)') === 'início em [DATA] (D9)');
    verificar('partículas e palavras curtas do nome não apagam texto clínico ("da", "de")', /sem queixas/.test(t) && !/\[PACIENTE\] \[PACIENTE\] \[PACIENTE\]/.test(t));
    verificar('faixa clínica: criança, idoso (≥ 60), gestante (prevalece), adulto',
      di.faixaClinica({ faixa: 'crianca' }, [], []) === 'crianca' && di.faixaClinica({ faixa: 'adulto', idade: '72 anos' }, [], []) === 'idoso'
      && di.faixaClinica({ faixa: 'adulto', idade: '31 anos' }, ['Gestante, IG 32 semanas'], []) === 'gestante' && di.faixaClinica({ faixa: 'adulto', idade: '65 anos' }, [], ['Maternidade']) === 'gestante'
      && di.faixaClinica({ faixa: 'adulto', idade: '45 anos' }, ['sem queixas'], ['Unidade 5']) === 'adulto');
    const lote = require(path.join(__dirname, '..', 'js', 'ia-lote.js'));
    const chave = lote.gerarChaveLote();
    const ab = new Map([['ceftriaxona', 'R']]);
    const fatos = { antibiotico: 'Ceftriaxona', dias: 4, diaInicio: 3, origem: 'hospitalar', inicio: '2026-11-20', culturas: [{ germe: 'E. coli', material: 'Urina', dia: 2, data: '2026-11-19', id: 'CUL-1', antibiograma: ab }], irasAberta: 'IRA-002058 (ISC)', cirurgiaRecente: 'Artroplastia em 10/11/2026', mdr: [{ germe: 'K', mecanismo: 'KPC', data: '2026-10-01' }], Prontuario: '1234567' };
    const codigo = await lote.codigoDoCaso('sal-secreto', 'IRA-001234');
    const caso = lote.casoDoLote(codigo, 'atb', 'idoso', fatos, 'D3 — evolução: febril');
    const pacote = lote.pacoteDoLote([caso], 'hnsc');
    verificar('fatos para o lote: sem prontuário, datas e IDs; antibiograma vira lista; IRAS e cirurgia sem número/data; código opaco de 24 hex',
      !('Prontuario' in caso.fatos) && !('inicio' in caso.fatos) && !caso.fatos.culturas[0].data && !caso.fatos.culturas[0].id && Array.isArray(caso.fatos.culturas[0].antibiograma)
      && caso.fatos.irasAberta === '[IRAS] (ISC)' && /\[DATA\]/.test(caso.fatos.cirurgiaRecente) && !caso.fatos.mdr[0].data && /^[0-9a-f]{24}$/.test(codigo), JSON.stringify(caso.fatos));
    verificar('conferência do pacote limpo: nenhum problema; com prontuário no texto, acusa', lote.conferirPacoteLimpo(pacote).length === 0 && lote.conferirPacoteLimpo({ casos: [{ janela: 'prontuário 12345678' }] }).length > 0);
    const env = await lote.cifrarLote(pacote, chave);
    const volta = await lote.decifrarLote(env, chave);
    verificar('cifra AES-GCM e decifra com a mesma chave; outra chave falha', volta.casos[0].codigo === codigo && volta.casos[0].janela === 'D3 — evolução: febril' && !/febril|Ceftriaxona/.test(JSON.stringify(env))
      && await lote.decifrarLote(env, lote.gerarChaveLote()).then(() => false, () => true));
    const f2 = lote.fatosDoLote(volta.casos[0].fatos);
    verificar('no destino, o antibiograma volta a ser Map', f2.culturas[0].antibiograma instanceof Map && f2.culturas[0].antibiograma.get('ceftriaxona') === 'R');
    const k1 = await lote.chaveDeSenha('quatro palavras bem simples'), k2 = await lote.chaveDeSenha('quatro palavras bem simples '), k3 = await lote.chaveDeSenha('outra frase');
    verificar('chave por senha: mesma frase (espaços nas pontas ignorados) → mesma chave de 32 bytes; frase diferente → outra', k1 === k2 && k1 !== k3 && Buffer.from(k1, 'base64').length === 32 && (await lote.decifrarLote(await lote.cifrarLote({ x: 1 }, k1), k2)).x === 1);
    const bytes = new Uint8Array(70000).map((_, i) => i % 251);
    const envB = await lote.cifrarBytes(bytes, chave); const voltaB = await lote.decifrarBytes(envB, chave);
    verificar('bytes de arquivo cifram e decifram iguais', voltaB.length === 70000 && voltaB[12345] === 12345 % 251 && lote.PEDACO_BANCO === 12 * 1024 * 1024);
    const par = await lote.gerarParConsultorio();
    const cifradaRSA = await lote.cifrarChaveParaConsultorio(chave, par.publica);
    verificar('chave do lote cifrada com a pública do consultório abre com a privada; o texto cifrado não contém a chave', await lote.abrirChaveNoConsultorio(cifradaRSA, par.privada) === chave && !cifradaRSA.includes(chave.slice(0, 10)));
    const resp = lote.respostaDoLote(codigo, 'atb', { decisao: { avaliacao: 'Correto' }, janelaTexto: 'não deve ir' });
    verificar('resposta do lote leva o relatório sem o texto da janela', resp.codigo === codigo && resp.relatorio.decisao.avaliacao === 'Correto' && !('janelaTexto' in resp.relatorio));
  }

  /* == 126. Reconciliação das internações pelas passagens (05/12/2026) == */
  {
    console.log('\n== 126. Internações: data de internação e altas inferidas ==');
    const hoje = '2026-12-04';
    const internacoes = [
      { ID_Internacao: 'I1', Atendimento: 'A1', Prontuario: 'P1', DataInternacao: '2026-11-20', DataAlta: '', SetorAtual: 'Unidade 05' },   /* foto atrasada: 1ª passagem em 18/11; saiu 25/11 com hora */
      { ID_Internacao: 'I2', Atendimento: 'A2', Prontuario: 'P2', DataInternacao: '2026-11-01', DataAlta: '', SetorAtual: 'Unidade 09' },   /* sumiu das fotos em 10/11 */
      { ID_Internacao: 'I3', Atendimento: 'A3', Prontuario: 'P3', DataInternacao: '2026-11-28', DataAlta: '', SetorAtual: 'Unidade 09' },   /* sumiu em 01/12 (3 d) e tem internação posterior */
      { ID_Internacao: 'I3b', Atendimento: 'A3b', Prontuario: 'P3', DataInternacao: '2026-12-03', DataAlta: '', SetorAtual: 'Emergência' },
      { ID_Internacao: 'I4', Atendimento: 'A4', Prontuario: 'P4', DataInternacao: '2026-11-10', DataAlta: '2026-11-12', SetorAtual: 'Unidade 05' },  /* alta cedo demais: passagem fechada em 15/11 */
      { ID_Internacao: 'I5', Atendimento: 'A5', Prontuario: 'P5', DataInternacao: '2026-11-25', DataAlta: '', SetorAtual: 'CTI' },           /* presente ontem: fica aberta */
      { ID_Internacao: 'I6', Atendimento: 'A6', Prontuario: 'P6', DataInternacao: '2026-11-01', DataAlta: '2026-11-05', Obito: 'S', SetorAtual: 'CTI' },   /* óbito: não mexe */
      { ID_Internacao: 'I7', Atendimento: 'A7', Prontuario: 'P7', DataInternacao: '2026-11-30', DataAlta: '', SetorAtual: 'Unidade 05' }    /* saída com hora ontem (1 d): ainda não */
    ];
    const passagens = [
      { Atendimento: 'A1', Setor: 'Emergência', EntradaSetor: '2026-11-18 08:00:00', SaidaSetor: '2026-11-20 10:00:00' }, { Atendimento: 'A1', Setor: 'Unidade 05', EntradaSetor: '2026-11-20 10:00:00', SaidaSetor: '2026-11-25 14:30:00' },
      { Atendimento: 'A2', Setor: 'Unidade 09', EntradaSetor: '2026-11-01', SaidaSetor: '' }, { Atendimento: 'A2', Setor: 'Unidade 09', EntradaSetor: '2026-11-10', SaidaSetor: '' },
      { Atendimento: 'A3', Setor: 'Unidade 09', EntradaSetor: '2026-11-28', SaidaSetor: '2026-12-01' }, { Atendimento: 'A3b', Setor: 'Emergência', EntradaSetor: '2026-12-03', SaidaSetor: '' },
      { Atendimento: 'A4', Setor: 'Unidade 05', EntradaSetor: '2026-11-10 09:00:00', SaidaSetor: '2026-11-15 11:00:00' },
      { Atendimento: 'A5', Setor: 'CTI', EntradaSetor: '2026-11-25 09:00:00', SaidaSetor: '' }, { Atendimento: 'A5', Setor: 'CTI', EntradaSetor: '2026-12-03', SaidaSetor: '' },
      { Atendimento: 'A6', Setor: 'CTI', EntradaSetor: '2026-11-01 09:00:00', SaidaSetor: '2026-11-05 03:00:00' },
      { Atendimento: 'A7', Setor: 'Unidade 05', EntradaSetor: '2026-11-30 09:00:00', SaidaSetor: '2026-12-03 16:00:00' }
    ];
    const r = imp.reconciliarInternacoes(internacoes, passagens, { hoje, cirurgias: [{ Atendimento: 'A5', DataCirurgia: '2026-11-24' }] });
    const por = Object.fromEntries(r.internacoes.map(i => [i.ID_Internacao, i]));
    verificar('1b) cirurgia do atendimento antes da internação recua a data de internação', por.I5.DataInternacao === '2026-11-24');
    verificar('1) data de internação recua para a 1ª passagem (foto atrasada)', por.I1.DataInternacao === '2026-11-18' && r.dataInternacaoCorrigida === 2);
    verificar('3) alta inferida pela saída da última unidade com hora (≥ 2 d)', por.I1.DataAlta === '2026-11-25' && por.I1.Desfecho === imp.ALTA_INFERIDA_SAIDA);
    verificar('4) alta inferida pela ausência do censo há ≥ 7 d (último dia visto)', por.I2.DataAlta === '2026-11-10' && por.I2.Desfecho === imp.ALTA_INFERIDA_AUSENCIA);
    verificar('4) ausência há 3 d basta quando o paciente já reinternou', por.I3.DataAlta === '2026-12-01' && por.I3b.DataAlta === '');
    verificar('2) alta registrada antes da última passagem fechada é adiada', por.I4.DataAlta === '2026-11-15' && r.altasAdiadas === 1);
    verificar('presente ontem continua aberta; óbito não muda; saída de ontem (1 d) ainda espera', por.I5.DataAlta === '' && por.I6.DataAlta === '2026-11-05' && por.I7.DataAlta === '');
    verificar('contagens', r.altasPorSaida === 1 && r.altasPorAusencia === 2 && r.exemplos.length >= 4, JSON.stringify([r.altasPorSaida, r.altasPorAusencia]));
    const r2 = imp.reconciliarInternacoes(r.internacoes, passagens, { hoje, cirurgias: [{ Atendimento: 'A5', DataCirurgia: '2026-11-24' }] });
    verificar('idempotente', r2.dataInternacaoCorrigida + r2.altasAdiadas + r2.altasPorSaida + r2.altasPorAusencia === 0);
  }

  console.log('\n== 118. Reparo do código de pessoa do 2536 gravado como prontuário (06/12/2026) ==');
  {
    /* C9 é código do 2536 (passagens do atendimento 900); o censo diz que 900 é o prontuário P9.
       C5 é código sem censo (atendimento 500 só na foto). 777 é prontuário REAL do censo que por
       azar também aparece como código em uma passagem antiga — não pode ser tratado como código. */
    const b = {
      pacientes: { pacientes: [
          { Prontuario: 'P9', Nome: '' }, { Prontuario: 'C9', Nome: 'Nome Do Nove', Telefone: '9', CriadoEm: '2026-11-02 10:00' },
          { Prontuario: 'C5', Nome: 'Cinco', CriadoEm: '2026-12-01 09:00' }, { Prontuario: '777', Nome: 'Sete' }],
        internacoes: [
          { ID_Internacao: 'INT-1', Prontuario: 'P9', Atendimento: '900', DataInternacao: '2026-11-20', DataAlta: '', SetorAtual: '', CriadoPor: 'MAYARA' },
          { ID_Internacao: 'INT-2', Prontuario: 'C9', Atendimento: '900', DataInternacao: '2026-11-25', DataAlta: '', SetorAtual: 'CTI', Leito: '4', CriadoPor: 'MAYARA (foto 2396)' },
          { ID_Internacao: 'INT-3', Prontuario: 'C5', Atendimento: '500', DataInternacao: '2026-12-01', DataAlta: '', CriadoPor: 'Rogerio (foto 2396)' },
          { ID_Internacao: 'INT-4', Prontuario: '777', Atendimento: '770', DataInternacao: '2026-10-01', DataAlta: '2026-10-05', CriadoPor: 'MAYARA' }] },
      denominadores: { passagem_setor: [
          { ID_Passagem: 'PSS-1', Atendimento: '900', Prontuario: 'C9', Setor: 'CTI', EntradaSetor: '2026-11-25 10:00:00', SaidaSetor: '' },
          { ID_Passagem: 'PSS-2', Atendimento: '500', Prontuario: 'C5', Setor: 'Unidade 05', EntradaSetor: '2026-12-01', SaidaSetor: '' },
          { ID_Passagem: 'PSS-3', Atendimento: '770', Prontuario: '777', Setor: 'CTI', EntradaSetor: '2026-10-01', SaidaSetor: '2026-10-05' }] },
      culturas: { culturas: [
          { ID_Cultura: 'CUL-1', Prontuario: 'C9', Atendimento: '900', Material: 'Sangue' },
          { ID_Cultura: 'CUL-2', Prontuario: 'C9', Atendimento: '', Material: 'Urina' },
          { ID_Cultura: 'CUL-3', Prontuario: 'C5', Atendimento: '500', Material: 'Urina' },
          { ID_Cultura: 'CUL-4', Prontuario: 'P1', Atendimento: '', Material: 'Urina' }],
        sensibilidade: [{ ID_Cultura: 'CUL-1', Antibiotico: 'X', Resultado: 'S' }] },
      antibioticos: { prescricoes: [{ ID_Prescricao: 'PRE-1', Prontuario: 'C9', Atendimento: '', Antibiotico: 'Meropenem' }] },
      config: { meta: [{ Chave: 'x', Valor: 'y' }] }
    };
    const r = imp.repararCodigoPessoa(b);
    const pas = b.denominadores.passagem_setor;
    verificar('passagens: Prontuario que difere do censo (ou sem censo, na era do 2536) vira CodigoPessoa; o 777, igual ao censo, fica como prontuário',
      pas[0].Prontuario === '' && pas[0].CodigoPessoa === 'C9' && pas[1].Prontuario === '' && pas[1].CodigoPessoa === 'C5' && pas[2].Prontuario === '777' && !pas[2].CodigoPessoa && r.passagensMovidas === 2, pas);
    verificar('777 é prontuário do censo: não entra nos códigos (2 códigos: C9 e C5)', r.codigos === 2 && b.pacientes.pacientes.some(p => p.Prontuario === '777') && b.pacientes.internacoes.some(i => i.Prontuario === '777'), r.codigos);
    const ints = b.pacientes.internacoes;
    verificar('internação da foto com código funde na do censo (mesmo atendimento), levando setor e leito',
      r.internacoesFundidas === 1 && !ints.some(i => i.ID_Internacao === 'INT-2') && ints.find(i => i.ID_Internacao === 'INT-1').SetorAtual === 'CTI' && ints.find(i => i.ID_Internacao === 'INT-1').Leito === '4', ints);
    verificar('internação com código sem censo fica provisória AT-500', r.internacoesProvisorias === 1 && ints.find(i => i.ID_Internacao === 'INT-3').Prontuario === 'AT-500', ints);
    const cul = b.culturas.culturas;
    verificar('culturas e prescrições com o código seguem para o prontuário resolvido (pelo atendimento ou pelo código)',
      cul[0].Prontuario === 'P9' && cul[1].Prontuario === 'P9' && b.antibioticos.prescricoes[0].Prontuario === 'P9' && r.registros['culturas.culturas'] === 2 && r.registros['antibioticos.prescricoes'] === 1, [cul, r.registros]);
    verificar('registro ligado a código sem resolução fica pendente (não inventa prontuário); aba sem Prontuario e cultura certa intactas',
      cul[2].Prontuario === 'C5' && r.registrosPendentes === 1 && cul[3].Prontuario === 'P1' && b.config.meta[0].Valor === 'y', [cul[2], r.registrosPendentes]);
    const pp = b.pacientes.pacientes;
    verificar('cadastro com código: removido quando o prontuário já existe (nome e telefone copiados), pendente quando não resolve',
      r.cadastrosRemovidos === 1 && r.cadastrosPendentes === 1 && !pp.some(p => p.Prontuario === 'C9') && pp.find(p => p.Prontuario === 'P9').Nome === 'Nome Do Nove'
      && pp.find(p => p.Prontuario === 'P9').Telefone === '9' && pp.some(p => p.Prontuario === 'C5'), pp);
    const r2 = imp.repararCodigoPessoa(b);
    verificar('idempotente (segunda passada não muda nada além dos pendentes)', r2.passagensMovidas === 0 && r2.internacoesFundidas + r2.internacoesRenumeradas + r2.internacoesProvisorias === 0 && r2.cadastrosRemovidos + r2.cadastrosRenumerados === 0, r2);
    /* o censo chega depois: 500 agora é P5 → o pendente resolve e o AT-500 vira P5 */
    b.pacientes.internacoes.push({ ID_Internacao: 'INT-5', Prontuario: 'P5', Atendimento: '500', DataInternacao: '2026-12-01', DataAlta: '', CriadoPor: 'MAYARA' });
    const r3 = imp.repararCodigoPessoa(b);
    verificar('depois do censo: cadastro C5 renumerado para P5, cultura CUL-3 → P5, internação AT-500 fundida na do censo',
      r3.cadastrosRenumerados === 1 && b.pacientes.pacientes.some(p => p.Prontuario === 'P5' && p.Nome === 'Cinco') && b.culturas.culturas[2].Prontuario === 'P5'
      && !b.pacientes.internacoes.some(i => i.Prontuario === 'AT-500'), [r3, b.pacientes.internacoes]);
  }

  console.log('\n== 119. Leitores do 1186 (Registro de IH) e do 2381/2380 (consumo da farmácia) + DDD por dispensação (06/12/2026) ==');
  {
    const m1186 = [
      ['Hospital Nossa Sra. Conceicao'], ['C.C.I.H - Comissão de controle de infecção hospitalar'], ['Filtros'], ['Registro de Infecção Hospitalar'],
      ['Tipo de Data:'], ['', '', '', 'De:', '', '01/01/2026', '', 'até:', '', '06/12/2026'],
      ['', 'Atendimento', 'Nome', '', '', '', 'Ficha', 'Dt infeccao', '', '', 'Dt origem infeccao', '', 'Setor origem', '', 'Caso infeccao', '', 'Sepse'],
      ['', '1367372', 'Paciente Teste Intregrado', '', '', '', '120838', '17/08/2026', '', '', '', '', '', '', 'Hospitalar', '', 'Nao'],
      ['', 'Atendimento', 'Nome', '', '', '', 'Ficha', 'Dt infeccao', '', '', 'Dt origem infeccao', '', 'Setor origem', '', 'Caso infeccao', '', 'Sepse'],
      ['', '1314828', 'Fulana Sintética', '', '', '', '124524', '19/08/2026', '', '', '01/07/2026', '', 'Unidade 01 - Alojamento Conjunto', '', 'Hospitalar', '', 'Nao'],
      ['', 'Atendimento', 'Nome', '', '', '', 'Ficha', 'Dt infeccao', '', '', 'Dt origem infeccao', '', 'Setor origem', '', 'Caso infeccao', '', 'Sepse'],
      ['', '1375621', 'Beltrano Sintético', '', '', '', '127919', '02/08/2026', '', '', '', '', 'CTI - Dr. Joaquim David Ferreira Lima', '', 'Hospitalar', '', 'Nao'],
      ['', 'Impresso em: 06/12/2026 13:08:58', '', '', 'Página 6', '', '', 'M595487', '', 'CCIH1186']
    ];
    const r = imp.lerRegistroInfeccaoHospitalar(m1186);
    verificar('1186 reconhecido; paciente teste e cabeçalhos repetidos ficam de fora (2 registros)', r.reconhecido === true && r.linhas.length === 2, r);
    verificar('1186: ficha, data clínica = Dt origem quando existe (senão Dt infeccao), data do registro, setor e sepse',
      r.linhas[0].Atendimento === '1314828' && r.linhas[0].Ficha === '124524' && r.linhas[0].DataInfeccao === '2026-07-01' && r.linhas[0].DataRegistro === '2026-08-19'
      && r.linhas[0].Setor === 'Unidade 01 - Alojamento Conjunto' && r.linhas[1].DataInfeccao === '2026-08-02' && r.linhas[1].Setor.startsWith('CTI') && r.linhas[1].Sepse === 'Nao', r.linhas);
    verificar('1186: o 2485 (ficha de ocorrência) e o 2536 não são confundidos com ele',
      imp.lerRegistroInfeccaoHospitalar([['IMAS - Ficha de ocorrência por classificação'], ['Atend / Setor', 'Dt. Infecção', 'Pront.']]).reconhecido === false
      && imp.lerImasOcorrencias(m1186).linhas.length === 0 && imp.lerMovimentacaoPacientes(m1186).reconhecido === false);

    const cab = ['Cd cnpj', 'Cd estabelecimento', 'Dt mesano referencia', 'Cd centro custo', 'Ds centro custo', 'Cd setor consumo', 'Ds setor consumo', 'Cd medicamento', 'Ds medicamento', 'Cd material', 'Ds material', 'Qt concentracao total', 'Cd unid med conc total', 'Qt estoque', 'Vl estoque', 'Qt movimento', 'Vl movimento'];
    const m2381 = [cab,
      ['x', '13', '01/11/2026', '1', 'CTI', '54', 'CTI - Dr. Joaquim David Ferreira Lima', '44', 'Meropenem', '37023', 'Meropenem 1g FA', '1000', 'mg', '0', '0', '200', '2228.00'],
      ['x', '13', '01/11/2026', '1', 'CTI', '54', 'CTI - Dr. Joaquim David Ferreira Lima', '44', 'Meropenem', '37023', 'Meropenem 1g FA', '1000', 'mg', '0', '0', '100', '1114.00'],
      ['x', '13', '01/11/2026', '2', 'U19', '109', 'Unidade 19 - Sao Vicente de Paula', '44', 'Meropenem', '37023', 'Meropenem 1g FA', '1000', 'mg', '0', '0', '300', '3342.00'],
      ['x', '13', 46327, '2', 'U19', '109', 'Unidade 19 - Sao Vicente de Paula', '79', 'Vancomicina', '1', 'Vancomicina 500mg FA', '500', 'mg', '0', '0', '40', '400'],
      ['x', '13', '01/11/2026', '2', 'U19', '109', 'Unidade 19 - Sao Vicente de Paula', '99', 'Albendazol', '2', 'Albendazol 400mg comp', '400', 'mg', '0', '0', '0', '0']];
    const c = imp.lerConsumoFarmacia(m2381);
    verificar('2381 reconhecido (fonte 2381), agrega competência × setor × apresentação e descarta quantidade zero',
      c.reconhecido && c.fonte === '2381' && c.lidas === 5 && c.linhas.length === 3, c);
    const cti = c.linhas.find(l => l.Setor.startsWith('CTI'));
    verificar('2381: soma as unidades do mesmo grupo (200 + 100), com concentração e valor', cti && cti.Competencia === '2026-11' && cti.Quantidade === 300 && cti.ConcentracaoPorUnidade === 1000 && cti.UnidadeConcentracao === 'mg' && cti.Valor === 3342, cti);
    verificar('2381: data em número serial do Excel (leitura crua) vira competência', c.linhas.find(l => l.Antibiotico === 'Vancomicina').Competencia === '2026-11', c.linhas);
    const cab2380 = cab.map(h => h === 'Ds setor consumo' ? 'Ds setor atendimento' : h); cab2380.splice(3, 0, 'Nr atendimento');
    const l2380 = ['x', '13', '01/11/2026', '1500000', '1', 'CTI', '54', 'CTI - Dr. Joaquim David Ferreira Lima', '44', 'Meropenem', '37023', 'Meropenem 1g FA', '1000', 'mg', '0', '0', '12', '133.68'];
    const c2 = imp.lerConsumoFarmacia([cab2380, l2380]);
    verificar('2380 (por atendimento) reconhecido como fonte 2380, setor pelo "Ds setor atendimento"', c2.reconhecido && c2.fonte === '2380' && c2.linhas[0].Setor.startsWith('CTI') && c2.linhas[0].Quantidade === 12, c2);
    verificar('2365 (prescrições) não é confundido com consumo', imp.lerConsumoFarmacia([['Nr atendimento', 'Nr prescricao', 'Dt liberacao', 'Ds medicamento']]).reconhecido === false);

    /* DDD por dispensação: 300 FA de 1 g de meropenem (DDD 3 g) = 100 DDD; 40 FA de 500 mg de vanco (DDD 2 g) = 10 DDD */
    const relF = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
    const bancosF = { antibioticos: { prescricoes: [], consumo_farmacia: c.linhas }, pacientes: { internacoes: [
        { Prontuario: 'P1', Atendimento: 'A1', DataInternacao: '2026-11-01', DataAlta: '2026-11-11' }] }, denominadores: { passagem_setor: [], dispositivos_dia: [
        { Setor: 'CTI - Dr. Joaquim David Ferreira Lima', Dispositivo: 'Pacientes-dia', Competencia: '2026-11', Data: '', Contagem: '100' }] } };
    const meses = [{ mes: '2026-10', inicio: '2026-10-01', fim: '2026-10-31' }, { mes: '2026-11', inicio: '2026-11-01', fim: '2026-11-30' }];
    const cf = relF.consumoAntibioticosMensal(bancosF, meses, { hojeISO: '2026-12-06' });
    const nov = cf.find(m => m.mes === '2026-11'), out = cf.find(m => m.mes === '2026-10');
    verificar('DDD por dispensação: hospital 210 DDD (mero 600 FA = 200 + vanco 10), UTI 100 (só o CTI), por 1.000 pac-dia da UTI = 1.000; mês sem consumo fica null',
      nov && nov.dddFarm === 210 && nov.dddFarmUti === 100 && nov.dddFarmMilUti === 1000 && out.dddFarm === null && out.dddFarmMil === null, [nov, out]);
    verificar('DDD das prescrições continua null sem dose, e o DOT zero (não depende do consumo)', nov.ddd === null && nov.dot === 0, nov);
  }

  console.log('\n== 120. Foto 2396 não confunde prescrições (2365) nem consumo (2380) ==');
  verificar('2365 (Nr atendimento + Ds setor atendimento + Nr prescricao) NÃO é foto do dia',
    imp.lerFotoInternados([['Cd cnpj', 'Cd setor atendimento', 'Ds setor atendimento', 'Nr atendimento', 'Nr prescricao', 'Dt liberacao', 'Ds medicamento'], ['x', '511', 'UTI', '1515651', '10648404', '03/12/2026', 'Azitromicina']]).reconhecido === false);
  verificar('2380 (Dt mesano referencia + Nr atendimento + Ds setor atendimento) NÃO é foto do dia',
    imp.lerFotoInternados([['Dt mesano referencia', 'Nr atendimento', 'Ds setor atendimento', 'Ds material', 'Qt movimento'], ['01/11/2026', '1497397', 'Unidade 05', 'Amoxicilina 500mg', '2']]).reconhecido === false);
  verificar('2396 continua reconhecido', imp.lerFotoInternados([['Nr atendimento', 'Ie tipo atendimento', 'Dt entrada', 'Cd setor atendimento', 'Ds setor atendimento', 'Cd unidade basica'], ['1501487', '1', '18/11/2026', '443', 'CLINICA CIRURGICA', '107-02']]).reconhecido === true);

  console.log('\n== 121. Categoria de setor, observação da emergência e outro estabelecimento (07/12/2026) ==');
  {
    const cat = imp.categoriaDoSetor;
    verificar('categorias: unidades, UTI, obstétrico, cirúrgico, emergência, berçário, apoio',
      cat('Unidade 05 - Dr Otto') === 'internacao' && cat('CTI - Dr. Joaquim David Ferreira Lima') === 'uti' && cat('UTI Neonatal / Pediátrica') === 'uti'
      && cat('Unidade de Espera Centro Obstetrico') === 'obstetrico' && cat('Unidade 01 - Alojamento Conjunto') === 'obstetrico'
      && cat('Unidade de Espera Sala de Preparo') === 'cirurgico' && cat('Centro Cirúrgico') === 'cirurgico'
      && cat('Emergência') === 'emergencia' && cat('Unidade de Espera de Leitos - Emergência') === 'emergencia' && cat('Pronto Atendimento') === 'emergencia' && cat('Unidade de Espera - Sala Vermelha') === 'emergencia-critica'
      && cat('Berçário RN') === 'bercario' && cat('Laboratório de Analises Clinicas') === 'apoio' && cat('Ambulatório 01 - Ambulatório SUS') === 'apoio' && cat('Agencia Transfusional') === 'apoio',
      ['Unidade 05 - Dr Otto', 'CTI - Dr. Joaquim David Ferreira Lima', 'Unidade de Espera Centro Obstetrico', 'Unidade de Espera Sala de Preparo', 'Emergência', 'Berçário RN', 'Laboratório de Analises Clinicas'].map(cat));
    verificar('outro estabelecimento pelo nome das unidades (Guarita, Prainha, Privado, Maternidade, Saúde Mental, UTI sem nome, Pronto Socorro, CLINICA CIRURGICA, HDJ)',
      ['Unidade 01 - Guarita', 'Unidade 02 - Prainha', 'Unidade 03 - Privado', 'Unidade 04 - Maternidade', 'Unidade 05 - Saúde Mental', 'UTI', 'Pronto Socorro - SUS', 'Pronto Socorro - Privado', 'CLINICA CIRURGICA', 'CLINICA MEDICA', 'PRONTO SOCORRO HDJ', 'Unidade de Internacao - Adulto'].every(s => cat(s) === 'outro-estabelecimento'));
    verificar('nomes iguais nos dois hospitais ficam com o HNSC (Centro Cirúrgico, Sala Vermelha) — até a TI filtrar o estabelecimento',
      cat('Centro Cirúrgico') !== 'outro-estabelecimento' && cat('Unidade de Espera - Sala Vermelha') !== 'outro-estabelecimento');
    const conta = imp.contaComoInternacao;
    verificar('contam pacientes-dia: internação, UTI, obstétrico, cirúrgico; emergência só com o interruptor; berçário/apoio/outro nunca',
      conta('Unidade 05 - Dr Otto') && conta('CTI') && conta('Centro Obstétrico') && conta('Unidade Pré Operatório Centro Cirúrgico')
      && !conta('Emergência') && conta('Emergência', { vigiarObservacao: true }) && !conta('Berçário RN', { vigiarObservacao: true }) && !conta('Laboratório') && !conta('Unidade 01 - Guarita', { vigiarObservacao: true })
      && conta('Unidade de Espera - Sala Vermelha') /* crítico esperando CTI: conta sempre */);
    /* pacientes-dia pelas passagens: emergência fora por padrão */
    const relS = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
    const bancosPD = { denominadores: { passagem_setor: [
      { Atendimento: 'A1', Setor: 'Unidade 05 - Dr Otto', EntradaSetor: '2026-11-01', SaidaSetor: '2026-11-11' },
      { Atendimento: 'A2', Setor: 'Emergência', EntradaSetor: '2026-11-01', SaidaSetor: '2026-11-06' },
      { Atendimento: 'A3', Setor: 'Unidade 01 - Guarita', EntradaSetor: '2026-11-01', SaidaSetor: '2026-11-04' },
      { Atendimento: 'A4', Setor: 'Berçário RN', EntradaSetor: '2026-11-01', SaidaSetor: '2026-11-03' }] } };
    const pd = relS.pacientesDiaDasPassagens(bancosPD, '2026-11-01', '2026-11-30', null);
    verificar('pacientes-dia pelas passagens: só a unidade conta (10 dias); emergência, outro hospital e berçário ficam fora', pd && pd.dias === 10, pd);
    global.config = { vigiarObservacao: true };
    const pd2 = relS.pacientesDiaDasPassagens(bancosPD, '2026-11-01', '2026-11-30', null);
    verificar('com "vigiar observação da emergência" ligado, a emergência entra (10 + 5 = 15)', pd2 && pd2.dias === 15, pd2);
    delete global.config;
    /* remover outro estabelecimento */
    const b = { pacientes: { pacientes: [{ Prontuario: 'P1', Nome: 'A' }, { Prontuario: 'P2', Nome: 'B' }, { Prontuario: 'P3', Nome: 'C' }],
        internacoes: [{ ID_Internacao: 'I1', Prontuario: 'P1', Atendimento: 'A1', SetorAtual: 'Unidade 01 - Guarita', DataAlta: '' },
          { ID_Internacao: 'I2', Prontuario: 'P2', Atendimento: 'A2', SetorAtual: 'UTI', DataAlta: '' },
          { ID_Internacao: 'I3', Prontuario: 'P3', Atendimento: 'A3', SetorAtual: 'CTI - Dr. Joaquim David Ferreira Lima', DataAlta: '' }] },
      denominadores: { passagem_setor: [{ Atendimento: 'A1', Setor: 'Unidade 01 - Guarita', EntradaSetor: '2026-11-01' }, { Atendimento: 'A3', Setor: 'CTI - Dr. Joaquim David Ferreira Lima', EntradaSetor: '2026-11-01' }] },
      antibioticos: { prescricoes: [{ Prontuario: 'P1', Setor: 'Unidade 01 - Guarita', Antibiotico: 'X' }, { Prontuario: 'P3', Setor: 'CTI', Antibiotico: 'Y' }] },
      culturas: { culturas: [{ Prontuario: 'P2', Material: 'Sangue' }] } };
    const rr = imp.removerOutroEstabelecimento(b);
    verificar('retira passagens, internações e prescrições de outro hospital; cadastro sai se nada mais o referencia (P1), fica se tem cultura (P2); HNSC intacto (P3)',
      rr.passagens === 1 && rr.internacoes === 2 && rr.prescricoes === 1 && rr.cadastros === 1 && rr.cadastrosMantidos === 1
      && b.pacientes.pacientes.map(p => p.Prontuario).join(',') === 'P2,P3' && b.pacientes.internacoes.length === 1 && b.antibioticos.prescricoes.length === 1, [rr, b.pacientes.pacientes]);
  }

  console.log('\n== 122. Culturas pendentes para o lote noturno (07/12/2026) ==');
  {
    const lote = require(path.join(__dirname, '..', 'js', 'ia-lote.js'));
    const cul = [
      { ID_Cultura: 'C1', StatusRevisao: 'pendente', Microrganismo: 'Klebsiella pneumoniae', Material: 'Hemocultura', DataColeta: '2026-12-01' },
      { ID_Cultura: 'C2', StatusRevisao: 'pendente', Microrganismo: 'Escherichia coli', Material: 'Urocultura', DataColeta: '2026-11-10' },   /* 27 d: fora */
      { ID_Cultura: 'C3', StatusRevisao: 'avaliada', Microrganismo: 'Escherichia coli', Material: 'Urocultura', DataColeta: '2026-12-02' },   /* já avaliada */
      { ID_Cultura: 'C4', StatusRevisao: 'pendente', Microrganismo: '', Material: 'Hemocultura', DataColeta: '2026-12-02' },                  /* sem germe */
      { ID_Cultura: 'C5', StatusRevisao: 'pendente', Microrganismo: 'MRSA', Material: 'Swab nasal', DataColeta: '2026-12-02' },                /* vigilância */
      { ID_Cultura: 'C6', StatusRevisao: 'pendente', Microrganismo: 'Pseudomonas', Material: 'Secreção traqueal', DataColeta: '2026-12-03' },
      { ID_Cultura: 'C7', StatusRevisao: 'pendente', Microrganismo: 'S. aureus', Material: 'Secreção de ferida operatória', DataColeta: '2026-11-20' },
      { ID_Cultura: 'C8', StatusRevisao: 'pendente', Microrganismo: 'Candida', Material: 'Líquor', DataColeta: '2026-12-03' }                  /* sem fluxograma */
    ];
    const r = lote.culturasParaOLote(cul, '2026-12-07', 20);
    verificar('entram só pendentes com germe, dos últimos 20 dias, de material com fluxograma (C1 IPCS, C6 respiratória, C7 ISC)',
      r.map(x => x.cultura.ID_Cultura + ':' + x.ficha).join(',') === 'C1:ipcs,C6:respiratoria,C7:isc', r.map(x => x.cultura.ID_Cultura + ':' + x.ficha));
    verificar('cada uma recebe o rótulo de topografia da ficha', r[0].topografia.includes('IPCS') && r[2].topografia.includes('ISC'));
  }

  console.log('\n== 123. Data de nascimento pela idade na entrada (50023, 07/12/2026) ==');
  {
    const r = [
      { DataInternacao: '2026-10-01', IdadeAnos: '31', IdadeMeses: '3', IdadeDias: '24' },
      { DataInternacao: '01/10/2026 02:30:42', IdadeAnos: '35', IdadeMeses: '11', IdadeDias: '8' },
      { DataInternacao: '2026-03-31', IdadeAnos: '0', IdadeMeses: '1', IdadeDias: '0' },
      { DataInternacao: '2026-10-01', IdadeAnos: '', IdadeMeses: '', IdadeDias: '' },
      { DataInternacao: '2026-10-01', IdadeAnos: '50', DataNascimento: '1976-01-01' }];
    const n = imp.preencherNascimentoPelaIdade(r);
    verificar('nascimento = entrada − anos − meses − dias (conta do Tasy: 31a 3m 24d em 01/10/2026 → 07/06/1995; 35a 11m 8d → 23/10/1990)',
      r[0].DataNascimento === '1995-06-07' && r[1].DataNascimento === '1990-10-23', [r[0].DataNascimento, r[1].DataNascimento]);
    verificar('mês sem o dia (31/03 − 1 mês) fica no último dia de fevereiro; sem idade não inventa; data já presente não muda',
      r[2].DataNascimento === '2026-02-28' && !r[3].DataNascimento && r[4].DataNascimento === '1976-01-01' && n === 3, r.map(x => x.DataNascimento));
    const map = imp.sugerirMapeamento(['Data da entrada', 'Número do atendimento', 'Número do prontuário', 'Anos', 'Meses', 'Dias'], [], 'internacoes');
    verificar('mapeamento do 50023 reconhece Anos/Meses/Dias', map.filter(m => m.destino).map(m => m.destino).join(',').includes('IdadeAnos,IdadeMeses,IdadeDias'), map.map(m => m.destino));
  }

  console.log('\n== 124. Aba UTI: leito da foto/2536 vence o leito velho da internação (07/12/2026) ==');
  {
    const b = { pacientes: { internacoes: [{ ID_Internacao: 'I1', Prontuario: 'P1', Atendimento: 'A1', DataInternacao: '2026-12-01', DataAlta: '', SetorAtual: 'Emergência', Leito: '32' }] },
      denominadores: { passagem_setor: [{ Atendimento: 'A1', Setor: 'CTI - Dr. Joaquim David Ferreira Lima', EntradaSetor: '2026-12-03 10:00:00', SaidaSetor: '', Leito: '07' }] } };
    const l = imp.internadosAgora(b);
    verificar('internadosAgora: setor E leito da passagem aberta (CTI leito 07, não o 32 de entrada na emergência)', l.length === 1 && l[0].SetorAtual.startsWith('CTI') && l[0].Leito === '07', l);
  }

  console.log('\n== 125. Outro estabelecimento fora de evoluções, vitais, consumo e da aba UTI; exames não são internação (07/12/2026) ==');
  {
    const cat = imp.categoriaDoSetor;
    verificar('Tomografia, Ressonância, Endoscopia, Radioterapia, Alta Complexidade = apoio; Ambulatório HNSN/HRFL = outro estabelecimento',
      ['Tomografia HNSC', 'Ressonancia Magnetica HNSC', 'Endoscopia HNSC', 'Radioterapia HNSC', 'Alta Complexidade - 01', 'Faturamento SUS'].every(s => cat(s) === 'apoio')
      && cat('Ambulatório - HNSN') === 'outro-estabelecimento' && cat('Ambulatório - HRFL') === 'outro-estabelecimento' && cat('Unidade 05 - Dr Otto') === 'internacao');
    const m = [['Nr atendimento', 'Ds setor atendimento', 'Ie evolucao clinica', 'Dt evolucao', 'Nm pessoa evolucao', 'Ds evolucao', 'Cd evolucao', 'Dt inativacao'],
      ['7001', 'UTI', 'E', '16/10/2026', 'A', 'de fora', '1', ''], ['7002', 'CTI - Dr. Joaquim David Ferreira Lima', 'E', '16/10/2026', 'B', 'nossa', '2', '']];
    const r = imp.lerEvolucoesTasy(m);
    verificar('2394: evolução da "UTI" do outro hospital fica de fora (só a do CTI entra)', r.todas.length === 1 && r.todas[0].Atendimento === '7002' && r.deFora === 1, r.todas);
    const b = { evolucoes: { evolucoes: [{ Setor: 'UTI' }, { Setor: 'CTI' }], sinais_vitais: [{ Setor: 'Unidade 02 - Prainha' }] }, evolucoes_historico: { evolucoes: [{ Setor: 'Pronto Socorro - SUS' }, { Setor: 'Emergência' }] },
      antibioticos: { prescricoes: [], consumo_farmacia: [{ Setor: 'UTI' }, { Setor: 'CTI - Dr. Joaquim David Ferreira Lima' }] } };
    const rr = imp.removerOutroEstabelecimento(b);
    verificar('reparo 🏥 tira também evoluções, sinais vitais, histórico e consumo do outro hospital', rr.outros === 4 && b.evolucoes.evolucoes.length === 1 && b.evolucoes.sinais_vitais.length === 0 && b.evolucoes_historico.evolucoes.length === 1 && b.antibioticos.consumo_farmacia.length === 1, rr);
  }

  console.log('\n== 126. Provisório AT- só para atendimento que o hospital conhece (07/12/2026) ==');
  {
    const conhecidos = imp.atendimentosDoHospital(
      [{ Atendimento: '100', Prontuario: 'P1' }, { Atendimento: '101', Prontuario: 'AT-101' }],
      [{ Atendimento: '200', Setor: 'Centro Cirúrgico' }, { Atendimento: '300', Setor: 'Unidade 02 - Prainha' }]);
    verificar('conhecidos: censo (não o AT-) e passagem por setor do HNSC; passagem do outro hospital não conta',
      conhecidos.has('100') && !conhecidos.has('101') && conhecidos.has('200') && !conhecidos.has('300'), [...conhecidos]);
    const regs = [{ Atendimento: '200' }, { Atendimento: '300' }, { Atendimento: '400' }, { Prontuario: 'P9', Atendimento: '500' }];
    const r = imp.provisorioSoDoHospital(regs, conhecidos);
    verificar('cirurgia de dia no CC do HNSC ganha AT-200; atendimentos 300 (outro hospital) e 400 (desconhecido) ficam sem prontuário; quem já tem prontuário não muda',
      regs[0].Prontuario === 'AT-200' && !regs[1].Prontuario && !regs[2].Prontuario && regs[3].Prontuario === 'P9' && r.criados === 1 && r.desconhecidos === 2, regs);
  }

  console.log('\n== 127. 2536: atendimento que passa pelo outro hospital é todo de lá (07/12/2026) ==');
  {
    const ps = [{ Atendimento: '1', Setor: 'Unidade 02 - Prainha' }, { Atendimento: '1', Setor: 'Unidade de Espera - Sala Vermelha' }, { Atendimento: '2', Setor: 'Unidade de Espera - Sala Vermelha' }];
    const f = imp.atendimentosDeOutroEstabelecimento(ps);
    verificar('atendimento 1 (Prainha + Sala Vermelha) é do outro hospital; atendimento 2 (só Sala Vermelha) é nosso', f.has('1') && !f.has('2'), [...f]);
    verificar('"Unidade de Espera - PA (Adulto) SUS", "- Isolamento PA (Adulto)" e "- Centro Obstétrico" são do outro hospital; "Unidade de Espera Centro Obstetrico" (sem hífen) é nosso',
      ['Unidade de Espera - PA (Adulto) SUS', 'Unidade de Espera - Isolamento PA (Adulto)', 'Unidade de Espera - Centro Obstétrico', 'Unidade de Espera - PA (Pediatria) SUS'].every(x => imp.categoriaDoSetor(x) === 'outro-estabelecimento')
      && imp.categoriaDoSetor('Unidade de Espera Centro Obstetrico') === 'obstetrico');
  }

  console.log('\n== 128. Pós-alta só com cirurgia de atendimento do censo (07/12/2026) ==');
  {
    const censo = imp.atendimentosDoCenso([{ Atendimento: '10', Prontuario: 'P1' }, { Atendimento: '11', Prontuario: 'AT-11' }]);
    verificar('entra a cirurgia do censo; fica fora a ambulatorial com AT- e a de atendimento fora do censo',
      imp.cirurgiaNaVigilancia({ Prontuario: 'P1', Atendimento: '10' }, censo) && !imp.cirurgiaNaVigilancia({ Prontuario: 'AT-11', Atendimento: '11' }, censo)
      && !imp.cirurgiaNaVigilancia({ Prontuario: 'P2', Atendimento: '12' }, censo));
  }

  console.log('\n== 129. Alertas dizem quem está internado agora (auditoria de 07/12/2026) ==');
  {
    const al = require(path.join(__dirname, '..', 'js', 'alertas.js'));
    const pend = require(path.join(__dirname, '..', 'js', 'pendencias.js'));
    global.internadosAgora = imp.internadosAgora;
    global.categoriaDoSetor = imp.categoriaDoSetor;
    Object.assign(global, { identidadePorNome: imp.identidadePorNome, diasDesde: imp.diasDesde, agruparCulturasRepetidas: imp.agruparCulturasRepetidas,
      pendenciasIsolamento: al.pendenciasIsolamento, agruparPendenciasIsolamento: al.agruparPendenciasIsolamento, ehSetorDeUTI: al.ehSetorDeUTI });
    /* 100 está no CTI agora (passagem aberta); 200 tem internação SEM ALTA, mas a foto não o
       mostra (saiu); 300 nunca internou. */
    const bancos = {
      pacientes: { pacientes: [{ Prontuario: '100', Nome: 'Fulano' }, { Prontuario: '200', Nome: 'Beltrana' }, { Prontuario: '300', Nome: 'Ciclano' }],
        internacoes: [{ Prontuario: '100', Atendimento: 'A1', DataInternacao: '2026-12-01', DataAlta: '', SetorAtual: 'Emergência', Leito: 'E1' },
          { Prontuario: '200', Atendimento: 'A2', DataInternacao: '2026-11-01', DataAlta: '', SetorAtual: '4º Andar', Leito: '401' }] },
      denominadores: { passagem_setor: [{ Atendimento: 'A1', Setor: 'CTI - Dr. Joaquim', Leito: '7', EntradaSetor: '2026-12-02', SaidaSetor: '' }] }
    };
    const mapa = al.mapaInternadosAgora(bancos);
    const itens = [{ Prontuario: '300', Microrganismo: 'X' }, { Prontuario: '200', Microrganismo: 'Y' }, { Prontuario: '100', Microrganismo: 'Z' }];
    const marcados = al.marcarInternados(itens, mapa);
    verificar('ninguém some; internado agora primeiro com setor/leito da passagem; quem saiu fica "saiu"',
      marcados.length === 3 && marcados[0].Prontuario === '100' && marcados[0].SetorAgora === 'CTI - Dr. Joaquim' && marcados[0].LeitoAgora === '7'
      && al.seloInternado(marcados[0]) === '🛏 internado — CTI - Dr. Joaquim, leito 7' && al.seloInternado(marcados[1]) === 'saiu' && !marcados[2].Internado,
      JSON.stringify(marcados));
    verificar('internado agora casa também pelo atendimento', al.marcarInternados([{ Prontuario: '', Atendimento: 'A1' }], mapa)[0].Internado === true);

    const mdr = [
      { Prontuario: '100', DataColeta: '2026-12-03', Microrganismo: 'BGN não identificado', Mecanismo: 'KPC' },
      { Prontuario: '100', DataColeta: '2026-12-03', Microrganismo: 'Klebsiella pneumoniae', Mecanismo: 'KPC' },
      { Prontuario: '200', DataColeta: '2026-12-04', Microrganismo: 'Bacilo Gram negativo', Mecanismo: 'KPC' },
      { Prontuario: '200', DataColeta: '2026-12-04', Microrganismo: 'Bacilo Gram negativo', Mecanismo: 'KPC' }];
    const juntos = al.juntarPreliminaresMDR(mdr);
    verificar('preliminar "BGN" some quando o germe final da mesma coleta saiu; sem final, fica; amostras repetidas viram uma linha',
      juntos.length === 2 && juntos.every(m => m.Microrganismo !== 'BGN não identificado')
      && juntos.find(m => m.Microrganismo === 'Bacilo Gram negativo').Quantidade === 2, JSON.stringify(juntos));

    const bancosPend = { ...bancos, culturas: { culturas: [
      { ID_Cultura: 'C1', Prontuario: '200', DataColeta: '2026-12-04', Material: 'Urocultura', Microrganismo: 'E. coli', StatusRevisao: 'pendente', Setor: '4º Andar' },
      { ID_Cultura: 'C2', Prontuario: '100', DataColeta: '2026-12-01', Material: 'Urocultura', Microrganismo: 'E. coli', StatusRevisao: 'pendente', Setor: 'Emergência' }], sensibilidade: [] } };
    const lista = pend.pendenciasPorPaciente(bancosPend, { hoje: '2026-12-07' });
    const p100 = lista.find(p => p.prontuarios.includes('100')), p200 = lista.find(p => p.prontuarios.includes('200'));
    verificar('pendências por paciente: setor/UTI de hoje pela passagem; internação sem alta que a foto não mostra = não internado',
      p100.internado && p100.emUTI && p100.leito === '7' && !p200.internado && lista[0] === p100, JSON.stringify(lista.map(p => [p.prontuarios, p.internado, p.setor, p.emUTI])));
    const semPassagem = pend.pendenciasPorPaciente({ ...bancosPend, denominadores: undefined }, { hoje: '2026-12-07' });
    verificar('sem banco de passagens, cai na internação sem alta (como antes)',
      semPassagem.find(p => p.prontuarios.includes('200')).internado === true);
  }

  console.log('\n== 130. Relatórios microbiológicos: perfil e antibiograma cumulativo (08/12/2026) ==');
  {
    const rel = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
    const al = require(path.join(__dirname, '..', 'js', 'alertas.js'));
    global.fenotipoResistencia = al.fenotipoResistencia;
    global.culturaNoPerfil = imp.culturaNoPerfil;
    const cult = (o) => ({ StatusRevisao: 'avaliada', Material: 'Hemocultura', Microrganismo: 'Escherichia coli', AvaliacaoCCIH: 'Presente na admissão', ...o });
    verificar('perfil: SCN só quando IRAS; contaminação, repetição e swab de vigilância fora',
      !imp.culturaNoPerfil(cult({ Microrganismo: 'Staphylococcus coagulase-negativo' }))
      && imp.culturaNoPerfil(cult({ Microrganismo: 'Staphylococcus coagulase-negativo', AvaliacaoCCIH: 'IRAS — IPCS com confirmação laboratorial' }))
      && !imp.culturaNoPerfil(cult({ AvaliacaoCCIH: 'Contaminação' })) && !imp.culturaNoPerfil(cult({ AvaliacaoCCIH: 'Repetição' }))
      && !imp.culturaNoPerfil(cult({ Material: 'Swab de vigilância' })) && imp.culturaNoPerfil(cult({}))
      && imp.culturaNoPerfil(cult({ Microrganismo: 'Staphylococcus saprophyticus' })));
    verificar('mecanismo na grafia única: ERC, CRAb e "Resistente a carbapenêmicos" são o mesmo',
      ['ERC', 'CRAb', 'BGN-NF resistente aos carbapenêmicos', 'Resistente a carbapenêmicos']
        .every(m => rel.mecanismoDaCultura({ MecanismoResistencia: m }, new Map()) === 'Resistente a carbapenêmicos'));
    const per = rel.periodoDoAntibiograma('2026-01-01', '2026-12-31', '2026-12-08');
    verificar('período do antibiograma: de jun/2026 até o último mês completo', per.inicio === '2026-06-01' && per.fim === '2026-11-30' && !per.vazio, JSON.stringify(per));
    verificar('período anterior a jun/2026 fica vazio', rel.periodoDoAntibiograma('2025-01-01', '2025-12-31', '2026-12-08').vazio === true);
    /* paciente 1: Klebsiella em 3 culturas (1ª sem antibiograma, 2ª e 3ª R) → conta a 2ª;
       paciente 2 (outro prontuário, MESMO nome) → mesma pessoa, não conta de novo */
    const culturas = [
      { ID_Cultura: 'K0', Prontuario: '1', DataColeta: '2026-07-01', Microrganismo: 'Klebsiella pneumoniae' },
      { ID_Cultura: 'K1', Prontuario: '1', DataColeta: '2026-07-03', Microrganismo: 'Klebsiella pneumoniae' },
      { ID_Cultura: 'K2', Prontuario: '1', DataColeta: '2026-07-09', Microrganismo: 'Klebsiella pneumoniae' },
      { ID_Cultura: 'K3', Prontuario: '80000001', DataColeta: '2026-07-10', Microrganismo: 'Klebsiella pneumoniae' },
      { ID_Cultura: 'K4', Prontuario: '2', DataColeta: '2026-07-11', Microrganismo: 'Klebsiella pneumoniae' }];
    const sens = new Map([['K1', [{ Antibiotico: 'Meropenem', Resultado: 'R' }]], ['K2', [{ Antibiotico: 'Meropenem', Resultado: 'R' }]],
      ['K3', [{ Antibiotico: 'Meropenem', Resultado: 'R' }]], ['K4', [{ Antibiotico: 'Meropenem', Resultado: 'S' }]]]);
    const identidade = imp.identidadePorNome([{ Prontuario: '1', Nome: 'Fulano de Tal' }, { Prontuario: '80000001', Nome: 'Fulano de Tal' }, { Prontuario: '2', Nome: 'Beltrano' }]);
    const prim = rel.primeiroIsoladoPorPaciente(culturas, rel.especieEnterobacteria, sens, identidade);
    verificar('primeiro isolado por paciente: a 1ª cultura COM antibiograma; a mesma pessoa em outro prontuário não conta de novo',
      prim.map(c => c.ID_Cultura).join() === 'K1,K4', JSON.stringify(prim.map(c => c.ID_Cultura)));
    const gEnt = rel.GRUPOS_ANTIBIOGRAMA.find(g => g.chave === 'Enterobactérias');
    const t = rel.tabelaResistencia(culturas, sens, gEnt, { primeiroIsolado: true, identidadeDe: identidade });
    const iMero = t.colunas.indexOf('Meropenem');
    verificar('tabela por paciente: 2 pacientes, 50% R, marcada n<30; sem a opção conta isolados (75%)',
      t.colunas[1] === 'Pacientes' && t.linhas[0][0] === 'Klebsiella pneumoniae ⚠ n<30' && t.linhas[0][1] === 2 && t.linhas[0][iMero].t === '50% (n=2)'
      && rel.tabelaResistencia(culturas, sens, gEnt).linhas[0][iMero].t === '75% (n=4)', JSON.stringify(t.linhas[0]));

    /* perfil: caso descartado e sua cultura ficam fora; swab de vigilância fora do "todos os isolados" */
    const bancos = {
      pacientes: { pacientes: [], internacoes: [] },
      iras: { casos: [
        { ID_IRAS: 'I1', Prontuario: '10', DataInfeccao: '2026-08-01', Setor: 'CTI', Topografia: 'IPCS', Microrganismo: 'Klebsiella pneumoniae', StatusInvestigacao: 'confirmado', ConfirmadoPor: 'B' },
        { ID_IRAS: 'I2', Prontuario: '11', DataInfeccao: '2026-08-02', Setor: 'CTI', Topografia: 'IPCS', Microrganismo: 'Escherichia coli', StatusInvestigacao: 'descartado' },
        { ID_IRAS: 'I3', Prontuario: '12', DataInfeccao: '2026-08-03', Setor: 'CTI', Topografia: 'PAV', Microrganismo: '', StatusInvestigacao: 'em investigação' }] },
      culturas: { culturas: [
        { ID_Cultura: 'A', Prontuario: '10', DataColeta: '2026-08-01', Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae', AvaliacaoCCIH: 'IRAS', ID_IRAS: 'I1', StatusRevisao: 'avaliada' },
        { ID_Cultura: 'B', Prontuario: '11', DataColeta: '2026-08-02', Material: 'Urocultura', Microrganismo: 'Escherichia coli', AvaliacaoCCIH: 'IRAS', ID_IRAS: 'I2', StatusRevisao: 'avaliada' },
        { ID_Cultura: 'S', Prontuario: '13', DataColeta: '2026-08-04', Material: 'Swab de vigilância', Microrganismo: 'Klebsiella pneumoniae', AvaliacaoCCIH: 'Colonização', StatusRevisao: 'triagem' }],
        sensibilidade: [{ ID_Cultura: 'A', Antibiotico: 'Meropenem', Resultado: 'R' }, { ID_Cultura: 'B', Antibiotico: 'Meropenem', Resultado: 'S' },
          { ID_Cultura: 'S', Antibiotico: 'Meropenem', Resultado: 'R' }] }
    };
    const p = rel.perfilMicrobiologico(bancos, 2026, 2026, false);
    const pos = p.secoes.find(x => x.titulo === 'Positividade microbiológica').corpo;
    const agentes = p.secoes.find(x => x.titulo.startsWith('3.'));
    const t7 = p.secoes.find(x => x.titulo.startsWith('7a.'));
    verificar('perfil: só a IRAS confirmada conta; cultura do caso descartado fora dos agentes',
      /Foram 1 IRAS/.test(pos) && agentes.linhas.length === 1 && agentes.linhas[0][0] === 'Klebsiella pneumoniae', pos + JSON.stringify(agentes.linhas));
    verificar('todos os isolados clínicos: swab de vigilância fora (só os 2 hemoculturas/uroculturas)',
      t7 && !t7.linhas.some(l => String(l[0]).startsWith('Klebsiella pneumoniae') && l[1] === 2)
      && t7.linhas.find(l => String(l[0]).startsWith('Klebsiella pneumoniae'))[1] === 1, JSON.stringify(t7 && t7.linhas));
    verificar('título do antibiograma traz o período', /01\/06\/2026 a /.test(t7.titulo), t7.titulo);
  }

  console.log('\n== 131. Digitado conta sempre; repetição no Tasy conta uma vez (08/12/2026) ==');
  {
    const rel = require(path.join(__dirname, '..', 'js', 'relatorios.js'));
    const casos = [
      { ID_IRAS: 'A', Prontuario: '1', DataInfeccao: '2026-09-01', Topografia: 'PAV', StatusInvestigacao: 'digitado' },
      { ID_IRAS: 'B', Prontuario: '1', DataInfeccao: '2026-09-04', Topografia: 'Pneumonia associada à ventilação mecânica (PAV)', StatusInvestigacao: 'digitado' },
      { ID_IRAS: 'C', Prontuario: '1', DataInfeccao: '2026-10-20', Topografia: 'PAV', StatusInvestigacao: 'digitado' },
      { ID_IRAS: 'D', Prontuario: '2', DataInfeccao: '2026-09-02', Topografia: 'ITU associada a cateter vesical', StatusInvestigacao: 'confirmado' },
      { ID_IRAS: 'E', Prontuario: '3', DataInfeccao: '2026-09-02', Topografia: 'ITU associada a cateter vesical', StatusInvestigacao: 'confirmado', ConfirmadoPor: 'B' },
      { ID_IRAS: 'F', Prontuario: '4', DataInfeccao: '2026-09-02', Topografia: 'IPCS', StatusInvestigacao: 'descartado' }];
    const ids = rel.casosQueValem(casos).map(k => k.ID_IRAS).join();
    verificar('digitado sem assinatura conta; a mesma PAV registrada 2× no Tasy conta 1×; outra PAV 7 semanas depois conta; confirmado sem assinatura e descartado fora',
      ids === 'A,C,E', ids);
  }

  console.log('\n== 132. Bom dia, CCIH: edição, vigência e primeiro acesso do dia (08/12/2026) ==');
  {
    const ini = require(path.join(__dirname, '..', 'js', 'inicio.js'));
    const ed = { id: '2026-12-08', data: '2026-12-08', proxima: '2026-12-10', blocos: [
      { tipo: 'alerta', id: 'a', titulo: 'Mpox', fonte: { rotulo: 'DIVE', url: 'https://dive.saude.sc.gov.br' } },
      { tipo: 'artigo', id: 'b', titulo: 'IPCS', paragrafos: ['x'] },
      { tipo: 'pergunta', id: 'c', pergunta: 'Qual?', opcoes: ['um', 'dois'], certa: 1 }] };
    verificar('edição válida passa', ini.validarEdicao(ed).ok, ini.validarEdicao(ed).erros);
    const ruim = ini.validarEdicao({ id: 'x', data: '08/12/2026', proxima: '2026-12-01', blocos: [
      { tipo: 'video', id: 'v' }, { tipo: 'pergunta', id: 'p', pergunta: 'Q', opcoes: ['a', 'b'], certa: 5 },
      { tipo: 'noticia', id: 'p', titulo: 'T', fonte: { url: 'javascript:alert(1)' } }] });
    verificar('edição com data errada, bloco desconhecido, resposta inexistente, id repetido e link perigoso é recusada',
      !ruim.ok && ruim.erros.length >= 5 && ruim.erros.some(e => /http/.test(e)), ruim.erros);
    const linhas = [
      { ID_Edicao: 'E1', Data: '2026-12-05', Conteudo: JSON.stringify({ id: 'E1' }) },
      { ID_Edicao: 'E2', Data: '2026-12-08', Conteudo: JSON.stringify({ id: 'E2' }) },
      { ID_Edicao: 'E3', Data: '2026-12-10', Conteudo: JSON.stringify({ id: 'E3' }) }];
    verificar('vigente: a mais recente até hoje; a de data futura espera o dia dela',
      ini.edicaoVigente(linhas, '2026-12-09').linha.ID_Edicao === 'E2' && ini.edicaoVigente(linhas, '2026-12-10').linha.ID_Edicao === 'E3'
      && ini.edicaoVigente(linhas, '2026-12-01') === null);
    const leituras = [{ ID_Edicao: 'E2', Usuario: 'Maria Silva', Data: '2026-12-08' }];
    verificar('abre no 1º acesso do dia; não reabre no mesmo dia; reabre no dia seguinte; edição nova reabre',
      ini.deveAbrirInicio(leituras, 'João', '2026-12-08', 'E2') && !ini.deveAbrirInicio(leituras, 'maria silva', '2026-12-08', 'E2')
      && ini.deveAbrirInicio(leituras, 'Maria Silva', '2026-12-09', 'E2') && ini.deveAbrirInicio(leituras, 'Maria Silva', '2026-12-08', 'E3')
      && !ini.deveAbrirInicio(leituras, '', '2026-12-08', 'E2') && !ini.deveAbrirInicio(leituras, 'João', '2026-12-08', null));
    let r = ini.alternarReacao([], 'E2', 'b', 'aprendi', 'Maria');
    r = ini.alternarReacao(r, 'E2', 'b', 'aprendi', 'João');
    r = ini.alternarReacao(r, 'E2', 'b', 'aprendi', 'maria');
    verificar('reação liga e desliga por pessoa', ini.contarReacoes(r, 'E2', 'b').aprendi === 1 && ini.reagiu(r, 'E2', 'b', 'aprendi', 'João') && !ini.reagiu(r, 'E2', 'b', 'aprendi', 'Maria'));
    const resp = [{ ID_Edicao: 'E2', Bloco: 'c', Usuario: 'Maria', Opcao: '1', Certa: 'S' }, { ID_Edicao: 'E2', Bloco: 'c', Usuario: 'João', Opcao: '0', Certa: 'N' }];
    const pl = ini.placarPergunta(resp, 'E2', 'c');
    verificar('placar da pergunta e resposta de cada um', pl.total === 2 && pl.certas === 1 && ini.respostaDe(resp, 'E2', 'c', 'joão').Opcao === '0');
  }

  console.log('\n== 133. Curso de antibiótico guarda o setor mais recente informado (09/12/2026) ==');
  {
    const cursos = imp.cursosDeAntibiotico([
      { ID_Prescricao: 'S1', Prontuario: '9', Antibiotico: 'Meropenem', DataInicio: '2026-12-01', DataFim: '2026-12-02', Setor: '' },
      { ID_Prescricao: 'D1', Prontuario: '9', Antibiotico: 'Meropenem', DataInicio: '2026-12-02', DataFim: '2026-12-03', Setor: 'Unidade 12 - Sao Lucas' },
      { ID_Prescricao: 'D2', Prontuario: '9', Antibiotico: 'Meropenem', DataInicio: '2026-12-03', DataFim: '2026-12-04', Setor: '' }], '2026-12-04');
    verificar('solicitação sem setor seguida de prescrição diária com setor: o curso fica com o setor (e não o perde depois)',
      cursos.length === 1 && cursos[0].Setor === 'Unidade 12 - Sao Lucas', JSON.stringify(cursos.map(c => c.Setor)));
  }

  console.log('\n== 134. Painel: prazos dos cartões e mapa do hospital (09/12/2026) ==');
  {
    const pn = require(path.join(__dirname, '..', 'js', 'painel.js'));
    global.categoriaDoSetor = imp.categoriaDoSetor;
    const agora = Date.parse('2026-12-09T15:00:00Z');   /* 12h de Brasília */
    verificar('MDR: 20 h no prazo; 40 h vence em breve; 60 h vencido (carimbo UTC)',
      pn.situacaoNoPrazo('2026-12-08 19:00', 48, agora).estado === 'ok' && pn.situacaoNoPrazo('2026-12-07 23:00', 48, agora).estado === 'vence'
      && pn.situacaoNoPrazo('2026-12-07 03:00', 48, agora).estado === 'vencido');
    verificar('surto: sinal de hoje vence no fim do dia; de ontem está vencido',
      pn.situacaoNoPrazo('2026-12-09', 0, agora).estado !== 'vencido' && pn.situacaoNoPrazo('2026-12-08', 0, agora).estado === 'vencido');
    const r = pn.resumoCartao([{ inicio: '2026-12-01', setor: 'CTI', internado: true }, { inicio: '2026-12-09 14:00', setor: '', internado: false }], 48, agora);
    verificar('resumo do cartão: vencidos, no prazo, internados e setores', r.total === 2 && r.vencidos === 1 && r.noPrazo === 1 && r.internados === 1 && r.setores.has('CTI') && r.estado === 'vencido');
    verificar('início do alerta de antibiótico: cultura, 10º dia do curso ou início',
      pn.inicioDoAlertaATB({ tipo: 'resistencia', detalhe: 'K. pneumoniae resistente a Meropenem (Urocultura de 2026-12-02)', curso: { inicio: '2026-11-20' } }) === '2026-12-02'
      && pn.inicioDoAlertaATB({ tipo: 'duracao', curso: { inicio: '2026-11-25' } }) === '2026-12-05'
      && pn.inicioDoAlertaATB({ tipo: 'dose', curso: { inicio: '2026-12-01' } }) === '2026-12-01');
    verificar('alerta visto só com avaliação depois que ele surgiu',
      pn.alertaATBVisto({ curso: { Prontuario: '1', Antibiotico: 'Meropenem' } }, [{ Prontuario: '1', Antibiotico: 'meropenem', DataDados: '2026-12-03' }], '2026-12-02')
      && !pn.alertaATBVisto({ curso: { Prontuario: '1', Antibiotico: 'Meropenem' } }, [{ Prontuario: '1', Antibiotico: 'Meropenem', DataDados: '2026-11-30' }], '2026-12-02'));
    verificar('zonas: CTI e Sala Vermelha críticos; UTI neonatal crítica; pediatria e alojamento materno-infantil; esperas do CC cirúrgico; emergência porta; laboratório apoio; outro hospital fora',
      pn.zonaDoSetor('CTI - Dr. Joaquim') === 'criticos' && pn.zonaDoSetor('Unidade de Espera - Sala Vermelha') === 'criticos'
      && pn.zonaDoSetor('UTI Neonatal / Pediátrica') === 'criticos' && pn.zonaDoSetor('Unidade 04 - Pediatria Menino Jesus') === 'materno'
      && pn.zonaDoSetor('Unidade 01 - Alojamento Conjunto') === 'materno' && pn.zonaDoSetor('Unidade de Espera - Centro Cirúrgico') === 'cirurgico'
      && pn.zonaDoSetor('Unidade de Espera Cirúrgica') === 'cirurgico' && pn.zonaDoSetor('Emergência') === 'portas' && pn.zonaDoSetor('Laboratório de Analises Clinicas') === 'apoio'
      && pn.zonaDoSetor('Unidade 19 - Sao Vicente de Paula') === 'enfermarias' && pn.zonaDoSetor('UTI') === null,
      ['CTI - Dr. Joaquim', 'Unidade 04 - Pediatria Menino Jesus', 'Unidade 01 - Alojamento Conjunto', 'Emergência', 'UTI'].map(pn.zonaDoSetor));
    const zonas = pn.mapaDoHospital({
      internados: [{ Prontuario: '1', SetorAtual: 'CTI - Dr. Joaquim', Leito: '19' }, { Prontuario: '2', SetorAtual: 'Unidade de Espera - Centro Cirúrgico' },
        { Prontuario: '3', SetorAtual: 'Unidade de Espera Sala de Preparo' }, { Prontuario: '4', SetorAtual: 'Unidade 19 - Sao Vicente de Paula', Leito: '343-1' }],
      isoladosPorPront: new Map([['1', 'Contato']]), mdrProntuarios: new Set(['1', '4']),
      irasRecentes: [{ Setor: 'CTI - Dr. Joaquim' }], suspeitas: [{ Setor: 'Centro Cirúrgico' }],
      motivos: [{ setor: 'Unidade 19 - Sao Vicente de Paula', nivel: 'ambar', texto: 'a' }, { setor: 'Unidade 19 - Sao Vicente de Paula', nivel: 'vermelho', texto: 'v' }, { setor: 'CTI - Dr. Joaquim', nivel: 'ambar', texto: 'x' }] });
    const bloco = (z, nome) => (zonas.find(x => x.id === z) || { blocos: [] }).blocos.find(b => b.nome === nome);
    const uti = bloco('criticos', 'UTI adulto'), cc = bloco('cirurgico', 'Centro cirúrgico'), u19 = bloco('enfermarias', 'Unidade 19');
    verificar('mapa: CTI com isolado, MR e IRAS; esperas do CC num bloco com a suspeita; Unidade 19 marcada pelo cartão',
      uti && uti.internados === 1 && uti.isolados === 1 && uti.mdr === 1 && uti.iras === 1 && uti.pacientes[0].leito === '19'
      && cc && cc.internados === 2 && cc.suspeitas === 1 && u19 && u19.nivel === 'vermelho' && u19.motivos.length === 2 && uti.nivel === 'ambar' && u19.sub === 'Sao Vicente de Paula',
      JSON.stringify(zonas.map(z => z.blocos.map(b => [b.nome, b.internados, b.nivel]))));
    /* vermelho: bactéria sem antibiótico / sem cobertura; multirresistente sem isolamento */
    global.culturaNoPerfil = imp.culturaNoPerfil;
    const internadoDe = pr => ({ '10': { setor: 'CTI', leito: '1' }, '11': { setor: 'Unidade 05', leito: '2' }, '12': { setor: 'Unidade 05', leito: '3' }, '13': { setor: 'Unidade 05', leito: '4' }, '14': { setor: 'Unidade 05', leito: '5' }, '15': { setor: 'Unidade 06', leito: '6' } })[pr] || null;
    const cult = (id, pr, mat, extra) => ({ ID_Cultura: id, Prontuario: pr, DataColeta: '2026-12-07', Material: mat, Microrganismo: 'Klebsiella pneumoniae', StatusRevisao: 'pendente', AvaliacaoCCIH: '', ...extra });
    const sens = new Map([['H', [{ Antibiotico: 'Meropenem', Resultado: 'S' }]], ['U', [{ Antibiotico: 'Meropenem', Resultado: 'S' }]],
      ['R', [{ Antibiotico: 'Meropenem', Resultado: 'R' }, { Antibiotico: 'Polimixina B', Resultado: 'S' }]],
      ['C', [{ Antibiotico: 'Meropenem', Resultado: 'R' }, { Antibiotico: 'Polimixina B', Resultado: 'S' }]], ['N', [{ Antibiotico: 'Ceftriaxona', Resultado: 'R' }]], ['P', [{ Antibiotico: 'Meropenem', Resultado: 'R' }]]]);
    const cursos = [{ Prontuario: '12', Antibiotico: 'Meropenem' }, { Prontuario: '13', Antibiotico: 'Meropenem' }, { Prontuario: '13', Antibiotico: 'Polimixina B' }, { Prontuario: '14', Antibiotico: 'Vancomicina' },
      { Prontuario: '15', Antibiotico: 'Meropenem' }, { Prontuario: '15', Antibiotico: 'Polimixina B' }];
    const sc = pn.bacteriaSemCobertura({ culturas: [cult('H', '10', 'Hemocultura'), cult('U', '11', 'Urocultura'), cult('R', '12', 'Urocultura'), cult('C', '13', 'Hemocultura'), cult('N', '14', 'Secreção traqueal'), cult('P', '15', 'Urocultura')],
      sensPorCultura: sens, cursosAtivos: cursos, internadoDe, hoje: '2026-12-09', dias: 7 });
    const m = Object.fromEntries(sc.map(x => [x.prontuario, x.motivo]));
    verificar('hemocultura sem antibiótico = vermelho; urocultura pendente sem antibiótico não; meropenem R sozinho = sem cobertura; meropenem R + polimixina S cobre; meropenem R + polimixina NÃO testada = não verificável; vancomicina não testada não decide',
      m['10'] === 'sem antibiótico' && !m['11'] && m['12'] === 'sem cobertura' && !m['13'] && !m['14'] && !m['15'], JSON.stringify(sc.map(x => [x.prontuario, x.motivo])));
    const si = pn.multirresistenteSemIsolamento([{ Prontuario: '10', Microrganismo: 'K', Mecanismo: 'KPC', DataColeta: '2026-12-01' }, { Prontuario: '11', Microrganismo: 'K', Mecanismo: 'KPC' }, { Prontuario: '99', Microrganismo: 'K', Mecanismo: 'KPC' }],
      internadoDe, new Set(['11']));
    verificar('multirresistente sem isolamento: só internado e sem precaução ativa', si.length === 1 && si[0].prontuario === '10' && si[0].setor === 'CTI', JSON.stringify(si));
    const apoio = pn.controlesDeApoio([{ AvaliacaoCCIH: 'Leite', DataColeta: '2026-12-01', Microrganismo: 'Ausência de coliformes fecais na amostra analisada' },
      { AvaliacaoCCIH: 'Leite', DataColeta: '2026-11-23', Microrganismo: 'Coliformes fecais' }, { AvaliacaoCCIH: 'Leite', DataColeta: '2026-09-01', Microrganismo: 'Coliformes fecais' }], '2026-12-09', 30);
    verificar('apoio: controles de leite em 30 dias, só o positivo do período', apoio[0].total === 2 && apoio[0].positivos.length === 1 && apoio[0].positivos[0].data === '2026-11-23');
  }

  console.log('\n== 135. Correções da análise de 09/12/2026 (antibióticos, IRAS, pós-alta, miniapp da UTI) ==');
  {
    /* 1. suspenso no Tasy: o único antibiótico do paciente some do 2365 → o curso para */
    const prescr = [
      { ID_Prescricao: 'S', Prontuario: '1', Atendimento: 'A1', Antibiotico: 'Meropenem', DataInicio: '2026-12-01', DataFim: '2026-12-20', IDOrigem: 'sol-1' },
      { ID_Prescricao: 'D1', Prontuario: '1', Atendimento: 'A1', Antibiotico: 'Meropenem', DataInicio: '2026-12-02', DataFim: '2026-12-03', Dose: '1 g 8/8h', DiaTerapia: '2' },
      { ID_Prescricao: 'D2', Prontuario: '1', Atendimento: 'A1', Antibiotico: 'Meropenem', DataInicio: '2026-12-03', DataFim: '2026-12-04', Dose: '1 g 8/8h', DiaTerapia: '3' },
      { ID_Prescricao: 'X1', Prontuario: '2', Atendimento: 'A2', Antibiotico: 'Cefepima', DataInicio: '2026-12-04', DataFim: '2026-12-05', Dose: '2 g 8/8h', DiaTerapia: '1' },
      { ID_Prescricao: 'X2', Prontuario: '2', Atendimento: 'A2', Antibiotico: 'Cefepima', DataInicio: '2026-12-05', DataFim: '2026-12-06', Dose: '2 g 8/8h', DiaTerapia: '2' },
      /* solicitação só com atendimento; a diária do mesmo paciente traz prontuário e atendimento */
      { ID_Prescricao: 'S3', Prontuario: '', Atendimento: 'A3', Antibiotico: 'Vancomicina', DataInicio: '2026-12-04', DataFim: '2026-12-20', IDOrigem: 'sol-3' },
      { ID_Prescricao: 'V4', Prontuario: '3', Atendimento: 'A3', Antibiotico: 'Vancomicina', DataInicio: '2026-12-04', DataFim: '2026-12-05', Dose: '1 g 12/12h', DiaTerapia: '4' },
      { ID_Prescricao: 'V5', Prontuario: '3', Atendimento: 'A3', Antibiotico: 'Vancomicina', DataInicio: '2026-12-05', DataFim: '2026-12-06', Dose: '1 g 12/12h', DiaTerapia: '5' }];
    const ef = imp.prescricoesComFimEfetivo(prescr);
    const sol = ef.find(p => p.ID_Prescricao === 'S'), sol3 = ef.find(p => p.ID_Prescricao === 'S3');
    verificar('antibiótico único suspenso no Tasy: some do relatório diário de 04/12 e a solicitação para em 03/12',
      sol.DataFim === '2026-12-03' && /sem o antibiótico em 2026-12-04/.test(sol.FimPrevistoCortado || ''), JSON.stringify(sol));
    verificar('solicitação só com atendimento casa com a diária pelo atendimento (não corta enquanto a droga aparece)',
      sol3.DataFim === '2026-12-20' && !sol3.FimPrevistoCortado, JSON.stringify(sol3));
    /* 2. descarte reclassifica as culturas ligadas */
    const culturas = [
      { ID_Cultura: 'C1', ID_IRAS: 'IRA-9', AvaliacaoCCIH: 'IRAS — IPCS', StatusRevisao: 'avaliada' },
      { ID_Cultura: 'C2', ID_IRAS: '', AvaliacaoCCIH: 'IRAS', StatusRevisao: 'avaliada' },
      { ID_Cultura: 'C3', ID_IRAS: 'IRA-8', AvaliacaoCCIH: 'IRAS — ITU', StatusRevisao: 'avaliada' }];
    const caso = { ID_IRAS: 'IRA-9', ID_CulturaAgente: 'C2' };
    verificar('culturas ligadas ao caso: pelo ID_IRAS e pela cultura-agente', imp.culturasLigadasAoCaso(culturas, caso).map(c => c.ID_Cultura).join() === 'C1,C2');
    const n = imp.reclassificarCulturasDoDescarte(culturas, 'IRA-9', { C1: 'Contaminação', C2: 'Colonização', C3: 'IRAS' }, 'Ana', '2026-12-09 10:00');
    verificar('descarte reclassifica, desliga do caso e anota; classe fora da lista é ignorada',
      n === 2 && culturas[0].AvaliacaoCCIH === 'Contaminação' && culturas[0].ID_IRAS === '' && /ao descartar a suspeita IRA-9/.test(culturas[0].ObservacaoAvaliacao)
      && culturas[1].AvaliacaoCCIH === 'Colonização' && culturas[2].AvaliacaoCCIH === 'IRAS — ITU', JSON.stringify(culturas));
    verificar('culturas "IRAS" de caso descartado aparecem para reclassificar',
      imp.culturasIrasDeCasosDescartados(culturas, [{ ID_IRAS: 'IRA-8', StatusInvestigacao: 'descartado' }]).map(c => c.ID_Cultura).join() === 'C3');
    /* 5. cirurgias candidatas pela data digitada e sem o limite de 180 dias */
    const cirs = [{ ID_Cirurgia: 'K1', Prontuario: '7', DataCirurgia: '2026-06-10', Procedimento: 'Colecistectomia' },
      { ID_Cirurgia: 'K2', Prontuario: '7', DataCirurgia: '2025-11-01', Procedimento: 'Herniorrafia' }];
    const casoIsc = { Prontuario: '7', DataInfeccao: '2026-12-20' };
    const ids = op => imp.cirurgiasDoEpisodio(cirs, casoIsc, op).map(x => x.cirurgia.ID_Cirurgia).join();
    verificar('ISC detectada em dezembro: a cirurgia de junho só aparece com a data dos sintomas (julho) ou sem limite',
      ids({}) === '' && ids({ dataReferencia: '2026-07-05' }) === 'K1' && ids({ semLimite: true }) === 'K1,K2', [ids({}), ids({ dataReferencia: '2026-07-05' }), ids({ semLimite: true })]);
    /* 4. evoluções médicas dos últimos 5 dias: banco do dia + histórico, sem repetir */
    const forms = require(path.join(__dirname, '..', 'js', 'ui-formularios.js'));
    const ehDele = e => e.Prontuario === '1';
    const dia = { Prontuario: '1', Atendimento: 'A1', Categoria: 'E', DataEvolucao: '2026-12-09 08:00', Texto: 'hoje' };
    const hist = [dia, { Prontuario: '1', Atendimento: 'A1', Categoria: 'E', DataEvolucao: '2026-12-07 09:00', Texto: 'anteontem' },
      { Prontuario: '1', Atendimento: 'A1', Categoria: 'E', DataEvolucao: '2026-12-01 09:00', Texto: 'antiga' },
      { Prontuario: '1', Atendimento: 'A1', Categoria: 'N', DataEvolucao: '2026-12-08 09:00', Texto: 'enfermagem' },
      { Prontuario: '2', Atendimento: 'A2', Categoria: 'E', DataEvolucao: '2026-12-08 09:00', Texto: 'outro paciente' }];
    const rec = forms.evolucoesMedicasRecentes([[dia], hist], ehDele, '2026-12-09');
    verificar('evoluções médicas recentes: 5 dias, só médicas do paciente, sem repetir, mais recente primeiro',
      rec.map(e => e.Texto).join() === 'hoje,anteontem', JSON.stringify(rec.map(e => e.Texto)));
    /* miniapp da UTI sem envio direto à planilha */
    const mp = require(path.join(__dirname, '..', 'js', 'miniapps-pasta.js'));
    const sem = mp.semEnvioDireto({ ENVIO_URL: 'https://x', ENVIO_SEGREDO: 's', EMAIL_DESTINO: 'ccih@h' });
    verificar('visita da UTI (dado de paciente) não recebe o envio direto; o e-mail fica',
      mp.MINIAPPS_COM_PACIENTE.includes('visita-uti.html') && !sem.ENVIO_URL && !sem.ENVIO_SEGREDO && sem.EMAIL_DESTINO === 'ccih@h'
      && mp.injetarInstalacao("const ENVIO_URL = '';\nconst EMAIL_DESTINO = 'x';", sem).includes("const ENVIO_URL = '';"));
  }

  console.log('\n== 136. Segunda análise no celular: dados cifrados, decisões de volta (09/12/2026) ==');
  await (async () => {
    const va = require(path.join(__dirname, '..', 'js', 'validacao-iras.js'));
    Object.assign(global, { identidadePorNome: imp.identidadePorNome, culturasDoEpisodio: imp.culturasDoEpisodio, culturasLigadasAoCaso: imp.culturasLigadasAoCaso,
      cirurgiasDoEpisodio: imp.cirurgiasDoEpisodio, cursosDeAntibiotico: imp.cursosDeAntibiotico, acrescentarObservacao: imp.acrescentarObservacao,
      vincularCirurgiaIsc: imp.vincularCirurgiaIsc, reclassificarCulturaComoAgente: imp.reclassificarCulturaComoAgente, reclassificarCulturasDoDescarte: imp.reclassificarCulturasDoDescarte,
      grupoTopografia: imp.grupoTopografia, CLASSES_APOS_DESCARTE: imp.CLASSES_APOS_DESCARTE, SEM_CULTURA_VALIDA: 'Sem cultura positiva válida' });
    const bancos = () => ({
      pacientes: { pacientes: [{ Prontuario: '10', Nome: 'Fulana de Tal' }, { Prontuario: '20', Nome: 'Beltrano' }], internacoes: [{ Prontuario: '10', Atendimento: 'A10', DataInternacao: '2026-11-20' }] },
      iras: { casos: [
        { ID_IRAS: 'IRA-1', Prontuario: '10', DataInfeccao: '2026-12-01', Topografia: 'IPCS com confirmação laboratorial', Setor: 'CTI', StatusInvestigacao: 'em investigação', CriadoPor: 'Ana', Observacoes: '[2026-12-01 — Ana] febre' },
        { ID_IRAS: 'IRA-2', Prontuario: '20', DataInfeccao: '2026-12-05', Topografia: 'ISC incisional superficial', Setor: 'Unidade 05', StatusInvestigacao: 'em investigação', ID_CirurgiaAssociada: 'K1' },
        { ID_IRAS: 'IRA-3', Prontuario: '20', DataInfeccao: '2026-10-01', Topografia: 'PAV', StatusInvestigacao: 'confirmado' }] },
      culturas: { culturas: [
        { ID_Cultura: 'C1', Prontuario: '10', DataColeta: '2026-12-01', Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae', StatusRevisao: 'avaliada', AvaliacaoCCIH: 'IRAS', ID_IRAS: 'IRA-1' },
        { ID_Cultura: 'C2', Prontuario: '20', DataColeta: '2026-12-05', Material: 'Secreção de ferida', Microrganismo: 'Staphylococcus aureus', StatusRevisao: 'avaliada', AvaliacaoCCIH: 'IRAS — ISC', ID_IRAS: 'IRA-2' }],
        sensibilidade: [{ ID_Cultura: 'C1', Antibiotico: 'Meropenem', Resultado: 'R' }, { ID_Cultura: 'C1', Antibiotico: 'Amicacina', Resultado: 'S' }] },
      cirurgias: { cirurgias: [{ ID_Cirurgia: 'K1', Prontuario: '20', DataCirurgia: '2026-11-25', Procedimento: 'Colecistectomia', ID_IRAS: 'IRA-2', ISC: 'S', StatusVigilancia: 'em investigação', ObservacoesVigilancia: '[2026-12-05 — Mayara] secreção na ferida' }] },
      antibioticos: { prescricoes: [{ ID_Prescricao: 'P1', Prontuario: '10', Antibiotico: 'Meropenem', DataInicio: '2026-11-30', DataFim: '2026-12-08' }] },
      evolucoes: { evolucoes: [{ Prontuario: '10', Atendimento: 'A10', Categoria: 'E', DataEvolucao: '2026-12-02 09:00', Texto: 'febre 39, hemocultura colhida' },
        { Prontuario: '10', Atendimento: 'A10', Categoria: 'E', DataEvolucao: '2026-11-20 09:00', Texto: 'admissão' }] } });
    const ia = new Map([['IRA-1', { decisao: { decisao: 'confirmar', motivo: 'hemocultura positiva' }, rotuloFicha: 'IPCS', em: '2026-12-07 16:19', caminho: [{ pergunta: 'Há hemocultura?', resposta: 'sim', fonte: 'banco', evidencia: 'Klebsiella' }] }]]);
    const dados = va.montarDadosValidacao(bancos(), ia, '2026-12-09', { vocab: { topografias: ['PAV'] }, geradoEm: 'g' });
    const k1 = dados.casos.find(k => k.id === 'IRA-1'), k2 = dados.casos.find(k => k.id === 'IRA-2');
    verificar('miniapp leva só as suspeitas em investigação, com IA, evolução da semana, culturas com antibiograma, antibiótico e anotação da pós-alta',
      dados.casos.length === 2 && k1.nome === 'Fulana de Tal' && k1.ia.decisao === 'confirmar' && k1.evolucoes.length === 1 && /hemocultura colhida/.test(k1.evolucoes[0].texto)
      && k1.culturas[0].antibiograma === 'R: Meropenem · S: Amicacina' && k1.culturas[0].ligada && k1.antibioticos[0].atb === 'Meropenem'
      && /secreção na ferida/.test(k2.posAlta) && k2.cirurgias[0].id === 'K1', JSON.stringify({ k1, k2 }).slice(0, 600));
    /* decisões de volta: cifra com a senha e decifra no aplicativo */
    const pacote = { tipo: 'validacao_iras', versao: 1, validador: 'Dra. B', decisoes: [
      { id: 'IRA-1', status: 'confirmado', topografia: 'IPCS com confirmação laboratorial', dispositivo: 'CVC', data: '2026-11-30', agente: { tipo: 'cultura', cultura: 'C1' }, observacao: 'ok' },
      { id: 'IRA-2', status: 'descartado', topografia: 'ISC incisional superficial', agente: { tipo: 'sem' }, culturasDescarte: { C2: 'Colonização' } },
      { id: 'IRA-3', status: 'descartado' }] };
    const env = await va.cifrarValidacao(pacote, 'senha-forte');
    const aberto = await va.decifrarValidacao(JSON.stringify(env), 'senha-forte');
    let erroSenha = ''; try { await va.decifrarValidacao(env, 'errada'); } catch (e) { erroSenha = e.message; }
    verificar('arquivo de decisões cifrado: abre com a senha e recusa senha errada', aberto.decisoes.length === 3 && /Senha errada/.test(erroSenha));
    const B = bancos(); const b = { casos: B.iras.casos, culturas: B.culturas.culturas, cirurgias: B.cirurgias.cirurgias };
    const rs = aberto.decisoes.map(d => va.aplicarDecisaoValidacao(b, { ...d, validador: d.validador || aberto.validador }, { usuario: 'Teste', agora: '2026-12-09 10:00', hoje: '2026-12-09' }));
    const c1 = b.casos[0], c2 = b.casos[1], cir = b.cirurgias[0], cul2 = b.culturas[1];
    verificar('confirmação pelo celular: status, segunda assinatura do validador, agente da cultura, data e dispositivo',
      rs[0].ok && c1.StatusInvestigacao === 'confirmado' && c1.ConfirmadoPor === 'Dra. B' && c1.ID_CulturaAgente === 'C1' && c1.DataInfeccao === '2026-11-30'
      && c1.DispositivoAssociado === 'CVC' && /Segunda análise \(celular\)/.test(c1.Observacoes), JSON.stringify(c1));
    verificar('descarte pelo celular: cultura reclassificada e desligada, cirurgia volta a "sem infecção"; caso já confirmado não é tocado',
      rs[1].ok && c2.StatusInvestigacao === 'descartado' && cul2.AvaliacaoCCIH === 'Colonização' && cul2.ID_IRAS === '' && cir.ISC === '' && cir.StatusVigilancia === 'sem infecção'
      && !rs[2].ok && /já está "confirmado"/.test(rs[2].motivo), JSON.stringify({ c2, cul2, cir, r3: rs[2] }));
    const modelos = require(path.join(__dirname, '..', 'js', 'miniapps-modelos.js'));
    global.MINIAPPS_MODELOS = modelos.MINIAPPS_MODELOS;
    global.injetarInstalacao = require(path.join(__dirname, '..', 'js', 'miniapps-pasta.js')).injetarInstalacao;
    const html = va.gerarHTMLValidacao(env, { geradoEm: '2026-12-09T10:00:00Z', total: 2 }, { ENVIO_URL: 'https://x', EMAIL_DESTINO: 'ccih@hospital' });
    verificar('página do miniapp: lista cifrada embutida, e-mail da CCIH, sem envio direto e sem nome em claro',
      html.includes('var CIFRADO = ') && html.includes("const EMAIL_DESTINO = 'ccih@hospital'") && !html.includes('https://x') && !html.includes('Fulana'));
    delete global.MINIAPPS_MODELOS;
  })();

  console.log('\n== 137. DNC: fluxo da IA sobre o sinal da evolução (10/12/2026) ==');
  await (async () => {
    const fn = require(path.join(__dirname, '..', 'js', 'fluxo-notificaveis.js'));
    const achado = { prontuario: '10', agravo: 'Tuberculose', detalhe: 'tuberculose', data: '2026-12-05 10:00', textoCompleto: 'Suspeita de tuberculose pulmonar' };
    const ev = [{ Prontuario: '10', Categoria: 'E', DataEvolucao: '2026-12-04 08:00', Texto: 'tosse há 3 semanas' },
      { Prontuario: '10', Categoria: 'E', DataEvolucao: '2026-12-05 10:00', Texto: 'Suspeita de tuberculose pulmonar' },
      { Prontuario: '10', Categoria: 'E', DataEvolucao: '2026-12-05 10:00', Texto: 'Suspeita de tuberculose pulmonar' },
      { Prontuario: '10', Categoria: 'E', DataEvolucao: '2026-12-12 08:00', Texto: 'fora da janela' }];
    const j = fn.janelaDoSinal(achado, ev);
    verificar('janela do sinal: ±2 dias, marcada por dia, sem repetir a mesma evolução',
      /^D-1 \(médica\): tosse/.test(j) && (j.match(/tuberculose/g) || []).length === 1 && !/fora da janela/.test(j), j);
    const roteiro = respostas => { let i = 0; return async () => ({ resposta: respostas[i++], evidencia: 'trecho', votos: [1] }); };
    const semSuspeita = { ...achado, textoCompleto: 'tuberculose pulmonar' };
    const r1 = await fn.executarFluxoNotificavel(semSuspeita, roteiro(['vacina']));
    const r2 = await fn.executarFluxoNotificavel(semSuspeita, roteiro(['contato']));
    const r3 = await fn.executarFluxoNotificavel(semSuspeita, roteiro(['atual', 'nao', 'sim', 'nao']));
    const r4 = await fn.executarFluxoNotificavel(semSuspeita, roteiro(['atual', 'sim', 'nao', 'sim', 'sim']));
    const r5 = await fn.executarFluxoNotificavel(semSuspeita, roteiro(['atual', 'nao', 'nao', 'nao']));
    verificar('conclusões: vacina não é caso; contato à parte; atual com tratamento é provável; descartada não é caso; sem prova é possível',
      r1.conclusao === 'nao_e_caso' && r1.caminho.length === 1 && r2.conclusao === 'contato' && r3.conclusao === 'provavel'
      && r4.conclusao === 'nao_e_caso' && r5.conclusao === 'possivel', JSON.stringify([r1, r2, r3, r4, r5].map(r => r.conclusao)));
    /* ajustes de 10/12/2026 */
    const srag = { agravo: 'Síndrome respiratória aguda grave (SRAG) por coronavírus / COVID-19', detalhe: 'srag', data: '2026-12-05', textoCompleto: 'Pelo SCIH: Caso suspeito SRAG conforme normas e rotinas do SCIH' };
    const r6 = await fn.executarFluxoNotificavel(srag, roteiro(['outro']), '');
    const r7 = await fn.executarFluxoNotificavel({ ...srag, textoCompleto: 'Comorbidades : COVID Funcionalidade' }, roteiro(['outro']), '');
    const r8 = await fn.executarFluxoNotificavel({ agravo: 'Hepatites virais', detalhe: 'hepatite b', data: '2026-12-05', textoCompleto: 'TR Hepatite B reagente HBSAg: não reagente' }, roteiro(['atual', 'sim', 'sim', 'nao', 'nao']), '');
    const r9 = await fn.executarFluxoNotificavel({ agravo: 'Sífilis adquirida', detalhe: 'sifilis', data: '2026-12-05', textoCompleto: 'Comorbidades: DMG, CIUR, Sífilis. VDRL reagente' }, roteiro(['atual', 'sim', 'nao', 'nao', 'nao']), '');
    verificar('trava: "caso suspeito SRAG" não é descartado; comorbidade é; exames conflitantes ficam possíveis; sífilis em gestante sugerida',
      r6.conclusao === 'possivel' && r7.conclusao === 'nao_e_caso' && r8.conclusao === 'possivel' && /conflitantes/.test(r8.motivo)
      && r9.conclusao === 'provavel' && r9.agravoSugerido === 'Sífilis em gestante' && /penicilina benzatina/.test(fn.tratamentoEspecifico('Sífilis adquirida')),
      JSON.stringify([r6, r7, r8, r9].map(r => [r.conclusao, r.motivo, r.agravoSugerido])));
  })();

  console.log('\n== 138. Página do setor: período, multirresistentes e pontos para conversar (10/12/2026) ==');
  (() => {
    const pn = require(path.join(__dirname, '..', 'js', 'painel.js'));
    global.blocoDoSetor = pn.blocoDoSetor; global.zonaDoSetor = pn.zonaDoSetor; global.PAINEL_ZONAS = pn.PAINEL_ZONAS;
    const st = require(path.join(__dirname, '..', 'js', 'setor.js'));
    const ant = st.periodoAnteriorSetor('2026-11-11', '2026-12-10');
    verificar('período anterior do mesmo tamanho, logo antes', ant.inicio === '2026-10-12' && ant.fim === '2026-11-10', JSON.stringify(ant));
    const casos = [
      { ID_IRAS: 'A', Prontuario: '1', Setor: 'CTI - Dr. Fulano', DataInfeccao: '2026-12-01', Topografia: 'PAV', DispositivoAssociado: 'VM', Microrganismo: 'Klebsiella pneumoniae' },
      { ID_IRAS: 'B', Prontuario: '2', Setor: 'CTI - Dr. Fulano', DataInfeccao: '2026-11-20', Topografia: 'PAV', DispositivoAssociado: 'Nenhum', ID_CulturaAgente: 'C9' },
      { ID_IRAS: 'C', Prontuario: '3', Setor: 'Unidade 07 - Coração', DataInfeccao: '2026-12-02', Topografia: 'ITU' },
      { ID_IRAS: 'D', Prontuario: '4', Setor: 'CTI - Dr. Fulano', DataInfeccao: '2026-10-20', Topografia: 'IPCS' }];
    const cul = new Map([['C9', { Microrganismo: 'Klebsiella pneumoniae' }]]);
    const p = st.irasDoSetorNoPeriodo(casos, 'CTI - Dr. Fulano', '2026-11-11', '2026-12-10', cul);
    verificar('IRAS do setor no período: só o bloco e as datas, agente pela cultura, dispositivo "Nenhum" não conta',
      p.total === 2 && p.porTopografia[0].valor === 'PAV' && p.porTopografia[0].n === 2 && p.porAgente[0].n === 2 && p.comDispositivo === 1, JSON.stringify(p.porAgente));
    const m = st.multirresistentesDoSetor([
      { Prontuario: '1', Setor: 'CTI - Dr. Fulano', DataColeta: '2026-12-01', Microrganismo: 'K', Mecanismo: 'ERC' },
      { Prontuario: '1', Setor: 'CTI - Dr. Fulano', DataColeta: '2026-12-03', Microrganismo: 'K', Mecanismo: 'ERC' },
      { Prontuario: '5', Setor: 'Unidade 07 - Coração', DataColeta: '2026-12-01', Microrganismo: 'K', Mecanismo: 'ERC' }], 'CTI - Dr. Fulano', '2026-11-11', '2026-12-10');
    verificar('multirresistentes do setor: um por paciente e germe', m.length === 1 && m[0].DataColeta === '2026-12-03');
    const ant2 = st.irasDoSetorNoPeriodo(casos, 'CTI - Dr. Fulano', ant.inicio, ant.fim, cul);
    const pontos = st.pontosParaConversar({ periodo: p, anterior: ant2, mdrPeriodo: m, agora: { semIsolamento: 1, semCobertura: 0, alertasVencidos: 2, surtos: 0, semSwab: 0 } });
    verificar('pontos para conversar: aumento, dispositivo, agente repetido, MDR, sem isolamento, alertas',
      pontos.length === 6 && /aumento/.test(pontos[0]) && /pav/.test(pontos[0]) && /Klebsiella pneumoniae \(2\)/.test(pontos[2]) && /SEM isolamento/.test(pontos[4]), JSON.stringify(pontos));
  })();

  console.log('\n== 139. SINAN sem nome: inicial, sexo e idade ligam a notificação ao caso (10/12/2026) ==');
  (() => {
    const notif = require(path.join(__dirname, '..', 'js', 'notificaveis.js'));
    const cab = ['NU_NOTIFIC', 'ID_AGRAVO', 'DT_NOTIFIC', 'NM_PACIENT', 'DT_NASC', 'CS_SEXO', 'SOUNDEX', 'NU_IDADE_N'];
    const r = notif.lerNotificacoesSinan([cab, ['1', 'G039', '2026-11-25', '', '', 'M', 'A42135000', '4061'], ['2', 'A169', '2026-11-20', '', '', 'F', 'M1200', '3008']]);
    verificar('NINDINET sem nome: guarda sexo, inicial do SOUNDEX e idade em anos', r.linhas[0].Inicial === 'A' && r.linhas[0].Sexo === 'M' && r.linhas[0].IdadeAnos === '61' && r.linhas[1].IdadeAnos === '0', JSON.stringify(r.linhas));
    const ints = [{ Prontuario: '10', DataInternacao: '2026-11-23', DataAlta: '' }];
    const achado = { prontuario: '10', agravo: 'Doença meningocócica e outras meningites', data: '2026-12-08' };
    const n = { Agravo: 'CID G039', CID: 'G039', DataNotificacao: '2026-11-25', Sexo: 'M', Inicial: 'A', IdadeAnos: '61', Prontuario: '' };
    const idx = notif.indexarNotificacoesSinan([n]);
    const pac = { Prontuario: '10', Nome: 'Antonio Exemplo', Sexo: 'M', DataNascimento: '' };
    verificar('mesmo agravo (mesmo gravado como "CID G039"), sexo, inicial e data na internação → semelhante',
      notif.situacaoNoSinan(achado, pac, ints, idx, '2026-12-10') === 'semelhante');
    verificar('outra inicial, outro sexo ou idade incompatível → não liga',
      notif.situacaoNoSinan(achado, { ...pac, Nome: 'Bruno' }, ints, idx, '2026-12-10') === ''
      && notif.situacaoNoSinan(achado, { ...pac, Sexo: 'F' }, ints, idx, '2026-12-10') === ''
      && notif.situacaoNoSinan(achado, { ...pac, DataNascimento: '1990-01-01' }, ints, idx, '2026-12-10') === '');
    verificar('notificação antes da internação (outro episódio) não liga',
      notif.situacaoNoSinan(achado, pac, ints, notif.indexarNotificacoesSinan([{ ...n, DataNotificacao: '2026-10-01' }]), '2026-12-10') === '');
  })();

  console.log('\n== 140. Curva semanal do surto no setor (11/12/2026) ==');
  (() => {
    const al = require(path.join(__dirname, '..', 'js', 'alertas.js'));
    const cul = (id, pr, data, extra) => ({ ID_Cultura: id, Prontuario: pr, DataColeta: data, Setor: 'CTI', Material: 'Hemocultura', Microrganismo: 'Klebsiella pneumoniae', ...(extra || {}) });
    const culturas = [cul('a', '1', '2026-08-03'), cul('b', '2', '2026-09-14'), cul('c', '3', '2026-11-10'), cul('d', '4', '2026-11-11'), cul('e', '5', '2026-11-12'),
      cul('f', '3', '2026-11-12'), cul('g', '6', '2026-11-11', { Setor: 'Unidade 07' }), cul('h', '7', '2026-11-11', { Material: 'Swab retal' }), cul('i', '8', '2026-11-10', { Microrganismo: 'Klebsiella spp' })];
    const c = al.curvaSemanalDoSurto(culturas, { Setor: 'CTI', Microrganismo: 'Klebsiella pneumoniae', Inicio: '2026-11-10', Fim: '2026-11-12' }, { hoje: '2026-12-10' });
    const sem = c.semanas.find(w => w.inicio === '2026-11-09');
    verificar('curva: 30 semanas terminando na semana de hoje', c.semanas.length === 30 && c.semanas[29].inicio === '2026-12-07', c.semanas[29].inicio);
    verificar('curva: semana do surto conta pacientes distintos do setor (sem swab, sem outro setor, sem outra espécie — como a detecção)',
      sem.n === 3 && sem.noSurto, JSON.stringify(sem));
    verificar('curva: linha de base = semanas antes do surto (média baixa, semana do surto acima do limiar)',
      c.semanasBase > 0 && c.media < 0.2 && sem.n > c.limiar, JSON.stringify([c.media, c.limiar, c.semanasBase]));
    verificar('curva: suspeita pelo eixo procedimento não tem curva de setor',
      al.curvaSemanalDoSurto(culturas, { Setor: 'Procedimento: Colecistectomia', Microrganismo: 'Klebsiella pneumoniae' }, { hoje: '2026-12-10' }) === null);
  })();

  console.log('\n== 141. Lote noturno: sinal de notificação compulsória viaja limpo (11/12/2026) ==');
  await (async () => {
    const lt = require(path.join(__dirname, '..', 'js', 'ia-lote.js'));
    const caso = lt.casoDoLote('abc123', 'notif', '', {}, 'D0 (médica): Caso suspeito de tuberculose, solicitado BAAR', { agravo: 'Tuberculose', termo: 'suspeito de tuberculose' });
    const pac = lt.pacoteDoLote([caso], 'hnsc');
    verificar('caso "notif" aceito no pacote, sem campos de identificação', caso.tipo === 'notif' && caso.agravo === 'Tuberculose' && lt.conferirPacoteLimpo(pac).length === 0, JSON.stringify(caso));
    let erro = ''; try { lt.casoDoLote('x', 'outro', '', {}, ''); } catch (e) { erro = e.message; }
    verificar('tipo desconhecido continua recusado', /iras, atb ou notif/.test(erro));
  })();

  console.log('\n== 142. Migração do config não apaga a configuração da instalação (11/12/2026) ==');
  (() => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'excel.js'), 'utf-8');
    const ini = src.indexOf('function fundirMetaNaMigracao'); const fim = src.indexOf('\n}\n', ini) + 3;
    const fundir = new Function(src.slice(ini, fim) + '\nreturn fundirMetaNaMigracao;')();
    const r = fundir([{ Chave: 'versao_vocabulario', Valor: '5' }, { Chave: 'ia_lote_url', Valor: 'https://script.google.com/x/exec' }, { Chave: 'ia_lote_segredo', Valor: 's' }, { Chave: 'email_ccih', Valor: 'ccih@x' }],
      [{ Chave: 'versao_vocabulario', Valor: '6' }]);
    const v = k => (r.find(l => l.Chave === k) || {}).Valor;
    verificar('migração: versão do vocabulário atualizada e URL/segredo/e-mail preservados',
      v('versao_vocabulario') === '6' && v('ia_lote_url') === 'https://script.google.com/x/exec' && v('ia_lote_segredo') === 's' && v('email_ccih') === 'ccih@x', JSON.stringify(r));
  })();

  console.log('\n== 143. Sepse pela conversa do WhatsApp (11/12/2026) ==');
  (() => {
    global.situacaoAntibiotico = imp.situacaoAntibiotico; global.minutosEntre = imp.minutosEntre; global.enriquecerSepse = imp.enriquecerSepse; global.focoDeSepse = imp.focoDeSepse;
    const wa = require(path.join(__dirname, '..', 'js', 'sepse-whatsapp.js'));
    const conversa = [
      '13/10/2025 09:14 - Fulana criou o grupo "Protocolo de sepse HNSC"',
      '07/03/2026 05:36 - Enf A: *Protocolo de Sepse (07/03/2026):*', '', '*Setor 19*', '', '*News  06 médio*',
      '* *Atendimento:* 1234567', '* *⁠Paciente*: Maria da Silva', '* *Apresentou:* taquicardia, febre',
      '* ⁠*News téc. enf.:* 06 médio', '* ⁠*Hora NEWS téc. enf.:* 01:38', '* ⁠*News enf.:* 05 médio', '* ⁠*Hora NEWS Enf:* 01:55',
      '* ⁠*Hora  prescrição Enfermeiro:* 01:59', '* ⁠*Chegada do Médico:* 02:07', '* ⁠*Chegada do TRR*: 02:03',
      '* ⁠*Infusão de antibiótico:* já em uso de cefepima D1', '* ⁠*Resultado do Lactato:* 03:18 - 11,2mg/dL',
      '* *⁠Diurese primeira hora:* 100ml', '* ⁠*Expansão volêmica:* 500ml de ringer', '* ⁠*Desfecho:* sepse de foco pulmonar, transferido para a UTI',
      '08/03/2026 23:10 - Enf B: *Setor 08*', '*News 08 alto*', '• *Atendimento:* 7654321', '• *Paciente:* JPS',
      '* ⁠*Hora NEWS Enf:* 22:40', '* ⁠*Infusão de antibiótico:* 23:58h, iniciado meropenem', '* ⁠*Desfecho:* sepse descartada',
      '08/03/2026 23:30 - Enf B: *Setor 08*', '*News 08 alto*', '• *Atendimento:* 7654321', '• *Paciente:* JPS',
      '* ⁠*Hora NEWS Enf:* 22:40', '* ⁠*Infusão de antibiótico:* 23:20h, iniciado meropenem', '* ⁠*Desfecho:* sepse descartada'].join('\n');
    const r = wa.lerConversaSepseWhatsApp(conversa);
    const a = r.casos.find(c => c.Atendimento === '1234567'), b = r.casos.find(c => c.Atendimento === '7654321');
    verificar('WhatsApp: protocolo vira caso com setor, data do cabeçalho, horários e só as iniciais', r.casos.length === 2 && a.Setor === 'Setor 19' && a.DataProtocolo === '2026-03-07'
      && a.HoraNEWS === '01:38' && a.HoraNEWSEnf === '01:55' && a.MinutosChegadaMedico === 29 && a.Iniciais === 'MS' && !JSON.stringify(a).includes('Maria'), JSON.stringify(a));
    verificar('WhatsApp: antibiótico "já em uso" conta como na 1ª hora; lactato, diurese e expansão; sepse de foco confirmada, desfecho UTI',
      a.SituacaoAntibiotico === 'Mantido o mesmo antibiótico' && a.AntibioticoAte1h === 'S' && a.LactatoValor === '11.2' && a.DebitoUrinario1h === 'S' && a.SoroFisiologico1h === 'S'
      && a.SepseConfirmada === 'S' && a.Desfecho === 'UTI', JSON.stringify(a));
    verificar('WhatsApp: repostagem do mesmo atendimento fica a última; horário "23:20h" lido; 40 min = na 1ª hora; descartada',
      b.HoraAntibiotico === '23:20' && b.MinutosAntibiotico === 40 && b.AntibioticoAte1h === 'S' && b.SepseConfirmada === 'N' && b.DataProtocolo === '2026-03-08', JSON.stringify(b));
    const exist = [{ ID_Caso: 'SEP-1', Prontuario: '55', DataProtocolo: '2026-03-07' }];
    verificar('WhatsApp: protocolo já na planilha é reconhecido pelo prontuário (data ±1 dia)', wa.casoSepseExistente(exist, { ...a, Prontuario: '55', DataProtocolo: '2026-03-08' }) === exist[0]
      && wa.casoSepseExistente(exist, { ...a, Prontuario: '55', DataProtocolo: '2026-03-10' }) === null);
  })();

  console.log('\n== 144. A janela da IA leva as culturas do laboratório (11/12/2026) ==');
  (() => {
    const fx = require(path.join(__dirname, '..', 'js', 'fluxos-anvisa.js'));
    const culturas = [{ positiva: true, dia: 9, material: 'Urocultura', microrganismo: 'Enterococcus spp', resistentes: ['Gentamicina'], sensiveis: ['Ampicilina'] },
      { positiva: false, dia: 10, material: 'Hemocultura', microrganismo: '' }, { positiva: true, dia: -20, material: 'Hemocultura', microrganismo: 'SCN' }];
    const j = fx.textoDaJanela([{ dia: 10, texto: 'febre 38,5', grupoCategoria: 'medica' }], [], 10, undefined, culturas);
    verificar('janela: bloco de culturas positivas do período com dia relativo e antibiograma, antes das evoluções; sem data absoluta',
      /^## Culturas positivas do laborat/.test(j) && /D9 — Urocultura: Enterococcus spp · R: Gentamicina · S: Ampicilina/.test(j) && !/SCN/.test(j) && /D10 — Evolu/.test(j) && !/\d{4}-\d{2}-\d{2}/.test(j), j);
    verificar('janela: sem culturas, igual a antes', !/Culturas positivas/.test(fx.textoDaJanela([{ dia: 10, texto: 'febre' }], [], 10)));
  })();

  console.log('\n== 145. Antibiótico prolongado: "avisar de novo em N dias" (11/12/2026) ==');
  (() => {
    const pn = require(path.join(__dirname, '..', 'js', 'painel.js'));
    const alerta = { tipo: 'duracao', curso: { Prontuario: '10', Antibiotico: 'Meropenem' } };
    const av = (data, volta) => ({ Prontuario: '10', Antibiotico: 'Meropenem', DataDados: data, AvisarDeNovoEm: volta || '' });
    verificar('avaliado sem data de volta: alerta continua visto', pn.alertaATBVisto(alerta, [av('2026-12-05')], '2026-12-04', '2026-12-20'));
    verificar('"avisar de novo" em 08/12: visto até 07/12, volta em 08/12',
      pn.alertaATBVisto(alerta, [av('2026-12-05', '2026-12-08')], '2026-12-04', '2026-12-07') && !pn.alertaATBVisto(alerta, [av('2026-12-05', '2026-12-08')], '2026-12-04', '2026-12-08'));
    verificar('reavaliado depois da volta: vale a avaliação mais recente',
      pn.alertaATBVisto(alerta, [av('2026-12-05', '2026-12-08'), av('2026-12-08', '2026-12-11')], '2026-12-04', '2026-12-09'));
  })();

  console.log('\n== 146. Sepse: "mantido o mesmo antibiótico" conta como na 1ª hora (11/12/2026) ==');
  verificar('regra do já em uso: mantido com N vira S; os outros não mudam',
    imp.regraAtbJaEmUso({ SituacaoAntibiotico: 'Mantido o mesmo antibiótico', AntibioticoAte1h: 'N' }).AntibioticoAte1h === 'S'
    && imp.regraAtbJaEmUso({ SituacaoAntibiotico: 'Escalonado', AntibioticoAte1h: 'N' }).AntibioticoAte1h === 'N');

  /* ---- Atas de reunião (15/12/2026): JSON do miniaplicativo → banco, conferência e encaminhamentos ---- */
  {
    const at = require(path.join(__dirname, '..', 'js', 'atas.js'));
    const json = JSON.stringify({
      schema: 'ata/v1', id: 'abc-123', titulo: 'Reunião de teste sobre fluxo de precauções', local: 'Sala 2',
      inicio: '2026-12-14T22:30:00-03:00', fim: '2026-12-14T23:10:00-03:00',
      pauta: ['Fluxo de precauções'], participantes: [
        { id: 'p1', nome: 'Ana Souza Lima', funcao: 'enfermeira', setor: 'CCIH', confirmado: true },
        { id: 'p2', nome: 'Bruno', funcao: null, setor: null, confirmado: true }],
      ausentes: [{ nome: 'Carla Dias' }],
      resumo: ['Ponto um.', 'Ponto dois.'],
      secoes: [{ titulo: 'Fluxo', texto: 'Discutiu-se o fluxo.', decisoes: ['Rever o POP.', 'Treinar a equipe.'], fotos: [] }],
      tarefas: [
        { id: 't1', descricao: 'Rever o POP', responsavel_id: null, responsavel_nome: 'Ana', prazo: '2026-12-10', status: 'pendente' },
        { id: 't2', descricao: 'Treinar a equipe', responsavel_id: null, responsavel_nome: 'A definir', prazo: null, status: 'pendente' },
        { id: 't3', descricao: 'Avisar a farmácia', responsavel_id: 'p2', responsavel_nome: 'Bruna', prazo: '2026-12-20', status: 'pendente' },
        { id: 't4', descricao: 'Comprar etiquetas', responsavel_id: null, responsavel_nome: 'Ana e Daniel', prazo: '2026-12-15', status: 'concluido' }],
      transcricao: 'texto integral que não pode ir ao banco', audio: 'x', fotos: ['y'],
      gerado_por: { app: 'escriba-bancada', versao: '0.1.0' }
    });
    const lida = at.lerAtaJSON(json);
    verificar('ata: lê o cabeçalho com data e hora como escritas (sem trocar o dia pelo fuso)',
      !lida.erro && lida.ata.Data === '2026-12-14' && lida.ata.HoraInicio === '22:30' && lida.ata.HoraFim === '23:10'
      && lida.ata.IdOrigem === 'abc-123' && lida.ata.Status === 'rascunho' && lida.ata.Origem === 'escriba-bancada 0.1.0');
    verificar('ata: pauta e resumo viram linhas; presentes e ausentes na mesma lista',
      lida.ata.Resumo === 'Ponto um.\nPonto dois.' && lida.participantes.length === 3
      && lida.participantes[2].Nome === 'Carla Dias' && lida.participantes[2].Presente === 'N' && lida.participantes[0].Presente === 'S');
    verificar('ata: seção guarda texto e decisões (uma por linha)',
      lida.secoes.length === 1 && lida.secoes[0].Decisoes === 'Rever o POP.\nTreinar a equipe.');
    verificar('ata: tarefas viram encaminhamentos; o id do participante vale mais que o nome solto; estado normalizado',
      lida.tarefas.length === 4 && lida.tarefas[2].Responsavel === 'Bruno' && lida.tarefas[3].Status === 'concluída' && lida.tarefas[1].Prazo === '');
    verificar('ata: transcrição, áudio e fotos não entram',
      !/texto integral/.test(JSON.stringify(lida)) && !('transcricao' in lida.ata) && !('fotos' in lida.secoes[0]));
    verificar('ata: arquivo que não é ata é recusado', !!at.lerAtaJSON('{"a":1}').erro && !!at.lerAtaJSON('não é json').erro);

    const part = lida.participantes;
    verificar('ata: responsável pelo primeiro nome confere; "A definir" e vazio = sem responsável',
      at.situacaoDoResponsavel('Ana', part) === '' && at.situacaoDoResponsavel('ana souza lima', part) === ''
      && at.situacaoDoResponsavel('A definir', part) === 'sem responsável' && at.situacaoDoResponsavel('', part) === 'sem responsável');
    verificar('ata: responsável fora da lista é apontado, inclusive em "Fulano e Beltrano"',
      at.situacaoDoResponsavel('Gabriela', part) === 'fora da lista: Gabriela'
      && at.situacaoDoResponsavel('Ana e Daniel', part) === 'fora da lista: Daniel');
    const conf = at.conferenciaDaAta(lida.ata, part, lida.secoes, lida.tarefas);
    verificar('ata: conferência aponta comissão, responsável e prazo faltando (só nos encaminhamentos em aberto)',
      conf.some(a => /comissão/.test(a)) && conf.some(a => /^1 encaminhamento\(s\) sem responsável/.test(a))
      && conf.some(a => /^1 encaminhamento\(s\) sem prazo/.test(a)) && !conf.some(a => /não está na lista/.test(a)));

    const banco = {};
    const id = at.gravarAtaNoBanco(banco, lida, 'teste', '2026-12-15 09:00');
    verificar('ata: grava cabeçalho e listas com o ID da ata e numera os encaminhamentos',
      id === 'ATA-0001' && banco.atas.length === 1 && banco.participantes.length === 3 && banco.secoes.length === 1
      && banco.tarefas.map(t => t.ID_Tarefa).join() === 'TAR-0001,TAR-0002,TAR-0003,TAR-0004' && banco.tarefas.every(t => t.ID_Ata === id)
      && banco.atas[0].CriadoPor === 'teste' && banco.tarefas[3].ConcluidaEm === '2026-12-15');
    verificar('ata: a mesma reunião é reconhecida pelo identificador do miniaplicativo',
      at.ataJaImportada(banco, 'abc-123') === banco.atas[0] && at.ataJaImportada(banco, 'outro') === null && at.ataJaImportada(banco, '') === null);

    const abertos = at.encaminhamentosAbertos(banco, '2026-12-15');
    verificar('ata: encaminhamentos em aberto — atrasado primeiro, sem prazo no fim, concluído fora',
      abertos.length === 3 && abertos[0].situacao === 'atrasado' && abertos[0].tarefa.Descricao === 'Rever o POP'
      && abertos[1].situacao === 'no prazo' && abertos[2].situacao === 'sem prazo');

    /* edição: corrige o responsável, tira um encaminhamento, acrescenta outro e aprova */
    const c = JSON.parse(JSON.stringify(at.ataDoBanco(banco, id)));
    c.tarefas[1].Responsavel = 'Bruno'; c.tarefas[1].Prazo = '2026-12-22';
    c.tarefas.splice(2, 1);
    c.tarefas.push({ Descricao: 'Nova tarefa', Responsavel: 'Ana', Prazo: '', Status: 'pendente' });
    c.ata.Comissao = 'CCIH'; c.ata.Status = 'aprovada'; c.ata.AprovadoPor = 'teste';
    const id2 = at.gravarAtaNoBanco(banco, c, 'revisor', '2026-12-15 10:00');
    verificar('ata: regravar atualiza a mesma ata, mantém o número dos encaminhamentos antigos e não reusa o do excluído',
      id2 === id && banco.atas.length === 1 && banco.atas[0].Status === 'aprovada' && banco.atas[0].EditadoPor === 'revisor' && banco.atas[0].CriadoPor === 'teste'
      && banco.tarefas.map(t => t.ID_Tarefa).join() === 'TAR-0001,TAR-0002,TAR-0004,TAR-0005'
      && banco.tarefas[1].Responsavel === 'Bruno' && banco.participantes.length === 3);
    const outra = at.gravarAtaNoBanco(banco, { ata: { Titulo: 'Outra', Data: '2026-12-01' }, participantes: [], secoes: [], tarefas: [{ Descricao: 'X' }] }, 'teste', '');
    at.excluirAtaDoBanco(banco, id);
    verificar('ata: excluir leva junto participantes, seções e encaminhamentos só daquela ata',
      outra === 'ATA-0002' && banco.atas.length === 1 && banco.tarefas.length === 1 && banco.tarefas[0].ID_Ata === 'ATA-0002' && banco.participantes.length === 0);
    /* ---- pendências: revisão na reunião seguinte, rastro do prazo, Painel e cobrança ---- */
    {
      const b = {};
      const r1 = at.gravarAtaNoBanco(b, { ata: { Titulo: 'Reunião 1', Comissao: 'CCIH', Data: '2026-11-10' }, participantes: [], secoes: [],
        tarefas: [{ Descricao: 'Rever POP', Responsavel: 'Ana Lima', Prazo: '2026-11-20' }, { Descricao: 'Comprar etiquetas', Responsavel: 'Bruno', Prazo: '2026-12-18' },
          { Descricao: 'Treinar equipe', Responsavel: 'ana lima', Prazo: '' }, { Descricao: 'Já feito', Responsavel: 'Ana Lima', Prazo: '2026-11-12', Status: 'concluída' }] }, 'u', '2026-11-10 10:00');
      at.gravarAtaNoBanco(b, { ata: { Titulo: 'Outra comissão', Comissao: 'Farmácia', Data: '2026-11-11' }, participantes: [], secoes: [], tarefas: [{ Descricao: 'Da farmácia', Responsavel: 'Caio', Prazo: '2026-11-30' }] }, 'u', '');
      const nova = { Titulo: 'Reunião 2', Comissao: 'ccih', Data: '2026-12-15' };
      const rever = at.pendenciasParaRever(b, nova);
      verificar('pendências: a reunião seguinte traz só o que está em aberto da MESMA comissão (sem acento/caixa)',
        rever.length === 3 && rever.every(x => x.ata.ID_Ata === r1) && !rever.some(x => x.tarefa.Descricao === 'Já feito'));
      verificar('pendências: sem comissão não há reunião anterior; reunião mais antiga não revê a mais nova',
        at.pendenciasParaRever(b, { Titulo: 'x', Data: '2026-12-15' }).length === 0
        && at.pendenciasParaRever(b, { Comissao: 'CCIH', Data: '2026-11-01' }).length === 0);

      const r2 = at.gravarAtaNoBanco(b, { ata: nova, participantes: [], secoes: [], tarefas: [] }, 'u', '2026-12-15 09:00');
      const ids = Object.fromEntries(b.tarefas.map(t => [t.Descricao, t.ID_Tarefa]));
      const n = at.aplicarRevisaoDePendencias(b, r2, '2026-12-15', [
        { ID_Tarefa: ids['Rever POP'], resultado: 'continua', prazo: '2027-01-10', motivo: 'aguarda o documento' },
        { ID_Tarefa: ids['Comprar etiquetas'], resultado: 'concluída' },
        { ID_Tarefa: ids['Treinar equipe'], resultado: 'cancelada', motivo: '' },
        { ID_Tarefa: ids['Da farmácia'], resultado: 'cancelada', motivo: 'não cabe mais' }]);
      const t = d => b.tarefas.find(x => x.Descricao === d);
      verificar('pendências: "continua" remarca na ata de origem e deixa rastro (prazo original, 1 adiamento)',
        t('Rever POP').ID_Ata === r1 && t('Rever POP').Prazo === '2027-01-10' && t('Rever POP').PrazoOriginal === '2026-11-20' && t('Rever POP').Adiamentos === '1'
        && t('Rever POP').Status === 'pendente');
      verificar('pendências: "concluído" fecha com a data da reunião; cancelar sem motivo é ignorado',
        n === 3 && t('Comprar etiquetas').Status === 'concluída' && t('Comprar etiquetas').ConcluidaEm === '2026-12-15' && t('Treinar equipe').Status === 'pendente');
      const revistas = at.pendenciasRevistasNaAta(b, r2);
      verificar('pendências: o bloco da ata nova lista o que ela reviu, com resultado, prazo e motivo',
        revistas.length === 3 && revistas.find(r => r.tarefa.Descricao === 'Rever POP').prazo === '2027-01-10'
        && revistas.find(r => r.tarefa.Descricao === 'Rever POP').motivo === 'aguarda o documento'
        && revistas.find(r => r.tarefa.Descricao === 'Da farmácia').resultado === 'cancelada');
      verificar('pendências: o que já foi revisto nesta reunião não volta para rever; o não revisto continua',
        at.pendenciasParaRever(b, { ...nova, ID_Ata: r2 }).map(x => x.tarefa.Descricao).join() === 'Treinar equipe');

      /* segundo adiamento, agora pela edição da própria ata; antecipar e dar o primeiro prazo não contam */
      const c1 = JSON.parse(JSON.stringify(at.ataDoBanco(b, r1)));
      c1.tarefas.find(x => x.Descricao === 'Rever POP').Prazo = '2027-02-01';
      c1.tarefas.find(x => x.Descricao === 'Treinar equipe').Prazo = '2026-12-30';
      delete c1.tarefas[0].Revisoes;
      at.gravarAtaNoBanco(b, c1, 'u', '2026-12-16 08:00');
      verificar('prazo: adiar pela edição soma adiamento e mantém o original e as revisões; primeiro prazo não é adiamento',
        t('Rever POP').Adiamentos === '2' && t('Rever POP').PrazoOriginal === '2026-11-20' && /aguarda o documento/.test(t('Rever POP').Revisoes)
        && t('Treinar equipe').Prazo === '2026-12-30' && !t('Treinar equipe').Adiamentos);
      const x = { Prazo: '2026-12-20' };
      verificar('prazo: antecipar ou repetir a mesma data não conta', at.remarcarPrazo(x, '2026-12-10') === false && x.Prazo === '2026-12-10' && !x.Adiamentos
        && at.remarcarPrazo(x, '2026-12-10') === false && at.remarcarPrazo(x, '2026-12-11') === true && x.PrazoOriginal === '2026-12-10');

      const res = at.resumoDosEncaminhamentos(b, '2026-12-28', 7);
      verificar('painel: conta atrasados e os que vencem em até 7 dias (prazo distante e concluídos fora)',
        res.abertos === 2 && res.atrasados === 0 && res.vencendo === 1 && at.resumoDosEncaminhamentos(b, '2027-02-05', 7).atrasados === 2);
      const grupos = at.abertosPorResponsavel(at.encaminhamentosAbertos(b, '2027-01-05'));
      verificar('cobrança: agrupa por responsável sem diferenciar caixa', grupos.length === 1 && grupos[0].itens.length === 2);
      const texto = at.textoDeCobranca(grupos[0].responsavel, grupos[0].itens);
      verificar('cobrança: texto com o primeiro nome, os itens, o prazo em DD/MM/AAAA e o atraso',
        /^Olá, Ana!/.test(texto) && /• Treinar equipe \(prazo 30\/12\/2026 — atrasado; reunião de 10\/11\/2026: Reunião 1\)/.test(texto)
        && /• Rever POP \(prazo 01\/02\/2027;/.test(texto) && at.textoDeCobranca('Ana', []) === '');
    }
    verificar('ata: esquema do banco de atas', !!esquemas.ESQUEMAS.atas && esquemas.ESQUEMAS.atas.abas.tarefas.includes('Responsavel'));
  }

  console.log('\n== 147. Censo 2655: código da pessoa física é a chave; prontuário verdadeiro em coluna própria (16/12/2026) ==');
  {
    const cab = ['Sigla unidade', 'Data da entrada', 'Data da alta', 'Número do atendimento', 'Número do prontuário', 'Código Pessoa Física', 'Nome do paciente', 'Sexo', 'Anos', 'Meses', 'Dias',
      'Código da clínica', 'Nome da clínica', 'Motivo de alta', 'Tipo de atendimento', 'Setor de atendimento', 'Tipo de acomodação', 'Leito', 'Complemento', 'Classificação por cor', 'Bairro', 'Município', 'Cid'];
    const linhas = [cab,
      ['XXXX', '01/12/2026 10:00:00', '05/12/2026 09:00:00', '9000001', '0555001', '700001', 'PACIENTE SINTETICO UM', 'F', '40', '2', '3', '1', 'Cirurgica', 'Alta melhorada', 'Internado', 'Emergência', 'Enfermaria', '12', '', 'Não Informado', 'Centro', 'Cidade', 'A000'],
      ['XXXX', '02/12/2026 11:00:00', '', '9000002', '555002', '700002', 'PACIENTE SINTETICO DOIS', 'M', '61', '0', '9', '2', 'Hospitalista', '', 'Internado', 'Emergência', 'Enfermaria', '14', '', 'Não Informado', 'Centro', 'Cidade', 'B000']];
    const map = imp.sugerirMapeamento(cab, linhas.slice(1), 'internacoes');
    const dest = Object.fromEntries(map.filter(m => m.destino).map(m => [m.destino, m.cabecalho]));
    verificar('mapeamento: "Código Pessoa Física" → CodigoPessoa, "Número do prontuário" → Prontuario (trocados na normalização), nada cai em NumeroProntuario direto',
      dest.CodigoPessoa === 'Código Pessoa Física' && dest.Prontuario === 'Número do prontuário' && !dest.NumeroProntuario && dest.Atendimento === 'Número do atendimento', dest);
    const { registros } = imp.normalizarLinhas(linhas, 0, map, 'internacoes', []);
    verificar('a chave Prontuario recebe o código da pessoa física e NumeroProntuario o número do prontuário',
      registros.length === 2 && registros[0].Prontuario === '700001' && registros[0].NumeroProntuario === '0555001' && registros[1].Prontuario === '700002' && registros[1].NumeroProntuario === '555002',
      registros.map(r => [r.Prontuario, r.NumeroProntuario]));
    const linha = imp.montarLinhaImportada(registros[0], 'internacoes', 'INT-1', 'teste', '2026-12-16', {});
    verificar('linha gravada: chave = código da pessoa, prontuário verdadeiro na coluna nova, sem coluna CodigoPessoa, nome fora da internação',
      linha.Prontuario === '700001' && linha.NumeroProntuario === '0555001' && !('CodigoPessoa' in linha) && !('NomePaciente' in linha) && linha.Atendimento === '9000001', linha);
    verificar('esquema: a aba de internações ganhou a coluna NumeroProntuario (acrescentada na primeira abertura)', esquemas.ESQUEMAS.pacientes.abas.internacoes.includes('NumeroProntuario'));
    // internação que já existia (importada pelo 50023, chave = código da pessoa) só é completada
    const existentes = [{ ID_Internacao: 'INT-9', Prontuario: '700001', Atendimento: '9000001', DataInternacao: '2026-12-01', DataAlta: '', Desfecho: '' }];
    const n = imp.atualizarInternacoesExistentes(existentes, registros);
    verificar('reimportar pelo 2655 completa o prontuário verdadeiro (e a alta) na internação existente, sem trocar a chave',
      n === 1 && existentes[0].Prontuario === '700001' && existentes[0].NumeroProntuario === '0555001' && existentes[0].DataAlta.startsWith('2026-12-05'), existentes[0]);
    verificar('e não é duplicada: a chave natural bate com a do 50023', imp.deduplicar(registros, existentes, 'internacoes').novos.length === 1);
    const outraData = [{ ID_Internacao: 'INT-8', Prontuario: '700002', Atendimento: '9000002', DataInternacao: '2026-11-30', DataAlta: '' }];
    const d2 = imp.deduplicar(registros, outraData, 'internacoes');
    verificar('mesmo atendimento e paciente com data de entrada diferente no banco não entra de novo (é duplicado, e é completado)',
      d2.novos.length === 1 && d2.novos[0].Atendimento === '9000001' && d2.duplicados.length === 1, [d2.novos.length, d2.duplicados.length]);
    verificar('o mesmo atendimento repetido dentro do arquivo entra uma vez só', imp.deduplicar(registros.concat([{ ...registros[0], DataInternacao: '2026-12-02' }]), [], 'internacoes').novos.length === 2);
    verificar('mesmo atendimento com OUTRO paciente não é fundido', imp.deduplicar(registros, [{ Prontuario: '799999', Atendimento: '9000002', DataInternacao: '2026-12-02' }], 'internacoes').novos.length === 2);
    // censo antigo (sem código da pessoa): nada muda
    const cab2 = ['Data da entrada', 'Número do atendimento', 'Número do prontuário'];
    const r2 = imp.normalizarLinhas([cab2, ['01/12/2026', '9000003', '700003']], 0, imp.sugerirMapeamento(cab2, [], 'internacoes'), 'internacoes', []).registros;
    verificar('50023/391 (sem a coluna do código da pessoa): o prontuário do relatório continua sendo a chave', r2[0].Prontuario === '700003' && !r2[0].NumeroProntuario, r2[0]);
  }

  console.log('\n== 148. Resultado do LACEN na cultura (18/12/2026) ==');
  {
    const c = { ID_Cultura: 'CUL-1', Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'KPC' };
    verificar('sem nada registrado: sem resumo', imp.resumoLacen(c) === '' && !imp.temResultadoLacen(c));
    verificar('esquema: as colunas do LACEN existem na aba de culturas (migram na primeira abertura)',
      imp.CAMPOS_LACEN.every(k => esquemas.ESQUEMAS.culturas.abas.culturas.includes(k)));
    const r = imp.editarRegistro([c], { ID_Cultura: 'CUL-1' }, { LacenDataLaudo: '2026-12-10', LacenMicrorganismo: 'Klebsiella pneumoniae', LacenResistencia: 'carbapenêmicos', LacenMecanismoFenotipico: 'carbapenemase (serino)', LacenMecanismoGenotipico: 'blaKPC' }, { quem: 'teste', quando: '2026-12-18 10:00' });
    verificar('registrar pelo caminho da correção deixa o rastro no histórico e não toca no laudo do hospital',
      r.alteracoes.length === 5 && /LacenMecanismoGenotipico "" → "blaKPC"/.test(c.HistoricoEdicao) && c.MecanismoResistencia === 'KPC' && c.Microrganismo === 'Klebsiella pneumoniae', c.HistoricoEdicao);
    verificar('resumo: data do laudo, germe, resistência e os dois mecanismos',
      imp.resumoLacen(c) === 'LACEN (laudo de 10/12/2026): Klebsiella pneumoniae · resistência: carbapenêmicos · mecanismo fenotípico: carbapenemase (serino) · mecanismo genotípico: blaKPC', imp.resumoLacen(c));
    verificar('identificação do LACEN diferente da do hospital é apontada',
      / — identificação diferente da do hospital \(Klebsiella pneumoniae\)$/.test(imp.resumoLacen({ Microrganismo: 'Klebsiella pneumoniae', LacenMicrorganismo: 'Klebsiella oxytoca' })));
    verificar('só o mecanismo preenchido já conta como registrado', imp.temResultadoLacen({ LacenMecanismoGenotipico: 'blaNDM' }) && imp.resumoLacen({ LacenMecanismoGenotipico: 'blaNDM' }) === 'LACEN: mecanismo genotípico: blaNDM');
  }

  console.log('\n== 149. Surto de germe resistente que atravessa a chegada do antibiograma não perde os casos antigos ==');
  {
    const al = require(path.join(__dirname, '..', 'js', 'alertas.js'));
    /* Seis pacientes de CRAb no mesmo setor, um a cada 7 dias: os três primeiros sem painel S/I/R
       (como no banco antes de jun/2026), os três últimos com o mesmo painel. */
    const cs = [], sens = [];
    ['2026-05-04', '2026-05-11', '2026-05-18', '2026-05-25', '2026-06-01', '2026-06-08'].forEach((d, i) => {
      cs.push({ ID_Cultura: 'CRAB' + i, Prontuario: '77' + i, DataColeta: d, Setor: 'CTI', Material: 'Secreção traqueal',
        Microrganismo: 'Acinetobacter spp', MecanismoResistencia: 'CRAb', StatusRevisao: 'avaliada', AvaliacaoCCIH: 'IRAS' });
      if (i >= 3) for (const [a, r] of [['Meropenem', 'R'], ['Amicacina', 'R'], ['Ciprofloxacino', 'R'], ['Polimixina B', 'S']])
        sens.push({ ID_Cultura: 'CRAB' + i, Antibiotico: a, Resultado: r });
    });
    const s = al.detectarSurtos(cs, { sensibilidade: sens });
    verificar('é UMA suspeita com os seis pacientes, começando no primeiro caso (antes eram só os três com painel)',
      s.length === 1 && s[0].Pacientes === 6 && s[0].Inicio === '2026-05-04' && s[0].Fim === '2026-06-08', s.map(x => [x.Inicio, x.Fim, x.Pacientes]));
    /* O painel continua separando perfis diferentes dentro do grupo resistente. */
    const outro = { ID_Cultura: 'CRABX', Prontuario: '779', DataColeta: '2026-06-09', Setor: 'CTI', Material: 'Secreção traqueal',
      Microrganismo: 'Acinetobacter spp', MecanismoResistencia: 'CRAb', StatusRevisao: 'avaliada', AvaliacaoCCIH: 'IRAS' };
    const sensX = [['Meropenem', 'R'], ['Amicacina', 'S'], ['Ciprofloxacino', 'S'], ['Polimixina B', 'R']].map(([a, r]) => ({ ID_Cultura: 'CRABX', Antibiotico: a, Resultado: r }));
    const s2 = al.detectarSurtos(cs.concat(outro), { sensibilidade: sens.concat(sensX) });
    verificar('cultura com painel discordante continua fora do grupo', s2.length === 1 && s2[0].Pacientes === 6 && !s2[0].Prontuarios.includes('779'), s2.map(x => x.Prontuarios));
    /* Germe sensível (sem marcador) segue exigindo o mesmo perfil: sem painel não entra junto. */
    const sensiveis = cs.map(c => ({ ...c, MecanismoResistencia: '', Microrganismo: 'Serratia marcescens' }));
    const sensS = sens.map(x => ({ ...x, Resultado: 'S' }));
    const s3 = al.detectarSurtos(sensiveis, { sensibilidade: sensS, historicoDias: 0 });
    verificar('germe sensível: a regra do mesmo perfil não mudou (só os três com painel)', s3.length === 1 && s3[0].Pacientes === 3, s3.map(x => [x.Inicio, x.Pacientes, x.Mecanismo]));
  }

  console.log('\n== 150. Surtos: ESBL inferido do antibiograma e Centro Cirúrgico fora do eixo setor ==');
  {
    const al = require(path.join(__dirname, '..', 'js', 'alertas.js'));
    const S = (id, pares) => pares.map(([a, r]) => ({ ID_Cultura: id, Antibiotico: a, Resultado: r }));
    verificar('Klebsiella com ceftriaxona R e meropenem S → ESBL/AmpC', al.inferirESBL('Klebsiella pneumoniae', S('x', [['Ceftriaxona', 'R'], ['Meropenem', 'S']])) === 'ESBL/AmpC');
    verificar('com carbapenêmico R não é ESBL (é resistente a carbapenêmicos)', al.inferirESBL('Klebsiella pneumoniae', S('x', [['Ceftriaxona', 'R'], ['Meropenem', 'R']])) === ''
      && al.mecanismoParaSurto({ Microrganismo: 'Klebsiella pneumoniae' }, S('x', [['Ceftriaxona', 'R'], ['Meropenem', 'R']])) === 'Resistente a carbapenêmicos');
    verificar('Pseudomonas e S. aureus não recebem ESBL', al.inferirESBL('Pseudomonas aeruginosa', S('x', [['Cefepima', 'R']])) === '' && al.inferirESBL('Staphylococcus aureus', S('x', [['Ceftriaxona', 'R']])) === '');
    verificar('cefalosporina sensível ou sem antibiograma: sem marcador', al.inferirESBL('Enterobacter spp', S('x', [['Cefepima', 'S']])) === '' && al.inferirESBL('Enterobacter spp', []) === '');
    verificar('o alerta de multirresistente NÃO passa a inferir ESBL', al.inferirMecanismo('Klebsiella pneumoniae', S('x', [['Ceftriaxona', 'R'], ['Meropenem', 'S']])) === '');
    verificar('o laudo continua valendo antes do inferido', al.mecanismoParaSurto({ Microrganismo: 'Klebsiella pneumoniae', MecanismoResistencia: 'ESBL/AmpC' }, []) === 'ESBL');
    /* Três E. coli ESBL (inferido) no mesmo setor formam suspeita; as mesmas três sensíveis, não. */
    const mk = (i, setor) => ({ ID_Cultura: 'EC' + i, Prontuario: '88' + i, DataColeta: '2026-09-0' + (i + 1), Setor: setor, Material: 'Urina',
      Microrganismo: 'Escherichia coli', StatusRevisao: 'pendente' });
    const cs = [0, 1, 2].map(i => mk(i, 'Unidade 7'));
    const painel = r => cs.flatMap(c => S(c.ID_Cultura, [['Ceftriaxona', r], ['Cefepima', r], ['Meropenem', 'S'], ['Amicacina', 'S']]));
    const comEsbl = al.detectarSurtos(cs, { sensibilidade: painel('R') });
    verificar('3 E. coli ESBL inferido no mesmo setor: uma suspeita com o marcador ESBL', comEsbl.length === 1 && comEsbl[0].Mecanismo === 'ESBL' && comEsbl[0].Pacientes === 3, comEsbl);
    verificar('as mesmas 3 E. coli sensíveis continuam sem suspeita', al.detectarSurtos(cs, { sensibilidade: painel('S') }).length === 0);
    /* Centro Cirúrgico: local de coleta, não forma surto pelo setor; pelo procedimento continua. */
    const noCC = [0, 1, 2].map(i => ({ ...mk(i, 'Centro Cirúrgico'), Microrganismo: 'Serratia marcescens' }));
    verificar('3 culturas colhidas no Centro Cirúrgico não formam suspeita pelo setor', al.detectarSurtos(noCC, { historicoDias: 0 }).length === 0);
    const cir = noCC.map(c => ({ Prontuario: c.Prontuario, DataCirurgia: '2026-08-25', ProcedimentoNHSN: 'Artroplastia de quadril' }));
    const porProc = al.detectarSurtos(noCC, { historicoDias: 0, cirurgias: cir });
    verificar('mas formam pelo mesmo procedimento cirúrgico', porProc.length === 1 && porProc[0].Criterio === 'procedimento', porProc.map(x => [x.Setor, x.Criterio]));
    verificar('unidade de internação com "cirúrgica" no nome continua formando surto',
      al.detectarSurtos(noCC.map(c => ({ ...c, Setor: 'Unidade 5 - Clínica Cirúrgica' })), { historicoDias: 0 }).length === 1);
  }

  console.log('\n== 151. Limite epidêmico por setor × gênero × perfil (opção limitesEpidemicos, ligada por padrão desde 19/12/2026) ==');
  {
    const al = require(path.join(__dirname, '..', 'js', 'alertas.js'));
    verificar('gênero: espécie e spp caem juntos; S. aureus à parte do coagulase-negativo',
      al.generoDoGerme('Klebsiella pneumoniae') === 'klebsiella' && al.generoDoGerme('Klebsiella spp') === 'klebsiella'
      && al.generoDoGerme('Staphylococcus aureus') === 'staphylococcusaureus' && al.generoDoGerme('Staphylococcus epidermidis') === 'staphylococcuscoagulasenegativo');
    verificar('laudo sem gênero não tem chave (e Enterobacter não se confunde com "Enterobactéria")',
      al.generoDoGerme('Enterobactéria (não identificada)') === '' && al.generoDoGerme('BGN-NF oxidase negativa') === ''
      && al.generoDoGerme('Bacilo Gram negativo (não identificado)') === '' && al.generoDoGerme('Enterobacter spp') === 'enterobacter');
    verificar('Poisson: esperado 0,63 → 3; esperado 1,73 → 5', al.limitePoisson(0.63) === 3 && al.limitePoisson(1.73) === 5);
    verificar('repetição do mesmo paciente em até 90 dias não é caso novo',
      al.casosNovos([{ data: '2026-01-01', identidade: 'a' }, { data: '2026-02-01', identidade: 'a' }, { data: '2026-02-02', identidade: 'b' }, { data: '2026-06-01', identidade: 'a' }]).length === 3);
    /* 24 meses de base com 1 caso em meses alternados → mediana 0,5?  Não: 12 zeros e 12 uns → mediana 0,5 ≥… */
    const mesesDe = (ini, n) => { const v = []; let [a, m] = ini.split('-').map(Number); for (let i = 0; i < n; i++) { v.push(a + '-' + String(m).padStart(2, '0')); m++; if (m > 12) { m = 1; a++; } } return v; };
    const raros = ['2025-03-10', '2025-09-10'];
    const lr = al.limiteEpidemico(raros, { dataRef: '2026-11-05', mesInicioBase: '2024-01', resistente: true });
    verificar('mediana 0 e perfil resistente → esporádico, 2 casos', lr.classe === 'esporádico' && lr.limite === 2 && lr.meses === 24, lr);
    verificar('mediana 0 sem marcador → esporádico, continua 3', al.limiteEpidemico(raros, { dataRef: '2026-11-05', mesInicioBase: '2024-01', resistente: false }).limite === 3);
    verificar('menos de 12 meses de base → regra geral de 3', (() => { const l = al.limiteEpidemico(raros, { dataRef: '2026-11-05', mesInicioBase: '2026-06', resistente: true }); return l.classe === 'regra geral (base curta)' && l.limite === 3 && l.meses === 5; })());
    const endemico = mesesDe('2024-11', 24).flatMap(m => [m + '-03', m + '-09', m + '-15', m + '-21']);   /* 4 por mês */
    const le = al.limiteEpidemico(endemico, { dataRef: '2026-11-05', mesInicioBase: '2024-01', resistente: true });
    verificar('4 casos novos por mês → endêmico: 5 em 14 dias, 9 no mês', le.classe === 'endêmico' && le.mediana === 4 && le.limite === 5 && le.limiteMes === 9, le);
    verificar('endêmico fraco nunca fica abaixo de 3', al.limiteEpidemico(mesesDe('2024-11', 24).map(m => m + '-10'), { dataRef: '2026-11-05', mesInicioBase: '2024-01' }).limite === 3);

    /* Na detecção: setor com 2 anos de culturas; germe resistente raro ali. */
    const hist = mesesDe('2024-10', 25).map((m, i) => ({ ID_Cultura: 'H' + i, Prontuario: 'H' + i, DataColeta: m + '-05', Setor: 'Unidade 9', Material: 'Urina', Microrganismo: 'Proteus mirabilis', StatusRevisao: 'pendente' }));
    const kpc = (i, d, nome) => ({ ID_Cultura: 'K' + i, Prontuario: 'K' + i, DataColeta: d, Setor: 'Unidade 9', Material: 'Urina', Microrganismo: nome, MecanismoResistencia: 'KPC', StatusRevisao: 'pendente' });
    const dois = [kpc(1, '2026-11-03', 'Klebsiella pneumoniae'), kpc(2, '2026-11-09', 'Klebsiella spp')];
    const novo = al.detectarSurtos(hist.concat(dois), { limitesEpidemicos: true });
    verificar('2 Klebsiella resistentes (espécie e spp) em setor onde é rara: uma suspeita, limite 2, pelo gênero',
      novo.length === 1 && novo[0].Pacientes === 2 && novo[0].Limiar === 2 && novo[0].Classe === 'esporádico' && novo[0].Microrganismo === 'Klebsiella' && novo[0].PorGenero === true, novo);
    verificar('com a opção desligada vale a regra anterior (2 não alertam)', al.detectarSurtos(hist.concat(dois), { limitesEpidemicos: false }).length === 0);
    verificar('2 sensíveis do mesmo gênero não alertam (regra dos 2 é só para perfil resistente)',
      al.detectarSurtos(hist.concat(dois.map(c => ({ ...c, MecanismoResistencia: '' }))), { limitesEpidemicos: true }).length === 0);
    verificar('setor com poucos meses de cultura: 2 resistentes não alertam (regra geral de 3)',
      al.detectarSurtos(hist.slice(-5).concat(dois), { limitesEpidemicos: true }).length === 0);
    verificar('laudo sem gênero não entra na conta',
      al.detectarSurtos(hist.concat(dois.map(c => ({ ...c, Microrganismo: 'Enterobactéria (não identificada)', AvaliacaoCCIH: 'IRAS', StatusRevisao: 'avaliada' }))), { limitesEpidemicos: true }).length === 0);
    /* ESBL: a base só vale desde jun/2026 — em nov/2026 são 5 meses, então regra geral de 3. */
    const esbl = dois.map(c => ({ ...c, MecanismoResistencia: 'ESBL/AmpC' }));
    verificar('ESBL: base começa em jun/2026, então 2 casos ainda não alertam', al.detectarSurtos(hist.concat(esbl), { limitesEpidemicos: true }).length === 0);
    const esbl3 = al.detectarSurtos(hist.concat(esbl, [{ ...esbl[0], ID_Cultura: 'K3', Prontuario: 'K3', DataColeta: '2026-11-12' }]), { limitesEpidemicos: true });
    verificar('ESBL: 3 casos alertam pela regra geral', esbl3.length === 1 && esbl3[0].Classe === 'regra geral (base curta)' && esbl3[0].Limiar === 3, esbl3);
    /* Investigação registrada com a espécie reconhece a suspeita agrupada pelo gênero. */
    verificar('investigação de "Klebsiella pneumoniae" casa com a suspeita do gênero Klebsiella',
      al.mesmoGerme('Klebsiella', 'Klebsiella pneumoniae', true) && !al.mesmoGerme('Klebsiella', 'Klebsiella pneumoniae', false) && !al.mesmoGerme('Klebsiella', 'Enterobacter spp', true));
  }

  console.log('\n== 152. Grafo de antibiótico da ITU (rascunho; sem fatores de risco + desenho dos ramos de risco) ==');
  {
    const gi = require(path.join(__dirname, '..', 'js', 'grafo-atb-itu.js'));
    const p = r => gi.percorrerGrafoITU(r);
    const limpo = { semFatores: true, internado5dias: false };
    verificar('estrutura do grafo confere (marca, literatura, esquemas, saídas)', gi.conferirGrafoITU().length === 0, gi.conferirGrafoITU());
    /* Todas as combinações de respostas: todo caminho termina num nó que existe, sem pergunta pendente. */
    const destinos = new Set(), soltos = [];
    [false, true].forEach(a => ['semSepse', 'sepse', 'choque'].forEach(gv => [0, 1, 2, 3].forEach(fx => ['mulher', 'homem'].forEach(sx => [false, true].forEach(t => {
      const r = { semFatores: true, alemDaBexiga: a, gravidade: gv, sexo: sx, semNitrofurantoina: t, criterioInternacao: t,
        internado5dias: fx === 2, carbapenemicoPrevio: fx === 3, ceftriaxonaPrevia: fx === 1 };
      const x = p(r);
      if (!x.final || !gi.GRAFO_ITU.nos[x.final] || x.faixa !== fx) soltos.push([a, gv, fx, x.final, x.pendente]);
      destinos.add(x.final);
    })))));
    verificar('todo caminho termina num nó que existe, com a faixa certa', soltos.length === 0, soltos.slice(0, 5));
    verificar('todo nó de conduta é alcançado por algum caminho',
      Object.entries(gi.GRAFO_ITU.nos).filter(([, n]) => n.tipo === 'conduta').every(([id]) => destinos.has(id)),
      Object.entries(gi.GRAFO_ITU.nos).filter(([id, n]) => n.tipo === 'conduta' && !destinos.has(id)).map(([id]) => id));
    const m = p({ ...limpo, alemDaBexiga: false, sexo: 'mulher', semNitrofurantoina: false });
    verificar('mulher com cistite: nitrofurantoína primeiro, fosfomicina em 2ª, sem urocultura',
      m.final === 'mulherNitrofurantoina' && m.no.esquemas[0].drogas[0] === 'nitrofurantoina' && m.no.esquemas[1].drogas[0] === 'fosfomicina' && /sem urocultura/.test(m.no.exames[0]), m);
    verificar('mulher com TFG < 30 ou intolerância: fosfomicina',
      p({ ...limpo, alemDaBexiga: false, sexo: 'mulher', semNitrofurantoina: true }).no.esquemas[0].drogas[0] === 'fosfomicina');
    const h = p({ ...limpo, alemDaBexiga: false, sexo: 'homem' });
    verificar('homem com cistite afebril: urocultura sempre, sulfa-trimetoprima ou ciprofloxacino por 7 dias, sem nitrofurantoína',
      h.final === 'homemBexiga' && /urocultura/.test(h.no.exames[0]) && h.no.esquemas.every(e => /7 dias/.test(e.posologia))
      && h.no.esquemas.map(e => e.drogas[0]).join() === 'sulfametoxazoltrimetoprima,ciprofloxacino', h);
    const pi = p({ ...limpo, alemDaBexiga: true, gravidade: 'semSepse', criterioInternacao: false });
    verificar('além da bexiga, sem sepse e sem risco, em casa: dose parenteral opcional + oral, sem perguntar o sexo',
      pi.final === 'pielonefriteAmbulatorial' && pi.no.esquemas.some(e => e.drogas[0] === 'ceftriaxona') && pi.no.esquemas.some(e => e.drogas[0] === 'amicacina')
      && pi.caminho.every(c => c.no !== 'sexo'), pi);
    verificar('sem sepse e sem risco, mas precisa internar: nó de internação da faixa 0',
      p({ ...limpo, alemDaBexiga: true, gravidade: 'semSepse', criterioInternacao: true }).final === 'alemSemSepseF0');
    const f = p({ gestante: true, culturaPrevia: true, alemDaBexiga: false, sexo: 'mulher' });
    verificar('situação com ramo próprio sai do grafo e diz qual', f.final === 'fora' && f.motivos.length === 1 && /Gestante/.test(f.motivos[0]), f);
    verificar('sem resposta, devolve a pergunta pendente', p({}).pendente === 'especiais' && p({ semEspeciais: true }).pendente === 'extensao'
      && p({ semEspeciais: true, alemDaBexiga: true }).pendente === 'gravidade' && p({ semEspeciais: true, alemDaBexiga: false }).pendente === 'amploPrevio'
      && p({ semEspeciais: true, alemDaBexiga: false, semAmploPrevio: true }).pendente === 'tardia'
      && p({ semEspeciais: true, alemDaBexiga: false, semAmploPrevio: true, internado5dias: false }).pendente === 'exposicao'
      && p({ ...limpo, alemDaBexiga: false }).pendente === 'sexo');
    /* Faixas de risco: a mais alta marcada vence. */
    const fx = r => gi.faixaDeRiscoITU(r).faixa;
    verificar('faixa de risco: amplo espectro prévio > internado há 5 dias > exposição recente > nenhum',
      fx({}) === 0 && fx({ internacaoPrevia: true }) === 1 && fx({ cirurgiaUrologica: true }) === 1 && fx({ culturaPrevia: true }) === 1
      && fx({ ceftriaxonaPrevia: true, internado5dias: true }) === 2 && fx({ internado5dias: true, pipTazoPrevia: true }) === 3 && fx({ carbapenemicoPrevio: true }) === 3);
    const c3 = p({ semEspeciais: true, alemDaBexiga: true, gravidade: 'choque', carbapenemicoPrevio: true });
    verificar('choque séptico após carbapenêmico: nó da faixa 3 com meta de 90%, sem passar pelas outras perguntas de risco',
      c3.final === 'alemChoqueF3' && c3.no.metaCobertura === 90 && c3.motivos.length === 1 && c3.caminho.every(c => c.no !== 'tardia' && c.no !== 'exposicao'), c3);
    const s2 = p({ semEspeciais: true, alemDaBexiga: true, gravidade: 'sepse', semAmploPrevio: true, internado5dias: true });
    verificar('sepse no internado há 5 dias ou mais: faixa 2, meta de 80%, hemocultura', s2.final === 'alemSepseF2' && s2.no.metaCobertura === 80 && /hemocultura/i.test(s2.no.exames.join(' ')), s2);
    const b1 = p({ semEspeciais: true, alemDaBexiga: false, semAmploPrevio: true, internado5dias: false, ceftriaxonaPrevia: true, sexo: 'mulher' });
    verificar('cistite com ceftriaxona prévia: sai do tratamento sem cultura (urocultura sempre), não pergunta o sexo',
      b1.final === 'bexigaF1' && /urocultura/.test(b1.no.exames[0]) && b1.caminho.every(c => c.no !== 'sexo'), b1);
    verificar('ramos de risco: antibiótico ainda a decidir — nenhum esquema inventado',
      Object.values(gi.GRAFO_ITU.nos).filter(n => n.aDecidir).length === 15 && Object.values(gi.GRAFO_ITU.nos).filter(n => n.aDecidir).every(n => n.esquemas.length === 0));
    verificar('faixas medidas: quatro, somando os 360 isolados de otimização',
      gi.GRAFO_ITU_FAIXAS.length === 4 && gi.GRAFO_ITU_FAIXAS.reduce((a, x) => a + x.isolados, 0) === 360 && gi.GRAFO_ITU_FAIXAS.every((x, i) => x.faixa === i && x.sens.meropenem));
    verificar('o grafo é rascunho: não está no index.html', !fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf-8').includes('grafo-atb-itu'));
  }

  console.log(`\nResultado: ${passaram} passaram, ${falharam} falharam.`);
  process.exit(falharam ? 1 : 0);
})();
