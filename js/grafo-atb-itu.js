/* Grafo de decisão de antibiótico — piloto: ITU do adulto (RASCUNHO, não está em uso).
   A CCIH quer trocar o "manual" por um grafo (docs/decisoes.md, 19/12/2026). Este arquivo guarda o
   grafo como DADO: nós de pergunta e nós de conduta, cada um com o que a literatura diz, a força da
   evidência, as limitações e o dado local medido. O protocolo em uso continua sendo o de
   js/protocolo-atb.js — nada aqui chega à tela nem ao miniapp antes da validação (por isso o arquivo
   não está no index.html).

   Montado até aqui:
   - 20/12/2026: adulto AMBULATORIAL, SEM fatores de risco (condutas decididas pela CCIH).
   - 21/12/2026: DESENHO dos ramos de risco de resistência (antibiótico de amplo espectro prévio,
     internação de 5 dias ou mais, exposição recente) cruzados com a gravidade. As condutas desses nós
     estão marcadas `aDecidir: true` — o antibiótico de cada situação ainda vai ser escolhido pela CCIH
     olhando a cobertura local da faixa (GRAFO_ITU_FAIXAS).
   Situações com ramo próprio ainda não desenhado (gestante, sonda, obstrução, imunossupressão, falha
   ou recidiva) saem pelo nó `fora`.

   Marca de cada nó: CONSENSO (diretrizes concordam), DIVERGÊNCIA (diretrizes discordam — a escolha é
   da CCIH), SEM EVIDÊNCIA (opinião), DADO LOCAL (depende da microbiologia do hospital).
   `conferido: false` = a fonte foi lida só por resumo; não vira regra antes de conferir no original.
   Dado local = uroculturas de jun–dez/2026 dos pacientes de otimização (os 60 do teste ficam fora). */

const GRAFO_ITU_VERSAO = '2026-12-21-rascunho-2';

/* Situações que pedem ramo próprio (ainda não desenhado): saem pelo nó `fora`. */
const GRAFO_ITU_ESPECIAIS = [
  ['gestante', 'Gestante'],
  ['sonda', 'Sonda vesical de demora (ou retirada há menos de 48 h)'],
  ['obstrucao', 'Obstrução ou cálculo urinário conhecido'],
  ['imunossuprimido', 'Transplante renal ou imunossupressão'],
  ['falhaOuRecidiva', 'Falha do tratamento em curso ou recidiva após antibiótico']
];
/* Fatores de risco de resistência, em três degraus (o mais alto marcado define a faixa). */
const GRAFO_ITU_AMPLO = [
  ['pipTazoPrevia', 'Piperacilina-tazobactam nos últimos 90 dias'],
  ['carbapenemicoPrevio', 'Meropenem ou outro carbapenêmico nos últimos 90 dias']
];
const GRAFO_ITU_EXPOSICAO = [
  ['ceftriaxonaPrevia', 'Ceftriaxona nos últimos 90 dias'],
  ['outroAntibioticoPrevio', 'Outro antibiótico nos últimos 90 dias'],
  ['internacaoPrevia', 'Internação nos últimos 90 dias'],
  ['cirurgiaUrologica', 'Cirurgia ou procedimento urológico no último ano'],
  ['culturaPrevia', 'Urocultura positiva no último ano']
];
const GRAFO_ITU_FATORES = GRAFO_ITU_ESPECIAIS.concat(GRAFO_ITU_AMPLO, GRAFO_ITU_EXPOSICAO);

/* Faixas de risco de resistência, mutuamente exclusivas, com o que foi medido nas uroculturas de
   jun–dez/2026 dos pacientes de otimização (360 isolados; primeiro isolado por paciente e gênero).
   `sens` = % sensível ENTRE OS TESTADOS [%, testados], intermediário contado como não sensível.
   Atenção: enterococo quase não é testado para estas drogas — a cobertura real sobre todos os
   agentes é menor que a da tabela na proporção do enterococo da faixa. */
