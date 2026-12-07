# Aba UTI — a visita leito a leito

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **UTI**. Leia antes
o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

A UTI tem poucos leitos, mas concentra boa parte das IRAS do hospital. O motivo está nos
"atalhos" do documento geral: quase todo paciente de UTI tem pelo menos um **dispositivo
invasivo** — cateter venoso central (CVC), ventilação mecânica (VM, o tubo na traqueia ligado
ao respirador) ou sonda vesical de demora (SVD). Cada dia a mais com o dispositivo é um dia a
mais de risco de infecção de corrente sanguínea, pneumonia ou infecção urinária.

A medida mais simples e mais eficaz é fazer, todo dia, a pergunta: **"ainda precisa?"**. A
visita da CCIH à UTI existe para isso: passar leito a leito, conferir cada dispositivo e sua
indicação, sugerir a retirada do que já não é necessário, avaliar os antibióticos e perceber
cedo uma suspeita de infecção. A aba UTI prepara essa visita, leva a lista para o celular e
depois mostra se o que foi sugerido aconteceu.

## Parte 2 — Quais setores entram

Entram todas as **UTIs e CTIs** do hospital e, desde **07/12/2026**, a **Sala Vermelha da
Emergência** — o lugar onde o paciente crítico espera vaga no CTI, muitas vezes já intubado e
com cateter central. Ela entra na visita leito a leito, no checklist de dispositivos e no
miniapp, como as UTIs.

Atenção a dois detalhes:

- A Sala Vermelha **não se mistura ao CTI nos indicadores**. As taxas "UTI adulto (CTI)" da
  Reunião e da notificação à Anvisa continuam contando só o CTI, porque são equipes e
  denominadores diferentes.
- A lista mostra apenas os **leitos 1 a 30**. Às vezes o censo coloca "no CTI" um paciente
  que está fisicamente em outro leito do hospital; esses ficam de fora da visita.

## Parte 3 — Como a tela é organizada

A aba abre com o título **"UTI — visitas e dispositivos"** e tem estes cartões, de cima para
baixo:

| Cartão | O que mostra | Para que serve |
|---|---|---|
| **🛏 Leito a leito — preparação da visita** | quem está internado agora em cada leito: nome, prontuário, atendimento, dias de internação, dispositivos, antibióticos em curso, culturas pendentes, isolamento, IRAS em investigação, sinais vitais alterados em 48 h e a última evolução médica | ler antes de subir para a visita |
| **📱 Miniapp da visita de hoje** | campos de senha e WhatsApp do médico, botões para gerar o miniapp com a lista | levar a lista para o celular, protegida |
| **📋 Resumo para levar à visita** | texto do último mês do setor: multirresistentes, isolamentos, adesão à higiene, pendências — com iniciais, nunca nome completo | mandar por WhatsApp para quem vai visitar |
| **Números do mês** | pacientes avaliados, CVC-dia, VM-dia, SVD-dia, retiradas sugeridas, antibióticos avaliados | acompanhar a visita no mês |
| **Checklists de bundle (Tasy 1116 / 2166)** | quantas avaliações de checklist de CVC, sonda e PAV foram feitas nos últimos 30 dias, por tipo e por setor | ver se a equipe está preenchendo os checklists |
| **Condutas sugeridas na visita** | cada retirada sugerida e cada antibiótico que não ficou "Manter", com a situação atual do dispositivo | fechar o ciclo: foi retirado? |
| **Últimas visitas** e **Antibióticos avaliados** | o histórico do que foi registrado no miniapp | consulta |

No "leito a leito", os sinais vitais têm dois símbolos: **📈** quando vêm das medidas do
relatório de sinais vitais do Tasy (2411) e **✎** quando foram lidos do texto das evoluções,
porque não havia medida importada. Na UTI neonatal e pediátrica só temperatura e saturação são
julgadas, porque os limites de adulto não valem para criança. Os números de "CVC-dia" e
semelhantes desta aba vêm **das visitas registradas**; o denominador oficial das taxas continua
sendo o censo de invasividade (NISS).

## Parte 4 — Passo a passo da visita

**Antes de subir:**

1. Na aba Importar, reimporte a **foto dos internados (2396)** — é ela que diz quem está em
   cada leito agora — e confira que as **evoluções (2394)** e os **sinais vitais (2411)** do
   dia já entraram.
