# Aba Isolamentos — precauções e multirresistentes

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Isolamentos**. Leia
antes o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

Algumas bactérias aprenderam a resistir a quase todos os antibióticos: são as
**multirresistentes** (às vezes chamadas de MDR). Exemplos conhecidos: a *Klebsiella* produtora
de carbapenemase (KPC), o *Staphylococcus aureus* resistente à oxacilina (MRSA), o enterococo
resistente à vancomicina (VRE). Um paciente pode carregar uma delas sem estar doente — é a
**colonização** — e mesmo assim passá-la para o vizinho de leito pelas mãos da equipe, pelo
estetoscópio, pela grade da cama.

As **precauções** são barreiras que quebram esse caminho:

- **Contato**: luvas e avental para tocar o paciente e o que está em volta dele — a mais usada
  para multirresistentes;
- **Gotícula**: máscara cirúrgica, para doenças que passam por gotas da fala e da tosse;
- **Aerossol**: máscara N95 e quarto fechado, para doenças que ficam suspensas no ar, como a
  tuberculose.

Cada dia que um paciente com multirresistente passa **sem precaução** é um dia de risco para os
outros. O trabalho da CCIH é garantir que nenhum multirresistente novo fique sem uma decisão: ou
a precaução foi iniciada, ou alguém registrou por que não era necessária. A aba Isolamentos é a
fila dessa decisão.

## Parte 2 — De onde vêm os dados

Duas fontes se encontram na tela:

1. **A lista diária de isolados do hospital (Tasy 1042)**, importada todo dia na aba Importar.
   É uma **foto do momento**: quem está em precaução agora. Quem sai da lista tem a precaução
   encerrada sozinho.
2. **As pendências geradas pelo aplicativo**: toda cultura dos **últimos 30 dias** com um
   multirresistente monitorado, de um paciente **sem precaução ativa** e **sem decisão
   registrada**. Quais mecanismos de resistência contam é uma escolha da CCIH, em
   Configurações → Rotina (multirresistentes monitorados).

Duas regras ajudam a manter a lista limpa:

- **Amostras repetidas do mesmo paciente com o mesmo germe viram uma pendência só** (a linha
  diz quantas amostras). A decisão vale para todas.
- **Alta e óbito encerram a precaução automaticamente**, pelo censo importado. A tela avisa
  quantas foram encerradas assim.

E uma regra clínica da CCIH: multirresistente colhido nos primeiros dias da internação é
classificado como "presente na admissão", mas **continua aparecendo aqui** — veio de fora, mas
pode passar para outro paciente do mesmo jeito.

## Parte 3 — Como a tela é organizada

O título é **"Isolamentos e precauções"**. De cima para baixo:

| Parte da tela | O que mostra | O que você faz |
|---|---|---|
| Dois **cartões de número** | pendências de isolamento e precauções ativas | dá a medida do trabalho |
| **⚠ Painel possivelmente desatualizado** (só quando aparece) | a última cultura ou a última lista de isolados importada tem mais de 3 dias | importe antes de confiar na tela |
| **Multirresistentes sem precaução registrada (últimos 30 dias)** | coleta, prontuário, paciente, setor, microrganismo, mecanismo de resistência e a **sugestão** de precaução | decide cada linha |
| **Precauções ativas** | início, paciente, setor, tipo, motivo e o botão **Encerrar** | acompanha, anota, encerra |
| **Lista para notificação no sistema do hospital** | um dia e o botão **🖨 Gerar lista para impressão** | imprime o que precisa ser digitado no Tasy |

A **sugestão** é simples: **Aerossol** quando o germe é o da tuberculose, **Contato** nos
demais. É só o ponto de partida — quem decide é a CCIH.

## Parte 4 — Passo a passo

**1. Decidir uma pendência.** Clique na linha. Abre um cartão com o germe, o mecanismo, o
paciente, as culturas envolvidas e a origem. Duas saídas:

- escolha o **Tipo de precaução** (Contato, Gotícula, Aerossol ou Contato + Gotícula) e clique
  **Registrar precaução iniciada** — a precaução nasce ativa, com o motivo "mecanismo — germe",
  seu nome e a data;
- ou escreva a **justificativa** e clique **Isolamento não indicado** — por exemplo, quando o
  paciente já teve alta ou o resultado foi revisto.

Nas duas, a linha sai da fila e a decisão fica registrada para todas as culturas do grupo.

**2. Acompanhar uma precaução ativa.** Clique na linha: aparecem as **Observações da CCIH**
(um diário datado e assinado — escreva e clique **Anotar**), a **última evolução médica** do
Tasy, num bloco que abre com um clique, e o botão **Ver ficha do paciente**.

**3. Encerrar.** O botão **Encerrar** grava a data de hoje como fim da precaução. Use quando a
CCIH decidir suspender; alta e óbito o aplicativo já encerra sozinho.

**4. Notificar no Tasy.** O aplicativo não escreve no sistema do hospital. Depois de decidir as
pendências do dia, escolha o **Dia** e clique **🖨 Gerar lista para impressão**. Sai uma folha
com os isolamentos **registrados no aplicativo** naquele dia, com uma caixa para marcar cada um
à medida que for digitado no Tasy, e espaço para assinatura. Os isolamentos que vieram da lista
do hospital ficam de fora — eles já estão lá. A folha leva o nome completo, porque é pelo nome
que se acha o paciente no sistema: ela é de uso interno da CCIH e deve ser descartada com
segurança depois de usada.

Outras abas também mandam trabalho para cá: a aba **Notificáveis** aponta doença transmissível
sem precaução ativa, e a aba **Colonização** avisa quando um swab de vigilância positivo não tem
precaução de contato.

## Parte 5 — Exemplos

**Exemplo inventado.** Uma *Klebsiella pneumoniae* KPC aparece numa urocultura de paciente da
clínica médica, colhida há dois dias. A pendência entra com sugestão "Contato". A enfermeira da
CCIH liga para o setor, confirma que o paciente está em quarto com outros três e combina o
remanejamento. Escolhe **Contato**, clica **Registrar precaução iniciada** e anota no diário:
"setor orientado; aguarda leito privativo". À tarde, gera a lista do dia e digita a precaução no
Tasy, marcando a caixa no papel.

**Outro exemplo inventado.** Três hemoculturas do mesmo paciente com o mesmo MRSA aparecem como
**uma** pendência ("3 amostras"). O paciente teve alta ontem, antes do resultado. A CCIH escreve
na justificativa "alta antes do resultado; ambulatório e família orientados" e clica **Isolamento
não indicado**. Se ele reinternar, a cultura antiga não volta a gerar pendência — mas uma
cultura nova, sim.

## Parte 6 — Erros comuns e como evitar

- **Confiar numa tela velha.** Se aparecer "Painel possivelmente desatualizado", importe as
  culturas do dia e a lista 1042 antes de decidir.
- **Registrar a precaução no aplicativo e não no Tasy.** O setor só enxerga o Tasy. Gere a lista
  e digite.
- **"Não indicado" sem justificativa.** Quem ler depois precisa entender por quê.
- **Encerrar precaução de quem continua internado sem combinar.** O encerramento é decisão da
  CCIH; anote o motivo no diário antes.
- **Ignorar o multirresistente "presente na admissão".** Ele também transmite.
- **Deixar a lista impressa largada.** Ela traz nome completo: use e descarte com segurança.

## Parte 7 — Em uma frase

*A aba Isolamentos junta a lista de isolados do hospital com os multirresistentes que o
aplicativo achou nas culturas, para que cada um tenha uma decisão registrada — precaução
iniciada ou não indicada, com justificativa — e para que a precaução chegue ao Tasy, onde o
setor a enxerga.*