const GRAFO_ITU_FAIXAS = [
  { faixa: 0, rotulo: 'Sem fator de risco de resistência', criterio: 'Nenhum fator marcado; inclui o internado há menos de 5 dias.',
    isolados: 228, agentes: { ecoli: 60, klebsiella: 12, pseudomonas: 3, enterococo: 10 },
    sens: { sulfametoxazoltrimetoprima: [65, 199], ciprofloxacino: [61, 213], ceftriaxona: [80, 186], piperacilinatazobactam: [87, 207], gentamicina: [80, 182], amicacina: [90, 187], meropenem: [97, 187] } },
  { faixa: 1, rotulo: 'Exposição recente', criterio: 'Ceftriaxona ou outro antibiótico em 90 dias, internação em 90 dias, cirurgia urológica em 1 ano ou urocultura positiva em 1 ano.',
    isolados: 85, agentes: { ecoli: 35, klebsiella: 25, pseudomonas: 2, enterococo: 15 },
    sens: { sulfametoxazoltrimetoprima: [55, 69], ciprofloxacino: [56, 78], ceftriaxona: [58, 62], piperacilinatazobactam: [75, 75], gentamicina: [73, 62], amicacina: [91, 64], meropenem: [100, 64] } },
  { faixa: 2, rotulo: 'Internado há 5 dias ou mais', criterio: 'Coleta a partir do 5º dia da internação atual, sem piperacilina-tazobactam nem carbapenêmico em 90 dias.',
    isolados: 24, agentes: { ecoli: 29, klebsiella: 25, pseudomonas: 4, enterococo: 25 },
    sens: { sulfametoxazoltrimetoprima: [47, 17], ciprofloxacino: [42, 19], ceftriaxona: [56, 16], piperacilinatazobactam: [73, 22], gentamicina: [56, 16], amicacina: [71, 17], meropenem: [88, 17] } },
  { faixa: 3, rotulo: 'Antibiótico de amplo espectro prévio', criterio: 'Piperacilina-tazobactam ou carbapenêmico nos últimos 90 dias.',
    isolados: 23, agentes: { ecoli: 26, klebsiella: 35, pseudomonas: 9, enterococo: 17 },
    sens: { sulfametoxazoltrimetoprima: [12, 17], ciprofloxacino: [20, 20], ceftriaxona: [18, 17], piperacilinatazobactam: [41, 22], gentamicina: [38, 16], amicacina: [67, 18], meropenem: [61, 18] } }
];

/* Faixa de risco de resistência a partir das respostas (a mais alta marcada vence). Função pura. */
function faixaDeRiscoITU(respostas) {
  const r = respostas || {};
  const marcados = lista => lista.filter(([f]) => r[f]).map(([, rot]) => rot);
  const amplo = marcados(GRAFO_ITU_AMPLO), exposicao = marcados(GRAFO_ITU_EXPOSICAO);
  if (amplo.length) return { faixa: 3, motivos: amplo };
  if (r.internado5dias) return { faixa: 2, motivos: ['Internado há 5 dias ou mais'] };
  if (exposicao.length) return { faixa: 1, motivos: exposicao };
  return { faixa: 0, motivos: [] };
}

/* Destino depois de conhecida a faixa: cruza com a extensão e a gravidade. */
function destinoPorFaixaITU(r) {
  const f = faixaDeRiscoITU(r).faixa;
  if (!r.alemDaBexiga) return f === 0 ? 'sexo' : 'bexigaF' + f;
  if (r.gravidade === 'semSepse' && f === 0) return 'internar';
  return 'alem' + ({ semSepse: 'SemSepse', sepse: 'Sepse', choque: 'Choque' }[r.gravidade] || 'SemSepse') + 'F' + f;
}

