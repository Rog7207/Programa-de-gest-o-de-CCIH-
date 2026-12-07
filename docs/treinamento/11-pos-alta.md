# Aba Pós-alta — a vigilância de ISC depois que o paciente vai para casa

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Pós-alta**. Leia
antes o documento geral ("o que são IRAS") e o da aba Cirurgias. Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

A maior parte das infecções de sítio cirúrgico (ISC) aparece **depois da alta**. Se a CCIH só
contasse o que acontece dentro do hospital, a taxa de ISC sairia muito menor do que a real, e o
hospital acharia que vai bem quando não vai. A única forma de saber é **perguntar ao paciente**:
"como está a ferida?".

Isso tem regras. O contato é feito a partir do **30º dia** depois da cirurgia (antes disso a
janela de observação não terminou). Nas cirurgias **com prótese ou implante**, a infecção pode
aparecer até **90 dias** depois, então há um segundo contato. E como qualquer IRAS, a ISC
achada por telefone **nasce como suspeita** e só vira infecção oficial com a **segunda
assinatura** de outro profissional.

A aba Pós-alta organiza esse trabalho como uma esteira: cada cirurgia anda de uma situação para
a seguinte, nada se perde e tudo fica anotado com nome e data.

## Parte 2 — O caminho de uma cirurgia

```
pendente → triagem → sob vigilância → mensagem enviada → sem infecção
                  ↘ dispensada                        ↘ em investigação → infecção confirmada
                                                      ↘ encerrada sem contato
```

- **Pendente**: a cirurgia foi importada e ainda não foi triada.
- **Sob vigilância**: a CCIH decidiu acompanhar.
- **Mensagem enviada**: o WhatsApp foi mandado; aguarda resposta.
- **Sem infecção**, **em investigação**, **infecção confirmada**, **encerrada sem contato**,
  **número incorreto**, **óbito**: os desfechos.

Quem tem óbito registrado depois da cirurgia sai da fila **sozinho** ("encerrada — óbito"); se
o óbito for corrigido no cadastro, a vigilância reabre sozinha. Quase toda mudança tem um botão
**↩** para desfazer.

## Parte 3 — Como a tela é organizada

No topo, um cartão com o filtro **Mês da cirurgia**, a **busca** e as **abas por situação**,
cada uma com a quantidade entre parênteses:

| Aba | O que tem | O que você faz |
|---|---|---|
| **Triagem** | cirurgias de **30 a 150 dias**, com caixa de marcar | confirma quem entra na vigilância |
| **Aguardando envio** | as "sob vigilância" | manda o WhatsApp |
| **Enviados** | mensagem enviada, aguardando resposta | registra a resposta |
| **Contato de 90 dias** | próteses que tiveram "sem infecção" aos 30 dias e já passaram de 90 | faz o segundo contato |
| **Em investigação** | ISC suspeita, aguardando validação | **outra pessoa** valida |
| **Encerradas** | todos os desfechos, em grupos que abrem com um clique | consulta; desfaz se precisar |

A **busca** aceita vários termos ao mesmo tempo — nome, prontuário, atendimento, telefone,
procedimento, data ou cirurgião ("maria quadril", "12/09") — e diz em quais abas o paciente
aparece. Se ele não está na aba aberta, a tela pula para a aba certa.

## Parte 4 — Passo a passo

**1. Triagem.** A lista já vem **pré-marcada** conforme a rotina da instituição (Configurações →
Rotina → cirurgias vigiadas). O padrão é: **próteses/implantes, cesarianas e cirurgias
limpas**. A coluna "Regra" diz por que cada uma foi marcada ou não. Marque ou desmarque e clique
**Confirmar triagem**: as marcadas passam a "sob vigilância"; as desmarcadas, a "dispensadas".
Regra da CCIH: as **seis cirurgias de notificação à Anvisa nunca são dispensadas**. Com a busca
ativa, a confirmação vale só para o que está na tela. Se a triagem está vazia, a tela avisa
quantas cirurgias recentes estão "a caminho" e quando a primeira completa 30 dias.

