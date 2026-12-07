# Aba Eventos — os dados do banco ao longo do tempo

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Eventos**. Leia
antes o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

Muitas perguntas da CCIH não são "quanto", e sim **"está aumentando?"**:

- As hemoculturas positivas no CTI subiram nas últimas semanas, ou é impressão?
- O número de precauções de contato acompanha o número de multirresistentes?
- As notificações de tuberculose deste ano estão acima das do ano passado?
- Depois do treinamento de higiene das mãos, as observações aumentaram?

Responder isso com tabelas é demorado. A aba **Eventos** desenha, em segundos, uma **linha no
tempo** para qualquer tipo de acontecimento que o banco registra — por dia, semana, mês,
semestre ou ano — e deixa você filtrar por setor e por tipo (um germe, um antibiótico, uma
doença).

Ela é uma **ferramenta de olhar**: serve para perceber um pico, uma tendência ou uma
sazonalidade e, a partir daí, ir investigar na aba certa. Ela **não calcula taxa** (não divide
por pacientes-dia) e não é o número oficial de nada.

## Parte 2 — De onde vêm os dados (as fontes)

Cada "evento" é um registro do banco com uma **data**. Você escolhe a fonte na caixa
**Evento**. São doze:

| Evento | Data usada | "Variável" que dá para filtrar | Tem setor? |
|---|---|---|---|
| **Culturas positivas** | coleta | microrganismo | sim |
| **Multirresistentes** | coleta | mecanismo de resistência | sim |
| **Casos de IRAS** | data da infecção | topografia | sim |
| **Internações (admissões)** | entrada | clínica | sim (setor atual) |
| **Óbitos** | data da alta por óbito | clínica | sim (setor atual) |
| **Cirurgias** | data da cirurgia | tipo de procedimento (categoria NHSN) | não |
| **ISC (infecção de sítio cirúrgico)** | data da cirurgia | tipo de ISC | não |
| **Dispositivos instalados** | instalação | categoria do dispositivo | não |
| **Antibióticos iniciados** | início | antibiótico | sim |
| **Precauções iniciadas** | início | tipo de precaução | sim |
| **Higiene de mãos (observações)** | data da observação | ação (higienizou ou não) | sim |
| **Doenças de notificação compulsória (SINAN)** | data da notificação | agravo (a doença) | unidade notificadora |

Algumas observações sobre as fontes:

- **Culturas positivas** contam só o que **pode ser infecção** — negativas, swabs de vigilância
  e controles de água e leite ficam de fora, como no painel.