const GRAFO_ITU = {
  inicio: 'especiais',
  nos: {
    especiais: {
      tipo: 'pergunta', id: 'especiais', rotulo: 'Alguma situação com ramo próprio?', marca: 'CONSENSO',
      lista: GRAFO_ITU_ESPECIAIS, nenhum: 'semEspeciais',
      literatura: 'IDSA 2025 e EAU 2026 separam primeiro pela extensão da infecção e tratam hospedeiro e dispositivo como '
        + 'modificadores, cada um com conduta própria (gestante, sonda, obstrução que pede desobstrução, transplantado, falha).',
      limitacoes: 'A classificação é de consenso, sem validação prospectiva.',
      conferido: true,
      proximo(r) { return GRAFO_ITU_ESPECIAIS.some(([id]) => r[id]) ? 'fora' : 'extensao'; }
    },
    extensao: {
      tipo: 'pergunta', id: 'alemDaBexiga', rotulo: 'Febre, calafrios, dor lombar ou outro sinal além da bexiga?', marca: 'CONSENSO',
      literatura: 'IDSA 2025: infecção confinada à bexiga, sem febre = não complicada (homem ou mulher); qualquer sinal além '
        + 'da bexiga = complicada. EAU 2026 converge (localizada × sistêmica).',
      limitacoes: 'Definição de consenso. As caixas de classificação da IDSA 2025 foram lidas por trecho de busca.',
      conferido: false,
      proximo(r) { return r.alemDaBexiga ? 'gravidade' : 'amploPrevio'; }
    },
    gravidade: {
      tipo: 'pergunta', id: 'gravidade', rotulo: 'Gravidade', marca: 'CONSENSO',
      opcoes: [['semSepse', 'Sem sepse'], ['sepse', 'Sepse'], ['choque', 'Choque séptico']],
      literatura: 'IDSA 2025: além da bexiga, o primeiro passo é a gravidade, e ela define quanta cobertura o empírico precisa '
        + 'ter — pelo menos 90% no choque séptico e 80% na sepse; sem sepse aceita-se menos, com reavaliação pela cultura.',
      limitacoes: 'Limiares de 80% e 90% são opinião de especialistas (recomendação condicional), sem ensaio que os valide.',
      conferido: false,
      proximo() { return 'amploPrevio'; }
    },
    amploPrevio: {
      tipo: 'pergunta', id: 'amploPrevio', rotulo: 'Piperacilina-tazobactam ou carbapenêmico nos últimos 90 dias?', marca: 'DADO LOCAL',
      lista: GRAFO_ITU_AMPLO, nenhum: 'semAmploPrevio',
      literatura: 'Exposição prévia a antibiótico é fator de risco de resistência em todas as diretrizes; a IDSA 2025 manda evitar '
        + 'a classe usada recentemente. Nenhuma diretriz separa por droga — o degrau é do dado local.',
      limitacoes: 'Grupo pequeno aqui (23 isolados: 11 após piperacilina-tazobactam, 14 após carbapenêmico). Só enxerga antibiótico '
        + 'prescrito dentro do hospital, desde jan/2026.',
      dadoLocal: 'Faixa 3 (23 isolados): Klebsiella 35%, ceftriaxona 18%, piperacilina-tazobactam 41%, amicacina 67%, meropenem 61%.',
      conferido: false,
      proximo(r) { return faixaDeRiscoITU(r).faixa === 3 ? destinoPorFaixaITU(r) : 'tardia'; }
    },
    tardia: {
      tipo: 'pergunta', id: 'internado5dias', rotulo: 'Internado há 5 dias ou mais?', marca: 'DADO LOCAL',
      literatura: 'A definição de vigilância de infecção hospitalar é coleta a partir do 3º dia; diretrizes tratam ITU hospitalar '
        + 'como risco de Pseudomonas, enterococo e multirresistentes, sem corte de dias validado.',
      limitacoes: 'O corte de 5 dias vem do dado local, com poucos casos (32 isolados nos dias 2–4, 36 a partir do 5º). '
        + 'Dos 24 da faixa 2, os 10 sem antibiótico prévio ainda se parecem com a comunidade (ceftriaxona 88%).',
      dadoLocal: 'Coleta nos dias 0–4 da internação: igual a quem não está internado (ceftriaxona 72–75%, amicacina 86–100%). '
        + 'Faixa 2 (24 isolados): ceftriaxona 56%, piperacilina-tazobactam 73%, amicacina 71%, meropenem 88%; enterococo 25%.',
      conferido: false,
      proximo(r) { return r.internado5dias ? destinoPorFaixaITU(r) : 'exposicao'; }
    },
    exposicao: {
      tipo: 'pergunta', id: 'exposicao', rotulo: 'Antibiótico, internação, cirurgia urológica ou urocultura positiva recentes?', marca: 'DADO LOCAL',
      lista: GRAFO_ITU_EXPOSICAO, nenhum: 'semExposicao',
      literatura: 'Cultura prévia resistente é o melhor preditor individual de resistência; antibiótico e internação recentes vêm '
        + 'em seguida. Escores externos de ESBL não se transportam (AUC 0,47 na única validação latino-americana).',
      limitacoes: 'Antibiótico prévio só enxerga o que foi prescrito no hospital desde jan/2026 — uso ambulatorial não aparece. '
        + 'Cirurgia urológica identificada por palavras no nome do procedimento. Os fatores se sobrepõem (60 dos 84 com '
        + 'antibiótico prévio usaram ceftriaxona) — não dá para separar o efeito de cada um com estes números.',
      dadoLocal: 'Faixa 1 (85 isolados): Klebsiella 25%, ceftriaxona 58%, piperacilina-tazobactam 75%, amicacina 91%, meropenem 100%. '
        + 'Só urocultura positiva no último ano (27 isolados, qualquer faixa): Klebsiella 41%, ceftriaxona 31%.',
      conferido: false,
      proximo(r) { return destinoPorFaixaITU(r); }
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
      tipo: 'pergunta', id: 'criterioInternacao', rotulo: 'Vômitos, via oral inviável ou outro motivo para internar?', marca: 'CONSENSO',
      literatura: 'Sem sepse e sem fator de risco, o tratamento pode ser em casa se a via oral for possível e houver reavaliação.',
      limitacoes: 'Recomendações condicionais.',
      conferido: true,
      proximo(r) { return r.criterioInternacao ? 'alemSemSepseF0' : 'pielonefriteAmbulatorial'; }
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
      tipo: 'fora', rotulo: 'Situação com ramo próprio, ainda não desenhado', marca: 'SEM EVIDÊNCIA',
      literatura: 'Gestante, sonda, obstrução, imunossupressão e falha ou recidiva terão ramo próprio — até lá vale o protocolo em uso.'
    }
  }
};

