# Aba Infecções — da suspeita à infecção oficial

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Infecções**. Leia
antes o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

Uma IRAS só "existe" para o hospital, para a Anvisa e para a estatística quando alguém a
reconhece, classifica e registra. Esse reconhecimento é o coração da vigilância: se a equipe
deixa passar casos, a taxa fica artificialmente baixa e o hospital acha que está melhor do que
está; se registra demais (uma cultura positiva que era só colonização), a taxa infla e a
direção toma decisões erradas.

Por isso o processo tem **duas assinaturas**: uma pessoa levanta a suspeita, outra confirma.
E tem um **registro oficial**: a infecção precisa estar digitada no prontuário eletrônico
(Tasy), que é de onde o hospital presta contas. O aplicativo organiza esse caminho para que
nenhuma suspeita se perca e nenhuma seja contada duas vezes.

Em números: um hospital do porte do HNSC confirma por volta de 20 a 40 IRAS por mês. Cada uma
delas passou por esta aba.

## Parte 2 — De onde vêm as suspeitas

A aba Infecções não é onde as suspeitas nascem — é onde elas se resolvem. Elas chegam de
quatro lugares:

1. **Revisão de culturas** (aba Culturas): quem revisa uma cultura positiva e acha que pode ser
   infecção hospitalar clica "abrir suspeita".
2. **Visita à UTI** (aba UTI e miniapp): a equipe, à beira do leito, marca "suspeita de IRAS".
3. **Vigilância pós-alta** (aba Pós-alta): a enfermeira liga para o paciente operado e ele
   relata secreção na ferida.
4. **Registro no Tasy** (relatório 1186): algo que foi digitado direto no prontuário, sem
   passar pelo aplicativo, aparece aqui como suspeita, com o número da ficha do Tasy.

Além disso, o cartão **"Evoluções que sugerem infecção"** mostra pacientes cujas evoluções
médicas e de enfermagem falam em febre, secreção, pus, infecção — sem suspeita aberta. É um
radar; muita coisa ali é infecção comunitária. Abra a suspeita só quando fizer sentido.

Toda suspeita entra com a situação **"em investigação"**.

## Parte 3 — Como a aba é organizada

No alto há cinco sub-abas, e o número ao lado de cada uma é o tamanho da fila:

| Sub-aba | O que mostra | O que você faz ali |
|---|---|---|
| **A confirmar** | suspeitas aguardando a segunda assinatura | confirma ou descarta |
| **A digitar no Tasy** | infecções confirmadas que ainda não foram digitadas no prontuário | digita no Tasy; o relatório 1186 marca como digitada sozinho ("Já digitei" só adianta) |
| **Confirmadas e digitadas** | as IRAS oficiais | consulta; corrige agente ou cirurgia se precisar |
| **Indicadores** | taxas, gráficos e tabelas do período | lê; usa na reunião |
| **Evoluções com sinais** | o radar das evoluções | abre suspeita quando cabe |

Logo abaixo das sub-abas há um **filtro** por paciente (nome ou prontuário) e por mês da
infecção, que vale para as três listas.

## Parte 4 — Confirmar ou descartar (a segunda assinatura)

Clique numa suspeita. Abre o cartão **"Segunda análise"**, com tudo que o aplicativo sabe do
paciente: internação e setores por onde passou, dispositivos invasivos (com datas), cirurgias
recentes, culturas positivas dos últimos dias, antibióticos em uso e os trechos das evoluções
que falam em infecção. A ideia é que você consiga decidir **sem abrir o prontuário** na
maioria dos casos.

Preencha:

- **Topografia** — o sítio da infecção (corrente sanguínea, pneumonia/PAV, urinária, sítio
  cirúrgico superficial/profunda/órgão…). Use os critérios da Nota Técnica da Anvisa.
- **Dispositivo associado** — se havia cateter central, ventilador ou sonda nos dias
  anteriores, a infecção é "associada a dispositivo" (entra nas taxas específicas).
- **Agente** — escolha entre as culturas positivas do paciente em até 14 dias. A cultura
  escolhida passa a ser classificada como "IRAS" automaticamente. Se não houver cultura, marque
  "sem cultura positiva válida".
- **Critério** — o que fundamentou a decisão.
- Se a topografia for **sítio cirúrgico**, aparece a lista de cirurgias do paciente para você
  ligar a infecção à cirurgia certa; a data da infecção passa a ser a da cirurgia (padrão da
  CCIH), e a data em que foi vista fica guardada como "detecção".

Então **Confirmar** ou **Descartar**. Os dois ficam registrados com seu nome e a data. Se
você tentar confirmar uma suspeita que você mesmo abriu, o aplicativo avisa — não proíbe, mas
o ideal é que sejam duas pessoas.

