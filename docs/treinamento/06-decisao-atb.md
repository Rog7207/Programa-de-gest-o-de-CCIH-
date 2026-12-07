# Aba Decisão ATB — o protocolo de antibiótico empírico do hospital

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Decisão ATB**.
Leia antes o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

Quando um paciente chega com uma infecção grave, o médico não pode esperar a cultura: o
resultado demora de dois a cinco dias, e cada hora sem antibiótico numa sepse aumenta o risco
de morte. Por isso ele começa um tratamento **empírico** — o antibiótico escolhido pelo que é
**mais provável**, antes de saber qual é o germe.

A escolha empírica é onde mais se erra, para os dois lados. Antibiótico fraco demais deixa a
infecção avançar; antibiótico forte demais (um carbapenêmico para uma infecção urinária
simples, por exemplo) seleciona as bactérias multirresistentes que depois infectam outros
pacientes. A melhor defesa é um **protocolo institucional**: um documento, escrito e validado
pela CCIH, que diz qual esquema usar em cada síndrome, considerando as bactérias **deste**
hospital.

A aba Decisão ATB transforma esse protocolo em perguntas e respostas: o médico (ou a CCIH)
informa a síndrome e os fatores de risco do paciente, e o aplicativo devolve o esquema do
protocolo, os exames a colher antes da primeira dose e os avisos tirados dos dados locais. É
**apoio à decisão**: não substitui o julgamento clínico nem a avaliação da CCIH.

## Parte 2 — O que o aplicativo usa para responder

1. **O protocolo validado pela CCIH.** O aplicativo segue fielmente os documentos
   homologados. Ninguém altera conduta no aplicativo: primeiro muda o documento, depois o
   aplicativo. Correções e complementos validados aparecem como **adendos**, com data, no fim
   de cada resposta.
2. **O histórico do paciente no banco** (quando você informa o prontuário): bactérias
   multirresistentes isoladas nos últimos 12 meses, antibióticos usados nos últimos 90 dias e
   internação nos últimos 90 dias.
3. **O antibiograma local**: a porcentagem de resistência dos germes prováveis daquela
   síndrome nas culturas do hospital dos **últimos 24 meses**.

### Um protocolo por público

Cada público tem o seu protocolo, com donos, versões e adendos próprios:

| Protocolo | Situação |
|---|---|
| **Emergência — adulto** | homologado |
| **UTI — adulto** | homologado |
| **ISC pós-operatória** (cardíaca, ortopédica, urológica) | conduta registrada pela CCIH, **a homologar** em documento — aparece como "em construção" |
| **Gestantes e puérperas** e **Pediatria e neonatologia** | em construção; ainda sem fluxos (por isso não aparecem no seletor do computador) |

Dentro do protocolo da emergência, os fluxos de **IST** (infecções sexualmente transmissíveis)
e **tuberculose**, tirados dos documentos do Ministério da Saúde (PCDT), aparecem marcados
**"(a homologar)"**. **Item a homologar ainda não é conduta oficial da CCIH**: a tela avisa "ainda
NÃO homologado pela CCIH do HNSC" em toda resposta desses fluxos, até a homologação virar adendo.

Uma regra do hospital que você vai ver com frequência: **ceftazidima-avibactam e aztreonam não
são padronizados**. Onde o esquema ideal os usaria, o protocolo entrega a alternativa
disponível e marca o esquema com **asterisco**, com a orientação de discutir com a CCIH nos
casos graves.

## Parte 3 — Como a tela é organizada

1. **☁ Sincronizar decisão de ATB com a planilha do Google** (quando a planilha está
   configurada): traz para o aplicativo as decisões que os médicos registraram no celular.
2. **Leve no celular**: o QR code e os links do miniapp dos médicos, um por protocolo, e o
   botão para enviar o link da emergência pelo WhatsApp.
3. **Caso**: o seletor de **Protocolo**, o campo **Prontuário** (opcional), a descrição do
   público e três botões:
   - **🩺 Esquema antibiótico por sítio** — as síndromes agrupadas por sítio (pulmão, urina,
     abdome, pele, sistema nervoso…);
   - **💊 Troca de IV para VO** — os critérios para passar o antibiótico da veia para a boca e
     a tabela de equivalência;
   - **📋 Situações específicas** — profilaxias de urgência, pós-exposição, IST, tuberculose.
4. **Sugestão** (aparece depois de "Analisar caso").
5. **Decisões recebidas dos assistentes**: a adesão ao protocolo.

## Parte 4 — Passo a passo

1. Escolha o **Protocolo** (por exemplo, Emergência — adulto).
2. Se quiser, digite o **Prontuário**. Aparece uma caixa com o que o banco sabe: "Já isolou
   *Klebsiella pneumoniae* (KPC) em…", "Antibióticos nos últimos 90 dias: …", "Internação nos
   últimos 90 dias". Com isso, os **fatores de risco** de resistência (ESBL, multirresistente,
   MRSA, antibiótico recente) já vêm **pré-marcados como "sim"**. Confirme ou corrija.
