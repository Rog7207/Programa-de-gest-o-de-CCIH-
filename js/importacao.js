/* Núcleo do importador: mapeamento, normalização, validação e deduplicação.
   Funções puras — usáveis no navegador e nos testes em Node. */

const VALORES_ANTIBIOGRAMA = {
  s: 'S', sensivel: 'S', sen: 'S', sensible: 'S',
  r: 'R', resistente: 'R', res: 'R',
  i: 'I', intermediario: 'I', int: 'I', intermedio: 'I'
};
const VAZIOS_ANTIBIOGRAMA = ['', '-', '--', 'nt', 'naotestado', 'na', 'nr'];

/* Marcador de procedimento excluído da vigilância (memorizado como sinônimo). */
const NAO_CIRURGIA = '__NAO_CIRURGIA__';
const NAO_CULTURA = '__NAO_CULTURA__';
/* Prescrição que não é antimicrobiano de interesse da CCIH (albendazol, pirimetamina…) —
   decisão da CCIH do HNSC (22/09/2026): sai da importação, memorizado como sinônimo. */
const NAO_ANTIMICROBIANO = '__NAO_ANTIMICROBIANO__';

/* O relatório de antibióticos do Tasy quebra o nome da apresentação em linhas e às vezes
   só a primeira chega ("CLORIDRATO DE", "AMPICILINA 2G +", "SOL INJ 100ML"). Não dá para
   saber o fármaco: a linha é recusada na validação em vez de virar termo do vocabulário. */
function pareceNomeTruncado(nome) {
  const t = String(nome || '').trim();
  if (!t) return false;
  if (/(\bde|\+|\(min|\(min da|\bda)$/i.test(t)) return true;
  if (/^\d/.test(t)) return true;                              /* começa pela dose: "2ML", "150MG/ML AMP 4ML" */
  return /^(fa|comp rev|sol inj\b.*|sodica\b.*|saude\))$/i.test(t);
}
const PALAVRAS_NAO_CIRURGIA = ['partonormal', 'partovaginal', 'partoviavaginal', 'cateterismo', 'colonoscopia',
  'gastroduodenoscopia', 'broncoscopia', 'retossigmoidoscopia', 'curativo',
  /* Procedimentos de beira-leito/anestesia que o mapa NHSN chama de "implante de cateter"
     e por isso caíam no regex de prótese — sem ferida operatória, sem busca fonada. */
  'implantedecateter', 'implantacaodecateter', 'catetervenoso', 'cateterdelonga',
  'cateterparahemodialise', 'cateterparaanalgesia', 'bloqueiosprolongados', 'bloqueioprolongado',
  /* Decidido com a CCIH (22/09/2026): não são cirurgia para a vigilância — bloqueio
     anestésico, biópsia e drenagem. Ficam fora da tabela de vigilância de ISC. */
  'bloqueiosimpatico', 'bloqueioanestesico', 'bloqueiodeplexo', 'biopsia', 'drenagem', 'puncaobiopsia',
  /* Fratura tratada com imobilização/gesso: não há ferida operatória. */
  'tratamentoconservador', 'toracocentese', 'reducaoincruenta', 'bloqueioperidural', 'bloqueiosubaracnoideo'];
/* Rótulos do Tasy que CITAM biópsia/drenagem como finalidade de uma cirurgia de verdade
   ("Laparotomia exploradora, ou para biópsia, ou para drenagem de abscesso…", "Craniotomia
   para biópsia encefálica"): abriu-se cavidade, é cirurgia. Vence a lista de exclusão. */
const RESGATE_CIRURGIA = /laparotomia|craniotom|toracotom|ressecaoemcunha|tumorectomia|lobectomia|nefrostomia|esternotomia/;

function pareceNaoCirurgia(procedimento) {
  const n = normalizarTexto(procedimento);
  if (RESGATE_CIRURGIA.test(n)) return false;
  if (PALAVRAS_NAO_CIRURGIA.some(palavra => n.includes(palavra))) return true;
  /* "Endoscopia" solta é exame; "Septoplastia Por VIDEOendoscopia" é cirurgia de verdade.
     O adjetivo ("...endoscópica") não contém a palavra e passa direto. */
  return /(?<!video)endoscopia/.test(n);
}

/* ---- Classificação do procedimento cirúrgico em categoria (para vigilância de ISC) ----
   De-para automático por palavras-chave, do texto CRU do procedimento para uma categoria, em
   três níveis (decidido com a CCIH do HNSC em 22/09/2026):
   1) categoria NHSN oficial — são os denominadores de ISC;
   2) categoria própria — procedimentos frequentes fora do NHSN (desbridamento, duplo J…);
   3) por especialidade "Nome (outras)" — a cauda rara; "(outras)" fica no FIM para ordenar
      alfabético por especialidade.
   Substitui o de-para manual nome-a-nome: classifica procedimento novo sozinho. Como é o texto
   cru, resgata a anatomia escondida em rótulos ruins ("... em Oncologia"). O que não é cirurgia
   (bloqueio, biópsia, drenagem, endoscopia, cateter, parto) devolve { cirurgia: false }. */
const NHSN_CATEGORIAS = [
  ['APPY', 'Apendicectomia'], ['AMP', 'Amputação de membro'], ['BILI', 'Cirurgia de vias biliares, fígado ou pâncreas'],
  ['BRST', 'Cirurgia de mama'], ['CARD', 'Cirurgia cardíaca'], ['CBGB', 'Revascularização do miocárdio'],
  ['CHOL', 'Colecistectomia'], ['COLO', 'Cirurgia de cólon'], ['CRAN', 'Craniotomia'], ['CSEC', 'Cesariana'],
  ['FUSN', 'Artrodese de coluna'], ['FX', 'Redução aberta de fratura'], ['GAST', 'Cirurgia gástrica'],
  ['HER', 'Herniorrafia'], ['HPRO', 'Artroplastia de quadril'], ['HYST', 'Histerectomia abdominal'],
  ['KPRO', 'Artroplastia de joelho'], ['LAM', 'Laminectomia'], ['NECK', 'Cirurgia de cabeça e pescoço'],
  ['NEPH', 'Nefrectomia'], ['OVRY', 'Cirurgia de ovário'], ['PACE', 'Implante de marca-passo'],
  ['PRST', 'Cirurgia de próstata'], ['PVBY', 'Bypass vascular periférico'], ['REC', 'Cirurgia de reto'],
  ['SB', 'Cirurgia de intestino delgado'], ['SPLE', 'Esplenectomia'], ['THOR', 'Cirurgia torácica'],
  ['THYR', 'Tireoidectomia'], ['VHYS', 'Histerectomia vaginal'], ['VSHN', 'Derivação ventricular interna'],
  ['XLAP', 'Laparotomia exploradora'],
  /* Códigos próprios (05/11/2026) para os procedimentos de notificação à Anvisa terem nome
     único: prótese de mama separada da cirurgia de mama; revisão de artroplastia separada da
     primária (só a primária é notificada). */
  ['BRSTP', 'Prótese de mama'], ['HPROR', 'Revisão de artroplastia de quadril'], ['KPROR', 'Revisão de artroplastia de joelho']
];
const NHSN_NOME = Object.fromEntries(NHSN_CATEGORIAS);

/* Regras ORDENADAS (a 1ª que casar vence) sobre o texto normalizado. */
const REGRAS_NHSN = [
  [/colecist|coledoc/, 'CHOL'], [/apendicec/, 'APPY'], [/cesarian|cesarea|cesaria/, 'CSEC'],
  [/craniotom|craniectom|cranioplast|tumorcerebral|meningiom|hematomaintracran|hematomasubdural|hematomaextradural|craniofar|basedocranio|tumordabasedocranio/, 'CRAN'], [/laminectom/, 'LAM'],
  [/artrodese|fusaodecoluna|fusaovertebr|artrodeseco/, 'FUSN'],
  /* Revisão/reconstrução/retirada de prótese NÃO é artroplastia primária (Anvisa notifica só a
     primária); luxação pós-artroplastia é tratamento de luxação (FX), não prótese. */
  [/^(?=.*(artroplast|protese))(?=.*(quadril|coxofemor))(?=.*(revis|reconstru|retirada|conversao))/, 'HPROR'],
  [/^(?=.*(artroplast|protese))(?=.*joelho)(?=.*(revis|reconstru|retirada|conversao))/, 'KPROR'],
  [/^(?!.*luxac)(?:(protese|artroplastia).*(quadril|coxofemor)|(quadril|coxofemor).*(protese|artroplastia))/, 'HPRO'],
  [/^(?!.*luxac)(?:(protese|artroplastia).*joelho|joelho.*(protese|artroplastia))/, 'KPRO'],
  /* Prótese de mama: só com menção a prótese/expansor/implante (decisão de 05/11/2026). */
  [/^(?=.*(mama|mamari|mastopex|mamoplast))(?=.*(protese|expansor|implante|inclusao))/, 'BRSTP'],
  /* Artroscopia com "redução artroscópica de fraturas" no rótulo é artroscopia (própria), não FX. */
  [/^(?!.*artroscop).*(?:reducaoaberta|osteossintese|osteosintese|fratura|epifisiodese|transposicaodafibula|luxac)/, 'FX'],
  [/amputa/, 'AMP'],
  /* Mama: mastectomia, ressecção de nódulo E reconstrução com prótese/expansor (decisão da
     CCIH: reconstrução de mama com prótese é categoria mama; o 90 d de vigilância vem do
     regex de implante, que pega "prótese"). */
  [/mastectomia|quadrantectomia|mama.*(exerese|ressec|excisao|nodulo|setor|protese|expansor|reconstru|marcacao)|(exerese|ressec|excisao|lesao|protese|inclusao).*mama|reconstru.*mama|nodulectomiamama|plasticamamaria|mamariafemininanaoestetica/, 'BRST'],
  [/prostat/, 'PRST'], [/histerectomiavagin/, 'VHYS'], [/histerectomia|traquelectomia/, 'HYST'],
  /* Retossigmoidectomia/amputação abdominoperineal: ressecção de RETO (NHSN REC), não cólon. */
  [/retossigmoid|abdominoperineal|abdominoperin|proctectomia|proctocolectomia|amputacaodereto/, 'REC'],
  [/colectomia|hemicolectomia|colon|sigmoidectomia|colostomia/, 'COLO'],
  [/tireoidec|paratireoid|tireoide|istmectomia/, 'THYR'], [/nefrectomia|nefroureterec|nefrolitotom/, 'NEPH'], [/esplenec/, 'SPLE'],
  [/ooforec|ovario|salpingooofor|anexectomia/, 'OVRY'],
  [/gastrectomia|gastrica|gastroplastia|bariatric|sleevegastr|refluxogastroesofag|fundoplicat/, 'GAST'],
  [/duodenopancreat|pancreatectomia|hepatectomia|figado|anastomosebileo|biliodigest|viabiliar|viasbiliares/, 'BILI'],
  [/enterectomia|intestinodelgado|jejunostomia|ileostomia|enterostomia|delgado/, 'SB'],
  [/toracotom|toracic|lobectomiapulmon|pulmon|pulmao|ressecaoemcunha|pneumectomia|mediastin|corticacaopulmon/, 'THOR'],
  /* Ordem importa (05/11/2026): ponte femuro-poplítea é vascular periférico, não
     revascularização do miocárdio; derivação ventricular (com válvula) é VSHN, não cardíaca. */
  [/bypassvascular|enxertovascular|femoropoplite|femuropoplite|poplite|aortobifemoral|endarterectomia/, 'PVBY'],
  [/^(?!.*(extern|subgaleal))(?:derivacaoventric|ventriculoperiton|sistemadederivacao)/, 'VSHN'],
  [/revasculariz|pontedesafena|pontecoronar/, 'CBGB'],
  [/valv|reconstrucaodaraizdaaorta|tubovalvado|cirurgiacardiac|comunicacaointeratrial|comunicacaointerventric|pericardiec|dissec+[a-z]*daaorta/, 'CARD'],
  [/marcapasso|ressincroniz|cardioversor|desfibrilador|estimulacaocardiaca/, 'PACE'],
  [/laringectomia|esvaziamentocervical|glossectomia|parotidectomia|maxilectomia|faringolaring|dissec+aoradicaldopesc|cervicotomia|tumordocavum/, 'NECK'],
  [/laparotomiaexplorad/, 'XLAP'], [/herni/, 'HER']
];
const REGRAS_PROPRIA = [
  [/derivacaoventric.*(extern|subgaleal)|ventriculostomia/, 'Derivação ventricular externa'],
  [/desbridamento|debridamento|fasceitenecrot/, 'Desbridamento'],
  [/duploj/, 'Cateter duplo J (urológico)'],
  [/ureterolitotrip|ureterorrenolitotrip|litotrips|calculoemureter|calculonauretra|nefrolitotripsia|extracaoendoscopica.*calculo|ureterolitotomia|ureterorrenolitotomia/, 'Litíase urinária (endoscópica)'],
  [/tumorvesical|rtudebexiga/, 'RTU de bexiga'],
  [/artroscop|ligamentocruzado|menisc|manguitorotador/, 'Artroscopia'],
  [/nefrostomia/, 'Nefrostomia'], [/cistostomia/, 'Cistostomia'],
  [/hemorroid|fistulaanal|fistulectomiaanal/, 'Proctológica menor'],
  [/traqueostomia/, 'Traqueostomia'], [/postectomia|fimose/, 'Postectomia'], [/varizes|variz/, 'Varizes']
];
const REGRAS_ESPECIALIDADE = [
  [/retalho|enxertodepele|enxertodermo|enxertolivredepele|enxertocomposto|dermolipectomia|mamoplastia|mastopexia|lipoaspir|abdominoplast|lifting|blefaroplast|otoplast|lesaonapele|lesaodapele|extirpacao.*pele|cutane|reconstrucaocomretalho|reconstrucaopormicro|partesmoles|tumordepele|excisaoeenxerto|zetaplastia|rotacaoderetalho|cistosacrococc|suturadeferimento|dapele|enxertia|ginecomastia|minilipo/, 'Plástica (outras)'],
  [/ureter|uretr|bexiga|vesical|renal|\brim\b|escrotal|orquiec|orquid|hidrocele|varicocele|pieloplastia|reimplanteureteral|testicul|cordaoespermatico|penis|prepucio|esterilizadoramasculina|vasectomia|priapismo|priaprismo|meatotomia|espermatocel/, 'Urologia (outras)'],
  [/osso|tendao|tenoplastia|tenomio|tenorraf|ligament|ortoped|fixadorexterno|placaeparafuso|parafuso|osteo|punho|ombro|cotovelo|tornozelo|femur|tibia|umero|carpo|pilaotibial|antepe|alongamento|quadricep|peplano|pecavo|coalisaotarsal|manguito|artriteinfecciosa|artriteseptica|fiooupino|retiradadefio|retiradadeplaca|materialdesintese|tuneldocarpo|pseudartrose|halluxvalgus|mecanismoextensor|articula|sinovec|tenodese|tenolise|tumorosseo|osse|desarticulacao|polidactilia|dedo|falange|metatars|talus|calcaneo|ulna|fisaria|fixadores|espacadores|aparelhoextensor|miotendin|petorto|malperfurante|capsulotomia|fasciotomia|artroplastia|cabecadoradio/, 'Ortopedia (outras)'],
  [/uter|vagin|vulv|endometri|laqueadura|curetagem|salping|colp|anexial|histeroscop|perineoplast|exenteracaopelvic|esvaziamentopelvic|miomectomia/, 'Ginecologia (outras)'],
  [/cerebr|cranian|ventricul|medula|nervo|neurocir|vertebroplast|corpoestranho.*coluna|colunacervical|coluna.*endoscopic|discectomia|neurolise|neuropatia|neurorraf|acessoposterior|acessoanterior/, 'Neurocirurgia (outras)'],
  [/vascular|safena|arteri|venos|fistulaarteriovenos|aneurisma|pericardio/, 'Vascular (outras)'],
  [/torax|pleur|pulmon|toracic|toracoscop|bulectomia|costectomia/, 'Torácica (outras)'],
  [/nariz|septo|amigdal|otorrino|laring|sinusal|sinusec|mastoid|ouvido|adenoid|turbinectomia|rinoplast|endonasal|pavilhaoauricular|cavum|faring|timpan|uvulo|intranasal|estapedec|estapedot|intracordal|antrostomia|preauricular|colobomaauris/, 'ORL (outras)'],
  [/bucomaxilo|mandibul|odontolog|dente|dentar|exodont|maxilofacial|labio|bucal|\bboca\b|daboca/, 'Bucomaxilofacial (outras)'],
  [/linfadenectomia|cervical|pescoco/, 'Cabeça e pescoço (outras)'],
  [/abscesso|abcesso|laparotomia|laparoscopia|hernia|intestin|gastr|colon|reto|anal|anuret|anorret|fistul|esofag|abdominal|estomago|apendice|adere|gastrostomia|corpoestranho|retroperit|plicoma/, 'Cirurgia geral (outras)']
];
const CATEGORIA_SEM_CLASSIFICACAO = 'Sem classificação';

/* Lista canônica de categorias do classificador — é o vocabulário `procedimentos_nhsn`
   (config.carregar garante que todas existam; o código NHSN vai junto para o NNIS). */
function categoriasDeProcedimento() {
  const lista = NHSN_CATEGORIAS.map(([codigo, nome]) => ({ Nome: nome, Codigo: codigo }));
  const vistos = new Set(lista.map(c => c.Nome));
  for (const [, cat] of [...REGRAS_PROPRIA, ...REGRAS_ESPECIALIDADE]) {
    if (!vistos.has(cat)) { vistos.add(cat); lista.push({ Nome: cat, Codigo: '' }); }
  }
  lista.push({ Nome: CATEGORIA_SEM_CLASSIFICACAO, Codigo: '' });
  return lista;
}

/* Categoria que vai para ProcedimentoNHSN: a do classificador quando ele decide; senão o
   que veio do vocabulário/sinônimo (decisão humana na importação). Não-cirurgia devolve ''
   — quem chama decide se exclui (importação) ou só marca (banco antigo). */
function categoriaDoProcedimento(bruto, vocabular) {
  const r = classificarProcedimentoNHSN(bruto);
  /* Termo igual ao texto cru não é decisão humana — é o rótulo do Tasy passando reto. */
  if (normalizarTexto(vocabular) === normalizarTexto(bruto)) vocabular = '';
  if (r.cirurgia && r.categoria !== CATEGORIA_SEM_CLASSIFICACAO) return r.categoria;
  if (r.cirurgia) return String(vocabular || '').trim() || CATEGORIA_SEM_CLASSIFICACAO;
  return String(vocabular || '').trim();
}

function classificarProcedimentoNHSN(nome) {
  const t = normalizarTexto(nome);
  if (!t || pareceNaoCirurgia(nome)) return { categoria: '', codigo: '', cirurgia: false };
  for (const [re, cod] of REGRAS_NHSN) if (re.test(t)) return { categoria: NHSN_NOME[cod], codigo: cod, cirurgia: true };
  for (const [re, cat] of REGRAS_PROPRIA) if (re.test(t)) return { categoria: cat, codigo: '', cirurgia: true };
  for (const [re, cat] of REGRAS_ESPECIALIDADE) if (re.test(t)) return { categoria: cat, codigo: '', cirurgia: true };
  return { categoria: CATEGORIA_SEM_CLASSIFICACAO, codigo: '', cirurgia: true };
}

/* Classificação PRESUNTIVA da ferida (potencial de contaminação, CDC) pelo TIPO de cirurgia —
   os anestesistas não preenchem o campo de rotina, então presumimos para escolher o que entra
   na vigilância pós-alta. Decisão da CCIH do HNSC (22/09/2026): vigia-se LIMPAS + cesarianas +
   cirurgias com prótese. O valor do anestesista, quando existe, SEMPRE vence este presumido
   (ver categoriaDeVigilancia). Sinais de infecção/ferida aberta no texto rebaixam a classe:
   ferida infectada ou fratura exposta não é limpa. Categorias do classificador presumidas
   limpas — o resto é "não limpa" (potencialmente contaminada por padrão, salvo os sinais). */
const CATEGORIAS_LIMPAS = new Set([
  'BRST', 'BRSTP', 'HER', 'THYR', 'HPRO', 'HPROR', 'KPRO', 'KPROR', 'FUSN', 'LAM', 'CRAN', 'CARD', 'CBGB', 'PVBY', 'PACE', 'VSHN', 'SPLE',
  'Artroscopia', 'Varizes', 'Derivação ventricular externa',
  'Plástica (outras)', 'Neurocirurgia (outras)', 'Vascular (outras)', 'Ortopedia (outras)'
]);
function contaminacaoPresumida(procedimento) {
  const t = normalizarTexto(procedimento);
  if (/infectad|infeccios|abscesso|purulent|fasceitenecrot|osteomielite|artriteseptic|gangren|perfurad|peritonit|empiema|piotorax|necrosant/.test(t)) return 'infectada';
  if (/fraturaexposta|exposta|feridatraumatica|ferimento|corpoestranho|traumatico/.test(t)) return 'contaminada';
  const r = classificarProcedimentoNHSN(procedimento);
  if (!r.cirurgia) return '';
  if (CATEGORIAS_LIMPAS.has(r.codigo) || CATEGORIAS_LIMPAS.has(r.categoria)) return 'limpa';
  return 'potencialmente_contaminada';
}

function normalizarData(valor) {
  if (valor == null || valor === '') return '';
  if (valor instanceof Date && !isNaN(valor)) {
    return valor.toISOString().slice(0, 10);
  }
  if (typeof valor === 'number') {
    /* Serial do Excel: 700 ≈ 1901. O piso antigo (20000 ≈ out/1954) rejeitava a data de
       nascimento de qualquer paciente idoso — e idoso é justamente a população vigiada. */
    if (valor > 700 && valor < 80000) {
      const d = XLSX.SSF.parse_date_code(valor);
      if (d) return `${String(d.y).padStart(4, '0')}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
    }
    return null;
  }
  const s = String(valor).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/.exec(s);
  if (m) {
    let [, dia, mes, ano] = m;
    if (ano.length === 2) ano = (Number(ano) < 30 ? '20' : '19') + ano;
    const nDia = Number(dia), nMes = Number(mes), nAno = Number(ano);
    if (nDia < 1 || nDia > 31 || nMes < 1 || nMes > 12 || nAno < 1900 || nAno > 2100) return null;
    return `${ano}-${String(nMes).padStart(2, '0')}-${String(nDia).padStart(2, '0')}`;
  }
  return null;
}

function normalizarProntuario(valor) {
  let s = String(valor == null ? '' : valor).trim();
  if (/^\d+\.0+$/.test(s)) s = s.replace(/\.0+$/, '');
  return s;
}

function normalizarValorAntibiograma(valor) {
  const n = normalizarTexto(valor);
  if (VAZIOS_ANTIBIOGRAMA.includes(n)) return '';
  return VALORES_ANTIBIOGRAMA[n] || null;
}

function pareceData(valor) {
  const d = normalizarData(valor);
  return d !== null && d !== '';
}

/* Sugere o mapeamento coluna→campo para um tipo de relatório.
   Retorna [{coluna, cabecalho, destino, pontos}] — destino '' = ignorar, '@antibiograma' = coluna de antibiograma. */
/* Mapeamento de um arquivo a partir de um perfil salvo (20/11/2026). O perfil casa coluna pelo
   TÍTULO; com títulos repetidos (o 2550 traz duas colunas "Telefone", a primeira vazia) a casar
   só pelo nome a segunda sobrescrevia a primeira — e o perfil perdia o destino "Telefone", sem
   nenhum telefone entrar. Agora casa pela ordem de ocorrência do título (1º "Telefone" com o 1º,
   2º com o 2º); um título repetido sem destino herda o destino que outra ocorrência dele tem;
   e campo que o perfil não mapeou e a sugestão automática reconhece (perfil salvo já com o
   defeito) é preenchido pela sugestão, se ninguém mais o usa. */
/* Data de nascimento pela idade na entrada (50023: colunas Anos/Meses/Dias, 07/12/2026):
   nascimento = data de entrada − anos − meses − dias. Só preenche quando o relatório não trouxe a
   data e os três números (ou ao menos os anos) são válidos. */
function preencherNascimentoPelaIdade(registros) {
  let preenchidos = 0;
  const iso = v => { const s = String(v || '').trim(); let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return [+m[1], +m[2], +m[3]];
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s); return m ? [+m[3], +m[2], +m[1]] : null; };
  const num = v => { const t = String(v == null ? '' : v).trim(); return /^\d{1,3}$/.test(t) ? Number(t) : null; };
  for (const r of registros || []) {
    if (String(r.DataNascimento || '').trim()) continue;
    const e = iso(r.DataInternacao); const a = num(r.IdadeAnos);
    if (!e || a === null || a > 130) continue;
    const m = num(r.IdadeMeses) || 0, d = num(r.IdadeDias) || 0;
    /* meses: volta pelo calendário e, se o dia não existe no mês de chegada, fica no último dia */
    let ano = e[0] - a, mes = e[1] - m;
    while (mes < 1) { mes += 12; ano--; }
    const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    const base = Date.UTC(ano, mes - 1, Math.min(e[2], ultimo)) - d * 864e5;
    /* O Tasy conta a idade "pra frente" (anos, meses e os dias emprestados do mês anterior à
       entrada); voltar pelo calendário erra 1 dia em 1/4 dos casos. Procura, perto da estimativa,
       a data cuja idade na entrada é exatamente a informada (98% de acerto contra o 391). */
    const idade = t => { const b = new Date(t); let A = e[0] - b.getUTCFullYear(), M = e[1] - (b.getUTCMonth() + 1), D = e[2] - b.getUTCDate();
      if (D < 0) { M--; D += new Date(Date.UTC(e[0], e[1] - 1, 0)).getUTCDate(); } if (M < 0) { A--; M += 12; } return A === a && M === m && D === d; };
    let achada = null;
    for (const k of [0, -1, 1, -2, 2, -3, 3, -4, 4]) { if (idade(base + k * 864e5)) { achada = base + k * 864e5; break; } }
    r.DataNascimento = new Date(achada === null ? base : achada).toISOString().slice(0, 10);
    preenchidos++;
  }
  return preenchidos;
}

function mapeamentoDoPerfil(cabecalhos, salvo, linhasDados, tipo) {
  const ocorrenciasSalvas = new Map();
  for (const m of (salvo || [])) {
    const k = normalizarTexto(m.cabecalho);
    if (!ocorrenciasSalvas.has(k)) ocorrenciasSalvas.set(k, []);
    ocorrenciasSalvas.get(k).push(m.destino || '');
  }
  const vistos = new Map();
  const mapeamento = (cabecalhos || []).map((cab, i) => {
    const k = normalizarTexto(cab);
    const n = vistos.get(k) || 0; vistos.set(k, n + 1);
    const lista = ocorrenciasSalvas.get(k) || [];
    return { coluna: i, cabecalho: cab, destino: lista[n] || '' };
  });
  /* título repetido: se nenhuma das ocorrências ficou com destino, a 1ª herda o de qualquer
     ocorrência salva (a leitura cai na gêmea quando a 1ª vem vazia) */
  const usados = new Set(mapeamento.map(m => m.destino).filter(Boolean));
  for (const [k, lista] of ocorrenciasSalvas) {
    const destino = lista.find(Boolean);
    if (!destino || usados.has(destino)) continue;
    const primeira = mapeamento.find(m => normalizarTexto(m.cabecalho) === k && !m.destino);
    if (primeira) { primeira.destino = destino; usados.add(destino); }
  }
  if (tipo) {
    const sugestao = sugerirMapeamento(cabecalhos, linhasDados || [], tipo);
    for (const m of mapeamento) {
      if (m.destino) continue;
      const s = sugestao[m.coluna] && sugestao[m.coluna].destino;
      if (s && !usados.has(s)) { m.destino = s; usados.add(s); }
    }
  }
  return mapeamento;
}

function sugerirMapeamento(cabecalhos, linhasDados, tipo) {
  const definicao = TIPOS_RELATORIO[tipo];
  const resultado = cabecalhos.map((cab, i) => ({ coluna: i, cabecalho: String(cab).trim(), destino: '', pontos: 0 }));
  const usados = new Set();

  /* Uma coluna cujo título fala em antibiograma é sempre o antibiograma inteiro num campo só —
     reservada antes da pontuação normal para não ser confundida com "mecanismo de resistência". */
  if (definicao.permiteAntibiograma) {
    resultado.forEach(r => {
      if (normalizarTexto(r.cabecalho).includes('antibiograma')) { r.destino = '@antibiograma_texto'; r.pontos = 3; }
    });
  }

  const candidatos = [];
  cabecalhos.forEach((cab, i) => {
    const n = normalizarTexto(cab);
    if (!n || resultado[i].destino) return;
    definicao.campos.forEach(campo => {
      let pontos = 0;
      if (campo.sinonimos.includes(n)) pontos = 3;
      else if (campo.sinonimos.some(sin => n.startsWith(sin) || sin.startsWith(n) && n.length >= 4)) pontos = 2;
      else if (campo.sinonimos.some(sin => n.includes(sin) && sin.length >= 4)) pontos = 1;
      if (pontos > 0 && campo.tipo === 'data') {
        const amostra = linhasDados.slice(0, 20).map(l => l[i]).filter(v => String(v).trim() !== '');
        if (amostra.length && amostra.filter(pareceData).length >= amostra.length * 0.6) pontos += 1;
      }
      if (pontos > 0) candidatos.push({ coluna: i, campo: campo.id, pontos });
    });
  });
  candidatos.sort((a, b) => b.pontos - a.pontos);
  for (const c of candidatos) {
    if (usados.has(c.campo) || resultado[c.coluna].destino) continue;
    resultado[c.coluna].destino = c.campo;
    resultado[c.coluna].pontos = c.pontos;
    usados.add(c.campo);
  }

  if (definicao.permiteAntibiograma) {
    resultado.forEach(r => {
      if (r.destino || !r.cabecalho) return;
      const amostra = linhasDados.slice(0, 30).map(l => l[r.coluna]).map(normalizarValorAntibiograma);
      const validos = amostra.filter(v => v === 'S' || v === 'R' || v === 'I').length;
      const invalidos = amostra.filter(v => v === null).length;
      if (validos >= 2 && invalidos <= amostra.length * 0.2) r.destino = '@antibiograma';
    });
  }
  return resultado;
}

/* Aplica mapeamento + normalização. Retorna { registros, sensibilidades, problemas }.
   Cada registro guarda _linha (nº na planilha original, 1-based) para mensagens de erro. */
/* ---- Relatórios impressos: faixa de agrupamento e paginação ----

   O relatório de pacientes isolados sai como se fosse para o papel: o setor aparece uma vez,
   numa faixa acima do grupo, e não em cada linha; título e cabeçalho se repetem a cada
   página; e uma linha de paciente pode ser partida ao meio pela quebra de página, com o fim
   dela reaparecendo logo depois do cabeçalho seguinte. Lido cru, isso vira setor vazio,
   linhas-fantasma e um paciente sem a precaução dele.

   Devolve só as linhas de dado, cada uma já com o valor da faixa a que pertence. */
function prepararRelatorio(linhas, linhaCabecalho, definicao, colunasDados, colunaFaixa) {
  const assinatura = celulas => (celulas || []).map(c => normalizarTexto(c)).filter(Boolean).join('|');
  /* Tudo que aparece antes do cabeçalho é enfeite de página. Se reaparecer depois, é a
     mesma coisa repetida na página seguinte — inclusive o próprio cabeçalho. */
  const preambulo = new Set();
  for (let i = 0; i <= linhaCabecalho; i++) {
    const a = assinatura(linhas[i]);
    if (a) preambulo.add(a);
  }
  /* Identidade = os campos que dizem de QUEM é a linha. Não serve usar todos os
     obrigatórios: no relatório de isolados a precaução é obrigatória, e é justamente ela
     que costuma sobrar sozinha do outro lado da quebra de página. */
  const idsIdentidade = definicao.identidade || definicao.campos.filter(c => c.obrigatorio).map(c => c.id);
  const identidade = definicao.campos
    .filter(c => idsIdentidade.includes(c.id) && colunasDados.has(c.coluna))
    .map(c => c.coluna);

  const saida = [];
  let faixaAtual = '';
  for (let i = linhaCabecalho + 1; i < linhas.length; i++) {
    const celulas = linhas[i] || [];
    const preenchidas = [];
    celulas.forEach((c, idx) => { if (String(c == null ? '' : c).trim() !== '') preenchidas.push(idx); });
    if (!preenchidas.length) continue;
    if (preambulo.has(assinatura(celulas))) continue;

    /* Faixa: uma única célula preenchida, fora das colunas de dado — OU exatamente na
       coluna que foi mapeada como o campo da faixa. Quem importa costuma mapear a coluna
       do setor (os nomes estão lá!), e sem esta segunda condição a linha da faixa virava
       "continuação" da linha anterior: cada setor grudava no paciente de cima e o resto
       do grupo ficava sem setor. */
    if (definicao.faixa && preenchidas.length === 1
        && (preenchidas[0] === colunaFaixa || !colunasDados.has(preenchidas[0]))) {
      faixaAtual = String(celulas[preenchidas[0]]).trim().replace(/\s+/g, ' ');
      continue;
    }
    if (!preenchidas.some(idx => colunasDados.has(idx))) continue;  /* rodapé, numeração */

    /* Continuação: nenhum campo obrigatório preenchido, mas há dado nas outras colunas —
       é o rabicho de uma linha partida pela quebra de página. Volta para a linha anterior. */
    const temIdentidade = identidade.some(col => String(celulas[col] == null ? '' : celulas[col]).trim() !== '');
    if (definicao.paginado && identidade.length && !temIdentidade && saida.length) {
      const anterior = saida[saida.length - 1].celulas;
      preenchidas.forEach(idx => {
        if (String(anterior[idx] == null ? '' : anterior[idx]).trim() === '') anterior[idx] = celulas[idx];
      });
      continue;
    }
    saida.push({ celulas: celulas.slice(), faixa: faixaAtual, linha: i + 1 });
  }
  return saida;
}

/* Censo 2655 (16/12/2026): quando a linha traz o código da pessoa física, ele é a chave do
   paciente (é o que a coluna `Prontuario` do banco sempre guardou) e o "Número do prontuário" do
   relatório vai para NumeroProntuario. Sem código da pessoa (50023, 391) o registro não muda. */
function codigoDaPessoaViraChave(registro) {
  const codigo = normalizarProntuario(registro.CodigoPessoa);
  if (!codigo) return registro;
  registro.NumeroProntuario = normalizarProntuario(registro.Prontuario);
  registro.Prontuario = codigo;
  return registro;
}

function normalizarLinhas(linhas, linhaCabecalho, mapeamento, tipo, aliases) {
  const definicao = TIPOS_RELATORIO[tipo];
  const porCampo = {};
  const colunasAntibiograma = [], colunasAntibiogramaTexto = [];
  mapeamento.forEach(m => {
    if (m.destino === '@antibiograma') colunasAntibiograma.push(m);
    else if (m.destino === '@antibiograma_texto') colunasAntibiogramaTexto.push(m);
    else if (m.destino) porCampo[m.destino] = m.coluna;
  });
  const aliasDe = {};
  (aliases || []).forEach(a => { aliasDe[a.Campo + '|' + normalizarTexto(a.De)] = a.Para; });
  /* Colunas GÊMEAS (mesmo título, ex.: duas "Telefone" no relatório do centro cirúrgico de
     set/2026, a primeira vazia): quando a coluna mapeada vem vazia na linha, vale a primeira
     gêmea preenchida — senão o número se perdia (05/11/2026). */
  const gemeas = {};
  const titulo = m => normalizarTexto(m.cabecalho);
  mapeamento.forEach(m => {
    if (!m.destino || !titulo(m)) return;
    gemeas[m.coluna] = mapeamento.filter(o => o.coluna !== m.coluna && !o.destino && titulo(o) === titulo(m)).map(o => o.coluna);
    if (!gemeas[m.coluna].length) delete gemeas[m.coluna];
  });

  const colunasDados = new Set();
  Object.values(gemeas).forEach(lista => lista.forEach(c => colunasDados.add(c)));
  Object.values(porCampo).forEach(c => colunasDados.add(c));
  colunasAntibiograma.concat(colunasAntibiogramaTexto).forEach(m => colunasDados.add(m.coluna));
  const definicaoComColunas = Object.assign({}, definicao, {
    campos: definicao.campos.map(c => Object.assign({}, c, { coluna: porCampo[c.id] }))
  });
  const colunaFaixa = definicao.faixa ? porCampo[definicao.faixa.campo] : undefined;
  const preparadas = prepararRelatorio(linhas, linhaCabecalho, definicaoComColunas, colunasDados, colunaFaixa);

  const registros = [];
  const problemas = [];
  for (const preparada of preparadas) {
    const linha = preparada.celulas;
    const i = preparada.linha - 1;
    const registro = { _linha: preparada.linha, _antibiograma: [] };
    let temDado = false;

    for (const campo of definicao.campos) {
      const coluna = porCampo[campo.id];
      let valor = coluna === undefined ? '' : linha[coluna];
      if ((valor == null || String(valor).trim() === '') && gemeas[coluna]) {
        for (const g of gemeas[coluna]) { const v = linha[g]; if (v != null && String(v).trim() !== '') { valor = v; break; } }
      }
      if (campo.tipo === 'data') {
        const bruto = valor;
        valor = normalizarData(valor);
        if (valor === null) {
          problemas.push({ linha: i + 1, campo: campo.id, valor: String(bruto), motivo: 'data não reconhecida' });
          valor = '';
        }
      } else if (campo.id === 'Prontuario') {
        valor = normalizarProntuario(valor);
      } else if (campo.tipo === 'hora') {
        /* Quando o campo de horário traz texto ("não foi adm atb", "MANTEVE"), o texto é
           guardado: diz por que não existe horário, e essa é a informação que explica o
           indicador de tempo até o antibiótico. */
        const bruto = String(valor == null ? '' : valor).trim();
        valor = horaDeFracao(valor);
        if (!valor && bruto) {
          registro._textosHora = registro._textosHora || {};
          registro._textosHora[campo.id] = bruto;
        }
      } else if (campo.tipo === 'simnao') {
        const resposta = respostaSimNao(valor);
        if (resposta.justificativa) {
          registro._justificativas = registro._justificativas || [];
          registro._justificativas.push(`${campo.rotulo}: ${resposta.justificativa}`);
        }
        valor = resposta.resposta;
      } else {
        valor = String(valor == null ? '' : valor).trim().replace(/\s+/g, ' ');
      }
      if (campo.tipo === 'vocab' && valor) {
        const chave = campo.vocab + '|' + normalizarTexto(valor);
        if (aliasDe[chave]) {
          registro._originais = registro._originais || {};
          registro._originais[campo.id] = valor;
          valor = aliasDe[chave];
        }
      }
      if (valor) temDado = true;
      registro[campo.id] = valor;
    }

    codigoDaPessoaViraChave(registro);

    /* O valor da faixa vale para o grupo inteiro, mas nunca sobrescreve o que a própria
       linha trouxe — se um dia o relatório passar a ter a coluna, ela manda. */
    if (definicao.faixa && preparada.faixa && !registro[definicao.faixa.campo]) {
      const campoFaixa = definicao.campos.find(c => c.id === definicao.faixa.campo);
      let valor = preparada.faixa;
      if (campoFaixa && campoFaixa.tipo === 'vocab') {
        const alias = aliasDe[campoFaixa.vocab + '|' + normalizarTexto(valor)];
        if (alias) {
          registro._originais = registro._originais || {};
          registro._originais[campoFaixa.id] = valor;
          valor = alias;
        }
      }
      registro[definicao.faixa.campo] = valor;
    }

    for (const colAtb of colunasAntibiograma) {
      const resultado = normalizarValorAntibiograma(linha[colAtb.coluna]);
      if (resultado === 'S' || resultado === 'R' || resultado === 'I') {
        let atb = colAtb.cabecalho;
        const chave = 'antibioticos|' + normalizarTexto(atb);
        if (aliasDe[chave]) atb = aliasDe[chave];
        registro._antibiograma.push({ Antibiotico: atb, Resultado: resultado });
      } else if (resultado === null && String(linha[colAtb.coluna]).trim() !== '') {
        problemas.push({ linha: i + 1, campo: colAtb.cabecalho, valor: String(linha[colAtb.coluna]), motivo: 'valor de antibiograma não reconhecido' });
      }
    }

    const textosOriginais = [];
    for (const colTexto of colunasAntibiogramaTexto) {
      const bruto = String(linha[colTexto.coluna] == null ? '' : linha[colTexto.coluna]).trim();
      if (bruto) textosOriginais.push(bruto);
      for (const item of extrairAntibiogramaTexto(bruto)) {
        let atb = item.Antibiotico;
        const chave = 'antibioticos|' + normalizarTexto(atb);
        if (aliasDe[chave]) atb = aliasDe[chave];
        registro._antibiograma.push({ Antibiotico: atb, Resultado: item.Resultado });
      }
    }

    /* O banco guarda o antibiograma nos dois formatos: linha a linha em `sensibilidade`
       e inteiro no campo `Antibiograma` — texto original quando veio num campo só,
       texto remontado quando veio numa coluna por antibiótico. */
    if (definicao.permiteAntibiograma) {
      registro.Antibiograma = textosOriginais.length
        ? textosOriginais.join(' | ')
        : textoAntibiograma(registro._antibiograma);
      if (registro.Antibiograma) temDado = true;
    }

    /* Relatório agregado termina com uma linha de totais ("Total:", "TOTAL GERAL"), que
       somaria de novo tudo o que já entrou e dobraria o denominador. */
    if (temDado && !ehLinhaDeTotais(registro, definicao)) registros.push(registro);
  }

  /* Observações de higiene não têm identificador: duas linhas iguais no mesmo dia são duas
     oportunidades diferentes, não uma repetida. Numerar as iguais dentro do lote dá a cada
     uma identidade própria — a reimportação do mesmo arquivo case linha a linha, e o mês
     seguinte entra inteiro em vez de sumir na deduplicação. */
  if (definicao.numerarRepetidas) {
    const semOcorrencia = definicao.chaveNatural.filter(c => c !== 'Ocorrencia');
    const contador = new Map();
    for (const registro of registros) {
      const chave = semOcorrencia.map(c => normalizarTexto(registro[c])).join('|');
      const n = (contador.get(chave) || 0) + 1;
      contador.set(chave, n);
      registro.Ocorrencia = n;
    }
  }
  return { registros, problemas };
}

/* Linha de totais do rodapé de relatório agregado. Só vale para os tipos que declaram
   `campoDeTotais`: num relatório de pacientes, "Total" poderia ser sobrenome de alguém. */
const MARCA_DE_TOTAL = /^(total|totais|totalgeral|somatotal|soma|geral|acumulado)$/;
function ehLinhaDeTotais(registro, definicao) {
  const campo = (definicao || {}).campoDeTotais;
  if (!campo) return false;
  return MARCA_DE_TOTAL.test(normalizarTexto((registro || {})[campo]));
}

/* ---- Planilha de contagem DIÁRIA de dispositivos invasivos ----------------------------
   Formato de prancheta: uma ABA POR MÊS, um dia por linha, e o cabeçalho em dois níveis
   (grupo em cima com células mescladas, item embaixo). Não passa pelo mapeamento de
   colunas normal — aqui a coluna não tem nome único, ela tem um caminho ("Central" +
   "PICC", "Paciente 750 a 1000g" + "CVC").

   Sai no formato longo: uma linha por dia × estrato × dispositivo. Guardar o diário (e não
   o total do mês) é o que permite recortar qualquer período depois; e guardar o estrato de
   peso separado é o que mantém a taxa neonatal com sentido — somada, ela não quer dizer
   nada, porque o risco de um RN de 700g não é o de um de 3kg. */

/* Rótulo legível para casar por palavra: tira acento e pontuação, MAS mantém os espaços
   (normalizarTexto cola tudo e "Paciente dia" viraria "pacientedia"). */
function rotuloSimples(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/* ---- PDF "cirurgias realizadas" -------------------------------------------------------
   Relatório de sistema impresso em PDF: tabela larga, nomes longos quebrados em várias
   linhas. Recortado por POSIÇÃO (o x de cada item), não por regex sobre a linha achatada —
   com regex o nome do paciente vira convênio.

   A regra que decide tudo: as bordas das colunas MUDAM DE PÁGINA PARA PÁGINA, porque a
   largura se adapta ao conteúdo. Fixar as bordas da primeira página derrubava o acerto de
   100% para 18%. Por isso o cabeçalho é relido em cada página.

   "Tipo Anest" está na lista mesmo sem ser importado: sem uma borda à direita do
   anestesista, o tipo de anestesia grudava no nome dele ("Daniela Cristina GERAL Pousada").

   O CID, por sua vez, recebe a data — neste relatório o valor começa uns 8 pontos à
   esquerda do rótulo. Fica assim de propósito: a data é relida por regex da linha inteira e
   confere em 100% dos 4.194 registros, o CID não é importado, e afrouxar a borda para
   resolvê-lo arriscaria os campos que hoje estão certos, porque a coluna de procedimento é
   larga e invadiria a vizinha. */
const CAMPOS_CIRURGIA_PDF = ['Atend', 'Procedimento Principal', 'CID', 'Data Início', 'Min',
  'Paciente', 'Idade', 'Convênio', 'Cirurgião', 'Anestesista', 'Tipo Anest'];
const NUMERO_DE_CIRURGIA = /^\d{1,3}\.\d{3}$/;
const RODAPE_HORA = /^\d{1,2}:\d{2}:\d{2}$/;
/* Campos de texto que continuam na linha de baixo quando não cabem. */
const CAMPOS_QUE_QUEBRAM = ['Procedimento Principal', 'Paciente', 'Cirurgião', 'Anestesista'];

function bordasDoCabecalho(pagina, i) {
  const itens = (pagina[i] || {}).itens || [];
  /* O rótulo pode chegar quebrado em vários itens ("Procedimento" + "Principal", "Data" +
     "Início"): procuramos a SEQUÊNCIA de palavras e devolvemos o x da primeira. Procurar um
     item único não achava nada, e nenhuma página era reconhecida. */
  const achar = campo => {
    const palavras = campo.split(/\s+/).map(normalizarTexto).filter(Boolean);
    for (let i = 0; i + palavras.length <= itens.length; i++) {
      let bate = true;
      for (let k = 0; k < palavras.length; k++) {
        if (normalizarTexto(itens[i + k].str) !== palavras[k]) { bate = false; break; }
      }
      if (bate) return itens[i].x;
    }
    const colado = itens.find(it => normalizarTexto(it.str).startsWith(palavras.join('')));
    return colado ? colado.x : null;
  };
  /* Guarda pelos ITENS, não pelo texto remontado: linhaDeItens insere três espaços em vão
     largo e nenhum em vão negativo, então "Procedimento Principal" às vezes vira
     "Procedimento   Principal" e às vezes "ProcedimentoPrincipal". Testar a string era
     depender da largura da fonte. */
  if (achar('Atend') === null || achar('Procedimento Principal') === null) return null;
  const bordas = [];
  for (const campo of CAMPOS_CIRURGIA_PDF) {
    const x = achar(campo);
    if (x !== null) bordas.push({ campo, x });
  }
  if (bordas.length < 8) return null;
  /* "Cirurgia" e "Unide atend" ficam na linha ACIMA do cabeçalho principal; sem essa
     fronteira o código da unidade gruda no nome do paciente. */
  bordas.push({ campo: 'Cirurgia', x: 0 });
  const anteriores = ((pagina[i - 1] || {}).itens || []);
  const acima = anteriores.find((it, k) => normalizarTexto(it.str) === 'unide'
    && normalizarTexto((anteriores[k + 1] || {}).str || '') === 'atend')
    || anteriores.find(it => normalizarTexto(it.str).startsWith('unideatend'));
  if (acima) bordas.push({ campo: 'Unid', x: acima.x });
  bordas.sort((a, b) => a.x - b.x);
  return bordas;
}

/* Um item de texto pode ATRAVESSAR a fronteira de duas colunas: o pdf.js entrega o trecho
   como um único item quando o PDF o desenha de uma vez, e num relatório em colunas isso
   junta o nome do cirurgião ao do anestesista numa string só. Sem cortar, um campo engole o
   outro (44 registros em 533 no primeiro teste).

   Não há posição por caractere disponível, então a largura do item é dividida pelo número
   de caracteres para estimar onde cai a fronteira — e o corte é EMPURRADO para o espaço
   mais próximo, para nunca partir uma palavra ao meio. */
function indiceDeCorte(texto, aproximado) {
  if (aproximado <= 0 || aproximado >= texto.length) return -1;
  for (let d = 0; d <= texto.length; d++) {
    if (texto[aproximado - d] === ' ') return aproximado - d;
    if (texto[aproximado + d] === ' ') return aproximado + d;
  }
  return -1;
}

function partirNasBordas(item, bordas) {
  const largura = item.largura || 0;
  const texto = String(item.str || '');
  const fim = item.x + largura;
  const cortes = bordas.map(b => b.x).filter(x => x > item.x + 2 && x < fim - 2).sort((a, b) => a - b);
  if (!cortes.length || !largura || !texto.trim() || !/\s/.test(texto)) return [item];
  const porChar = largura / texto.length;
  const pedacos = [];
  let inicio = 0, xPedaco = item.x;
  for (const cx of cortes) {
    const idx = indiceDeCorte(texto, Math.round((cx - item.x) / porChar));
    if (idx <= inicio) continue;
    const trecho = texto.slice(inicio, idx).trim();
    if (trecho) pedacos.push({ x: xPedaco, largura: (idx - inicio) * porChar, str: trecho });
    inicio = idx + 1;
    /* O pedaço seguinte começa NA BORDA, não no x estimado: como o corte é empurrado até o
       espaço mais próximo, o x calculado pode cair alguns pontos antes da fronteira e o
       trecho voltaria para a coluna de onde acabou de sair. */
    xPedaco = cx;
  }
  const resto = texto.slice(inicio).trim();
  if (resto) pedacos.push({ x: xPedaco, largura: (texto.length - inicio) * porChar, str: resto });
  return pedacos.length ? pedacos : [item];
}

function fatiarPorBordas(itensBrutos, bordas) {
  const itens = [];
  for (const it of itensBrutos) for (const p of partirNasBordas(it, bordas)) itens.push(p);
  const saida = {};
  bordas.forEach(b => { saida[b.campo] = []; });
  for (const it of itens) {
    /* O carimbo de emissão do rodapé ("10:35:56") cai na altura da última linha de cada
       página e grudava no nome do procedimento — uma contaminação por página, 228 em 228.
       Hora COM SEGUNDOS não existe na tabela (lá é HH:MM), então o padrão é inequívoco. */
    if (RODAPE_HORA.test(it.str.trim())) continue;
    /* Folga pequena porque o valor costuma começar um fio à esquerda do rótulo. */
    let escolhida = bordas[0];
    for (const b of bordas) if (it.x >= b.x - 2) escolhida = b;
    saida[escolhida.campo].push(it.str);
  }
  const texto = {};
  for (const campo of Object.keys(saida)) {
    texto[campo] = saida[campo].join(' ').replace(/\s+/g, ' ').trim();
  }
  return texto;
}

/* Segunda passada de agrupamento vertical. As células de uma mesma linha da tabela não
   ficam exatamente na mesma altura: neste relatório a data/hora sai ~2,6 pontos acima do
   número da cirurgia, enquanto a continuação de um nome longo cai 6 a 15 pontos abaixo.
   Com a tolerância fina da extração (2 pontos), UMA linha da tabela virava três — a data ia
   parar num registro e o procedimento noutro. Aqui juntamos o que está a menos de
   `tolerancia`; as continuações, bem mais afastadas, seguem separadas e são tratadas como
   continuação. */
function agruparLinhasProximas(pagina, tolerancia) {
  const ordenadas = (pagina || []).slice().sort((a, b) => a.y - b.y);
  const saida = [];
  for (const grupo of ordenadas) {
    const anterior = saida[saida.length - 1];
    if (anterior && Math.abs(grupo.y - anterior.y) <= tolerancia) {
      anterior.itens = anterior.itens.concat(grupo.itens).sort((a, b) => a.x - b.x);
    } else {
      saida.push({ y: grupo.y, itens: grupo.itens.slice() });
    }
  }
  return saida;
}

function analisarPDFCirurgias(paginasBrutas) {
  const cirurgias = [];
  let paginasSemCabecalho = 0;
  const paginas = (paginasBrutas || []).map(p => agruparLinhasProximas(p, 4));
  for (const pagina of paginas) {
    let bordas = null, iCab = -1;
    for (let i = 0; i < pagina.length; i++) {
      const achadas = bordasDoCabecalho(pagina, i);
      if (achadas) { bordas = achadas; iCab = i; break; }
    }
    if (!bordas) { if (pagina.length) paginasSemCabecalho++; continue; }

    let atual = null;
    for (const grupo of pagina.slice(iCab + 1)) {
      const itens = grupo.itens || [];
      if (!itens.length) continue;
      const campos = fatiarPorBordas(itens, bordas);
      if (NUMERO_DE_CIRURGIA.test(campos.Cirurgia || '')) {
        /* A data/hora fica na fronteira com "Min" e às vezes se parte na fatia. Como o
           padrão é inequívoco, vale reler da linha inteira. Alguns PDFs trazem a hora
           truncada NA ORIGEM ("19/03/2026 12:") — a data, que é o que a vigilância usa,
           continua íntegra. */
        const dh = linhaDeItens(itens).match(/\d{2}\/\d{2}\/\d{4}(\s+\d{2}:\d{2})?/);
        if (dh) campos['Data Início'] = dh[0].replace(/\s+/, ' ');
        if (atual) cirurgias.push(atual);
        atual = campos;
      } else if (atual) {
        for (const campo of CAMPOS_QUE_QUEBRAM) {
          if (campos[campo]) atual[campo] = (atual[campo] + ' ' + campos[campo]).trim();
        }
      }
    }
    if (atual) cirurgias.push(atual);
  }
  return { cirurgias, paginasSemCabecalho };
}

/* Do formato do PDF para as colunas do banco. O PDF NÃO traz prontuário — traz o número do
   ATENDIMENTO. A ligação com o paciente depende do censo individual; até lá a cirurgia
   entra identificada pelo atendimento, e a vigilância pós-alta, que precisa do telefone,
   fica esperando esse cruzamento. */
function cirurgiaDoPDF(c) {
  const dh = String(c['Data Início'] || '').trim();
  return {
    Atendimento: String(c.Atend || '').trim(),
    DataCirurgia: normalizarData(dh.slice(0, 10)) || '',
    Procedimento: c['Procedimento Principal'] || '',
    Cirurgiao: c['Cirurgião'] || '',
    DuracaoMin: /^\d{1,4}$/.test(c.Min || '') ? c.Min : '',
    Setor: c.Unid || ''
  };
}

/* ---- PDF "todos atendimentos" (censo individual) --------------------------------------
   Relatório do Tasy com um registro por atendimento, agrupado por setor. Cada registro
   ocupa VÁRIAS linhas físicas (o nome quebra, o médico e o convênio continuam embaixo, e há
   uma linha de "Diagnóstico:"). O recorte é por coluna, como nas cirurgias, mas aqui o
   registro é delimitado pela ÂNCORA do número de atendimento (NNN.NNN na coluna própria) —
   a linha do nome fica logo acima dela, as continuações logo abaixo.

   As fronteiras de coluna são calibradas pelos VALORES, não pelos rótulos: neste layout o
   valor começa alguns pontos à esquerda do cabeçalho (a data de entrada sai 14px à esquerda
   de "Data entrada"), e usar o x do rótulo jogava a entrada na coluna do nascimento. */
const COLUNAS_CENSO = [
  { campo: 'Paciente', x: 0 }, { campo: 'Atendimento', x: 100 }, { campo: 'VFamiliar', x: 200 },
  { campo: 'Unid', x: 235 }, { campo: 'DataNasc', x: 285 }, { campo: 'DataEntrada', x: 330 },
  { campo: 'Prontuario', x: 415 }, { campo: 'Medico', x: 465 }, { campo: 'Convenio', x: 528 },
  { campo: 'CodigoUsuario', x: 620 }, { campo: 'NumDocto', x: 678 }, { campo: 'DataAlta', x: 715 },
  { campo: 'QtdLongaPerm', x: 780 }
];
const TOKEN_ATENDIMENTO_CENSO = /^\d{1,3}\.\d{3}$/;

function colunaDoCenso(x) {
  let escolhida = COLUNAS_CENSO[0];
  for (const c of COLUNAS_CENSO) if (x >= c.x) escolhida = c;
  return escolhida.campo;
}

function ehLinhaDeSetorCenso(itens) {
  return /setor\s+atendimento/i.test((itens || []).map(i => i.str).join(' '));
}

/* Âncora do registro: o número de atendimento (NNN.NNN) na coluna de atendimento. É o que
   distingue este relatório do de cirurgias, onde o número fica bem à esquerda (x < 100).

   Caso traiçoeiro: quando o nome é longo, o pdf.js às vezes cola nome e atendimento num
   item só na coluna do paciente ("Fulano de Tal 560.123"@22) — o pdftotext os mantém
   separados. Sem tratar isso, o registro desaparecia (1 em ~6.500). Por isso a âncora
   também aceita o token no FIM de um item da coluna do nome. */
function ancoraDeAtendimento(itens) {
  return (itens || []).find(i =>
    (i.x >= 100 && i.x < 202 && TOKEN_ATENDIMENTO_CENSO.test(String(i.str).trim()))
    || (i.x < 100 && /\b\d{1,3}\.\d{3}\s*$/.test(String(i.str))));
}

function analisarPDFInternacoes(paginasBrutas) {
  const porAtendimento = new Map();   /* dedup: mesmo atendimento aparece 1x por setor tocado */
  let linhasBrutas = 0, paginasSemAncora = 0;
  let setorEntrePaginas = '';
  for (const pagina of (paginasBrutas || [])) {
    /* Sem uma âncora de atendimento a página é capa/cabeçalho — mas ainda pode trazer um
       cabeçalho "Setor atendimento" que vale para a próxima. */
    const trocas = [];
    for (const l of pagina) if (ehLinhaDeSetorCenso(l.itens)) {
      const m = /setor\s+atendimento\s+(.+)/i.exec(l.itens.map(i => i.str).join(' '));
      trocas.push({ y: l.y, setor: m ? m[1].replace(/\s+/g, ' ').trim() : '' });
    }
    const setorEm = y => { let s = setorEntrePaginas; for (const t of trocas) if (t.y <= y) s = t.setor; return s; };

    const anchors = pagina.filter(l => ancoraDeAtendimento(l.itens)).sort((a, b) => a.y - b.y);
    if (!anchors.length) { if (pagina.length > 3) paginasSemAncora++; }

    for (let k = 0; k < anchors.length; k++) {
      const yA = anchors[k].y;
      /* A janela do registro é limitada em altura, e não só pela próxima âncora: o ÚLTIMO
         registro de cada página teria yFim infinito e engoliria o RODAPÉ (que traz um "1"
         na faixa da coluna do prontuário, lido antes do prontuário real). Nome, atendimento,
         prontuário e datas ficam todos a ~12px da âncora; 18 dá folga sem alcançar o rodapé. */
      const proximo = k + 1 < anchors.length ? anchors[k + 1].y - 8 : Infinity;
      const yFim = Math.min(proximo, yA + 18);
      const doReg = pagina.filter(l => l.y >= yA - 8 && l.y < yFim && !ehLinhaDeSetorCenso(l.itens));
      /* A linha "Diagnóstico:" atravessa as colunas do meio e as poluiria — separada. */
      const ehDiag = l => /^diagn/i.test(((l.itens[0] || {}).str || '').trim());
      const itens = doReg.filter(l => !ehDiag(l)).flatMap(l => l.itens);

      const col = {}; COLUNAS_CENSO.forEach(c => { col[c.campo] = []; });
      for (const it of itens) col[colunaDoCenso(it.x)].push(it);
      const junta = campo => col[campo].sort((a, b) => a.x - b.x).map(i => i.str).join(' ').replace(/\s+/g, ' ').trim();
      const data = campo => (junta(campo).match(/\d{2}\/\d{2}\/\d{4}/) || [''])[0];
      /* Fallback para o pdf.js colar células vizinhas numa string só. A data de alta às
         vezes gruda no fim do "Nº Docto", e às vezes em Código+NºDocto+alta tudo junto —
         como o atendimento gruda no nome. O pdftotext separa, o pdf.js não. Nenhuma das
         colunas Convênio/Código/NºDocto tem data legítima (são texto e dígitos sem barra),
         então uma data ali é a alta deslocada. Sem isso, 760 de 6.500 altas sumiam no
         navegador (0 em Node). */
      const dataAlta = data('DataAlta')
        || ([junta('Convenio'), junta('CodigoUsuario'), junta('NumDocto')].join(' ')
            .match(/\d{2}\/\d{2}\/\d{4}/) || [''])[0];

      /* Atendimento vem da coluna própria; se veio colado ao nome, é resgatado de lá e
         removido do nome para não sujar a identificação do paciente. */
      const nomeBruto = junta('Paciente');
      let atendToken = (junta('Atendimento').match(/\d{1,3}\.\d{3}/) || [''])[0];
      if (!atendToken) atendToken = (nomeBruto.match(/\b\d{1,3}\.\d{3}\b/) || [''])[0];
      const atendimento = atendToken.replace(/\./g, '');
      const nome = (atendToken ? nomeBruto.replace(atendToken, '') : nomeBruto).replace(/\s+/g, ' ').trim();
      linhasBrutas++;
      if (!atendimento) continue;
      /* Uma linha por atendimento: as demais são o mesmo paciente em outro setor, com a
         MESMA entrada/alta (são datas do hospital, não do setor). A primeira ocorrência
         manda; movimento por setor com datas vem do relatório de transferências. */
      if (porAtendimento.has(atendimento)) continue;
      porAtendimento.set(atendimento, {
        Setor: setorEm(yA),
        Atendimento: atendimento,
        Prontuario: (junta('Prontuario').match(/[\d.]+/) || [''])[0].replace(/\./g, ''),
        Nome: nome,
        DataNasc: data('DataNasc'),
        DataEntrada: data('DataEntrada'),
        DataAlta: dataAlta
      });
    }
    if (trocas.length) setorEntrePaginas = trocas[trocas.length - 1].setor;
  }
  return { internacoes: [...porAtendimento.values()], linhasBrutas, paginasSemAncora,
    setores: [...new Set([...porAtendimento.values()].map(r => r.Setor))].filter(Boolean) };
}

/* Do formato do censo para as colunas do banco de internações. */
function internacaoDoPDF(r) {
  return {
    Prontuario: String(r.Prontuario || '').trim(),
    NomePaciente: r.Nome || '',
    DataNascimento: normalizarData(r.DataNasc) || '',
    Atendimento: String(r.Atendimento || '').trim(),
    DataInternacao: normalizarData(r.DataEntrada) || '',
    DataAlta: normalizarData(r.DataAlta) || '',
    SetorAtual: r.Setor || ''
  };
}

/* ---- PDF "Relação Atendimentos – Passagem de Setor" (transferências) -------------------
   Cada paciente (atendimento à esquerda, x<45; nome ao lado) traz uma ou mais linhas de
   setor NUMERADAS (a seq em x~50), com o setor, a ENTRADA e a SAÍDA do setor datadas
   (data+hora). É a única fonte de pacientes-dia POR SETOR de verdade — o censo agregado só
   sabe o setor de entrada. Recorte por faixa de x, como nos outros relatórios do Tasy.

   As inconsistências de horário do sistema de origem (setor 2 entrando antes de o setor 1
   sair, ~10% dos elos) são PRESERVADAS: são dado da casa, não erro de leitura — e nenhuma
   linha é perdida (todo atendimento mantém a seq 1). */
function textoNaFaixa(itens, x0, x1) {
  return itens.filter(i => i.x >= x0 && i.x < x1).sort((a, b) => a.x - b.x)
    .map(i => i.str).join(' ').replace(/\s+/g, ' ').trim();
}

/* Data (+ hora, se houver) de uma faixa, por regex sobre o texto — não por itens separados:
   o pdftotext entrega "31/01/2026" e "00:02:36" em itens distintos, mas o pdf.js os funde
   num "31/01/2026 00:02:36" só. Casar o token exato falhava no navegador. */
function dataHoraNaFaixa(itens, x0, x1) {
  const m = textoNaFaixa(itens, x0, x1).match(/(\d{2}\/\d{2}\/\d{4})(?:\s+(\d{2}:\d{2}:\d{2}))?/);
  return m ? (m[1] + (m[2] ? ' ' + m[2] : '')) : '';
}

function analisarPDFTransferencias(paginas) {
  const passagens = [];
  let paciente = null;   /* persiste entre páginas: linhas de setor no topo da página
                            seguinte pertencem ao paciente que vinha da página anterior */
  for (const pagina of (paginas || [])) {
    for (const g of pagina) {
      const itens = g.itens || [];
      if (!itens.length) continue;
      const p = itens[0];
      const primeiro = String(p.str).trim();
      const ehPaciente = p.x < 45 && /^\d{5,7}$/.test(primeiro);
      const ehSetor = p.x >= 45 && p.x < 70 && /^\d{1,2}$/.test(primeiro)
        && itens.some(i => i.x >= 240 && i.x < 355)
        && /\d{2}\/\d{2}\/\d{4}/.test(textoNaFaixa(itens, 355, 600));
      if (ehPaciente) {
        paciente = { atendimento: primeiro, nome: textoNaFaixa(itens, 90, 240) };
      } else if (ehSetor && paciente) {
        passagens.push({
          Atendimento: paciente.atendimento,
          Setor: textoNaFaixa(itens, 240, 355),
          EntradaSetor: dataHoraNaFaixa(itens, 355, 475),
          SaidaSetor: dataHoraNaFaixa(itens, 475, 600)
        });
      }
    }
  }
  return { passagens, atendimentos: new Set(passagens.map(p => p.Atendimento)).size,
    setores: [...new Set(passagens.map(p => p.Setor))].filter(Boolean) };
}

/* "DD/MM/AAAA HH:MM:SS" → "AAAA-MM-DD HH:MM:SS" (mantém a hora, que o intervalo por setor
   precisa). Sem hora, devolve só a data ISO. */
function dataHoraISO(valor) {
  const s = String(valor == null ? '' : valor).trim();
  const data = normalizarData(s.slice(0, 10));
  if (!data) return '';
  const hora = (s.match(/\b\d{2}:\d{2}:\d{2}\b/) || [''])[0];
  return hora ? data + ' ' + hora : data;
}

function passagemDoPDF(p) {
  return {
    Atendimento: String(p.Atendimento || '').trim(),
    Setor: p.Setor || '',
    EntradaSetor: dataHoraISO(p.EntradaSetor),
    SaidaSetor: dataHoraISO(p.SaidaSetor)
  };
}

const MESES_PT = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/* As planilhas antigas vieram de um Excel em inglês e gravaram "1/Dec". */
const MESES_EN = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/* Mês (1-12) escondido no nome da aba: "Janeiro", "janeiro ", "Maio_2021_", "Março 2022".
   Aba que não nomeia mês (Plan1, Plan4...) devolve 0 e é simplesmente ignorada. */
function mesDoNome(nome) {
  const t = rotuloSimples(nome);
  for (let i = 0; i < 12; i++) if (new RegExp('\\b' + MESES_PT[i] + '\\b').test(t)) return i + 1;
  return 0;
}

/* Estrato de peso/idade da UTI neonatal. Devolve '' quando o rótulo não é estrato (aí ele
   faz parte do NOME do dispositivo) e 'TOTAL' para a coluna de soma, que é descartada. */
function estratoCanonico(rotulo) {
  const bruto = String(rotulo == null ? '' : rotulo);
  const t = rotuloSimples(bruto);
  if (!t) return '';
  /* "RN's" é o rótulo do grupo da SOMA; "RN" sozinho é a contagem de recém-nascidos
     daquele estrato, ou seja, o pacientes-dia. Um s de diferença. */
  if (/^rn s$/.test(t) || /\btotal\b/.test(t)) return 'TOTAL';
  if (/pediatric/.test(t)) return 'Pediátricos';
  if (!/paciente|peso/.test(t)) return '';
  /* Os limites saem dos NÚMEROS do rótulo, não de uma lista fixa: a planilha escreve
     "750 a 999g" num ano e "750 a 1000" noutro, e uma lista fixa perderia a faixa em
     silêncio — que foi exatamente o que aconteceu na primeira leitura. */
  const nums = (t.match(/\d+/g) || []).map(Number).filter(n => n >= 100);
  if (!nums.length) return '';
  if (nums.length >= 2) return nums[0] + '–' + nums[1] + 'g';
  if (/maior|acima|>/.test(bruto)) return '>' + nums[0] + 'g';
  return '≤' + nums[0] + 'g';
}

/* Nome canônico do dispositivo a partir do caminho da coluna (grupo + item). A ordem das
   regras importa: "Central/Femural" é um CVC femoral, mas "Cateter de Hemodiálise/Femural
   D" é outro dispositivo — se a regra do femoral viesse antes, os dois virariam a mesma
   coisa e a taxa de infecção de cateter de hemodiálise sumiria dentro da de CVC. */
function dispositivoCanonico(rotulos) {
  const t = rotuloSimples((rotulos || []).filter(Boolean).join(' '));
  if (!t || /^(dia|data)$/.test(t)) return '';
  if (/hemodialis/.test(t)) {
    const sitio = /femural|femoral/.test(t) ? 'femoral' : /jugular/.test(t) ? 'jugular'
      : /subclavi/.test(t) ? 'subclávia' : '';
    const lado = /\bd$|\bdireit/.test(t) ? ' D' : /\be$|\besquerd/.test(t) ? ' E' : '';
    return 'Hemodiálise' + (sitio ? ' ' + sitio + lado : '');
  }
  if (/\bpicc\b/.test(t)) return 'PICC';
  if ((/femural|femoral/.test(t)) && /central|cvc/.test(t)) return 'CVC femoral';
  if (/\bcvc\b|cateter central|acesso central/.test(t)) return 'CVC';
  if (/\bvm\b|ventila|\btot\b/.test(t)) return 'VM';
  if (/\bsvd\b|sonda vesical|vesical de demora/.test(t)) return 'SVD';
  if (/paciente dia|pacientes dia/.test(t) || /^rn$/.test(t)) return 'Pacientes-dia';
  return '';
}

/* Caminho de cada coluna. Só as linhas de cima são preenchidas para a direita (célula
   mesclada aparece apenas na primeira coluna do intervalo); a linha de baixo NÃO, porque
   ali cada coluna tem o seu próprio rótulo — arrastar "Femural" para a direita colaria o
   rótulo do cateter na coluna da ventilação mecânica. */
function caminhosDasColunas(linhasCabecalho, largura) {
  const niveis = linhasCabecalho.map((linha, i) => {
    const ultima = i === linhasCabecalho.length - 1;
    const saida = [];
    let carregado = '';
    for (let c = 0; c < largura; c++) {
      const valor = String((linha || [])[c] == null ? '' : linha[c]).trim();
      if (valor) carregado = valor;
      saida.push(valor || (ultima ? '' : carregado));
    }
    return saida;
  });
  const caminhos = [];
  for (let c = 0; c < largura; c++) {
    const vistos = [];
    for (const nivel of niveis) if (nivel[c] && !vistos.includes(nivel[c])) vistos.push(nivel[c]);
    caminhos.push(vistos);
  }
  return caminhos;
}

/* Dia do mês a partir do que está na célula, sabendo QUE MÊS a aba é. As duas planilhas
   da casa usam convenções opostas — a da UTI grava 28/02/25 e a da neonatal 2/28/25 — e
   em janeiro ("1/1/25") as duas são idênticas. Em vez de configurar o formato e torcer,
   deixamos o mês da aba desempatar: a leitura que bate com ele é a certa. Data que não
   bate com o mês nenhum é devolvida como 0 e a linha é descartada com aviso. */
function diaDaLinha(valor, mes, ano) {
  if (valor instanceof Date && !isNaN(valor)) {
    return valor.getUTCMonth() + 1 === mes ? valor.getUTCDate() : 0;
  }
  if (typeof valor === 'number' && valor > 700 && valor < 80000) {
    const d = XLSX.SSF.parse_date_code(valor);
    return d && d.m === mes ? d.d : 0;
  }
  const s = String(valor == null ? '' : valor).trim();
  /* Terceiro formato da casa: "1/Jan", "12/Fev" — dia e mês POR EXTENSO abreviado. */
  const porNome = /^(\d{1,2})\s*[\/. -]\s*([a-zA-Zçãáéíóêô]{3,})/.exec(s);
  if (porNome) {
    const t = rotuloSimples(porNome[2]);
    const tres = t.slice(0, 3);
    let achado = MESES_PT.findIndex(nome => nome.slice(0, 3) === tres);
    if (achado < 0) achado = MESES_EN.indexOf(tres);
    const dia = Number(porNome[1]);
    return (achado + 1 === mes && dia >= 1 && dia <= 31) ? dia : 0;
  }
  const m = /^(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?/.exec(s);
  if (!m) return 0;
  const a = Number(m[1]), b = Number(m[2]);
  const diasNoMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  if (a === mes && b >= 1 && b <= diasNoMes) return b;   /* mês/dia (planilha neonatal) */
  if (b === mes && a >= 1 && a <= diasNoMes) return a;   /* dia/mês (planilha da UTI) */
  return 0;
}

/* Lê a planilha inteira (todas as abas do ano). `abas` é { nomeDaAba: matriz de linhas },
   como sai de lerBruto com todasAsAbas. Devolve as linhas do formato longo, a conferência
   contra a linha TOTAL que a própria planilha calcula, e os problemas encontrados. */
function lerDispositivosDia(abas, opcoes) {
  const op = opcoes || {};
  const setor = String(op.setor || '').trim();
  const anoArquivo = Number(String(op.ano || '').slice(0, 4)) || 0;
  const linhas = [], problemas = [], conferencia = [], cobertura = [], abasIgnoradas = [];

  for (const nomeAba of Object.keys(abas || {})) {
    const mes = mesDoNome(nomeAba);
    const matriz = abas[nomeAba] || [];
    if (!mes) { abasIgnoradas.push(nomeAba); continue; }
    /* Ano: o da aba ("Janeiro 2022") manda; senão o do nome do arquivo. */
    const doNome = /(20\d{2})/.exec(nomeAba);
    const ano = doNome ? Number(doNome[1]) : anoArquivo;
    if (!ano) { problemas.push(`${nomeAba}: não deu para saber o ano`); continue; }

    /* O cabeçalho não fica sempre na mesma altura (linha 1 em 2018, 4 em 2022, 3 em 2025):
       procuramos a linha que tem a palavra "Dia". */
    const iDia = matriz.findIndex(l => (l || []).some(c => /^dias?$/.test(rotuloSimples(c))));
    if (iDia < 0) { problemas.push(`${nomeAba}: não achei a coluna "Dia"`); continue; }
    const colDia = (matriz[iDia] || []).findIndex(c => /^dias?$/.test(rotuloSimples(c)));

    /* Depois da linha do "Dia" ainda pode vir uma linha de subcabeçalho (é o caso da UTI,
       onde "Dia" está na linha do grupo). Sabemos qual é porque a linha de dados começa
       com uma data — e a de cabeçalho, não. */
    let iPrimeira = iDia + 1;
    for (let n = 0; n < 2 && iPrimeira < matriz.length; n++) {
      const celula = String((matriz[iPrimeira] || [])[colDia] == null ? '' : (matriz[iPrimeira] || [])[colDia]).trim();
      /* Linha de subcabeçalho (ou espaçadora) tem a coluna do dia SEM nenhum algarismo.
         Parar por aí é essencial: varrer até achar uma data faria as linhas de um mês com
         a data errada serem engolidas como cabeçalho, e o mês inteiro sumiria calado. */
      if (celula && (/\d/.test(celula) || MARCA_DE_TOTAL.test(normalizarTexto(celula)))) break;
      iPrimeira++;
    }
    if (iPrimeira >= matriz.length) { problemas.push(`${nomeAba}: nenhuma linha de dados`); continue; }

    const largura = Math.max(...matriz.slice(0, iPrimeira + 3).map(l => (l || []).length), 0);
    /* Fora as linhas de TÍTULO antes do cabeçalho ("Controle de Utilização... FM-CCIH-26").
       Elas têm uma célula só, mas essa célula é arrastada para a direita junto com as
       mescladas de verdade e cola o título inteiro no nome de cada dispositivo — foi assim
       que os pacientes-dia de quatro dos seis estratos sumiram na primeira leitura. Linha
       de agrupamento real tem duas ou mais células preenchidas; a de baixo entra sempre. */
    const cabecalho = matriz.slice(0, iPrimeira).filter((l, i, todas) =>
      i === todas.length - 1 || (l || []).filter(c => String(c == null ? '' : c).trim()).length >= 2);
    const caminhos = caminhosDasColunas(cabecalho, largura);

    /* Que coluna é o quê. Coluna sem dispositivo reconhecido é ignorada em silêncio: a
       planilha tem colunas de anotação e de soma que não são denominador de nada. */
    const colunas = [];
    for (let c = 0; c < largura; c++) {
      if (c === colDia) continue;
      const estratos = caminhos[c].map(estratoCanonico);
      if (estratos.includes('TOTAL')) continue;
      const estrato = estratos.find(e => e && e !== 'TOTAL') || '';
      const restantes = caminhos[c].filter(r => !estratoCanonico(r));
      const dispositivo = dispositivoCanonico(restantes);
      if (dispositivo) colunas.push({ c, estrato, dispositivo });
    }
    if (!colunas.length) { problemas.push(`${nomeAba}: nenhuma coluna de dispositivo reconhecida`); continue; }

    const somaNossa = new Map(), competencia = `${ano}-${String(mes).padStart(2, '0')}`;
    const diasNoMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    let totalDaPlanilha = null, diasLidos = 0, diasMedidos = 0;
    for (let i = iPrimeira; i < matriz.length; i++) {
      const linha = matriz[i] || [];
      const bruto = linha[colDia];
      if (bruto == null || String(bruto).trim() === '') continue;
      /* A linha TOTAL da própria planilha é a nossa conferência, não um dia. */
      if (MARCA_DE_TOTAL.test(normalizarTexto(bruto))) { totalDaPlanilha = linha; continue; }
      const dia = diaDaLinha(bruto, mes, ano);
      if (!dia) { problemas.push(`${nomeAba}: data fora do mês, linha ignorada ("${String(bruto).trim()}")`); continue; }
      const data = `${competencia}-${String(dia).padStart(2, '0')}`;
      diasLidos++;
      /* Dia com a linha inteira em branco NÃO é dia de zero dispositivo: é dia que
         ninguém contou. A contagem é feita passando de leito em leito, e em fim de semana
         ou feriado às vezes não é feita. Tratar branco como zero encolheria o denominador
         e inflaria a taxa de infecção por 1.000 dias de dispositivo — o erro apareceria
         como piora do indicador, que é o pior jeito de errar. */
      const medido = colunas.some(col => String(linha[col.c] == null ? '' : linha[col.c]).trim() !== '');
      if (!medido) continue;
      diasMedidos++;
      for (const col of colunas) {
        const n = Number(String(linha[col.c] == null ? '' : linha[col.c]).replace(',', '.').trim());
        if (!isFinite(n) || n < 0) continue;
        /* Somado por COLUNA, não pelo nome: dois estratos com o mesmo dispositivo
           teriam a mesma chave e as contagens se fundiriam, escondendo divergência. */
        somaNossa.set(col.c, (somaNossa.get(col.c) || 0) + n);
        if (n === 0) continue;   /* zero é ausência de dispositivo: não vira linha */
        linhas.push({ Data: data, Competencia: competencia, Setor: setor,
          Estrato: col.estrato, Dispositivo: col.dispositivo, Contagem: n });
      }
    }

    /* Aba montada, colunas reconhecidas e nenhum dia lido: ou a grade diária está em
       branco (só o total foi digitado), ou as datas estão num formato que não sabemos ler.
       Nos dois casos é preciso DIZER — a primeira versão devolvia zero calado, e dois anos
       inteiros de neonatal teriam entrado no banco como se não existissem. */
    if (!diasMedidos) problemas.push(`${nomeAba}: cabeçalho reconhecido, mas nenhum dia com dado`
      + (totalDaPlanilha ? ' (a planilha só tem a linha de total preenchida)' : ''));

    /* Quantos dias do mês foram efetivamente contados. Vai junto com o dado porque o
       denominador só é interpretável com isso ao lado: 22 dias medidos num mês de 31 não
       é "o mês", e o relatório precisa poder dizer isso em vez de fingir cobertura total. */
    cobertura.push({ competencia, setor, diasNoMes, diasMedidos,
      completo: diasMedidos >= diasNoMes });

    /* Prova dos nove: nossa soma do mês contra o TOTAL que a planilha já trazia. */
    for (const col of colunas) {
      const nosso = somaNossa.get(col.c) || 0;
      const dela = totalDaPlanilha
        ? Number(String(totalDaPlanilha[col.c] == null ? '' : totalDaPlanilha[col.c]).replace(',', '.').trim())
        : NaN;
      conferencia.push({ competencia, estrato: col.estrato, dispositivo: col.dispositivo,
        nosso, planilha: isFinite(dela) ? dela : null,
        confere: isFinite(dela) ? Math.abs(dela - nosso) < 0.5 : null });
    }
  }
  return { linhas, conferencia, cobertura, problemas, abasIgnoradas };
}

/* ---- Censo diário de invasividade (NISS/Tasy) ----------------------------------------
   Relatório "Censo diário de Invasividade - NISS": texto tabulado paginado, blocos por
   setor ("Setor" numa linha, o nome na seguinte), cabeçalho Referência | Pacientes |
   Admitidos | Respiradores | CVC | SVD repetido a cada página, uma linha por DIA com as
   contagens do dia. As datas vêm como texto dd/mm/aaaa — a matriz PRECISA ser lida com
   raw:true, senão o Excel converte parte delas como mês/dia americano e troca as datas.
   Devolve o mesmo formato longo de lerDispositivosDia (denominadores.dispositivos_dia). */
const MEDIDAS_NISS = [
  'Pacientes-dia',            /* Pacientes: vira cobertura e pacientes-dia diário */
  '',                         /* Admitidos: não é denominador de dispositivo */
  'Ventilação mecânica',      /* Respiradores */
  'Cateter venoso central',   /* CVC */
  'Sonda vesical de demora'   /* SVD */
];
function lerCensoNISS(matriz) {
  const linhas = [], problemas = [];
  const diasPorChave = new Map();          /* setor|competência → Set de dias */
  let setor = '', esperandoSetor = false, reconhecido = false;
  for (const bruta of (matriz || [])) {
    const celulas = (bruta || []).map(c => String(c == null ? '' : c).trim()).filter(Boolean);
    if (!celulas.length) continue;
    const texto = normalizarTexto(celulas.join(' '));
    if (texto.includes('censodiariodeinvasividade')) { reconhecido = true; continue; }
    if (normalizarTexto(celulas[0]) === 'setor' && celulas.length === 1) { esperandoSetor = true; continue; }
    if (normalizarTexto(celulas[0]).startsWith('referencia')) { esperandoSetor = false; continue; }
    if (/^de:|^ate:|impressoem|pagina/.test(texto)) continue;
    const m = celulas[0].match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m) {
      /* Data em NÚMERO é sintoma de leitura sem raw:true — o parser do Excel pode ter
         trocado dia e mês; melhor recusar do que gravar data errada. */
      if (reconhecido && /^\d{5}$/.test(celulas[0])) {
        problemas.push('data convertida em número pelo Excel (' + celulas[0] + ') — ler o arquivo cru (raw)');
        continue;
      }
      if (esperandoSetor) { setor = celulas.join(' '); esperandoSetor = false; }
      continue;
    }
    const dia = Number(m[1]), mes = Number(m[2]), ano = Number(m[3]);
    const diasNoMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    if (mes < 1 || mes > 12 || dia < 1 || dia > diasNoMes) {
      problemas.push('data inválida: ' + celulas[0]);
      continue;
    }
    if (!setor) { problemas.push('contagem antes do nome do setor: ' + celulas.join(' | ')); continue; }
    if (celulas.length < 1 + MEDIDAS_NISS.length) {
      problemas.push('linha com menos colunas que o esperado: ' + celulas.join(' | '));
      continue;
    }
    const data = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    const competencia = data.slice(0, 7);
    const chave = setor + '|' + competencia;
    if (!diasPorChave.has(chave)) diasPorChave.set(chave, { setor, competencia, diasNoMes, dias: new Set() });
    diasPorChave.get(chave).dias.add(dia);
    MEDIDAS_NISS.forEach((dispositivo, i) => {
      if (!dispositivo) return;
      const n = Number(String(celulas[1 + i]).replace(',', '.'));
      if (!isFinite(n) || n <= 0) return;   /* zero é ausência: não vira linha (cobertura fica) */
      linhas.push({ Data: data, Competencia: competencia, Setor: setor, Estrato: '',
        Dispositivo: dispositivo, Contagem: n });
    });
  }
  const cobertura = [...diasPorChave.values()].map(c => ({
    competencia: c.competencia, setor: c.setor, diasNoMes: c.diasNoMes,
    diasMedidos: c.dias.size, completo: c.dias.size >= c.diasNoMes }));
  cobertura.sort((a, b) => (a.setor + a.competencia).localeCompare(b.setor + b.competencia));
  if (reconhecido && !linhas.length) problemas.push('relatório reconhecido, mas nenhum dia com contagem lido');
  return { reconhecido, linhas, problemas, cobertura, conferencia: [] };
}

/* ---- IMAS: Ficha de ocorrência por classificação (relatório 2485 do Tasy) ------------
   Lista oficial das IRAS classificadas: uma linha por ocorrência, com atendimento+setor
   numa célula só ("1406317 - CTI - Dr. Fulano"), data/hora, prontuário, paciente, a
   classificação do evento (Confirmada/…), a topografia ampla (Pulmonar, Sítio Cirúrgico…),
   a classificação específica da topografia (PAV, ISC-S/P/OC…) e, nas ISC, o procedimento.
   É texto tabulado paginado, com título no topo e rodapé "Impresso em". Devolve casos já
   prontos para registrarCasoIras — a topografia específica vira o vocabulário canônico e o
   grupoTopografia continua reconhecendo (PAV→respiratoria, ISC→isc). */
function statusDaClassificacaoImas(classif) {
  const c = normalizarTexto(classif);
  if (!c) return 'confirmado';
  if (c.includes('descart')) return null;              /* descartada não entra */
  if (c.includes('confirm')) return 'confirmado';
  return 'em investigação';                            /* suspeita/notificada → fila de confirmação */
}
function topografiaCanonicaImas(especifica, grupo) {
  const e = normalizarTexto(especifica), g = normalizarTexto(grupo);
  const t = e || g;
  if (!t) return '';
  if (t.startsWith('pav') || (t.includes('pneumonia') && t.includes('ventila'))) return 'Pneumonia associada à ventilação mecânica (PAV)';
  if (t.includes('traqueobronqui')) return 'Traqueobronquite';
  if (t.includes('pneumonia') || t === 'pulmonar') return 'Pneumonia não associada à VM';
  if (t.startsWith('isc') || t.includes('sitiocirurgic')) {
    if (t.includes('superficial')) return 'ISC incisional superficial';
    if (t.includes('profund')) return 'ISC incisional profunda';
    if (t.includes('orgao') || t.includes('cavidade') || /\boc\b/.test(especifica.toLowerCase())) return 'ISC de órgão/espaço';
    return especifica || grupo;
  }
  if (t.includes('urinari') || t === 'itu' || t.includes('tratourinario')) return t.includes('cateter') || t.includes('sonda') ? 'ITU associada a cateter vesical' : 'ITU não associada a cateter';
  if (t.includes('corrente') || t.includes('bacteremia') || t.startsWith('ipcs')) return t.includes('clinic') ? 'IPCS clínica' : 'IPCS com confirmação laboratorial';
  return especifica || grupo;
}
function lerImasOcorrencias(matriz) {
  const linhas = (matriz || []);
  let reconhecido = false, col = null;
  const valor = (l, j) => j == null ? '' : String(l[j] == null ? '' : l[j]).trim();
  const dataDe = v => { const m = String(v).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
  const saida = [], problemas = [];
  let ignoradasDescartadas = 0;
  /* O mesmo episódio vem numa linha POR PROCEDIMENTO da cirurgia (no 2485 de 11/12/2026, uma
     ISC com 6 linhas): vira UMA ocorrência, com os procedimentos juntos. */
  const porEpisodio = new Map();
  for (const bruta of linhas) {
    const l = (bruta || []);
    const cels = l.map(c => String(c == null ? '' : c));
    const junto = normalizarTexto(cels.join(' '));
    if (!junto) continue;
    if (junto.includes('ficha') && junto.includes('ocorr') && junto.includes('classific')) { reconhecido = true; continue; }
    /* Cabeçalho: tem a célula combinada atend/setor e a data da infecção. Ele se repete a cada
       PÁGINA e as colunas mudam de posição de uma página para outra (11/12/2026: a 2ª página
       vinha uma coluna à direita e era lida em branco) — as posições valem até o próximo. */
    const norm = cels.map(c => normalizarTexto(c));
    const achar = (teste) => { const j = norm.findIndex(teste); return j < 0 ? null : j; };
    const iAtendSetor = achar(n => n.includes('atend') && n.includes('setor'));
    const iDataInf = achar(n => n.startsWith('dtinfec') || n.includes('dtinfeccao') || n.includes('datainfec'));
    if (iAtendSetor != null && iDataInf != null) {
      col = {
        atendSetor: iAtendSetor,
        dataInf: iDataInf,
        pront: achar(n => n === 'pront' || n.startsWith('pront')),
        paciente: achar(n => n === 'paciente'),
        classif: achar(n => n.includes('classifevento')),
        topoEspecifica: achar(n => n.includes('classificacaotopografia')),
        topoGrupo: achar(n => n === 'topografia'),
        procedimento: achar(n => n.includes('proced'))
      };
      continue;
    }
    if (!col || junto.startsWith('impressoem') || junto.includes('pagina') || /^total/.test(junto)) continue;
    const comb = valor(l, col.atendSetor);
    if (!comb) continue;
    const mComb = comb.match(/^\s*(\d+)\s*-\s*(.+?)\s*$/);
    const atendimento = mComb ? mComb[1] : '';
    const setor = mComb ? mComb[2] : comb;
    const prontuario = valor(l, col.pront);
    const dataInf = dataDe(valor(l, col.dataInf));
    const especifica = valor(l, col.topoEspecifica);
    const grupo = valor(l, col.topoGrupo);
    if (!especifica && !grupo) continue;                /* linha de grupo (setor)/continuação/ruído */
    const status = statusDaClassificacaoImas(valor(l, col.classif));
    if (status === null) { ignoradasDescartadas++; continue; }
    if (!prontuario && !atendimento) { problemas.push('ocorrência sem prontuário nem atendimento: ' + comb); continue; }
    const topografia = topografiaCanonicaImas(especifica, grupo);
    const procedimento = valor(l, col.procedimento);
    const chave = [atendimento, prontuario, dataInf, normalizarTexto(topografia)].join('|');
    const ja = porEpisodio.get(chave);
    if (ja) {
      if (procedimento && !ja.Procedimentos.some(x => normalizarTexto(x) === normalizarTexto(procedimento))) {
        ja.Procedimentos.push(procedimento);
        ja.Procedimento = ja.Procedimentos.join(' + ');
      }
      continue;
    }
    const ocorrencia = {
      Atendimento: atendimento,
      Prontuario: prontuario,
      NomePaciente: valor(l, col.paciente),
      DataInfeccao: dataInf,
      Setor: setor,
      Topografia: topografia,
      TopografiaIMAS: especifica || grupo,
      Procedimento: procedimento,
      Procedimentos: procedimento ? [procedimento] : [],
      Classificacao: valor(l, col.classif),
      StatusInvestigacao: status
    };
    porEpisodio.set(chave, ocorrencia);
    saida.push(ocorrencia);
  }
  if (!reconhecido || !col) return { reconhecido: false, linhas: [], problemas: [] };
  return { reconhecido: true, linhas: saida, problemas, ignoradasDescartadas };
}


/* ---- Registro de Infecção Hospitalar (relatório 1186 do Tasy, CCIH) -----------------
   "C.C.I.H - Registro de Infecção Hospitalar": é a lista do que a CCIH DIGITOU no Tasy (o 2485
   do IMAS traz só as ocorrências classificadas, com topografia, e sem o número da ficha). Texto tabulado paginado em que o cabeçalho se repete antes de CADA linha:
   Atendimento, Nome, Ficha, Dt infeccao (data do REGISTRO), Dt origem infeccao (data clínica,
   quando preenchida), Setor origem, Caso infeccao, Sepse. Não traz topografia. A Ficha é a chave
   da linha no Tasy (vai para ID_Tasy). Linhas de "Paciente Teste" (registro de teste da TI)
   ficam de fora. */
function lerRegistroInfeccaoHospitalar(matriz) {
  const linhas = (matriz || []);
  let reconhecido = false, col = null;
  const saida = [], problemas = [];
  const dataDe = v => { const m = String(v).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
  for (const bruta of linhas) {
    const cels = (bruta || []).map(c => String(c == null ? '' : c).trim());
    const junto = normalizarTexto(cels.join(' '));
    if (!junto) continue;
    if (junto.includes('registrodeinfeccaohospitalar')) { reconhecido = true; continue; }
    const norm = cels.map(c => normalizarTexto(c));
    const iAt = norm.indexOf('atendimento');
    if (iAt >= 0 && norm.includes('ficha')) {
      const achar = t => { const j = norm.findIndex(t); return j < 0 ? null : j; };
      col = { at: iAt, nome: achar(n => n === 'nome' || n === 'paciente'), ficha: achar(n => n === 'ficha'),
        dtInf: achar(n => n.startsWith('dtinfec')), dtOrig: achar(n => n.startsWith('dtorigem')),
        setor: achar(n => n.startsWith('setororigem') || n === 'setor'), caso: achar(n => n.startsWith('casoinfec')), sepse: achar(n => n === 'sepse') };
      continue;
    }
    if (!col || /^de:|^ate:|impressoem|pagina|^total/.test(junto) || junto.includes('comissaodecontrole') || junto.includes('tipodedata') || junto === 'filtros') continue;
    const at = (cels[col.at] || '').replace(/\D/g, '');
    if (!/^\d{5,}$/.test(at)) continue;
    const v = j => j == null ? '' : (cels[j] || '');
    const nome = v(col.nome);
    if (/paciente\s*teste/i.test(nome)) continue;
    const dtInf = dataDe(v(col.dtInf)), dtOrig = dataDe(v(col.dtOrig));
    if (!dtInf && !dtOrig) { problemas.push('registro sem data: atendimento ' + at); continue; }
    saida.push({ Atendimento: at, NomePaciente: nome, Ficha: v(col.ficha).replace(/\D/g, ''),
      DataInfeccao: dtOrig || dtInf, DataRegistro: dtInf, Setor: v(col.setor), Caso: v(col.caso), Sepse: v(col.sepse) });
  }
  if (!reconhecido || !col) return { reconhecido: false, linhas: [], problemas: [] };
  return { reconhecido: true, linhas: saida, problemas };
}

/* ---- Consumo de antimicrobianos da farmácia (relatórios 2381 e 2380 do Tasy) ----------
   2381 = dispensação por mês × centro de custo/setor × apresentação (desde 2023); 2380 = o mesmo
   por atendimento/documento. Colunas: Dt mesano referencia, Ds setor consumo (2381) ou Ds setor
   atendimento (2380), Ds medicamento, Ds material, Qt concentracao total, Cd unid med conc total,
   Qt movimento (UNIDADES dispensadas), Vl movimento. Agrega por competência × setor × apresentação
   — é a base do DDD por dispensação (o DOT das prescrições fica inflado por cursos sem fim). */
function lerConsumoFarmacia(matriz) {
  const linhas = (matriz || []);
  let cab = -1, col = null, fonte = '';
  for (let i = 0; i < linhas.length && i < 30; i++) {
    const norm = (linhas[i] || []).map(c => normalizarTexto(String(c == null ? '' : c)));
    const achar = t => { const j = norm.findIndex(t); return j < 0 ? null : j; };
    const iMes = achar(n => n.startsWith('dtmesano')), iQt = achar(n => n === 'qtmovimento'), iMed = achar(n => n === 'dsmedicamento');
    if (iMes != null && iQt != null && iMed != null) {
      cab = i;
      const iSetor = achar(n => n === 'dssetorconsumo'), iSetorAtd = achar(n => n === 'dssetoratendimento');
      fonte = iSetor != null ? '2381' : '2380';
      col = { mes: iMes, qt: iQt, med: iMed, setor: iSetor != null ? iSetor : iSetorAtd, material: achar(n => n === 'dsmaterial'),
        conc: achar(n => n.startsWith('qtconcentracao')), unid: achar(n => n.startsWith('cdunidmedconc')), valor: achar(n => n === 'vlmovimento') };
      break;
    }
  }
  if (cab < 0) return { reconhecido: false, linhas: [], problemas: [] };
  const num = v => { const t = String(v == null ? '' : v).trim().replace(/\s/g, ''); if (!t) return 0; const n = Number(/,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
  const competencia = v => {
    const m = String(v).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}`;
    const iso = String(v).match(/^(\d{4})-(\d{2})/); if (iso) return iso[1] + '-' + iso[2];
    if (v instanceof Date) return v.toISOString().slice(0, 7);
    /* leitura crua do .xls: data como número serial do Excel */
    if (typeof v === 'number' && v > 30000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + v * 864e5).toISOString().slice(0, 7);
    return '';
  };
  const grupos = new Map(), problemas = [];
  let lidas = 0;
  for (const bruta of linhas.slice(cab + 1)) {
    const l = bruta || [];
    const v = j => j == null ? '' : String(l[j] == null ? '' : l[j]).trim();
    const comp = competencia(l[col.mes]);
    const med = v(col.med);
    if (!comp || !med) continue;
    lidas++;
    const setor = v(col.setor), material = v(col.material) || med;
    const k = comp + '|' + normalizarTexto(setor) + '|' + normalizarTexto(material);
    let g = grupos.get(k);
    if (!g) { g = { Competencia: comp, Setor: setor, Antibiotico: med, Apresentacao: material, ConcentracaoPorUnidade: num(v(col.conc)), UnidadeConcentracao: v(col.unid), Quantidade: 0, Valor: 0, Fonte: fonte }; grupos.set(k, g); }
    g.Quantidade += num(v(col.qt)); g.Valor += num(v(col.valor));
  }
  const saida = [...grupos.values()].filter(g => g.Quantidade !== 0).map(g => ({ ...g, Quantidade: Math.round(g.Quantidade * 1000) / 1000, Valor: Math.round(g.Valor * 100) / 100 }));
  const deFora = saida.filter(g => categoriaDoSetor(g.Setor) === 'outro-estabelecimento').length;
  return { reconhecido: true, linhas: saida.filter(g => categoriaDoSetor(g.Setor) !== 'outro-estabelecimento'), problemas, lidas, fonte, deFora };
}

/* ---- Movimentação de pacientes / transferências (relatório 2536 do Tasy) -------------
   "HNSC - Movimentação de pacientes": texto tabulado paginado, AGRUPADO POR UNIDADE — uma
   linha com o nome da unidade (setor) e, abaixo, uma linha por passagem: Paciente,
   Atendimento, Prontuário, Dt entrada unidade, Dt saída unidade, Básica, Tipo acomodação,
   Convênio. Diferente da foto 2396, ESTE traz atendimento + prontuário + nome juntos — é a
   ponte que resolve o gap de identidade. Devolve passagens para a aba passagem_setor. */
function lerMovimentacaoPacientes(matriz) {
  const linhas = (matriz || []);
  let reconhecido = false, cab = -1, col = null;
  for (let i = 0; i < linhas.length; i++) {
    const cels = (linhas[i] || []).map(c => String(c == null ? '' : c));
    const junto = normalizarTexto(cels.join(' '));
    if (junto.includes('movimentacaodepacientes')) reconhecido = true;
    const norm = cels.map(c => normalizarTexto(c));
    const achar = teste => { const j = norm.findIndex(teste); return j < 0 ? null : j; };
    const iAtend = achar(n => n === 'atendimento');
    const iEntrada = achar(n => n.includes('entradaunidade') || n.includes('dtentrada'));
    if (iAtend != null && iEntrada != null && norm.includes('paciente')) {
      cab = i;
      col = {
        paciente: achar(n => n === 'paciente'), atendimento: iAtend,
        prontuario: achar(n => n.startsWith('prontuario')), entrada: iEntrada,
        saida: achar(n => n.includes('saidaunidade') || n.includes('dtsaida')),
        acomodacao: achar(n => n.includes('acomodacao')), convenio: achar(n => n.includes('convenio')),
        /* "Básica" = unidade básica = o LEITO (07/12/2026: sem ele a aba UTI mostrava o leito velho da internação) */
        leito: achar(n => n === 'basica' || n === 'unidadebasica' || n === 'leito')
      };
      break;
    }
  }
  if (!reconhecido || cab < 0) return { reconhecido: false, linhas: [], problemas: [] };
  const val = (l, j) => j == null ? '' : String(l[j] == null ? '' : l[j]).trim();
  const dataHora = v => {
    const m = String(v).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{2}:\d{2}:\d{2}))?/);
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}${m[4] ? ' ' + m[4] : ''}` : '';
  };
  const saida = [], problemas = [];
  let setorAtual = '';
  for (const bruta of linhas.slice(cab + 1)) {
    const l = (bruta || []);
    const junto = normalizarTexto(l.map(c => String(c == null ? '' : c)).join(' '));
    if (!junto || junto.startsWith('impressoem') || junto.includes('pagina')
      || junto.includes('movimentacaodepacientes') || junto.includes('dtentradaunidade')) continue;
    const atend = val(l, col.atendimento).replace(/\D/g, '');
    if (!atend) {
      /* linha de grupo = nome da unidade (setor): a primeira célula não vazia. */
      const texto = l.map(c => String(c == null ? '' : c).trim()).find(Boolean);
      if (texto) setorAtual = texto;
      continue;
    }
    const entrada = dataHora(val(l, col.entrada));
    if (!entrada) { problemas.push('passagem sem data de entrada: ' + val(l, col.paciente) + ' / ' + atend); continue; }
    /* A coluna "Prontuário" do 2536 NÃO é o prontuário do 50023: é outro identificador do Tasy
       (provável código da pessoa física; 100% diferente nos 4.186 atendimentos comuns aos dois
       relatórios, 06/12/2026). Vai em CodigoPessoa; Prontuario fica vazio e a ligação com o
       paciente é pelo Atendimento. */
    saida.push({
      Atendimento: atend, Prontuario: '', CodigoPessoa: normalizarProntuario(val(l, col.prontuario)),
      NomePaciente: val(l, col.paciente), Setor: setorAtual,
      EntradaSetor: entrada, SaidaSetor: dataHora(val(l, col.saida)),
      TipoAcomodacao: val(l, col.acomodacao), Convenio: val(l, col.convenio), Leito: val(l, col.leito)
    });
  }
  return { reconhecido: true, linhas: saida, problemas };
}

/* Passagem que conta PACIENTES-DIA: "Setor sem acomodação" = sem leito (apoio, ambulatório,
   triagem, exames) e NÃO conta; qualquer leito (Enfermaria, UTI, Apartamento, Isolamento,
   Berçário, Suíte…) é internação e conta. */
function ehAcomodacaoInternacao(tipo) {
  const t = normalizarTexto(tipo);
  return !!t && t !== 'setorsemacomodacao';
}

/* ---- Categoria de setor (decisão da CCIH, 07/12/2026) ----
   O Tasy do HNSC atende três estabelecimentos (HNSC = 13; outro hospital = 25, com "Unidade 01 -
   Guarita", "UTI", "Pronto Socorro - SUS"…; e um terceiro = 9, "CLINICA CIRURGICA"), e os relatórios
   vêm sem filtro. Além disso, leito de observação da emergência, berçário e apoio não são
   internação para o IMAS (50023), que só conta tipo "Internado". A categoria do setor diz o que
   entra em pacientes-dia/DOT: internação, UTI, obstétrico e cirúrgico contam; emergência conta só
   se a CCIH ligar "vigiar observação da emergência" (config); berçário, ambulatório, apoio e
   outro estabelecimento nunca contam. Setores com o MESMO nome nos dois hospitais ("Centro
   Cirúrgico", "Unidade de Espera - Sala Vermelha") ficam com o HNSC até a TI filtrar o
   estabelecimento nos relatórios. */
const _CAT_OUTRO = /^(unidade 0[1-5] - (guarita|prainha|privado|maternidade|saude mental)|uti|pronto socorro( - (sus|privado))?|pronto socorro hdj|clinica (medica|cirurgica)|unidade de internacao - adulto|farmacia)$/;
function _setorSimples(setor) {
  return String(setor == null ? '' : setor).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}
function categoriaDoSetor(setor) {
  const s = _setorSimples(setor);
  if (!s) return 'internacao';   /* sem setor (prescrição antiga, cadastro) → não se exclui nada */
  if (_CAT_OUTRO.test(s)) return 'outro-estabelecimento';
  /* "Unidade de Espera - PA (Adulto/Pediatria) SUS", "- Isolamento PA" e "- Centro Obstétrico" (com
     hífen) são do outro hospital: no 2536 de out–dez/2026, 77–100% dos atendimentos que passam por
     eles também passam por setor de lá (07/12/2026) */
  if (/^unidade de espera - (pa \((adulto|pediatria)\) sus|isolamento pa|centro obstetrico)/.test(s)) return 'outro-estabelecimento';
  if (/\b(cti|uti)\b/.test(s)) return 'uti';
  if (/bercario/.test(s)) return 'bercario';
  /* Sala Vermelha (07/12/2026): paciente crítico esperando vaga de CTI, já com tubo e cateter —
     conta SEMPRE (pacientes-dia, dispositivo-dia, DOT), como setor próprio, fora do interruptor */
  if (/sala vermelha/.test(s)) return 'emergencia-critica';
  if (/emergencia|pronto atendimento|acolhimento|triagem|isolamento pa\b|pa \((adulto|pediatria)\)/.test(s)) return 'emergencia';
  if (/centro obstet|alojamento conjunto|obstetric/.test(s)) return 'obstetrico';
  if (/centro cirurgico|pre operatorio|pos operatoria|sala de preparo|recuperacao pos anestesica/.test(s)) return 'cirurgico';
  /* ambulatório de outra casa do mesmo Tasy (HNSN, HRFL) — 07/12/2026 */
  if (/ambulatorio - (hnsn|hrfl)/.test(s)) return 'outro-estabelecimento';
  /* exames e serviços sem leito: tomografia, ressonância, endoscopia… não são internação (07/12/2026) */
  if (/ambulator|laborator|transfus|imagem|radiol|hemodin|eletrocard|banco de leite|medicina do trabalho|sala de gesso|estorno|central de|departamento|farmacia|quimio|hemodial|fisioter|nutri|tomografia|ressonancia|medicina nuclear|endoscopia|radioterapia|ultrassonografia|fonoaudiologia|alta complexidade|faturamento|terceirizado|^procedimento:|atend \/ setor/.test(s)) return 'apoio';
  if (/^unidade \d|enfermaria|pediatria|internacao|isolamento|clinica/.test(s)) return 'internacao';
  return 'internacao';
}
const CATEGORIAS_QUE_CONTAM = new Set(['internacao', 'uti', 'obstetrico', 'cirurgico', 'emergencia-critica']);
function contaComoInternacao(setor, opcoes) {
  const cat = categoriaDoSetor(setor);
  if (CATEGORIAS_QUE_CONTAM.has(cat)) return true;
  if (cat === 'emergencia') return !!(opcoes && opcoes.vigiarObservacao);
  return false;
}
/* o interruptor da CCIH (config.xlsx, meta vigiar_observacao) — lido do objeto config quando existe */
function vigiarObservacaoConfigurado() {
  return typeof config !== 'undefined' && !!config && config.vigiarObservacao === true;
}

/* ---- Outro estabelecimento no banco (07/12/2026) ----
   Retira o que entrou de outro hospital pelo 2536/foto/2365: passagens e internações em setor de
   outro estabelecimento, prescrições com esse setor, e o cadastro desses pacientes quando nada mais
   os referencia. Puro; o cartão de Configurações faz backup e grava. */
/* Atendimento é de UM estabelecimento: se passou por qualquer setor do outro hospital, TODAS as
   passagens dele são de lá — inclusive as de setor com o mesmo nome nos dois ("Centro Cirúrgico",
   "Sala Vermelha", "Centro Obstétrico"; 92 atendimentos no 2536 de out–dez/2026). */
function atendimentosDeOutroEstabelecimento(passagens) {
  const s = new Set();
  for (const p of passagens || []) if (categoriaDoSetor(p.Setor) === 'outro-estabelecimento') { const a = normalizarProntuario(p.Atendimento); if (a) s.add(a); }
  return s;
}

/* Cirurgia que entra na vigilância pós-alta (decisão de 07/12/2026, por segurança): só a de
   atendimento do CENSO (internação do 50023/391, prontuário verdadeiro). A cirurgia ambulatorial
   reconhecida só pelo 2536 (prontuário provisório AT-, atendimento fora do censo) fica de fora da
   aba e do relatório da pós-alta até a TI filtrar os relatórios pelo estabelecimento. */
function cirurgiaNaVigilancia(cirurgia, atendimentosCenso) {
  if (/^AT-/i.test(normalizarProntuario(cirurgia.Prontuario))) return false;
  const a = normalizarProntuario(cirurgia.Atendimento);
  return !a || !atendimentosCenso || atendimentosCenso.has(a);
}
function atendimentosDoCenso(internacoes) {
  const s = new Set();
  for (const i of internacoes || []) { const a = normalizarProntuario(i.Atendimento), p = normalizarProntuario(i.Prontuario); if (a && p && !/^AT-/i.test(p)) s.add(a); }
  return s;
}

/* Atendimentos que sabemos serem do HNSC (pedido de 07/12/2026): os do censo (internações que não
   são provisórias) e os que passaram por setor do HNSC no 2536/foto. Relatório que traz atendimento
   fora desse conjunto (pode ser de outro hospital do mesmo Tasy) NÃO cria registro provisório
   AT-<atendimento>: a linha fica de fora até um relatório do hospital apresentar o paciente. */
function atendimentosDoHospital(internacoes, passagens) {
  const s = new Set();
  for (const i of internacoes || []) { const a = normalizarProntuario(i.Atendimento), p = normalizarProntuario(i.Prontuario); if (a && p && !/^AT-/i.test(p)) s.add(a); }
  for (const p of passagens || []) { const a = normalizarProntuario(p.Atendimento); if (a && categoriaDoSetor(p.Setor) !== 'outro-estabelecimento') s.add(a); }
  return s;
}
/* Dá AT-<atendimento> só a quem o hospital conhece; devolve quantas linhas ficaram sem identificação. */
function provisorioSoDoHospital(registros, conhecidos) {
  let criados = 0, desconhecidos = 0;
  for (const r of registros || []) {
    if (String(r.Prontuario || '').trim()) continue;
    const a = String(r.Atendimento || '').replace(/\D/g, '');
    if (!a) continue;
    if (conhecidos.has(a)) { r.Prontuario = 'AT-' + a; criados++; } else desconhecidos++;
  }
  return { criados, desconhecidos };
}

function removerOutroEstabelecimento(bancos) {
  const np = normalizarProntuario;
  const r = { passagens: 0, internacoes: 0, prescricoes: 0, cadastros: 0, cadastrosMantidos: 0, exemplos: [] };
  const outro = s => categoriaDoSetor(s) === 'outro-estabelecimento';
  const den = bancos.denominadores || {};
  if (den.passagem_setor) { const antes = den.passagem_setor.length; den.passagem_setor = den.passagem_setor.filter(p => !outro(p.Setor)); r.passagens = antes - den.passagem_setor.length; }
  const pac = bancos.pacientes || {};
  const prontsDeFora = new Set();
  if (pac.internacoes) {
    const atdHNSC = new Set((den.passagem_setor || []).map(p => np(p.Atendimento)));
    const antes = pac.internacoes.length;
    pac.internacoes = pac.internacoes.filter(i => {
      if (!outro(i.SetorAtual) || atdHNSC.has(np(i.Atendimento))) return true;
      prontsDeFora.add(np(i.Prontuario)); if (r.exemplos.length < 10) r.exemplos.push(`internação ${i.ID_Internacao || ''} (atendimento ${i.Atendimento}) em "${i.SetorAtual}"`);
      return false;
    });
    r.internacoes = antes - pac.internacoes.length;
  }
  const atb = bancos.antibioticos || {};
  if (atb.prescricoes) { const antes = atb.prescricoes.length; atb.prescricoes = atb.prescricoes.filter(p => !outro(p.Setor)); r.prescricoes = antes - atb.prescricoes.length; }
  /* evoluções, sinais vitais e consumo da farmácia do outro hospital também saem (07/12/2026: as
     evoluções da "UTI" de lá punham pacientes de fora no radar de infecção e na aba UTI) */
  r.outros = 0;
  for (const [banco, abas] of [['antibioticos', ['consumo_farmacia']], ['evolucoes', ['evolucoes', 'sinais_vitais']], ['evolucoes_historico', ['evolucoes']]]) {
    const bb = bancos[banco]; if (!bb) continue;
    for (const aba of abas) if (Array.isArray(bb[aba])) { const antes = bb[aba].length; bb[aba] = bb[aba].filter(l => !outro(l.Setor)); r.outros += antes - bb[aba].length; }
  }
  /* cadastro só sai se nada mais o referencia (culturas, outras internações, IRAS…) */
  if (pac.pacientes && prontsDeFora.size) {
    const ref = new Set();
    for (const [nb, banco] of Object.entries(bancos)) {
      if (!banco || typeof banco !== 'object') continue;
      for (const [aba, linhas] of Object.entries(banco)) {
        if (!Array.isArray(linhas) || (nb === 'pacientes' && aba === 'pacientes')) continue;
        for (const l of linhas) { const v = l && np(l.Prontuario); if (v && prontsDeFora.has(v)) ref.add(v); }
      }
    }
    const antes = pac.pacientes.length;
    pac.pacientes = pac.pacientes.filter(p => { const v = np(p.Prontuario); if (!prontsDeFora.has(v)) return true; if (ref.has(v)) { r.cadastrosMantidos++; return true; } return false; });
    r.cadastros = antes - pac.pacientes.length;
  }
  return r;
}

/* ---- Evoluções do Tasy (foto operacional) --------------------------------------------
   Export diário das evoluções em texto livre. Não é histórico: por atendimento ficam só a
   ÚLTIMA evolução e a última MÉDICA (categoria E), texto aparado — contexto para revisar
   cultura e analisar antibiótico sem abrir o Tasy. Datas em serial do Excel. */
const TAMANHO_EVOLUCAO = 1500;
function lerEvolucoesTasy(matriz) {
  const linhas = (matriz || []);
  let cab = -1, col = {};
  for (let i = 0; i < Math.min(linhas.length, 5); i++) {
    const nomes = (linhas[i] || []).map(c => normalizarTexto(c));
    if (nomes.includes('nratendimento') && nomes.includes('dsevolucao')) {
      cab = i;
      nomes.forEach((n, j) => { col[n] = j; });
      break;
    }
  }
  if (cab < 0) return { reconhecido: false, evolucoes: [], problemas: [] };
  const valor = (l, nome) => col[nome] === undefined ? '' : String(l[col[nome]] == null ? '' : l[col[nome]]).trim();
  const dataDe = v => {
    const n = Number(v);
    if (isFinite(n) && n > 40000 && n < 80000) return new Date(Date.UTC(1899, 11, 30) + n * 864e5).toISOString().slice(0, 10);
    const m = String(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
  };
  const problemas = [];
  const porAtendimento = new Map();
  for (const l of linhas.slice(cab + 1)) {
    const atendimento = valor(l, 'nratendimento').replace(/\D/g, '');
    const texto = valor(l, 'dsevolucao');
    if (!atendimento || !texto) continue;
    if (valor(l, 'dtinativacao')) continue;              /* evolução inativada não vale */
    const data = dataDe(valor(l, 'dtevolucao'));
    if (!data) { problemas.push('evolução sem data no atendimento ' + atendimento); continue; }
    const evo = {
      Atendimento: atendimento, Prontuario: '',
      Setor: valor(l, 'dssetoratendimento'),
      Categoria: valor(l, 'ieevolucaoclinica'),
      DataEvolucao: data,
      Autor: valor(l, 'nmpessoaevolucao'),
      Texto: texto.length > TAMANHO_EVOLUCAO ? texto.slice(0, TAMANHO_EVOLUCAO) + ' […]' : texto,
      _ordem: Number(valor(l, 'cdevolucao')) || 0
    };
    if (!porAtendimento.has(atendimento)) porAtendimento.set(atendimento, []);
    porAtendimento.get(atendimento).push(evo);
  }
  /* Paciente de UTI (pedido de 02/10/2026, preparação da visita): além da última geral e da
     última médica, ficam TODAS as evoluções das últimas 48 h — é nelas que a enfermagem
     anota saturação, diurese, Glasgow e o médico anota PA/FC/Tax, a matéria-prima dos
     "sinais vitais alterados" da visita. Janela contada a partir do dia mais recente do
     export (o Tasy só dá a data, não a hora). */
  let dataMaisRecente = '';
  for (const lista of porAtendimento.values()) for (const e of lista) if (e.DataEvolucao > dataMaisRecente) dataMaisRecente = e.DataEvolucao;
  const corte48h = dataMaisRecente ? new Date(Date.parse(dataMaisRecente + 'T00:00:00Z') - (EVOLUCAO_UTI_HORAS / 24) * 864e5).toISOString().slice(0, 10) : '';
  const evolucoes = [];
  for (const lista of porAtendimento.values()) {
    lista.sort((a, b) => a.DataEvolucao.localeCompare(b.DataEvolucao) || a._ordem - b._ordem);
    const ultima = lista[lista.length - 1];
    const medicas = lista.filter(e => e.Categoria === 'E');
    const ultimaMedica = medicas[medicas.length - 1];
    const escolhidas = new Set([ultima]);
    if (ultimaMedica) escolhidas.add(ultimaMedica);
    if (SETOR_UTI_RE.test(ultima.Setor)) {
      for (const e of lista) if (e.DataEvolucao >= corte48h) escolhidas.add(e);
    }
    for (const e of lista) if (escolhidas.has(e)) evolucoes.push(e);
  }
  /* TODAS as evoluções do export (pedido de 16/10/2026, dossiê para IA): o Tasy exporta um
     recorte diário, então o histórico de 3 semanas só existe se o app acumular dia a dia
     (evolucoes_historico, ver acumularHistoricoEvolucoes em dossie.js). A foto operacional
     acima continua igual. */
  const todas = [];
  for (const lista of porAtendimento.values()) for (const e of lista) todas.push({ ...e });
  evolucoes.forEach(e => { delete e._ordem; });
  todas.forEach(e => { delete e._ordem; });
  /* setor de outro estabelecimento do mesmo Tasy fica de fora (07/12/2026) */
  const fora = e => categoriaDoSetor(e.Setor) === 'outro-estabelecimento';
  return { reconhecido: true, evolucoes: evolucoes.filter(e => !fora(e)), todas: todas.filter(e => !fora(e)), problemas, atendimentos: porAtendimento.size, deFora: todas.filter(fora).length };
}

/* Mesma regra de ehSetorDeUTI (alertas.js) — repetida aqui porque a leitura e a retenção
   das evoluções rodam antes de alertas.js carregar e também em Node, sozinhas. */
const SETOR_UTI_RE = /\b(uti|cti)\b|sala vermelha/i;   /* + Sala Vermelha (07/12/2026) */
const EVOLUCAO_UTI_HORAS = 48;

/* ---- Sinais vitais no texto da evolução (pedido de 02/10/2026) ----
   O Tasy não exporta sinais vitais estruturados para a CCIH; o que existe é o que a equipe
   escreve na evolução ("PA: 130/80  FC 72  satO2 94%", "Tax 38,2", "FR 28"). Extração
   DETERMINÍSTICA, com limites de alteração fixos; sinais qualitativos (taquicárdico,
   hipotenso, dessaturando, em droga vasoativa) entram sem valor. Negações da evolução
   ("afebril") são tratadas antes. Não substitui o monitor: é um lembrete para a visita. */
/* Limites de "alterado" (adulto), usados tanto no texto da evolução quanto nas medidas
   estruturadas do relatório de sinais vitais do Tasy. */
const LIMITES_VITAIS = {
  Tax: v => v >= 37.8 || v < 35,
  FC: v => v > 100 || v < 50,
  FR: v => v > 22 || v < 10,
  PA: v => v < 90 || v > 180,
  PAM: v => v < 65,
  SatO2: v => v < 92
};
const SINAIS_VITAIS = [
  /* [sinal, regex (grupo 1 = valor), alterado(valor), unidade] */
  ['Tax', /\b(?:tax|t\s?ax|temp(?:eratura)?|t)\b\s*[:=]?\s*(3\d(?:[,.]\d)?)\s*(?:o?c|º|°)?/, LIMITES_VITAIS.Tax, '°C'],
  ['FC', /\bfc\b\s*[:=]?\s*(\d{2,3})\b/, LIMITES_VITAIS.FC, 'bpm'],
  ['FR', /\bfr\b\s*[:=]?\s*(\d{1,2})\b/, LIMITES_VITAIS.FR, 'irpm'],
  ['PA', /\bpa\b\s*[:=]?\s*(\d{2,3})\s*[x\/]\s*\d{2,3}\b/, LIMITES_VITAIS.PA, 'mmHg (sistólica)'],
  ['PAM', /\bpam\b\s*[:=]?\s*(\d{2,3})\b/, LIMITES_VITAIS.PAM, 'mmHg'],
  ['SatO2', /\b(?:sat(?:o2|po2|uracao)?|spo2)\b\s*[:=]?\s*(\d{2,3})\s*%?/, LIMITES_VITAIS.SatO2, '%']
];

/* ---- Sinais vitais estruturados (relatório 2411 do Tasy, 04/10/2026) ----
   Uma linha por medida: atendimento, setor, data (sem hora), PA sistólica/diastólica, PAM,
   FC, FR, temperatura, SatO2, peso, situação (A/I) e data de inativação. É o dado do
   monitor/aferição — tem precedência sobre o que foi lido do texto da evolução. */
const SINAIS_VITAIS_RETENCAO_DIAS = 7;
/* Picos febris e hipotermia ficam muito mais tempo (01/12/2026): os critérios da ANVISA usam
   febre (> 38 °C) e hipotermia (< 36 °C) na janela de 7 dias de cada infecção, e a ISC de
   prótese vai a 90 dias. Só a temperatura alterada fica — o resto continua sendo foto de 7 dias.
   Na validação da IA, uma ITU com sonda confirmada pela CCIH foi descartada porque a febre só
   estava no controle de sinais vitais, já apagado. */
const SINAIS_VITAIS_RETENCAO_TEMPERATURA_DIAS = 120;
function temperaturaCritica(valor) {
  if (valor === '' || valor == null) return false;
  const t = Number(String(valor).replace(',', '.'));
  return isFinite(t) && t > 25 && t < 45 && (t >= 38 || t < 36);
}
function lerSinaisVitaisTasy(matriz) {
  const linhas = matriz || [];
  let cab = -1, col = {};
  for (let i = 0; i < Math.min(linhas.length, 10); i++) {
    const nomes = (linhas[i] || []).map(c => normalizarTexto(c));
    if (nomes.includes('nratendimento') && (nomes.includes('qtpasistolica') || nomes.includes('dtsinalvital'))) {
      cab = i;
      nomes.forEach((n, j) => { col[n] = j; });
      break;
    }
  }
  if (cab < 0) return { reconhecido: false, medidas: [], problemas: [] };
  const bruto = (l, nome) => col[nome] === undefined ? '' : l[col[nome]];
  const texto = (l, nome) => String(bruto(l, nome) == null ? '' : bruto(l, nome)).trim();
  const numero = (l, nome) => { const v = String(bruto(l, nome) == null ? '' : bruto(l, nome)).replace(',', '.').trim(); const n = Number(v); return v !== '' && isFinite(n) ? n : ''; };
  const problemas = [], medidas = [];
  for (const l of linhas.slice(cab + 1)) {
    const atendimento = texto(l, 'nratendimento').replace(/\D/g, '');
    if (!atendimento) continue;
    if (texto(l, 'sit') === 'I' || texto(l, 'dtinativacao')) continue;   /* medida inativada não vale */
    const b = bruto(l, 'dtsinalvital');
    const data = normalizarData(typeof b === 'number' ? b : texto(l, 'dtsinalvital'));
    if (!data) { problemas.push('medida sem data no atendimento ' + atendimento); continue; }
    medidas.push({
      ID_SinalVital: texto(l, 'cdpk') || (atendimento + '|' + data + '|' + medidas.length),
      Atendimento: atendimento, Prontuario: '', Setor: texto(l, 'dssetoratendimento'), DataMedida: data,
      PAS: numero(l, 'qtpasistolica'), PAD: numero(l, 'qtpadiastolica'), PAM: numero(l, 'qtpam'),
      FC: numero(l, 'qtfreqcardiaca'), FR: numero(l, 'qtfreqresp'), Temp: numero(l, 'qttemp'),
      SatO2: numero(l, 'qtsaturacaoo2'), Peso: numero(l, 'qtpeso')
    });
  }
  const datas = medidas.map(m => m.DataMedida).sort();
  { const nDentro = medidas.filter(m => categoriaDoSetor(m.Setor) !== 'outro-estabelecimento'); medidas.length = 0; medidas.push(...nDentro); }   /* outro estabelecimento fora (07/12/2026) */
  return { reconhecido: true, medidas, problemas, atendimentos: new Set(medidas.map(m => m.Atendimento)).size,
    periodo: datas.length ? { de: datas[0], ate: datas[datas.length - 1] } : null };
}

/* Alterações de uma medida estruturada: ["PA 85", "FC 118", …] pelos mesmos limites do
   texto. Com `opcoes.neoPed` só temperatura e saturação são julgadas (limites de adulto). */
function alteracoesDaMedida(m, opcoes) {
  const neoPed = Boolean(opcoes && opcoes.neoPed);
  const alterados = [];
  const avaliar = (sinal, valor) => {
    if (valor === '' || valor == null || !isFinite(Number(valor))) return;
    if (neoPed && SINAIS_SO_ADULTO.has(sinal)) return;
    if (LIMITES_VITAIS[sinal](Number(valor))) alterados.push(`${sinal} ${Number(valor)}`);
  };
  avaliar('Tax', m.Temp); avaliar('FC', m.FC); avaliar('FR', m.FR); avaliar('PA', m.PAS); avaliar('PAM', m.PAM); avaliar('SatO2', m.SatO2);
  return alterados;
}

/* Medidas novas + guardadas: a mesma medida (ID do Tasy) não entra duas vezes (a nova
   vence), e só ficam as dos últimos SINAIS_VITAIS_RETENCAO_DIAS dias — o banco é uma foto
   operacional, não histórico. Resolve o prontuário pelo atendimento, para a ficha achar. */
function mesclarSinaisVitais(novas, antigas, bancos, hoje) {
  const dia = String(hoje || '').slice(0, 10);
  const corte = new Date(Date.parse(dia + 'T00:00:00Z') - SINAIS_VITAIS_RETENCAO_DIAS * 864e5).toISOString().slice(0, 10);
  const corteTemp = new Date(Date.parse(dia + 'T00:00:00Z') - SINAIS_VITAIS_RETENCAO_TEMPERATURA_DIAS * 864e5).toISOString().slice(0, 10);
  const pronDoAt = new Map();
  for (const i of (((bancos || {}).pacientes || {}).internacoes || [])) {
    const a = normalizarProntuario(i.Atendimento), p = normalizarProntuario(i.Prontuario);
    if (a && p) pronDoAt.set(a, p);
  }
  const porId = new Map();
  for (const m of (antigas || [])) porId.set(String(m.ID_SinalVital), m);
  for (const m of (novas || [])) porId.set(String(m.ID_SinalVital), m);
  const medidas = [];
  for (const m of porId.values()) {
    const d = String(m.DataMedida || '').slice(0, 10);
    if (d < corte && !(temperaturaCritica(m.Temp) && d >= corteTemp)) continue;
    medidas.push({ ...m, Prontuario: normalizarProntuario(m.Prontuario) || pronDoAt.get(normalizarProntuario(m.Atendimento)) || '' });
  }
  medidas.sort((a, b) => String(a.Atendimento).localeCompare(String(b.Atendimento)) || String(a.DataMedida).localeCompare(String(b.DataMedida)));
  return medidas;
}
/* [rótulo, regex, sinal quantitativo que ele repete] — "pico febril" com "Tax 39" na mesma
   evolução é UMA alteração, não duas. */
const SINAIS_VITAIS_QUALITATIVOS = [
  ['febre', /\bfebre\b|\bfebril\b|pico febril|hipertermia/, 'Tax'],
  ['hipotermia', /hipotermi/, 'Tax'],
  ['taquicardia', /taquicard/, 'FC'],
  ['bradicardia', /bradicard/, 'FC'],
  ['hipotensão', /hipotens|hipotenso/, 'PA'],
  ['hipertensão', /pico hipertensivo|hipertens[aã]o (nao )?controlad|\bhas descompensad/, 'PA'],
  ['taquipneia', /taquipn|taquidispn/, 'FR'],
  ['dessaturação', /dessatur/, 'SatO2'],
  ['droga vasoativa', /\bdva\b|noradrenalina|norepinefrina|vasopressina|vasopressor|\bnora\b/, ''],
  ['oligúria', /oliguri|anuri/, '']
];
/* "Hemodinâmica: sem DVA" é o jeito mais comum de a DVA aparecer no CTI do HNSC (no export
   real, mais da metade das menções é negada). Negações próprias dos sinais vitais, além das
   gerais da evolução. "Desmame de nora" NÃO é negação: o paciente ainda está em DVA. */
const NEGACOES_VITAIS = [
  /\b(sem|s\/|nao|suspens[ao]( de)?|desligad[ao]( a)?|retirad[ao]( a)?|zerad[ao]( a)?)\s*(dva|drogas? vasoativas?|nora(drenalina)?|norepinefrina|vasopressina|vasopressor(es)?)/g,
  /\b(dva|drogas? vasoativas?|nora(drenalina)?|norepinefrina|vasopressina|vasopressor(es)?)\s+(suspens[ao]s?|desligad[ao]s?|retirad[ao]s?|zerad[ao]s?)\b/g
];
/* "PIP 21 PEEP 7 FR 35 FiO2 30%" é a frequência PROGRAMADA no ventilador, não a do paciente. */
const CONTEXTO_VENTILADOR = /peep|\bpip\b|fio2|\bti\b|\bvc\b|\bvt\b|\bpc\b|psv|modo|ventilad|parametros|ajuste/;
/* Limites de adulto (FC, FR, PA, PAM) não valem para recém-nascido/criança: FC 150 é normal
   num RN. Com `opcoes.neoPed`, só temperatura, saturação e os qualitativos são avaliados. */
const SINAIS_SO_ADULTO = new Set(['FC', 'FR', 'PA', 'PAM']);
/* Devolve { medidas: [{ sinal, valor, unidade, alterado, trecho }], alterados: [rótulos],
   resumo }. Só o que está ALTERADO entra em `alterados`/`resumo`; `medidas` traz tudo. */
function sinaisVitaisNaEvolucao(texto, opcoes) {
  const neoPed = Boolean(opcoes && opcoes.neoPed);
  let t = textoEvolucaoNormalizado(texto);
  for (const re of NEGACOES_EVOLUCAO.concat(NEGACOES_VITAIS)) t = t.replace(re, NEGACAO_PLACEHOLDER);
  const medidas = [];
  for (const [sinal, re, ehAlterado, unidade] of SINAIS_VITAIS) {
    if (neoPed && SINAIS_SO_ADULTO.has(sinal)) continue;
    const g = new RegExp(re.source, 'g');
    let m;
    while ((m = g.exec(t))) {
      const valor = Number(String(m[1]).replace(',', '.'));
      if (!isFinite(valor)) continue;
      const ini = Math.max(0, m.index - 20), fim = Math.min(t.length, m.index + m[0].length + 20);
      if (sinal === 'FR' && CONTEXTO_VENTILADOR.test(t.slice(Math.max(0, m.index - 40), m.index + m[0].length + 25))) continue;
      medidas.push({ sinal, valor, unidade, alterado: ehAlterado(valor), trecho: '…' + t.slice(ini, fim).trim() + '…' });
    }
  }
  const alterados = medidas.filter(x => x.alterado).map(x => `${x.sinal} ${x.valor}`);
  const jaMedido = new Set(medidas.filter(x => x.alterado).map(x => x.sinal));
  for (const [rotulo, re, sinalRepetido] of SINAIS_VITAIS_QUALITATIVOS) {
    if (!re.test(t)) continue;
    if (neoPed && SINAIS_SO_ADULTO.has(sinalRepetido)) continue;
    if (sinalRepetido && (jaMedido.has(sinalRepetido) || (sinalRepetido === 'PA' && jaMedido.has('PAM')))) continue;
    alterados.push(rotulo);
  }
  return { medidas, alterados, resumo: alterados.join('; ') };
}

/* ---- Busca clínica de pacientes (aba Pacientes) ---------------------------------------
   Filtros combinam por E; o período [de..ate] qualifica cada critério marcado (internação
   que SOBREPÕE o período, cultura COLETADA nele, curso de ATB cruzando-o etc.); o setor
   aplica-se ao critério correspondente (com a ressalva de que a internação registra o
   setor de ENTRADA). Sem nenhum critério marcado, setor/período implicam "internado".
   filtros: { busca, setor, de, ate, hoje, criterios: { internado, iras, culturaPositiva,
   atbAtual, atbPeriodo, sepse, cirurgia, isolamento } } */
function buscarPacientes(bancos, filtros) {
  const f = filtros || {};
  const criterios = Object.assign({}, f.criterios);
  const de = String(f.de || '').slice(0, 10) || '0000-01-01';
  const ate = String(f.ate || '').slice(0, 10) || '9999-12-31';
  const hoje = String(f.hoje || '').slice(0, 10) || '9999-12-31';
  const setor = String(f.setor || '').trim();
  const busca = normalizarTexto(f.busca);
  if (!Object.values(criterios).some(Boolean) && (setor || String(f.de || f.ate || '').trim())) {
    criterios.internado = true;
  }
  const noPeriodo = data => { const d = String(data || '').slice(0, 10); return /^\d{4}-/.test(d) && d >= de && d <= ate; };
  const sobrepoe = (inicio, fim) => {
    const i = String(inicio || '').slice(0, 10);
    if (!/^\d{4}-/.test(i) || i > ate) return false;
    const x = String(fim || '').slice(0, 10);
    return !/^\d{4}-/.test(x) || x >= de;
  };
  const casaSetor = valor => !setor || String(valor || '').trim() === setor;
  const fimEfetivo = p => String(p.DataSuspensao || p.DataFim || p.DataInicio || '').slice(0, 10);

  /* Índices por prontuário — uma passada por banco, não uma por paciente. */
  const indice = new Map();
  const marcar = (prontuario, criterio, info) => {
    const k = normalizarProntuario(prontuario);
    if (!k) return;
    if (!indice.has(k)) indice.set(k, {});
    const alvo = indice.get(k);
    if (!alvo[criterio]) alvo[criterio] = info || true;
  };
  for (const i of ((bancos.pacientes || {}).internacoes || [])) {
    if (sobrepoe(i.DataInternacao, i.DataAlta) && casaSetor(i.SetorAtual)) {
      marcar(i.Prontuario, 'internado', { data: String(i.DataInternacao).slice(0, 10), setor: i.SetorAtual });
    }
  }
  for (const k of ((bancos.iras || {}).casos || [])) {
    if (noPeriodo(k.DataInfeccao) && casaSetor(k.Setor)) marcar(k.Prontuario, 'iras');
  }
  for (const c of ((bancos.culturas || {}).culturas || [])) {
    if (c.StatusRevisao === 'descartada') continue;
    if (germeDaCultura(c.Microrganismo) && noPeriodo(c.DataColeta) && casaSetor(c.Setor)) {
      marcar(c.Prontuario, 'culturaPositiva');
    }
  }
  for (const p of ((bancos.antibioticos || {}).prescricoes || [])) {
    const inicio = String(p.DataInicio || '').slice(0, 10);
    if (!/^\d{4}-/.test(inicio)) continue;
    if (inicio <= hoje && fimEfetivo(p) >= hoje) marcar(p.Prontuario, 'atbAtual');
    if (sobrepoe(inicio, fimEfetivo(p))) marcar(p.Prontuario, 'atbPeriodo');
  }
  for (const s of ((bancos.sepse || {}).casos || [])) {
    if (noPeriodo(s.DataProtocolo) && casaSetor(s.Setor)) marcar(s.Prontuario, 'sepse');
  }
  for (const c of ((bancos.cirurgias || {}).cirurgias || [])) {
    if (noPeriodo(c.DataCirurgia)) marcar(c.Prontuario, 'cirurgia');   /* cirurgia não tem setor */
  }
  for (const p of ((bancos.isolamentos || {}).precaucoes || [])) {
    if (sobrepoe(p.DataInicio, p.DataFim) && casaSetor(p.Setor)) marcar(p.Prontuario, 'isolamento');
  }

  const ativos = Object.entries(criterios).filter(([, v]) => v).map(([c]) => c);
  const resultados = [];
  for (const p of ((bancos.pacientes || {}).pacientes || [])) {
    if (p.Descartado === 'S') continue;
    if (busca && !normalizarTexto(p.Nome).includes(busca) && !normalizarTexto(p.Prontuario).includes(busca)) continue;
    const marcas = indice.get(normalizarProntuario(p.Prontuario)) || {};
    if (ativos.length && !ativos.every(c => marcas[c])) continue;
    if (!ativos.length && !busca) continue;   /* sem filtro nenhum: não despeja o cadastro inteiro */
    resultados.push({ paciente: p, marcas });
  }
  return { resultados, criteriosAtivos: ativos };
}

/* Setor-padrão de uma ISC (padrão da CCIH, 16/09/2026): infecção de sítio cirúrgico é
   atribuída ao CENTRO onde a cirurgia aconteceu — obstétrico quando o procedimento é
   obstétrico, cirúrgico para o resto. Os nomes seguem os já usados no banco. */
function setorPadraoISC(procedimento) {
  const n = normalizarTexto(procedimento);
  return /cesar|parto|obstetr|curetagem|forcipe|forceps/.test(n)
    ? 'Unidade de Espera Centro Obstetrico' : 'Centro Cirúrgico';
}

/* Situação de internação NA DATA DA COLETA de uma cultura — o dado que separa infecção
   hospitalar de comunitária na revisão: coleta até o 2º dia de internação (<48h) é
   comunitária pelo critério clássico. Devolve:
   { situacao: 'internado', internacao, diaDaInternacao }  — coleta durante internação
   { situacao: 'fora', internacao }                         — última internação foi antes
   { situacao: 'sem-internacao' }                           — paciente sem internação conhecida */
function internacaoNaColeta(prontuario, dataColeta, internacoes) {
  const p = normalizarProntuario(prontuario);
  const d = String(dataColeta || '').slice(0, 10);
  if (!p || !/^\d{4}-/.test(d)) return null;
  const doPaciente = (internacoes || []).filter(i => normalizarProntuario(i.Prontuario) === p
    && /^\d{4}-/.test(String(i.DataInternacao)));
  if (!doPaciente.length) return { situacao: 'sem-internacao' };
  const cobre = doPaciente.filter(i => String(i.DataInternacao).slice(0, 10) <= d
    && (!String(i.DataAlta || '').trim() || String(i.DataAlta).slice(0, 10) >= d));
  if (cobre.length) {
    /* Mais de uma internação cobrindo (dados sujos): vale a mais recente. */
    const i = cobre.sort((a, b) => String(b.DataInternacao).localeCompare(String(a.DataInternacao)))[0];
    const dia = Math.round((Date.parse(d + 'T00:00:00Z')
      - Date.parse(String(i.DataInternacao).slice(0, 10) + 'T00:00:00Z')) / 864e5) + 1;
    return { situacao: 'internado', internacao: i, diaDaInternacao: dia };
  }
  const antes = doPaciente.filter(i => String(i.DataInternacao).slice(0, 10) <= d)
    .sort((a, b) => String(b.DataInternacao).localeCompare(String(a.DataInternacao)))[0];
  return antes ? { situacao: 'fora', internacao: antes } : { situacao: 'sem-internacao' };
}

/* ---- Sinais de infecção no texto da evolução (pedido de 25/09/2026) ----
   Busca DETERMINÍSTICA, por síndrome, no texto da evolução do Tasy. Não é diagnóstico: é
   um sinal para a fila de culturas, a ficha e o cartão "evoluções sugerindo infecção" da
   aba Infecções, de onde a CCIH abre a suspeita com um clique (a suspeita continua passando
   pela dupla assinatura). Negações são tratadas antes ("afebril", "sem febre", "nega
   secreção", "sem sinais flogísticos") — no banco real "afebril" aparece quase tanto quanto
   "febre". Termo FORTE = o médico já nomeou a infecção (PAV, choque séptico, IRAS…). */
const NEGACOES_EVOLUCAO = [
  /afebril|apiretic/g,
  /* "sem presença de sinais flogísticos" (dossiê, 16/10/2026) também é negação. */
  /\b(sem|nega|negou|ausencia de|ausente|nao apresenta|nao ha|nao tem|nega(ndo)?)\s+(presenca de\s+)?(sinais? (de )?)?(febre|infec[cç][aã]o|secre[cç][aã]o|flogistic[oa]s?|purulent[oa]|leucocitose|hiperemia|piuria|deiscencia|disuria)/g
];
const SINAIS_INFECCAO = [
  /* [síndrome, rótulo, regex, forte] */
  ['respiratoria', 'PAV', /\bpav\b|pneumonia associada a ventila/, true],
  ['respiratoria', 'pneumonia', /\bpneumonia\b|\bpnm\b|broncopneumonia|\bbcp\b/, true],
  ['respiratoria', 'traqueobronquite', /traqueobronquite/, true],
  ['respiratoria', 'secreção traqueal purulenta', /secre[cç][aã]o (traqueal |pulmonar )?(purulenta|amarelada|esverdeada|espessa)|aspirado (traqueal )?purulento/, false],
  ['respiratoria', 'infiltrado/consolidação', /infiltrado|consolida[cç][aã]o|opacidade/, false],
  ['urinaria', 'ITU', /\bitu\b|infec[cç][aã]o (do trato )?urin|pielonefrite|cistite/, true],
  ['urinaria', 'piúria/urina turva', /piuria|urina turva|leucocituria|nitrito positivo/, false],
  ['corrente sanguinea', 'bacteremia/IPCS', /bacteremia|\bipcs\b|\bicsl?\b|infec[cç][aã]o de corrente|infec[cç][aã]o (relacionada|associada) a? ?cateter/, true],
  ['corrente sanguinea', 'sepse/choque séptico', /\bsepse\b|\bseptic[oa]\b|choque septico/, true],
  ['corrente sanguinea', 'hemocultura positiva', /hemocultura[s]? (positiva|com crescimento|\+)|\bhmc\b[^.\n;]{0,25}(positiv|com crescimento)/, false],
  ['ferida operatoria', 'ISC / infecção de ferida', /\bisc\b|infec[cç][aã]o (de |da )?(ferida|sitio|s[ií]tio) ?(cirurgic[oa]|operat[oó]ri[oa])?|ferida operatoria (infectada|com secre)/, true],
  ['ferida operatoria', 'deiscência/secreção na ferida', /deiscencia|secre[cç][aã]o (purulenta )?(na|da|em) ferida|hiperemia (na|da) ferida|abscesso de parede/, false],
  ['pele e partes moles', 'celulite/abscesso/flogose', /celulite|abscesso|erisipela|sinais flogisticos|flogose|fasceite/, false],
  ['abdominal', 'peritonite/coleção', /peritonite|cole[cç][aã]o (abdominal|intra-?abdominal)|abscesso (abdominal|hepatico|pelvico)/, true],
  ['geral', 'IRAS nomeada', /\biras\b|infec[cç][aã]o hospitalar|infec[cç][aã]o relacionada a assistencia/, true],
  ['geral', 'febre', /\bfebre\b|\bfebril\b|hipertermia|pico febril|\btax\b ?(>|de )?3[89]|temperatura (de )?3[89]/, false],
  ['geral', 'leucocitose/PCR/procalcitonina', /leucocitose|\bpcr\b (elevad|alto|em ascens)|procalcitonina (elevad|alta|positiv)|desvio (a|à) esquerda|bastonetes/, false],
  ['geral', 'secreção purulenta', /purulent[oa]/, false],
  ['geral', 'antibiótico iniciado/escalonado', /inici(ad[oa]|o) (o )?(atb|antibi[oó]tico|antibioticoterapia)|escalon(ad[oa]|ar) (o )?(atb|antibi[oó]tico)|(atb|antibi[oó]tico) d[01]\b/, false]
];
const NEGACAO_PLACEHOLDER = ' [negado] ';
/* Período de silêncio da camada 1 (pedido de 25/09/2026): depois de um caso de IRAS aberto,
   a evolução do MESMO paciente não volta a aparecer no cartão "sugere infecção" por estes
   dias; passado o prazo, se ainda houver sinal, reaparece (foco persistente/novo). */
const EVOLUCAO_SILENCIO_DIAS = 7;

function textoEvolucaoNormalizado(texto) {
  return String(texto == null ? '' : texto).toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ');
}

/* Devolve { sinais: [{ sindrome, rotulo, forte, trecho }], fortes, sindromes, negados, resumo }. */
function sinaisDeInfeccaoNaEvolucao(texto) {
  let t = textoEvolucaoNormalizado(texto);
  const negados = [];
  for (const re of NEGACOES_EVOLUCAO) {
    t = t.replace(re, m => { negados.push(m.trim()); return NEGACAO_PLACEHOLDER; });
  }
  const sinais = [];
  for (const [sindrome, rotulo, re, forte] of SINAIS_INFECCAO) {
    const m = re.exec(t);
    if (!m) continue;
    const ini = Math.max(0, m.index - 40), fim = Math.min(t.length, m.index + m[0].length + 40);
    sinais.push({ sindrome, rotulo, forte, trecho: '…' + t.slice(ini, fim).trim() + '…' });
  }
  const sindromes = [...new Set(sinais.map(s => s.sindrome))];
  const fortes = sinais.filter(s => s.forte).length;
  const resumo = sinais.map(s => s.rotulo + (s.forte ? '!' : '')).join('; ');
  return { sinais, fortes, sindromes, negados, resumo };
}

/* Topografia que a suspeita aberta a partir da evolução leva para a confirmação (a CCIH
   ajusta na segunda análise). Vai pela síndrome mais forte; "geral" não sugere nada. */
function topografiaSugeridaPorSinais(resultado) {
  const sinais = (resultado && resultado.sinais) || [];
  const tem = rot => sinais.some(s => s.rotulo === rot);
  const sind = new Set(sinais.map(s => s.sindrome));
  if (tem('PAV')) return 'Pneumonia associada à ventilação mecânica (PAV)';
  if (tem('traqueobronquite')) return 'Traqueobronquite';
  if (sind.has('respiratoria')) return 'Pneumonia não associada à VM';
  if (sind.has('urinaria')) return 'ITU não associada a cateter';
  if (sind.has('ferida operatoria')) return 'ISC incisional superficial';
  if (sind.has('corrente sanguinea')) return 'IPCS clínica';
  if (sind.has('pele e partes moles')) return 'Infecção de pele e partes moles';
  if (sind.has('abdominal')) return 'Outras Infecções Intra-abdominais (exceto fígado, esôfago, estômago e intestinos)';
  return '';
}

/* O template das evoluções do CTI do HNSC traz dados prontos para a suspeita:
   "# Data IH: 02/09", "# Dispositivos invasivos: CVC (03/09), PAi (03/09)",
   "ANTIBIÓTICO D4 Meropenem (D0 14/09)", "# Culturas: Líquido abdominal (03/09) - Klebsiella…".
   Extração tolerante: o que não casar volta vazio. */
function extrairTemplateEvolucao(texto) {
  const bruto = String(texto == null ? '' : texto);
  const t = textoEvolucaoNormalizado(bruto);
  const r = { dataIH: '', dispositivos: [], antibioticos: [], culturas: [] };
  const mIH = /data ih:?\s*(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/.exec(t);
  if (mIH) r.dataIH = mIH[1];
  const mDisp = /dispositivos? invasivos?:?\s*([^\n#]+)/.exec(t);
  if (mDisp) {
    for (const item of mDisp[1].split(/[;,]/)) {
      /* "TOT (23/09/)": barra sobrando no fim da data também vale (dossiê, 16/10/2026). */
      const m = /([a-z][a-z .]{1,25}?)\s*\((\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\/?\)/.exec(item.trim());
      if (m) r.dispositivos.push({ nome: m[1].trim().toUpperCase(), data: m[2] });
    }
  }
  const reAtb = /(?:antibi[oó]tico|atb)?\s*d(\d{1,2})\s+([a-z][a-z\-\/ ]{2,30}?)\s*\(d0\s*(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\)/g;
  let m;
  while ((m = reAtb.exec(t))) r.antibioticos.push({ nome: m[2].trim(), dia: Number(m[1]), d0: m[3] });
  const mCul = /culturas?:?\s*([^#]+)/.exec(t);
  if (mCul) {
    r.culturas = mCul[1].split(/\n/).map(l => l.trim()).filter(l => /\d{1,2}\/\d{1,2}/.test(l)).slice(0, 8);
  }
  return r;
}

/* Retenção decidida pelo usuário (16/09/2026, ampliada em 23/09/2026): a evolução só fica
   no banco enquanto o paciente tem PENDÊNCIA — cultura no painel de revisão, antibiótico em
   curso, precaução de ISOLAMENTO ativa ou suspeita de IRAS em investigação. Quando a
   pendência fecha (cultura classificada, curso encerrado, isolamento encerrado, IRAS
   confirmada/descartada), a próxima foto descarta a evolução (a foto inteira é substituída
   a cada importação). Também resolve o prontuário pelo atendimento, para a ficha achar. */
function filtrarEvolucoesRetidas(evolucoes, bancos, hoje) {
  const culturas = ((bancos.culturas || {}).culturas) || [];
  const prescricoes = ((bancos.antibioticos || {}).prescricoes) || [];
  const internacoes = ((bancos.pacientes || {}).internacoes) || [];
  const precaucoes = ((bancos.isolamentos || {}).precaucoes) || [];
  const casosIras = ((bancos.iras || {}).casos) || [];
  const pronDoAt = new Map();
  for (const i of internacoes) {
    const a = normalizarProntuario(i.Atendimento), p = normalizarProntuario(i.Prontuario);
    if (a && p) pronDoAt.set(a, p);
  }
  const pronPendentes = new Set();
  for (const c of culturas) {
    if (culturaDoPainel(c)) pronPendentes.add(normalizarProntuario(c.Prontuario));
  }
  for (const p of precaucoes) {
    if (!String(p.DataFim || '').trim()) pronPendentes.add(normalizarProntuario(p.Prontuario));
  }
  for (const k of casosIras) {
    if (normalizarTexto(k.StatusInvestigacao) === normalizarTexto('em investigação')) pronPendentes.add(normalizarProntuario(k.Prontuario));
  }
  const atdComATB = new Set(), pronComATB = new Set();
  const dia = String(hoje || '').slice(0, 10);
  for (const p of prescricoes) {
    const inicio = String(p.DataInicio || '').slice(0, 10);
    if (!/^\d{4}-/.test(inicio) || inicio > dia) continue;
    const fim = String(p.DataSuspensao || p.DataFim || p.DataInicio).slice(0, 10);
    if (fim < dia) continue;                             /* curso já encerrado */
    if (String(p.Atendimento || '').trim()) atdComATB.add(normalizarProntuario(p.Atendimento));
    if (String(p.Prontuario || '').trim()) pronComATB.add(normalizarProntuario(p.Prontuario));
  }
  const retidas = [];
  for (const e of evolucoes) {
    const atd = normalizarProntuario(e.Atendimento);
    /* Evolução já guardada traz o prontuário resolvido de antes — vale quando o atendimento
       sumiu do censo (alta/óbito). */
    const pron = pronDoAt.get(atd) || normalizarProntuario(e.Prontuario) || '';
    const pendente = atdComATB.has(atd) || (pron && (pronPendentes.has(pron) || pronComATB.has(pron)));
    /* Sem pendência, ainda fica se o TEXTO sugere infecção (pedido de 25/09/2026): o export
       do Tasy traz todos os internados, e é aqui que a IRAS sem cultura pode ser vista.
       E fica se o paciente está em UTI/CTI (pedido de 02/10/2026): a preparação da visita
       mostra a última evolução médica e os sinais vitais de TODOS os leitos do setor. */
    const sinais = sinaisDeInfeccaoNaEvolucao(e.Texto);
    const emUTI = SETOR_UTI_RE.test(String(e.Setor || ''));
    if (!pendente && !sinais.sinais.length && !emUTI) continue;
    retidas.push({ ...e, Prontuario: pron, SinaisInfeccao: sinais.resumo });
  }
  return retidas;
}

/* Foto nova + o que a foto anterior ainda precisa guardar (pedido de 23/09/2026): paciente
   que teve alta ou óbito some do export do Tasy, mas a pendência dele (cultura, IRAS em
   investigação, isolamento) continua aberta — a evolução dele PERSISTE até a pendência
   fechar. Quem está na foto nova é substituído pela versão nova; quem não está e ainda tem
   pendência é mantido; quem não tem mais pendência cai. Devolve { evolucoes, persistidas }. */
function mesclarEvolucoes(retidasNovas, antigas, bancos, hoje) {
  const atendimentosNovos = new Set((retidasNovas || []).map(e => normalizarProntuario(e.Atendimento)));
  const foraDaFoto = (antigas || []).filter(e => !atendimentosNovos.has(normalizarProntuario(e.Atendimento)));
  const persistidas = filtrarEvolucoesRetidas(foraDaFoto, bancos, hoje);
  return { evolucoes: (retidasNovas || []).concat(persistidas), persistidas: persistidas.length };
}

/* ---- Checklists de bundle (relatórios 1116 — CVC/SVD — e 2166 — PAV — do Tasy, 16/11/2026) ----
   Lista das avaliações de checklist feitas à beira do leito: ATENDIMENTO | PACIENTE |
   DT_AVALIACAO | AVALIADOR | LEITO | TIPO_AVALIACAO, agrupadas por setor (linha só com o nome
   do setor antes das avaliações dele). O 1116 pode vir só com o quadro "Taxa de conformidade"
   (quantidade de avaliações, conformes, taxa) sem lista — é reconhecido mesmo assim, para a
   tela dizer que veio vazio em vez de cair no assistente de planilha comum. */
function tipoDeChecklist(texto) {
  const t = normalizarTexto(texto);
  if (/pav|pneumonia|ventila/.test(t)) return 'PAV';
  if (/cvc|cateter venoso|cateter central|venoso central/.test(t)) return 'CVC';
  if (/svd|sonda vesical|urinari|vesical/.test(t)) return 'SVD';
  return '';
}
const DISPOSITIVO_DO_CHECKLIST = { PAV: 'VM', CVC: 'CVC', SVD: 'SVD' };
function lerChecklistsTasy(matriz) {
  const linhas = [], problemas = [];
  let reconhecido = false, titulo = '', tipoTitulo = '', cab = -1, col = {}, setor = '';
  const resumo = {};
  const limpas = (matriz || []).map(bruta => (bruta || []).map(c => String(c == null ? '' : c).trim()));
  for (let i = 0; i < Math.min(limpas.length, 12); i++) {
    const n = limpas[i].map(c => normalizarTexto(c));
    const juntas = n.join(' ');
    /* Relatório de evoluções (2394) não é checklist, mesmo que algum texto de evolução cite um
       "check-list" nas primeiras linhas (10/12/2026: o 2394 caía aqui e saía "veio vazio"). O título
       é linha curta, de poucas células. */
    if (n.includes('dsevolucao') || n.includes('cdevolucao')) return { reconhecido: false, linhas, problemas, titulo: '', resumo };
    const celulasTitulo = limpas[i].filter(Boolean);
    if (!titulo && celulasTitulo.length <= 3 && celulasTitulo.join(' ').length <= 200 && /checklist|check list/.test(juntas.replace(/\s/g, ''))) { titulo = celulasTitulo.join(' '); reconhecido = true; tipoTitulo = tipoDeChecklist(titulo); }
    const iAtd = n.findIndex(x => x === 'atendimento' || x === 'nratendimento');
    const iData = n.findIndex(x => x === 'dtavaliacao' || x === 'dataavaliacao' || x === 'dtavaliacao');
    if (iAtd >= 0 && iData >= 0) {
      cab = i; reconhecido = true;
      col = { atd: iAtd, data: iData, nome: n.findIndex(x => x === 'paciente' || x === 'nmpaciente' || x === 'nome'),
        avaliador: n.findIndex(x => x === 'avaliador' || x === 'nmavaliador'), leito: n.findIndex(x => x === 'leito' || x === 'cdleito'),
        tipo: n.findIndex(x => x === 'tipoavaliacao' || x === 'tipo') };
      break;
    }
  }
  if (!reconhecido) return { reconhecido: false, linhas, problemas, titulo, resumo };
  /* Quadro-resumo do 1116 (quando existe): "Quantidade de avaliações: 12". */
  for (const l of limpas) {
    const texto = l.filter(Boolean).join(' ');
    const m = texto.match(/quantidade de avalia[cç][oõ]es(?: conforme)?:\s*(\d+)/i);
    if (m) { if (/conforme/i.test(texto)) resumo.conformes = Number(m[1]); else resumo.avaliacoes = Number(m[1]); }
    const t = texto.match(/taxa de conformidade:\s*([\d.,]+)/i);
    if (t) resumo.taxa = t[1];
  }
  if (cab < 0) return { reconhecido, linhas, problemas, titulo, resumo };
  for (const l of limpas.slice(cab + 1)) {
    const celulas = l.filter(Boolean);
    if (!celulas.length) continue;
    const c = i => (i >= 0 ? (l[i] || '') : '');
    const junta = normalizarTexto(celulas.join(' '));
    if (/impressoem|^pagina/.test(junta)) continue;
    /* Atendimento é só dígitos; qualquer outra linha de uma célula é o nome do setor que
       agrupa as avaliações seguintes — menos o título do relatório, repetido a cada página. */
    if (!/^\d+$/.test(c(col.atd))) {
      if (celulas.length === 1 && !/relatorio|checklist|check list|^atendimento/.test(junta.replace(/\s/g, ' '))) setor = celulas[0];
      continue;
    }
    const atd = normalizarProntuario(c(col.atd));
    const bruto = c(col.data);
    const m = bruto.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
    if (!m) { problemas.push('atendimento ' + atd + ' com data ilegível: ' + bruto); continue; }
    const data = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    const hora = m[4] ? `${m[4].padStart(2, '0')}:${m[5]}` : '';
    const tipoAval = c(col.tipo);
    const tipo = tipoDeChecklist(tipoAval) || tipoTitulo;
    linhas.push({ Atendimento: atd, NomePaciente: c(col.nome), Setor: setor, Leito: c(col.leito).replace(/^0+$/, ''),
      Data: data, Hora: hora, Avaliador: c(col.avaliador), Tipo: tipo, Dispositivo: DISPOSITIVO_DO_CHECKLIST[tipo] || '', TipoAvaliacao: tipoAval });
  }
  return { reconhecido, linhas, problemas, titulo, resumo };
}

/* Junta as avaliações lidas às já gravadas sem duplicar (atendimento + data + hora + tipo),
   resolvendo o prontuário pelo censo (atendimento → prontuário). Devolve { linhas, novas }. */
function mesclarChecklists(novas, existentes, internacoes, usuario, agora) {
  const mapa = new Map();
  for (const i of (internacoes || [])) { const a = String(i.Atendimento || '').trim(); if (a) mapa.set(a, normalizarProntuario(i.Prontuario)); }
  const chave = x => [x.Atendimento, x.Data, x.Hora, x.Tipo].join('|');
  const vistas = new Set((existentes || []).map(chave));
  const linhas = (existentes || []).slice();
  let n = linhas.length, adicionadas = 0;
  for (const x of (novas || [])) {
    if (vistas.has(chave(x))) continue;
    vistas.add(chave(x));
    n++;
    linhas.push({ ID_Checklist: 'CHK-' + String(n).padStart(6, '0'), Atendimento: x.Atendimento,
      Prontuario: mapa.get(String(x.Atendimento)) || '', Setor: x.Setor, Leito: x.Leito, Data: x.Data, Hora: x.Hora,
      Avaliador: x.Avaliador, Tipo: x.Tipo, Dispositivo: x.Dispositivo, TipoAvaliacao: x.TipoAvaliacao,
      CriadoPor: usuario || '', CriadoEm: agora || '' });
    adicionadas++;
  }
  /* Linhas antigas sem prontuário ganham o do censo quando ele chegou depois. */
  let resolvidas = 0;
  for (const x of linhas) if (!String(x.Prontuario || '').trim() && mapa.has(String(x.Atendimento))) { x.Prontuario = mapa.get(String(x.Atendimento)); resolvidas++; }
  return { linhas, novas: adicionadas, resolvidas };
}

/* ---- Foto dos internados (relatório 2396 do Tasy) ----
   Uma linha por atendimento internado NO MOMENTO: nº do atendimento, data de entrada, setor
   onde o paciente ESTÁ e leito. É o que o censo (50023) não diz — lá fica o setor de entrada.
   Reconhecido pelo cabeçalho ("Nr atendimento", "Ds setor atendimento", "Cd unidade basica"). */
function lerFotoInternados(matriz) {
  const linhas = [], problemas = [];
  let cab = -1, col = {};
  for (let i = 0; i < Math.min((matriz || []).length, 10); i++) {
    const n = (matriz[i] || []).map(c => normalizarTexto(c));
    const iAtd = n.findIndex(x => x === 'nratendimento' || x === 'atendimento' || x === 'nrdoatendimento');
    const iSetor = n.findIndex(x => x === 'dssetoratendimento' || x === 'setoratendimento' || x === 'dssetor');
    /* Outros exports do Tasy (sinais vitais 2411, evoluções) também trazem atendimento +
       setor: só é a foto se NÃO houver coluna de sinal vital nem de evolução. */
    const outroRelatorio = n.some(x => x === 'qtpasistolica' || x === 'dtsinalvital' || x === 'dsevolucao'
      /* prescrições (2365/2402) e consumo (2380) também têm atendimento + setor (07/12/2026) */
      || x === 'nrprescricao' || x === 'dsmedicamento' || x === 'cdmedicamento' || x === 'dsmaterial' || x === 'dtmesanoreferencia');
    if (iAtd >= 0 && iSetor >= 0 && !outroRelatorio) {
      cab = i;
      col = { atd: iAtd, setor: iSetor,
        entrada: n.findIndex(x => x === 'dtentrada' || x === 'dataentrada' || x === 'dtentradaunidade'),
        leito: n.findIndex(x => x === 'cdunidadebasica' || x === 'leito' || x === 'unidadebasica'),
        compl: n.findIndex(x => x === 'cdunidadecompl' || x === 'unidadecompl') };
      break;
    }
  }
  if (cab < 0) return { reconhecido: false, linhas, problemas };
  for (const bruta of (matriz || []).slice(cab + 1)) {
    const c = i => (i >= 0 ? String((bruta || [])[i] == null ? '' : bruta[i]).trim() : '');
    const atd = normalizarProntuario(c(col.atd));
    if (!atd) continue;
    const setor = c(col.setor);
    if (!setor) { problemas.push('atendimento ' + atd + ' sem setor'); continue; }
    const bruto = (bruta || [])[col.entrada];
    const entrada = col.entrada >= 0 ? normalizarData(typeof bruto === 'number' ? bruto : c(col.entrada)) : '';
    const compl = c(col.compl).replace(/^\.$/, '');
    const leito = [c(col.leito), compl].filter(Boolean).join('-');
    linhas.push({ Atendimento: atd, DataInternacao: entrada, Setor: setor, Leito: leito });
  }
  return { reconhecido: true, linhas, problemas };
}

/* Aplica a foto nos bancos (objetos mutáveis): SetorAtual/Leito da internação aberta do
   atendimento passam a ser os de HOJE; a passagem por setores (denominadores.passagem_setor)
   ganha história — mesmo setor: nada; setor novo: fecha a passagem aberta na data da foto e
   abre outra; atendimento que sumiu da foto: fecha a passagem aberta (saiu ou foi para fora
   do escopo). A primeira passagem de um atendimento começa na DATA DA FOTO, não na entrada:
   não sabemos onde ele esteve antes da primeira foto. Atendimento sem internação no banco: o
   censo 50023 só traz o movimento do dia, e quem internou num dia sem censo carregado nunca
   ganhava internação — sumia da lista do setor (27/11/2026: 47 de 263, 6 dos 27 do CTI). A foto
   não tem prontuário, mas o 2536 tem (gravado na passagem): com ele a internação é CRIADA, com
   a data de entrada da própria foto (= data da internação no censo, conferido 216/216). Sem
   prontuário em lugar nenhum, conta em `desconhecidos`. Devolve contagens. */
function aplicarFotoInternados(foto, dataFoto, bancos, usuario, agora) {
  const dia = String(dataFoto || '').slice(0, 10);
  const internacoes = ((bancos.pacientes || {}).internacoes) || [];
  const den = bancos.denominadores = bancos.denominadores || {};
  den.passagem_setor = den.passagem_setor || [];
  const porAtd = new Map();
  for (const i of internacoes) {
    const a = normalizarProntuario(i.Atendimento);
    if (!a) continue;
    /* Internação aberta vence; senão a mais recente. */
    const atual = porAtd.get(a);
    if (!atual || (!String(i.DataAlta || '').trim() && String(atual.DataAlta || '').trim())) porAtd.set(a, i);
  }
  const abertas = new Map();
  for (const p of den.passagem_setor) {
    if (!String(p.SaidaSetor || '').trim()) abertas.set(normalizarProntuario(p.Atendimento), p);
  }
  const gerarID = proximoID(den.passagem_setor, 'ID_Passagem', 'PAS');
  /* prontuário de cada atendimento: pelas internações já conhecidas (censo 50023/391) e pelo
     índice extra, se vier. As passagens do 2536 NÃO servem: a coluna "Prontuário" delas é o
     código da pessoa, não o prontuário (06/12/2026) — usá-la criou 138 internações e 4.607
     cadastros com o número errado. Atendimento que o censo ainda não trouxe entra com o
     prontuário provisório "AT-<atendimento>", que a unificação resolve quando o censo chegar. */
  const prontuarioDe = new Map(bancos.prontuarioPorAtendimento || []);
  for (const i of internacoes) {
    const a = normalizarProntuario(i.Atendimento), pr = normalizarProntuario(i.Prontuario);
    if (a && pr && !/^AT-/i.test(pr) && !prontuarioDe.has(a)) prontuarioDe.set(a, pr);
  }
  const codigoDe = new Map();
  for (const p of den.passagem_setor) {
    const a = normalizarProntuario(p.Atendimento), c = normalizarProntuario(p.CodigoPessoa);
    if (a && c && !codigoDe.has(a)) codigoDe.set(a, c);
  }
  const r = { internacoes: 0, setorAtualizado: 0, leitoAtualizado: 0, desconhecidos: 0, internacoesCriadas: 0, passagensNovas: 0, transferencias: 0, encerradas: 0 };
  const vistos = new Set();
  for (const f of foto || []) {
    const atd = normalizarProntuario(f.Atendimento);
    if (!atd || vistos.has(atd)) continue;
    if (categoriaDoSetor(f.Setor) === 'outro-estabelecimento') { r.outroEstabelecimento = (r.outroEstabelecimento || 0) + 1; continue; }
    vistos.add(atd);
    let i = porAtd.get(atd);
    /* 07/12/2026: internação só nasce do censo (50023/391) — a foto não cria mais internação para
       atendimento que o censo não trouxe (observação da emergência, RN, outro hospital); a passagem
       fica, para a localização, e o atendimento aparece como "sem internação" até o censo chegar */
    if (i) {
      r.internacoes++;
      if (String(i.SetorAtual || '').trim() !== f.Setor) { i.SetorAtual = f.Setor; r.setorAtualizado++; }
      if (f.Leito && String(i.Leito || '').trim() !== f.Leito) { i.Leito = f.Leito; r.leitoAtualizado++; }
    } else r.desconhecidos++;
    const aberta = abertas.get(atd);
    if (aberta && normalizarTexto(aberta.Setor) === normalizarTexto(f.Setor)) {
      if (f.Leito) aberta.Leito = f.Leito;
      continue;
    }
    if (aberta) { aberta.SaidaSetor = dia; r.transferencias++; }
    const nova = { ID_Passagem: gerarID(), Atendimento: atd, Setor: f.Setor, EntradaSetor: dia, SaidaSetor: '',
      CriadoPor: usuario || '', CriadoEm: agora || '', Prontuario: '', CodigoPessoa: codigoDe.get(atd) || '', Leito: f.Leito || '' };
    den.passagem_setor.push(nova);
    abertas.set(atd, nova);
    r.passagensNovas++;
  }
  for (const [atd, p] of abertas) {
    if (!vistos.has(atd) && !String(p.SaidaSetor || '').trim() && String(p.EntradaSetor || '').slice(0, 10) <= dia) {
      p.SaidaSetor = dia; r.encerradas++;
    }
  }
  return r;
}

/* ---- Reparo do código de pessoa do 2536 gravado como prontuário (06/12/2026) ----
   Até 06/12/2026 a coluna "Prontuário" do 2536 era lida como prontuário. Ela é OUTRO identificador
   do Tasy (provável código da pessoa física): nos 4.186 atendimentos comuns ao 2536 e ao 50023 o
   número era diferente em 100%. O engano entrou em passagem_setor.Prontuario, criou cadastro com
   esse número, deixou a foto 2396 criar internações com ele e, pelo atendimento, culturas,
   prescrições, IRAS e cirurgias herdaram o prontuário errado (banco de 04/12: 4.607 cadastros,
   138 internações, 108 culturas, 226 prescrições, 9 IRAS, 38 cirurgias).
   Reparo PURO, sobre os bancos em memória (o cartão de Configurações faz backup e grava):
   1. passagem_setor: Prontuario → CodigoPessoa (toda passagem veio do 2536 ou da foto);
   2. um número é CÓDIGO (e não prontuário) quando é código em alguma passagem e nunca foi
      prontuário de internação vinda do censo (CriadoPor sem "foto 2396");
   3. internação com código: outra internação do censo com o mesmo atendimento → funde nela;
      senão recebe o prontuário resolvido ou o provisório AT-<atendimento>;
   4. toda aba com coluna Prontuario (culturas, prescrições, IRAS, cirurgias, isolamentos, sepse,
      dispositivos, evoluções…) segue para o prontuário resolvido: pelo atendimento do próprio
      registro, ou pelo código → atendimentos das passagens → internação do censo;
   5. cadastro com código: removido se o prontuário resolvido já tem cadastro (copia nome/sexo/
      telefone que faltem), renumerado se não tem, mantido como PENDENTE se não resolveu —
      a contagem de pendentes diz para rodar de novo depois de importar 50023/391.
   Devolve contagens, `pendentes` e `exemplos` (só números, nunca nome). */
function repararCodigoPessoa(bancos) {
  const np = normalizarProntuario;
  const pac = bancos.pacientes = bancos.pacientes || {};
  pac.pacientes = pac.pacientes || []; pac.internacoes = pac.internacoes || [];
  const den = bancos.denominadores = bancos.denominadores || {};
  den.passagem_setor = den.passagem_setor || [];
  const r = { passagensMovidas: 0, internacoesFundidas: 0, internacoesRenumeradas: 0, internacoesProvisorias: 0,
    cadastrosRemovidos: 0, cadastrosRenumerados: 0, cadastrosPendentes: 0, registros: {}, registrosPendentes: 0, codigos: 0, exemplos: [] };
  const ex = t => { if (r.exemplos.length < 12) r.exemplos.push(t); };
  /* prontuários do censo (internações que não nasceram da foto) e o prontuário de cada atendimento */
  const daFoto = i => /foto 2396/i.test(String(i.CriadoPor || ''));
  const prontCenso = new Set(pac.internacoes.filter(i => !daFoto(i)).map(i => np(i.Prontuario)).filter(v => v && !/^AT-/i.test(v)));
  const censoDoAtd = new Map();
  for (const i of pac.internacoes) { const a = np(i.Atendimento), pr = np(i.Prontuario); if (a && pr && !daFoto(i) && !/^AT-/i.test(pr) && !censoDoAtd.has(a)) censoDoAtd.set(a, pr); }
  /* 1. passagens: Prontuario é código quando difere do censo do mesmo atendimento, ou quando não
     é prontuário de censo nenhum e a passagem é da era do 2536 (out/2026+). Passagens antigas
     vindas dos PDFs de transferência trazem prontuário verdadeiro e ficam como estão. */
  const eraDo2536 = p => String(p.CriadoEm || '').slice(0, 7) >= '2026-10' || String(p.EntradaSetor || '').slice(0, 7) >= '2026-10';
  for (const p of den.passagem_setor) {
    const v = np(p.Prontuario);
    if (!v) continue;
    const censo = censoDoAtd.get(np(p.Atendimento));
    const ehCod = censo ? censo !== v : (!prontCenso.has(v) && eraDo2536(p));
    if (ehCod) { if (!np(p.CodigoPessoa)) p.CodigoPessoa = v; p.Prontuario = ''; r.passagensMovidas++; }
  }
  /* 2. códigos = o que foi para CodigoPessoa e nunca foi prontuário do censo */
  const codigos = new Set(den.passagem_setor.map(p => np(p.CodigoPessoa)).filter(v => v && !prontCenso.has(v)));
  r.codigos = codigos.size;
  if (!codigos.size) return r;
  const ehCodigo = v => codigos.has(np(v));
  /* atendimento → prontuário do censo; código → atendimentos */
  const prontDoAtd = new Map();
  for (const i of pac.internacoes) {
    const a = np(i.Atendimento), pr = np(i.Prontuario);
    if (a && pr && !ehCodigo(pr) && !/^AT-/i.test(pr) && !prontDoAtd.has(a)) prontDoAtd.set(a, pr);
  }
  const atdsDoCodigo = new Map();
  const liga = (c, a) => { if (!c || !a) return; if (!atdsDoCodigo.has(c)) atdsDoCodigo.set(c, new Set()); atdsDoCodigo.get(c).add(a); };
  for (const p of den.passagem_setor) if (ehCodigo(p.CodigoPessoa)) liga(np(p.CodigoPessoa), np(p.Atendimento));
  for (const i of pac.internacoes) if (ehCodigo(i.Prontuario)) liga(np(i.Prontuario), np(i.Atendimento));
  const resolvido = new Map();     /* código → prontuário do censo (único) ou '' */
  for (const [c, atds] of atdsDoCodigo) {
    const ps = new Set([...atds].map(a => prontDoAtd.get(a)).filter(Boolean));
    resolvido.set(c, ps.size === 1 ? [...ps][0] : '');
    if (ps.size > 1) ex(`código ${c} liga a ${ps.size} prontuários do censo (${[...ps].join(', ')}) — mantido pendente`);
  }
  /* provisório AT-<atendimento> (foto, cirurgia sem censo) resolve pelo próprio atendimento */
  const provisorio = v => /^AT-\d+$/i.test(np(v));
  const alvo = v => ehCodigo(v) || provisorio(v);
  const prontDe = (v, atendimento) => prontDoAtd.get(np(atendimento)) || (provisorio(v) ? prontDoAtd.get(np(v).slice(3)) : resolvido.get(np(v))) || '';
  /* 3. internações com código ou provisórias */
  const porAtdCenso = new Map();
  for (const i of pac.internacoes) { const a = np(i.Atendimento); if (a && !alvo(i.Prontuario)) porAtdCenso.set(a, i); }
  const manter = [];
  for (const i of pac.internacoes) {
    if (!alvo(i.Prontuario)) { manter.push(i); continue; }
    const a = np(i.Atendimento), real = porAtdCenso.get(a);
    if (real) {
      for (const k of ['SetorAtual', 'Leito']) if (!String(real[k] || '').trim() && String(i[k] || '').trim()) real[k] = i[k];
      r.internacoesFundidas++; ex(`internação ${i.ID_Internacao} (atendimento ${a}) fundida na ${real.ID_Internacao}`);
      continue;
    }
    const pr = prontDe(i.Prontuario, a);
    if (pr) { r.internacoesRenumeradas++; i.Prontuario = pr; }
    else if (a && !provisorio(i.Prontuario)) { r.internacoesProvisorias++; i.Prontuario = 'AT-' + a; }
    manter.push(i);
  }
  pac.internacoes = manter;
  /* 4. demais abas com Prontuario */
  for (const [nomeBanco, banco] of Object.entries(bancos)) {
    if (!banco || typeof banco !== 'object') continue;
    for (const [aba, linhas] of Object.entries(banco)) {
      if (!Array.isArray(linhas) || (nomeBanco === 'pacientes' && (aba === 'pacientes' || aba === 'internacoes')) || (nomeBanco === 'denominadores' && aba === 'passagem_setor')) continue;
      if (!linhas.some(l => l && Object.prototype.hasOwnProperty.call(l, 'Prontuario'))) continue;
      let n = 0;
      for (const l of linhas) {
        if (!l || !alvo(l.Prontuario)) continue;
        const pr = prontDe(l.Prontuario, l.Atendimento);
        if (pr) { l.Prontuario = pr; n++; } else if (ehCodigo(l.Prontuario)) r.registrosPendentes++;
      }
      if (n) r.registros[nomeBanco + '.' + aba] = n;
    }
  }
  /* 5. cadastro */
  const porPront = new Map(pac.pacientes.map(p => [np(p.Prontuario), p]));
  const ficam = [];
  /* prontuários referenciados em alguma aba (fora cadastro/internações): um cadastro-código sem
     censo E sem nenhum registro ligado é só ruído da emergência/ambulatório — sai */
  const referenciados = new Set();
  for (const [nomeBanco, banco] of Object.entries(bancos)) {
    if (!banco || typeof banco !== 'object') continue;
    for (const [aba, linhas] of Object.entries(banco)) {
      if (!Array.isArray(linhas) || (nomeBanco === 'pacientes' && aba === 'pacientes') || (nomeBanco === 'denominadores' && aba === 'passagem_setor')) continue;
      for (const l of linhas) { const v = l && np(l.Prontuario); if (v) referenciados.add(v); }
    }
  }
  r.cadastrosSemUso = 0;
  for (const p of pac.pacientes) {
    /* só cadastro nascido na era do 2536 (out/2026+) pode ser código; os antigos ficam */
    if (!alvo(p.Prontuario) || (ehCodigo(p.Prontuario) && String(p.CriadoEm || '').slice(0, 7) < '2026-10')) { ficam.push(p); continue; }
    const pr = prontDe(p.Prontuario, '');
    if (!pr) {
      if (ehCodigo(p.Prontuario)) { if (referenciados.has(np(p.Prontuario))) { r.cadastrosPendentes++; ficam.push(p); } else r.cadastrosSemUso++; }
      else ficam.push(p);
      continue;
    }
    const real = porPront.get(pr);
    if (real && real !== p) {
      for (const k of ['Nome', 'Sexo', 'Telefone', 'DataNascimento']) if (!String(real[k] || '').trim() && String(p[k] || '').trim()) real[k] = p[k];
      r.cadastrosRemovidos++;
    } else { p.Prontuario = pr; porPront.set(pr, p); r.cadastrosRenumerados++; ficam.push(p); }
  }
  pac.pacientes = ficam;
  return r;
}


/* ---- Reconciliação das INTERNAÇÕES pelas passagens (05/12/2026) ----
   Achado na auditoria do banco de 04/12/2026: 1.991 de 2.396 internações "abertas" não estavam
   mais no hospital (nenhum relatório da rotina traz a alta), e a data de internação gravada pela
   foto era o dia da foto, não a chegada — 260 cirurgias ficavam "antes" da internação e 243 "depois"
   de uma alta registrada cedo demais. Regras, só com o que as passagens já provam:
   1. DATA DE INTERNAÇÃO: nunca depois da primeira passagem do atendimento — se a passagem
      começa antes, a internação passa a começar nela (a foto chegou atrasada).
   2. ALTA ADIADA: alta registrada ANTES da última passagem fechada do atendimento é cedo
      demais → alta = saída dessa passagem.
   3. ALTA INFERIDA pela saída: internação sem alta cuja última passagem do 2536 está FECHADA
      (saída com hora), sem passagem posterior, saída há ≥ 2 dias (margem para o export
      seguinte) → alta = essa saída, Desfecho "Alta (inferida: saída da última unidade)".
   4. ALTA INFERIDA pela ausência: sem alta, sem saída registrada, última presença (foto ou
      passagem) há ≥ 7 dias — ou ≥ 3 dias quando o mesmo prontuário já tem internação
      POSTERIOR — → alta = último dia visto, Desfecho "Alta (inferida: ausente do censo)".
   1b. CIRURGIA: cirurgia do mesmo atendimento antes da data de internação → a internação
      passa a começar na cirurgia (opcoes.cirurgias).
   Óbito registrado não muda. Internação sem passagem alguma não muda. Idempotente.
   Devolve { internacoes, dataInternacaoCorrigida, altasAdiadas, altasPorSaida, altasPorAusencia,
   exemplos }. */
const ALTA_INFERIDA_SAIDA = 'Alta (inferida: saída da última unidade)';
const ALTA_INFERIDA_AUSENCIA = 'Alta (inferida: ausente do censo)';
function reconciliarInternacoes(internacoes, passagens, opcoes) {
  const op = opcoes || {};
  const hoje = /^\d{4}-\d{2}-\d{2}/.test(String(op.hoje || '')) ? String(op.hoje).slice(0, 10) : new Date().toISOString().slice(0, 10);
  const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const d10 = v => String(v || '').slice(0, 10);
  const ehISO = v => /^\d{4}-\d{2}-\d{2}/.test(String(v || ''));
  const r = { dataInternacaoCorrigida: 0, altasAdiadas: 0, altasPorSaida: 0, altasPorAusencia: 0, exemplos: [] };
  const porAtd = new Map();
  for (const p of (passagens || [])) {
    if (!ehISO(p.EntradaSetor)) continue;
    const a = normalizarProntuario(p.Atendimento); if (!a) continue;
    if (!porAtd.has(a)) porAtd.set(a, []);
    porAtd.get(a).push(p);
  }
  for (const lista of porAtd.values()) lista.sort((x, y) => String(x.EntradaSetor).localeCompare(String(y.EntradaSetor)));
  /* internações posteriores do mesmo prontuário (para a regra 4) */
  const porPront = new Map();
  for (const i of (internacoes || [])) { const k = normalizarProntuario(i.Prontuario); if (!k) continue; if (!porPront.has(k)) porPront.set(k, []); porPront.get(k).push(d10(i.DataInternacao)); }
  const cirPorAtd = new Map();
  for (const c of (op.cirurgias || [])) { const a = normalizarProntuario(c.Atendimento); const d = d10(c.DataCirurgia); if (!a || !ehISO(d)) continue; if (!cirPorAtd.has(a) || d < cirPorAtd.get(a)) cirPorAtd.set(a, d); }
  const saida = (internacoes || []).map(i => {
    const atd = normalizarProntuario(i.Atendimento);
    const lista = porAtd.get(atd);
    const n = { ...i };
    const adm = d10(n.DataInternacao);
    /* 1b: cirurgia do atendimento antes da internação */
    const cir = cirPorAtd.get(atd);
    if (cir && ehISO(adm) && cir < adm) { n.DataInternacao = cir; r.dataInternacaoCorrigida++; if (r.exemplos.length < 12) r.exemplos.push(`${n.Atendimento}: internação ${adm} → ${cir} (cirurgia do atendimento)`); }
    if (!lista || !lista.length) return (n.DataInternacao !== i.DataInternacao) ? n : i;
    const primeira = d10(lista[0].EntradaSetor);
    /* 1 */
    if (ehISO(d10(n.DataInternacao)) && primeira < d10(n.DataInternacao)) { const antes = d10(n.DataInternacao); n.DataInternacao = primeira; r.dataInternacaoCorrigida++; if (r.exemplos.length < 12) r.exemplos.push(`${n.Atendimento}: internação ${antes} → ${primeira} (1ª passagem)`); }
    const ultima = lista[lista.length - 1];
    const ultimaSaida = String(ultima.SaidaSetor || '').trim() ? d10(ultima.SaidaSetor) : '';
    const ultimaPresenca = lista.reduce((m, p) => { const e = d10(p.EntradaSetor), s = String(p.SaidaSetor || '').trim() ? d10(p.SaidaSetor) : ''; return [m, e, s].filter(Boolean).sort().pop(); }, '');
    const temAlta = ehISO(n.DataAlta);
    if (n.Obito === 'S' && temAlta) return n;
    /* 2 — só para alta SEM desfecho do Tasy ou inferida aqui: a alta que veio do 391/50023 é a
       oficial e não se mexe (07/12/2026: a regra adiava 601 altas reais por passagens fechadas depois) */
    const altaDoTasy = String(n.Desfecho || '').trim() && !/^alta \(inferida/i.test(String(n.Desfecho));
    if (temAlta && ultimaSaida && !altaDoTasy && d10(n.DataAlta) < ultimaSaida) { if (r.exemplos.length < 12) r.exemplos.push(`${n.Atendimento}: alta ${d10(n.DataAlta)} → ${ultimaSaida} (última passagem fechada)`); n.DataAlta = ultimaSaida; r.altasAdiadas++; return n; }
    if (temAlta) return n;
    /* 3 */
    const fechadaComHora = ultimaSaida && _temHora(ultima.SaidaSetor);
    if (fechadaComHora && dias(ultimaSaida, hoje) >= 2) {
      n.DataAlta = ultimaSaida; if (!String(n.Desfecho || '').trim()) n.Desfecho = ALTA_INFERIDA_SAIDA; r.altasPorSaida++;
      if (r.exemplos.length < 12) r.exemplos.push(`${n.Atendimento}: sem alta → ${ultimaSaida} (saída da última unidade)`);
      return n;
    }
    /* 4 */
    if (ultimaPresenca) {
      const posterior = (porPront.get(normalizarProntuario(n.Prontuario)) || []).some(d => d > d10(n.DataInternacao) && d > ultimaPresenca);
      const limite = posterior ? 3 : 7;
      if (dias(ultimaPresenca, hoje) >= limite) {
        n.DataAlta = ultimaPresenca; if (!String(n.Desfecho || '').trim()) n.Desfecho = ALTA_INFERIDA_AUSENCIA; r.altasPorAusencia++;
        if (r.exemplos.length < 12) r.exemplos.push(`${n.Atendimento}: sem alta → ${ultimaPresenca} (ausente do censo há ${dias(ultimaPresenca, hoje)} d${posterior ? ', reinternou' : ''})`);
      }
    }
    return n;
  });
  return { internacoes: saida, ...r };
}

/* ---- Reconciliação das passagens por setor (pedido de 18/10/2026) ----
   Duas fontes alimentam denominadores.passagem_setor: a FOTO diária dos internados (2396), que
   só sabe o DIA ("2026-10-07"), e a MOVIMENTAÇÃO de pacientes (2536), com entrada e saída por
   unidade COM HORA ("2026-10-07 14:32:10"). Até aqui o 2536 só acrescentava, e a mesma estada
   ficava duas vezes (no banco de 17/10: 1.724 passagens da foto cobertas pelo 2536), além de
   passagens abertas esquecidas e linhas inválidas de uma importação com colunas trocadas
   (setor = código "54", entrada = número do Excel). Regras:
   1. inválida (entrada sem data ISO ou setor só com dígitos) sai;
   2. repetida exata (atendimento + setor + entrada) fica uma;
   3. no período coberto pelo 2536 de um atendimento (1ª entrada até a última saída), as
      passagens da FOTO desse atendimento saem — o 2536 é mais preciso; depois do período, a
      foto continua valendo. Passagem do 2536 ABERTA só diz "ainda estava lá quando o relatório
      foi exportado": a cobertura vai até a data do export (a maior data do 2536 no banco), e
      a foto de um dia posterior com outro setor é transferência real e fica (no dia do export,
      só sai a foto do MESMO setor);
   4. passagem aberta com outra passagem POSTERIOR do mesmo atendimento é fechada na entrada da
      seguinte; aberta de internação com alta (e sem outra internação aberta com o mesmo
      atendimento) é fechada na alta.
   Devolve { passagens, invalidas, repetidas, cobertasPelo2536, fechadasPorPosterior,
   fechadasPorAlta }. Não muda nada do que não se encaixa nas regras. */
const _temHora = v => /\d{2}:\d{2}/.test(String(v || ''));
function reconciliarPassagens(passagens, internacoes) {
  const r = { invalidas: 0, repetidas: 0, cobertasPelo2536: 0, fechadasPorPosterior: 0, fechadasPorAlta: 0 };
  const validas = [];
  const vistas = new Set();
  for (const p of (passagens || [])) {
    const ent = String(p.EntradaSetor || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}/.test(ent) || /^\d+$/.test(String(p.Setor || '').trim()) || !String(p.Setor || '').trim()) { r.invalidas++; continue; }
    const k = normalizarProntuario(p.Atendimento) + '|' + normalizarTexto(p.Setor) + '|' + ent;
    if (vistas.has(k)) { r.repetidas++; continue; }
    vistas.add(k);
    validas.push(p);
  }
  const porAtd = new Map();
  for (const p of validas) {
    const a = normalizarProntuario(p.Atendimento);
    if (!porAtd.has(a)) porAtd.set(a, []);
    porAtd.get(a).push(p);
  }
  /* data do export do 2536 = a maior data (entrada ou saída) entre as passagens com hora */
  let corte2536 = '';
  /* só datas COM hora (do próprio 2536): a saída que esta função preenche não muda o corte */
  for (const p of validas) if (_temHora(p.EntradaSetor)) {
    for (const v of [p.EntradaSetor, p.SaidaSetor]) { const d = String(v || '').slice(0, 10); if (_temHora(v) && d > corte2536) corte2536 = d; }
  }
  const saida = [];
  for (const [, lista] of porAtd) {
    const do2536 = lista.filter(p => _temHora(p.EntradaSetor));
    let manter = lista;
    if (do2536.length) {
      const ini = do2536.map(p => String(p.EntradaSetor).slice(0, 10)).sort()[0];
      const abertas2536 = do2536.filter(p => !String(p.SaidaSetor || '').trim());
      const fim = abertas2536.length ? corte2536 : do2536.map(p => String(p.SaidaSetor).slice(0, 10)).sort().pop();
      /* no último dia coberto, só sai a foto do MESMO setor que o 2536 tinha naquele dia — foto
         de outro setor nesse dia é a transferência seguinte */
      const setoresNoFim = new Set(do2536.filter(p => !String(p.SaidaSetor || '').trim() || String(p.SaidaSetor).slice(0, 10) === fim).map(p => normalizarTexto(p.Setor)));
      manter = lista.filter(p => {
        if (_temHora(p.EntradaSetor)) return true;
        const d = String(p.EntradaSetor).slice(0, 10);
        const coberta = d >= ini && (d < fim || (d === fim && setoresNoFim.has(normalizarTexto(p.Setor))));
        if (coberta) { r.cobertasPelo2536++; return false; }
        return true;
      });
    }
    manter.sort((x, y) => String(x.EntradaSetor).localeCompare(String(y.EntradaSetor)));
    for (let i = 0; i < manter.length; i++) {
      const p = manter[i];
      if (String(p.SaidaSetor || '').trim()) continue;
      const prox = manter.slice(i + 1).find(o => String(o.EntradaSetor).slice(0, 10) > String(p.EntradaSetor).slice(0, 10)
        || (_temHora(o.EntradaSetor) && String(o.EntradaSetor) > String(p.EntradaSetor)));
      if (prox) { p.SaidaSetor = prox.EntradaSetor; r.fechadasPorPosterior++; }
    }
    saida.push(...manter);
  }
  /* aberta de internação já com alta */
  const altaPorAtd = new Map(), abertaPorAtd = new Set();
  for (const i of (internacoes || [])) {
    const a = normalizarProntuario(i.Atendimento);
    if (!a) continue;
    if (!String(i.DataAlta || '').trim()) abertaPorAtd.add(a);
    else if (/^\d{4}-/.test(String(i.DataAlta))) { const d = String(i.DataAlta).slice(0, 10); if (!altaPorAtd.has(a) || d > altaPorAtd.get(a)) altaPorAtd.set(a, d); }
  }
  for (const p of saida) {
    const a = normalizarProntuario(p.Atendimento);
    if (String(p.SaidaSetor || '').trim() || abertaPorAtd.has(a) || !altaPorAtd.has(a)) continue;
    const alta = altaPorAtd.get(a);
    if (alta >= String(p.EntradaSetor).slice(0, 10)) { p.SaidaSetor = alta; r.fechadasPorAlta++; }
  }
  /* ordem estável: como estava (por ID) */
  const ordem = new Map((passagens || []).map((p, i) => [p, i]));
  saida.sort((x, y) => ordem.get(x) - ordem.get(y));
  return { passagens: saida, ...r };
}

/* ---- Quem está internado AGORA (04/10/2026) ----
   "Internação sem alta" não é confiável: o censo (50023) abre internações e nem sempre as
   fecha — no banco real havia 747 abertas para ~200 leitos. A fonte confiável é a última
   foto dos internados (2396): a passagem de setor ABERTA em denominadores.passagem_setor.
   Devolve uma internação por atendimento presente na última foto, com o setor da passagem
   (o mais atual) e o leito da internação. Atendimento da foto SEM internação no banco não some
   mais (27/11/2026): entra com o prontuário e o leito da passagem, marcado `_semInternacao`,
   para o leito não aparecer vazio. Sem passagens (foto nunca importada), cai nas internações
   sem alta. */
function internadosAgora(bancos) {
  const internacoes = (((bancos || {}).pacientes || {}).internacoes || []);
  const passagens = (((bancos || {}).denominadores || {}).passagem_setor || []);
  const abertas = passagens.filter(p => !String(p.SaidaSetor || '').trim());
  if (!abertas.length) return internacoes.filter(i => !String(i.DataAlta || '').trim());
  const porAtd = new Map();
  for (const i of internacoes) {
    const a = normalizarProntuario(i.Atendimento);
    if (!a) continue;
    const atual = porAtd.get(a);
    /* Internação aberta vence; senão a mais recente. */
    if (!atual || (!String(i.DataAlta || '').trim() && String(atual.DataAlta || '').trim())
      || (String(i.DataInternacao || '') > String(atual.DataInternacao || '') && !!String(atual.DataAlta || '').trim() === !!String(i.DataAlta || '').trim())) porAtd.set(a, i);
  }
  const saida = [];
  const vistos = new Set();
  for (const p of abertas) {
    const a = normalizarProntuario(p.Atendimento);
    if (!a || vistos.has(a) || categoriaDoSetor(p.Setor) === 'outro-estabelecimento') continue;
    vistos.add(a);
    const i = porAtd.get(a);
    if (!i) {
      saida.push({ Atendimento: a, Prontuario: normalizarProntuario(p.Prontuario), DataInternacao: '', DataAlta: '',
        SetorAtual: String(p.Setor || '').trim(), Leito: String(p.Leito || '').trim(), _semInternacao: true });
      continue;
    }
    /* leito da PASSAGEM aberta (foto do dia) vence o da internação: o 50023 por período e o 391
       regravam na internação o leito de ENTRADA (emergência) ou o da alta — na aba UTI apareciam
       leitos que não existem (07/12/2026) */
    saida.push({ ...i, SetorAtual: String(p.Setor || i.SetorAtual || '').trim(), Leito: String(p.Leito || i.Leito || '').trim() });
  }
  return saida;
}

/* Competência (AAAA-MM) a partir do NOME do arquivo. Relatório mensal agregado costuma
   não trazer data nenhuma na tabela — o mês está só no nome ("Censo 012026.csv",
   "antibioticos 07-2026.xls", "Infecções 2026-03.xls"). Sem isso, dois meses diferentes
   entrariam como a mesma linha e um sobrescreveria o outro. */
function competenciaDoNome(nomeArquivo) {
  const nome = String(nomeArquivo == null ? '' : nomeArquivo).replace(/\.[^.]+$/, '');
  const limite = new Date().getUTCFullYear() + 1;
  const valida = (mes, ano) => (mes >= 1 && mes <= 12 && ano >= 2000 && ano <= limite)
    ? `${ano}-${String(mes).padStart(2, '0')}` : '';
  /* AAAA-MM / AAAA_MM / AAAAMM (ano na frente) */
  let m = /(20\d{2})[-_.\s]?(0[1-9]|1[0-2])(?!\d)/.exec(nome);
  if (m) { const r = valida(Number(m[2]), Number(m[1])); if (r) return r; }
  /* MMAAAA colado, ou MM-AAAA / MM.AAAA / MM AAAA */
  m = /(?<!\d)(0[1-9]|1[0-2])[-_.\s]?(20\d{2})(?!\d)/.exec(nome);
  if (m) { const r = valida(Number(m[1]), Number(m[2])); if (r) return r; }
  return '';
}

/* ---- Parecer do infectologista embutido no relatório de prescrições ----
   Alguns serviços entregam prescrição e parecer na MESMA linha. O que o infectologista
   escreve como conduta ("Concorda com o prescrito") vira o par avaliação+recomendação da
   fila de stewardship. Conduta desconhecida NÃO é inventada: fica só no texto do parecer,
   para quem revisa decidir. */
const CONDUTA_INFECTO = [
  [/concorda|de acordo|mantem|manter|adequad/, { Avaliacao: 'Correto', Recomendacao: 'Manter' }],
  [/veta|suspend|interromp|contraindic/, { Avaliacao: 'Incorreto', Recomendacao: 'Suspender' }],
  [/sugerenova|novamedicacao|troca|modific|substitu/, { Avaliacao: 'Parcialmente correto', Recomendacao: 'Modificar' }],
  [/descalon/, { Avaliacao: 'Parcialmente correto', Recomendacao: 'Descalonar' }],
  [/ajustadose|ajustardose|corrigirdose/, { Avaliacao: 'Parcialmente correto', Recomendacao: 'Ajustar dose' }]
];
function condutaDoInfectologista(texto) {
  const n = normalizarTexto(texto);
  if (!n) return null;
  for (const [padrao, par] of CONDUTA_INFECTO) if (padrao.test(n)) return par;
  return null;
}

/* Monta a linha da aba `avaliacoes` a partir de um registro de prescrição que trouxe o
   parecer junto. Devolve null quando não há parecer nenhum — prescrição sem avaliação
   não deve virar avaliação vazia. */
function avaliacaoDaPrescricao(registro, idPrescricao, agora) {
  const definicao = String((registro || {}).DefinicaoInfecto || '').trim();
  const avaliador = String((registro || {}).Avaliador || '').trim();
  const data = String((registro || {}).DataAvaliacao || '').trim();
  const observacao = String((registro || {}).ObservacaoAvaliacao || '').trim();
  if (!definicao && !avaliador && !data) return null;
  const conduta = condutaDoInfectologista(definicao) || { Avaliacao: '', Recomendacao: '' };
  return {
    ID_Prescricao: idPrescricao,
    Prontuario: normalizarProntuario(registro.Prontuario),
    Antibiotico: registro.Antibiotico || '',
    Indicacao: registro.Indicacao || '',
    Topografia: registro.Topografia || '',
    OrigemInfeccao: registro.OrigemInfeccao || '',
    Avaliacao: conduta.Avaliacao,
    Recomendacao: conduta.Recomendacao,
    /* O texto original entra sempre: é ele que sustenta a conduta e permite conferir. */
    ParecerTexto: [definicao, observacao].filter(Boolean).join(' — '),
    Avaliador: avaliador,
    DataDados: String(data).slice(0, 10),
    CriadoEm: agora
  };
}

/* Resultado do LACEN em uma linha, para o cartão da cultura e a ficha do paciente (18/12/2026).
   Vazio quando nada foi registrado. Só descreve: os alertas e o perfil continuam usando o laudo
   do hospital (Microrganismo / MecanismoResistencia). */
const CAMPOS_LACEN = ['LacenDataLaudo', 'LacenMicrorganismo', 'LacenResistencia', 'LacenMecanismoFenotipico', 'LacenMecanismoGenotipico', 'LacenObservacao'];
function temResultadoLacen(cultura) {
  return CAMPOS_LACEN.some(c => String((cultura || {})[c] || '').trim());
}
function resumoLacen(cultura) {
  if (!temResultadoLacen(cultura)) return '';
  const v = c => String(cultura[c] || '').trim();
  const data = v('LacenDataLaudo').slice(0, 10).split('-').reverse().join('/');
  const partes = [
    v('LacenMicrorganismo'),
    v('LacenResistencia') ? 'resistência: ' + v('LacenResistencia') : '',
    v('LacenMecanismoFenotipico') ? 'mecanismo fenotípico: ' + v('LacenMecanismoFenotipico') : '',
    v('LacenMecanismoGenotipico') ? 'mecanismo genotípico: ' + v('LacenMecanismoGenotipico') : '',
    v('LacenObservacao')].filter(Boolean);
  /* identificação do LACEN diferente da do hospital merece ser vista */
  const difere = v('LacenMicrorganismo') && String(cultura.Microrganismo || '').trim()
    && normalizarTexto(v('LacenMicrorganismo')) !== normalizarTexto(cultura.Microrganismo);
  return 'LACEN' + (data ? ' (laudo de ' + data + ')' : '') + ': ' + (partes.join(' · ') || 'registrado')
    + (difere ? ' — identificação diferente da do hospital (' + String(cultura.Microrganismo).trim() + ')' : '');
}

/* O campo de mecanismo/gene também carrega o resultado NEGATIVO da pesquisa ("negativo",
   "não detectável", "NA"). Guardar isso como mecanismo faria a cultura contar como
   multirresistente no painel e nas pendências de isolamento — o oposto do que o laudo diz. */
const MECANISMO_AUSENTE = /^(na|nao|n|neg|negativo|negativa|naodetectavel|naodetectado|naodetectada|indetectavel|ausente|semmecanismo|semresistencia)$/;
function mecanismoCanonico(valor) {
  const bruto = String(valor == null ? '' : valor).trim();
  if (!bruto) return '';
  /* normalizarTexto tira pontuação: "?" e "---" chegam aqui como string vazia — são
     marcas de "não informado", não mecanismo. */
  const n = normalizarTexto(bruto);
  if (!n) return '';
  return MECANISMO_AUSENTE.test(n) ? '' : bruto;
}

/* Resultado por extenso, como o laboratório escreve na sequência contínua. */
const RESULTADO_POR_EXTENSO = /(sens[ií]ve(l|is)|resistentes?|intermedi[áa]ri[oa]s?)/gi;
/* Cabeçalho que alguns laboratórios repetem dentro do próprio campo. */
const CABECALHO_ANTIBIOGRAMA = /^\s*antibiograma\b[^A-ZÀ-Ú]*(antimicrobianos?)?\s*(classifica[çc][ãa]o\s*\/?\s*categoria)?\s*(mic\b)?\s*/i;

/* Remonta o antibiograma a partir de um campo de texto único. Aceita os três jeitos
   que os laboratórios escrevem:
     "Amicacina: S; Gentamicina - Resistente; Meropenem R"     (um par por trecho)
     "Resistente: Amicacina, Cefepima | Sensível: Meropenem"   (um rótulo para uma lista)
     "Ampicilina Sensível Ciprofloxacino Resistente ..."       (sequência contínua, sem
       separador — o nome do antibiótico é o que vem ANTES de cada resultado; nomes de
       várias palavras como "Estreptomicina de Alto Nível" saem inteiros) */
function extrairAntibiogramaTexto(texto) {
  let s = String(texto == null ? '' : texto).trim();
  if (!s) return [];

  /* Sequência contínua: dois ou mais resultados por extenso e nenhum separador forte.
     Só ':' conta como separador — '=' aparece nas CIM ("<=8", ">=16") e não separa nada. */
  const semSeparador = !/[;|\n:]/.test(s);
  const ocorrencias = s.match(RESULTADO_POR_EXTENSO) || [];
  if (semSeparador && ocorrencias.length >= 2) {
    const itens = [];
    const vistos = new Set();
    let resto = s.replace(CABECALHO_ANTIBIOGRAMA, '');
    let ultimo = 0;
    RESULTADO_POR_EXTENSO.lastIndex = 0;
    let m;
    while ((m = RESULTADO_POR_EXTENSO.exec(resto)) !== null) {
      /* Alguns laboratórios intercalam a CIM depois do resultado ("Amicacina Sensível <=8
         Cefepime Resistente >16") — ela gruda no começo do PRÓXIMO nome e precisa sair. */
      const nome = resto.slice(ultimo, m.index)
        .replace(/^[\s\-–,;]+|[\s\-–,;.]+$/g, '')
        .replace(/^(mic\b\s*)?([<>]=?\s*)?\d+([.,]\d+)?\s*/i, '')
        .trim();
      ultimo = m.index + m[0].length;
      const resultado = normalizarValorAntibiograma(m[0]);
      const chave = normalizarTexto(nome);
      if (!chave || vistos.has(chave) || !['S', 'R', 'I'].includes(resultado)) continue;
      vistos.add(chave);
      itens.push({ Antibiotico: nome, Resultado: resultado });
    }
    if (itens.length) return itens;
  }
  const itens = [];
  const vistos = new Set();
  const acrescentar = (nome, resultado) => {
    nome = String(nome).replace(/^[\s\-–,;]+|[\s\-–,;.]+$/g, '').trim();
    if (!nome || !['S', 'R', 'I'].includes(resultado)) return;
    const chave = normalizarTexto(nome);
    if (!chave || vistos.has(chave)) return;
    vistos.add(chave);
    itens.push({ Antibiotico: nome, Resultado: resultado });
  };

  /* Divide primeiro nos separadores fortes; a vírgula só separa quando não há nenhum deles
     (senão "Piperacilina + Tazobactam" e afins continuariam inteiros, mas "A, B, C" não). */
  const separadorForte = /[;|\n]/.test(s) ? /[;|\n]+/ : null;
  for (const bloco of (separadorForte ? s.split(separadorForte) : [s])) {
    const t = bloco.trim();
    if (!t) continue;
    /* Rótulo aplicado a uma lista: "Resistente: A, B, C" */
    const comRotulo = /^(.+?)\s*[:=]\s*(.+)$/.exec(t);
    const rotulo = comRotulo ? normalizarValorAntibiograma(comRotulo[1]) : null;
    if (comRotulo && ['S', 'R', 'I'].includes(rotulo)) {
      comRotulo[2].split(',').forEach(nome => acrescentar(nome, rotulo));
      continue;
    }
    /* Senão, cada trecho separado por vírgula é um par antibiótico→resultado. */
    for (const parte of (separadorForte ? [t] : t.split(','))) {
      const p = parte.trim();
      if (!p) continue;
      const comSinal = /^(.+?)\s*[:=]\s*(.+)$/.exec(p);
      if (comSinal) {
        acrescentar(comSinal[1], normalizarValorAntibiograma(comSinal[2].trim().replace(/\.$/, '')));
        continue;
      }
      const m = /^(.+?)[\s\-–]+([A-Za-zÀ-ú]+)\.?$/.exec(p);
      if (m) acrescentar(m[1], normalizarValorAntibiograma(m[2]));
    }
  }
  return itens;
}

/* Escreve o antibiograma num campo de texto só, para o banco guardar os dois formatos.
   Ex.: [{Amicacina,S},{Cefepima,R}] → "Sensível: Amicacina | Resistente: Cefepima" */
const ROTULO_ANTIBIOGRAMA = { S: 'Sensível', I: 'Intermediário', R: 'Resistente' };
function textoAntibiograma(itens) {
  const grupos = { S: [], I: [], R: [] };
  (itens || []).forEach(i => { if (grupos[i.Resultado]) grupos[i.Resultado].push(i.Antibiotico); });
  return ['S', 'I', 'R']
    .filter(r => grupos[r].length)
    .map(r => ROTULO_ANTIBIOGRAMA[r] + ': ' + grupos[r].join(', '))
    .join(' | ');
}

/* Converte a classificação escrita no relatório de origem para a lista canônica do app.
   Devolve '' quando não reconhece (o valor original fica no campo, para revisão). */
/* Quando a coluna de classificação é texto livre — a CCIH escreve o MOTIVO, não a classe
   ("ADMISSÃO PIELONEFRITE", "CULTURA VIGILANCIA SEMANAL UTI", "ATENDIMENTO PA") — o
   casamento exato não pega nada e tudo cai na fila de revisão. Estas regras leem a
   intenção. Ordem importa: a mais específica primeiro. */
const PADROES_CLASSIFICACAO = [
  [/vigilancia|rastreio|swabsemanal/, 'Colonização'],
  [/^isc|infeccaodesitiocirurgico/, 'IRAS'],
  [/^iras|infeccaohospitalar/, 'IRAS'],
  /* ^pac$ ancorado: "paciente" contém "pac" e viraria admissão por engano. */
  [/^adm|admissao|comunitari|nascimento|^pa$|^pac$|atendimentopa|prontoatendimento/, 'Presente na admissão'],
  [/outrainstituicao|outroservico|outrohospital|transferencia/, 'Presente na admissão'],
  [/semcrescimento|naohouvecrescimento|ausenciadecrescimento/, 'Negativa'],
  [/naocoletada|amostranaocoletada|naorealizado/, 'Não é cultura'],
  /* "Sem critério", "não preenche critério (para ISC/PNM)": a CCIH avaliou e concluiu que
     não é IRAS, sem afirmar que veio da comunidade — decisão dele em 09/09/2026. Fica
     fora da fila de revisão, mas continua visível no painel e no perfil microbiológico. */
  [/semcriterio|naopreenche.*criterio|naopreenchecriterio/, 'Informativa']
];

function classificacaoCanonica(valor) {
  const n = normalizarTexto(valor);
  if (!n) return '';
  if (SINONIMOS_CLASSIFICACAO[n]) return SINONIMOS_CLASSIFICACAO[n];
  const exata = CLASSIFICACOES_CULTURA.find(c => normalizarTexto(c) === n);
  if (exata) return exata;
  for (const [padrao, classe] of PADROES_CLASSIFICACAO) {
    if (padrao.test(n)) return classe;
  }
  return '';
}

/* ---- Triagem automática das culturas ----
   Boa parte do banco não precisa de julgamento clínico nenhum: cultura que não cresceu é
   negativa, swab de vigilância é colonização por definição (é para isso que se colhe), e
   água e leite nem são do paciente. Classificar isso na entrada tira ~3 de cada 4 linhas
   da fila de revisão e do painel, deixando à vista o que pode ser infecção. */

/* Materiais colhidos justamente para procurar portador — nasal, axilar, retal, inguinal,
   e o swab vaginal de rastreio de estreptococo do grupo B na gestante. */
const MATERIAIS_COLONIZACAO = /swab|vigilancia|rastreio|pesquisadesgb|streptococcusdogrupob/;
/* normalizarTexto tira acentos, pontuação E espaços — daí não haver \b nem espaço aqui:
   "Leite humano (controle)" chega como "leitehumanocontrole". */
const MATERIAIS_AGUA = /agua|dialisato|osmose|hemodialise/;
const MATERIAIS_LEITE = /leite|lactario/;
/* Coliforme (fecal/total) é parâmetro de qualidade de água/alimento, nunca de espécime
   clínico — o laboratório de um paciente reporta a espécie, não "coliformes". Serve para
   pegar o controle mesmo quando o material vem genérico ("Outros"), fora do regex de água/
   leite. Vale tanto para o positivo ("Coliformes fecais") quanto para o negativo
   ("Ausência de coliformes fecais na amostra analisada"). */
const RESULTADO_COLIFORME = /coliforme/;
/* Testado contra normalizarTexto, que tira os espaços — as alternativas têm de vir sem eles. */
const RESULTADO_NEGATIVO = /^(negativ|semcrescimento|ausenciadecrescimento|naohouvecrescimento)/;

/* "na", "n/a", "nao", "-", "?", "negativo"… no campo do microrganismo NÃO são bactéria: são
   "nada identificado" (cultura negativa) digitado à mão porque faltava a opção de negativa.
   Sem reconhecer isso, "na" contava como positiva no perfil. Mesmo espírito do
   MECANISMO_AUSENTE. Ancorado (^…$) para nunca engolir um nome de germe de verdade. */
const MICRORGANISMO_AUSENTE = /^(na|nao|n|neg|negativo|negativa|semcrescimento|ausente|nenhum|naoidentificado|semgerme|indeterminado)$/;
function germeDaCultura(valor) {
  const bruto = String(valor == null ? '' : valor).trim();
  const n = normalizarTexto(bruto);   /* tira acento/pontuação: "N/A" → "na", "-" → "" */
  return (!n || MICRORGANISMO_AUSENTE.test(n)) ? '' : bruto;
}

/* Devolve a classificação de triagem, ou '' quando a cultura precisa de olho humano.
   A ordem importa: água e leite valem mesmo quando cresce algo (um leite contaminado
   continua não sendo infecção de paciente), e negativa vale antes da colonização
   (swab que não cresceu é negativo, não portador). */
function preClassificarCultura(cultura) {
  const material = normalizarTexto(cultura.Material) + ' ' + normalizarTexto(cultura.Sitio);
  if (MATERIAIS_AGUA.test(material)) return 'Água';
  if (MATERIAIS_LEITE.test(material)) return 'Leite';
  /* Resultado de coliforme = controle de vigilância alimentar/ambiental, não infecção —
     mesmo com material genérico. Vem antes de tratar o texto como germe. */
  if (RESULTADO_COLIFORME.test(normalizarTexto(cultura.Microrganismo))) return 'Controle ambiental/alimentar';
  const germe = germeDaCultura(cultura.Microrganismo);
  const resultado = normalizarTexto(cultura.Resultado);
  if (!germe && (!resultado || RESULTADO_NEGATIVO.test(resultado))) return 'Negativa';
  if (!germe) return '';
  if (MATERIAIS_COLONIZACAO.test(material)) return 'Colonização';
  return '';
}

/* Uma cultura entra no painel e nos relatórios quando pode representar infecção: cresceu
   algo e a triagem não a mandou para o balde de negativas/vigilância/controle ambiental.
   As classificações de infecção dadas por gente (IRAS, admissão, contaminação…) sempre
   passam — só a triagem automática esconde. */
function culturaDoPainel(cultura) {
  if (cultura.StatusRevisao === 'descartada') return false;
  const classe = String(cultura.AvaliacaoCCIH || '').trim();
  /* A triagem esconde só as classes de triagem (negativa, colonização, água…). A regra
     D1–D3 também marca 'triagem', mas com "Presente na admissão": essa cultura CONTINUA no
     painel/perfil — é infecção do paciente, só não precisa de revisão manual. */
  if (CLASSES_TRIAGEM.includes(classe) || (cultura.StatusRevisao === 'triagem' && !classe)) return false;
  /* "na"/"nao"/"-" no campo do microrganismo é cultura negativa digitada à mão, não germe:
     não entra no painel nem no perfil por mais que tenha uma classificação positiva colada
     pela importação. */
  return !!germeDaCultura(cultura.Microrganismo);
}

/* Cultura que entra no PERFIL microbiológico e nos gráficos do Painel (decisão de 08/12/2026):
   o que culturaDoPainel aceita, menos (a) contaminação e repetição classificadas pela CCIH,
   (b) swab de vigilância (rastreio de colonização, não infecção) e (c) estafilococo
   coagulase-negativo que NÃO foi classificado como IRAS — no banco de 2026 eram 754 SCN, 395
   deles contaminação: ficava em 1º lugar entre os "mais frequentes". */
const SCN_REGEX = /coagulasenegativ|scn|epidermidis|haemolyticus|hominis|capitis|warneri|simulans/;
function ehSCN(microrganismo) {
  const n = normalizarTexto(microrganismo);
  return !!n && SCN_REGEX.test(n) && !/aureus|lugdunensis|saprophyticus/.test(n);
}
function culturaNoPerfil(cultura) {
  if (!culturaDoPainel(cultura)) return false;
  const classe = normalizarTexto(cultura.AvaliacaoCCIH);
  if (classe === 'contaminacao' || classe === 'repeticao') return false;
  if (/swab|vigilancia|rastreio/.test(normalizarTexto(cultura.Material))) return false;
  if (ehSCN(cultura.Microrganismo) && !classe.startsWith('iras')) return false;
  return true;
}

/* ---- Regra D1–D3: cultura colhida até o 3º dia da internação = PRESENTE NA ADMISSÃO ----
   Decisão da CCIH do HNSC (16/10/2026): a cultura pedida na emergência muitas vezes só é
   colhida (ou só chega ao internista) no 2º–3º dia — até D3 não é infecção nova. Medido no
   banco: das 946 culturas de D1–D3 classificadas pela CCIH, 92,7% eram admissão; as IRAS que
   escapariam são quase todas READMISSÃO (alta ≤30 d antes) ou CIRURGIA recente — essas duas
   situações ficam como EXCEÇÃO e continuam pendentes para a CCIH (com o motivo). Com as
   exceções, 3,6% das IRAS seriam classificadas como admissão (vs. 8,6% sem elas).
   Só mexe em cultura PENDENTE, positiva e sem classificação; marca StatusRevisao 'triagem'
   (foi o app, não a CCIH — reversível na revisão) e TriagemRegra com o motivo. NÃO esconde
   multirresistente da tela de isolamentos (detectarMultirresistentes ignora a classificação). */
const REGRA_ADMISSAO_ATE_DIA = 3;
const REGRA_ADMISSAO_READMISSAO_DIAS = 30;
const REGRA_ADMISSAO_CIRURGIA_DIAS = 90;
function avaliarRegraAdmissao(cultura, internacoesDoPaciente, cirurgiasDoPaciente) {
  const r = internacaoNaColeta(cultura.Prontuario, cultura.DataColeta, internacoesDoPaciente || []);
  if (!r || r.situacao !== 'internado' || r.diaDaInternacao > REGRA_ADMISSAO_ATE_DIA) return null;
  const adm = String(r.internacao.DataInternacao).slice(0, 10);
  const coleta = String(cultura.DataColeta).slice(0, 10);
  const previa = (internacoesDoPaciente || []).filter(i => i !== r.internacao && /^\d{4}-/.test(String(i.DataAlta || '')))
    .map(i => diasDesde(i.DataAlta, adm)).filter(d => d !== null && d >= 0 && d <= REGRA_ADMISSAO_READMISSAO_DIAS)
    .sort((a, b) => a - b)[0];
  const cirurgia = (cirurgiasDoPaciente || []).map(c => diasDesde(c.DataCirurgia, coleta))
    .filter(d => d !== null && d >= 0 && d <= REGRA_ADMISSAO_CIRURGIA_DIAS).sort((a, b) => a - b)[0];
  const excecoes = [];
  if (previa !== undefined) excecoes.push(`readmissão (alta ${previa} d antes)`);
  if (cirurgia !== undefined) excecoes.push(cirurgia === 0 ? 'cirurgia no dia da coleta' : `cirurgia ${cirurgia} d antes`);
  return { dia: r.diaDaInternacao, excecoes };
}
function aplicarRegraAdmissao(culturas, internacoes, cirurgias) {
  const porPront = (lista, campo) => {
    const m = new Map();
    for (const x of (lista || [])) { const p = normalizarProntuario(x.Prontuario); if (!p) continue; if (!m.has(p)) m.set(p, []); m.get(p).push(x); }
    return m;
  };
  const intPor = porPront(internacoes), cirPor = porPront(cirurgias);
  let classificadas = 0, excecoes = 0;
  for (const c of (culturas || [])) {
    if (c.StatusRevisao !== 'pendente' || String(c.AvaliacaoCCIH || '').trim() || !germeDaCultura(c.Microrganismo)) continue;
    const p = normalizarProntuario(c.Prontuario);
    const r = avaliarRegraAdmissao(c, intPor.get(p) || [], cirPor.get(p) || []);
    if (!r) continue;
    if (r.excecoes.length) {
      c.TriagemRegra = `avaliar: coleta em D${r.dia}, mas ${r.excecoes.join(' e ')} (exceção à regra D1–D${REGRA_ADMISSAO_ATE_DIA})`;
      excecoes++;
    } else {
      c.AvaliacaoCCIH = 'Presente na admissão';
      c.StatusRevisao = 'triagem';
      c.TriagemRegra = `regra D1–D${REGRA_ADMISSAO_ATE_DIA}: coleta em D${r.dia}`;
      classificadas++;
    }
  }
  return { classificadas, excecoes };
}

/* Agrupa culturas REPETIDAS: o mesmo paciente costuma ter o mesmo germe em várias amostras
   (2 hemoculturas de S. aureus no mesmo dia, urocultura de controle 3 dias depois). São a
   MESMA infecção — contar cada isolado infla o numerador e, na tela, mostra a mesma cultura
   várias vezes. Agrupa por paciente (IDENTIDADE) + germe + MATERIAL, encadeando numa janela
   (14 dias, o mesmo corte de episódio da aba Infecções). Grão POR MATERIAL: hemocultura
   (bacteremia) e secreção traqueal (pneumonia) do mesmo germe são infecções diferentes.

   Mantém as amostras (o dado como é); devolve grupos para EXIBIR "Material (N amostras) Germe"
   e classificar de uma vez. Identidade importa: o mesmo paciente com vários prontuários/
   atendimentos tem as amostras juntadas — sem isso ficariam separadas.

   opcoes: { janelaDias, identidadeDe }. Só culturas com germe (positivas); negativas e
   controles (água/leite/ambiental) não entram — não são "a bactéria de uma infecção". */
function agruparCulturasRepetidas(culturas, opcoes) {
  opcoes = opcoes || {};
  const janela = opcoes.janelaDias || 14;
  const idDe = opcoes.identidadeDe || (p => p);
  const porChave = new Map();
  for (const c of culturas) {
    if (c.StatusRevisao === 'descartada') continue;
    const germe = germeDaCultura(c.Microrganismo);
    if (!germe) continue;
    if (['Água', 'Leite', 'Controle ambiental/alimentar'].includes(String(c.AvaliacaoCCIH || '').trim())) continue;
    const pront = normalizarProntuario(c.Prontuario);
    const chave = idDe(pront) + '|' + normalizarTexto(germe) + '|' + normalizarTexto(c.Material);
    if (!porChave.has(chave)) porChave.set(chave, []);
    porChave.get(chave).push(c);
  }
  const grupos = [];
  const emitir = amostras => {
    /* Classificações presentes: normalmente uma só; com o workaround antigo, IRAS + Repetição
       (não é conflito — são 2 amostras da mesma infecção). Divergente de verdade = duas classes
       "fortes" diferentes (ex.: IRAS × Contaminação), que a CCIH precisa reconciliar. */
    const fracas = new Set(['Repetição', 'Informativa', '']);
    const classes = [...new Set(amostras.map(c => String(c.AvaliacaoCCIH || '').trim()))];
    const fortes = classes.filter(cl => !fracas.has(cl));
    const primeira = amostras[0];
    grupos.push({
      Prontuario: primeira.Prontuario, Identidade: idDe(normalizarProntuario(primeira.Prontuario)),
      Microrganismo: primeira.Microrganismo, Material: primeira.Material, Setor: primeira.Setor,
      Amostras: amostras, Quantidade: amostras.length,
      IDs: amostras.map(c => c.ID_Cultura),
      Inicio: amostras[0].DataColeta, Fim: amostras[amostras.length - 1].DataColeta,
      /* A classe do grupo: a única forte, se houver uma só; senão vazio (pendente ou a decidir). */
      Classificacao: fortes.length === 1 ? fortes[0] : '',
      Divergente: fortes.length > 1,
      StatusRevisao: amostras.every(c => c.StatusRevisao === 'avaliada') ? 'avaliada'
        : amostras.some(c => c.StatusRevisao === 'pendente') ? 'pendente' : primeira.StatusRevisao
    });
  };
  for (const lista of porChave.values()) {
    lista.sort((a, b) => String(a.DataColeta).localeCompare(String(b.DataColeta)));
    let atual = [lista[0]];
    for (let i = 1; i < lista.length; i++) {
      const dias = diasDesde(atual[atual.length - 1].DataColeta, lista[i].DataColeta);
      if (dias !== null && dias <= janela) atual.push(lista[i]);
      else { emitir(atual); atual = [lista[i]]; }
    }
    emitir(atual);
  }
  return grupos;
}

/* Índice prontuário → datas de abertura de protocolo de sepse. */
function indiceSepse(casos) {
  const indice = new Map();
  for (const caso of (casos || [])) {
    const data = Date.parse(String(caso.DataProtocolo || '').slice(0, 10) + 'T00:00:00Z');
    if (!isFinite(data)) continue;
    const chave = normalizarProntuario(caso.Prontuario);
    if (!chave) continue;
    if (!indice.has(chave)) indice.set(chave, []);
    indice.get(chave).push(data);
  }
  return indice;
}

/* Mesma janela padrão da aba Sepse (± 3 dias): a hemocultura do protocolo é colhida na
   abertura, e duas semanas depois já é outro episódio. Uma cultura de protocolo importa
   mesmo quando negativa — hemocultura negativa é resultado do protocolo, não ruído. */
const JANELA_CULTURA_SEPSE = 3;
function culturaDeProtocoloSepse(cultura, indice, janelaDias) {
  const dias = janelaDias === undefined ? JANELA_CULTURA_SEPSE : janelaDias;
  const datas = indice.get(normalizarProntuario(cultura.Prontuario));
  if (!datas || !datas.length) return false;
  const coleta = Date.parse(String(cultura.DataColeta || '').slice(0, 10) + 'T00:00:00Z');
  if (!isFinite(coleta)) return false;
  return datas.some(d => Math.abs(coleta - d) / 86400000 <= dias);
}

/* Valida registros. Retorna { erros, avisos, termosNovos }.
   termosNovos: { nomeVocab: [valores ainda não cadastrados] } */
function validar(registros, tipo, vocabulario) {
  const definicao = TIPOS_RELATORIO[tipo];
  const erros = [], avisos = [];
  const termosNovos = {};
  const vocabNormalizado = {};
  Object.keys(vocabulario || {}).forEach(v => {
    vocabNormalizado[v] = new Set((vocabulario[v] || []).map(normalizarTexto));
  });

  for (const registro of registros) {
    if (definicao.exigeUmDe && !definicao.exigeUmDe.some(id => String(registro[id] || '').trim())) {
      erros.push({ linha: registro._linha, campo: definicao.exigeUmDe.join('/'), motivo: 'preencha ao menos um: ' + definicao.exigeUmDe.join(' ou ') });
    }
    for (const campo of definicao.campos) {
      const valor = registro[campo.id];
      if (campo.obrigatorio && !valor) {
        erros.push({ linha: registro._linha, campo: campo.id, motivo: `${campo.rotulo} vazio` });
      }
      if (campo.tipo === 'vocab' && campo.vocab === 'antibioticos' && valor && pareceNomeTruncado(valor)) {
        erros.push({ linha: registro._linha, campo: campo.id, motivo: `nome do antimicrobiano cortado no relatório ("${valor}")` });
        continue;
      }
      if (campo.tipo === 'vocab' && valor && !valor.startsWith('__')) {
        /* Procedimento que o classificador resolve sozinho não é "termo novo": a categoria
           já é o vocabulário. Só o que ele não decide (Sem classificação) ou o que parece
           não-cirurgia vai à tela, para a pessoa confirmar/excluir. */
        if (campo.vocab === 'procedimentos_nhsn') {
          const r = classificarProcedimentoNHSN((registro._originais || {})[campo.id] || valor);
          if (r.cirurgia && r.categoria !== CATEGORIA_SEM_CLASSIFICACAO) continue;
        }
        const conjunto = vocabNormalizado[campo.vocab];
        if (conjunto && !conjunto.has(normalizarTexto(valor))) {
          termosNovos[campo.vocab] = termosNovos[campo.vocab] || new Map();
          const n = normalizarTexto(valor);
          if (!termosNovos[campo.vocab].has(n)) termosNovos[campo.vocab].set(n, valor);
        }
      }
    }
    const antibioticosConhecidos = vocabNormalizado.antibioticos || new Set();
    for (const item of registro._antibiograma || []) {
      if (String(item.Antibiotico || '').startsWith('__')) continue;
      if (!antibioticosConhecidos.has(normalizarTexto(item.Antibiotico))) {
        termosNovos.antibioticos = termosNovos.antibioticos || new Map();
        const n = normalizarTexto(item.Antibiotico);
        if (!termosNovos.antibioticos.has(n)) termosNovos.antibioticos.set(n, item.Antibiotico);
      }
    }
  }
  const termosNovosLista = {};
  Object.keys(termosNovos).forEach(v => { termosNovosLista[v] = [...termosNovos[v].values()]; });
  return { erros, avisos, termosNovos: termosNovosLista };
}

/* Compilada uma vez por prefixo: chaveNaturalDe roda para cada uma das ~40 mil linhas. */
const _regexPrefixo = {};
function regexDePrefixo(prefixo) {
  return _regexPrefixo[prefixo] || (_regexPrefixo[prefixo] = new RegExp('^' + prefixo + '-\\d+$', 'i'));
}

function chaveNaturalDe(registro, tipo) {
  /* Quando o relatório traz o identificador do próprio sistema de origem (ex.: o nº do exame
     no laboratório), ele é a identidade da linha: dois exames do mesmo paciente, no mesmo dia
     e do mesmo material são exames diferentes, e a chave composta os fundiria num só. */
  const campoOrigem = TIPOS_RELATORIO[tipo].chaveOrigem;
  const origem = campoOrigem ? String(registro[campoOrigem] || '').trim() : '';
  /* Um "ID de origem" com a cara dos nossos próprios códigos (CUL-000123) não veio do
     laboratório: veio de uma exportação do próprio banco sendo reimportada. Usá-lo como
     identidade faria a linha nunca colidir com a que já existe — foi assim que um lote
     inteiro do laboratório entrou duas vezes. Nesse caso vale a chave composta. */
  const prefixo = TIPOS_RELATORIO[tipo].prefixoID;
  const ehNossoProprioID = prefixo && regexDePrefixo(prefixo).test(origem);
  if (origem && !ehNossoProprioID) {
    return campoOrigem + '=' + normalizarTexto(origem);
  }
  return TIPOS_RELATORIO[tipo].chaveNatural.map(campo => normalizarTexto(valorDeChave(registro, campo, tipo))).join('|');
}

/* A chave precisa comparar maçã com maçã. Um registro recém-lido do arquivo ainda tem o
   valor cru ("Precaução de Contato", "Adesão: Álcool"); a linha que já está no banco tem o
   valor derivado ("Contato", Acao/TipoHigienizacao). Sem normalizar os dois pelo mesmo
   caminho, reimportar o mesmo arquivo duplicaria tudo. */
function valorDeChave(registro, campo, tipo) {
  if (tipo === 'cirurgias' && campo === 'Procedimento') {
    /* Os dois lados (linha do banco e linha recém-lida) passam pelo MESMO classificador
       sobre o texto cru; assim o rótulo antigo do vocabulário e o novo dão a mesma chave. */
    const bruto = (registro._originais && registro._originais.Procedimento) || registro.Procedimento;
    return categoriaDoProcedimento(bruto, registro.ProcedimentoNHSN || registro.Procedimento);
  }
  /* Análise de ATB (Tasy): a identidade do paciente é o prontuário quando resolvido —
     assim a MESMA prescrição vinda do relatório antigo (que só tinha prontuário) deduplica
     contra a do Tasy. Sem prontuário (RN/ambulatório), vale o atendimento, que é único. */
  if (tipo === 'analise_atb' && campo === 'Prontuario') {
    return String(registro.Prontuario || '').trim() || ('atd:' + String(registro.Atendimento || '').trim());
  }
  if (campo === 'Microrganismo' && registro[campo] === NAO_CULTURA) {
    return (registro._originais && registro._originais.Microrganismo) || registro[campo];
  }
  if (campo === 'Microrganismo') {
    /* O banco guarda o nome já reescrito ("Enterobactéria resistente aos carbapenêmicos"
       vira "Enterobactéria (não identificada)"). A chave precisa aplicar a mesma reescrita
       no registro recém-lido, senão o mesmo exame reimporta como novo para sempre. */
    const separado = separarMecanismoDoNome(registro[campo]);
    if (separado) return separado.nome;
  }
  if (tipo === 'isolamentos' && campo === 'TipoPrecaucao') return tipoPrecaucao(registro[campo]);
  if (tipo === 'higiene_maos' && (campo === 'Acao' || campo === 'TipoHigienizacao')) {
    if (registro[campo]) return registro[campo];
    const derivado = adesaoHigiene(registro.Adesao);
    return campo === 'Acao' ? derivado.acao : derivado.tipo;
  }
  return registro[campo];
}

/* Separa novos × duplicados comparando com os registros existentes no banco. */
/* opcoes.identidadeDe: identidade do paciente (nome) para a dedup de IRAS não escapar quando
   o mesmo paciente chega com outro número de prontuário. */
function deduplicar(registros, existentes, tipo, opcoes) {
  /* Duas chaves por registro: a do ID de origem (quando há) E a composta. A linha do
     laboratório (com ID do exame) só se identificava pelo ID; a do PDF diário (sem ID)
     só pela chave composta — e chaves de naturezas diferentes nunca colidiam, então o
     mesmo exame entrou duas vezes em jun–ago/2026 (achado de 23/10/2026). Agora o registro
     sem ID casa com o existente pela composta; os COM ID continuam distinguidos pelo ID
     (dois frascos de hemocultura no mesmo dia são dois exames). */
  const chaveComposta = r => TIPOS_RELATORIO[tipo].chaveNatural.map(campo => normalizarTexto(valorDeChave(r, campo, tipo))).join('|');
  const chavesExistentes = new Set();
  for (const r of existentes) { chavesExistentes.add(chaveNaturalDe(r, tipo)); if (TIPOS_RELATORIO[tipo].chaveOrigem) chavesExistentes.add(chaveComposta(r)); }
  /* Internação: um atendimento do mesmo paciente é UMA internação, mesmo que a data de entrada
     do relatório difira da que está no banco (16/12/2026: no censo do ano, 226 atendimentos já
     gravados entrariam de novo só por isso; o banco já tinha 301 repetidos assim). É a mesma
     identidade que atualizarInternacoesExistentes usa para completar alta e setor. */
  const chaveAtendimento = r => tipo === 'internacoes' && String(r.Atendimento || '').trim()
    ? 'at=' + normalizarTexto(r.Atendimento) + '|' + normalizarTexto(normalizarProntuario(r.Prontuario)) : '';
  const atendimentosExistentes = new Set(existentes.map(chaveAtendimento).filter(Boolean));
  const atendimentosVistos = new Set();
  const vistas = new Set();
  let novos = [];
  const duplicados = [], duplicadosInternos = [];
  for (const registro of registros) {
    const chave = chaveNaturalDe(registro, tipo);
    const composta = TIPOS_RELATORIO[tipo].chaveOrigem ? chaveComposta(registro) : chave;
    const semOrigem = chave === composta;
    const at = chaveAtendimento(registro);
    if (at && atendimentosExistentes.has(at)) { duplicados.push(registro); continue; }
    if (at && atendimentosVistos.has(at)) { duplicadosInternos.push(registro); continue; }
    if (at) atendimentosVistos.add(at);
    if (chavesExistentes.has(chave) || (semOrigem && chavesExistentes.has(composta))) duplicados.push(registro);
    else if (vistas.has(chave) || (semOrigem && vistas.has(composta))) duplicadosInternos.push(registro);
    else { vistas.add(chave); vistas.add(composta); novos.push(registro); }
  }
  /* Casos de IRAS: além da chave exata, o MESMO episódio chega de fora com outra grafia
     de topografia ou outra data — planilha externa e relatório do Tasy redescobrem o que
     a revisão de culturas já abriu. Mesmo paciente + topografia equivalente + datas
     próximas é duplicata, não caso novo. */
  if (tipo === 'iras') {
    const idDe = (opcoes || {}).identidadeDe;
    const aceitos = [];
    for (const registro of novos) {
      if (existentes.some(e => mesmoCasoIras(e, registro, undefined, idDe))) duplicados.push(registro);
      else if (aceitos.some(a => mesmoCasoIras(a, registro, undefined, idDe))) duplicadosInternos.push(registro);
      else aceitos.push(registro);
    }
    novos = aceitos;
  }
  return { novos, duplicados, duplicadosInternos };
}

/* ---- Deduplicação de casos de IRAS ----
   O mesmo episódio de infecção é detectado em vários momentos — revisão de culturas,
   pós-alta, visita da UTI, avaliação remota, planilha externa, relatório do Tasy — e cada
   caminho abria um caso novo. Mesmo paciente + mesma topografia (contando siglas e grafias
   equivalentes) + datas dentro da janela é o MESMO caso. A janela é o corte de episódio
   que a aba Infecções já usa para culturas (14 dias, o repeat infection timeframe). */

const IRAS_JANELA_DUPLICATA_DIAS = 14;

/* Grupo canônico da topografia = o SÍTIO. Nomes diferentes do mesmo sítio no mesmo episódio
   são a mesma infecção (pedido de 21/10/2026): ISC superficial/profunda/órgão-cavidade;
   traqueobronquite, pneumonia e PAV; IPCS laboratorial e clínica; ITU associada ou não a
   cateter. No banco real os grupos antigos deixavam escapar "IPCS com confirmação
   laboratorial" (225 casos), as duas ITU, traqueobronquite e "Pulmonar / PAV".
   Bacteremia SECUNDÁRIA fica em grupo próprio: é atribuída a outro sítio, não é IPCS. */
function grupoTopografia(topografia) {
  const t = normalizarTexto(topografia);
  if (!t) return '';
  if (/secundaria/.test(t)) return 'bacteremiasecundaria';
  if (/^itu|urinari|^cistite|pielonefrit/.test(t)) return 'itu';
  if (/^pav$|^pnm$|pneumonia|traqueobronq|^pulmonar|respiratori/.test(t)) return 'respiratoria';
  if (/^ipcs|correntesanguinea|bacteremia/.test(t)) return 'ipcs';
  if (/^isc|sitiocirurgic|feridaoperatoria/.test(t)) return 'isc';
  if (/conjuntivit/.test(t)) return 'conjuntivite';
  if (/peleepartesmoles|celulite/.test(t)) return 'pele';
  return t;
}

/* Gravidade/profundidade DENTRO do sítio: na fusão de duplicatas e quando o mesmo episódio
   chega com outro nome, fica a mais profunda (ISC órgão/espaço > profunda > superficial) ou
   a mais grave (pneumonia > traqueobronquite; PAV, a associada ao dispositivo, acima da
   não associada); IPCS laboratorial > clínica; ITU associada a cateter > não associada.
   Maior número = vence. Nome genérico ("Sítio cirúrgico", "IPCS") fica com 0. */
function gravidadeTopografia(topografia) {
  const t = normalizarTexto(topografia);
  switch (grupoTopografia(topografia)) {
    case 'isc': return /orgao|espaco|cavidade/.test(t) ? 3 : /profund/.test(t) ? 2 : /superfic/.test(t) ? 1 : 0;
    case 'respiratoria': return /pav|associadaaventilacao|ventilacaomecanica/.test(t) && !/naoassociada/.test(t) ? 4
      : /pneumonia|^pnm$/.test(t) ? 3 : /traqueobronq/.test(t) ? 1 : 2;
    case 'ipcs': return /laborat/.test(t) ? 2 : /clinica/.test(t) ? 1 : 0;
    case 'itu': return /naoassociada/.test(t) ? 1 : /associada|cateter|svd/.test(t) ? 2 : 0;
    default: return 0;
  }
}

/* ---- Casos INDETERMINADOS (decisão da CCIH, 21/10/2026) ----
   658 casos criados em 23/09/2026 a partir de culturas que o sistema antigo marcava "IRAS",
   sem topografia, de set/2021 a jun/2026: suspeitas que nunca foram checadas (no sistema
   antigo a suspeita só durava até a alta). Ficam no banco com status "indeterminado" para
   checagem posterior e NÃO contam nas estatísticas — nem como IRAS, nem como presentes na
   admissão. A cultura vinculada vira "Indeterminada" e guarda a classificação anterior em
   TriagemRegra, para poder voltar. */
const STATUS_INDETERMINADO = 'indeterminado';
const CLASSE_INDETERMINADA = 'Indeterminada';
function casoIndeterminado(k) { return normalizarTexto((k || {}).StatusInvestigacao) === STATUS_INDETERMINADO; }
/* Critério padrão: confirmado, sem topografia, aberto pela classificação retroativa das
   culturas. Devolve { casos, culturas } marcados (muta as listas recebidas). */
function marcarIndeterminados(casos, culturas, opcoes) {
  const op = opcoes || {};
  const hoje = String(op.hoje || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const usuario = op.usuario || '';
  const seleciona = op.seleciona || (k => normalizarTexto(k.StatusInvestigacao) === 'confirmado'
    && !String(k.Topografia || '').trim() && /retroativ/.test(normalizarTexto(k.CriterioDiagnostico)));
  const porId = new Map((culturas || []).map(c => [c.ID_Cultura, c]));
  const marcados = [], culturasMarcadas = [];
  for (const k of (casos || [])) {
    if (!seleciona(k)) continue;
    k.StatusInvestigacao = STATUS_INDETERMINADO;
    k.Observacoes = [String(k.Observacoes || '').trim(),
      `[${hoje}${usuario ? ' ' + usuario : ''}] Indeterminado: aberto pela classificação de um sistema antigo, sem topografia e sem verificação. Fora das estatísticas até ser checado.`].filter(Boolean).join('\n');
    marcados.push(k);
    const c = porId.get(String(k.ID_CulturaAgente || '').trim());
    if (c && String(c.AvaliacaoCCIH || '').trim() !== CLASSE_INDETERMINADA) {
      c.TriagemRegra = `classificação anterior: ${c.AvaliacaoCCIH || '(vazia)'} (sistema antigo, não verificada; caso ${k.ID_IRAS})`;
      c.AvaliacaoCCIH = CLASSE_INDETERMINADA;
      culturasMarcadas.push(c);
    }
  }
  return { casos: marcados, culturas: culturasMarcadas };
}
/* Decisão da checagem: "confirmado" devolve a cultura à classificação anterior; "descartado"
   deixa a cultura sem classificação e pendente, para a CCIH classificá-la como deve. */
function resolverIndeterminado(caso, culturas, decisao, opcoes) {
  const op = opcoes || {};
  const hoje = String(op.hoje || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const c = (culturas || []).find(x => x.ID_Cultura === String(caso.ID_CulturaAgente || '').trim());
  caso.StatusInvestigacao = decisao === 'confirmado' ? 'confirmado' : 'descartado';
  if (decisao === 'confirmado') { caso.ConfirmadoPor = op.usuario || caso.ConfirmadoPor || ''; caso.ConfirmadoEm = hoje; if (op.topografia) caso.Topografia = op.topografia; }
  caso.Observacoes = [String(caso.Observacoes || '').trim(),
    `[${hoje}${op.usuario ? ' ' + op.usuario : ''}] Checado: ${decisao === 'confirmado' ? 'IRAS confirmada' + (op.topografia ? ' — ' + op.topografia : '') : 'não é IRAS'}.`].filter(Boolean).join('\n');
  if (c && String(c.AvaliacaoCCIH || '').trim() === CLASSE_INDETERMINADA) {
    if (decisao === 'confirmado') {
      const anterior = (/classificação anterior: ([^(]+?) \(/.exec(String(c.TriagemRegra || '')) || [])[1];
      c.AvaliacaoCCIH = op.topografia ? `IRAS — ${op.topografia}` : (anterior && anterior !== '(vazia)' ? anterior.trim() : 'IRAS');
      c.StatusRevisao = 'avaliada';
    } else { c.AvaliacaoCCIH = ''; c.StatusRevisao = 'pendente'; }
  }
  return caso;
}

/* Identidade do paciente pelo NOME do cadastro: o mesmo paciente aparece com vários números
   de prontuário/atendimento (identidade fragmentada), e por prontuário a duplicata escapa —
   no banco real, 4–5 casos de IRAS em 987 (22/09/2026). Prontuário sem nome cai nele mesmo. */
function identidadePorNome(pacientes) {
  const nome = new Map((pacientes || []).map(p => [normalizarProntuario(p.Prontuario), normalizarTexto(p.Nome)]));
  return pront => nome.get(pront) || pront;
}

/* identidadeDe(prontuarioNormalizado) → identidade; sem ela, vale o prontuário. */
function mesmoCasoIras(a, b, janelaDias, identidadeDe) {
  /* Caso INDETERMINADO (sistema antigo, não verificado) não é episódio conhecido: uma IRAS
     nova no mesmo período não pode ser engolida por ele, nem ele entrar em fusão. */
  if (casoIndeterminado(a) || casoIndeterminado(b)) return false;
  const idDe = identidadeDe || (p => p);
  if (idDe(normalizarProntuario(a.Prontuario)) !== idDe(normalizarProntuario(b.Prontuario))) return false;
  const grupo = grupoTopografia(a.Topografia);
  if (!grupo || grupo !== grupoTopografia(b.Topografia)) return false;
  const dataA = Date.parse(String(a.DataInfeccao || '').slice(0, 10) + 'T00:00:00Z');
  const dataB = Date.parse(String(b.DataInfeccao || '').slice(0, 10) + 'T00:00:00Z');
  /* Data ilegível não desfaz o par: paciente + topografia já dizem muito, e um caso sem
     data fundido com um datado sai GANHANDO uma data. */
  if (!isFinite(dataA) || !isFinite(dataB)) return true;
  const janela = (janelaDias === undefined ? IRAS_JANELA_DUPLICATA_DIAS : janelaDias) * 86400000;
  return Math.abs(dataA - dataB) <= janela;
}

/* Registra um caso vindo de qualquer momento de detecção SEM duplicar: se o episódio já
   existe, só completa os campos vazios do registro existente (status, autoria e decisão
   da segunda assinatura ficam como estão). Devolve { caso, novo }. */
function registrarCasoIras(casos, candidato, gerarID, identidadeDe) {
  const existente = casos.find(k => mesmoCasoIras(k, candidato, undefined, identidadeDe));
  if (!existente) {
    const novo = { ID_IRAS: gerarID(), ...candidato };
    casos.push(novo);
    return { caso: novo, novo: true };
  }
  for (const campo of Object.keys(candidato)) {
    if (['ID_IRAS', 'DataInfeccao', 'StatusInvestigacao', 'CriadoPor', 'CriadoEm'].includes(campo)) continue;
    if (!String(existente[campo] || '').trim() && String(candidato[campo] || '').trim()) {
      existente[campo] = candidato[campo];
    }
  }
  /* Episódio DESCARTADO aqui que volta como caso oficial (digitado no Tasy) ou confirmado por
     outro caminho não pode sumir no descarte: reabre com o status mais forte e deixa o rastro
     (05/11/2026). Nova suspeita após descarte só anota — a decisão da CCIH fica de pé. */
  const statusCand = normalizarTexto(candidato.StatusInvestigacao);
  if (normalizarTexto(existente.StatusInvestigacao) === 'descartado' && (statusCand === 'digitado' || statusCand === 'confirmado')) {
    existente.Observacoes = [String(existente.Observacoes || '').trim(),
      `Reaberto como "${candidato.StatusInvestigacao}": o episódio descartado voltou por ${candidato.CriterioDiagnostico || 'outra detecção'} em ${String(candidato.CriadoEm || '').slice(0, 10)}.`].filter(Boolean).join('\n');
    existente.StatusInvestigacao = candidato.StatusInvestigacao;
    if (statusCand === 'digitado') { existente.DigitadoPor = candidato.DigitadoPor || candidato.CriadoPor || ''; existente.DigitadoEm = candidato.DigitadoEm || String(candidato.CriadoEm || '').slice(0, 10); }
  } else if (normalizarTexto(existente.StatusInvestigacao) === 'descartado' && statusCand) {
    existente.Observacoes = [String(existente.Observacoes || '').trim(),
      `Nova suspeita (${candidato.CriterioDiagnostico || 'outra detecção'}, ${String(candidato.CriadoEm || '').slice(0, 10)}) após o descarte — mantido descartado; rever se for o caso.`].filter(Boolean).join('\n');
  }
  /* A data que fica é a mais precoce: é quando a infecção começou a ser vista. */
  if (String(candidato.DataInfeccao || '').trim()
    && (!String(existente.DataInfeccao || '').trim() || String(candidato.DataInfeccao) < String(existente.DataInfeccao))) {
    existente.DataInfeccao = candidato.DataInfeccao;
  }
  /* Mesmo episódio com nome mais profundo/grave (Tasy diz "ISC profunda", aqui estava
     "superficial"): fica o mais profundo, com o rastro nas observações. */
  if (String(candidato.Topografia || '').trim() && gravidadeTopografia(candidato.Topografia) > gravidadeTopografia(existente.Topografia)) {
    const antes = existente.Topografia;
    existente.Topografia = candidato.Topografia;
    if (!String(existente.DispositivoAssociado || '').trim() && String(candidato.DispositivoAssociado || '').trim()) existente.DispositivoAssociado = candidato.DispositivoAssociado;
    existente.Observacoes = [String(existente.Observacoes || '').trim(),
      `Topografia ajustada de "${antes}" para "${candidato.Topografia}" (mesmo episódio; fica a mais profunda/grave).`].filter(Boolean).join('\n');
  }
  return { caso: existente, novo: false };
}

/* Suspeita "sem par" aberta pelo 1186 (o Registro de Infecção Hospitalar não traz topografia):
   o 2485 do IMAS traz o sítio da mesma ficha. Em vez de abrir OUTRO caso ao lado da suspeita em
   branco, completa a suspeita — topografia, procedimento, setor e o prontuário (quando estava no
   provisório "AT-"). O status não muda: a CCIH ainda confirma na aba Infecções. Suspeita que a
   CCIH já DESCARTOU (digitação indevida) fica como está e a ocorrência não entra de novo.
   Só age quando o episódio ainda não existe aqui com topografia (aí vale registrarCasoIras).
   Paciente = prontuário do candidato, os outros prontuários dele (o "Pront." do 2485 às vezes é
   outro número da mesma pessoa — opcoes.outrosProntuarios), o provisório do atendimento ou a
   identidade. Data: até 3 dias completa sozinho. Acima disso (até 45 dias, e só se for a ÚNICA
   suspeita em branco do paciente) NÃO completa: devolve { pendente: true, dias } para alguém
   apontar na tela — decisão da CCIH de 12/12/2026 (a data da ficha do Tasy às vezes é a da
   cirurgia ou a do registro, e juntar por ela sozinho arrisca o episódio errado).
   Devolve { caso, descartada, pendente, dias } ou null (11–12/12/2026). */
const IMAS_PAR_AUTOMATICO_DIAS = 3, IMAS_PAR_SUGESTAO_DIAS = 45;
function completarSuspeitaSemTopografia(casos, candidato, identidadeDe, atendimento, quem, opcoes) {
  if (!String(candidato.Topografia || '').trim()) return null;
  if ((casos || []).some(k => mesmoCasoIras(k, candidato, undefined, identidadeDe))) return null;
  const idDe = identidadeDe || (p => p);
  const pc = normalizarProntuario(candidato.Prontuario);
  const provisorio = String(atendimento || '').trim() ? normalizarProntuario('AT-' + String(atendimento).trim()) : '';
  const meus = new Set([pc, provisorio, ...((opcoes && opcoes.outrosProntuarios) || []).map(normalizarProntuario)].filter(Boolean));
  const minhasIdentidades = new Set([...meus].map(x => idDe(x)));
  const dia = v => Date.parse(String(v || '').slice(0, 10) + 'T00:00:00Z');
  const dc = dia(candidato.DataInfeccao);
  if (!isFinite(dc)) return null;
  const distancia = k => Math.round(Math.abs(dia(k.DataInfeccao) - dc) / 86400000);
  const emBranco = (casos || []).filter(k => {
    if (String(k.Topografia || '').trim() || !String(k.ID_Tasy || '').trim()) return false;
    if (!normalizarTexto(k.CriterioDiagnostico).startsWith('registradonotasy')) return false;
    const pk = normalizarProntuario(k.Prontuario);
    if (!(pk && (meus.has(pk) || minhasIdentidades.has(idDe(pk))))) return false;
    return isFinite(dia(k.DataInfeccao));
  });
  const perto = emBranco.filter(k => distancia(k) <= IMAS_PAR_AUTOMATICO_DIAS).sort((a, b) => distancia(a) - distancia(b))[0];
  if (!perto) {
    const janela = emBranco.filter(k => distancia(k) <= IMAS_PAR_SUGESTAO_DIAS);
    if (janela.length !== 1) return null;
    const alvo = janela[0];
    if (normalizarTexto(alvo.StatusInvestigacao) === 'descartado') return { caso: alvo, descartada: true, pendente: false, dias: distancia(alvo) };
    return { caso: alvo, descartada: false, pendente: true, dias: distancia(alvo) };
  }
  if (normalizarTexto(perto.StatusInvestigacao) === 'descartado') return { caso: perto, descartada: true, pendente: false, dias: distancia(perto) };
  aplicarTopografiaImas(perto, candidato, quem);
  return { caso: perto, descartada: false, pendente: false, dias: distancia(perto) };
}
/* Grava na suspeita em branco o sítio da ocorrência do 2485 — sozinho (até 3 dias) ou quando
   alguém aponta o par na tela (quem.apontadoPor). */
function aplicarTopografiaImas(alvo, candidato, quem) {
  quem = quem || {};
  const pc = normalizarProntuario(candidato.Prontuario);
  alvo.Topografia = candidato.Topografia;
  for (const campo of ['Procedimento', 'Setor', 'DispositivoAssociado']) {
    if (!String(alvo[campo] || '').trim() && String(candidato[campo] || '').trim()) alvo[campo] = candidato[campo];
  }
  if (/^AT-/i.test(String(alvo.Prontuario || '')) && pc && !/^AT-/i.test(String(candidato.Prontuario || ''))) alvo.Prontuario = candidato.Prontuario;
  const origem = String(candidato.TopografiaIMAS || candidato.Topografia).trim();
  alvo.CriterioDiagnostico = String(alvo.CriterioDiagnostico || '').replace(/\s*—\s*topografia a preencher/i, '') + ` — topografia pelo IMAS (2485): ${origem}`;
  const como = quem.apontadoPor ? `apontada por ${quem.apontadoPor} como a mesma infecção (ocorrência do IMAS de ${String(candidato.DataInfeccao || '').slice(0, 10)})` : 'preenchida pelo relatório 2485 do IMAS';
  alvo.Observacoes = [String(alvo.Observacoes || '').trim(),
    `[${quem.hoje || ''}${quem.usuario ? ' ' + quem.usuario : ''}] Topografia ${como}: ${candidato.Topografia}. Falta a CCIH confirmar.`].filter(Boolean).join('\n');
  return alvo;
}

/* ---- Conciliação com o Tasy (decisão da CCIH do HNSC, 22/09/2026) ----
   A infecção confirmada aqui é digitada no prontuário (Tasy); depois o export do Tasy volta e
   é conciliado: o caso daqui que tem par no Tasy vira "digitado" (a confirmação última de que
   o processo aconteceu) e guarda o id do Tasy; o que existe só no Tasy entra aqui já como
   digitado; o que está confirmado aqui e não está no Tasy é a fila "falta digitar". Regras:
   - par = mesmo paciente (identidade) + data em até `janelaDias` (7) + mesmo grupo de
     topografia (quando os dois lados têm topografia legível);
   - reentrada não duplica: a linha do Tasy com id já guardado casa por id; sem id, casa pelo
     episódio; duas linhas do Tasy para o MESMO episódio viram aviso (a divergência está no
     Tasy e é lá que se corrige) — a segunda não entra;
   - descartados aqui não casam (se o Tasy tem, a CCIH precisa olhar: fica em "só no Tasy"). */
function conciliarComTasy(casos, linhasTasy, opcoes) {
  opcoes = opcoes || {};
  const idDe = opcoes.identidadeDe || (p => p);
  const janela = opcoes.janelaDias === undefined ? 7 : opcoes.janelaDias;
  const desde = String(opcoes.desde || '').slice(0, 10);
  const porIdTasy = new Map();
  for (const k of casos || []) {
    const id = String(k.ID_Tasy || '').trim();
    if (id) porIdTasy.set(id, k);
  }
  const mesmoEpisodio = (caso, linha) => {
    if (normalizarTexto(caso.StatusInvestigacao) === 'descartado' || casoIndeterminado(caso)) return false;
    if (idDe(normalizarProntuario(caso.Prontuario)) !== idDe(normalizarProntuario(linha.Prontuario))) return false;
    const gA = grupoTopografia(caso.Topografia), gB = grupoTopografia(linha.Topografia);
    if (gA && gB && gA !== gB) return false;
    const dA = Date.parse(String(caso.DataInfeccao || '').slice(0, 10) + 'T00:00:00Z');
    const dB = Date.parse(String(linha.DataInfeccao || '').slice(0, 10) + 'T00:00:00Z');
    if (!isFinite(dA) || !isFinite(dB)) return !!(gA && gB);
    return Math.abs(dA - dB) / 86400000 <= janela;
  };
  const casados = [], soNoTasy = [], duplicadasNoTasy = [];
  const usados = new Set();
  const ordenadas = (linhasTasy || []).slice().sort((a, b) => String(a.DataInfeccao).localeCompare(String(b.DataInfeccao)));
  for (const linha of ordenadas) {
    const id = String(linha.ID_Tasy || '').trim();
    let caso = (id && porIdTasy.get(id)) || null;
    if (!caso) {
      /* Prefere o caso mais próximo na data. */
      /* Inclui os já casados nesta rodada: a 2ª linha do Tasy para o mesmo episódio precisa
         cair em "duplicada", não virar caso novo. */
      caso = (casos || []).filter(k => mesmoEpisodio(k, linha))
        .sort((a, b) => Math.abs(Date.parse(a.DataInfeccao) - Date.parse(linha.DataInfeccao))
          - Math.abs(Date.parse(b.DataInfeccao) - Date.parse(linha.DataInfeccao)))[0] || null;
    }
    if (caso) {
      if (usados.has(caso)) { duplicadasNoTasy.push({ linha, caso }); continue; }
      usados.add(caso);
      casados.push({ caso, linha });
      continue;
    }
    const irmao = soNoTasy.find(l => mesmoCasoIras({ Prontuario: l.Prontuario, DataInfeccao: l.DataInfeccao, Topografia: l.Topografia }, linha, janela, idDe));
    if (irmao) { duplicadasNoTasy.push({ linha, irmao }); continue; }
    soNoTasy.push(linha);
  }
  const soAqui = (casos || []).filter(k => !usados.has(k)
    && normalizarTexto(k.StatusInvestigacao) === 'confirmado'
    && (!desde || String(k.DataInfeccao || '').slice(0, 10) >= desde));
  return { casados, soNoTasy, duplicadasNoTasy, soAqui };
}

/* Aplica os pares nos casos (objetos do banco): status digitado, id do Tasy, quem/quando; campos
   vazios daqui ganham o que o Tasy sabia (agente, setor). Devolve quantos mudaram. */
function aplicarConciliacao(casados, usuario, hoje) {
  let mudados = 0;
  for (const { caso, linha } of casados || []) {
    const id = String(linha.ID_Tasy || '').trim();
    const jaDigitado = normalizarTexto(caso.StatusInvestigacao) === 'digitado' && String(caso.ID_Tasy || '').trim() === id;
    if (id) caso.ID_Tasy = id;
    if (!jaDigitado) {
      caso.StatusInvestigacao = 'digitado';
      caso.DigitadoPor = usuario;
      caso.DigitadoEm = hoje;
      mudados++;
    }
    for (const campo of ['Microrganismo', 'Setor', 'Topografia']) {
      if (!String(caso[campo] || '').trim() && String(linha[campo] || '').trim()) caso[campo] = linha[campo];
    }
  }
  return mudados;
}

/* Culturas positivas VÁLIDAS do paciente (identidade) em ±janela da infecção — as candidatas a
   agente da infecção na confirmação. Contaminação, negativa, água/leite/controle e descartadas
   ficam fora. Ordenadas pela proximidade da data. */
function culturasDoEpisodio(culturas, caso, opcoes) {
  opcoes = opcoes || {};
  const janela = opcoes.janelaDias === undefined ? 14 : opcoes.janelaDias;
  const idDe = opcoes.identidadeDe || (p => p);
  const alvo = idDe(normalizarProntuario(caso.Prontuario));
  const data = Date.parse(String(caso.DataInfeccao || '').slice(0, 10) + 'T00:00:00Z');
  /* ISC: a data do caso é a da CIRURGIA, e a cultura da infecção vem semanas depois — a janela
     vai até ISC_CANDIDATAS_DIAS para a frente (e os 14 dias habituais para trás). */
  const ehIsc = grupoTopografia((caso || {}).Topografia) === 'isc';
  const limiteFrente = ehIsc ? Math.max(janela, ISC_CANDIDATAS_DIAS) : janela;
  const foraDeInfeccao = /^(contamina|negativa|agua|leite|controle|nao e cultura|naoecultura)/;
  return (culturas || []).filter(c => {
    if (idDe(normalizarProntuario(c.Prontuario)) !== alvo) return false;
    if (c.StatusRevisao === 'descartada' || !germeDaCultura(c.Microrganismo)) return false;
    if (foraDeInfeccao.test(normalizarTexto(c.AvaliacaoCCIH).replace(/\s+/g, ''))) return false;
    const d = Date.parse(String(c.DataColeta || '').slice(0, 10) + 'T00:00:00Z');
    if (!isFinite(d) || !isFinite(data)) return false;
    const dif = (d - data) / 86400000;
    return dif >= -janela && dif <= limiteFrente;
  }).sort((a, b) => Math.abs(Date.parse(a.DataColeta) - data) - Math.abs(Date.parse(b.DataColeta) - data));
}
const SEM_CULTURA_VALIDA = 'Sem cultura positiva válida';

/* ---- ISC × cirurgia (pedido de 21/10/2026) ----
   O paciente pode ter feito mais de uma cirurgia; na pós-alta a ISC já nasce ligada à cirurgia
   vigiada, mas na detecção durante a internação (cultura, evolução, visita) não. Mesmo molde
   das culturas do episódio: candidatas = cirurgias do paciente (identidade) feitas ATÉ 90 dias
   antes da infecção; "na janela" = até 30 dias, ou até 90 com prótese/implante (critério de
   ISC). Ordem: na janela primeiro, depois a mais próxima da infecção. */
const ISC_JANELA_DIAS = 30, ISC_JANELA_IMPLANTE_DIAS = 90;
/* Candidatas até 180 dias antes (pedido de 21/10/2026): a ISC às vezes é detectada tarde. */
const ISC_CANDIDATAS_DIAS = 180;
function cirurgiasDoEpisodio(cirurgias, caso, opcoes) {
  const op = opcoes || {};
  const idDe = op.identidadeDe || (p => p);
  const alvo = idDe(normalizarProntuario(caso.Prontuario));
  /* Caso já ligado a uma cirurgia tem DataInfeccao = data da cirurgia; a referência para
     procurar candidatas é a data da DETECÇÃO (DataDeteccao), quando existe. */
  /* op.dataReferencia: data digitada na validação (início dos sintomas); op.semLimite: todas
     as cirurgias anteriores do paciente, não só as de até 180 dias (09/12/2026) */
  const dataInf = String(op.dataReferencia || caso.DataDeteccao || caso.DataInfeccao || '').slice(0, 10);
  if (!/^\d{4}-/.test(dataInf)) return [];
  const saida = [];
  for (const c of (cirurgias || [])) {
    if (idDe(normalizarProntuario(c.Prontuario)) !== alvo) continue;
    const dias = diasDesde(c.DataCirurgia, dataInf);
    if (dias === null || dias < 0 || (!op.semLimite && dias > ISC_CANDIDATAS_DIAS)) continue;
    const implante = classificarParaVigilancia(c, []).implante;
    saida.push({ cirurgia: c, dias, implante, naJanela: dias <= ISC_JANELA_DIAS || (implante && dias <= ISC_JANELA_IMPLANTE_DIAS) });
  }
  return saida.sort((a, b) => (b.naJanela - a.naJanela) || a.dias - b.dias);
}
/* ---- Culturas de suspeita DESCARTADA (09/12/2026) ----
   Descartar a IRAS deixava a cultura "IRAS — <topografia>" e ligada ao caso. Ao descartar, a
   equipe escolhe a classificação real de cada cultura ligada; as dos casos descartados antes
   disso aparecem numa lista para reclassificar. */
const CLASSES_APOS_DESCARTE = ['Colonização', 'Presente na admissão', 'Contaminação', 'Repetição'];
function culturasLigadasAoCaso(culturas, caso) {
  const id = String((caso || {}).ID_IRAS || '');
  return (culturas || []).filter(c => (id && String(c.ID_IRAS || '') === id) || (caso.ID_CulturaAgente && c.ID_Cultura === caso.ID_CulturaAgente));
}
/* escolhas: { ID_Cultura: classe } (classe vazia = manter). Muda a classificação, desliga do caso
   e anota no histórico da cultura. Devolve quantas mudaram. */
function reclassificarCulturasDoDescarte(culturas, idIras, escolhas, quem, quando) {
  let n = 0;
  for (const c of culturas || []) {
    const nova = (escolhas || {})[c.ID_Cultura];
    if (!nova || !CLASSES_APOS_DESCARTE.includes(nova)) continue;
    const antes = String(c.AvaliacaoCCIH || '').trim();
    c.AvaliacaoCCIH = nova;
    c.StatusRevisao = 'avaliada';
    if (idIras && String(c.ID_IRAS || '') === String(idIras)) c.ID_IRAS = '';
    c.ObservacaoAvaliacao = acrescentarObservacao(c.ObservacaoAvaliacao, '', `reclassificada de "${antes || '—'}" para "${nova}" ao descartar a suspeita ${idIras || ''}`.trim(), quem, quando);
    n++;
  }
  return n;
}
/* Culturas que seguem classificadas como IRAS mas cujo caso ligado foi DESCARTADO. */
function culturasIrasDeCasosDescartados(culturas, casos) {
  const descartados = new Set((casos || []).filter(k => normalizarTexto(k.StatusInvestigacao) === 'descartado').map(k => String(k.ID_IRAS)));
  return (culturas || []).filter(c => String(c.AvaliacaoCCIH || '').startsWith('IRAS') && descartados.has(String(c.ID_IRAS || '')));
}
/* Tipo de ISC (chave de TIPOS_ISC) a partir da topografia. */
function tipoIscDaTopografia(topografia) {
  const t = normalizarTexto(topografia);
  return /orgao|espaco|cavidade/.test(t) ? 'órgão/espaço' : /profund/.test(t) ? 'profunda' : /superfic/.test(t) ? 'superficial' : '';
}
/* Liga o caso à cirurgia escolhida (ou desliga, com idCirurgia vazio): a escolhida ganha
   ID_IRAS/ISC/TipoISC; outra cirurgia que apontava para este caso é desligada (com nota no
   diário). Muta as listas; devolve { vinculada, desvinculadas }. */
function vincularCirurgiaIsc(cirurgias, caso, idCirurgia, opcoes) {
  const op = opcoes || {};
  const tipo = tipoIscDaTopografia(caso.Topografia);
  let vinculada = null, desvinculadas = 0;
  for (const c of (cirurgias || [])) {
    if (idCirurgia && c.ID_Cirurgia === idCirurgia) {
      c.ID_IRAS = caso.ID_IRAS; c.ISC = 'S'; if (tipo) c.TipoISC = tipo;
      vinculada = c;
    } else if (String(c.ID_IRAS || '') === String(caso.ID_IRAS)) {
      c.ID_IRAS = ''; c.ISC = ''; c.TipoISC = '';
      c.ObservacoesVigilancia = acrescentarObservacao(c.ObservacoesVigilancia, '',
        `ISC ${caso.ID_IRAS} reassociada a outra cirurgia${idCirurgia ? ' (' + idCirurgia + ')' : ''}.`, op.usuario || '', op.agora || '');
      desvinculadas++;
    }
  }
  caso.ID_CirurgiaAssociada = idCirurgia || '';
  /* Padrão da CCIH (há anos): a data da infecção da ISC é a DATA DA CIRURGIA. A data em que
     a infecção foi vista fica em DataDeteccao, com nota. */
  if (vinculada && /^\d{4}-/.test(String(vinculada.DataCirurgia || ''))) {
    const dataCir = String(vinculada.DataCirurgia).slice(0, 10);
    const atual = String(caso.DataInfeccao || '').slice(0, 10);
    if (atual !== dataCir) {
      if (!String(caso.DataDeteccao || '').trim() && atual) caso.DataDeteccao = atual;
      caso.DataInfeccao = dataCir;
      caso.Observacoes = acrescentarObservacao(caso.Observacoes, 'Data',
        `data da infecção = data da cirurgia (${dataCir}); detectada em ${caso.DataDeteccao || atual || '?'}.`, op.usuario || '', op.agora || '');
    }
  }
  return { vinculada, desvinculadas };
}

/* A cultura escolhida como AGENTE de uma IRAS confirmada passa a ser classificada como essa
   IRAS (pedido de 21/10/2026): se estava com outra classe, era classificação errada. A
   anterior fica em TriagemRegra. Devolve true se mudou. */
function reclassificarCulturaComoAgente(cultura, caso, opcoes) {
  if (!cultura) return false;
  const topo = String((caso || {}).Topografia || '').trim();
  const nova = topo ? `IRAS — ${topo}` : 'IRAS';
  const antes = String(cultura.AvaliacaoCCIH || '').trim();
  if (antes === nova && cultura.StatusRevisao === 'avaliada') return false;
  if (antes && antes !== nova && !/^IRAS/.test(antes)) {
    cultura.TriagemRegra = `classificação anterior: ${antes} (reclassificada ao confirmar a IRAS ${(caso || {}).ID_IRAS || ''}${(opcoes || {}).usuario ? ' por ' + opcoes.usuario : ''})`;
  }
  cultura.AvaliacaoCCIH = nova;
  cultura.StatusRevisao = 'avaliada';
  return true;
}

/* ---- Ficha de notificação (para digitar no Tasy) ----
   Dados principais de UM caso confirmado, tirados do banco: identificação, internação em
   curso na data da infecção (com passagem por setores, quando o censo de passagens existe),
   dispositivos invasivos e cirurgias da internação, a infecção e o agente vinculado com o
   antibiograma resumido (só os R). Função pura: `bancos` = { pacientes, culturas, cirurgias,
   dispositivos, denominadores }. */
function fichaDeNotificacao(caso, bancos, opcoes) {
  opcoes = opcoes || {};
  bancos = bancos || {};
  const idDe = opcoes.identidadeDe || (p => p);
  const pront = normalizarProntuario(caso.Prontuario);
  const identidade = idDe(pront);
  const pacientes = (bancos.pacientes || {}).pacientes || [];
  const paciente = pacientes.find(p => normalizarProntuario(p.Prontuario) === pront)
    || pacientes.find(p => idDe(normalizarProntuario(p.Prontuario)) === identidade) || {};
  const dataInf = String(caso.DataInfeccao || '').slice(0, 10);
  const internacoes = ((bancos.pacientes || {}).internacoes || []).filter(i => idDe(normalizarProntuario(i.Prontuario)) === identidade);
  const sit = internacaoNaColeta(caso.Prontuario, dataInf, internacoes);
  const internacao = sit && sit.internacao ? sit.internacao : null;
  const entrada = internacao ? String(internacao.DataInternacao || '').slice(0, 10) : '';
  const alta = internacao ? String(internacao.DataAlta || '').slice(0, 10) : '';
  const dentroDaInternacao = d => {
    const x = String(d || '').slice(0, 10);
    if (!/^\d{4}-/.test(x)) return false;
    if (entrada && x < entrada) return false;
    if (alta && x > alta) return false;
    return true;
  };
  const passagens = internacao ? (((bancos.denominadores || {}).passagem_setor || [])
    .filter(p => normalizarProntuario(p.Atendimento) && normalizarProntuario(p.Atendimento) === normalizarProntuario(internacao.Atendimento))
    .sort((a, b) => String(a.EntradaSetor).localeCompare(String(b.EntradaSetor)))
    .map(p => ({ setor: p.Setor, entrada: String(p.EntradaSetor || '').slice(0, 10), saida: String(p.SaidaSetor || '').slice(0, 10) }))) : [];
  const dispositivos = ((bancos.dispositivos || {}).dispositivos || [])
    .filter(d => idDe(normalizarProntuario(d.Prontuario)) === identidade)
    .filter(d => !internacao || dentroDaInternacao(d.DataInstalacao) || (!String(d.DataRetirada || '').trim() && String(d.DataInstalacao || '').slice(0, 10) <= dataInf))
    .map(d => ({ dispositivo: d.Dispositivo, instalacao: String(d.DataInstalacao || '').slice(0, 10), retirada: String(d.DataRetirada || '').slice(0, 10) }));
  const cirurgias = ((bancos.cirurgias || {}).cirurgias || [])
    .filter(c => idDe(normalizarProntuario(c.Prontuario)) === identidade)
    .filter(c => { const d = String(c.DataCirurgia || '').slice(0, 10); return dentroDaInternacao(d) || (isFinite(Date.parse(d)) && isFinite(Date.parse(dataInf)) && (Date.parse(dataInf) - Date.parse(d)) / 86400000 >= 0 && (Date.parse(dataInf) - Date.parse(d)) / 86400000 <= 90); })
    .map(c => ({ data: String(c.DataCirurgia || '').slice(0, 10), procedimento: c.Procedimento, categoria: c.ProcedimentoNHSN, contaminacao: c.PotencialContaminacao }));
  const culturas = (bancos.culturas || {}).culturas || [];
  const sensibilidade = (bancos.culturas || {}).sensibilidade || [];
  let agente = null;
  const idCultura = String(caso.ID_CulturaAgente || '').trim();
  const cultura = idCultura ? culturas.find(c => c.ID_Cultura === idCultura) : null;
  if (cultura) {
    const resistentes = sensibilidade.filter(s => s.ID_Cultura === cultura.ID_Cultura && s.Resultado === 'R').map(s => s.Antibiotico);
    agente = { microrganismo: cultura.Microrganismo, material: cultura.Material, coleta: String(cultura.DataColeta || '').slice(0, 10),
      mecanismo: cultura.MecanismoResistencia || '', resistentes };
  } else if (String(caso.Microrganismo || '').trim()) {
    agente = { microrganismo: caso.Microrganismo, material: '', coleta: '', mecanismo: '', resistentes: [] };
  }
  return {
    ID_IRAS: caso.ID_IRAS,
    paciente: { nome: paciente.Nome || '', prontuario: caso.Prontuario, atendimento: internacao ? internacao.Atendimento || '' : '',
      nascimento: String(paciente.DataNascimento || '').slice(0, 10), sexo: paciente.Sexo || '' },
    internacao: internacao ? { entrada, alta, setorEntrada: internacao.SetorAtual || '', desfecho: internacao.Desfecho || (internacao.Obito === 'S' ? 'Óbito' : ''),
      situacao: sit.situacao, diaDaInternacao: sit.diaDaInternacao || null } : null,
    passagens, dispositivos, cirurgias,
    infeccao: { data: dataInf, topografia: caso.Topografia || '', criterio: caso.CriterioDiagnostico || '', setor: caso.Setor || '',
      dispositivoAssociado: caso.DispositivoAssociado || '', notificadoPor: caso.CriadoPor || '', notificadoEm: String(caso.CriadoEm || '').slice(0, 10),
      confirmadoPor: caso.ConfirmadoPor || '', confirmadoEm: String(caso.ConfirmadoEm || '').slice(0, 10), observacoes: caso.Observacoes || '' },
    agente
  };
}

/* HTML imprimível das fichas: DUAS por página A4 (decisão dele), com espaço no rodapé para
   quem digita anotar. Texto escapado; sem dependências. */
function htmlDasFichas(fichas, opcoes) {
  opcoes = opcoes || {};
  const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const br = d => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? String(d).split('-').reverse().join('/') : esc(d || '—'));
  const linha = (rotulo, valor) => `<tr><th>${esc(rotulo)}</th><td>${valor || '—'}</td></tr>`;
  const blocos = (fichas || []).map(f => {
    const int = f.internacao;
    const passagens = f.passagens.length ? f.passagens.map(p => `${esc(p.setor)} (${br(p.entrada)}${p.saida ? ' → ' + br(p.saida) : ''})`).join('; ')
      : (int ? `entrada por ${esc(int.setorEntrada)}; infecção em ${esc(f.infeccao.setor)}` : esc(f.infeccao.setor));
    const dispositivos = f.dispositivos.length ? f.dispositivos.map(d => `${esc(d.dispositivo)} ${br(d.instalacao)}${d.retirada ? ' → ' + br(d.retirada) : ' (em uso)'}`).join('; ') : 'nenhum registrado';
    const cirurgias = f.cirurgias.length ? f.cirurgias.map(c => `${br(c.data)} ${esc(c.procedimento)}${c.categoria ? ' [' + esc(c.categoria) + ']' : ''}${c.contaminacao ? ' — ' + esc(c.contaminacao) : ''}`).join('; ') : 'nenhuma';
    const agente = f.agente
      ? `${esc(f.agente.microrganismo)}${f.agente.material ? ' — ' + esc(f.agente.material) + ' de ' + br(f.agente.coleta) : ''}`
        + (f.agente.mecanismo ? ` · <b>${esc(f.agente.mecanismo)}</b>` : '')
        + (f.agente.resistentes.length ? `<br><span class="suave">Resistente a: ${esc(f.agente.resistentes.join(', '))}</span>` : '')
      : esc(SEM_CULTURA_VALIDA);
    return `<section class="ficha">
<h2>Notificação de IRAS — ${esc(f.ID_IRAS)}</h2>
<table>
${linha('Paciente', `<b>${esc(f.paciente.nome)}</b> · prontuário ${esc(f.paciente.prontuario)}${f.paciente.atendimento ? ' · atendimento ' + esc(f.paciente.atendimento) : ''}${f.paciente.nascimento ? ' · nasc. ' + br(f.paciente.nascimento) : ''}${f.paciente.sexo ? ' · ' + esc(f.paciente.sexo) : ''}`)}
${linha('Internação', int ? `${br(int.entrada)}${int.alta ? ' → ' + br(int.alta) : ' (em curso)'}${int.desfecho ? ' · ' + esc(int.desfecho) : ''}${int.diaDaInternacao ? ' · infecção no ' + int.diaDaInternacao + 'º dia' : ''}` : 'sem internação cobrindo a data')}
${linha('Setores', passagens)}
${linha('Dispositivos invasivos', dispositivos)}
${linha('Cirurgias', cirurgias)}
${linha('Infecção', `<b>${esc(f.infeccao.topografia || '(topografia a definir)')}</b> em ${br(f.infeccao.data)}${f.infeccao.dispositivoAssociado ? ' · associada a ' + esc(f.infeccao.dispositivoAssociado) : ''}${f.infeccao.criterio ? ' · ' + esc(f.infeccao.criterio) : ''}`)}
${linha('Agente', agente)}
${linha('CCIH', `notificado por ${esc(f.infeccao.notificadoPor)} em ${br(f.infeccao.notificadoEm)}${f.infeccao.confirmadoPor ? '; confirmado por ' + esc(f.infeccao.confirmadoPor) + ' em ' + br(f.infeccao.confirmadoEm) : ''}`)}
</table>
<p class="rodape">Digitado no Tasy em ____/____/______ por ______________________</p>
</section>`;
  }).join('\n');
  return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Fichas de notificação de IRAS</title><style>'
    + 'body{font-family:Arial,sans-serif;margin:0;color:#000;font-size:9.5pt;print-color-adjust:exact;-webkit-print-color-adjust:exact}'
    + '@page{size:A4;margin:12mm}'
    + '.cabecalho{font-size:9pt;color:#444;margin:6px 12mm}'
    + '.ficha{box-sizing:border-box;height:132mm;padding:4mm 6mm;border:1px solid #999;margin:0 0 4mm;page-break-inside:avoid}'
    + '.ficha:nth-of-type(2n){page-break-after:always}'
    + 'h2{font-size:11.5pt;margin:0 0 4px;border-bottom:1px solid #999;padding-bottom:2px}'
    + 'table{border-collapse:collapse;width:100%}th{text-align:left;width:34mm;vertical-align:top;padding:2px 6px 2px 0;font-size:9pt;color:#333}td{padding:2px 0;vertical-align:top}'
    + '.suave{color:#444}.rodape{margin:6px 0 0;font-size:9pt;color:#333}'
    + '</style></head><body>'
    + `<p class="cabecalho">CCIH — fichas de notificação de IRAS para digitação no Tasy · ${esc(fichas.length)} ficha(s) · gerado em ${esc(opcoes.geradoEm || '')}${opcoes.usuario ? ' por ' + esc(opcoes.usuario) : ''}</p>`
    + blocos + '</body></html>';
}

/* Agrupa os casos do banco que são o mesmo episódio, encadeando pela data (A~B e B~C
   juntam A, B e C mesmo com A e C além da janela — o mesmo encadeamento dos episódios
   de culturas da aba Infecções). Devolve só os grupos com 2+ casos. */
function agruparCasosIrasDuplicados(casos, janelaDias, identidadeDe) {
  const porChave = new Map();
  const idDe = identidadeDe || (p => p);
  for (const caso of casos) {
    const pront = normalizarProntuario(caso.Prontuario);
    const grupo = grupoTopografia(caso.Topografia);
    if (!pront || !grupo) continue;
    const chave = idDe(pront) + '|' + grupo;
    if (!porChave.has(chave)) porChave.set(chave, []);
    porChave.get(chave).push(caso);
  }
  const duplicatas = [];
  for (const lista of porChave.values()) {
    if (lista.length < 2) continue;
    lista.sort((a, b) => String(a.DataInfeccao || '').localeCompare(String(b.DataInfeccao || '')));
    let atual = [lista[0]];
    for (let i = 1; i < lista.length; i++) {
      if (mesmoCasoIras(atual[atual.length - 1], lista[i], janelaDias, identidadeDe)) atual.push(lista[i]);
      else {
        if (atual.length > 1) duplicatas.push(atual);
        atual = [lista[i]];
      }
    }
    if (atual.length > 1) duplicatas.push(atual);
  }
  return duplicatas;
}

/* Funde um grupo de duplicatas num caso só. Fica o registro mais forte — decisão da
   segunda assinatura vale mais que suspeita aberta; empate se resolve por quem tem mais
   campos preenchidos e depois pelo mais antigo — e os campos vazios dele são completados
   com o que os outros sabiam. Devolve os IDs removidos para reapontar quem os referencia. */
function fundirCasosIras(grupo) {
  const CAMPOS_FUNDIVEIS = ['Topografia', 'CriterioDiagnostico', 'Setor', 'DispositivoAssociado',
    'Microrganismo', 'AgenteOriginal', 'ID_CulturaAgente', 'Desfecho', 'NotificadoANVISA',
    'ConfirmadoPor', 'ConfirmadoEm', 'Observacoes'];
  const preenchidos = c => CAMPOS_FUNDIVEIS.filter(campo => String(c[campo] || '').trim()).length;
  /* digitado (já está no Tasy) > confirmado > descartado > em investigação */
  const forca = c => (c.StatusInvestigacao === 'digitado' ? 300 : c.StatusInvestigacao === 'confirmado' ? 200
    : c.StatusInvestigacao === 'descartado' ? 100 : 0) + preenchidos(c);
  const ordenado = grupo.slice().sort((a, b) => forca(b) - forca(a)
    || String(a.CriadoEm || '').localeCompare(String(b.CriadoEm || '')));
  const principal = ordenado[0];
  for (const outro of ordenado.slice(1)) {
    for (const campo of CAMPOS_FUNDIVEIS) {
      if (!String(principal[campo] || '').trim() && String(outro[campo] || '').trim()) {
        principal[campo] = outro[campo];
      }
    }
    if (String(outro.DataInfeccao || '').trim()
      && (!String(principal.DataInfeccao || '').trim() || String(outro.DataInfeccao) < String(principal.DataInfeccao))) {
      principal.DataInfeccao = outro.DataInfeccao;
    }
  }
  /* Nomes diferentes do mesmo sítio: fica a topografia mais profunda/grave do grupo (e o
     dispositivo que veio com ela, se o principal não tinha). */
  const maisGrave = grupo.filter(c => String(c.Topografia || '').trim())
    .sort((a, b) => gravidadeTopografia(b.Topografia) - gravidadeTopografia(a.Topografia))[0];
  let notaTopo = '';
  if (maisGrave && gravidadeTopografia(maisGrave.Topografia) > gravidadeTopografia(principal.Topografia)) {
    notaTopo = ` Topografia: "${maisGrave.Topografia}" (a mais profunda/grave; era "${principal.Topografia}").`;
    principal.Topografia = maisGrave.Topografia;
    if (String(maisGrave.DispositivoAssociado || '').trim()) principal.DispositivoAssociado = maisGrave.DispositivoAssociado;
  }
  const removidos = ordenado.slice(1).map(c => c.ID_IRAS);
  /* Rastro da fusão fica no caso que sobrou — nada some sem explicação. */
  const nota = `Fundido com ${removidos.join(', ')} (duplicata do mesmo episódio).` + notaTopo;
  principal.Observacoes = [String(principal.Observacoes || '').trim(), nota].filter(Boolean).join('\n');
  return { principal, removidos };
}

/* Deduplica o banco inteiro de casos: devolve a lista limpa, o mapa removido→mantido
   (para reapontar cirurgias que referenciam o caso) e os grupos, para a tela mostrar
   o que vai acontecer antes de gravar. */
function deduplicarCasosIras(casos, janelaDias, identidadeDe) {
  const grupos = agruparCasosIrasDuplicados(casos, janelaDias, identidadeDe);
  const remover = new Map();
  for (const grupo of grupos) {
    const { principal, removidos } = fundirCasosIras(grupo);
    removidos.forEach(id => remover.set(id, principal.ID_IRAS));
  }
  return { casos: casos.filter(c => !remover.has(c.ID_IRAS)), remover, grupos };
}

/* ---- Protocolo de sepse: normalização da ficha preenchida pelos enfermeiros ---- */

/* As respostas do bundle vêm como "sim", "NÃO", "NÃO, ATRASO NO ATB", "SIM, escalonado
   mero e vanco". A resposta é o começo; o resto é a justificativa, que é justamente o
   material das reuniões do protocolo — por isso volta separada, e não descartada. */
function respostaSimNao(valor) {
  const bruto = String(valor == null ? '' : valor).trim();
  if (!bruto) return { resposta: '', justificativa: '' };
  const m = /^(sim|s|não|nao|nâo|n)\b[\s,.:;/-]*(.*)$/i.exec(bruto.replace(/\s+/g, ' '));
  if (!m) return { resposta: '', justificativa: bruto };
  const inicial = normalizarTexto(m[1]);
  return {
    resposta: (inicial === 'sim' || inicial === 's') ? 'S' : 'N',
    justificativa: m[2].trim()
  };
}

/* Hora do dia guardada pelo Excel como fração (0,4152 = 09:58). */
function horaDeFracao(valor) {
  if (valor === '' || valor == null) return '';
  const n = typeof valor === 'number' ? valor : Number(String(valor).replace(',', '.'));
  if (!isFinite(n) || n < 0 || n >= 1) {
    const texto = String(valor).trim();
    return /^\d{1,2}[:h]\d{2}/.test(texto) ? texto.replace('h', ':').padStart(5, '0') : '';
  }
  const minutos = Math.round(n * 24 * 60) % (24 * 60);
  return String(Math.floor(minutos / 60)).padStart(2, '0') + ':' + String(minutos % 60).padStart(2, '0');
}

/* Minutos entre dois horários "HH:MM". Etapa que cai na madrugada seguinte (o protocolo
   abre 23:40 e o antibiótico corre 00:20) daria negativo — nesse caso soma um dia. */
function minutosEntre(inicio, fim) {
  const emMinutos = h => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(h || '').trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const a = emMinutos(inicio), b = emMinutos(fim);
  if (a === null || b === null) return '';
  let diferenca = b - a;
  if (diferenca < 0) diferenca += 24 * 60;
  /* Diferença acima de 12 h quase sempre é erro de digitação, não etapa demorada. */
  return diferenca > 12 * 60 ? '' : diferenca;
}

/* "SETOR 05", "Setor  8", "setor 8" → "Setor 5" / "Setor 8". */
function setorDeSepse(valor) {
  const bruto = String(valor == null ? '' : valor).trim().replace(/\s+/g, ' ');
  const m = /^setor\s*0*(\d+)$/i.exec(bruto);
  return m ? 'Setor ' + m[1] : bruto;
}

const DESFECHOS_SEPSE = [
  [/obito|obto|falec/, 'Óbito'],
  [/transf/, 'Transferência'],
  [/uti|cti/, 'UTI'],
  [/alta/, 'Alta hospitalar'],
  [/intern|intrenad/, 'Internação']
];
function desfechoDeSepse(valor) {
  const n = normalizarTexto(valor);
  if (!n) return '';
  for (const [padrao, canonico] of DESFECHOS_SEPSE) {
    if (padrao.test(n)) return canonico;
  }
  return String(valor).trim();
}

const FOCOS_SEPSE = [
  [/pulmon|pulma|pumonar|pneumon|respirat|traqueo|pneumotorax/, 'Pulmonar'],
  [/abdom|entero|biliar|colecist/, 'Abdominal'],
  [/urinar|urolog|itu/, 'Urinário'],
  [/cutane|pele|partesmoles|celulite|erisipel|fasci|tegumentar|feridaoperatoria|infeccaodafo|infeccaodefo/, 'Cutâneo / partes moles'],
  [/hematolog|neutropen/, 'Hematológico'],
  [/pielonefrite/, 'Urinário'],
  [/corrente|bacteremia|hemocult/, 'Corrente sanguínea'],
  [/snc|meningit|nervoso/, 'Sistema nervoso central'],
  [/osteo|artrit|articular|osso|femur/, 'Osteoarticular'],
  [/cateter|cvc/, 'Cateter'],
  [/descartad|descrtad|naoconfirmad|semmudanca|semmudar|semcriterio|semcritério/, 'Sepse descartada'],
  [/semfoco|indetermin|ideterm|ideterteminad|naoidentific|semregistro|naoregistrad|naopreenchid|naoespecificad|naodetermin|semdesfecho/, 'Sem foco definido']
];
function focoDeSepse(valor) {
  const n = normalizarTexto(valor);
  if (!n) return '';
  for (const [padrao, canonico] of FOCOS_SEPSE) {
    if (padrao.test(n)) return canonico;
  }
  return String(valor).trim();
}

/* O campo do horário do antibiótico costuma trazer a conduta em vez da hora. Reduzir esse
   texto livre a poucas situações permite contar quantos protocolos sequer tiveram
   antibiótico novo — sem isso, o tempo até o antibiótico fica sem denominador honesto. */
const RAIZES_ANTIBIOTICO = /mero|vanco|cefepim|ceftriax|ceftazidim|piperacilin|tazo|amicacin|clindamicin|azitromicin|polimixin|linezolid|metronidazol|ampicilin|oxacilin|gentamicin|ciproflox|levoflox|fluconazol|tigeciclin|ertapenem|imipenem|sulfameto|colistin|daptomicin|teicoplanin|anfotericin|amoxicilin|cefazolin|aztreonam/;
function situacaoAntibiotico(texto) {
  const n = normalizarTexto(texto);
  if (!n) return '';
  if (/naofoiadm|naoadm|naoreceb|semprescricao|semadm|sematb|^nao$/.test(n)) return 'Não administrado';
  if (/mantev|mantid|manter|semmudanc|semalterac|naoescalon|jaestavaemuso|jaemuso/.test(n)) return 'Mantido o mesmo antibiótico';
  if (/escalon|trocad|modificad|ampliad/.test(n)) return 'Escalonado';
  /* Enfermeiro escreveu o nome do antibiótico no lugar da hora: houve antibiótico,
     só não dá para medir o tempo. */
  if (RAIZES_ANTIBIOTICO.test(n)) return 'Antibiótico registrado sem horário';
  return 'Outro registro';
}

/* Regra da CCIH (11/12/2026): antibiótico "já em uso" / mantido (iniciado < 48 h antes e não
   modificado) conta como antibiótico na 1ª hora — vale também para os casos antigos da planilha,
   que os enfermeiros marcaram como NÃO. Aplicada na leitura, sem reescrever o banco. */
function regraAtbJaEmUso(caso) {
  return caso && caso.SituacaoAntibiotico === 'Mantido o mesmo antibiótico' && caso.AntibioticoAte1h !== 'S'
    ? { ...caso, AntibioticoAte1h: 'S' } : caso;
}

/* Preenche o que dá para calcular a partir dos horários e junta as justificativas
   espalhadas pelas colunas do bundle numa só. */
function enriquecerSepse(linha, justificativas) {
  linha.MinutosReavaliacaoNEWS = minutosEntre(linha.HoraNEWS, linha.HoraNEWSEnf);
  linha.MinutosPrescricao = minutosEntre(linha.HoraNEWSEnf, linha.HoraPrescricaoEnf);
  linha.MinutosChegadaMedico = minutosEntre(linha.HoraNEWS, linha.HoraChegadaMedico);
  linha.MinutosAntibiotico = minutosEntre(linha.HoraNEWS, linha.HoraAntibiotico);
  const motivos = (justificativas || []).filter(Boolean);
  linha.MotivoNaoConformidade = [...new Set(motivos)].join(' · ');
  return linha;
}

/* Nomes que o laboratório usa quando não identificou a espécie mas quer sinalizar a
   resistência. O nome carrega duas informações; o banco guarda cada uma no seu campo,
   senão o mesmo germe aparece como microrganismos diferentes conforme o perfil e a
   contagem de multirresistentes fica muda. */
const MECANISMO_NO_NOME = {
  enterobacteriaresistenteaoscarbapenemicos: { nome: 'Enterobactéria (não identificada)', mecanismo: 'ERC' },
  bgnnfoxidasenegativaeresistenteaoscarbapenemicos: { nome: 'BGN-NF oxidase negativa', mecanismo: 'BGN-NF resistente aos carbapenêmicos' },
  bgnnfoxidasepositivaeresistenteaoscarbapenemicos: { nome: 'BGN-NF oxidase positiva', mecanismo: 'BGN-NF resistente aos carbapenêmicos' },
  bgnnfresistenteaoscarbapenemicos: { nome: 'BGN-NF: Bacilo Gram Negativo, Não Fermentador', mecanismo: 'BGN-NF resistente aos carbapenêmicos' }
};
function separarMecanismoDoNome(microrganismo) {
  return MECANISMO_NO_NOME[normalizarTexto(microrganismo)] || null;
}

/* ---- Higiene das mãos ----
   O Vigispec grava numa coluna só o que foi feito na oportunidade: "Álcool", "Sabonete" ou
   "Perdida". São duas informações espremidas em uma — se houve higienização (o numerador
   da adesão) e com quê (o insumo). Separar as duas é o que permite calcular adesão e, ao
   mesmo tempo, ver se o setor usa álcool ou pia. */
const ADESAO_HIGIENE = {
  alcool: { acao: 'Higienizou', tipo: 'Álcool' },
  preparacaoalcoolica: { acao: 'Higienizou', tipo: 'Álcool' },
  alcoolgel: { acao: 'Higienizou', tipo: 'Álcool' },
  gel: { acao: 'Higienizou', tipo: 'Álcool' },
  sabonete: { acao: 'Higienizou', tipo: 'Sabonete' },
  aguaesabao: { acao: 'Higienizou', tipo: 'Sabonete' },
  sabao: { acao: 'Higienizou', tipo: 'Sabonete' },
  higienizou: { acao: 'Higienizou', tipo: '' },
  sim: { acao: 'Higienizou', tipo: '' },
  perdida: { acao: 'Não higienizou', tipo: '' },
  oportunidadeperdida: { acao: 'Não higienizou', tipo: '' },
  naohigienizou: { acao: 'Não higienizou', tipo: '' },
  nao: { acao: 'Não higienizou', tipo: '' }
};
function adesaoHigiene(valor) {
  const n = normalizarTexto(valor);
  if (!n) return { acao: '', tipo: '' };
  if (ADESAO_HIGIENE[n]) return ADESAO_HIGIENE[n];
  /* Redação nova: mantém o texto como está em vez de inventar uma adesão que não se sabe. */
  return { acao: '', tipo: String(valor).trim() };
}

/* Os 5 momentos da OMS, na ordem. O miniapp grava o número (o observador toca "3" à beira
   do leito); o Vigispec grava a frase inteira. As duas formas viram a mesma frase aqui —
   senão o mesmo momento apareceria duas vezes no painel, uma como "3" e outra por extenso. */
const MOMENTOS_OMS = [
  'Antes do contato com paciente',
  'Antes de realizar procedimento',
  'Após risco de exposição a fluidos corporais',
  'Após contato com paciente',
  'Após contato com áreas próxima ao paciente'
];
const SINONIMOS_MOMENTO = {
  antesdetocaropaciente: MOMENTOS_OMS[0], antesdocontatocompaciente: MOMENTOS_OMS[0],
  antesdeprocedimentoasseptico: MOMENTOS_OMS[1], antesderealizarprocedimento: MOMENTOS_OMS[1],
  antesdeprocedimento: MOMENTOS_OMS[1],
  aposriscodeexposicaoafluidos: MOMENTOS_OMS[2], aposriscodeexposicaoafluidoscorporais: MOMENTOS_OMS[2],
  apostocaropaciente: MOMENTOS_OMS[3], aposcontatocompaciente: MOMENTOS_OMS[3],
  apostocarareasproximas: MOMENTOS_OMS[4], aposcontatocomareasproximaaopaciente: MOMENTOS_OMS[4],
  aposcontatocomareasproximasaopaciente: MOMENTOS_OMS[4]
};
function momentoCanonico(valor) {
  const bruto = String(valor == null ? '' : valor).trim();
  if (!bruto) return '';
  const numero = /^([1-5])\b/.exec(bruto);
  if (numero) return MOMENTOS_OMS[Number(numero[1]) - 1];
  const n = normalizarTexto(bruto);
  if (SINONIMOS_MOMENTO[n]) return SINONIMOS_MOMENTO[n];
  const exato = MOMENTOS_OMS.find(m => normalizarTexto(m) === n);
  return exato || bruto;
}

/* "Técnico de enfermagem" (miniapp) e "Técnico Enfermagem" (Vigispec) são a mesma gente. */
const SINONIMOS_CATEGORIA = {
  tecnicodeenfermagem: 'Técnico Enfermagem', tecnicoenfermagem: 'Técnico Enfermagem',
  tecnicoenf: 'Técnico Enfermagem', tecnico: 'Técnico Enfermagem',
  enfermeiro: 'Enfermeiro', enfermeira: 'Enfermeiro', enf: 'Enfermeiro',
  medico: 'Médico', medica: 'Médico', med: 'Médico',
  fisioterapeuta: 'Fisioterapeuta', fisio: 'Fisioterapeuta',
  equipemultidisciplinar: 'Equipe Multidisciplinar', multi: 'Equipe Multidisciplinar'
};
function categoriaProfissional(valor) {
  const bruto = String(valor == null ? '' : valor).trim();
  if (!bruto) return '';
  return SINONIMOS_CATEGORIA[normalizarTexto(bruto)] || bruto;
}

/* Põe uma observação de higiene na forma única do banco, venha de onde vier.

   O miniapp e o Vigispec usam os mesmos nomes de coluna para coisas diferentes: no miniapp
   `Acao` guarda o insumo ("Álcool", "Água e sabão") e `TipoHigienizacao` guarda a técnica
   ("Simples", "Cirúrgica"); no Vigispec `Adesão` guarda o insumo e não há técnica. Sem
   conciliar, as observações do celular entram no banco e somem do painel — contam como
   "não higienizou" e criam momentos chamados "1" e "3". */
const ACOES_CANONICAS = ['Higienizou', 'Não higienizou'];
function normalizarObservacaoHigiene(linha) {
  const saida = Object.assign({}, linha);
  const tipoCru = String(linha.TipoHigienizacao || '').trim();
  const ehTecnica = /^(simples|cirurgica)$/.test(normalizarTexto(tipoCru));
  if (ehTecnica) saida.Tecnica = tipoCru;

  if (ACOES_CANONICAS.includes(String(linha.Acao || '').trim())) {
    /* Linha que já está na forma do banco: só não deixar a técnica ocupar o lugar do
       insumo. Reprocessá-la pela adesão apagaria o "Álcool" que já estava certo. */
    saida.TipoHigienizacao = ehTecnica ? '' : tipoCru;
  } else {
    /* A adesão vem em `Adesao` (importação do Vigispec) ou em `Acao` (miniapp). */
    const bruto = String(linha.Adesao || '').trim() || String(linha.Acao || '').trim();
    const derivado = adesaoHigiene(bruto);
    saida.Acao = derivado.acao;
    saida.TipoHigienizacao = derivado.tipo || (ehTecnica ? '' : tipoCru);
  }
  saida.Momento = momentoCanonico(linha.Momento);
  saida.Categoria = categoriaProfissional(linha.Categoria);
  delete saida.Adesao;
  return saida;
}

/* ---- Isolamento ---- */
const PRECAUCOES = {
  contato: 'Contato', precaucaodecontato: 'Contato',
  goticulas: 'Gotículas', precaucaodegoticulas: 'Gotículas',
  aerossois: 'Aerossóis', precaucaodeaerossois: 'Aerossóis',
  respiratoria: 'Aerossóis', precaucaorespiratoria: 'Aerossóis',
  contatogoticulas: 'Contato + Gotículas', precaucaodecontatogoticulas: 'Contato + Gotículas',
  contatoaerossois: 'Contato + Aerossóis', precaucaodecontatoaerossois: 'Contato + Aerossóis',
  padrao: 'Padrão', precaucaopadrao: 'Padrão',
  protetora: 'Protetora', precaucaoprotetora: 'Protetora'
};
function tipoPrecaucao(valor) {
  const n = normalizarTexto(valor);
  if (!n) return '';
  return PRECAUCOES[n] || String(valor).trim().replace(/^Precau[çc][ãa]o\s+(de\s+)?/i, '');
}

/* Data em que o relatório foi tirado. Fica no enfeite acima do cabeçalho ("Impresso em:",
   "< < < 31/08/2026 11:36:52 > > >") — é a data da foto, e não a de nenhum paciente. */
function dataDoRelatorio(linhas, linhaCabecalho) {
  for (let i = 0; i <= linhaCabecalho && i < (linhas || []).length; i++) {
    for (const celula of (linhas[i] || [])) {
      const m = /(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2})/.exec(String(celula == null ? '' : celula));
      if (m) {
        const data = normalizarData(m[1]);
        if (data) return data;
      }
    }
  }
  return '';
}

/* O relatório de isolados é uma foto do momento, não um histórico: lista quem está isolado
   agora. Quem constava na foto anterior e não consta nesta teve a precaução suspensa — e
   essa data de saída é justamente o que permite contar dias de isolamento. Sem isso o banco
   só cresce e nada nunca termina.

   Só encerra precauções que começaram até a data da foto: uma foto antiga reimportada não
   pode desligar isolamento aberto depois dela. Devolve quantas foram encerradas. */
function encerrarIsolamentosAusentes(existentes, importados, dataFoto) {
  if (!dataFoto) return 0;
  /* Os dois lados passam pela mesma canonização: o arquivo traz "Precaução de Contato" e o
     banco guarda "Contato". Comparar cru faria nenhuma precaução casar — e a primeira
     importação encerraria todo mundo de uma vez. */
  const chaveDe = r => normalizarProntuario(r.Prontuario) + '|' + normalizarTexto(tipoPrecaucao(r.TipoPrecaucao));
  const presentes = new Set(importados.map(chaveDe));
  let encerradas = 0;
  for (const p of existentes) {
    /* Status vazio conta como ativo: as precauções registradas NO APP (revisão de
       pendências) nasciam sem Status e viravam "isoladas eternas" — a foto diária nunca
       as encerrava, a lista de ativos inchava com pacientes de alta e as pendências
       novas sumiam (todo MDR já "parecia isolado"). */
    if ((p.Status && p.Status !== 'ativo') || String(p.DataFim || '').trim()) continue;
    if (String(p.DataInicio || '').slice(0, 10) > dataFoto) continue;
    const chave = chaveDe(p);
    if (presentes.has(chave)) { p.VistoEm = dataFoto; continue; }
    p.DataFim = dataFoto;
    p.Status = 'encerrado';
    encerradas++;
  }
  return encerradas;
}

/* Uma decisão empírica do miniapp seguiu o protocolo? O miniapp só pede a conduta quando
   ela DIFERE da sugestão, então campo em branco = seguiu; preenchido igual ao sugerido
   também conta. Calculado na importação, uma vez, para os relatórios não dependerem de
   comparar texto livre depois. */
function seguiuProtocoloEmpirico(decisao) {
  const conduta = String((decisao || {}).CondutaAdotada || '').trim();
  if (!conduta) return true;
  return normalizarTexto(conduta) === normalizarTexto((decisao || {}).EsquemaSugerido);
}

/* Precaução de quem saiu do hospital encerra sozinha: se o censo mostra ALTA na
   internação que cobria o início da precaução — ou ÓBITO em data igual/posterior — o
   isolamento acaba naquela data. Conservador de propósito: sem internação que case no
   censo, a precaução fica como está (censo atrasado não pode encerrar isolamento vivo);
   internação ainda aberta mantém tudo. */
function encerrarIsolamentosPorSaida(precaucoes, internacoes, indiceObitos, hoje) {
  const porPront = new Map();
  for (const i of (internacoes || [])) {
    const chave = normalizarProntuario(i.Prontuario);
    if (!porPront.has(chave)) porPront.set(chave, []);
    porPront.get(chave).push(i);
  }
  let encerradas = 0;
  const detalhes = [];
  for (const p of (precaucoes || [])) {
    if ((p.Status && p.Status !== 'ativo') || String(p.DataFim || '').trim()) continue;
    const chave = normalizarProntuario(p.Prontuario);
    const inicio = String(p.DataInicio || '').slice(0, 10);
    if (!/^\d{4}-/.test(inicio)) continue;

    let saida = '';
    let motivo = '';
    const dataObito = indiceObitos && indiceObitos.get(chave);
    if (dataObito && dataObito >= inicio) { saida = dataObito; motivo = 'óbito'; }
    if (!saida) {
      for (const i of (porPront.get(chave) || [])) {
        const entrada = String(i.DataInternacao || '').slice(0, 10);
        const alta = String(i.DataAlta || '').slice(0, 10);
        if (!/^\d{4}-/.test(entrada) || entrada > inicio) continue;
        if (!/^\d{4}-/.test(alta)) { saida = ''; motivo = ''; break; } /* internação aberta: fica */
        if (alta >= inicio && (!saida || alta < saida)) { saida = alta; motivo = 'alta'; }
      }
    }
    if (!saida || saida > String(hoje).slice(0, 10)) continue;
    p.DataFim = saida;
    p.Status = 'encerrado';
    encerradas++;
    detalhes.push({ Prontuario: p.Prontuario, quando: saida, motivo });
  }
  return { encerradas, detalhes };
}

/* ---- Catálogo da farmácia ----
   A farmácia cataloga apresentações ("CLORIDRATO DE VANCOMICINA 500MG FA"), não princípios
   ativos. Para o vocabulário do app — que é comparado com o antibiograma do laboratório e
   com a prescrição — interessa "Vancomicina". Tirar o sal, a dose e a forma farmacêutica é
   o que faz as três fontes falarem o mesmo nome. */
const SAIS_DE_MEDICAMENTO = /^(di)?(cloridrato|sulfato|fosfato|succinato|acetato|lactobionato|mesilato|dipropionato|besilato|maleato|nitrato|estearato|palmitato|etilsuccinato|isetionato|tartarato|citrato|dissodico)\s+(de\s+)?/i;
const FORMAS_FARMACEUTICAS = /\b(comp|comprimidos?|caps|capsulas?|fa|amp|ampolas?|fr|susp|suspensao|sol|solucao|cr|creme|pom|pomada|drg|drageas?|xpe|xarope|gts|gotas|inj|injetavel|rev|revestido|liof|po|granulado|sache|oft|colirio|topico|bolsa|seringa|tb|sodico|sodica|potassio|potassica|calcica|benzatina)\b/gi;

/* Associações e abreviações que a farmácia escreve à sua maneira. São testadas contra a
   descrição inteira, antes de qualquer recorte: "CLAV POTASSIO" precisa virar clavulanato, e
   a benzilpenicilina benzatina não pode virar a mesma coisa que a cristalina — são drogas com
   indicações diferentes, e o recorte mecânico apagaria justamente a palavra que as separa. */
const NOMES_DA_FARMACIA = [
  [/benzilpenicilinabenzatina/, 'Benzilpenicilina benzatina'],
  [/benzilpenicilinapotassica/, 'Benzilpenicilina cristalina'],
  [/amoxicilina.*clav/, 'Amoxicilina-clavulanato'],
  [/ceftazidima.*avibactam/, 'Ceftazidima-avibactam'],
  [/imipenem|cilastatina/, 'Imipenem-cilastatina'],
  [/piperacilina.*tazobactam/, 'Piperacilina-tazobactam'],
  [/ampicilina.*sulbactam/, 'Ampicilina-sulbactam'],
  [/sulfametoxazol.*trimetoprima/, 'Sulfametoxazol-trimetoprima'],
  [/colistimetato/, 'Colistina'],
  [/tenofovir.*lamivud/, 'Tenofovir-lamivudina'],
  [/rifam.*ison.*piraz.*etamb/, 'Rifampicina-isoniazida-pirazinamida-etambutol'],
  [/rifampic.*isoniazida/, 'Rifampicina-isoniazida'],
  [/anfotericinablipossomal/, 'Anfotericina B lipossomal'],
  [/sulfadiazinadeprata/, 'Sulfadiazina de prata'],
  [/benzoatodebenzila/, 'Benzoato de benzila'],
  [/bacitracina.*neomicina/, 'Bacitracina-neomicina']
];

function principioAtivo(descricao) {
  const bruto = String(descricao == null ? '' : descricao).trim();
  if (!bruto) return '';
  const normalizado = normalizarTexto(bruto);
  for (const [padrao, nome] of NOMES_DA_FARMACIA) {
    if (padrao.test(normalizado)) return nome;
  }
  /* Associações vêm com "+" no meio: cada parte tem seu nome e sua própria dose. */
  const partes = bruto.split('+').map(parte => {
    let t = parte.trim();
    /* Corta na primeira dose — daí para a frente é concentração e apresentação. */
    t = t.replace(/\s*\d[\d.,]*\s*(mg|mcg|g|ui|ml|%|milhoes|mi)\b.*$/i, '');
    t = t.replace(/\s*\d.*$/, '');
    t = t.replace(SAIS_DE_MEDICAMENTO, '');
    t = t.replace(FORMAS_FARMACEUTICAS, ' ');
    t = t.replace(/[^\wÀ-ÿ\s-]/g, ' ').replace(/\s+/g, ' ').trim();
    return t;
  }).filter(Boolean);
  if (!partes.length) return '';
  return partes.join('-').toLowerCase()
    .replace(/(^|[\s-])([a-zà-ÿ])/g, (m, sep, letra) => sep + letra.toUpperCase());
}

/* ---- Óbitos ----
   O relatório de óbitos é o desfecho que falta às internações. Onde houver a internação
   correspondente (pelo nº de atendimento), ela recebe alta, desfecho e a marca de óbito.

   O que NÃO faz: criar internação para o óbito sem par. Seria inventar pacientes-dia — e um
   período em que o banco só tivesse internações de quem morreu daria letalidade de 100% e
   densidades de infecção absurdas. Esses óbitos ficam na aba própria, servindo de desfecho
   para quem os consultar pelo paciente. */
function aplicarObitos(internacoes, obitos) {
  const porAtendimento = new Map();
  for (const i of (internacoes || [])) {
    const chave = normalizarProntuario(i.Atendimento);
    if (chave) porAtendimento.set(chave, i);
  }
  let atualizadas = 0, semInternacao = 0, jaMarcadas = 0;
  for (const o of (obitos || [])) {
    const internacao = porAtendimento.get(normalizarProntuario(o.Atendimento));
    if (!internacao) { semInternacao++; continue; }
    const data = String(o.DataObito || '').slice(0, 10);
    if (internacao.Obito === 'S' && String(internacao.DataAlta || '').slice(0, 10) === data) { jaMarcadas++; continue; }
    internacao.DataAlta = data;
    internacao.Obito = 'S';
    internacao.Desfecho = 'Óbito';
    atualizadas++;
  }
  return { atualizadas, semInternacao, jaMarcadas };
}

/* ---- Vigilância pós-alta de cirurgias ----
   Quem entra na busca ativa por infecção de sítio cirúrgico depois da alta: cirurgias
   limpas, cesarianas e qualquer procedimento com prótese/implante (nestes a vigilância
   vale até 90 dias, não 30). O relatório do centro cirúrgico HOJE não traz o potencial de
   contaminação — quando passar a trazer, a regra da cirurgia limpa liga sozinha. */
/* fimDias 150 (era 120): decisão da CCIH do HNSC em 23/09/2026 — a fila acumulada de maio a
   agosto ainda merece uma tentativa de contato antes de encerrar "sem contato". */
const JANELA_VIGILANCIA = { inicioDias: 30, fimDias: 150, implanteDias: 90 };
/* "Implante" = vigilância de 90 dias. Além das próteses, entram aqui (05/11/2026, lista de 90
   dias do NHSN usada pela Anvisa) a derivação ventricular INTERNA (shunt) e a revascularização
   do miocárdio (fios esternais). DVE/subgaleal é externa: não é implante. */
const PROCEDIMENTO_COM_IMPLANTE = /protese|artroplastia|implante|marcapasso|osteossintese|osteosintese|\btela\b|valvar|derivacaoventricular(?!.*(extern|subgaleal))|sistemadederivacaoventricular|ventriculoperiton|revascularizacao(?!.*(femor|femur|poplit|perifer|membro))(?=.*(miocard|coronar))|pontedesafena|pontecoronar/;
const PROCEDIMENTO_CESARIANA = /cesariana|cesarea|cesaria/;

/* Categorias que uma cirurgia pode ter para fins de vigilância pós-alta, e quais delas
   entram pré-marcadas por padrão de fábrica. Cada instituição escolhe as suas nas
   Configurações; lista vazia = padrão. A prioridade importa: prótese ganha de tudo (a
   vigilância dela é mais longa), cesariana ganha do potencial de contaminação (é
   potencialmente contaminada por natureza, mas vigiada por ser cesariana). */
const CATEGORIAS_VIGILANCIA = [
  ['implante', 'Cirurgias com prótese/implante'],
  ['cesariana', 'Cesarianas'],
  ['limpa', 'Cirurgias limpas'],
  ['potencialmente_contaminada', 'Cirurgias potencialmente contaminadas'],
  ['contaminada', 'Cirurgias contaminadas'],
  ['infectada', 'Cirurgias infectadas'],
  ['sem_classificacao', 'Sem classificação de contaminação']
];
const CATEGORIAS_VIGILANCIA_PADRAO = ['implante', 'cesariana', 'limpa'];
const ROTULO_CATEGORIA_VIGILANCIA = Object.fromEntries(CATEGORIAS_VIGILANCIA);

function categoriaDeVigilancia(cirurgia) {
  if (pareceNaoCirurgia(cirurgia.Procedimento) || pareceNaoCirurgia(cirurgia.ProcedimentoNHSN)) {
    return 'nao_cirurgico';
  }
  const texto = normalizarTexto(cirurgia.Procedimento) + ' ' + normalizarTexto(cirurgia.ProcedimentoNHSN);
  if (PROCEDIMENTO_COM_IMPLANTE.test(texto)) return 'implante';
  if (PROCEDIMENTO_CESARIANA.test(texto)) return 'cesariana';
  const potencial = normalizarTexto(cirurgia.PotencialContaminacao);
  if (potencial === 'limpa') return 'limpa';
  if (potencial.includes('potencialmente')) return 'potencialmente_contaminada';
  if (/infectada|suja/.test(potencial)) return 'infectada';
  if (potencial.includes('contaminada')) return 'contaminada';
  /* Anestesista não classificou: presume pelo tipo de cirurgia — é o que permite escolher as
     LIMPAS para a vigilância pós-alta mesmo sem o campo preenchido. */
  const presumida = contaminacaoPresumida(cirurgia.Procedimento);
  return presumida || 'sem_classificacao';
}

/* Procedimentos de notificação mensal à Anvisa (decisão da CCIH, 05/11/2026): cesariana,
   artroplastia PRIMÁRIA de quadril e de joelho, implante de prótese mamária, derivação
   ventricular INTERNA e revascularização do miocárdio. Classifica pelo texto CRU do
   procedimento (não só pela categoria NHSN) e diz por que uma parecida fica de fora. */
const PROCEDIMENTOS_ANVISA = [
  ['CSEC', 'Parto cesáreo'], ['HPRO', 'Artroplastia primária de quadril'], ['KPRO', 'Artroplastia primária de joelho'],
  ['BRST_PROTESE', 'Implante de prótese mamária'], ['VSHN', 'Derivação ventricular interna'], ['CBGB', 'Revascularização do miocárdio']
];
const ROTULO_ANVISA = Object.fromEntries(PROCEDIMENTOS_ANVISA);
const CATEGORIA_ANVISA = { 'Cesariana': 'CSEC', 'Artroplastia de quadril': 'HPRO', 'Artroplastia de joelho': 'KPRO',
  'Prótese de mama': 'BRST_PROTESE', 'Derivação ventricular interna': 'VSHN', 'Revascularização do miocárdio': 'CBGB' };
function procedimentoAnvisa(cirurgia) {
  const fora = (codigo, motivo) => ({ codigo: '', candidato: codigo, rotulo: ROTULO_ANVISA[codigo], motivo });
  const entra = codigo => ({ codigo, candidato: codigo, rotulo: ROTULO_ANVISA[codigo], motivo: '', nota: '' });
  /* 1) pela categoria (nome único) já gravada; 2) pelo classificador sobre o nome cru, para
     linhas antigas ainda não reclassificadas. */
  const categoria = String(cirurgia.ProcedimentoNHSN || '').trim();
  const cat = CATEGORIA_ANVISA[categoria] ? categoria : classificarProcedimentoNHSN(cirurgia.Procedimento).categoria;
  if (CATEGORIA_ANVISA[cat]) return entra(CATEGORIA_ANVISA[cat]);
  const t = normalizarTexto(cirurgia.Procedimento);
  if (cat === 'Revisão de artroplastia de quadril') return fora('HPRO', 'revisão/reconstrução/retirada — não é artroplastia primária');
  if (cat === 'Revisão de artroplastia de joelho') return fora('KPRO', 'revisão/reconstrução/retirada — não é artroplastia primária');
  if (cat === 'Derivação ventricular externa') return fora('VSHN', 'derivação ventricular EXTERNA — não entra');
  if (/luxac/.test(t) && /quadril|coxofemor/.test(t) && /artroplast|protese/.test(t)) return fora('HPRO', 'tratamento de luxação pós-artroplastia — não é implante de prótese');
  if (/mama|mamari|mastopex|mamoplast/.test(t)) return fora('BRST_PROTESE', 'cirurgia de mama sem menção a prótese — não entra');
  if (/revasculariz/.test(t)) return fora('CBGB', 'revascularização periférica (ponte femuro-poplítea) — não é do miocárdio');
  return { codigo: '', candidato: '', rotulo: '', motivo: '' };
}

/* Contato de 90 dias (05/11/2026): nas cirurgias com prótese/implante a vigilância tem DUAS
   etapas — o contato de 30 dias (que fecha "sem infecção") e um segundo contato aos 90 dias,
   registrado em Contato90Em/Contato90Por ("sem contato" quando o paciente não respondeu). */
function etapa90(cirurgia, hoje) {
  if (categoriaDeVigilancia(cirurgia) !== 'implante') return '';
  if (String(cirurgia.StatusVigilancia || '') !== 'sem infecção') return '';
  if (String(cirurgia.Contato90Em || '').trim()) return 'feito';
  const dias = diasDesde(cirurgia.DataCirurgia, hoje);
  if (dias === null) return '';
  return dias >= JANELA_VIGILANCIA.implanteDias ? 'a fazer' : 'aguardando';
}
function contato90Respondido(cirurgia) {
  return /^\d{4}-\d{2}-\d{2}/.test(String(cirurgia.Contato90Em || '').trim());
}

/* Reimportação do relatório do centro cirúrgico: a cirurgia já existe, mas o arquivo novo
   traz o que faltava (telefone — o arquivo de setembro/2026 veio com a coluna vazia e o
   seguinte com os números; caráter; cirurgião). Completa só campos VAZIOS. */
function atualizarCirurgiasExistentes(existentes, registros) {
  const porChave = new Map();
  for (const e of existentes) porChave.set(chaveNaturalDe(e, 'cirurgias'), e);
  let atualizadas = 0;
  for (const r of registros) {
    const alvo = porChave.get(chaveNaturalDe(r, 'cirurgias'));
    if (!alvo) continue;
    let mudou = false;
    for (const campo of ['Telefone', 'Carater', 'Cirurgiao', 'PotencialContaminacao', 'ASA', 'Atendimento']) {
      const novo = String(r[campo] == null ? '' : r[campo]).trim();
      if (novo && !String(alvo[campo] == null ? '' : alvo[campo]).trim()) { alvo[campo] = novo; mudou = true; }
    }
    if (mudou) atualizadas++;
  }
  return atualizadas;
}

function classificarParaVigilancia(cirurgia, categoriasVigiadas) {
  const vigiadas = (categoriasVigiadas && categoriasVigiadas.length)
    ? categoriasVigiadas : CATEGORIAS_VIGILANCIA_PADRAO;
  const categoria = categoriaDeVigilancia(cirurgia);
  if (categoria === 'nao_cirurgico') {
    return { marcar: false, motivo: 'não cirúrgico', implante: false, categoria };
  }
  return {
    marcar: vigiadas.includes(categoria),
    motivo: (ROTULO_CATEGORIA_VIGILANCIA[categoria] || categoria).toLowerCase(),
    implante: categoria === 'implante',
    categoria
  };
}

function diasDesde(dataISO, hojeISO) {
  const a = Date.parse(String(dataISO).slice(0, 10) + 'T00:00:00Z');
  const b = Date.parse(String(hojeISO).slice(0, 10) + 'T00:00:00Z');
  if (!isFinite(a) || !isFinite(b)) return null;
  return Math.round((b - a) / 86400000);
}

/* ---- Busca livre por vários campos (pedido de 21/10/2026, aba Pós-alta) ----
   Uma caixa só: o texto é partido em termos e CADA termo precisa aparecer em ALGUM campo
   ("maria 1234" acha a Maria do prontuário 1234). Sem acento e sem caixa; termo só com
   dígitos compara com os dígitos do campo (telefone "(48) 9 9999-0000" casa com "99990000",
   atendimento com ou sem pontos); datas ISO também são testadas como dd/mm/aaaa. */
function _semAcento(v) { return String(v == null ? '' : v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function casaBuscaLivre(consulta, campos) {
  const termos = _semAcento(consulta).split(/\s+/).filter(Boolean);
  if (!termos.length) return true;
  const textos = [], digitos = [];
  for (const c of (campos || [])) {
    const s = String(c == null ? '' : c);
    if (!s.trim()) continue;
    textos.push(_semAcento(s));
    const d = s.replace(/\D/g, '');
    if (d) digitos.push(d);
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (iso) textos.push(`${iso[3]}/${iso[2]}/${iso[1]}`);
  }
  return termos.every(t => /^\d+$/.test(t)
    ? digitos.some(d => d.includes(t)) || textos.some(x => x.includes(t))
    : textos.some(x => x.includes(t)));
}

/* Relatório de cirurgias que chega quase sem telefone (25/11/2026): é quase sempre o
   perfil salvo apontando a coluna errada (as duas "Telefone" do 2550) ou o relatório puxado
   sem a coluna — e a pós-alta só descobre semanas depois. Devolve o aviso, ou '' se está bem. */
function avisoTelefonesCirurgias(registros) {
  const lista = registros || [];
  if (lista.length < 5) return '';
  const com = lista.filter(r => String(r.Telefone || '').replace(/\D/g, '').length >= 8).length;
  if (com >= lista.length * 0.5) return '';
  return `⚠ só ${com} de ${lista.length} cirurgias com telefone — confira no mapeamento se a coluna `
    + '"Telefone" preenchida está ligada ao campo Telefone (o 2550 traz duas colunas com esse nome)';
}

/* Telefone brasileiro para o wa.me: só dígitos, com o 55 na frente.
   Devolve '' quando o número não tem cara de celular/fixo válido. */
function telefoneWhatsApp(telefone) {
  let d = String(telefone == null ? '' : telefone).replace(/\D/g, '');
  d = d.replace(/^0+/, '');
  if (d.length === 12 || d.length === 13) { if (d.startsWith('55')) return d; return ''; }
  if (d.length === 10 || d.length === 11) return '55' + d;
  return '';
}

/* Preenche {nome}, {procedimento}, {data}… no modelo. Chave desconhecida fica como está,
   visível — melhor um "{campoerrado}" aparente do que texto sumindo em silêncio. */
function mensagemVigilancia(modelo, dados) {
  return String(modelo == null ? '' : modelo).replace(/\{(\w+)\}/g,
    (m, chave) => (dados && dados[chave] != null && dados[chave] !== '') ? String(dados[chave]) : m);
}

function linkWhatsApp(telefone, texto) {
  const tel = telefoneWhatsApp(telefone);
  if (!tel) return '';
  return 'https://wa.me/' + tel + (texto ? '?text=' + encodeURIComponent(texto) : '');
}

/* ---- Antibióticos: cursos, doses e alertas ----

   O extrato do hospital traz JANELAS DE PRESCRIÇÃO renovadas a cada 1-3 dias (toda linha
   tem DataFim). A unidade clínica é o CURSO: as janelas contíguas do mesmo paciente com o
   mesmo antibiótico, fundidas. É o curso que se avalia, é a duração do curso que dispara
   alerta — avaliar linha a linha pediria a mesma avaliação de novo a cada renovação. */

function prescricaoAtiva(prescricao, hojeISO) {
  const fim = String(prescricao.DataFim || '').slice(0, 10);
  if (!fim) return true;
  return fim >= hojeISO;
}

/* "74 mg 8/8h IV" → {quantidade, unidade, vezesDia, mgDia, via}. mgDia só quando a unidade
   é massa — "1 fa 8/8h" depende da apresentação do frasco e fica sem dose diária. */
function analisarDose(texto) {
  const bruto = String(texto == null ? '' : texto).trim();
  if (!bruto) return null;
  const m = /^([\d.,]+)\s*(mg|g|mcg|ui|fa|amp|com|cp|ml|gts)\b/i.exec(bruto);
  if (!m) return null;
  const quantidade = Number(m[1].replace('.', '').replace(',', '.'));
  const unidade = m[2].toLowerCase();
  let vezesDia = null;
  const intervalo = /(\d{1,2})\s*\/\s*\d{1,2}\s*h/i.exec(bruto);
  const aoDia = /(\d)\s*x\s*(ao dia|dia)/i.exec(bruto);
  if (intervalo) vezesDia = Math.round(24 / Number(intervalo[1]));
  else if (aoDia) vezesDia = Number(aoDia[1]);
  const via = (/\b(iv|ev|vo|im|sne|sc|inal)\b/i.exec(bruto) || [])[1];
  let mgDose = null;
  if (unidade === 'mg') mgDose = quantidade;
  else if (unidade === 'g') mgDose = quantidade * 1000;
  else if (unidade === 'mcg') mgDose = quantidade / 1000;
  return {
    quantidade, unidade, vezesDia,
    mgDia: (mgDose != null && vezesDia) ? Math.round(mgDose * vezesDia) : null,
    via: via ? via.toUpperCase() : ''
  };
}

/* Funde as janelas de prescrição em cursos por paciente+antibiótico.
   Emenda com folga de 1 dia: renovação de segunda para a janela que acabou domingo é o
   mesmo curso. Devolve [{Prontuario, Antibiotico, Setor, inicio, fim, dias, ultima, ids}]. */
/* ---- Edição de registro com rastro (pedido de 28/10/2026) ----
   Corrige um registro já gravado (cultura classificada errada, sítio trocado, avaliação de
   antibiótico, caso de IRAS…) deixando o histórico NO PRÓPRIO registro: quem, quando e cada
   campo "de → para". `chave` = { campo: valor, ... } identifica a linha (ID próprio ou, nas
   abas sem ID, a combinação prontuário + antibiótico + CriadoEm). Só grava o que mudou. */
function editarRegistro(lista, chave, mudancas, opcoes) {
  const op = opcoes || {};
  const casa = r => Object.entries(chave).every(([k, v]) => String(r[k] == null ? '' : r[k]).trim() === String(v == null ? '' : v).trim());
  const registro = (lista || []).find(casa);
  if (!registro) return { registro: null, alteracoes: [] };
  const alteracoes = [];
  for (const [campo, novo] of Object.entries(mudancas || {})) {
    const de = String(registro[campo] == null ? '' : registro[campo]);
    const para = String(novo == null ? '' : novo);
    if (de === para) continue;
    alteracoes.push({ campo, de, para });
    registro[campo] = para;
  }
  if (!alteracoes.length) return { registro, alteracoes };
  const quando = op.quando || new Date().toISOString().slice(0, 16).replace('T', ' ');
  registro.EditadoPor = op.quem || '';
  registro.EditadoEm = quando;
  const linha = `${quando} ${op.quem || ''}: ` + alteracoes.map(a => `${a.campo} "${a.de}" → "${a.para}"`).join('; ')
    + (op.nota ? ` (${op.nota})` : '');
  registro.HistoricoEdicao = (String(registro.HistoricoEdicao || '').trim() ? registro.HistoricoEdicao + '\n' : '') + linha;
  return { registro, alteracoes };
}

/* Prescrição PREVISTA × prescrição DIÁRIA (achado de 23/10/2026). O relatório 2362 do Tasy
   traz o fim PREVISTO (5–14 dias) e só registra suspensão quando alguém suspende de fato;
   esquema que simplesmente deixou de ser prescrito segue "correndo" até o previsto — e emenda
   com o esquema novo que começa dias depois (cefepima parada há 15 dias contada junto com a
   cefepima nova). O relatório diário de prescrições (uma linha por dia de uso, com dose) é a
   verdade do que correu. Regra: a prescrição prevista termina na VÉSPERA do primeiro dia em
   que o paciente aparece no relatório diário SEM aquele antibiótico; e um dia de terapia 1
   do Tasy (DiaTerapia) também encerra o previsto anterior. Sem relatório diário naquele dia,
   nada muda (fim de semana sem importação não quebra o curso). */
function _ehPrescricaoDiaria(p) {
  if (String(p.Dose || '').trim() || String(p.DiaTerapia || '').trim()) return true;
  const dur = diasDesde(String(p.DataInicio || '').slice(0, 10), String(p.DataFim || p.DataInicio || '').slice(0, 10));
  return dur !== null && dur <= 2 && !String(p.IDOrigem || '').trim();
}
function _quemDaPrescricao(p) {
  return normalizarProntuario(p.Prontuario) || ('atd:' + normalizarProntuario(p.Atendimento));
}
function prescricoesComFimEfetivo(prescricoes) {
  const lista = (prescricoes || []).filter(p => p.Antibiotico && /^\d{4}-/.test(String(p.DataInicio)));
  const addDias = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const vistoPaciente = new Set(), vistoDroga = new Set(), diaUm = new Set();
  /* Dias cobertos pelo relatório diário (2365): há prescrição diária de QUALQUER paciente.
     Num dia coberto, o paciente que não aparece com a droga parou de recebê-la — inclusive
     quando era o único antibiótico dele e ele sumiu do relatório (09/12/2026: o suspenso no
     Tasy seguia até o fim previsto da solicitação 2362). */
  const diasCobertos = new Set();
  /* chaves por prontuário E por atendimento: a solicitação às vezes só tem um dos dois */
  const chavesDe = p => [normalizarProntuario(p.Prontuario) ? 'p:' + normalizarProntuario(p.Prontuario) : '',
    normalizarProntuario(p.Atendimento) ? 'a:' + normalizarProntuario(p.Atendimento) : ''].filter(Boolean);
  for (const p of lista) {
    if (!_ehPrescricaoDiaria(p)) continue;
    const quem = _quemDaPrescricao(p), droga = normalizarTexto(p.Antibiotico);
    /* A linha diária é a prescrição DO DIA (a validade é só o vencimento dela): conta como
       "visto" apenas no dia da prescrição. */
    const ini = String(p.DataInicio).slice(0, 10);
    /* só a linha que É do relatório diário (dose ou dia de terapia) prova que o dia foi
       carregado — prescrição curta sem esses campos não cobre o dia */
    if (String(p.Dose || '').trim() || String(p.DiaTerapia || '').trim()) diasCobertos.add(ini);
    vistoPaciente.add(quem + '|' + ini); vistoDroga.add(quem + '|' + droga + '|' + ini);
    for (const k of chavesDe(p)) vistoDroga.add(k + '|' + droga + '|' + ini);
    if (String(p.DiaTerapia || '').trim() === '1') diaUm.add(quem + '|' + droga + '|' + ini);
  }
  return lista.map(p => {
    if (_ehPrescricaoDiaria(p) || String(p.DataSuspensao || '').trim()) return p;
    const ini = String(p.DataInicio).slice(0, 10), fim = String(p.DataFim || '').slice(0, 10);
    if (!/^\d{4}-/.test(fim) || fim <= ini) return p;
    const quem = _quemDaPrescricao(p), droga = normalizarTexto(p.Antibiotico);
    const chaves = chavesDe(p);
    const comADroga = d => vistoDroga.has(quem + '|' + droga + '|' + d) || chaves.some(k => vistoDroga.has(k + '|' + droga + '|' + d));
    for (let d = addDias(ini, 1); d <= fim; d = addDias(d, 1)) {
      const semADroga = (vistoPaciente.has(quem + '|' + d) || diasCobertos.has(d)) && !comADroga(d);
      if (semADroga || diaUm.has(quem + '|' + droga + '|' + d)) {
        return { ...p, DataFim: addDias(d, -1), FimPrevistoCortado: semADroga ? 'relatório diário sem o antibiótico em ' + d : 'dia 1 de terapia no Tasy em ' + d };
      }
    }
    return p;
  });
}

/* `hoje` (opcional, ISO): os DIAS do curso contam só até hoje — o fim previsto do 2362 fica
   em `fimPrevisto`. Sem isso um esquema iniciado ontem com 7 dias previstos aparecia com
   "8 dias de uso" (achado de 09/11/2026). */
function cursosDeAntibiotico(prescricoes, hoje) {
  const limite = /^\d{4}-\d{2}-\d{2}/.test(String(hoje || '')) ? String(hoje).slice(0, 10) : new Date().toISOString().slice(0, 10);
  const porChave = new Map();
  for (const p of prescricoesComFimEfetivo(prescricoes)) {
    if (!p.Antibiotico || !/^\d{4}-/.test(String(p.DataInicio))) continue;
    /* Sem prontuário (RN/ambulatório ainda não resolvido), o atendimento identifica o
       paciente — senão todos os sem-prontuário da mesma droga virariam um curso só. */
    const quem = normalizarProntuario(p.Prontuario) || ('atd:' + normalizarProntuario(p.Atendimento));
    const chave = quem + '|' + normalizarTexto(p.Antibiotico);
    if (!porChave.has(chave)) porChave.set(chave, []);
    porChave.get(chave).push(p);
  }
  const cursos = [];
  for (const lista of porChave.values()) {
    lista.sort((a, b) => String(a.DataInicio).localeCompare(String(b.DataInicio)));
    let atual = null;
    for (const p of lista) {
      const inicio = String(p.DataInicio).slice(0, 10);
      /* Fim EFETIVO: a suspensão encerra o uso de verdade; o DataFim é o previsto na
         prescrição (análise do Tasy: suspensa no dia 2 de 7 = 2 dias de terapia, não 7). */
      const fim = String(p.DataSuspensao || p.DataFim || p.DataInicio).slice(0, 10);
      /* Dia 1 de terapia no Tasy = esquema novo: não emenda com o anterior (23/10/2026). */
      const diaUm = String(p.DiaTerapia || '').trim() === '1' && atual && atual.inicio !== inicio;
      const emenda = !diaUm && atual && diasDesde(atual.fim, inicio) !== null && diasDesde(atual.fim, inicio) <= 1;
      if (emenda) {
        if (fim > atual.fim) atual.fim = fim;
        /* setor: o mais recente informado — a 1ª linha costuma ser a solicitação (2362), que não
           tem setor; a prescrição diária (2365) traz (09/12/2026: 15 cursos ficavam "sem setor") */
        if (String(p.Setor || '').trim()) atual.Setor = p.Setor;
        atual.ultima = p;
        atual.ids.push(p.ID_Prescricao);
      } else {
        atual = { Prontuario: p.Prontuario, Antibiotico: p.Antibiotico, Setor: p.Setor,
          inicio, fim, ultima: p, ids: [p.ID_Prescricao] };
        cursos.push(atual);
      }
    }
  }
  for (const c of cursos) {
    c.fimPrevisto = c.fim;
    const ate = c.fim > limite ? limite : c.fim;
    c.dias = Math.max(0, diasDesde(c.inicio, ate) || 0) + 1;
    c.diasPrevistos = (diasDesde(c.inicio, c.fim) || 0) + 1;
  }
  return cursos;
}

/* Tetos de dose DIÁRIA em mg para ADULTOS — deliberadamente conservadores: só drogas em
   que passar do teto é quase sempre erro de prescrição, não esquema agressivo legítimo.
   Setor neonatal/pediátrico fica FORA do alerta de dose (dose por peso, teto não vale). */
const TETO_DOSE_DIARIA_MG = {
  vancomicina: 4000, meropenem: 6000, cefepima: 6000, ceftriaxona: 4000,
  piperacilinatazobactam: 18000, metronidazol: 4000, clindamicina: 4800,
  linezolida: 1200, ciprofloxacino: 1200, amicacina: 1500
};
const SETOR_PEDIATRICO = /neonatal|pediatr|bercario/;

/* Alertas de antimicrobianos em uso: resistência do germe ao que está correndo, curso
   prolongado e dose acima do teto. Devolve [{tipo, curso, detalhe}] ordenado por gravidade. */
const DIAS_CURSO_PROLONGADO = 10;
function alertasDeAntibioticos(bancos, hojeISO) {
  const cursos = cursosDeAntibiotico((bancos.antibioticos || {}).prescricoes || [], hojeISO)
    .filter(c => String(c.fim) >= hojeISO);
  const sensPorCultura = new Map();
  for (const s of ((bancos.culturas || {}).sensibilidade || [])) {
    if (!sensPorCultura.has(s.ID_Cultura)) sensPorCultura.set(s.ID_Cultura, []);
    sensPorCultura.get(s.ID_Cultura).push(s);
  }
  const culturasPorPaciente = new Map();
  for (const c of ((bancos.culturas || {}).culturas || [])) {
    if (c.StatusRevisao === 'descartada' || !c.Microrganismo) continue;
    const dias = diasDesde(c.DataColeta, hojeISO);
    if (dias === null || dias > 30 || dias < 0) continue;
    const chave = normalizarProntuario(c.Prontuario);
    if (!culturasPorPaciente.has(chave)) culturasPorPaciente.set(chave, []);
    culturasPorPaciente.get(chave).push(c);
  }
  const alertas = [];
  for (const curso of cursos) {
    const atbNorm = normalizarTexto(curso.Antibiotico);
    for (const cultura of (culturasPorPaciente.get(normalizarProntuario(curso.Prontuario)) || [])) {
      const resistente = (sensPorCultura.get(cultura.ID_Cultura) || [])
        .some(s => s.Resultado === 'R' && normalizarTexto(s.Antibiotico) === atbNorm);
      if (resistente) {
        alertas.push({ tipo: 'resistencia', curso,
          detalhe: `${cultura.Microrganismo} resistente a ${curso.Antibiotico} (${cultura.Material || 'cultura'} de ${String(cultura.DataColeta).slice(0, 10)})` });
        break;
      }
    }
    if (curso.dias >= DIAS_CURSO_PROLONGADO) {
      alertas.push({ tipo: 'duracao', curso, detalhe: `${curso.dias} dias de ${curso.Antibiotico} sem interrupção` });
    }
    if (!SETOR_PEDIATRICO.test(normalizarTexto(curso.Setor))) {
      const teto = TETO_DOSE_DIARIA_MG[atbNorm];
      const dose = analisarDose(curso.ultima.Dose);
      if (teto && dose && dose.mgDia && dose.mgDia > teto) {
        alertas.push({ tipo: 'dose', curso,
          detalhe: `${curso.Antibiotico} ${(dose.mgDia / 1000).toFixed(1)} g/dia (teto usual ${(teto / 1000).toFixed(1)} g) — conferir` });
      }
    }
  }
  const peso = { resistencia: 0, dose: 1, duracao: 2 };
  return alertas.sort((a, b) => peso[a.tipo] - peso[b.tipo]);
}

/* Liga uma avaliação feita na visita (paciente+antibiótico+data) à prescrição do extrato:
   preferindo a janela que cobre a data da visita; sem cobertura, a mais recente da mesma
   droga (a visita de hoje avalia a prescrição que está correndo, mesmo que a janela vire
   amanhã). Devolve o ID_Prescricao ou '' quando o paciente não tem a droga no extrato. */
function vincularAvaliacaoAPrescricao(avaliacao, prescricoes) {
  const alvoPaciente = normalizarProntuario(avaliacao.Prontuario);
  const alvoAtb = normalizarTexto(avaliacao.Antibiotico);
  const data = String(avaliacao.Data || avaliacao.DataDados || '').slice(0, 10);
  let maisRecente = null;
  for (const p of (prescricoes || [])) {
    if (normalizarProntuario(p.Prontuario) !== alvoPaciente) continue;
    if (normalizarTexto(p.Antibiotico) !== alvoAtb) continue;
    const inicio = String(p.DataInicio || '').slice(0, 10);
    const fim = String(p.DataFim || '9999-12-31').slice(0, 10);
    if (data && inicio <= data && data <= fim) return p.ID_Prescricao;
    if (!maisRecente || String(p.DataInicio) > String(maisRecente.DataInicio)) maisRecente = p;
  }
  return maisRecente ? maisRecente.ID_Prescricao : '';
}

/* Monta a linha que vai para o banco a partir de um registro já normalizado.
   Usado tanto pelo assistente passo a passo quanto pela importação em lote. */
function montarLinhaImportada(registro, tipo, id, usuario, agora, tempoCorte) {
  const definicao = TIPOS_RELATORIO[tipo];
  const linha = { [definicao.campoID]: id, CriadoPor: usuario, CriadoEm: agora, ...definicao.fixos };
  for (const campo of definicao.campos) {
    if (!campo.paraPacientes) linha[campo.id] = registro[campo.id];
  }
  /* Tipos sem coluna de prontuário no relatório (analise_atb): o prontuário RESOLVIDO
     pelo atendimento não está nos campos declarados — sem esta linha ele se perdia na
     gravação, mesmo com a deduplicação já o usando. */
  if (definicao.resolvePorAtendimento && !definicao.campos.some(c => c.id === 'Prontuario')) {
    linha.Prontuario = registro.Prontuario || '';
  }
  if (tipo === 'cirurgias') {
    /* ProcedimentoNHSN = categoria do classificador sobre o texto CRU; o sinônimo/termo que a
       pessoa escolheu na importação só vale quando o classificador não decide. */
    linha.Procedimento = (registro._originais && registro._originais.Procedimento) || registro.Procedimento;
    linha.ProcedimentoNHSN = categoriaDoProcedimento(linha.Procedimento, registro.Procedimento);
    /* Telefone é paraPacientes (vai ao cadastro), mas guardamos TAMBÉM na própria cirurgia:
       o telefone do relatório pertence àquela cirurgia e a vigilância pós-alta o usa mesmo
       quando o prontuário não cruzou (registro provisório AT-) ou o cadastro ficou sem número. */
    linha.Telefone = registro.Telefone || '';
    enriquecerCirurgia(linha, tempoCorte);
  } else if (tipo === 'antibioticos') {
    /* Os campos de parecer pertencem à aba de AVALIAÇÕES, não à de prescrições: aqui
       viram só o resumo em ParecerInfecto, que é a coluna que a prescrição já tinha. */
    const definicaoInfecto = String(registro.DefinicaoInfecto || '').trim();
    const observacao = String(registro.ObservacaoAvaliacao || '').trim();
    if (definicaoInfecto || observacao) {
      linha.ParecerInfecto = [definicaoInfecto, observacao].filter(Boolean).join(' — ').slice(0, 250);
    }
    ['DataAvaliacao', 'Avaliador', 'DefinicaoInfecto', 'Topografia', 'OrigemInfeccao', 'ObservacaoAvaliacao']
      .forEach(campo => { delete linha[campo]; });
  } else if (tipo === 'iras') {
    linha.DispositivoAssociado = normalizarDispositivo(registro.DispositivoAssociado);
  } else if (tipo === 'dispositivos') {
    linha.Categoria = categoriaDispositivo(registro.Dispositivo);
  } else if (tipo === 'internacoes') {
    linha.Obito = /obito/.test(normalizarTexto(registro.Desfecho)) ? 'S' : 'N';
    linha.NumeroProntuario = registro.NumeroProntuario || '';
    delete linha.CodigoPessoa;        /* já virou a chave Prontuario; não é coluna da internação */
  } else if (tipo === 'higiene_maos') {
    Object.assign(linha, normalizarObservacaoHigiene(linha));
    /* Object.assign copia, mas não apaga: a coluna crua da adesão precisa sair à mão. */
    delete linha.Adesao;
    linha.Ocorrencia = registro.Ocorrencia || 1;
  } else if (tipo === 'antimicrobianos') {
    linha.Nome = principioAtivo(registro.Apresentacao);
  } else if (tipo === 'isolamentos') {
    linha.TipoPrecaucao = tipoPrecaucao(registro.TipoPrecaucao);
    linha.VistoEm = registro._vistoEm || String(registro.DataInicio || '').slice(0, 10);
  } else if (tipo === 'sepse') {
    linha.Setor = setorDeSepse(registro.Setor);
    linha.Desfecho = desfechoDeSepse(registro.Desfecho);
    linha.FocoInfeccioso = focoDeSepse(registro.FocoInfeccioso);
    linha.ClassificacaoNEWS = /^\d{1,2}$/.test(String(registro.ClassificacaoNEWS || '').trim())
      ? String(registro.ClassificacaoNEWS).trim() : '';
    linha.SituacaoAntibiotico = situacaoAntibiotico((registro._textosHora || {}).HoraAntibiotico);
    const nota = String(registro.MotivoExclusao || '').trim();
    linha.ExcluidoIndicadores = /retirad|tirar do indicador/i.test(nota) ? 'S' : 'N';
    enriquecerSepse(linha, registro._justificativas);
  } else if (tipo === 'passagem_setor') {
    /* Data em número do Excel (46295,5 = 2026-10-01 12:00) vira ISO com hora — no banco de
       07/10 entrou assim, e com o CÓDIGO do setor no lugar do nome (ver reconciliarPassagens). */
    for (const campo of ['EntradaSetor', 'SaidaSetor']) {
      const v = linha[campo];
      const n = typeof v === 'number' ? v : (/^\d{5}(?:[.,]\d+)?$/.test(String(v || '').trim()) ? Number(String(v).replace(',', '.')) : NaN);
      if (isFinite(n) && n > 40000 && n < 80000) {
        const ms = Date.UTC(1899, 11, 30) + n * 864e5;
        linha[campo] = new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
      } else if (v) linha[campo] = dataHoraISO(v) || String(v);
    }
  } else if (tipo === 'culturas') {
    linha.Antibiograma = registro.Antibiograma || '';
    /* Sítio do swab de vigilância (retal/orofaringe/nasal…) vem do material CRU do laudo —
       o vocabulário reduz tudo a "Swab de vigilância" (03/11/2026). */
    if (typeof sitioDoSwab === 'function') {
      const bruto = (registro._originais && registro._originais.Material) || registro.Material;
      linha.SitioSwab = sitioDoSwab(bruto) || sitioDoSwab(registro.Material) || '';
    }
    const classificacao = classificacaoCanonica(registro.AvaliacaoCCIH);
    /* Relatório que já vem classificado pela CCIH entra revisado — não faz sentido
       pedir de novo uma revisão que o serviço já fez. */
    if (classificacao) {
      linha.AvaliacaoCCIH = classificacao;
      linha.StatusRevisao = classificacao === 'Não é cultura' ? 'descartada' : 'avaliada';
    } else {
      /* Sem classificação no relatório, a triagem tenta resolver sozinha. O status fica
         'triagem' (e não 'avaliada') para que se saiba que foi o app, não a CCIH — quem
         revisa continua podendo reclassificar, e a regra pode ser reaplicada sem apagar
         julgamento humano. */
      const triagem = preClassificarCultura(linha);
      linha.AvaliacaoCCIH = triagem;
      linha.StatusRevisao = triagem ? 'triagem' : 'pendente';
    }
    /* "negativo"/"não detectável" no campo de gene não é mecanismo — ver mecanismoCanonico. */
    linha.MecanismoResistencia = mecanismoCanonico(linha.MecanismoResistencia);
    const separado = separarMecanismoDoNome(linha.Microrganismo);
    if (separado) {
      linha.Microrganismo = separado.nome;
      if (!linha.MecanismoResistencia) linha.MecanismoResistencia = separado.mecanismo;
    }
    if (registro.Microrganismo === NAO_CULTURA) {
      linha.Microrganismo = (registro._originais && registro._originais.Microrganismo) || '';
      linha.StatusRevisao = 'descartada';
      linha.AvaliacaoCCIH = 'Não é cultura';
    }
  }
  return linha;
}

function proximoID(existentes, campoID, prefixo) {
  let maior = 0;
  for (const r of existentes) {
    const m = new RegExp('^' + prefixo + '-(\\d+)$').exec(String(r[campoID] || ''));
    if (m) maior = Math.max(maior, Number(m[1]));
  }
  let contador = maior;
  return () => `${prefixo}-${String(++contador).padStart(6, '0')}`;
}

/* Converte o texto do relatório de culturas do laboratório (PDF "Relatório de
   estatística de resultado") numa tabela bruta no formato do importador.
   Sem prontuário no relatório: gera identificador estável nascimento+iniciais. */
function analisarPDFCulturas(linhasTexto) {
  if (!linhasTexto.some(l => /^O\.S\.:/.test(l.trim()))) return null;
  const CABECALHO = ['Prontuario', 'Nome do Paciente', 'Data Coleta', 'Setor', 'Material', 'Resultado', 'Microorganismo', 'Mecanismo', 'Telefone', 'Antibiograma'];
  const saida = [CABECALHO];
  let paciente = null, cultura = null, emAntibiograma = false, emResultado = false;

  /* Identificação do paciente: usa o número do prontuário/atendimento quando o laudo
     traz (o laboratório passou a informar a partir de setembro/2026) e só cai no registro
     provisório nascimento+iniciais quando não vem — nos laudos antigos e nos que
     escaparem. Assim os dois formatos convivem sem trocar o leitor. */
  const identificacaoDoPaciente = p => {
    if (String(p.registro || '').trim()) return String(p.registro).trim();
    const iniciais = String(p.nome || '').trim().split(/\s+/).map(t => t[0] || '').join('').toUpperCase();
    return (p.nasc || '').replace(/\D/g, '') + (iniciais ? '-' + iniciais : '');
  };
  const ROTULO_REGISTRO = /(?:prontu[aá]rio|atendimento|interna[cç][aã]o|registro do paciente|matr[ií]cula)\s*(?:n[º°.]?)?\s*[:\-]?\s*(\d{3,})/i;
  const fecharCultura = () => {
    if (!paciente || !cultura) { cultura = null; return; }
    const resultado = cultura.resultado.replace(/\s+/g, ' ').trim();
    let micro = '', mecanismo = '', classe = 'negativa';
    /* O laboratório itálica (tildes ~ ~) só o binômio latino; qualificadores que NÃO são
       epíteto de espécie ficam FORA das tildes: "~Staphylococcus~ coagulase negativo",
       "~Enterococcus~ sp.", "~Streptococcus~ do grupo B". Pegar só o conteúdo entre tildes
       deixava o nome em nível de GÊNERO (SCN virava "Staphylococcus" → alias → S. aureus;
       "Enterococcus sp." virava "Enterococcus" → E. faecalis). Incluímos o qualificador logo
       após a tilde de fechamento. */
    const m = /~([^~]+)~\s*([\s\S]*)/.exec(resultado);
    /* NEGATIVO vem antes de qualquer tilde: "Ausência de crescimento de ~Streptococcus~ do
       grupo b" (pesquisa de SGB negativa) tem organismo em itálico mas NÃO cresceu — a tilde
       não pode vencer o "ausência". */
    const negativo = /^(ausencia|aus[eê]ncia) de crescimento|^n[aã]o houve crescimento|^negativ/i.test(resultado);
    if (negativo) { classe = 'negativa'; micro = ''; }
    /* Pesquisa de SGB positiva: "Crescimento de ~Streptococcus~ do grupo b/~Streptococcus
       agalactiae~" — é S. agalactiae, não "Streptococcus spp". */
    else if (/streptococcus.*(do )?grupo b\b|agalactiae/i.test(resultado)) { classe = 'positiva'; micro = 'Streptococcus agalactiae (grupo B)'; }
    /* Resultado PRELIMINAR ("Coco Gram Positivo sugestivo de ~Staphylococcus~ sp.") não é
       identificação: fica como o preliminar, não como a espécie sugerida. */
    else if (/sugestivo de/i.test(resultado)) { classe = 'positiva'; micro = resultado.replace(/~/g, '').replace(/\s*sugestivo de.*$/i, '').trim() || resultado.replace(/~/g, ''); }
    else if (m) {
      micro = m[1].trim();
      const qual = /^((?:coagulase\s+negativ[oa])|(?:sp{1,2}\.?)|(?:subsp\.?\s+\S+)|(?:(?:do\s+)?grupo\s+[\wà-ú]+)|(?:n[ãa]o\s+fermentador\w*))/i.exec(m[2].trim());
      if (qual) micro = (micro + ' ' + qual[1]).replace(/\s+/g, ' ').trim();
      classe = 'positiva';
    }
    else if (/resistentes? aos? carbapen/i.test(resultado) && !/^n[aã]o houve/i.test(resultado)) {
      classe = 'positiva';
      mecanismo = 'Resistente a carbapenêmicos';
      micro = (resultado.split(/resistentes? aos?/i)[0] || '').trim() || 'Bacilo Gram negativo';
    } else if (/houve crescimento de /i.test(resultado) && !/^n[aã]o houve/i.test(resultado)) {
      classe = 'positiva';
      micro = (/houve crescimento de (.+?)(?: na amostra| resistente|\.|$)/i.exec(resultado) || [])[1] || resultado;
      if (/\bMRSA\b/i.test(micro)) { micro = 'Staphylococcus aureus'; mecanismo = 'MRSA'; }
      if (/\bVRE\b/i.test(micro)) { micro = micro.replace(/\s*\(?VRE\)?/i, '').trim() || 'Enterococcus spp'; mecanismo = 'VRE'; }
    } else if (!/^n[aã]o houve/i.test(resultado) && resultado) {
      classe = 'positiva'; micro = resultado.replace(/\.$/, '');
    }
    saida.push([identificacaoDoPaciente(paciente), paciente.nome, cultura.dataColeta, paciente.setor,
      cultura.material, classe, micro, mecanismo, paciente.telefone,
      cultura.antibiograma.map(a => a.nome + ': ' + a.res).join('; ')]);
    cultura = null;
  };

  for (const bruta of linhasTexto) {
    const linha = String(bruta).replace(/\u00a0/g, ' ').trimEnd();
    const t = linha.trim();
    if (!t || /^Relatório de estatística|^Período:|^Idade: 0 à|^Sexo: Masculino \/ Feminino|^Limite:|^Parâmetro\b|^Todos os parâmetros|^Uni\. Coleta|^Emitido em/.test(t)) continue;

    let m = /^O\.S\.:\s*\S+\s+Data:.*?Paciente:\s*(.+)$/.exec(t);
    if (m) {
      fecharCultura();
      paciente = { nome: m[1].trim(), nasc: '', setor: '', telefone: '', registro: '' };
      const registroNaLinha = ROTULO_REGISTRO.exec(t);
      if (registroNaLinha) paciente.registro = registroNaLinha[1];
      emAntibiograma = emResultado = false;
      continue;
    }
    if (!paciente) continue;
    if (!paciente.registro) {
      const registroNaLinha = ROTULO_REGISTRO.exec(t);
      if (registroNaLinha) paciente.registro = registroNaLinha[1];
    }
    m = /Data nasc\.:\s*(\d{2}\/\d{2}\/\d{4})/.exec(t);
    if (m) {
      paciente.nasc = m[1];
      const u = /Unidade coleta:\s*(.+)$/.exec(t);
      if (u) paciente.setor = u[1].trim();
      continue;
    }
    m = /^Telefone:\s*([^A-Z]*?)(?:Endereco|$)/.exec(t);
    if (m) { paciente.telefone = m[1].trim(); continue; }
    if (/^Procedimento:/.test(t)) {
      fecharCultura();
      cultura = { material: '', dataColeta: '', resultado: '', antibiograma: [] };
      emAntibiograma = emResultado = false;
      continue;
    }
    if (!cultura) continue;
    m = /^Material:\s+(.+?)\s{2,}Data coleta:\s*(\d{2}\/\d{2}\/\d{4})/.exec(t);
    if (m) { cultura.material = m[1].trim(); cultura.dataColeta = m[2]; continue; }
    m = /^Grupo:.*?Resultado:\s*(.*)$/.exec(t);
    if (m) { cultura.resultado = m[1]; emResultado = true; emAntibiograma = false; continue; }
    if (/^Antimicrobiano\b/.test(t)) { emAntibiograma = true; emResultado = false; continue; }
    if (emAntibiograma) {
      m = /^(.+?)\s{2,}(Sensível|Sensivel|Resistente|Intermediári\w*|Intermediario)\b/.exec(t);
      if (m) {
        cultura.antibiograma.push({ nome: m[1].replace(/\s*\?\s*/g, '-').trim(), res: m[2] });
        continue;
      }
      emAntibiograma = false;
    }
    if (emResultado && /^[a-zà-ú~]/i.test(t) && !/^(Status|Fonte|Endereco|Sexo|Telefone):/i.test(t)) {
      cultura.resultado += ' ' + t;
      continue;
    }
    emResultado = false;
  }
  fecharCultura();
  return saida.length > 1 ? saida : null;
}

/* Converte o relatório hierárquico de dispositivos invasivos (linha do paciente
   seguida das linhas de dispositivos, datas sem ano) numa tabela plana. */
function analisarInvasivos(linhas) {
  if (!linhas.length || !/dispositivos por per/i.test(String((linhas[0] || [])[0] || ''))) return null;
  let anoFim = null, mesFim = null;
  for (const l of linhas.slice(0, 6)) {
    const m = /To:\s*(\d{2})\/(\d{2})\/(\d{4})/.exec(l.join(' '));
    if (m) { mesFim = Number(m[2]); anoFim = Number(m[3]); }
  }
  const anoDe = mes => (anoFim === null ? '' : (mes > mesFim ? anoFim - 1 : anoFim));
  const dataCompleta = v => {
    const m = /^(\d{2})\/(\d{2})(?:\s+(\d{1,2}:\d{2}))?/.exec(String(v || '').trim());
    if (!m) return '';
    return `${m[1]}/${m[2]}/${anoDe(Number(m[2]))}`;
  };
  const saida = [['Nome', 'Dispositivo', 'Data Instalacao', 'Data Retirada', 'Status']];
  let paciente = '';
  for (const linha of linhas) {
    const nome = String(linha[1] || '').trim();
    const dispositivo = String(linha[2] || '').trim();
    const instalacao = String(linha[5] || '').trim();
    if (nome && !dispositivo && !/^paciente$/i.test(nome)) { paciente = nome; continue; }
    if (dispositivo && /\d{2}\/\d{2}/.test(instalacao) && paciente) {
      saida.push([paciente, dispositivo, dataCompleta(instalacao), dataCompleta(linha[8]), String(linha[10] || '').trim()]);
    }
  }
  return saida.length > 1 ? saida : null;
}

function categoriaDispositivo(nome) {
  const n = normalizarTexto(nome);
  if (n.includes('venosocentral') || n.includes('insercaoperiferica') || n.includes('umbilical')) return 'CVC';
  if (n.includes('ventilacao')) return 'VM';
  if (n.includes('vesical')) return 'SVD';
  if (n.includes('venosoperiferico')) return 'CVP';
  if (n.includes('arterial')) return 'PAI';
  if (n.includes('nasoenteral') || n.includes('nasogastrica')) return 'SNE';
  return 'Outro';
}

/* Aplica o relatório de altas sobre as internações existentes (elo: nº do atendimento). */
function aplicarAltas(internacoes, registros) {
  const porAtendimento = new Map();
  for (const i of internacoes) {
    const chave = String(i.Atendimento || '').trim();
    if (chave) porAtendimento.set(chave, i);
  }
  let atualizadas = 0, semCorrespondencia = 0, semMudanca = 0;
  for (const r of registros) {
    const alvo = porAtendimento.get(String(r.Atendimento || '').trim());
    if (!alvo) { semCorrespondencia++; continue; }
    let mudou = false;
    if (r.DataAlta && alvo.DataAlta !== r.DataAlta) { alvo.DataAlta = r.DataAlta; mudou = true; }
    if (r.Desfecho && alvo.Desfecho !== r.Desfecho) { alvo.Desfecho = r.Desfecho; mudou = true; }
    const obito = normalizarTexto(r.Obito) === 's' || /obito/.test(normalizarTexto(r.Desfecho)) ? 'S' : (r.Obito ? 'N' : '');
    if (obito && alvo.Obito !== obito) { alvo.Obito = obito; mudou = true; }
    if (mudou) atualizadas++; else semMudanca++;
  }
  return { atualizadas, semCorrespondencia, semMudanca };
}

/* Reimportação de internações: a mesma internação (atendimento+prontuário) que
   reaparece com alta/desfecho/setor novos atualiza a linha existente. */
function atualizarInternacoesExistentes(internacoes, registros) {
  const chaveDe = r => normalizarTexto(r.Atendimento) + '|' + normalizarTexto(normalizarProntuario(r.Prontuario));
  const porChave = new Map(internacoes.map(i => [chaveDe(i), i]));
  let atualizadas = 0;
  for (const r of registros) {
    const alvo = porChave.get(chaveDe(r));
    if (!alvo) continue;
    let mudou = false;
    for (const campo of ['DataAlta', 'Desfecho', 'SetorAtual', 'Leito', 'Clinica']) {
      const valor = String(r[campo] || '').trim();
      if (valor && alvo[campo] !== valor) { alvo[campo] = valor; mudou = true; }
    }
    /* o 2655 completa o prontuário verdadeiro nas internações que já existiam (16/12/2026) */
    const numero = String(r.NumeroProntuario || '').trim();
    if (numero && String(alvo.NumeroProntuario || '') !== numero) { alvo.NumeroProntuario = numero; mudou = true; }
    if (mudou) {
      alvo.Obito = /obito/.test(normalizarTexto(alvo.Desfecho)) ? 'S' : 'N';
      atualizadas++;
    }
  }
  return atualizadas;
}

/* Auto-reparo: cirurgias antigas gravadas sem prontuário (antes da cascata de
   identificação) são consertadas na próxima importação — ou removidas se irreparáveis. */
function repararCirurgiasSemIdentificacao(cirurgias, internacoes) {
  const mapa = new Map();
  for (const i of internacoes || []) {
    const atendimento = String(i.Atendimento || '').trim();
    if (atendimento) mapa.set(atendimento, normalizarProntuario(i.Prontuario));
  }
  let reparadas = 0, removidas = 0;
  const resultado = [];
  for (const cirurgia of cirurgias || []) {
    if (String(cirurgia.Prontuario || '').trim()) { resultado.push(cirurgia); continue; }
    const atendimento = String(cirurgia.Atendimento || '').replace(/\D/g, '');
    const real = atendimento && mapa.get(atendimento);
    if (real) { cirurgia.Prontuario = real; reparadas++; resultado.push(cirurgia); }
    else if (atendimento) { cirurgia.Prontuario = 'AT-' + atendimento; reparadas++; resultado.push(cirurgia); }
    else removidas++;
  }
  return { cirurgias: resultado, reparadas, removidas };
}

function resolverProntuarioPorAtendimento(registros, internacoes) {
  const mapa = new Map();
  for (const i of internacoes) {
    const chave = String(i.Atendimento || '').trim();
    if (chave) mapa.set(chave, normalizarProntuario(i.Prontuario));
  }
  let resolvidos = 0;
  for (const r of registros) {
    if (!String(r.Prontuario || '').trim() && r.Atendimento && mapa.has(String(r.Atendimento).trim())) {
      r.Prontuario = mapa.get(String(r.Atendimento).trim());
      resolvidos++;
    }
  }
  return resolvidos;
}

/* Laudos do laboratório trazem um número PRÓPRIO no campo de prontuário (série 8000xxxx,
   confirmado por ele em 22/09/2026: "não é o da internação"). Sem isto, cada leva criava um
   paciente novo por laudo. Resolve pelo NOME + DATA: o registro cujo prontuário não é um
   prontuário conhecido do censo (ou está vazio) e cujo nome tem EXATAMENTE um paciente com
   internação cobrindo a data (folga de alguns dias antes da entrada — coleta na espera/
   emergência antecede a internação formal) passa a esse prontuário. O número do laudo fica
   em _originais.Prontuario. Ambiguidade (dois homônimos internados) não resolve: fica
   como veio, para a unificação com prova decidir depois. */
function resolverProntuarioPorNomeEData(registros, pacientes, internacoes, opcoes) {
  opcoes = opcoes || {};
  const campoData = opcoes.campoData || 'DataColeta';
  const folga = opcoes.folgaDias != null ? opcoes.folgaDias : 3;
  const intsPorPront = new Map();
  for (const i of (internacoes || [])) {
    const p = normalizarProntuario(i.Prontuario);
    const d = String(i.DataInternacao || '').slice(0, 10);
    if (!p || !/^\d{4}-/.test(d)) continue;
    if (!intsPorPront.has(p)) intsPorPront.set(p, []);
    intsPorPront.get(p).push({ inicio: d, fim: String(i.DataAlta || '').slice(0, 10) });
  }
  const prontsPorNome = new Map();
  for (const p of (pacientes || [])) {
    const k = normalizarProntuario(p.Prontuario), nome = normalizarTexto(p.Nome);
    if (!k || !nome || !intsPorPront.has(k)) continue;
    if (!prontsPorNome.has(nome)) prontsPorNome.set(nome, new Set());
    prontsPorNome.get(nome).add(k);
  }
  const cobre = (ints, d) => ints.some(i => {
    const limite = new Date(Date.parse(i.inicio + 'T00:00:00Z') - folga * 864e5).toISOString().slice(0, 10);
    return limite <= d && (!i.fim || i.fim >= d);
  });
  let resolvidos = 0;
  for (const r of (registros || [])) {
    const atual = normalizarProntuario(r.Prontuario);
    if (atual && intsPorPront.has(atual)) continue;            /* prontuário de verdade: não mexe */
    const nome = normalizarTexto(r.NomePaciente || r.Nome);
    const d = String(r[campoData] || '').slice(0, 10);
    if (!nome || !/^\d{4}-/.test(d)) continue;
    const candidatos = [...(prontsPorNome.get(nome) || [])].filter(k => cobre(intsPorPront.get(k), d));
    if (candidatos.length !== 1 || candidatos[0] === atual) continue;
    r._originais = r._originais || {};
    if (r._originais.Prontuario === undefined) r._originais.Prontuario = r.Prontuario;
    r.Prontuario = candidatos[0];
    resolvidos++;
  }
  return resolvidos;
}

function resolverProntuarioPorNome(registros, pacientes) {
  const porNome = new Map();
  for (const p of pacientes) {
    const chave = normalizarTexto(p.Nome);
    if (!chave) continue;
    porNome.set(chave, porNome.has(chave) ? null : normalizarProntuario(p.Prontuario));
  }
  let resolvidos = 0;
  for (const r of registros) {
    if (String(r.Prontuario || '').trim()) continue;
    const achado = porNome.get(normalizarTexto(r.Nome || r.NomePaciente));
    if (achado) { r.Prontuario = achado; resolvidos++; }
  }
  return resolvidos;
}

/* Internações de um paciente que cobrem uma data, com folga de alguns dias nas pontas
   (exame colhido no dia da alta é rotina). */
function internacoesNaData(internacoes, dataISO, folgaDias) {
  const folga = (folgaDias === undefined ? 1 : folgaDias) * 86400000;
  const alvo = Date.parse(String(dataISO).slice(0, 10) + 'T00:00:00Z');
  if (!isFinite(alvo)) return [];
  return (internacoes || []).filter(i => {
    const inicio = Date.parse(String(i.DataInternacao).slice(0, 10) + 'T00:00:00Z');
    if (!isFinite(inicio)) return false;
    const alta = String(i.DataAlta || '').slice(0, 10);
    const fim = alta ? Date.parse(alta + 'T00:00:00Z') : Infinity;
    if (!isFinite(fim) && alta) return false;
    return alvo >= inicio - folga && alvo <= (fim === Infinity ? Infinity : fim + folga);
  });
}

/* Descobre a que internação pertence um exame identificado só pelo nome do paciente.
   O cadastro é indexado por número de atendimento — a mesma pessoa tem um número por
   internação —, então casar só por nome é ambíguo: quem desempata é a internação que
   estava aberta na data da coleta. Devolve o número dessa internação, ou '' quando o
   nome não bate com ninguém ou quando duas internações cobrem a mesma data. */
function resolverPorNomeEData(nome, dataColeta, indice, folgaDias) {
  const candidatos = indice.get(normalizarTexto(nome)) || [];
  if (!candidatos.length) return { prontuario: '', motivo: 'nome sem correspondência' };
  const cobrem = internacoesNaData(candidatos, dataColeta, folgaDias);
  const distintos = [...new Set(cobrem.map(i => normalizarProntuario(i.Prontuario)))];
  if (distintos.length === 1) return { prontuario: distintos[0], motivo: 'internação na data' };
  if (distintos.length > 1) return { prontuario: '', motivo: 'mais de uma internação na data' };
  return { prontuario: '', motivo: 'nenhuma internação cobre a data' };
}

/* Índice nome → internações, para não varrer o banco a cada exame. */
function indicePorNome(pacientes, internacoes) {
  const nomeDe = new Map();
  for (const p of pacientes || []) {
    const chave = normalizarProntuario(p.Prontuario);
    if (chave && String(p.Nome || '').trim()) nomeDe.set(chave, normalizarTexto(p.Nome));
  }
  const indice = new Map();
  for (const i of internacoes || []) {
    const nome = nomeDe.get(normalizarProntuario(i.Prontuario));
    if (!nome) continue;
    if (!indice.has(nome)) indice.set(nome, []);
    indice.get(nome).push(i);
  }
  return indice;
}

/* O hospital usa dois números para a mesma pessoa: o prontuário (do paciente) e o
   atendimento (da internação). Quem digita à beira do leito informa o que está na pulseira,
   que ora é um, ora é outro. Este índice permite procurar nos dois espaços. */
function indiceDeIdentificacao(pacientes, internacoes) {
  const porProntuarioCadastro = new Map();
  (pacientes || []).forEach(p => {
    const chave = normalizarProntuario(p.Prontuario);
    if (chave && !porProntuarioCadastro.has(chave)) porProntuarioCadastro.set(chave, p);
  });
  const porProntuarioInternacao = new Map();
  const porAtendimento = new Map();
  (internacoes || []).forEach(i => {
    const pront = normalizarProntuario(i.Prontuario);
    const atend = normalizarProntuario(i.Atendimento);
    if (pront) {
      if (!porProntuarioInternacao.has(pront)) porProntuarioInternacao.set(pront, []);
      porProntuarioInternacao.get(pront).push(i);
    }
    if (atend) {
      if (!porAtendimento.has(atend)) porAtendimento.set(atend, []);
      porAtendimento.get(atend).push(i);
    }
  });
  return { porProntuarioCadastro, porProntuarioInternacao, porAtendimento };
}

/* Identifica o paciente a partir do número anotado e da data do registro. Tenta, em ordem:
   o cadastro; a internação pelo prontuário; a internação pelo atendimento. Entre várias
   internações, fica a que cobre a data — é o mesmo desempate usado nas culturas.
   Devolve sempre um objeto, com `encontrado: false` quando não dá para identificar, para
   a tela poder dizer "não está no cadastro" em vez de mostrar um nome vazio. */
function identificarPaciente(numero, data, indice) {
  const chave = normalizarProntuario(numero);
  if (!chave) return { encontrado: false, prontuario: '', nome: '', origem: 'sem número' };

  const noCadastro = indice.porProntuarioCadastro.get(chave);
  const escolher = lista => {
    if (!lista || !lista.length) return null;
    const cobrem = internacoesNaData(lista, data, 1);
    return cobrem[0] || lista[lista.length - 1];
  };
  const internacao = escolher(indice.porProntuarioInternacao.get(chave))
    || escolher(indice.porAtendimento.get(chave));

  if (noCadastro && String(noCadastro.Nome || '').trim()) {
    return {
      encontrado: true, prontuario: chave, nome: noCadastro.Nome,
      internacao, origem: 'cadastro'
    };
  }
  if (internacao) {
    const doAtendimento = indice.porProntuarioCadastro.get(normalizarProntuario(internacao.Atendimento));
    const doProntuario = indice.porProntuarioCadastro.get(normalizarProntuario(internacao.Prontuario));
    const registro = (doAtendimento && doAtendimento.Nome ? doAtendimento : null)
      || (doProntuario && doProntuario.Nome ? doProntuario : null);
    return {
      encontrado: !!(registro && registro.Nome), prontuario: chave,
      nome: registro ? registro.Nome : '', internacao,
      origem: 'internação'
    };
  }
  return { encontrado: false, prontuario: chave, nome: '', origem: 'não encontrado' };
}

/* Unificação de pacientes: pseudo-registro (nascimento+iniciais, gerado do PDF do
   laboratório) casado com o prontuário verdadeiro vindo dos demais relatórios. */
function ehPseudoProntuario(prontuario) {
  const s = String(prontuario || '').trim();
  return /^\d{8}-[A-ZÀ-Ú]+$/.test(s) || /^AT-\d+$/.test(s);
}

/* Nomes compatíveis para a unificação por atendimento: iguais, um vazio (fonte sem nome)
   ou um truncado do outro (relatórios cortam nomes longos em larguras diferentes). */
function _nomesCompativeis(a, b) {
  return !a || !b || a === b || a.startsWith(b) || b.startsWith(a);
}

/* Pacientes cujo "prontuário" é na verdade um ATENDIMENTO: relatórios de origem que só
   trazem o nº do atendimento (leva de culturas de ago/2026) criaram um paciente novo por
   internação. Quando a internação correspondente é conhecida, a troca pelo prontuário real
   é determinística — o nome só serve de trava de segurança: se divergir de verdade (não
   for truncamento), o par vai para `conflitos` e fica para revisão humana. */
function paresAtendimentoProntuario(pacientes, internacoes) {
  const pronDoAt = new Map(), pronReais = new Set();
  for (const i of (internacoes || [])) {
    const a = normalizarProntuario(i.Atendimento), p = normalizarProntuario(i.Prontuario);
    if (p) pronReais.add(p);
    if (a && p) pronDoAt.set(a, p);
  }
  const nomeDoPron = new Map(), nomeCruDoPron = new Map();
  for (const p of (pacientes || [])) {
    const k = normalizarProntuario(p.Prontuario);
    if (k && !nomeDoPron.has(k) && String(p.Nome || '').trim()) {
      nomeDoPron.set(k, normalizarTexto(p.Nome));
      nomeCruDoPron.set(k, String(p.Nome).trim());
    }
  }
  const pares = [], conflitos = [];
  for (const p of (pacientes || [])) {
    const k = normalizarProntuario(p.Prontuario);
    if (!k || pronReais.has(k)) continue;          /* prontuário de verdade: não é atendimento */
    const alvo = pronDoAt.get(k);
    if (!alvo || alvo === k) continue;
    const par = { de: p.Prontuario, para: alvo, nome: p.Nome || '', nomePara: nomeCruDoPron.get(alvo) || '' };
    if (_nomesCompativeis(normalizarTexto(p.Nome), nomeDoPron.get(alvo))) pares.push(par);
    else conflitos.push(par);
  }
  return { pares, conflitos };
}

/* Conserta NA IMPORTAÇÃO registros cujo campo de prontuário traz um atendimento conhecido.
   Só mexe quando (a) o registro não tem coluna própria de atendimento (quem tem as duas já
   distingue), (b) o valor NÃO é um prontuário real conhecido e (c) casa com o atendimento
   de uma internação importada. Evita que cada leva dessas crie pacientes duplicados. */
function corrigirProntuarioAtendimento(registros, internacoes) {
  const pronDoAt = new Map(), pronReais = new Set();
  for (const i of (internacoes || [])) {
    const a = normalizarProntuario(i.Atendimento), p = normalizarProntuario(i.Prontuario);
    if (p) pronReais.add(p);
    if (a && p) pronDoAt.set(a, p);
  }
  let corrigidos = 0;
  for (const r of (registros || [])) {
    if (String(r.Atendimento || '').trim()) continue;
    const k = normalizarProntuario(r.Prontuario);
    if (!k || pronReais.has(k)) continue;
    const alvo = pronDoAt.get(k);
    if (alvo) { r.Prontuario = alvo; corrigidos++; }
  }
  return corrigidos;
}

/* Identidade fragmentada com PROVA de internação (achado de 22/09/2026: 9% das culturas de
   setores de internação não tinham internação cobrindo a coleta, e 7 em 10 delas eram só
   isto): o mesmo nome existe sob dois números — um sem internação nenhuma (veio de uma
   leva de culturas anterior ao censo, com nº de atendimento ou número antigo no lugar do
   prontuário) e outro com internações no censo. A sugestão só sai quando (a) o registro
   órfão não tem internação própria, (b) há EXATAMENTE um homônimo com internações e (c) ao
   menos uma cultura do órfão cai dentro de uma internação do homônimo (folga de alguns
   dias antes da entrada: coleta na espera/emergência antecede a internação formal). Nome
   igual sem cultura coincidente NÃO basta — pode ser outra pessoa. */
function sugerirUnificacoesPorInternacao(pacientes, internacoes, culturas, opcoes) {
  const folga = (opcoes && opcoes.folgaDias != null) ? opcoes.folgaDias : 3;
  const intsPorPront = new Map(), atendimentosPorPront = new Map();
  for (const i of (internacoes || [])) {
    const p = normalizarProntuario(i.Prontuario);
    const d = String(i.DataInternacao || '').slice(0, 10);
    if (!p || !/^\d{4}-/.test(d)) continue;
    if (!intsPorPront.has(p)) { intsPorPront.set(p, []); atendimentosPorPront.set(p, new Set()); }
    intsPorPront.get(p).push({ inicio: d, fim: String(i.DataAlta || '').slice(0, 10) });
    if (normalizarProntuario(i.Atendimento)) atendimentosPorPront.get(p).add(normalizarProntuario(i.Atendimento));
  }
  const datasPorPront = new Map();
  for (const c of (culturas || [])) {
    const p = normalizarProntuario(c.Prontuario);
    const d = String(c.DataColeta || '').slice(0, 10);
    if (!p || !/^\d{4}-/.test(d)) continue;
    if (!datasPorPront.has(p)) datasPorPront.set(p, []);
    datasPorPront.get(p).push(d);
  }
  const porNome = new Map();
  for (const p of (pacientes || [])) {
    const nome = normalizarTexto(p.Nome);
    if (!nome || p.Descartado === 'S') continue;
    if (!porNome.has(nome)) porNome.set(nome, []);
    porNome.get(nome).push(p);
  }
  const cobre = (ints, d) => ints.some(i => {
    const limite = new Date(Date.parse(i.inicio + 'T00:00:00Z') - folga * 864e5).toISOString().slice(0, 10);
    return limite <= d && (!i.fim || i.fim >= d);
  });
  const sugestoes = [];
  for (const lista of porNome.values()) {
    if (lista.length < 2) continue;
    const comInternacao = lista.filter(p => intsPorPront.has(normalizarProntuario(p.Prontuario)));
    /* Caso à parte: o número do homônimo A é o Nº DE ATENDIMENTO de uma internação do
       homônimo B — o censo prova que A é um atendimento de B, mesmo que A também tenha
       internações próprias (o censo traz a mesma pessoa sob os dois números). */
    for (const a of lista) {
      const ka = normalizarProntuario(a.Prontuario);
      const donos = comInternacao.filter(b => b !== a && atendimentosPorPront.get(normalizarProntuario(b.Prontuario)).has(ka));
      if (donos.length === 1) {
        sugestoes.push({ de: a.Prontuario, para: donos[0].Prontuario, nome: a.Nome,
          motivo: 'número é o atendimento de uma internação do homônimo' });
      }
    }
    if (comInternacao.length !== 1) continue;
    const alvo = comInternacao[0];
    const intsAlvo = intsPorPront.get(normalizarProntuario(alvo.Prontuario));
    for (const orfao of lista) {
      if (orfao === alvo || sugestoes.some(x => x.de === orfao.Prontuario)) continue;
      const datas = datasPorPront.get(normalizarProntuario(orfao.Prontuario)) || [];
      const cobertas = datas.filter(d => cobre(intsAlvo, d)).length;
      if (!cobertas) continue;
      sugestoes.push({ de: orfao.Prontuario, para: alvo.Prontuario, nome: orfao.Nome,
        motivo: `${cobertas} de ${datas.length} cultura(s) dentro de internação do homônimo` });
    }
  }
  return sugestoes;
}

/* culturas (opcional): com elas, entram também as unificações por nome + prova de
   internação (sugerirUnificacoesPorInternacao). */
function sugerirUnificacoes(pacientes, internacoes, culturas) {
  const pseudos = pacientes.filter(p => ehPseudoProntuario(p.Prontuario) && String(p.Nome || '').trim()
    && p.Descartado !== 'S');
  const reais = pacientes.filter(p => !ehPseudoProntuario(p.Prontuario) && String(p.Nome || '').trim());
  const porNome = new Map();
  for (const r of reais) {
    const chave = normalizarTexto(r.Nome);
    if (!porNome.has(chave)) porNome.set(chave, []);
    porNome.get(chave).push(r);
  }
  const sugestoes = [];
  for (const pseudo of pseudos) {
    const candidatos = porNome.get(normalizarTexto(pseudo.Nome)) || [];
    if (candidatos.length === 1) {
      sugestoes.push({ de: pseudo.Prontuario, para: candidatos[0].Prontuario, nome: pseudo.Nome });
    }
  }
  /* Com as internações em mãos, os pacientes-atendimento também entram como sugestão. */
  if (internacoes && internacoes.length) {
    const vistos = new Set(sugestoes.map(s => normalizarProntuario(s.de)));
    for (const par of paresAtendimentoProntuario(pacientes, internacoes).pares) {
      if (!vistos.has(normalizarProntuario(par.de))) { vistos.add(normalizarProntuario(par.de)); sugestoes.push(par); }
    }
    if (culturas && culturas.length) {
      for (const par of sugerirUnificacoesPorInternacao(pacientes, internacoes, culturas)) {
        if (!vistos.has(normalizarProntuario(par.de))) { vistos.add(normalizarProntuario(par.de)); sugestoes.push(par); }
      }
    }
  }
  /* nome: do registro duplicado ou, quando ele nasceu sem nome (prescrição do 2365 identificada só
     pelo atendimento), do cadastro verdadeiro — a tela não pode mostrar linha em branco */
  const nomePorPront = new Map((pacientes || []).map(p => [normalizarProntuario(p.Prontuario), String(p.Nome || '').trim()]));
  for (const sg of sugestoes) if (!String(sg.nome || '').trim()) sg.nome = nomePorPront.get(normalizarProntuario(sg.para)) || nomePorPront.get(normalizarProntuario(sg.de)) || '';
  /* unificar um provisório em OUTRO provisório sem nome (AT-<atendimento> criado pela foto) não
     ajuda ninguém: quando o censo trouxer o prontuário, os dois caem na mesma unificação */
  return sugestoes.filter(sg => !(ehPseudoProntuario(sg.para) && !String(sg.nome || '').trim()));
}

/* "Não é paciente internado": o registro provisório (pseudo-prontuário do laboratório ou
   do centro cirúrgico) é marcado como descartado e o que ele carregava sai dos dados
   válidos — culturas e cirurgias viram 'descartada'. NADA é apagado: o descarte fica
   assinado no cadastro e a reversão devolve tudo como 'pendente', para revisão humana
   (uma cultura que já era descartada antes volta como pendente na reversão — melhor
   reaparecer na fila do que sumir dado válido). */
function descartarRegistroProvisorio(bancoPacientes, bancoCulturas, bancoCirurgias, prontuario, autor, quando) {
  const chave = normalizarProntuario(prontuario);
  const cadastro = ((bancoPacientes || {}).pacientes || [])
    .find(p => normalizarProntuario(p.Prontuario) === chave);
  if (!cadastro) throw new Error('Registro não encontrado no cadastro.');
  if (!ehPseudoProntuario(cadastro.Prontuario)) {
    throw new Error('Só registros provisórios (laboratório/centro cirúrgico) podem ser descartados.');
  }
  cadastro.Descartado = 'S';
  cadastro.DescartadoPor = autor;
  cadastro.DescartadoEm = quando;
  let culturas = 0, cirurgias = 0;
  for (const c of ((bancoCulturas || {}).culturas || [])) {
    if (normalizarProntuario(c.Prontuario) !== chave || c.StatusRevisao === 'descartada') continue;
    c.StatusRevisao = 'descartada';
    culturas++;
  }
  for (const c of ((bancoCirurgias || {}).cirurgias || [])) {
    if (normalizarProntuario(c.Prontuario) !== chave || c.StatusVigilancia === 'descartada') continue;
    c.StatusVigilancia = 'descartada';
    c.ObservacoesVigilancia = acrescentarObservacao(c.ObservacoesVigilancia, '',
      'Registro provisório descartado: não é paciente internado.', autor, quando);
    cirurgias++;
  }
  return { culturas, cirurgias };
}

function reverterDescarteProvisorio(bancoPacientes, bancoCulturas, bancoCirurgias, prontuario, autor, quando) {
  const chave = normalizarProntuario(prontuario);
  const cadastro = ((bancoPacientes || {}).pacientes || [])
    .find(p => normalizarProntuario(p.Prontuario) === chave);
  if (!cadastro) throw new Error('Registro não encontrado no cadastro.');
  cadastro.Descartado = '';
  cadastro.DescartadoPor = '';
  cadastro.DescartadoEm = '';
  let culturas = 0, cirurgias = 0;
  for (const c of ((bancoCulturas || {}).culturas || [])) {
    if (normalizarProntuario(c.Prontuario) !== chave || c.StatusRevisao !== 'descartada') continue;
    c.StatusRevisao = 'pendente';
    culturas++;
  }
  for (const c of ((bancoCirurgias || {}).cirurgias || [])) {
    if (normalizarProntuario(c.Prontuario) !== chave || c.StatusVigilancia !== 'descartada') continue;
    c.StatusVigilancia = 'pendente';
    c.ObservacoesVigilancia = acrescentarObservacao(c.ObservacoesVigilancia, '',
      'Descarte revertido: registro volta aos dados válidos como pendente.', autor, quando);
    cirurgias++;
  }
  return { culturas, cirurgias };
}

/* Distância de edição limitada (para pegar erros de digitação). */
function distanciaEdicao(a, b, maxima) {
  if (Math.abs(a.length - b.length) > maxima) return maxima + 1;
  let anterior = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const atual = [i];
    let menor = i;
    for (let j = 1; j <= b.length; j++) {
      atual[j] = Math.min(anterior[j] + 1, atual[j - 1] + 1, anterior[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (atual[j] < menor) menor = atual[j];
    }
    if (menor > maxima) return maxima + 1;
    anterior = atual;
  }
  return anterior[b.length];
}

/* Sugere unificações dentro de um vocabulário: variantes sp/spp, prefixo "Isolado:",
   sufixo "na amostra analisada", iguais a menos de caixa/acentos e erros de digitação. */
/* Entre grafias equivalentes, qual manter. Ordem de preferência: termo já oficial do
   vocabulário → nomenclatura binomial correta (Gênero espécie, sem ponto final) →
   o mais usado no banco. Sem isso a unificação levava "Escherichia coli" (755 culturas)
   para "Escherichia Coli" (54), só porque essa vinha antes na ordem alfabética. */
function melhorGrafia(grupo, setOficiais, frequencias) {
  const binomial = t => /^[A-ZÀ-Ü][a-zà-ü-]+( [a-zà-ü][a-zà-ü-]*)+$/.test(t);
  const nota = t => (setOficiais.has(normalizarTexto(t)) ? 100 : 0)
    + (binomial(t) ? 10 : 0)
    + (/\.$/.test(t) ? -5 : 0);
  return grupo.slice().sort((a, b) => {
    const diferenca = nota(b) - nota(a);
    if (diferenca) return diferenca;
    const fa = (frequencias && frequencias[a]) || 0, fb = (frequencias && frequencias[b]) || 0;
    return fb - fa;
  })[0];
}

function sugerirUnificacoesVocabulario(termos, oficiais, frequencias) {
  const setOficiais = new Set((oficiais || []).map(normalizarTexto));
  const porNormalizado = new Map();
  for (const t of termos) {
    const n = normalizarTexto(t);
    if (!porNormalizado.has(n)) porNormalizado.set(n, []);
    porNormalizado.get(n).push(t);
  }
  const sugestoes = [];
  const sugerir = (de, para, regra) => {
    if (de !== para && !sugestoes.some(s => s.de === de)) sugestoes.push({ de, para, regra });
  };
  const acharTermo = n => {
    const lista = porNormalizado.get(n);
    if (!lista) return null;
    return melhorGrafia(lista, setOficiais, frequencias);
  };

  for (const [n, grupo] of porNormalizado) {
    if (grupo.length > 1) {
      const canonico = melhorGrafia(grupo, setOficiais, frequencias);
      grupo.forEach(t => sugerir(t, canonico, 'iguais a menos de caixa/acentos'));
    }
  }
  for (const t of termos) {
    const n = normalizarTexto(t);
    if (setOficiais.has(n)) continue;
    if (n.endsWith('sp') && !n.endsWith('spp')) {
      const alvo = acharTermo(n + 'p');
      if (alvo) { sugerir(t, alvo, 'variante sp → spp'); continue; }
    }
    if (n.startsWith('isolado')) {
      const alvo = acharTermo(n.replace(/^isolado/, ''));
      if (alvo) { sugerir(t, alvo, 'prefixo "Isolado:"'); continue; }
    }
    if (n.endsWith('naamostraanalisada')) {
      const alvo = acharTermo(n.replace(/naamostraanalisada$/, ''));
      if (alvo) { sugerir(t, alvo, 'sufixo "na amostra analisada"'); continue; }
    }
    if (!t.includes(' ')) {
      for (const outro of termos) {
        if (outro === t) continue;
        const primeiro = normalizarTexto(String(outro).split(/\s+/)[0]);
        /* Distância 2 só em termos longos: Eritromicina↔Azitromicina distam 2 letras
           e são drogas diferentes — em nomes curtos, só 1 letra trocada conta. */
        const tolerancia = Math.min(n.length, primeiro.length) >= 14 ? 2 : 1;
        if (primeiro.length >= 8 && distanciaEdicao(n, primeiro, tolerancia) <= tolerancia && n !== primeiro) {
          /* A direção vem da melhor grafia, não da ordem da lista — senão "Biópsia"
             (33 usos) era mandada para "Biópsias" (1 uso) e o par voltava invertido. */
          const canonico = melhorGrafia([t, outro], setOficiais, frequencias);
          sugerir(canonico === t ? outro : t, canonico, 'possível erro de digitação — confirme');
          break;
        }
      }
    }
  }
  return sugestoes;
}

/* Auditoria de vocabulário: as sugestões automáticas de sempre MAIS uma varredura por
   distância de edição sobre o termo inteiro, para pegar erro de digitação em termos
   compostos ("lavado bronco alveolar") e variantes de sufixo ("Linezolide"). Distância 1
   sempre conta; 2 só em termos longos (≥14 letras) — senão Eritromicina↔Azitromicina,
   drogas diferentes a 2 letras uma da outra, viraria par. Por isso mesmo, nada aqui é
   aplicado sozinho: a regra marca o par como "confirme" e a decisão é humana. */
function auditarVocabulario(termos, oficiais, frequencias) {
  const sugestoes = sugerirUnificacoesVocabulario(termos, oficiais, frequencias);
  const cobertos = new Set(sugestoes.map(s => normalizarTexto(s.de)));
  const setOficiais = new Set((oficiais || []).map(normalizarTexto));
  const lista = [...new Set(termos.map(t => String(t == null ? '' : t).trim()).filter(Boolean))];
  for (let i = 0; i < lista.length; i++) {
    for (let j = i + 1; j < lista.length; j++) {
      const a = normalizarTexto(lista[i]), b = normalizarTexto(lista[j]);
      if (!a || !b || a === b) continue;
      const tolerancia = Math.min(a.length, b.length) >= 14 ? 2 : 1;
      if (distanciaEdicao(a, b, tolerancia) > tolerancia) continue;
      const para = melhorGrafia([lista[i], lista[j]], setOficiais, frequencias);
      const de = para === lista[i] ? lista[j] : lista[i];
      if (cobertos.has(normalizarTexto(de))) continue;
      sugestoes.push({ de, para, regra: 'termos quase iguais — confirme antes de unificar' });
      cobertos.add(normalizarTexto(de));
    }
  }
  return sugestoes;
}

/* Diário de observações da vigilância: cada registro entra numa linha nova, datado e
   assinado — nada se sobrescreve. Quem valida a infecção depois precisa ler a conversa
   inteira: o relato do paciente, a avaliação de quem ligou e o que vier depois. */
function acrescentarObservacao(atual, rotulo, texto, autor, quando) {
  const limpo = String(texto == null ? '' : texto).trim();
  const base = String(atual == null ? '' : atual).trim();
  if (!limpo) return base;
  const entrada = `[${quando} — ${autor}] ${rotulo ? rotulo + ': ' : ''}${limpo}`;
  return base ? base + '\n' + entrada : entrada;
}

/* Prontuário → data do óbito (a mais antiga registrada), unindo a aba de óbitos e as
   internações cujo desfecho foi óbito. Óbito registrado sem data entra com data vazia.
   É a base da exclusão automática na vigilância pós-alta. */
function indiceDeObitos(bancoPacientes) {
  const indice = new Map();
  const anotar = (prontuario, data) => {
    const chave = normalizarProntuario(prontuario);
    if (!chave) return;
    const dia = String(data || '').slice(0, 10);
    const valida = /^\d{4}-/.test(dia) ? dia : '';
    const atual = indice.get(chave);
    if (atual === undefined) { indice.set(chave, valida); return; }
    if (valida && (!atual || valida < atual)) indice.set(chave, valida);
  };
  for (const o of ((bancoPacientes || {}).obitos || [])) anotar(o.Prontuario, o.DataObito);
  for (const i of ((bancoPacientes || {}).internacoes || [])) {
    if (i.Obito === 'S' || normalizarTexto(i.Desfecho).includes('obito')) anotar(i.Prontuario, i.DataAlta);
  }
  return indice;
}

/* Morreu depois de operar → a vigilância pós-alta encerra sozinha (não há quem contatar).
   Óbito com data ANTERIOR à cirurgia é inconsistência de dados, não desfecho — não
   encerra nada. Óbito sem data conta: morto não recebe mensagem. */
function faleceuAposCirurgia(cirurgia, indiceObitos) {
  const chave = normalizarProntuario(cirurgia.Prontuario);
  if (!indiceObitos.has(chave)) return false;
  const dataObito = indiceObitos.get(chave);
  if (!dataObito) return true;
  return dataObito >= String(cirurgia.DataCirurgia || '').slice(0, 10);
}

/* Sugestão de equivalência no de-para de termos novos: dicionário de domínio
   (sangue → Hemocultura) + similaridade por palavras (KLEB PNEUMONIAE → Klebsiella pneumoniae). */
const EQUIVALENCIAS_VOCAB = {
  materiais: {
    sangue: 'Hemocultura', urina: 'Urocultura', lcr: 'Líquor', liquidocefalorraquidiano: 'Líquor',
    tecido: 'Fragmento de tecido', fragmento: 'Fragmento de tecido', biopsia: 'Fragmento de tecido',
    aspiradotraqueal: 'Secreção traqueal', cateter: 'Ponta de cateter'
  }
};

function tokensDe(texto) {
  return String(texto == null ? '' : texto).toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').split(/[^a-z]+/).filter(t => t.length >= 3);
}

function sugerirEquivalente(termo, existentes, vocab) {
  const n = normalizarTexto(termo);
  if (!n || !existentes || !existentes.length) return null;
  const dicionario = EQUIVALENCIAS_VOCAB[vocab] || {};
  for (const [chave, alvo] of Object.entries(dicionario)) {
    if (n.includes(chave) || chave.includes(n)) {
      const oficial = existentes.find(e => normalizarTexto(e) === normalizarTexto(alvo));
      if (oficial) return oficial;
    }
  }
  const tokens = tokensDe(termo);
  if (!tokens.length) return null;
  let melhor = null, melhorPontos = 0;
  for (const existente of existentes) {
    const tokensExistente = tokensDe(existente);
    let pontos = 0;
    for (const t of tokens) {
      if (tokensExistente.includes(t)) pontos += 2;
      else if (t.length >= 4 && tokensExistente.some(te => te.startsWith(t) || (t.startsWith(te) && te.length >= 4))) pontos += 1;
    }
    if (pontos > melhorPontos) { melhorPontos = pontos; melhor = existente; }
  }
  return melhorPontos >= 2 ? melhor : null;
}

/* Enriquecimento da linha de cirurgia: ASA numérico, classe de contaminação,
   duração a partir das horas e índice NNIS quando há dados completos. */
function enriquecerCirurgia(linha, tempoCortePorNome) {
  const mapaASA = { i: 1, ii: 2, iii: 3, iv: 4, v: 5 };
  const asaTexto = normalizarTexto(linha.ASA);
  const asaM = /(iv|v|i{1,3}|[1-5])$/.exec(asaTexto) || /^(iv|i{1,3})(?=[^iv]|$)/.exec(asaTexto) || /^(v)(?=[^iv]|$)/.exec(asaTexto.length <= 3 ? asaTexto : '');
  const asa = asaM ? (mapaASA[asaM[1]] || Number(asaM[1])) : null;
  if (asa) linha.ASA = String(asa);

  const nc = normalizarTexto(linha.PotencialContaminacao);
  let classe = '';
  if (nc.includes('limpacontaminada') || nc.includes('potencial')) classe = 'Potencialmente contaminada';
  else if (nc.includes('infectada') || nc.includes('suja')) classe = 'Infectada';
  else if (nc.includes('contaminada')) classe = 'Contaminada';
  else if (nc.includes('limpa')) classe = 'Limpa';
  if (classe) linha.PotencialContaminacao = classe;

  let duracao = Number(String(linha.DuracaoMin).replace(',', '.'));
  if ((!duracao || isNaN(duracao)) && linha.HoraInicio && linha.HoraFim) {
    const minutosDe = h => {
      const s = String(h).trim();
      const m = /^(\d{1,2})[:h](\d{2})/.exec(s) || /\s(\d{1,2})[:h](\d{2})/.exec(s);
      return m ? Number(m[1]) * 60 + Number(m[2]) : null;
    };
    const inicio = minutosDe(linha.HoraInicio), fim = minutosDe(linha.HoraFim);
    if (inicio != null && fim != null) {
      duracao = fim - inicio;
      if (duracao < 0) duracao += 1440;
    }
  }
  if (duracao && !isNaN(duracao)) linha.DuracaoMin = String(Math.round(duracao));

  const obito = normalizarTexto(linha.Obito);
  if (obito === 's' || obito === 'sim' || /(obito|falec|morte|morto)/.test(obito)) {
    linha.Obito = 'S';
    linha.StatusVigilancia = 'não se aplica (óbito)';
  } else if (obito) {
    linha.Obito = 'N';
  }

  const tempoCorte = tempoCortePorNome ? tempoCortePorNome[normalizarTexto(linha.ProcedimentoNHSN)] : undefined;
  if (asa && classe && duracao && tempoCorte) {
    const pontos = (asa >= 3 ? 1 : 0)
      + (classe === 'Contaminada' || classe === 'Infectada' ? 1 : 0)
      + (duracao > tempoCorte * 60 ? 1 : 0);
    linha.IndiceNNIS = String(pontos);
  }
  return linha;
}

function normalizarDispositivo(valor) {
  const n = normalizarTexto(valor);
  if (!n) return '';
  if (['nenhum', 'nao', 'sem'].some(x => n === x || n.startsWith(x))) return 'Nenhum';
  if (n.includes('cvc') || n.includes('venoso') || (n.includes('cateter') && n.includes('central'))) return 'CVC';
  if (n.includes('vm') || n.includes('ventila') || n.includes('tuboorotraqueal') || n.includes('traqueostomia')) return 'VM';
  if (n.includes('svd') || n.includes('sonda') || n.includes('vesical')) return 'SVD';
  return String(valor).trim();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CLASSES_APOS_DESCARTE, culturasLigadasAoCaso, reclassificarCulturasDoDescarte, culturasIrasDeCasosDescartados, culturaNoPerfil, ehSCN, cirurgiaNaVigilancia, atendimentosDoCenso, atendimentosDeOutroEstabelecimento, atendimentosDoHospital, provisorioSoDoHospital, preencherNascimentoPelaIdade, reconciliarInternacoes, repararCodigoPessoa, lerRegistroInfeccaoHospitalar, lerConsumoFarmacia, categoriaDoSetor, contaComoInternacao, removerOutroEstabelecimento, ALTA_INFERIDA_SAIDA, ALTA_INFERIDA_AUSENCIA,
    editarRegistro, procedimentoAnvisa, PROCEDIMENTOS_ANVISA, atualizarCirurgiasExistentes, etapa90, contato90Respondido, JANELA_VIGILANCIA,
    textoEvolucaoNormalizado,
    normalizarData, normalizarProntuario, normalizarValorAntibiograma,
    sugerirMapeamento, mapeamentoDoPerfil, normalizarLinhas, validar, deduplicar, chaveNaturalDe, proximoID,
    analisarPDFCulturas, ehPseudoProntuario, sugerirUnificacoes, sugerirUnificacoesPorInternacao, paresAtendimentoProntuario, corrigirProntuarioAtendimento, sugerirUnificacoesVocabulario, auditarVocabulario, distanciaEdicao,
    indiceDeObitos, faleceuAposCirurgia, acrescentarObservacao,
    descartarRegistroProvisorio, reverterDescarteProvisorio,
    analisarInvasivos, categoriaDispositivo, aplicarAltas, atualizarInternacoesExistentes, NAO_CIRURGIA, NAO_CULTURA, pareceNaoCirurgia, repararCirurgiasSemIdentificacao, resolverProntuarioPorAtendimento, resolverProntuarioPorNome, resolverProntuarioPorNomeEData, NAO_ANTIMICROBIANO, pareceNomeTruncado,
    enriquecerCirurgia, classificarProcedimentoNHSN, NHSN_CATEGORIAS, categoriasDeProcedimento, categoriaDoProcedimento, CATEGORIA_SEM_CLASSIFICACAO, contaminacaoPresumida, normalizarDispositivo, extrairAntibiogramaTexto, sugerirEquivalente,
    textoAntibiograma, classificacaoCanonica, mecanismoCanonico, CAMPOS_LACEN, temResultadoLacen, resumoLacen, condutaDoInfectologista, avaliacaoDaPrescricao, competenciaDoNome, ehLinhaDeTotais, analisarPDFCirurgias, cirurgiaDoPDF, agruparLinhasProximas, partirNasBordas, analisarPDFInternacoes, internacaoDoPDF, analisarPDFTransferencias, passagemDoPDF, bordasDoCabecalho, fatiarPorBordas, lerDispositivosDia, lerCensoNISS, lerImasOcorrencias, topografiaCanonicaImas, statusDaClassificacaoImas, lerMovimentacaoPacientes, ehAcomodacaoInternacao, lerEvolucoesTasy, filtrarEvolucoesRetidas, mesclarEvolucoes, sinaisDeInfeccaoNaEvolucao, extrairTemplateEvolucao, topografiaSugeridaPorSinais, EVOLUCAO_SILENCIO_DIAS, sinaisVitaisNaEvolucao, EVOLUCAO_UTI_HORAS, LIMITES_VITAIS, lerSinaisVitaisTasy, alteracoesDaMedida, mesclarSinaisVitais, SINAIS_VITAIS_RETENCAO_DIAS, SINAIS_VITAIS_RETENCAO_TEMPERATURA_DIAS, temperaturaCritica, internadosAgora, lerFotoInternados, aplicarFotoInternados, reconciliarPassagens, internacaoNaColeta, buscarPacientes, setorPadraoISC, dispositivoCanonico, estratoCanonico, mesDoNome, diaDaLinha, caminhosDasColunas, montarLinhaImportada, separarMecanismoDoNome, melhorGrafia,
    respostaSimNao, regraAtbJaEmUso, horaDeFracao, minutosEntre, setorDeSepse, desfechoDeSepse, focoDeSepse, enriquecerSepse,
    internacoesNaData, resolverPorNomeEData, indicePorNome, indiceDeIdentificacao, identificarPaciente,
    situacaoAntibiotico,
    codigoDaPessoaViraChave, preClassificarCultura, culturaDoPainel, aplicarRegraAdmissao, avaliarRegraAdmissao, REGRA_ADMISSAO_ATE_DIA, REGRA_ADMISSAO_READMISSAO_DIAS, REGRA_ADMISSAO_CIRURGIA_DIAS, germeDaCultura, agruparCulturasRepetidas, indiceSepse, culturaDeProtocoloSepse, JANELA_CULTURA_SEPSE,
    prepararRelatorio, adesaoHigiene, tipoPrecaucao, encerrarIsolamentosAusentes, encerrarIsolamentosPorSaida, seguiuProtocoloEmpirico, dataDoRelatorio, vincularAvaliacaoAPrescricao,
    momentoCanonico, categoriaProfissional, normalizarObservacaoHigiene, MOMENTOS_OMS,
    principioAtivo, aplicarObitos,
    classificarParaVigilancia, categoriaDeVigilancia, CATEGORIAS_VIGILANCIA, CATEGORIAS_VIGILANCIA_PADRAO,
    diasDesde, telefoneWhatsApp, avisoTelefonesCirurgias, casaBuscaLivre, mensagemVigilancia, linkWhatsApp, JANELA_VIGILANCIA,
    lerChecklistsTasy, mesclarChecklists, tipoDeChecklist, DISPOSITIVO_DO_CHECKLIST,
    prescricaoAtiva, analisarDose, cursosDeAntibiotico, prescricoesComFimEfetivo, alertasDeAntibioticos, DIAS_CURSO_PROLONGADO, TETO_DOSE_DIARIA_MG,
    grupoTopografia, gravidadeTopografia, mesmoCasoIras, casoIndeterminado, marcarIndeterminados, resolverIndeterminado, STATUS_INDETERMINADO, CLASSE_INDETERMINADA, registrarCasoIras, completarSuspeitaSemTopografia, aplicarTopografiaImas, IMAS_PAR_AUTOMATICO_DIAS, IMAS_PAR_SUGESTAO_DIAS, agruparCasosIrasDuplicados, identidadePorNome, conciliarComTasy, aplicarConciliacao, culturasDoEpisodio, SEM_CULTURA_VALIDA, cirurgiasDoEpisodio, tipoIscDaTopografia, vincularCirurgiaIsc, reclassificarCulturaComoAgente, ISC_JANELA_DIAS, ISC_JANELA_IMPLANTE_DIAS, ISC_CANDIDATAS_DIAS, fichaDeNotificacao, htmlDasFichas,
    fundirCasosIras, deduplicarCasosIras, IRAS_JANELA_DUPLICATA_DIAS
  };
}
