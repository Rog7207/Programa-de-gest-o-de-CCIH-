# Aba Painel — o que pede atenção hoje

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Painel**. Leia
antes o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

Na vigilância de infecção, o perigo raramente é um caso isolado: é o caso que ninguém viu a
tempo. Uma bactéria multirresistente que chega numa enfermaria e não recebe isolamento pode
passar para o vizinho de leito em poucos dias. Três pacientes da mesma UTI com o mesmo germe
na mesma semana podem ser o começo de um surto. Um antibiótico mantido por semanas sem
reavaliação seleciona bactérias resistentes para o hospital inteiro.

O Painel é a primeira tela do aplicativo e existe para responder a uma pergunta só: **"o que
precisa de atenção hoje?"**. Ele não guarda nada novo; ele olha para tudo que já foi
importado e levanta a mão quando encontra algo fora do esperado. Também mostra se a equipe
está dando conta das suas filas — porque uma fila esquecida é um alerta tão sério quanto um
germe novo.

Abrir o Painel é o primeiro gesto do dia, logo depois de importar os relatórios da manhã.

## Parte 2 — De onde vêm as informações

O Painel não tem dados próprios. Ele lê o banco da CCIH — culturas, antibióticos, pacientes,
cirurgias, casos de infecção, isolamentos, visitas à UTI, higiene das mãos e investigações de
surto — e faz as contas na hora. Por isso:

- **Se a importação do dia não foi feita, o Painel fica velho.** Ele não sabe que é "hoje";
  sabe apenas o que chegou até a última carga.
- **Nada no Painel é decisão.** Cada alerta leva para a aba onde a decisão é tomada (Surtos,
  Culturas, Antibióticos, Infecções, Isolamentos, Pacientes).

## Parte 3 — Como a tela é organizada

De cima para baixo, o Painel tem quatro blocos.

**1. Alertas** (as caixas coloridas no topo). Aparecem só quando há algo:

| Alerta | O que significa | Ao clicar |
|---|---|---|
| **Suspeita de surto** | o mesmo germe, com o mesmo perfil de resistência, em vários pacientes do mesmo setor (ou depois do mesmo tipo de cirurgia) em até 14 dias; os de bactéria multirresistente levam o selo **MDR** | a linha abre a investigação na aba Surtos; o botão **Culturas** mostra as culturas daquele germe; o botão **Investigar** (ou **Ver investigação**) abre a aba Surtos |
| **Multirresistentes nos últimos 10 dias** | culturas com bactéria multirresistente (por exemplo KPC, ESBL, MRSA, VRE) colhidas nos últimos 10 dias | abre a ficha do paciente |
| **Registros de paciente podem ser unificados** | o mesmo paciente aparece com dois números (um provisório do laboratório e o prontuário verdadeiro) | botão **Revisar e unificar** leva à aba Pacientes |
| **Suspeitas de IRAS aguardando confirmação** | infecções em investigação que ainda não têm a segunda assinatura, com a origem de cada uma (revisão de culturas, visita da UTI, vigilância cirúrgica…) | botão **Abrir a fila de confirmação** leva à aba Infecções |
| **Antimicrobianos** | 🦠 germe do paciente resistente ao antibiótico em uso; 💊 dose diária acima do teto usual de adulto; ⏱ curso com 10 dias ou mais sem interrupção | leva à aba Antibióticos |

Ao lado de cada suspeita de surto há a caixinha **"não é surto"**. Marcá-la tira a suspeita
do Painel, mas ela continua registrada na aba Surtos — nada é apagado. Suspeitas com mais de
6 meses sem avaliação também saem do Painel e ficam na aba Surtos como "antigas".

Quando não há nada, aparece a faixa verde **"Sem alertas ativos de surto ou
multirresistência"**.

**2. Os números grandes.** Uma fileira de cartões com totais: Pacientes, **Culturas
pendentes de revisão**, Prescrições de antibióticos, **Cirurgias em vigilância**, Casos de
IRAS e **Pendências de isolamento**. Os que levam a uma fila são clicáveis e abrem a aba
correspondente.

**3. Rotina da equipe.** Uma tabela com cada função da CCIH (revisão de culturas, validação
de IRAS, visita à UTI, avaliação de antibióticos, isolamentos, pós-alta, higiene das mãos,
surtos…), quem responde por ela, a situação e o prazo. Na coluna Status aparece **✓ em dia**
(verde) ou **⚠ atrasado** (vermelho). O cartão só aparece se a equipe estiver cadastrada em
Configurações → Equipe e funções.

