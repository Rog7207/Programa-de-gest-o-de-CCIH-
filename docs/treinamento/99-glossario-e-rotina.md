# Glossário e rotina — as palavras do aplicativo e um dia na CCIH

*Documento de apoio do treinamento do Aplicativo CCIH. Não é sobre uma aba: reúne (a) as
palavras que aparecem nas telas, em ordem alfabética, e (b) a rotina diária, semanal e mensal da
CCIH com o aplicativo. Leia junto com o documento geral ("o que são IRAS"). Exemplos são
inventados.*

---

## Parte A — Glossário

**Agente.** O microrganismo que causou a infecção. Na aba Infecções, ao confirmar uma IRAS,
escolhe-se a cultura que é o agente; ela passa a ser classificada como "IRAS".

**Alta inferida.** Quando o Tasy não trouxe a alta, o aplicativo a deduz pelas passagens entre
setores (saiu da última unidade há 2 dias ou mais, ou sumiu do censo). Aparece marcada como
"inferida".

**Antibiograma.** A parte do laudo da cultura que diz, antibiótico por antibiótico, se o germe é
**S** (sensível), **I** (intermediário) ou **R** (resistente).

**Arquivo morto.** Pasta `arquivo/` onde ficam culturas, internações e cadastros de anos
antigos. Continuam consultáveis (ficha, perfil, busca), mas não editáveis. Feito uma vez por
ano, em março.

**Atendimento.** O número de **cada passagem** do paciente pelo hospital (cada internação,
cada ida à emergência). Muda a cada vez. Muitos relatórios do Tasy só trazem o atendimento.

**Bundle.** Pacote de medidas de prevenção feitas sempre juntas (ex.: inserção de cateter
central). Os checklists de bundle vêm dos relatórios 1116 e 2166.

**Carga / Conferência das cargas.** Carga é cada importação de relatório. A conferência, no
alto da aba Importar, mostra cada relatório da rotina com ✓ feito, ○ falta hoje ou ⚠ atrasado.

**Censo (50023).** O relatório do Tasy que liga atendimento, prontuário, nome e setor. **Entra
sempre primeiro.** Internação só nasce do censo (50023 ou 391).

**Colonização.** Ter a bactéria sem estar doente por ela. Cultura de colonização não é
infecção e não entra nas taxas.

**Conciliação.** Conferência entre o aplicativo e o Tasy feita pelo relatório 1186: marca como
"digitado" o que já está no Tasy e traz como suspeita o que foi digitado lá sem passar pelo
aplicativo.

**Contaminação.** Germe que entrou na amostra na hora da coleta (ex.: bactéria de pele numa
única hemocultura). Não é infecção.

**Curso de antibiótico.** As prescrições seguidas do mesmo antibiótico para o mesmo paciente,
juntadas num tratamento só. É o curso que vai para a fila de avaliação.

**D1, D2, D3…** Dias de internação. D1 é o dia da chegada ao hospital (emergência incluída).

**DDD (dose diária definida).** Medida da OMS para comparar consumo de antibióticos: quantas
"doses-padrão" foram usadas por 1.000 pacientes-dia. Depende da dose, que vem do relatório
diário de prescrições (2365).

**Descartado.** Situação de uma suspeita que, depois de analisada, não é IRAS. Nada é apagado:
fica registrado quem descartou e quando.

**Digitado.** Infecção confirmada que já está registrada no Tasy. O aplicativo marca sozinho
pelo 1186, ou na hora com "Já digitei". Desde 01/07/2026, só a digitada conta nos relatórios.

**Dispositivo-dia.** Soma dos dias em que os pacientes ficaram com cateter central, ventilação
mecânica ou sonda vesical. É o denominador das taxas por dispositivo.

**DOT (dias de terapia).** Cada dia em que o paciente recebeu um antibiótico conta 1 (dois
antibióticos no mesmo dia contam 2). Expresso por 1.000 pacientes-dia.

**Dupla assinatura.** Uma pessoa abre a suspeita, **outra** confirma. Só infecção com a segunda
assinatura entra na Reunião e nas análises.

**Em investigação.** Situação de toda suspeita recém-aberta, esperando a segunda assinatura.

**ESBL.** Enzima que torna enterobactérias (como *E. coli* e *Klebsiella*) resistentes às
cefalosporinas. É multirresistente, mas não entra como "positivo" nos swabs de vigilância.

**Ficha do paciente.** Linha do tempo com tudo sobre uma pessoa. Abre clicando no nome em
qualquer tela. É onde se corrige um registro errado ("✎ editar").

**Foto (2396).** O relatório "internados com leito": mostra onde cada paciente está **agora**.
Reimporte antes de cada visita a um setor.

