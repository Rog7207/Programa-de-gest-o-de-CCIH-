# Decisões e contexto do projeto (para qualquer sessão, em qualquer máquina)

Resumo do que foi decidido com a CCIH e do que está pendente. **Não traz dado de paciente.**
A pasta de dados real nunca está disponível fora da máquina da CCIH e da cópia local do autor:
em sessões na nuvem ou em outro computador, valide com testes (`node scripts/testes.js`,
fixtures sintéticas) e deixe a conferência com o banco real para a sessão local.

## Como trabalhar de outro computador
- Mesmo repositório (`Rog7207/Programa-de-gest-o-de-CCIH-`, espelho em `hnsc-aplicativo-ccih`).
- Trabalhe num ramo (`claude/...` ou com seu nome); o `main` recebe pelo merge na sessão local,
  que roda os testes e monta o pacote (`node scripts/montar-pacote-hnsc.js`).
- Nunca aponte a sessão para a pasta de dados nem a coloque dentro do repositório
  (o `.gitignore` bloqueia `Dados CCIH*/`, `dossies/` e `.xlsx` na raiz por precaução).
- Commits em português, terminados com a linha de coautoria do Claude.

## Fontes de dados (Tasy) e rotina diária
Ordem: censo 50023 → movimentação/passagens 2536 (seg–sex; segunda cobre sáb–seg) → internados
hoje 2396 → culturas → **evoluções 2394** → sinais vitais 2411 → isolamentos 1042 → bundles
1116/2166 → análise de antibióticos **2362** → IRAS/IMAS 2485. Mensal: cirurgias 2550,
profilaxia 1714, óbitos 836, NISS 3066.
- O **2362 é análise de antibióticos, não evoluções** (de 08 a 17/10/2026 ele foi importado como
  "evoluções" e nenhuma evolução entrou). O 2394 é o único que traz `Ds evolucao`.
- O Tasy exporta um **recorte diário** de evoluções: o app acumula em
  `evolucoes_historico.xlsx` (retenção: internado ou 28 dias). O histórico começou em 17/10/2026.
- A dose dos antibióticos só vem do **relatório de prescrições** (desde ago/2026); o 2362 não traz.
- Passagens por setor: o 2536 (com hora) vence a foto 2396 no período que cobre
  (`reconciliarPassagens`, roda a cada importação).

## Regras clínicas decididas pela CCIH
- **Cultura colhida até D3 = presente na admissão** (D1 = dia da admissão), exceto readmissão
  ≤30 d ou cirurgia ≤90 d (ficam pendentes com o motivo). Multirresistente classificado assim
  **continua na tela de isolamentos**. Retroativo: `scripts/aplicar-regra-admissao.js` (simula;
  `--aplicar` grava com backup) — ainda não aplicado no banco da CCIH.
- **Mesmo paciente + mesmo sítio + ≤14 dias = mesmo episódio de IRAS**, mesmo com nomes
  diferentes (ISC superficial/profunda/órgão; traqueobronquite/pneumonia/PAV; IPCS clínica/
  laboratorial; ITU com/sem cateter). Fica a topografia **mais profunda/grave**; digitado no
  Tasy > confirmado > descartado > em investigação. Bacteremia secundária é grupo à parte.
- **ISC**: liga-se à cirurgia de origem (candidatas até 180 d antes da detecção; "na janela" =
  ≤30 d ou ≤90 d com prótese). **A data da infecção passa a ser a data da cirurgia**; a data em
  que foi vista fica em `DataDeteccao`.
- **A cultura escolhida como agente de uma IRAS confirmada é reclassificada como "IRAS — topografia"**
  (a anterior fica em `TriagemRegra`).
- **Casos indeterminados**: os 658 casos sem topografia criados da classificação retroativa
  (set/2021–jun/2026; sistema antigo sem verificação) devem ser marcados "indeterminado" pelo
  botão da aba Infecções e **não contam** como IRAS nem como admissão. Ainda não marcados.
- IRAS confirmada → ficha impressa → digitação no Tasy → conciliação marca "digitado"; a partir
  de 01/07/2026 só o digitado conta nos relatórios.
- Suspeita da IA no mesmo sítio de IRAS já notificada (±14 d) é desconsiderada; se a CCIH tinha
  descartado, volta com aviso.

## IA de detecção de IRAS (em andamento)
- Dossiê por internação (`js/dossie.js`): eventos por dia (D1 = admissão), bloco "infecção
  presente na admissão", contaminante em amostra única, fatias ≤1.800 caracteres para um
  classificador de 512 tokens (`gerar-dossies --treino` → `_treino.jsonl`).
- 1ª fase do classificador (do autor, em outro projeto, treinado localmente): **fragmento
  suspeito**, não IRAS confirmada. Pré-anotação com Qwen local (`pre-anotar-fragmentos.js`) +
  página de anotação (`montar-pagina-anotacao.js`); a correção humana é o rótulo. Tudo fica
  dentro da pasta de dados; modelo só local (LGPD).
- Pausado em 21/10/2026 para correções do app; retomar quando o histórico de evoluções tiver
  ~3 semanas.

## Reunião da CCIH
- Feito: slide "Consumo de antibióticos — 12 meses" (DOT e DDD por 1.000 pacientes-dia, UTI
  adulto = só o CTI Dr. Joaquim, e hospital). Tabela de DDD/apresentações em `config.xlsx`,
  aba `ddd_antibioticos` (OMS; confirmados: meropenem 1 g, vancomicina 500 mg, metronidazol
  comprimido 400 mg, sulfa comprimido 800/160).
- Redesenho de 21/10/2026 (ordem e conteúdo dos slides, decisão dele): IRAS do mês (taxa/1.000
  pd, n, barras por sítio) → IRAS por mês em colunas → dispositivos do CTI (utilização e
  densidade, mês × 6 meses anteriores) → MDR do trimestre → consumo ATB desde janeiro →
  avaliações de ATB da UTI adulto (visita/miniapp; o relatório de avaliações do Tasy não
  funciona) → higiene do trimestre por momento e setor → pós-alta das cirurgias do MÊS
  ANTERIOR (contato aos 30 dias) → isolamentos → óbitos/permanência. Slide de sepse retirado.
  A reunião só conta IRAS confirmadas/digitadas.
- 23/10/2026: slide "Comparação com benchmarks externos" (`compararComBenchmarks`,
  `BENCHMARKS_EXTERNOS` em relatorios.js): trimestre fechado × Anvisa 2024 (Boletim 32,
  percentis nacionais de UTI adulto e ISC por categoria, transcritos do boletim de Porto Alegre
  2024 que reproduz as tabelas), NHSN 2012 (UTI médico-cirúrgica major teaching) e INICC
  2015–20; higiene 70% como patamar usual (OMS não fixa meta); DDD UTI vs programa de SP.
  Os números das referências estão em código e devem ser conferidos pela CCIH; a Anvisa
  publica o Boletim 32 só em Power BI.
- Pendente: painel por público (direção / UTI / clínica / cirúrgica) com metas e semáforo —
  depende de a CCIH definir metas e os grupos de setores de cada área.

## Antibióticos: cursos e dias de terapia
- 23/10/2026: o fim PREVISTO do 2362 (sem suspensão) emendava esquema antigo com esquema novo
  (cefepima parada há 15 dias contada junto com a nova). Regra: o previsto termina na véspera do
  primeiro dia em que o relatório diário de prescrições mostra o paciente sem aquele
  antibiótico (`prescricoesComFimEfetivo`); "Nr dia util" = 1 (coluna DiaTerapia, a mapear na
  importação do diário) abre curso novo. Sem diário no dia, nada muda. Vale para cursos, fila,
  alertas e DOT/DDD.

## Edição de registros (28/10/2026)
- Correção de registro errado acontece na Ficha do paciente ("✎ editar" em cada evento), via
  `editarRegistro` (importacao.js, puro) e `EDICAO_TIPOS` (ui-edicao.js). Campos editáveis
  listados por tipo; IDs e rastros de importação não. Nada é apagado — situação "descartado".
  Rastro no próprio registro: EditadoPor/EditadoEm/HistoricoEdicao (colunas novas, migram
  sozinhas). Efeitos cruzados: cultura deixa de ser IRAS → descartar caso vinculado (marcado
  por padrão); caso descartado → reclassificar culturas vinculadas (desmarcado por padrão).

## Vigilância de colonização (03/11/2026)
- Aba "Colonização" (js/colonizacao.js puro + ui-colonizacao.js). Sítio do swab em
  `SitioSwab` (importação lê o material cru; `preencher-sitio-swab.js` reprocessa os PDFs).
  Grupos por SETOR (05/11/2026: muito swab chega sem sítio): nasal adulto (aba própria) /
  fora da UTI / UTI adulto / outros (pediátrico e SGB). Positivo =
  carbapenem-R, MRSA, VRE (ESBL fora). UTI: rotina 4º dia e a cada 7 (em revisão) → acusa
  > 9 dias sem swab; aquisição = negativo → positivo em ≤ 45 d; cluster = 2+ aquisições do
  mesmo mecanismo na semana. SGB: alerta próprio (profilaxia intraparto), não isolamento.
  Descolonização do MRSA nasal registrada na própria cultura (DescolonizacaoEm/Obs).