**4. Gráficos rápidos.** "Microrganismos mais isolados" e "Culturas com possível infecção por
setor", com o seletor **Período dos gráficos** (30 dias, 90 dias — o padrão —, 180 dias, 1
ano ou tudo). Clicar numa barra abre a aba Culturas já filtrada por aquele germe ou setor.
Os gráficos deixam de fora as culturas negativas, os swabs de vigilância e os controles de
água e leite, que distorceriam a figura.

## Parte 4 — Como ler a Rotina da equipe

Este cartão é o termômetro do trabalho. Duas regras, decididas pela CCIH, explicam o que ele
mostra:

- **O relógio é a última carga, não o calendário.** No alto do cartão aparece "Referência:
  dados de DD/MM (última carga)". As filas envelhecem até esse dia. Se a importação parar, o
  cartão "congela" — e isso é um sinal de que falta carregar os relatórios.
- **Conta-se em dias úteis.** Sábado e domingo são sobreaviso e não envelhecem a fila: uma
  cultura que chegou na sexta conta como cerca de 1 dia útil na segunda, não 3.

Existem dois tipos de medidor:

- **Fila** (culturas a revisar, suspeitas a validar, isolamentos, cirurgias a contatar, surtos
  a investigar): fica atrasada quando o **item mais antigo** passou do prazo. A coluna
  Situação diz, por exemplo, "12 na fila · mais antiga há 3 dia(s) útil(eis)".
- **Cadência** (visita à UTI, auditoria de higiene, avaliação de antibióticos): fica atrasada
  quando faz mais tempo que o prazo **desde a última vez** que a tarefa foi feita.

O prazo de cada função ("a cada N dias") é definido no cadastro da equipe. Algumas funções
aparecem com "medidor automático em breve": ainda são só cadastro.

## Parte 5 — Passo a passo da manhã

1. Faça a importação do dia (aba Importar) — sem ela, o Painel mostra o dia anterior.
2. Abra o Painel e leia os **alertas de cima para baixo**. Surto e multirresistente vêm
   primeiro porque são os que exigem ação no mesmo dia.
3. Para cada **multirresistente novo**, abra a ficha e confira se o paciente já está em
   precaução de contato. Se não estiver, a decisão é feita na aba Isolamentos.
4. Para cada **suspeita de surto**, clique em **Culturas** para ver os casos. Se for claramente
   um falso agrupamento, marque "não é surto"; se não tiver certeza, clique **Investigar**.
5. Olhe a **Rotina da equipe**. Linha vermelha significa que alguém precisa de ajuda ou que a
   fila ficou sem dono.
6. Siga para a aba de trabalho da sua função (Pendências, Culturas, Antibióticos, Infecções).

## Parte 6 — Exemplos

**Exemplo inventado.** Segunda-feira de manhã, depois da importação. O Painel mostra:
"Multirresistentes nos últimos 10 dias (2)". Uma das linhas é uma *Klebsiella pneumoniae*
(KPC) em urocultura de um paciente da Unidade 3, colhida no sábado. Você clica na linha, a
ficha abre e mostra que não há precaução registrada. Você vai à aba Isolamentos, registra a
precaução de contato e avisa a enfermagem do setor.

**Outro exemplo inventado.** O alerta "Suspeita de surto (1)" mostra: "CTI: *Acinetobacter
baumannii* (carbapenem-resistente) — 3 pacientes entre 02/03 e 12/03", com o selo MDR. Você
clica em **Investigar**. Na aba Surtos, o aplicativo mostra o que os três pacientes têm em
comum (leitos vizinhos, mesmo período de ventilação). A investigação começa ali — o Painel
cumpriu o papel dele, que é avisar.

## Parte 7 — Erros comuns e como evitar

- **Abrir o Painel antes de importar.** Os alertas parecem "zerados" porque os dados do dia
  ainda não entraram. Importe primeiro.
- **Marcar "não é surto" para limpar a tela.** A caixinha é uma decisão da CCIH e fica
  registrada. Na dúvida, investigue.
- **Achar que alerta é diagnóstico.** Um multirresistente no Painel pode ser colonização; um
  alerta de dose pode ser uma dose correta para aquele paciente. O alerta aponta; quem decide é
  a equipe.
- **Ignorar a Rotina da equipe congelada.** Se a data de referência não muda há dias, o
  problema é a importação, não a equipe.
- **Esperar ver aqui a taxa de infecção.** Taxas e indicadores ficam nas abas Infecções,
  Relatórios e Reunião CCIH. O Painel é para o dia a dia.

## Parte 8 — Em uma frase

*O Painel olha para tudo que foi importado e mostra, numa tela só, o que precisa de atenção
hoje — surtos, multirresistentes, suspeitas, antibióticos e filas atrasadas —, sempre
levando para a aba onde a equipe decide.*
