/* Grafo de decisão de antibiótico — piloto: ITU do adulto (RASCUNHO, não está em uso).
   A CCIH quer trocar o "manual" por um grafo (docs/decisoes.md, 19/12/2026). Este arquivo guarda o
   grafo como DADO: nós de pergunta e nós de conduta, cada um com o que a literatura diz, a força da
   evidência, as limitações e o dado local medido. O protocolo em uso continua sendo o de
   js/protocolo-atb.js — nada aqui chega à tela nem ao miniapp antes da validação (por isso o arquivo
   não está no index.html).

   Trecho montado até aqui (20/12/2026): adulto AMBULATORIAL, SEM fatores de risco. Qualquer fator
   marcado tira o paciente do trecho (nó `fora`), até os ramos dos fatores serem montados.

   Marca de cada nó: CONSENSO (diretrizes concordam), DIVERGÊNCIA (diretrizes discordam — a escolha é
   da CCIH), SEM EVIDÊNCIA (opinião), DADO LOCAL (depende da microbiologia do hospital).
   `conferido: false` = a fonte foi lida só por resumo; não vira regra antes de conferir no original.
   Dado local = uroculturas de jun–dez/2026 dos pacientes de otimização (os 60 do teste ficam fora). */

const GRAFO_ITU_VERSAO = '2026-12-20-rascunho-1';

/* Fatores que tiram o paciente do trecho "sem fatores de risco". Os ramos de cada um vêm depois. */
const GRAFO_ITU_FATORES = [
  ['gestante', 'Gestante'],
  ['sonda', 'Sonda vesical de demora (ou retirada há menos de 48 h)'],
  ['obstrucao', 'Obstrução ou cálculo urinário conhecido'],
  ['procedimentoUrologico', 'Cirurgia ou procedimento urológico recente'],
  ['imunossuprimido', 'Transplante renal ou imunossupressão'],
  ['internacaoRecente', 'Internação nos últimos 3 meses (ou internado agora)'],
  ['antibioticoRecente', 'Antibiótico nos últimos 3 meses'],
  ['culturaPrevia', 'Urocultura positiva no último ano'],
  ['falhaOuRecidiva', 'Falha do tratamento em curso ou recidiva após antibiótico']
];

