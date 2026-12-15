# Pedido à TI — identificação do paciente, localização no leito e médico assistente (15/12/2026)

Pedido da CCIH para os relatórios do Tasy que alimentam o Aplicativo CCIH. São três relatórios (ou
um só, se couber) e alguns pedidos gerais de formato. O aplicativo só lê os arquivos: nada é gravado
no Tasy.

## 1. Identificação única do paciente

**Pedido:** um relatório com **uma linha por atendimento**, trazendo juntos:

| Campo | Observação |
|---|---|
| Código da pessoa no Tasy (pessoa física) | o identificador que não muda |
| Número do prontuário | o mesmo do censo (50023) |
| Número do atendimento | |
| Nome, data de nascimento, sexo | |
| Data de entrada e data de alta do atendimento | |

**Por quê:** hoje a mesma pessoa aparece com mais de um prontuário, e cada relatório usa um número
diferente — a coluna "Prontuário" da movimentação (2536) e a "Pront." do IMAS (2485) não são o
prontuário do censo (50023). Sem a ligação entre os três números, culturas, cirurgias e infecções
da mesma pessoa ficam em fichas separadas.

**Perguntas:**

1. Qual é o identificador que nunca muda quando um cadastro duplicado é unificado?
2. Existe relatório dos cadastros unificados (o de-para dos prontuários antigos para o atual)?
3. O que é a série de prontuários 8000xxxx?

## 2. Localização oficial do paciente no leito

**Pedido:** um relatório com **uma linha por passagem em leito**, por período:

| Campo | Observação |
|---|---|
| Número do atendimento | |
| Código da pessoa e prontuário | os mesmos do item 1 |
| Setor (código e nome) | |
| Leito (unidade básica e complemento) | |
| Data e hora de entrada no leito | |
| Data e hora de saída do leito | vazia para quem ainda está no leito |
| Tipo de atendimento | internado, pronto atendimento, externo |

**Por quê:** o censo (50023) traz só o setor de entrada; a foto dos internados (2396) não traz
prontuário nem nome e só vale para o momento da extração; a movimentação (2536) traz a passagem
pelo setor, mas vem agrupada por unidade, paginada, e com o leito incompleto.

**Perguntas:**

1. O relatório pode trazer também as trocas de leito dentro do mesmo setor?
2. Inclui a passagem pela emergência e pelo centro cirúrgico?
3. A saída vem vazia para quem ainda está no leito? (É assim que o aplicativo sabe quem está
   internado agora.)

## 3. Médico assistente atual

**Pedido:** nome e CRM (ou código do médico no Tasy) do **médico responsável pelo atendimento**.

**Onde encaixar:** de preferência como coluna do relatório do item 2 ou da foto dos internados
(2396), para não criar mais um arquivo diário.

**Pergunta:** o Tasy guarda o histórico de troca de médico responsável, ou só o atual?

## Pedidos gerais de formato

- **Uma linha por registro**, em Excel ou texto tabulado, com o cabeçalho na primeira linha — sem
  agrupamento por setor, sem subtotais e sem quebra de página.
- **Período livre** (data inicial e final), para recarregar meses passados sem depender de
  extração diária.
- Datas com dia, mês, ano e hora; números de atendimento e prontuário sem pontos.

Se o relatório do item 2 vier com o código da pessoa e o médico responsável, ele sozinho substitui
o 2396 e o 2536 na rotina diária da CCIH.
