# Aba Importar — como os dados entram no aplicativo

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Importar**. Leia
antes o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

O aplicativo não digita nada: tudo que ele sabe veio de um relatório que alguém exportou do
Tasy ou do laboratório e **importou** aqui. Se a importação atrasa, as filas ficam vazias e a
equipe acha que não há nada a fazer. Se um relatório entra fora de ordem, pacientes aparecem
"sem nome". Se um dia é pulado, um antibiótico suspenso continua aparecendo como em uso e
uma alta não é registrada.

Por isso a importação é a **rotina mais importante da CCIH no aplicativo** — e também a mais
simples, desde que se siga a ordem. É um trabalho de 15 a 20 minutos por manhã.

## Parte 2 — A ideia em uma imagem

Pense no paciente como uma pessoa com **dois números**: o **prontuário** (o número dela no
hospital, para sempre) e o **atendimento** (o número desta internação). Cada relatório do Tasy
traz um dos dois, raramente os dois. O relatório que junta os dois é o **censo de internações
(50023)**. Por isso ele entra **sempre primeiro**: ele ensina ao aplicativo "o atendimento
1.234.567 é o prontuário 98.765, que se chama Fulano, e está na Unidade 05". Tudo que chega
depois, só com o atendimento (antibióticos, evoluções, sinais vitais, bundles), encontra o
paciente por esse caminho.

Se você importar os antibióticos **antes** do censo, as prescrições de quem entrou ontem ficam
sem paciente. Não é perda: no dia seguinte o censo chega e o aplicativo religa sozinho. Mas por
um dia a fila de antibióticos fica incompleta.

## Parte 3 — A tela

A aba Importar tem três partes:

1. **Conferência das cargas** (no topo): a lista dos relatórios da rotina, na ordem certa, com
   a data da última carga e um sinal — ✓ feito hoje, ○ falta hoje, ⚠ atrasado. É a sua lista de
   tarefas da manhã; quando tudo estiver ✓, acabou.
2. **A área de soltar o arquivo**: arraste o arquivo (ou clique para escolher). Aceita .xls,
   .xlsx, .csv, .dbf (SINAN) e .pdf (laboratório).
3. **Importar pasta inteira**: aponte a pasta onde você salva os exports do dia e o aplicativo
   importa, um por um, tudo que já conhece. É o jeito mais rápido quando a rotina está
   estabelecida.

## Parte 4 — O que acontece quando você solta um arquivo

O aplicativo **reconhece** a maioria dos relatórios pelo conteúdo e abre uma tela própria:

- *"Reconheci o arquivo como o censo diário de invasividade (NISS)…"* — confere o resumo e
  clica **Importar**.
- *"Reconheci como a movimentação de pacientes: 1.240 passagens…"* — clica **Importar
  passagens**.

Quando o relatório é uma planilha comum (censo, altas, cirurgias, prescrições), abre o
**assistente de 5 passos**: arquivo → tipo e linha do cabeçalho → mapeamento das colunas →
validação e prévia → gravação. Parece muito, mas só na primeira vez: o aplicativo **memoriza
o layout** ("perfil") e, da segunda vez em diante, mostra "Usar perfil e continuar" — um
clique.

No passo de **validação** ele diz quantas linhas leu, quantas têm erro (e por quê) e quantos
**termos novos** encontrou — um setor, um germe, um material que ele nunca viu. Para cada
termo você decide: é novo mesmo, é a mesma coisa que um que já existe (sinônimo), ou é lixo.
A decisão fica memorizada; o vocabulário do hospital se mantém limpo.

Na **prévia** ele mostra quantos registros são novos e quantos já estavam no banco. Isto é
importante: **reimportar não duplica**. Cada registro tem uma identidade (número do exame,
atendimento + data, etc.); o que já existe é ignorado ou atualizado. Exportar "últimos 30
dias" todo dia é seguro e recomendado.

Por fim, **Confirmar e gravar**. O arquivo original fica guardado em `importados/AAAA-MM/`
dentro da pasta de dados — nada se perde — e a carga é registrada na conferência.

## Parte 5 — A rotina diária, na ordem

| # | Relatório do Tasy | O que ele traz | Período |
|---|---|---|---|
| 1 | **50023** Censo de internações | quem está internado, com prontuário, atendimento, nome e setor; traz também a **alta** de quem saiu | hoje; uma vez por semana, **últimos 30 dias** |
| 2 | **2536** Movimentação de pacientes | cada passagem por unidade, com hora de entrada e saída | últimos 10 dias (segunda: de sábado em diante) |
| 3 | **2396** Internados com leito | setor e leito de agora (a "foto") | momento — antes de cada visita |
| 4 | **Culturas** (PDF do laboratório) | exames, germes, antibiograma | ontem e hoje |
| 5 | **2394** Evoluções | texto das evoluções (sinais de infecção, dossiê para a IA) | ontem |
| 6 | **2411** Sinais vitais | febre, pressão, frequência | ontem |
| 7 | **1042** Isolamentos | quem está em precaução agora | momento |
| 8 | **1116 / 2166** Bundles | checklists de cateter/sonda e de ventilação | ontem |
| 9 | **2362** Análise de antibióticos | prescrições iniciadas nos últimos dias | hoje |
| 10 | **2365** Prescrições diárias de antimicrobianos | o que o paciente recebe **hoje**, com dose — é o que mostra que um esquema parou | hoje |

**Semanal**: **391** Pacientes de alta (IMAS; traz a alta real e a data de nascimento —
importar como "Internações"), **1186** Registro de infecção hospitalar (concilia o que foi
digitado no Tasy), **2550** cirurgias com telefone, **836** óbitos.

**Mensal**: **3066** NISS (um para o CTI, outro para a UTI neonatal), **2381** consumo de
antimicrobianos da farmácia (base do DDD), **NINDINET** do SINAN.

Regra de bolso: **50023 → 2536 → 2396 → o resto**. Só o NISS (3066) e o consumo da farmácia
(2381) não dependem de ninguém.

## Parte 6 — Três situações que vão acontecer

**"Paciente sem nome" na fila de antibióticos.** Quase sempre: o 2362/2365 entrou antes do
censo, ou o paciente entrou depois do censo da manhã. Importe o 50023 de novo; se persistir no
dia seguinte, é um atendimento que o censo não considera internação (observação da emergência,
recém-nascido) — e aí está certo ele não ter internação.

**"Reconheci como…" e não era isso.** Todo cartão de reconhecimento tem o botão **"Não é isso
— ler como planilha comum"**. Use-o e escolha o tipo à mão.

**O layout do relatório mudou no hospital.** O aplicativo não reconhece o perfil e pede o
mapeamento uma vez. Confira coluna por coluna (principalmente "Nr atendimento" → *Nº do
atendimento*, nunca *Prontuário*), dê um nome ao perfil e siga. Da próxima vez será um clique.

## Parte 7 — O que você não precisa fazer

- Não precisa apagar nada antes de reimportar.
- Não precisa importar em horário fixo — mas antes da revisão de culturas e da visita à UTI.
- Não precisa guardar os exports: o aplicativo arquiva.
- Não precisa "fechar" o dia: a conferência das cargas se atualiza sozinha.

## Parte 8 — Em uma frase

*Solte os relatórios do dia na ordem da conferência — censo primeiro —, aceite o perfil, confirme
e pronto: as filas das outras abas se enchem sozinhas, e reimportar nunca duplica.*