**2. Aguardando envio.** Abra **Mensagem padrão do WhatsApp (editar)** se precisar ajustar o
texto; os campos {nome}, {procedimento} e {data} se preenchem sozinhos, e o modelo salvo vale
para todos. Clique **💬 enviar WhatsApp**: a conversa abre já com a mensagem e a cirurgia passa
para "mensagem enviada". Se você desistiu no meio, o **↩** desfaz. Sem telefone válido, aparece
um campo para digitar **DDD + número** e **Salvar telefone**. Número que não existe: **☎ Número
incorreto** (vai para uma categoria própria, porque é falha de cadastro, não da busca).

**3. Enviados.** Quando o paciente responder, clique **📞 Registrar resposta**. Abre um cartão com
dois campos separados: **Relato do paciente** (o que ele contou) e **Avaliação da enfermagem**
(a sua impressão). Escolha:

- **✓ Sem infecção** — encerra (ou, nas próteses, espera o contato de 90 dias);
- **⚠ Abrir investigação** — escolha o **tipo de ISC** (superficial, profunda, órgão/espaço) e
  a **data da detecção**. O aplicativo cria a suspeita de IRAS "em investigação" com a **data
  da infecção igual à data da cirurgia** (regra da CCIH) e guarda o dia do contato como data
  da detecção;
- **✗ Sem resposta** — o paciente não respondeu às tentativas: encerra "sem contato".

O botão **＋** acrescenta uma observação ao diário a qualquer momento, sem mudar a situação.
Cirurgia que passou de 150 dias ganha o selo **⏰ janela vencida** e o botão **Encerrar sem
contato**.

**4. Contato de 90 dias.** Nas próteses, use **📞 Registrar contato de 90 d**, com as mesmas três
saídas. Para a Anvisa, prótese só tem desfecho com esse segundo contato (ou com a ISC). O rodapé
diz quantas ainda vão completar 90 dias.

**5. Em investigação — a segunda assinatura.** Aqui aparecem o tipo de ISC, quem investigou e
todo o diário (relato e avaliação). **Outro profissional** lê e marca a caixa **validada**: a
cirurgia vira "infecção confirmada" e o caso de IRAS fica confirmado, com o nome de quem validou.
Se não se sustentar, o **↩** volta a cirurgia para "mensagem enviada" e apaga a suspeita que
ninguém confirmou.

## Parte 5 — Exemplos

**Exemplo inventado.** Cesariana em 02/10. Em 03/11 (32 dias) ela aparece na triagem já
marcada; a enfermeira confirma. No mesmo dia envia o WhatsApp. A paciente responde: "a ferida
está fechada, sem dor". Registrar resposta → relato copiado → **✓ Sem infecção**. Encerrada.

**Outro exemplo inventado.** Artroplastia de joelho em 10/08. Aos 30 dias, sem infecção. Em
08/11 (90 dias) a cirurgia aparece em **Contato de 90 dias**. O paciente conta que o joelho
está quente, vermelho e drenou secreção na última semana, e que o ortopedista receitou
antibiótico. A enfermeira registra o relato, escreve sua avaliação, escolhe "órgão/espaço" e
clica **⚠ Abrir investigação**. No dia seguinte, um colega lê o diário, confere com o
prontuário do retorno e marca **validada**.

## Parte 6 — Erros comuns e como evitar

- **Validar a própria investigação.** A validação é a segunda assinatura: outra pessoa.
- **Misturar relato e opinião.** Escreva o que o paciente disse no relato e a sua impressão na
  avaliação. Quem valida precisa dos dois.
- **Dispensar cirurgia de notificação à Anvisa.** A notificação perde o caso.
- **Esquecer o contato de 90 dias.** Prótese com só o contato de 30 não tem desfecho para a
  Anvisa.
- **Deixar a fila "Enviados" envelhecer.** Insista no contato; quando não houver mesmo resposta,
  use "Sem resposta" — a efetividade da vigilância depende de fechar cada caso.
- **Mandar dado sensível no WhatsApp.** Use o modelo: primeiro nome, procedimento e data, nada
  além.

## Parte 7 — Em uma frase

*A Pós-alta tria as cirurgias a partir do 30º dia, pergunta ao paciente pelo WhatsApp, registra
o relato e a avaliação, abre a suspeita de ISC com a data da cirurgia, repete o contato aos 90
dias nas próteses — e só confirma a infecção com a assinatura de uma segunda pessoa.*