3. Clique **🩺 Esquema antibiótico por sítio** (ou Situações específicas) e escolha a
   síndrome. Aparecem os **germes prováveis** e as perguntas daquela síndrome, cada uma com
   "não/sim" ou uma lista de opções, às vezes com explicações embaixo.
4. Clique **Analisar caso**. A resposta mostra:
   - o **esquema** (ou esquemas) com posologia;
   - **⚠ Avisos dos dados locais**: o histórico do paciente, o aviso de resistência local
     ("Atenção — dado LOCAL: …% de resistência", quando passa de 30% com pelo menos 20
     isolados testados) e os avisos do próprio protocolo;
   - **Culturas e exames antes do antibiótico**;
   - **Ajuste à função renal**, com a tabela de dose por faixa de filtração;
   - **Antibiograma local dos germes prováveis**, recolhido, com %R em vermelho a partir de 30%;
   - a lembrança de **reavaliar em 48–72 horas** com as culturas (descalonar, passar para via
     oral ou suspender), a fonte e os adendos.

## Parte 5 — O miniapp dos médicos

O mesmo protocolo vai para o celular do médico, em especial do plantonista da emergência:

- Com a planilha do Google configurada, o miniapp abre **direto no navegador do celular**
  (inclusive iPhone), por um endereço fixo — um link por protocolo, para o pediatra nunca ver o
  da emergência, por exemplo.
- O médico **entra com CRM e senha**, cadastrados pela CCIH. Para não errar o paciente, ele
  digita o prontuário e vê o nome, ou digita parte do nome e escolhe entre os internados de
  hoje.
- Cada decisão registra **prontuário, CRM, protocolo, o caminho percorrido no fluxo, data,
  hora e as versões do protocolo e do miniapp — nunca o nome do paciente**.
- A versão inicial do miniapp é **protocolo puro**: o histórico individual do paciente e o
  antibiograma completo só existem nesta aba, no computador da CCIH.

As decisões chegam à planilha da CCIH e entram no aplicativo pelo botão **☁ Sincronizar** (ou,
sem a planilha, por arquivo, na aba Importar).

### Adesão ao protocolo

O cartão **Decisões recebidas dos assistentes** mostra a **adesão**: em quantas decisões o
médico seguiu a sugestão do protocolo, no total e por **protocolo › síndrome**. Em **Últimas
decisões registradas** aparecem data, prontuário, síndrome, o esquema sugerido e a conduta
adotada — em vermelho quando o médico não seguiu a sugestão. Clicar numa linha abre a ficha
do paciente. Adesão baixa numa síndrome é um convite para conversar com a equipe — ou para a
CCIH rever o documento.

## Parte 6 — Exemplo

**Exemplo inventado.** Na emergência, paciente adulto com febre, disúria e dor lombar há dois
dias. A residente pede apoio à CCIH. Você escolhe **Emergência — adulto**, digita o
prontuário e a caixa mostra "Antibióticos nos últimos 90 dias: ciprofloxacino" e "Internação
nos últimos 90 dias". Os fatores de risco já vêm marcados. Você escolhe a síndrome **Foco
urinário**, confere as perguntas e clica **Analisar caso**. A resposta traz o esquema do
protocolo para aquelas respostas, lista as culturas e exames a colher antes da primeira dose e mostra, nos avisos locais, a resistência da *E. coli* do hospital a um dos
antibióticos possíveis. Você repassa à residente o esquema do protocolo e a lembrança de
reavaliar com a cultura em 48–72 horas.

## Parte 7 — Erros comuns e como evitar

- **Tratar a sugestão como prescrição.** É apoio: o médico assistente decide, e casos fora do
  protocolo se discutem com a CCIH.
- **Usar um fluxo "a homologar" como conduta oficial.** O aviso está lá por um motivo: aquele
  fluxo ainda não foi validado pela CCIH do hospital.
- **Esquecer o prontuário.** Sem ele, os fatores de risco não vêm pré-marcados e o histórico de
  multirresistente do paciente não aparece.
- **Não conferir os fatores pré-marcados.** O banco sabe o que foi importado; não sabe tudo.
  Corrija o que não se aplica.
- **Ignorar o asterisco.** Ele indica que o esquema ideal usaria uma droga não padronizada:
  nos casos graves, ligue para a CCIH.
- **Pedir ajuste de conduta no aplicativo.** Mudança de conduta começa no documento do
  protocolo, aprovado pela CCIH; só depois o aplicativo muda.

## Parte 8 — Em uma frase

*A aba Decisão ATB responde, pelo protocolo validado da CCIH, qual antibiótico começar em cada
síndrome, somando o histórico do paciente e a resistência local; o miniapp leva o mesmo
protocolo ao médico e devolve à CCIH a adesão — e o que está "a homologar" ainda não é
conduta oficial.*