- **Multirresistentes** segue a lista da CCIH em Configurações ("Multirresistentes isolados
  rotineiramente"). Se a CCIH só acompanha alguns mecanismos, só eles aparecem.
- **Casos de IRAS** conta **todos os casos registrados**, em qualquer situação — suspeita em
  investigação, confirmada, digitada e até descartada. É bom para ver o movimento de trabalho;
  para o número oficial use a sub-aba Indicadores da aba Infecções ou a Reunião CCIH.
- **ISC** usa a data da **cirurgia**, que é a regra da CCIH para a data da infecção de sítio
  cirúrgico.
- **Doenças de notificação compulsória** vêm do arquivo **NINDINET** do SINAN, importado uma
  vez por mês na aba Importar. O SINAN não tem setor de internação: no lugar do setor aparece a
  **unidade que notificou**. Como a carga é mensal, **o mês corrente quase sempre está
  incompleto** — não leia uma queda no último mês como melhora.
- A aba Eventos lê o **banco do dia a dia** (o ano corrente e o anterior). Anos mais antigos,
  que foram para o arquivo morto, não aparecem aqui.

## Parte 3 — Como a tela é organizada

No alto, um cartão com duas linhas de filtros:

| Filtro | O que faz |
|---|---|
| **Evento** | escolhe a fonte (a tabela acima) |
| **Escala** | por dia, por semana, **por mês** (padrão), por semestre ou por ano |
| **De** / **Até** | o período; começa nos **últimos 12 meses** |
| **Setor** | todos os setores ou um só (a lista se monta com os setores que a fonte tem) |
| **Variável** | o nome muda conforme a fonte — "Microrganismo", "Topografia", "Agravo"… — e deixa escolher um valor |
| **uma linha por valor (top 6)** | em vez de uma linha só (Total), desenha uma linha para cada um dos 6 valores mais frequentes e junta o resto em "outros" |

Abaixo aparece o **gráfico de linhas**, com o nome da fonte e uma frase-resumo: quantos
eventos, em quantos períodos, a **média** por período e o **pico** (com o período em que
aconteceu). Quando há várias linhas, aparece a legenda. Embaixo, **"Tabela de valores"**
abre os números período a período — útil para copiar para uma apresentação.

Se você pedir "por dia" para um período de vários anos, o aplicativo avisa **"Período longo
demais para esta escala"**: aumente a escala ou encurte o período.

## Parte 4 — Passo a passo

1. Abra a aba **Eventos**.
2. Em **Evento**, escolha a fonte. Espere o "Carregando…" sumir (culturas é a fonte mais
   pesada).
3. Ajuste **De** e **Até**.
4. Escolha a **Escala**: semana para surtos e mudanças rápidas; mês para tendência; semestre
   ou ano para comparar períodos longos.
5. Se quiser, filtre um **Setor** e/ou um valor da **Variável**.
6. Para comparar tipos dentro da fonte (germes, antibióticos, doenças), marque **uma linha por
   valor (top 6)** e deixe a variável em "todos".
7. Leia a frase-resumo e o gráfico; abra a **Tabela de valores** se precisar dos números.
8. Viu algo estranho? Vá à aba que cuida do assunto (Culturas, Surtos, Isolamentos,
   Notificáveis) para investigar caso a caso.

## Parte 5 — Exemplos inventados

**Exemplo 1 — um pico de germe.** A enfermeira da CCIH escolhe **Culturas positivas**, escala
**por semana**, setor **CTI**, variável **Acinetobacter baumannii**. A linha fica em 0 ou 1
por semana durante meses e sobe para 4 numa semana só. Não é diagnóstico de surto — mas é
motivo para olhar a aba **Surtos** (que confere se as culturas têm o mesmo perfil de
resistência) e a aba **Isolamentos** (se todos estão em precaução de contato).

**Exemplo 2 — doenças de notificação.** Escolhendo **Doenças de notificação compulsória
(SINAN)**, escala **por mês**, últimos 12 meses, com **uma linha por valor (top 6)** marcado,
aparecem linhas para dengue, tuberculose, acidente com material biológico e outras. A dengue
cresce nos meses quentes e cai no inverno — uma sazonalidade esperada. Já a tuberculose, que
estava estável, mostra três meses seguidos acima da média: vale levar à reunião e conferir na
aba **Notificáveis** se os casos internados ficaram em isolamento respiratório. O último mês
aparece baixo porque o NINDINET do mês ainda não foi importado.

## Parte 6 — Erros comuns e como evitar

- **Ler a contagem como taxa.** Mais internações trazem mais culturas. Um aumento de culturas
  positivas num mês de muita lotação pode não ser piora. Para taxa, use Infecções ›
  Indicadores, Relatórios ou a Reunião.
- **Usar "Casos de IRAS" como número oficial.** A fonte inclui suspeitas e descartados.
- **Ler o último período como queda.** Mês ou semana em andamento, e meses cujo relatório
  ainda não foi importado (NINDINET, por exemplo), sempre parecem baixos.
- **Escala errada.** Por dia num ano inteiro vira ruído; por ano esconde um surto de duas
  semanas.
- **Procurar setor onde a fonte não tem.** Cirurgias, ISC e dispositivos não têm setor nesta
  tela — a lista de setores fica vazia.
- **Concluir sem investigar.** O gráfico aponta onde olhar; a decisão vem da revisão caso a
  caso, nas outras abas.

## Parte 7 — Em uma frase

*A aba Eventos desenha qualquer registro do banco ao longo do tempo — culturas, IRAS,
antibióticos, precauções, doenças notificadas — para você enxergar picos e tendências e saber
onde investigar; ela conta, não calcula taxa.*