## ISC de notificação à Anvisa (05/11/2026)
- Seis procedimentos (cesariana, artroplastia PRIMÁRIA de quadril e joelho, prótese mamária,
  derivação ventricular INTERNA, revascularização do miocárdio) classificados pelo nome cru
  (`procedimentoAnvisa`, importacao.js); relatório `relatorioISCAnvisa` com efetividade e lista
  de problemas. Correções no classificador: DVI é VSHN (caía em "Cirurgia cardíaca"); ponte
  femuro-poplítea é PVBY (caía em RM). DVI e RM passaram a 90 dias (lista NHSN/Anvisa).
- 05/11/2026 (2ª rodada): nome ÚNICO por procedimento no classificador — "Prótese de mama"
  (só com menção a prótese/expansor/implante; o resto segue "Cirurgia de mama"), "Derivação
  ventricular interna" × "Derivação ventricular externa", "Revisão de artroplastia de
  quadril/joelho" separadas das primárias (parcial e "qualquer técnica" entram como
  primárias — decisão dele: todas entram). Prazo pela NT 03/2025: superficial 30 d sempre;
  profunda/órgão 90 d nos 5 procedimentos com implante. Reimportação de cirurgia agora
  completa telefone/caráter vazios (`atualizarCirurgiasExistentes`); retroativo com
  `scripts/preencher-telefones-cirurgias.js`; `reclassificar-cirurgias.js` aplica os nomes.
- Achado no banco local (jun–out/2026): efetividade baixíssima — cesárea 19% com desfecho após
  a janela, quadril/joelho 0% (sob vigilância sem contato); 35 RM "dispensadas" na triagem.

## Deduplicação de IRAS (05/11/2026)
- Auditoria: a dedup por sítio (grupoTopografia + 14 d + identidade por nome) existe desde
  21/10/2026 em `registrarCasoIras`; as 12 duplicatas achadas no banco da CCIH eram todas
  anteriores (IMAS importado em 15/10 com o app antigo). Reforços: identidade do paciente
  passada em TODOS os caminhos (ficha, pós-alta, visita UTI, avaliação remota, cirurgias);
  IMAS resolve atendimento → prontuário pelo censo antes do provisório "AT-"; episódio
  DESCARTADO que volta digitado/confirmado é reaberto com rastro; nova suspeita após descarte
  só anota. `scripts/fundir-iras-duplicadas.js` = o "Fundir duplicatas" da aba Infecções em
  lote (reaponta cirurgias e culturas). Janela mantida em 14 d (RIT da Anvisa).

## Contato de 90 dias e dispensas (05/11/2026)
- Decisão dele: reabrir TODAS as cirurgias de notificação à Anvisa dispensadas na triagem
  (`reabrir-cirurgias-anvisa.js`, 50 reabertas na cópia de 05/11) e organizar o contato de 90
  dias: aba "Contato de 90 dias" na Pós-alta (`etapa90`: prótese + "sem infecção" aos 30 d →
  aguardando/a fazer/feito; Contato90Em/Contato90Por; "sem contato" quando não respondeu).
  Relatórios Anvisa: prótese só tem resposta/desfecho com o contato de 90 d ou ISC.