/* Nós de conduta dos ramos de risco: situação clínica × faixa. O antibiótico de cada um ainda vai ser
   decidido (aDecidir); o nó já carrega exames, a meta de cobertura da gravidade e o dado local da faixa. */
const GRAFO_ITU_SITUACOES = [
  { id: 'bexiga', rotulo: 'Confinada à bexiga', faixas: [1, 2, 3], meta: null,
    exames: ['Urina tipo 1 e urocultura com antibiograma ANTES da primeira dose — sempre.'],
    literatura: 'Com fator de risco de resistência a cistite deixa de ser tratada sem cultura; se os sintomas permitem, pode-se '
      + 'esperar o antibiograma. Cultura prévia orienta a escolha (evitar a droga a que o isolado anterior era resistente).',
    limitacoes: 'Sem ensaio de cistite com fator de risco. Nitrofurantoína e fosfomicina quase não são testadas aqui (3 de 180 E. coli).' },
  { id: 'alemSemSepse', rotulo: 'Além da bexiga, sem sepse', faixas: [0, 1, 2, 3], meta: null,
    exames: ['Urina tipo 1 e urocultura com antibiograma ANTES da primeira dose.', 'Hemocultura se houver febre alta ou calafrios.'],
    literatura: 'IDSA 2025: sem sepse não há limiar fixo de cobertura; poupar carbapenêmico e ajustar pela cultura em 48–72 h. '
      + 'Opções das diretrizes: cefalosporina de 3ª, aminoglicosídeo, piperacilina-tazobactam; quinolona só sem exposição em 12 meses.',
    limitacoes: 'Recomendações condicionais, certeza baixa a muito baixa.' },
  { id: 'alemSepse', rotulo: 'Além da bexiga, com sepse', faixas: [0, 1, 2, 3], meta: 80,
    exames: ['Urocultura e duas hemoculturas ANTES da primeira dose, sem atrasá-la.', 'Imagem se houver suspeita de obstrução.'],
    literatura: 'IDSA 2025: na sepse o empírico deve cobrir pelo menos 80% dos agentes prováveis.',
    limitacoes: 'Limiar de opinião de especialistas.' },
  { id: 'alemChoque', rotulo: 'Além da bexiga, choque séptico', faixas: [0, 1, 2, 3], meta: 90,
    exames: ['Urocultura e duas hemoculturas ANTES da primeira dose, sem atrasá-la.', 'Imagem de urgência: obstrução pede desobstrução.'],
    literatura: 'IDSA 2025: no choque séptico o empírico deve cobrir pelo menos 90% dos agentes prováveis; associação é aceitável '
      + 'para alcançar a meta.',
    limitacoes: 'Limiar de opinião de especialistas. Nenhuma droga isolada chega a 90% nas faixas 2 e 3 daqui.' }
];
GRAFO_ITU_SITUACOES.forEach(sit => sit.faixas.forEach(f => {
  const fx = GRAFO_ITU_FAIXAS[f];
  GRAFO_ITU.nos[sit.id + 'F' + f] = {
    tipo: 'conduta', situacao: sit.id, faixa: f, aDecidir: true, marca: 'DADO LOCAL',
    rotulo: sit.rotulo + ' — ' + fx.rotulo.charAt(0).toLowerCase() + fx.rotulo.slice(1),
    exames: sit.exames, esquemas: [], metaCobertura: sit.meta,
    literatura: sit.literatura, limitacoes: sit.limitacoes,
    dadoLocal: 'Faixa ' + f + ' (' + fx.isolados + ' isolados) — ver a tabela de cobertura por faixa.',
    conferido: false
  };
}));