const GRAFO_ITU = {
  inicio: 'fatores',
  nos: {
    fatores: {
      tipo: 'pergunta', id: 'fatores', rotulo: 'Algum fator de risco?', marca: 'CONSENSO',
      literatura: 'IDSA 2025 e EAU 2026 separam primeiro pela extensão da infecção e tratam hospedeiro, dispositivo, '
        + 'história de tratamento e cultura como modificadores. Resistência prévia é o melhor preditor individual.',
      limitacoes: 'A classificação é de consenso, sem validação prospectiva. Escores externos de ESBL não se transportam '
        + '(AUC 0,47 na única validação latino-americana).',
      dadoLocal: 'Com urocultura positiva no ano anterior (26 isolados): Klebsiella passa a ser o agente mais comum e a '
        + 'ceftriaxona cai de 71% para 39% de sensibilidade.',
      conferido: true,
      proximo(r) { return GRAFO_ITU_FATORES.some(([id]) => r[id]) ? 'fora' : 'extensao'; }
    },
    extensao: {
      tipo: 'pergunta', id: 'alemDaBexiga', rotulo: 'Febre, calafrios, dor lombar ou outro sinal além da bexiga?', marca: 'CONSENSO',
      literatura: 'IDSA 2025: infecção confinada à bexiga, sem febre = não complicada (homem ou mulher); qualquer sinal além '
        + 'da bexiga = complicada. EAU 2026 converge (localizada × sistêmica).',
      limitacoes: 'Definição de consenso. As caixas de classificação da IDSA 2025 foram lidas por trecho de busca.',
      conferido: false,
      proximo(r) { return r.alemDaBexiga ? 'internar' : 'sexo'; }
    },
    sexo: {
      tipo: 'pergunta', id: 'sexo', rotulo: 'Sexo', marca: 'DIVERGÊNCIA',
      literatura: 'IDSA 2025 e EAU 2026 não tratam mais o sexo masculino como critério de "complicada"; o que conta é o '
        + 'envolvimento prostático. O protocolo atual do HNSC trata todo homem como ITU complicada.',
      limitacoes: 'Sem ensaio comparando condutas pela classificação nova.',
      conferido: true,
      proximo(r) { return r.sexo === 'homem' ? 'homemBexiga' : 'tolerancia'; }
    },
    tolerancia: {
      tipo: 'pergunta', id: 'semNitrofurantoina', rotulo: 'TFG < 30 mL/min, intolerância ou alergia à nitrofurantoína?', marca: 'DIVERGÊNCIA',
      literatura: 'Corte de função renal: EAU, WikiGuidelines e Beers usam < 30; NICE usa 45; a bula usa 60 (sem base clínica — '
        + 'Oplinger 2013). O protocolo do HNSC usa 30.',
      limitacoes: 'Só coortes retrospectivas; uma coorte em homens aponta no sentido contrário.',
      conferido: false,
      proximo(r) { return r.semNitrofurantoina ? 'mulherFosfomicina' : 'mulherNitrofurantoina'; }
    },
    internar: {
      tipo: 'pergunta', id: 'criterioInternacao', rotulo: 'Sepse, instabilidade, vômitos ou via oral inviável (critério de internação)?', marca: 'CONSENSO',
      literatura: 'IDSA 2025: primeiro passo além da bexiga é a gravidade (choque, sepse, sem sepse).',
      limitacoes: 'Recomendações condicionais.',
      conferido: true,
      proximo(r) { return r.criterioInternacao ? 'fora' : 'pielonefriteAmbulatorial'; }
    },

    mulherNitrofurantoina: {
      tipo: 'conduta', rotulo: 'Cistite na mulher sem fatores de risco', marca: 'CONSENSO',
      exames: ['Diagnóstico clínico — sem urocultura de rotina.'],
      esquemas: [
        { rotulo: '1ª escolha', posologia: 'Nitrofurantoína 100 mg VO 12/12h por 5 dias', drogas: ['nitrofurantoina'] },
        { rotulo: '2ª escolha', posologia: 'Fosfomicina trometamol 3 g VO, dose única', drogas: ['fosfomicina'] }],
      literatura: 'Nitrofurantoína 5 dias é a âncora de IDSA 2010, EAU, NICE e WikiGuidelines. Huttner 2018 (ensaio aberto, '
        + '513 mulheres): resolução clínica em 28 dias de 70% com nitrofurantoína × 58% com fosfomicina dose única.',
      limitacoes: 'Huttner: aberto, só mulheres, TFG ≥ 30; a nitrofurantoína do ensaio foi 100 mg 8/8h. A posologia aqui é a '
        + 'do protocolo do HNSC. A EAU 2026 ainda põe a fosfomicina em 1ª linha.',
      dadoLocal: 'SEM MEDIDA: nitrofurantoína e fosfomicina foram testadas em 3 de 180 E. coli. Santa Catarina (Itajaí 2018): '
        + '2,9% e 0,7% de resistência.',
      decisaoCCIH: '20/12/2026: nitrofurantoína em 1ª escolha, fosfomicina em 2ª.',
      conferido: true
    },
    mulherFosfomicina: {
      tipo: 'conduta', rotulo: 'Cistite na mulher sem fatores de risco — nitrofurantoína não pode', marca: 'SEM EVIDÊNCIA',
      exames: ['Diagnóstico clínico — sem urocultura de rotina.'],
      esquemas: [{ rotulo: '1ª escolha (sem nitrofurantoína)', posologia: 'Fosfomicina trometamol 3 g VO, dose única', drogas: ['fosfomicina'] }],
      literatura: 'Fosfomicina é a alternativa das diretrizes (SBI/Febrasgo/SBU 2020 a põe em 1ª linha).',
      limitacoes: 'Inferior à nitrofurantoína no único ensaio moderno. Com TFG baixa a bula indica nível urinário útil até '
        + '~10 mL/min, sem estudo de desfecho nessa faixa.',
      dadoLocal: 'SEM MEDIDA (3 testes).',
      conferido: false
    },
    homemBexiga: {
      tipo: 'conduta', rotulo: 'Cistite no homem sem febre e sem fatores de risco', marca: 'DADO LOCAL',
      exames: ['Urina tipo 1 e urocultura com antibiograma ANTES da primeira dose — sempre.'],
      esquemas: [
        { rotulo: 'Opção', posologia: 'Sulfametoxazol + trimetoprima 800/160 mg VO 12/12h por 7 dias', drogas: ['sulfametoxazoltrimetoprima'], doseAConferir: true },
        { rotulo: 'Opção', posologia: 'Ciprofloxacino 500 mg VO 12/12h por 7 dias', drogas: ['ciprofloxacino'] }],
      avisos: ['Ajustar pelo antibiograma em 48–72 h: nenhuma das duas opções cobre mais de 3 em cada 4 E. coli daqui.',
        'Suspeita de prostatite (febre, dor perineal, retenção) sai deste nó.'],
      literatura: 'Drekonja 2021 (272 homens afebris, ciprofloxacino ou sulfa-trimetoprima): 7 dias não inferiores a 14 '
        + '(93,1% × 90,2%). EAU e NICE desaconselham nitrofurantoína se houver suspeita de próstata.',
      limitacoes: 'Drekonja: veteranos, só 61% com cultura > 100.000 UFC/mL. Não há ensaio de nitrofurantoína ou fosfomicina no homem.',
      dadoLocal: 'E. coli de homem ambulatorial sem cultura prévia (17 isolados): ciprofloxacino 71% e sulfa-trimetoprima 71% sensíveis.',
      decisaoCCIH: '20/12/2026: sulfa-trimetoprima ou ciprofloxacino.',
      conferido: true
    },
    pielonefriteAmbulatorial: {
      tipo: 'conduta', rotulo: 'Infecção além da bexiga, estável, tratamento em casa', marca: 'DADO LOCAL',
      exames: ['Urina tipo 1 e urocultura com antibiograma ANTES da primeira dose.'],
      esquemas: [
        { rotulo: '1ª dose parenteral (opcional, antes da alta)', posologia: 'Ceftriaxona 1 g IV/IM, dose única', drogas: ['ceftriaxona'], doseAConferir: true },
        { rotulo: '1ª dose parenteral — alternativa', posologia: 'Amicacina 15 mg/kg IV, dose única', drogas: ['amicacina'] },
        { rotulo: 'Oral, até a cultura', posologia: 'Ciprofloxacino 500 mg VO 12/12h por 7 dias', drogas: ['ciprofloxacino'] },
        { rotulo: 'Oral, até a cultura — alternativa', posologia: 'Sulfametoxazol + trimetoprima 800/160 mg VO 12/12h por 7 dias', drogas: ['sulfametoxazoltrimetoprima'], doseAConferir: true }],
      avisos: ['Reavaliar em 48–72 h com a urocultura e trocar o oral se o agente for resistente.',
        'A dose parenteral inicial cobre os primeiros dias enquanto o oral empírico tem cobertura baixa.'],
      literatura: 'IDSA 2010: onde a resistência a quinolona passa de 10%, dar uma dose parenteral de longa ação (ceftriaxona ou '
        + 'aminoglicosídeo) antes do oral. IDSA 2025: 5–7 dias de quinolona ou 7 dias de outra classe; aminoglicosídeo é '
        + 'alternativa. EAU 2026 recomenda aminoglicosídeo ou cefalosporina de 3ª e restringe quinolona.',
      limitacoes: 'Limiar de 10% é opinião de especialistas. Ceftriaxona tem certeza "muito baixa" na IDSA 2025 (sem ensaio '
        + 'moderno). Aminoglicosídeo em dose única: estudos de 1978–1991, só de cistite. Sandberg 2012 (7 × 14 dias) é só '
        + 'de ciprofloxacino em mulheres.',
      dadoLocal: 'E. coli ambulatorial sem cultura prévia (126): ciprofloxacino 70%, sulfa-trimetoprima 69%, ceftriaxona 80%, '
        + 'amicacina 95%. Todos os agentes (224): 56%, 61%, 71% e 88%.',
      decisaoCCIH: '20/12/2026: possibilidade da primeira dose parenteral. Droga da dose parenteral e oral de espera: a confirmar.',
      conferido: true
    },
    fora: {
      tipo: 'fora', rotulo: 'Fora do trecho montado', marca: 'SEM EVIDÊNCIA',
      literatura: 'Ramos dos fatores de risco e da internação ainda não montados — vale o protocolo em uso.'
    }
  }
};