## Relatório ANVISA (05/11/2026)
- `relatorioAnvisa` (Relatórios → "Relatório ANVISA (notificação mensal)"): só números. Mês de
  vigilância = mês do fim do período. ISC 30 d = cirurgias do mês anterior ao de vigilância;
  90 d = cirurgias de 3 meses antes (decisão dele: "30 dias vencidos = dois meses atrás, 90 =
  quatro meses atrás", contados a partir de hoje). Colunas: realizadas, respostas, ISC, %
  (ISC ÷ realizadas), tipo. Depois UTI adulto e neonatal (NISS + IRAS + agentes/resistência).
  Hospital não tem oftalmologia (catarata só em mutirão) nem diálise crônica própria (pontos
  de HD na UTI; enfermaria vai a clínica terceirizada) → formulários de endoftalmite e diálise
  não se aplicam. Faltam no relatório: consumo de antimicrobianos em gramas (26 prioritários)
  e consumo de álcool/sabonete por pacientes-dia na UTI; UTI neonatal por faixa de peso.

## Pendências conhecidas
- Idade não existe no cadastro de pacientes (vem no 2536 e nos óbitos; guardar na internação).
- Dispositivo-dia só do CTI (NISS); enfermarias sem denominador de dispositivo.
- Contagens antigas (panorama gerencial, cruzamento IRAS × culturas) incluem
  descartados e em investigação como IRAS — não alterado para não mudar números já apresentados.
- Arquivo cifrado da pasta de dados para transporte: decisão de formato pendente.

## Carga de relatórios: diária, com conferência (10/11/2026)

A carga dos relatórios do Tasy é **diária** (dias úteis, início do expediente), feita pela
técnica responsável pela função "Entrada dos relatórios do Tasy"; cirurgias (2550), profilaxia
(1714), óbitos (836) e IMAS (2485) são **semanais** (segunda); NISS (3066) é **mensal**
(primeira segunda). Procedimentos escritos em `MANUAL-DE-PROCEDIMENTOS.md` (POP-01 e POP-02).
Toda carga fica registrada em `cargas.xlsx` e a aba Importar abre com a conferência
(`CATALOGO_CARGAS`/`situacaoDasCargas` em alertas.js). O relógio do Painel deixou de supor
carga semanal. Revisão geral de procedimentos em andamento — mapa e prioridades em
`docs/procedimentos-ccih.md`.

## Tela "Pendências por paciente" — migração em fases (10/11/2026)

Decisão dele: a tela por paciente (entrada unificada: culturas, antibióticos, IRAS, isolamentos
agrupados pela identidade do paciente) entra **sem retirar as abas atuais**, em fases: (1)
formulários de cultura e de antibiótico compartilhados (`js/ui-formularios.js`), abas antigas
usando-os — feito; (2) aba Pendências em **modo de leitura**, com botões para a aba de origem —
feito (`js/pendencias.js` puro + `js/ui-pendencias.js`); (3) gravação liberada para um ou dois
usuários; (4) migração voluntária; (5) nenhuma retirada obrigatória. Regra "uma pendência, um
registro": classificação é campo da cultura; avaliação de ATB da mesma pessoa no mesmo dia
atualiza em vez de duplicar (teste 112). Ordem de prioridade: UTI 40 + MDR 30 + IRAS 10 +
5/pendência + 2/dia da mais antiga (máx. 30).

## Material "Secreção" genérico não é aspirado traqueal (11/11/2026)

Na base histórica (BASE UNIFICADA de 24/08/2026) o material cru "Secreção" com sítio "Pele e
Partes Moles" entrou como "Secreção traqueal" (de-para da época). Corrigido no banco local com
`scripts/corrigir-secrecao-traqueal.js` (121 → "Secreção de partes moles", 2 → "Secreção (sítio
não informado)", rastro em HistoricoEdicao); o alias "Aspirado" → "Secreção traqueal" passou a
"Secreção (sítio não informado)". Na CCIH: rodar o script (com `--base=` apontando para o arquivo
em importados/2026-08) e ajustar o alias em Configurações.

## Datas no formato brasileiro (16/11/2026)

A tela, as impressões (relatórios, fichas de IRAS, lista do SINAN, lista de isolamentos) e a
página remota de avaliação dos médicos mostram datas em DD/MM/AAAA (com hora quando houver;
rótulo de mês sozinho em MM/AAAA). O banco continua em ISO (AAAA-MM-DD): é o que ordena e
compara certo e o que todos os cálculos usam. A conversão é só na exibição — `datasParaBR`
(leitura.js) aplicada pelo `el()` de app.js e nas páginas de impressão; textarea, campos de
data e valores de opção não são tocados. As exportações para Excel continuam em ISO.

## Reunião e análises: só IRAS com segunda assinatura; ISC um mês antes (18/11/2026)

Decisão dele: a reimportação do Tasy (IMAS 2485 / IRAS digitadas) não está confiável, então
as análises usam só casos **confirmados com segunda assinatura registrada no aplicativo**
(ConfirmadoPor). Suspeitas, descartados, indeterminados e casos que vieram só do Tasy ficam
fora. A base histórica (infecção antes de 01/07/2026, início da dupla assinatura = data de
início da conciliação) foi validada no sistema anterior e continua contando. Mês de referência:
o mês fechado anterior (em novembro, outubro). **ISC: um mês antes** (em novembro, cirurgias de
setembro), porque a vigilância pós-alta leva 30 dias — no slide 1 as ISC de setembro aparecem ao
lado das demais IRAS de outubro; na série de 12 meses o mês de referência ainda não soma ISC;
benchmarks de ISC usam o trimestre das cirurgias deslocado um mês; pós-alta conta só ISC ligada a
caso assinado. MDR: só cultura ligada a caso assinado. Corrigir a situação para "confirmado" pela
ficha passa a registrar quem confirmou. Defeito corrigido: descartar uma ISC limpava só a primeira
cirurgia ligada ao caso (script corrigir-isc-descartadas, 12 cirurgias de set/2026 no banco local).

Pendências achadas na conferência com o banco local (18/11/2026): (1) 969 internações de outubro
sem data de alta inflam os pacientes-dia (18.595 × ~10.000 nos outros meses; pelas passagens do
2536, outubro tem 8.931) — falta fonte de altas na rotina; (2) julho–agosto têm 29 IRAS que só
existem como "digitado" vindo do Tasy, sem segunda assinatura — saem do painel até serem
confirmadas; (3) 6 das 12 ISC de setembro (revisão de culturas) não estão ligadas à cirurgia.

## Pacientes-dia pelo 2536; NISS incompleto; utilização fora do slide (18/11/2026)

Decisão dele: pacientes-dia do hospital pelas passagens por setor (2536 + foto 2396) —
`pacientesDiaHospital` em relatorios.js, usado na Reunião, no consumo de antibióticos, nos
relatórios padrão e nos indicadores da aba Infecções; censo individual só antes do início das
passagens (jan/2025). Consumo da UTI: NISS que não cobre o mês cai nas passagens da UTI com aviso
(outubro/2026 tinha 6 de 31 dias da CTI e o DOT/1.000 saía 6.894; corrigido para 1.478,6). Slide 3
da Reunião: taxa de utilização retirada (está muito abaixo da real — conferir a importação do
NISS); densidade não aparece quando o NISS do mês está incompleto. ISC sem cirurgia:
`scripts/ligar-isc-cirurgia.js` liga só quando sobra uma candidata na janela depois de tirar as
cirurgias de 0–1 dia (tratamento da infecção) e linhas repetidas; set/2026: 2 ligadas, 4 para
decidir na ficha.

## Perfil de importação com colunas de título repetido (20/11/2026)

O 2550 traz duas colunas "Telefone" (a primeira vazia). O perfil casava coluna pelo título e a
segunda ocorrência, sem destino, sobrescrevia a primeira: o perfil salvo em 16/11 ficou sem
telefone e 336 das 349 cirurgias da carga entraram sem número (o defeito anterior, de 05/11, era o
formato do número). Agora `mapeamentoDoPerfil` (importacao.js) casa pela ordem de ocorrência do
título, herda o destino entre ocorrências repetidas e completa pela sugestão automática o que o
perfil não mapeou — no assistente e na importação em lote. `preencher-telefones-cirurgias.js`
passou a ler também os arquivos "reportCATE-2550-…"; aplicado no banco local (335 telefones).

**Internados fora da lista do setor (27/11/2026).** A foto 2396 traz só o atendimento; o censo
50023 só o movimento do dia (~80 linhas). Quem internou num dia sem censo carregado não tinha
internação no banco e `internadosAgora` o descartava — no dia, 47 dos 263 atendimentos da foto
(6 dos 27 do CTI). Agora: o 2536 grava o prontuário em cada passagem (colunas novas `Prontuario` e
`Leito` em `passagem_setor`); a foto cria a internação que falta com esse prontuário e a data de
entrada da própria foto (igual à do censo em 216/216 conferidos); atendimento sem prontuário em
lugar nenhum continua na lista, marcado "sem cadastro", em vez de sumir. Ordem da carga diária
(POP-01) já é 2536 antes da 2396. `scripts/religar-internados-foto.js` fez o reparo único com os
2536 arquivados (aplicado no banco local: 98.926 passagens com prontuário, 45 internações criadas).

**Fase 1 do desempenho (27/11/2026).** Banco lento com 4 pessoas: cada gravação reescreve o
arquivo inteiro e segura a trava. Decidido: (1) **arquivo morto** — ativo = ano corrente + ano
anterior; o resto de pacientes (cadastro, internações) e culturas (+ sensibilidade) vai para
`arquivo/<banco>-ate-AAAA.xlsx`, só consulta (`lerBanco(nome, { comArquivo: true })` na ficha,
perfil/relatório micro e busca de pacientes; `gravarBanco` descarta linhas `_arquivo`). Exceções
e regras em `js/arquivo-morto.js`. Uma vez por ano, em março (botão em Configurações ou
`scripts/arquivo-morto.js`). Aplicado no banco local: 27.237 internações, 17.812 cadastros, 15.452
culturas; leitura de pacientes 7,5→5,2 s, culturas 4,3→2,9 s; conferido linha a linha, nada perdido.
(2) `gravarBanco` **não regrava** arquivo sem mudança (impressão digital de 64 bits do conteúdo +
assinatura do disco). (3) **Conexão** não relê os arquivos para conferir a estrutura quando a
assinatura e a versão do esquema são as mesmas da última conferência (memória no IndexedDB) —
antes, cada aba aberta pelo menu lia o banco inteiro 3 vezes (~900 MB na rede).
Descartado por ora: dividir pacientes.xlsx/denominadores.xlsx em arquivos menores — com
computadores em versões diferentes do app, uma versão antiga gravaria por cima sem ver o
arquivo novo. Fica para o servidor (fase 2: Python + SQLite num computador da CCIH).
Pendência conhecida: reimportar um laudo antigo (anterior ao corte) duplicaria a cultura, porque
a deduplicação olha só o ativo.

**ISC e infecções de repetição pela NT 03/2026 (03/12/2026, decisão da CCIH).** (1) Prazo para
Infecções de Repetição (PIR) de 14 dias para todas as topografias exceto ISC, contado da data da
infecção e só dentro da mesma internação (reinternação reinicia). (2) Nos procedimentos de 90 dias
(próteses de quadril, joelho e mama, revascularização do miocárdio, derivação interna, catarata), os
TRÊS tipos de ISC — inclusive a incisional superficial — contam até 90 dias (a NT 03/2025 limitava a
superficial a 30); cesariana 30 dias; reabordagem do mesmo sítio reinicia o período. (3) Sempre se
notifica o plano mais profundo (NT); a CCIH aplica o mesmo à traqueobronquite × pneumonia.
O relatório "ISC — notificação à Anvisa" deixou de apontar superficial após 30 dias como problema.
O período de vigilância é julgado pela DATA DA INFECÇÃO (início), nunca pela data de detecção: na
pós-alta o contato é a partir do 30º dia e o início quase nunca é informado; o app grava a data da
infecção = data da cirurgia e o dia do contato em DataDeteccao (regra de nov/2026), e o relatório não
aponta mais "fora do período" pela data do telefonema.

**Germe novo no PIR e classificação da cultura descartada (03/12/2026, decisão da CCIH).** Uma IRAS
pode ter mais de um germe: bactéria nova isolada no mesmo sítio dentro do PIR é a MESMA infecção
(NT 03/2026, Quadro 14) — a cultura nova é classificada como IRAS e vinculada à IRAS existente, sem
abrir outra. Cultura de suspeita descartada por não preencher critério é classificada como
Colonização (D3 em diante) ou Presente na admissão (D1–D2), conforme o caso; contaminante em amostra
única, Contaminação; urocultura com mais de 2 espécies, Contaminação (amostra contaminada). O
fluxograma de decisão da IA (ramo de teste do servidor, `js/fluxos-anvisa.js`) sugere essa
classificação em cada desfecho. Urocultura "positiva" sem contagem vale como ≥ 10⁵ UFC/mL (o banco não
traz a contagem), com ressalva no relatório. D1 é a CHEGADA ao hospital, emergência incluída (mesmo em
atendimento separado); reinternação precoce (alta no dia da chegada ou na véspera) não é "presente na
admissão" — atribui-se à internação anterior; na transferência, evento no dia dela ou no seguinte vai
para o setor de origem (NT 03/2026). Sinal com "outra causa reconhecida" descarta, mas no fluxograma
só com os 3 votos do modelo e o trecho nomeando a causa.

**Análise de antibióticos pelo fluxograma do protocolo (03/12/2026, decisão da CCIH).** O protocolo
validado (`protocolo-atb.js`) é o próprio fluxograma: a análise responde as perguntas de cada síndrome
— o banco responde o que é dado, o modelo local responde uma pergunta curta por vez sobre o texto — e o
`decidir` do protocolo dá o esquema esperado para comparar com a prescrição (`js/fluxo-atb.js`, ramo de
teste). Quando o banco diz "não" para risco de ESBL/MDR/MRSA, o modelo confirma no texto (o banco não vê
procedimento urológico nem comorbidade). Infecção hospitalar tratada sem suspeita de IRAS registrada vira
alerta de "possível IRAS não notificada". Fora dos protocolos o esquema é "a CCIH decide".
Conduta empírica de ISC pós-operatória ditada pela CCIH (infectologista), A HOMOLOGAR em documento: parede
em cirurgia cardíaca e ISC ortopédica = vancomicina + ceftazidima; mediastinite = meropenem + vancomicina;
cirurgia urológica = amicacina (função renal normal), piperacilina-tazobactam ou meropenem — os três
corretos como empírico inicial; com insuficiência renal ou alto risco, sem amicacina. Sempre descalonar
pelas culturas. Demais infecções hospitalares fora da UTI: falta protocolo.

**Avaliação de antibióticos da rotina não é padrão-ouro (03/12/2026, CCIH).** A análise diária dos
infectologistas até aqui foi empírica — coibia só as condutas absurdas, por falta de pessoal. A meta é
seguir um protocolo de verdade, com a IA assumindo parte do trabalho pesado. Por isso a validação do
fluxograma de antibióticos NÃO mede concordância com as avaliações registradas: confere se o caminho
seguiu o protocolo com os fatos certos (banco) e respostas certas (modelo). As avaliações antigas
entram no relatório só como referência. Para IRAS a situação é diferente: as decisões da equipe seguem
os critérios da Anvisa e servem de comparação.

**Fluxograma de antibióticos mais rápido (03/12/2026).** Medido nos 50 casos da revisão: 43 s → 22 s por
caso (perguntas ao modelo de 5 para 3,5). O que saiu do modelo: profilaxia (cirurgia entre D−1 e D+1 +
droga de profilaxia + 1 dia), foco quando IRAS aberta e culturas apontam um sítio só, "já estava na
admissão" pelo dossiê, febre nas 24 h pelos sinais vitais, e um filtro de palavras (alergia, função
renal, via oral, gravidade, justificativa só são perguntadas se a janela menciona o assunto). Ordem das
mensagens ao modelo: instrução genérica no sistema → texto → pergunta no fim (cache de prefixo do
Ollama: perguntas seguintes do mesmo caso custam ~1,5 s); com a janela no sistema o modelo parava de
copiar o trecho. Troca IV→VO e "fora do protocolo sem motivo visível" são dúvidas (a CCIH decide), não
erros; a manchete é sempre o achado concreto. Foco e origem do fluxograma vão para a avaliação salva
(Topografia/OrigemInfeccao): base para rever os protocolos e medir resposta às recomendações.