**IMAS.** Nome que aparece em relatórios do Tasy usados pela CCIH (o 391 "Pacientes de alta"
e o antigo 2485 de IRAS). É a contagem de internações do Tasy, e o aplicativo conta igual: por
padrão, observação da emergência não é internação.

**Indeterminado.** Situação de casos antigos sem dados suficientes para classificar. Não
contam como IRAS nem como admissão.

**IPCS.** Infecção primária da corrente sanguínea, geralmente ligada a cateter central.

**IRAS.** Infecção relacionada à assistência à saúde: a que surge por causa do cuidado, não
estava presente nem incubando na chegada.

**ISC.** Infecção de sítio cirúrgico. A data da infecção é a **data da cirurgia**; a vigilância
vai até 30 dias, ou até 90 nos procedimentos da lista de 90 dias (próteses, revascularização do
miocárdio, derivação interna…).

**ITU.** Infecção do trato urinário, geralmente ligada à sonda vesical.

**Janela de infecção.** Os 7 dias em torno do primeiro exame positivo (3 antes, o dia, 3
depois). Todos os sinais do critério precisam caber nela.

**KPC.** Enzima (carbapenemase) que faz a bactéria resistir aos carbapenêmicos, como o
meropenem. Está entre os resistentes mais graves; pede isolamento de contato.

**MDR (multirresistente).** Germe resistente a vários antibióticos (carbapenem-resistente,
MRSA, VRE, ESBL…). Quais geram alerta é definido em Configurações.

**Miniapp.** Pequeno aplicativo de celular ou tablet (higiene das mãos, visita à UTI, decisão de
antibiótico). Os dados voltam ao aplicativo pela planilha do Google ou pela aba Importar.

**MRSA.** *Staphylococcus aureus* resistente à oxacilina.

**NINDINET.** O arquivo exportado do SINAN com as notificações. Importado uma vez por mês; o
aplicativo guarda só prontuário, doença e datas.

**NISS (3066).** Relatório mensal do Tasy com pacientes-dia e dispositivos-dia por setor. Um
para o CTI e outro para a UTI neonatal.

**Notificação compulsória.** Doenças que a lei obriga a comunicar (tuberculose, meningite,
dengue…). Vão ao SINAN. O aplicativo aponta, mas quem notifica é a CCIH.

**Observação da emergência.** Leito de observação na emergência. Por padrão não conta como
internação; a CCIH pode ligar a vigilância em Configurações.

**Pacientes-dia.** Soma dos dias que todos os pacientes passaram internados. Denominador das
taxas ("IRAS por 1.000 pacientes-dia").

**Passagens (2536).** Relatório de movimentação: cada entrada e saída de unidade, com hora.

**PAV.** Pneumonia associada à ventilação mecânica.

**Perfil de importação.** O layout de um relatório que o aplicativo memorizou na primeira
importação. Da segunda vez, é um clique.

**PIR (prazo de repetição de infecção).** 14 dias, contados da data da infecção, dentro da mesma
internação (vale para todas as topografias, menos ISC). Nova infecção no mesmo sítio nesse prazo
é a **mesma** infecção — até um germe novo é acrescentado a ela.

**Presente na admissão.** Infecção que já existia na chegada; não é IRAS. Pela regra da CCIH,
cultura colhida até D3 é pré-classificada assim, exceto readmissão em até 30 dias ou cirurgia nos
90 dias anteriores.

**Prontuário.** O número da pessoa no hospital. Não muda nunca.

**Sala Vermelha.** Setor da emergência para paciente crítico esperando CTI. Conta sempre nos
denominadores, como setor próprio, e entra na visita da aba UTI.

**SGB.** *Streptococcus* do grupo B, pesquisado em gestantes. Gera alerta de profilaxia no
parto, não isolamento.

**SINAN.** Sistema nacional de notificação de agravos (doenças de notificação compulsória).

**Sinônimo.** Grafia alternativa memorizada ("Linezolide" → "Linezolida"). As importações
futuras já corrigem sozinhas.

**Suspeita.** Toda infecção nasce como suspeita, de qualquer caminho (cultura, visita, pós-alta,
Tasy). Só vira oficial com a segunda assinatura.

**Swab de vigilância.** Coleta (retal, nasal, orofaringe…) para descobrir quem está colonizado
por germe resistente. É acompanhado na aba Colonização.

**Tasy.** O prontuário eletrônico do hospital. O aplicativo lê os relatórios exportados dele.

**Topografia.** O sítio da infecção: corrente sanguínea, pneumonia, urinária, sítio cirúrgico…