/* Percorre o grafo com as respostas dadas. Devolve o caminho (nós visitados, com a resposta), o nó
   final e, se faltar resposta para seguir, a pergunta pendente. Função pura. */
function percorrerGrafoITU(respostas, grafo) {
  const g = grafo || GRAFO_ITU, r = respostas || {};
  const caminho = [];
  let id = g.inicio;
  for (let passo = 0; passo < 50 && id; passo++) {
    const no = g.nos[id];
    if (!no) break;
    if (no.tipo !== 'pergunta') {
      const motivos = no.tipo === 'fora'
        ? GRAFO_ITU_FATORES.filter(([f]) => r[f]).map(([, rot]) => rot).concat(r.criterioInternacao ? ['Critério de internação'] : [])
        : [];
      return { caminho, final: id, no, motivos, pendente: null, versao: GRAFO_ITU_VERSAO };
    }
    /* A pergunta dos fatores é uma lista: falta resposta só se nenhum fator foi informado (nem como "não"). */
    const respondida = no.id === 'fatores'
      ? GRAFO_ITU_FATORES.some(([f]) => r[f]) || r.semFatores === true
      : r[no.id] !== undefined && r[no.id] !== null && r[no.id] !== '';
    if (!respondida) return { caminho, final: null, no: null, motivos: [], pendente: id, versao: GRAFO_ITU_VERSAO };
    caminho.push({ no: id, resposta: no.id === 'fatores' ? !r.semFatores : r[no.id] });
    id = no.proximo(r);
  }
  return { caminho, final: null, no: null, motivos: [], pendente: null, versao: GRAFO_ITU_VERSAO };
}

/* Conferência de estrutura: todo destino existe, toda conduta tem esquema e literatura. */
function conferirGrafoITU(grafo) {
  const g = grafo || GRAFO_ITU, erros = [];
  Object.entries(g.nos).forEach(([id, no]) => {
    if (!no.marca) erros.push(id + ': sem marca');
    if (!no.literatura) erros.push(id + ': sem literatura');
    if (no.tipo === 'conduta' && !(no.esquemas && no.esquemas.length)) erros.push(id + ': conduta sem esquema');
    if (no.tipo === 'conduta' && !no.limitacoes) erros.push(id + ': conduta sem limitações');
    if (no.tipo === 'pergunta' && typeof no.proximo !== 'function') erros.push(id + ': pergunta sem saída');
  });
  return erros;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { GRAFO_ITU, GRAFO_ITU_FATORES, GRAFO_ITU_VERSAO, percorrerGrafoITU, conferirGrafoITU };
}