**Análise noturna em lote pelo Drive (03/12/2026, desenho da CCIH).** O hospital não tem Tailscale;
o consultório tem a GPU. O aplicativo manda ao fim do dia as pendências (IRAS a confirmar com
fluxograma pronto; cursos de antibiótico da fila) SEM identificação — código opaco por caso, faixa
clínica (adulto/criança/idoso/gestante) como único dado demográfico, fatos em dias relativos, janela
de evoluções desidentificada (nome do paciente, assinaturas e nomes antes/depois de títulos, CPF,
telefone, prontuário, registros profissionais, datas) — e CIFRADAS (AES-256-GCM, chave em ia/chave.txt
da pasta de dados, copiada à mão para o consultório; nunca no Drive). Transporte: Apps Script da conta
da CCIH como caixa de correio no Drive (POST envia, GET busca; o script só vê cifra). O consultório
decifra em memória, roda os fluxogramas e devolve cifrado; nada fica lá. De manhã o aplicativo busca e
guarda em ia/<ID>.json; os cartões mostram. Conferência automática antes de cifrar recusa pacote com
identificação. Mesmo assim é dado clínico saindo do hospital: só com o de acordo da direção/TI.

## Digitação no Tasy sem fila que não esvazia; 1186 como fonte da conciliação (06/12/2026)

Decisão dele: o processo de conciliação precisa ser simples — a enfermeira estava digitando direto no
Tasy, fora do aplicativo, porque a fila de digitação não esvaziava (o 2485 vinha vazio e não havia
botão para marcar como digitado) e as mesmas infecções reapareciam a cada reimportação.
- Aba Infecções: botão **"Já digitei"** por caso e **"Marcar selecionadas como digitadas"**; a ficha
  impressa passa a ser opcional.
- O relatório **1186 "Registro de Infecção Hospitalar" (CCIH)** substitui o 2485 na rotina semanal:
  conciliação por atendimento ou nome, ≤ 3 dias (ou ≤ 45 dias quando o paciente tem um só caso — a
  data do Tasy é a do registro, não a clínica); a Ficha vai para `ID_Tasy`. O que foi digitado no
  Tasy sem passar pelo app entra como suspeita "em investigação" com a ficha no critério.
- **Idempotência por ficha**: caso que já carrega `ID_Tasy` nunca é reaberto nem recriado pela
  reimportação — descartar uma digitação indevida é definitivo.
- Achado de 06/12: no 1186 havia 16 IRAS de jul–ago (fichas sequenciais 128923–128947, 6 do Centro
  Obstétrico) digitadas sem passar pelo app, e 5 marcadas "digitado" no app que não constam no Tasy.

## 2485 completa a topografia das suspeitas "sem par" do 1186 (11/12/2026)

Pergunta dele: as suspeitas "Registrado no Tasy pela CCIH (ficha …) sem par no aplicativo" apareciam
sem sítio. O 1186 não exporta topografia; o 2485 (IMAS, ficha de ocorrência) exporta, e passou a
trazer essas fichas (o de 11/12, filtrado em agosto, tinha 3 das 4 conferidas).
- Importar o 2485 **completa a suspeita em branco** (topografia, procedimento, setor, prontuário no
  lugar do provisório "AT-") em vez de abrir outro caso. O status não muda — a CCIH confirma na aba
  Infecções. Suspeita já descartada fica descartada e a ocorrência não entra de novo.
- Par: mesmo paciente + data a **até 3 dias** — completa sozinho. **Mais de 3 dias: só quando alguém
  aponta** (decisão dele, 12/12/2026): a tela de importação lista "possível par" (única suspeita em
  branco do paciente a até 45 dias) com o botão "É a mesma infecção"; sem o clique, nada é gravado e
  não se abre caso ao lado. A data da ficha do Tasy às vezes é a da cirurgia (ISC de pós-alta feita
  fora do app, jul–ago) ou a do registro, e juntar só por ela arriscaria o episódio errado.
- Paciente: o **"Pront." do 2485 muitas vezes é outro número da mesma pessoa** (identidade
  fragmentada) — o atendimento → prontuário do censo vem primeiro e o "Pront." vale como segundo
  identificador (também para não duplicar caso já importado com ele e para o nome no cadastro).
- Campos (conferidos 12/12 nos 47 exports): 1186 = atendimento, nome, nº da ficha, data do registro,
  data de origem, setor, caso, sepse — sem topografia (é o livro de registro); 2485 = atendimento/setor,
  data, "Pront.", paciente, [médico], classificação do evento (quase só "Confirmada"), topografia,
  classificação da topografia, procedimento — sem nº da ficha nem germe. Jul–set: 61 de 89 fichas do
  Tasy estão no 2485; as 28 restantes parecem fichas sem ocorrência classificada no IMAS (a conferir
  no Tasy). Os dois relatórios se completam: 1186 = número da ficha e lista completa; 2485 = sítio.
  O 2485 precisa ser tirado com o mês inteiro (os exports diários de out–nov saíram vazios).
- Leitor do 2485 corrigido: o cabeçalho se repete por página com as colunas em outra posição (a 2ª
  página em diante era lida em branco — no arquivo de 11/12, 16 de 47 linhas); e a ISC vem com uma
  linha por procedimento, que agora vira uma ocorrência só (47 linhas = 37 infecções).
- O 2485 segue fora da rotina semanal: usar quando o 1186 deixar suspeitas sem topografia.

## Internação = o que o IMAS conta; categoria de setor; outro estabelecimento fora (07/12/2026)

Decisão dele, depois do ensaio com os relatórios de 06/12: dos 52.258 atendimentos do 2536 (out–dez),
47.928 não têm prontuário no censo — ambulatório/exames (36.088), observação com leito só na
Emergência/PA (10.994, igual todo mês), RN no berçário (379), Centro Obstétrico (349) e unidades de
OUTRO hospital do mesmo Tasy (estabelecimento 25: "Unidade 01 - Guarita", "Prainha", "Privado",
"Maternidade", "Saúde Mental", "UTI", "Pronto Socorro - SUS/Privado"; estabelecimento 9: "CLINICA
CIRURGICA/MEDICA", "PRONTO SOCORRO HDJ"). Regras:
- **Internação só nasce do censo** (50023 por período, 391, foto só atualiza). A foto 2396 e o 2536
  não criam internação nem cadastro; atendimento fora do censo aparece "sem internação" até o censo
  chegar. Nada de provisório `AT-` por inferência.
- **Categoria de setor** (`categoriaDoSetor`, importacao.js): internação, UTI, obstétrico e cirúrgico
  contam pacientes-dia e DOT; **emergência (observação) só com o interruptor** "Vigiar a observação da
  emergência" em Configurações (config.meta `vigiar_observacao`, padrão desligado — igual ao IMAS/
  Anvisa); berçário, ambulatório, apoio e outro estabelecimento nunca contam. **Sala Vermelha**
  (paciente crítico esperando CTI, já com tubo/cateter) é categoria própria "emergência crítica"
  e conta SEMPRE, como setor próprio — não se mistura ao CTI (equipes e NISS diferentes). Entra na
  aba UTI (visita leito a leito, checklist de dispositivos, miniapp) e na retenção longa de
  evoluções, como as UTIs (`ehSetorDeUTI`); os indicadores "UTI adulto (CTI)" seguem só com o CTI.
  Pendente: conversa dele com o médico da Sala Vermelha para a visita com checklist.