**Triagem.** Duas coisas: (1) a pré-classificação automática das culturas ao importar
(negativas, swabs, água e leite saem do painel); (2) a sub-aba do Pós-alta onde se escolhem as
cirurgias que entram na vigilância.

**Vocabulário.** A lista de termos aceitos (setores, germes, materiais, antibióticos). Termo
novo pede decisão na importação.

**VRE.** Enterococo resistente à vancomicina.

---

## Parte B — Um dia na CCIH com o aplicativo

### Todo dia útil, no começo do expediente

**1. Importar, nesta ordem** (aba Importar; a conferência das cargas é a lista de tarefas):

1. **50023** — censo de internações (sempre primeiro).
2. **2536** — passagens entre setores (na segunda-feira, de sábado em diante).
3. **2396** — internados com leito, a "foto".
4. **Culturas** do laboratório.
5. **2394** — evoluções.
6. **2411** — sinais vitais.
7. **1042** — isolamentos.
8. **1116 / 2166** — checklists de bundle.
9. **2362** — análise de antibióticos.
10. **2365** — prescrições diárias de antimicrobianos.

Regra de bolso: **50023 → 2536 → 2396 → o resto**. Reimportar não duplica.

**2. Olhar o Painel.** Alertas do dia e o cartão **Rotina da equipe** (em dia ou atrasada).

**3. Trabalhar as filas**, cada um na sua função:

- **Culturas** (ou **Pendências**, por paciente): classificar as culturas novas; se for IRAS,
  abrir a suspeita com uma observação para quem vai validar.
- **Antibióticos**: avaliar os cursos da fila.
- **Infecções**: dar a segunda assinatura nas suspeitas; digitar no Tasy as confirmadas.
- **Isolamentos**: decidir as precauções pendentes.
- **Notificáveis**: avaliar os agravos apontados e, quando houver, imprimir a lista para o SINAN.
- **UTI**: reimportar a foto (2396) e fazer a visita leito a leito.
- **Pós-alta**: contatos com os pacientes operados, no prazo da função.

Se a análise noturna estiver autorizada, de manhã aparecem as **sugestões da IA** nos cartões.
Leia como sugestão; a decisão é da equipe.

**4. No fim do dia** (só com a análise noturna autorizada): Configurações → **📤 Enviar
pendências para análise**.

### Toda semana (segunda-feira), além do diário

- **391** — pacientes de alta, últimos 30 dias, importado como **"Internações"** (traz a alta
  real e a data de nascimento).
- **50023** com os **últimos 30 dias**.
- **1186** — registro de infecção hospitalar: marca os digitados e traz o que foi digitado só no
  Tasy.
- **2550** (cirurgias com telefone), **1714** (profilaxia cirúrgica) e **836** (óbitos).
- Na aba **Pós-alta**, a triagem das cirurgias novas.

### Todo mês (primeira segunda-feira), além do semanal

- **3066 NISS** — um do CTI e outro da UTI neonatal.
- **2381** — consumo de antimicrobianos da farmácia (base do DDD).
- **NINDINET** do SINAN.
- **Reunião CCIH**: os slides saem do mês fechado anterior (as ISC, das cirurgias de um mês
  antes, por causa dos 30 dias de vigilância). Só contam IRAS com segunda assinatura.
- **Relatório ANVISA** (aba Relatórios), para a notificação mensal, enviada até o dia 15.

### De tempos em tempos

- **Auditoria de vocabulário** (Configurações), para juntar grafias diferentes.
- **Perfil micro**, por semestre ou ano, para o relatório microbiológico da comissão.
- **Arquivo morto**, uma vez por ano, em março, com todos fora do aplicativo.

### Exemplo inventado de uma segunda-feira

A técnica da entrada de relatórios chega às 7h30, exporta os relatórios do Tasy e importa na
ordem da conferência — censo, passagens desde sábado, foto, culturas, evoluções, vitais,
isolamentos, bundles, antibióticos. Como é segunda, acrescenta o 391, o 1186, cirurgias,
profilaxia e óbitos. Às 8h15 a conferência está toda em ✓. A enfermeira da detecção abre
Pendências e classifica 12 culturas; numa hemocultura de um paciente do CTI com cateter
central, abre suspeita de IPCS. O infectologista, na aba Infecções, confirma duas suspeitas da
semana anterior; a enfermeira as digita no Tasy. Antes da visita da UTI, a foto é reimportada.

## Em uma frase

*Saber as palavras é saber o que o aplicativo está dizendo; seguir a rotina — importar na ordem,
trabalhar as filas, fechar semana e mês — é o que mantém as filas e os indicadores fiéis ao que
acontece no hospital.*