**Exemplo inventado.** Paciente de 67 anos, CTI, intubado desde o dia 3. No dia 8 a evolução
fala em "secreção traqueal purulenta, piora do padrão respiratório", o raio-X mostra infiltrado
novo e a cultura de secreção traqueal cresce *Klebsiella*. Topografia: pneumonia associada à
ventilação. Dispositivo: ventilação mecânica. Agente: a cultura do dia 8. Confirmar.

**Outro exemplo.** Mesmo setor, hemocultura positiva para estafilococo coagulase-negativo em
uma amostra só, paciente sem febre, sem cateter central. É contaminante de pele, não
infecção. Descartar — e a cultura volta para a classificação correta.

### Duplicatas

O mesmo episódio costuma ser detectado por mais de um caminho (a cultura, a visita, o
telefonema). O aplicativo reconhece "mesmo paciente, mesmo sítio, datas a até 14 dias" e, em
vez de abrir um caso novo, completa o existente. Nomes diferentes do mesmo sítio (ISC
superficial e profunda; traqueobronquite, pneumonia e PAV) contam como um episódio só, e fica a
forma mais grave. Se mesmo assim aparecer um grupo de duplicatas, o botão **Fundir
duplicatas** no topo da aba resolve.

## Parte 5 — Digitar no Tasy

Confirmada, a infecção vai para a sub-aba **A digitar no Tasy**. O registro oficial é o do
prontuário eletrônico, então alguém precisa digitá-la lá — como já se faz hoje. O aplicativo
não exige mais nada de você depois disso:

1. Digite a infecção no Tasy (ficha de infecção hospitalar).
2. **O aplicativo marca o caso como "digitado" sozinho** quando a CCIH importa o relatório
   **1186** do Tasy ("Registro de Infecção Hospitalar"), na rotina semanal da aba Importar. Ele
   reconhece a infecção pelo paciente e pela data, guarda o número da ficha do Tasy no caso e
   tira o caso da fila. Reimportar o mesmo relatório não repete nada.
3. Se não quiser esperar a importação da semana — por exemplo, para a infecção já contar no
   relatório de hoje — clique **"Já digitei"** na linha do caso (ou marque várias e use
   **"Marcar selecionadas como digitadas"**). É um atalho, não uma obrigação: o resultado é o
   mesmo que o 1186 faria.
4. Se preferir digitar a partir do papel, **Imprimir fichas** gera 2 fichas por página com tudo
   que a ficha do Tasy pede (o arquivo fica guardado na pasta `fichas/`). Também opcional.

O mesmo relatório 1186 faz a conferência no sentido inverso: o que foi digitado no Tasy **sem
passar pelo aplicativo** aparece aqui como suspeita, com o número da ficha no critério — aí
basta pôr a topografia e confirmar, ou descartar se foi digitação indevida (e o aplicativo
nunca mais a traz de volta).

**Regra que vale para os relatórios:** desde 01/07/2026, só a infecção **digitada** conta
nas taxas. Confirmada mas ainda não digitada fica na fila, e não conta. É o que mantém o
aplicativo e o Tasy dizendo a mesma coisa.

## Parte 6 — Indicadores

A sub-aba Indicadores mostra, para o período e os setores escolhidos: IRAS por 1.000
pacientes-dia, casos por topografia e por setor, a proporção de infecções presentes na admissão,
os germes isolados nas IRAS e a série mensal. É o mesmo cálculo que vai para a Reunião da CCIH e
para a notificação à Anvisa — só muda o recorte.

## Parte 7 — Erros comuns e como evitar

- **Confirmar pela cultura, sem o quadro clínico.** Cultura positiva não é infecção. Leia as
  evoluções do cartão.
- **Esquecer o dispositivo.** Sem marcar "associada a dispositivo", a PAV não entra na taxa de
  PAV por 1.000 dias de ventilação.
- **Deixar a fila de digitação crescer.** Digite no Tasy no mesmo dia da confirmação; a fila
  esvazia sozinha com o 1186 da semana (ou na hora, com "Já digitei").
- **Descartar uma infecção que o Tasy tem.** Se você descartou e ela está digitada lá, o
  relatório 1186 vai mostrá-la como "registrada no Tasy sem par no aplicativo". Decida de novo —
  e, se foi erro de digitação, corrija no Tasy.
- **Confirmar a própria suspeita.** Peça a um colega.

## Parte 8 — Em uma frase

*Toda infecção nasce como suspeita; uma segunda pessoa confirma com critério; a confirmada é
digitada no Tasy e o aplicativo a reconhece como digitada pelo relatório do próprio Tasy; só
então ela conta. O aplicativo cuida para que nada se perca nem se repita.*