/* Percorre o grafo com as respostas dadas. Devolve o caminho (nós visitados, com a resposta), o nó
   final e, se faltar resposta para seguir, a pergunta pendente. Função pura.
   Pergunta com `lista` é de múltipla marcação: está respondida se algum item foi marcado ou se a
   resposta "nenhum" (campo `nenhum` do nó; `semFatores: true` vale para todas) foi dada. */
function percorrerGrafoITU(respostas, grafo) {
  const g = grafo || GRAFO_ITU, r = respostas || {};
  const caminho = [];
  const fim = extra => Object.assign({ caminho, final: null, no: null, motivos: [], pendente: null,
    faixa: faixaDeRiscoITU(r).faixa, versao: GRAFO_ITU_VERSAO }, extra);
  let id = g.inicio;
  for (let passo = 0; passo < 50 && id; passo++) {
    const no = g.nos[id];
    if (!no) break;
    if (no.tipo !== 'pergunta') {
      const motivos = no.tipo === 'fora' ? GRAFO_ITU_ESPECIAIS.filter(([f]) => r[f]).map(([, rot]) => rot) : faixaDeRiscoITU(r).motivos;
      return fim({ final: id, no, motivos });
    }
    const marcado = no.lista ? no.lista.some(([f]) => r[f]) : null;
    const respondida = no.lista
      ? marcado || r[no.nenhum] === true || r.semFatores === true
      : r[no.id] !== undefined && r[no.id] !== null && r[no.id] !== '';
    if (!respondida) return fim({ pendente: id });
    caminho.push({ no: id, resposta: no.lista ? marcado : r[no.id] });
    id = no.proximo(r);
  }
  return fim({});
}

/* Conferência de estrutura: todo destino existe, toda conduta tem esquema e literatura. */
function conferirGrafoITU(grafo) {
  const g = grafo || GRAFO_ITU, erros = [];
  Object.entries(g.nos).forEach(([id, no]) => {
    if (!no.marca) erros.push(id + ': sem marca');
    if (!no.literatura) erros.push(id + ': sem literatura');
    if (no.tipo === 'conduta' && !no.aDecidir && !(no.esquemas && no.esquemas.length)) erros.push(id + ': conduta sem esquema');
    if (no.tipo === 'conduta' && !no.limitacoes) erros.push(id + ': conduta sem limitações');
    if (no.tipo === 'pergunta' && typeof no.proximo !== 'function') erros.push(id + ': pergunta sem saída');
  });
  return erros;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { GRAFO_ITU, GRAFO_ITU_FATORES, GRAFO_ITU_ESPECIAIS, GRAFO_ITU_AMPLO, GRAFO_ITU_EXPOSICAO, GRAFO_ITU_FAIXAS,
    GRAFO_ITU_SITUACOES, GRAFO_ITU_VERSAO, faixaDeRiscoITU, percorrerGrafoITU, conferirGrafoITU };
}