2. Abra a aba UTI e escolha o **setor** no cartão "Leito a leito". Leia a lista. Repare nos
   selos em vermelho: isolamento, IRAS em investigação, "evolução sugere".
3. No cartão do miniapp, digite uma **senha** (mínimo de 6 caracteres) e, se quiser, o
   WhatsApp do médico que vai junto. Clique **💬 Gerar e enviar por WhatsApp**: o aplicativo
   gera o miniapp com a lista **cifrada** (embaralhada, só abre com a senha), publica e abre o
   WhatsApp com o **link**. Também existem **Só publicar** e **Baixar arquivo** (para mandar o
   arquivo a um celular Android).
4. Passe a senha **por outro canal** (de viva voz, por exemplo). O WhatsApp leva só o link,
   sem dado de paciente. A lista vale 7 dias.

**À beira do leito, no celular:**

5. Abra o link, digite a senha e toque **Abrir lista de pacientes**. Em cada leito, toque
   **avaliar**: o miniapp preenche leito e prontuário sozinho e já marca os dispositivos que o
   aplicativo conhece. Acaba o número digitado errado.
6. Faça o checklist: **cateter venoso central** (e "+ outro cateter central", se houver),
   **ventilação mecânica**, **sonda vesical de demora** e **nutrição parenteral** — cada um com
   a **indicação** e a caixa **"sugerir retirada"**.
7. Em **Avaliar antimicrobiano**, registre cada antibiótico em uso, a avaliação e a
   a avaliação (correto, parcialmente correto, incorreto) e a recomendação (manter, suspender,
   modificar, ajustar dose).
8. Se houver suspeita de infecção, marque **Suspeita de IRAS** e o **foco suspeito**. Use
   **Observações** para o que a equipe contou. Toque **Salvar paciente**.
9. No fim, **Exportar planilha do dia** e envie o arquivo para você mesmo.

**De volta à CCIH:**

10. Arraste o arquivo na **aba Importar**. As visitas viram os números da aba UTI; as
    suspeitas viram casos "em investigação" na fila **A confirmar** da aba Infecções. Durante
    24 horas o registro no celular continua editável: reexportar e reimportar substitui os
    dados, sem duplicar.
11. Nos dias seguintes, olhe **Condutas sugeridas na visita**: o aplicativo cruza com o banco
    de dispositivos e mostra "retirado em… — 2 dia(s) depois da visita" ou "ainda em uso".

## Parte 5 — Exemplo inventado

**Exemplo inventado.** Leito 12 do CTI, paciente de 71 anos, 9º dia de internação. O "leito a
leito" mostra CVC, SVD, "💊 piperacilina-tazobactam" e, em vitais, "✎ febre (05/12)". Na
visita, a equipe conta que ele já urina bem e a sonda ficou "por rotina". A enfermeira da CCIH
marca a SVD com indicação "controle de diurese" e **sugerir retirada**. Dois dias depois, o
cartão "Condutas sugeridas" mostra "✓ retirado — 1 dia(s) depois da visita". Ciclo fechado.

**Outro exemplo inventado.** Paciente na Sala Vermelha, intubado há 3 dias aguardando vaga. Na
visita, secreção traqueal mudou de aspecto e houve febre. Marca-se **Suspeita de IRAS**, foco
respiratório. Depois da importação, a suspeita aparece na aba Infecções para a segunda
assinatura — o miniapp não confirma nada sozinho.

## Parte 6 — Erros comuns e como evitar

- **Não reimportar a 2396 antes da visita.** A lista mostra quem estava no leito ontem.
- **Mandar a senha no mesmo WhatsApp do link.** A cifra perde o sentido. Senha sempre por
  outro canal.
- **Esquecer de exportar e importar o arquivo do celular.** A visita não existe para o
  aplicativo, e a sugestão de retirada não é acompanhada.
- **Confiar nos vitais sem conferir.** Os sinais com ✎ vêm do que a equipe escreveu, não do
  monitor. São lembrete para a conversa, não substituem a checagem no leito.
- **Achar que a Sala Vermelha conta na taxa do CTI.** Ela entra na visita, não nos
  indicadores do CTI.

## Parte 7 — Em uma frase

*A aba UTI prepara a visita com tudo o que o aplicativo sabe de cada leito, leva essa lista
protegida por senha para o celular, registra à beira do leito o checklist de dispositivos, os
antibióticos e as suspeitas — e depois mostra se a retirada sugerida aconteceu.*