- **Outro estabelecimento sai do banco**: cartão "🏥 Pacientes de outro estabelecimento" em
  Configurações (`removerOutroEstabelecimento`) retira passagens, internações, prescrições e cadastros
  sem outra referência; as importações novas já ignoram esses setores. Setores com o MESMO nome nos
  dois hospitais ("Centro Cirúrgico", "Unidade de Espera - Sala Vermelha") ficam com o HNSC até a TI
  filtrar o estabelecimento — pedido acrescentado ao documento da TI: todos os relatórios só com
  estabelecimento = HNSC (13).
- **Provisório só para quem o hospital conhece** (07/12/2026, sugestão dele): relatório que traz
  atendimento sem prontuário (cirurgias 2550/413, 391) só cria registro provisório `AT-<atendimento>`
  quando o atendimento já é do HNSC — está no censo ou passou por setor do HNSC no 2536/foto
  (`atendimentosDoHospital`). O resto fica de fora, com aviso na importação, até um relatório do
  hospital apresentar o paciente. Evoluções, sinais vitais, prescrições, isolamentos e foto não
  criam cadastro nem internação.

## Alertas: quem está internado agora; surtos só em internação; colonizado não refaz swab (08/12/2026)

Auditoria dos alertas contra o banco real (07/12/2026): 4 de 4 pendências de isolamento e 102 de 104
"colonização sem precaução" eram de quem já tinha saído; 6 de 7 "UTI sem swab" contavam da data errada;
o cartão "Cirurgias em vigilância" mostrava 3.022; o resumo da UTI somava suspeitas e descartadas em
"IRAS no mês"; havia "surto" no Laboratório. Decisões dele:

- **Multirresistente continua sendo avisado mesmo de quem não está internado** — a identificação de
  internação não é 100% certa. Os alertas (pendências de isolamento, multirresistentes do Painel,
  colonização, notificáveis, pendências por paciente) ganham o selo "🛏 internado — setor, leito" ou
  "saiu", e os internados vêm primeiro (`mapaInternadosAgora`/`marcarInternados` em alertas.js, sobre
  `internadosAgora`). Nada é escondido.
- **Surto só em setor de internação** (internação, UTI, obstétrico, cirúrgico, Sala Vermelha;
  observação da emergência só com o interruptor "Vigiar a observação"). Laboratório, ambulatório,
  exames, emergência comum, berçário e outro estabelecimento não formam surto pelo eixo setor. A
  linha do surto no Painel mostra quantas culturas são IRAS, da admissão ou sem classificação.
- **Colonização na UTI**: paciente já colonizado por multirresistente (swab ou cultura anterior com
  carbapenêmico-R, MRSA ou VRE) fica isolado e não precisa de novo swab — sai do alerta "sem swab".
  Exceção: MRSA só no swab nasal da cirurgia cardíaca mantém a vigilância da UTI. Os dias contam da
  entrada na UTI (passagem aberta, emendando troca de leito) e só com swab da internação atual.
- **Colonização "sem precaução"** fica resolvida quando houve precaução na coleta ou depois (mesmo que
  encerrada na alta) ou decisão registrada na aba Isolamentos.
- **"IRAS no mês" da visita UTI** conta só confirmadas/digitadas; suspeitas em linha à parte.
- **Cartão "Cirurgias em vigilância"** usa o critério da Pós-alta (censo, fora do outro hospital,
  pendente, até 150 dias).
- Dupla assinatura continua só como aviso; nada retroativo.

## Relatórios microbiológicos: só IRAS que valem; antibiograma cumulativo pela norma CLSI M39 (08/12/2026)

Auditoria dos relatórios microbiológicos contra o banco real. Decisões dele:

- **Antibiograma cumulativo** (perfil das IRAS, seções 6 e 7) só de **jun/2026** em diante — o painel
  S/I/R não existe no banco antes disso — até o último mês completo. Conta o **primeiro isolado por
  paciente** por espécie no período (a primeira cultura daquela espécie com antibiograma, de qualquer
  material; a mesma pessoa em outro prontuário conta uma vez). Espécie com menos de 30 pacientes sai
  marcada "⚠ n<30". Swab de vigilância fica fora de "todos os isolados clínicos".
- **Estafilococo coagulase-negativo** só entra no perfil e nos gráficos do Painel quando a cultura é
  classificada como IRAS (no banco de 2026, 395 dos 754 eram contaminação e ele liderava os "mais
  frequentes"). Contaminação, repetição e swab de vigilância também saem (`culturaNoPerfil`).
- **Perfil das IRAS só com casos que valem** (confirmados/digitados; antes da dupla assinatura, os do
  sistema antigo — a mesma regra da Reunião). Contava 641 IRAS em 2026, com 139 descartadas e 98
  suspeitas; a cultura classificada como IRAS ligada a caso descartado ou suspeito também sai.
- **Mecanismo em grafia única** (`fenotipoResistencia`): ERC, CRAb, CRPa e "BGN-NF resistente aos
  carbapenêmicos" são "Resistente a carbapenêmicos". No relatório Anvisa, "ERC" não contava como
  resistência a carbapenêmico; agora conta, e caso sem cultura-agente vinculada usa a melhor cultura do
  cruzamento IRAS × cultura.
- **Todo caso digitado conta**, mesmo sem a segunda assinatura registrada no app (45 casos de jul–nov
  marcados "Já digitei" ou conciliados pelo 1186 ficavam fora da Reunião, do relatório Anvisa e do
  perfil). **Menos a repetição**: a mesma infecção registrada duas vezes no Tasy (mesmo paciente, mesmo
  grupo de topografia, datas a até 14 dias) conta uma vez (`casosQueValem`); as culturas do caso
  repetido continuam valendo. Na importação do 1186, uma segunda ficha do mesmo episódio sem par no app
  junta-se à suspeita criada pela primeira, em vez de abrir outra. Confirmado sem segunda assinatura
  continua fora.
- Pendente: o relatório "IRAS do período" ainda soma suspeitas e descartadas na densidade (tarefa à
  parte); conferência das contagens mensais com o relatório do laboratório.

## Antibióticos sem setor: conferir onde o paciente está (09/12/2026)

A prévia do novo Painel mostrou 39 alertas de antibiótico sem avaliação, muitos sem setor. Na análise
do banco de teste: dos 32 alertas sem setor, 15 eram de pacientes internados agora (o setor existe nas
passagens), 12 de pacientes com alta registrada depois do início do curso e 5 de atendimentos que o
censo não conhece. Duas causas: (1) o curso guardava o setor só da 1ª prescrição — e a 1ª costuma ser
a solicitação do 2362, que não tem setor (corrigido: fica o setor mais recente informado); (2) o 2362
traz a data de FIM PREVISTA da solicitação, então o curso "continua" depois da alta.
Para entender o resto com dados reais, a avaliação de antibiótico (aba Antibióticos e Pendências) ganhou
"Onde está o paciente?": setor conferido (pré-preenchido pelas passagens quando há) ou "Não está
internado". Grava SetorRelatorio, SetorConferido e NaoInternado em antibioticos.avaliacoes, para
comparar depois com o que os relatórios dizem.

## Painel de controle (09/12/2026)

O Painel virou "Painel de controle": panorama para quem já sabe o trabalho. Em cima, quatro cartões
com prazo — suspeita de surto (investigar no mesmo dia), multirresistente sem decisão de isolamento
(48 h desde que a cultura entrou), alerta de antibiótico sem avaliação (48 h desde que surgiu) e
doença de notificação imediata (24 h; só entra o que a análise da IA julgar provável — a busca por
termos dá muitos falsos positivos, e a análise ainda será construída). Embaixo, o mapa do hospital
por zonas (cuidados críticos, materno-infantil, cirúrgico, enfermarias, portas de entrada, apoio),
com internados agora, isolados, multirresistente, IRAS confirmadas e suspeitas por setor — tudo na
janela de 30 dias — e a lista de pacientes ao clicar no setor. O painel anterior continua em
"Mais detalhes".
Cores do setor (decisão dele): VERMELHO só para problema de verdade — suspeita de surto sem
investigação; bactéria sem antibiótico (material estéril ou cultura classificada como infecção) ou
sem cobertura (todos os antibióticos em uso testados e resistentes; antibiótico não testado deixa a
cobertura "não verificável"); multirresistente em paciente internado sem isolamento. Isolamento não
pinta o setor (a Unidade 12 é o setor de isolamento). ÂMBAR: 2 ou mais IRAS em 30 dias, alerta de
antibiótico fora do prazo. A regra de cobertura fica pausada quando não há carga de prescrições de
hoje ou de ontem.

## Correções da análise de antibióticos e IRAS (09/12/2026)

Problemas que ele apontou analisando na CCIH, corrigidos juntos:
- Alerta de antibiótico já avaliado sai do quadro vermelho (avaliação feita depois que o alerta surgiu).
- Antibiótico suspenso no Tasy: num dia em que o relatório diário (2365) foi importado, o paciente
  que não aparece com a droga parou de recebê-la — inclusive quando era o único antibiótico dele.
  Só a linha que é do relatório diário (dose ou dia de terapia) conta como dia carregado.
- Descartar a suspeita de IRAS pede a classificação real de cada cultura ligada (colonização,
  presente na admissão, contaminação, repetição) e a desliga do caso; as culturas de casos já
  descartados aparecem numa lista na aba Infecções para reclassificar.
- A avaliação de antimicrobianos pode abrir suspeita de IRAS (vai para a segunda análise).
- O cartão do antibiótico e a tela de Pendências mostram as evoluções médicas dos últimos 5 dias
  (banco do dia + histórico acumulado, lido só quando aberto).
- Na segunda análise, a data da infecção é editável (início dos sintomas) e as cirurgias são
  recalculadas por ela; "mostrar cirurgias mais antigas" tira o limite de 180 dias.
- A anotação da pós-alta e o diário do caso aparecem em todos os cartões do caso, ao lado da
  análise da IA — buscando a cirurgia pelos dois vínculos. "Uma coisa não pode apagar a outra."
- O miniapp da visita da UTI leva dado de paciente: não usa o envio direto à planilha do Google
  (ficaria aberto na nuvem). Volta ao arquivo baixado + e-mail; quando o servidor entrar, o
  miniapp enviará direto a ele.

## Segunda análise de IRAS no celular (10/12/2026)

Para não alternar a tela do aplicativo e a do Tasy, a aba Infecções gera ("📱 Segunda análise no
celular") um miniapp com todas as suspeitas em investigação: dados do caso, análise da IA, evoluções
médicas de 3 dias antes a 3 depois da data, culturas com antibiograma, antibióticos da semana,
cirurgias anteriores e anotação da pós-alta. Vai CIFRADO com senha (AES-GCM/PBKDF2, como a visita à
UTI), a senha por outro canal, e se bloqueia depois de 7 dias; no aparelho ficam só as decisões. As
decisões voltam por e-mail num arquivo TAMBÉM cifrado com a mesma senha (pedido dele) e são importadas
na mesma aba, com as regras da segunda análise; o nome digitado no miniapp é a segunda assinatura.
Caso que já foi decidido no aplicativo nesse meio-tempo não é tocado.

## IA das doenças de notificação compulsória e página do setor (10/12/2026, ramo de teste)

- **DNC só pela IA**: a busca por termos nas evoluções dá muito falso positivo (tela de testes
  rápidos, sorologia do pré-natal, "Comorbidades: COVID"). Cada sinal de EVOLUÇÃO de internado,
  dos últimos 30 dias (foto do dia + histórico), ainda não notificado nem decidido, passa por
  `js/fluxo-notificaveis.js`: contexto do termo (atual / antecedente / vacina / negada / contato /
  rastreio / outro), exame confirmatório, exames conflitantes, tratamento ESPECÍFICO do agravo
  (lista por agravo na pergunta) e descarte. Conclusão: provável → Painel e página do setor;
  possível → aba Notificáveis para a CCIH conferir; não é caso → recolhido na aba. Travas: texto
  com "caso suspeito", "suspeita de", "isolamento", "SCIH" perto do agravo nunca é descartado pelo
  contexto; sífilis com sinais de gestação sugere "sífilis em gestante". Sinal de CULTURA conta direto.
- Roda no consultório: `node servidor/ia-notificaveis.js` (lê a API local, grava `ia/notif-*.json`).
  Teste de 10/12: 82 sinais → 4 prováveis, 14 possíveis, 1 contato, 63 não é caso; os dois "caso
  suspeito SRAG" que a 1ª versão descartava agora ficam possíveis. Falta levar para o lote do hospital.
- **Notificações antigas do SINAN** (importadas antes de 04/12) estão sem data e com "CID A169":
  reimportar os NINDINET de out e nov (Importados/2026-10 e 2026-11) completa sem duplicar.
- **Página do setor** (aba Setores): por setor do mapa; agora, leito a leito, IRAS do período com
  comparação ao anterior, multirresistentes, DNC e pontos para conversar. Setores especiais (CC,
  CO, Emergência) depois. Perfis de acesso por profissão ficam para quando houver servidor.
- **SINAN sem nome (10/12/2026)**: o NINDINET exportado vem com NM_PACIENT vazio. A importação guarda
  sexo, inicial (SOUNDEX) e idade; a notificação sem prontuário cobre o sinal por semelhança (mesmo
  agravo, sexo, inicial, janela curta; idade compatível quando há nascimento). SRAG não está no
  SINAN-Net (é SIVEP-Gripe); sífilis adquirida, hepatites e HIV não tiveram notificação do hospital
  em nov–dez/2026 — confirmar com a vigilância quem notifica esses agravos.
- **Renotificação por agravo (11/12/2026)**: não há documento único do MS com prazos; a semente segue
  as regras de duplicidade do SINAN (roteiro do Sinan Net/MS; tutorial de duplicidades da DIVE/SC;
  manual de vigilância de aids de SP: gestante > 12 meses = outra gestação, HIV→aids > 6 meses = duas
  notificações) e as decisões dele: tuberculose 6 meses (depois é recidiva), suspeita de sarampo/rubéola
  pode repetir (episódio). Grupos: uma vez na vida (HIV/AIDS, hepatites B/C — A/E citadas no sinal
  viram episódio —, hanseníase, Chagas, CJD); por gestação 12 meses; por criança/óbito; por
  tratamento (TB 180 d, sífilis adquirida 60 d — citado pela SESAB —, malária 60 d, leishmanioses
  365 d); por episódio (mesma internação, de 3 d antes da entrada a 7 d após a alta, e até 30 d do
  período de menções; fora de internação 15 d; por semelhança 15 d); por evento (7 d). Editável em
  Configurações → "Notificação compulsória: quando renotificar" (config.xlsx, aba renotificacao).

## Sepse pela conversa do WhatsApp (11/12/2026)

- A planilha dos enfermeiros parou em 31/03/2026; desde então cada protocolo é postado no grupo
  "Protocolo de sepse HNSC" numa mensagem-modelo. A aba Importar lê a conversa exportada (.zip ou .txt)
  e grava no MESMO banco da sepse (Fonte = WhatsApp), com atendimento → prontuário pelo censo,
  "Setor 19" → nome do setor, e só as iniciais do paciente. Protocolo que já está no banco (mesmo
  atendimento ou prontuário, data ±1 dia) só ganha os campos vazios.
- Campos novos: NEWS do técnico e do enfermeiro, sinais apresentados, laboratório avisado/chegada,
  chamado do médico, chamado/chegada do TRR, valor do lactato, diurese, expansão volêmica.
- Regra da CCIH: antibiótico "já em uso" (iniciado < 48 h antes e não modificado) conta como
  antibiótico na 1ª hora. Sepse confirmada/descartada sai do texto do desfecho; o que não diz fica
  sem conclusão para a CCIH completar.
- A exportação da aba Sepse passou a levar só as iniciais (antes levava o nome).
- **Antibiótico prolongado (11/12/2026)**: a avaliação ganha "avisar de novo em N dias" (padrão 3 nos
  cursos de 10 dias ou mais; vazio = não avisar). O alerta some ao ser avaliado e volta sozinho na data
  (coluna AvisarDeNovoEm da avaliação; vale a avaliação mais recente).
- **Sepse, casos antigos (13/12/2026)**: a regra do "já em uso" vale também para a planilha dos enfermeiros — "Mantido o mesmo antibiótico" marcado NÃO conta como antibiótico na 1ª hora (regraAtbJaEmUso, aplicada na leitura dos indicadores, sem reescrever o banco).

## Atas de reunião (15/12/2026)

- **Fonte**: o miniaplicativo de atas (fora deste repositório) devolve cada reunião num JSON
  `"schema": "ata/v1"`: título, local, início/fim, pauta, participantes, resumo, seções (texto +
  decisões) e `tarefas` (descrição, responsável só por nome, prazo, estado). Não traz comissão.
- **Decisão**: a primeira coisa é a **edição** — a ata vem de transcrição e sai sem detalhe (quem faz
  o quê, nomes trocados, tarefa repetida). Toda ata entra como **rascunho**, é corrigida na aba Atas
  e só então aprovada (fica o nome de quem aprovou). Aprovada, continua editável (andamento dos
  encaminhamentos); cada gravação registra quem editou.
- **Banco**: `atas.xlsx` — abas `atas`, `participantes`, `secoes`, `tarefas` (regras em `js/atas.js`,
  tela em `js/ui-atas.js`). Reimportar a mesma reunião (campo `id` do JSON → `IdOrigem`) não duplica.
- **Privacidade**: do JSON entra só a ata; transcrição, áudio e fotos não são guardados. A ata pode
  descrever caso de paciente ou de colaborador: fica só na pasta de dados, não entra em arquivo que
  sai do aplicativo.
- **Conferência automática**: sem data, sem comissão, encaminhamento em aberto sem responsável, com
  responsável fora da lista de participantes ou sem prazo. Não confere o conteúdo do texto.
- **Pendências (decisão de 15/12/2026)**: o encaminhamento vive só na ata onde nasceu (não é
  copiado, e não entra na aba Pendências, que é clínica). O ciclo fecha na **reunião seguinte da
  mesma comissão**: a ata nova revê cada item em aberto (concluído / continua com prazo novo /
  cancelado com motivo) e a mudança é gravada na ata de origem, com a linha de revisão
  (`Revisoes`: ata|data|resultado|prazo|motivo). Entre as reuniões: aviso no Painel (atrasados e
  vencendo em 7 dias) e botão "Cobrar" (texto para copiar; o app não envia). Prazo trocado por um
  mais distante é adiamento (`PrazoOriginal`, `Adiamentos`); dar o primeiro prazo ou antecipar não
  conta. Reunião avulsa (comissão sem outra ata) não tem "reunião seguinte": valem Painel e cobrança.
- **A fazer**: fotos das seções; detecção de tarefa repetida; unificar grafias do mesmo responsável
  entre atas ("Ana" × "Ana Souza Lima" aparecem como pessoas diferentes na cobrança).

## Servidor: senha curta por pessoa (15/12/2026, ramo de teste)

Ideia dele: "Quem está usando?" pede uma senha curta guardada no banco, que servirá depois ao
controle de acesso. Feito no modo servidor (detalhes em `servidor/LEIA-ME.md`): a senha longa abre
o servidor (igual para todos), a curta identifica a pessoa; conferida pelo servidor (sessão em
cookie, toda a API exige), 5 erros bloqueiam 15 min, redefinição exige a senha longa. No modo de
pasta de dados não se aplica. Próximo passo: perfis de acesso por profissão (adiado em 10/12).

## Servidor: contas, administrador e registro (17/12/2026, ramo de teste)

Servidor instalado no Linux da TI em 16–17/12/2026 e funcionando. Pedido dele: começar o controle de
acessos e perfis, para o pacote de **janeiro/2027**. Primeira etapa feita (detalhes em
`servidor/LEIA-ME.md`): página `/admin` com as contas, liberar/redefinir/bloquear/remover, nomear
administrador e registro das ações; depois do primeiro administrador só entra quem ele liberou e a
senha longa deixa de redefinir senhas. Cada conta já tem **perfil**, por ora só "Equipe da CCIH
(acesso completo)". **A decidir com ele:** quais perfis existem e o que cada um vê (médico
assistente: perfil micro + decisão ATB; enfermeiro: página do setor + sepse — ideia de 10/12).
**Princípio:** perfil restrito é conferido pelo SERVIDOR (o que a conta não pode ver não é enviado
ao navegador); esconder aba não é controle. Também para janeiro: importar todos os relatórios de
uma pasta de uma vez, mantendo a importação atual.

## Servidor: pasta de relatórios (18/12/2026, ramo de teste)

Decisão dele: a pasta dos relatórios do Tasy fica **no servidor**, definida em **Configurações**
(busca automática), e o importador também deixa escolher uma pasta. Feito: cartão em Configurações
(só o administrador define), cartão na tela Importar com os arquivos novos e "Importar os N novos,
na ordem certa", e o lote de pasta do computador mantido (agora também ordenado). O servidor só lê a
pasta e anota o que já entrou. **Limite atual:** só entra sozinho o que tem perfil salvo; 2396,
evoluções e sinais vitais (telas próprias) ainda pedem o botão "Abrir no importador". Detalhes em
`servidor/LEIA-ME.md`.

## Resultado do LACEN na cultura (18/12/2026)

Pedido dele: registrar o que o LACEN confirma nas culturas enviadas. Colunas novas na aba de
culturas: `LacenDataLaudo`, `LacenMicrorganismo`, `LacenResistencia`, `LacenMecanismoFenotipico`,
`LacenMecanismoGenotipico`, `LacenObservacao` (o pedido escrito repetiu "fenotípico" duas vezes;
entendido como fenotípico + genotípico — a confirmar). Registro à mão no cartão da cultura (aba
Culturas, botão "Registrar resultado do LACEN"), pelo mesmo caminho da correção de registros (fica
no histórico). Aparece no cartão e na ficha do paciente. **Só descreve:** alertas de
multirresistente, isolamento, surtos e perfil continuam usando o laudo do hospital
(`Microrganismo`/`MecanismoResistencia`) — se o LACEN deve passar a valer neles, é decisão dele.

## Grafo de antibióticos: piloto com ITU (19/12/2026)

A CCIH quer trocar o "manual" por um **grafo de decisão**: o manual só se aplica com precisão aos casos
típicos. Piloto com uma infecção só — ITU do adulto. Nada muda no protocolo em uso (`js/protocolo-atb.js`)
enquanto o grafo não for validado.

- **Desenho combinado:** duas avenidas pela apresentação (confinada à bexiga × sinais sistêmicos ou dor lombar)
  e modificadores aplicados como filtros em sequência — hospedeiro (gestante, homem, idoso com sintoma
  inespecífico, transplantado/imunossuprimido, função renal, alergia), anatomia/dispositivo/procedimento
  (obstrução, pós-operatório urológico, sonda, ITU hospitalar), história de tratamento (recidiva, falha) e
  informação microbiológica (cultura anterior e atual).
- **Ordem do trabalho:** revisão da literatura por fator (evidência e limitações em cada nó) → desenho do grafo
  → otimização com a microbiologia local → teste em casos separados ANTES da otimização.
- **Conjunto de teste (sorteado em 19/12/2026, semente 20261219, banco de 16/12):** uroculturas de 01/06 a
  16/12/2026, positivas, com gênero definido e antibiograma S/I/R, fora colonização, contaminação, repetição e
  descartadas — 475 culturas de 395 pacientes; sorteados **60 pacientes** (uma cultura-índice cada). Os 20
  primeiros da ordem do sorteio são o piloto (ajuste do formulário e dos critérios); os 60 são a primeira
  validação. A lista fica em `servidor/dados/grafo-atb/itu-teste-60.json` (fora do git) e traz também os
  prontuários que NÃO entram na otimização (todos os números desses pacientes). Sobram 335 pacientes.
- **Regras do teste:** congelar grafo e critérios por escrito antes de abrir os casos; "acertou a bactéria" =
  isolado sensível in vitro ao antibiótico indicado (regra mecânica); "antibiótico adequado" = dois avaliadores
  independentes sem ver a cultura + consenso; relatar cobertura e espectro juntos, comparados com a prescrição
  real. As respostas clínicas do grafo vêm do prontuário (não estão no banco).
- **Critério "acertou a bactéria" (decidido em 19/12/2026):** por agente, S = coberto; **R e intermediário =
  não coberto** (critério conservador, o mais simples de aplicar); **droga não testada = inconclusivo**, salvo
  (a) inferência por equivalência — ceftriaxona ↔ cefotaxima; ampicilina → amoxicilina; cefazolina/cefalotina
  (isolado urinário) → cefalexina; ciprofloxacino ↔ levofloxacino em enterobactérias — ou (b) **resistência
  intrínseca** do germe à droga, que conta como não coberto (ex.: nitrofurantoína em Proteus, ampicilina em
  Klebsiella, cefalosporina em enterococo). **Cultura com mais de um agente** só está correta se o antibiótico
  cobrir todos. Combinação: qualquer agente não coberto → erro; senão, qualquer inconclusivo → inconclusivo;
  senão, acerto. Os inconclusivos são relatados em separado e não entram no denominador.
- **Primeiro trecho montado (20/12/2026):** ambulatorial sem fatores de risco, em `js/grafo-atb-itu.js`
  (rascunho, fora do index.html; página de revisão por `node scripts/grafo-atb-itu-html.js`). Decidido:
  mulher com cistite — nitrofurantoína, fosfomicina em 2ª escolha; homem com cistite afebril — urocultura
  sempre, sulfa-trimetoprima ou ciprofloxacino por 7 dias; além da bexiga, estável — possibilidade de 1ª dose
  parenteral antes do oral. A confirmar: droga da dose parenteral (ceftriaxona ou amicacina) e o oral de espera.
  Próximo: ramos dos fatores de risco e medir os mensuráveis (uso prévio de ceftriaxona, meropenem,
  piperacilina-tazobactam; internação atual e tempo < ou ≥ 5 dias; cirurgia urológica prévia).
- **Achado da medição:** o laboratório quase não testa nitrofurantoína e fosfomicina em E. coli (3 de 180) — a
  avenida da bexiga fica sem acerto mecânico nos 60 casos; pedir inclusão no painel de urocultura.
- **Limites conhecidos:** 60 casos dão margem de ~10 pontos na proporção global e não validam ramos raros nem a
  comparação com a prescrição real — para isso, conjunto dirigido à parte e validação temporal com os casos de
  jan–mar/2027. Antes de jun/2026 não há antibiograma; antes de jan/2026 não há prescrições no banco. ITU sem
  cultura positiva não entra.

Ramos de risco de resistência (21/12/2026) — DESENHO feito, antibiótico de cada situação ainda a
decidir. Fatores pedidos pela CCIH e medidos nos 360 isolados de otimização (ceftriaxona, piperacilina-
tazobactam e carbapenêmico prévios, internação atual e o corte de 5 dias, internação prévia, cirurgia
urológica). Os fatores se sobrepõem e os grupos são pequenos, então viraram quatro faixas mutuamente
exclusivas (a mais alta marcada vence): 3 = piperacilina-tazobactam ou carbapenêmico em 90 dias (23
isolados; ceftriaxona 18%, amicacina 67%, meropenem 61%); 2 = internado há 5 dias ou mais (24; 56%,
71%, 88%); 1 = exposição recente — ceftriaxona ou outro antibiótico em 90 dias, internação em 90 dias,
cirurgia urológica em 1 ano, urocultura positiva em 1 ano (85; 58%, 91%, 100%); 0 = nenhum (228; 80%,
90%, 97%). O internado há menos de 5 dias sem outro fator fica na faixa 0 (o dado não o separa da
comunidade). O grafo cruza a faixa com a situação clínica (confinada à bexiga; além da bexiga sem
sepse, com sepse, choque — metas de cobertura de 80% e 90% da IDSA 2025 nos dois últimos): 15 nós de
conduta marcados `aDecidir`, sem esquema. Gestante, sonda, obstrução, imunossupressão e falha ou
recidiva saem do grafo (ramo próprio, a desenhar). Limites: percentuais são entre os testados (o
enterococo, 10–25% dos isolados, quase não é testado para estas drogas); antibiótico prévio só enxerga
prescrição hospitalar desde jan/2026; faixas 2 e 3 são indício, não medida.

## Surtos: revisão do início do processo (18–19/12/2026)

- **Defeito corrigido (18/12):** em grupo de germe resistente, a cultura sem antibiograma continua no grupo.
  O surto que atravessava a chegada do painel S/I/R (jun/2026) perdia os casos anteriores.
- **ESBL/AmpC inferido (19/12, decisão da CCIH):** enterobactéria com cefalosporina de 3ª/4ª geração R e
  carbapenêmico não R recebe o marcador ESBL **só na detecção de surtos** (`inferirESBL`). Alertas de
  multirresistente, isolamento, colonização e relatórios não mudaram.
- **Centro Cirúrgico fora do eixo setor (19/12):** é local de coleta. As culturas seguem valendo pelo eixo
  procedimento. Regras próprias para surto em cirurgia (germe resistente, cirurgião) ficam para uma leva futura.
- **Limite epidêmico por setor × gênero × perfil — LIGADO em 19/12/2026** (`limiteEpidemico`; a regra
  anterior fica atrás de `limitesEpidemicos: false`). Caso = primeiro isolado clínico do paciente (qualquer
  classificação; swab fora; laudo sem gênero fora; repetição em 90 dias não conta); separação por gênero em todo
  perfil (S. aureus à parte do coagulase-negativo); base de até 24 meses do próprio setor; menos de 12 meses →
  3 casos; mediana mensal 0 → 2 casos **só em perfil resistente** (sem marcador continua 3); endêmico →
  Poisson a 5% com piso 3; base do ESBL só desde jun/2026. O nível de 5% foi mantido de propósito: cerca de 22
  suspeitas por acaso por ano no cálculo (30–40 na prática), "3 por mês e muitas fáceis de descartar".
- **Disparos próximos são um surto só (19/12/2026):** se a mesma bactéria (setor + gênero + perfil) já disparou
  no período anterior ou dois antes (até 28 dias entre o fim de um e o início do outro), é a mesma suspeita, com
  os casos desde o início. O descarte continua cortando a cadeia (depois dele a bactéria precisa disparar de
  novo sozinha), mas, quando dispara, o surto volta à tela inteiro e o descarte antigo já não o cala
  (`Disparos` na suspeita; `mesmaSuspeita` olha o início do último disparo). Os meses do surto em curso saem
  da base do limite, para o surto não elevar a própria régua.
- Simulado no banco de 16/12: suspeitas com fim em 2026 de 32 para 38; no Painel de 3 para 7; Acinetobacter
  carbapenem-R do CTI vira 21/02–01/03 (4) e 08/04–17/08 (26 pacientes, 2 disparos).
- **Coagulase-negativo fora da detecção por enquanto (19/12/2026)**; `incluirCoagulaseNegativo` religa.
- **Vigilância sistemática começa em 01/01/2027** (`SURTO_VIGILANCIA_DESDE`): até então a CCIH não usava esse
  dado de forma sistemática, então os surtos de 2026 não entram — Painel, aba Surtos e rotina só mostram
  suspeita com caso a partir dessa data. As culturas anteriores continuam sendo a base dos limites, e o surto
  que atravessa a virada aparece com os casos desde o início. As investigações já gravadas não foram apagadas.
- A data de início é configurável por banco: meta `surtos_desde` do config (sem ela vale 01/01/2027). O banco
  de TESTE local está com `2021-01-01`, para a CCIH ver o detector funcionando sobre o passado.
- Pendentes: intervalo de continuidade dentro do disparo (14 d), swab como ligação, regras de surto em
  cirurgia, passar a marcar "confirmado" nas investigações.

## Relatório 2655 e os três números do paciente (15/12/2026 — a confirmar com o arquivo)

Informação trazida da TI: o **2655** é uma cópia do censo 50023 com os três números lado a lado —
**código único da pessoa, atendimento e número do prontuário**. E o que o 50023 rotula como
"prontuário" era, na verdade, o **código único**. Consequências a conferir quando o arquivo chegar:

- a chave `Prontuario` do banco (que vem do 50023/391) é então o código único, não o prontuário;
  como é usada de forma coerente em todo o banco, **não se renomeia nada** — acrescenta-se o
  prontuário verdadeiro como coluna nova;
- a conclusão de 06/12 ("o número do 2536 é provável código da pessoa") pode estar invertida: o
  número do 2536 pode ser o prontuário verdadeiro. Teste: comparar a coluna de prontuário do 2655
  com o número do 2536 nos atendimentos comuns;
- o 2655 passa a ser o censo a importar no lugar do 50023 (mesma ordem: censo primeiro).

**Conferido com os arquivos em 16/12/2026** (2655 de 01/01 a 16/12/2026, 20.492 atendimentos):
a chave `Prontuario` do banco é o código da pessoa física (bate em todos os 20.248 atendimentos em
comum) e o número que o 2536 trazia é o prontuário verdadeiro (11.658 atendimentos). No 2655 as
colunas já vêm com o nome certo. O importador passou a: usar "Código Pessoa Física" como chave do
paciente quando a coluna existe; gravar "Número do prontuário" na coluna nova `NumeroProntuario` da
internação (completada também nas internações que já existiam); tratar o mesmo atendimento do
mesmo paciente como uma internação só, mesmo com data de entrada diferente (226 entrariam em
dobro). Sem a coluna do código da pessoa (50023 antigo, 391) nada muda. **O 2655 não pode ser
importado por versão anterior a esta**: o prontuário verdadeiro iria para a chave. Na lista de
cargas o censo passa a aparecer como 2655 (o identificador interno `censo_50023` fica).

## Pasta de dados inalcançável não é "pasta nova" (15/12/2026)

Num computador da rede, o aplicativo ofereceu "criar um banco novo e vazio" na pasta de dados
verdadeira. Causa: qualquer falha ao procurar um arquivo (rede, permissão, pasta movida) era lida
como "o arquivo não existe" — e o passo seguinte criaria um arquivo vazio no lugar. Agora só a
resposta "não encontrado" vale como ausência; a pasta é listada antes de ser considerada vazia, e
há segunda conferência pela listagem antes de criar qualquer arquivo. Falha de leitura vira aviso
("nada foi criado nem alterado") com o que fazer.

**Triagem global de IRAS pelo grafo (16/12/2026, decisão da CCIH; ramo de teste do servidor,
`servidor/bert/grafo.py`).** Ordem: pré-exclusão determinística (menos de 3 dias de internação, sem
cirurgia nos últimos 30 dias e sem internação nos 3 dias anteriores = sem suspeita); cultura positiva
após D3 vai direto ao 9B; antibiótico novo não vai direto, é triado; sinais vitais do sistema por
regra; o BERT só responde o que ainda não está positivo. Infecção escrita como MOTIVO da internação
("D5 de internação por pneumonia", "motivo de internação: ITU") descarta o mesmo foco por 14 dias da
chegada — inclusive a pneumonia da chegada que piora e vai para o ventilador (não é PAV nova); só
cultura positiva continua passando, com a etiqueta. Motivo com interrogação é hipótese e não descarta.
Princípio: o fluxograma decide e o modelo só traduz o texto para as respostas dos nós; divergência
com o registro humano não é, por si, erro do fluxo (o registro pode ter saído do critério). A medida
do grafo nunca altera o banco.

**Dado clínico × dado epidemiológico (16/12/2026, orientação da CCIH).** O critério epidemiológico é
rígido; o clínico trabalha com a pior hipótese. A pneumonia da chegada que piora é tratada cobrindo
agentes de PAV (conduta correta) e, para notificação, continua comunitária. Consequências: "PAV" ou
"hospitalar" escrito pelo médico e antibiótico de espectro hospitalar são sinais para a triagem, não
classificação de IRAS; a análise de antibióticos não deve chamar de inadequada a cobertura hospitalar
nesses casos, nem a triagem de IRAS abrir caso só porque o tratamento cobre agente hospitalar.
