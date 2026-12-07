# Aba Antibióticos — avaliar o uso, curso por curso

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Antibióticos**.
Leia antes o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

Cada dia de antibiótico desnecessário cobra um preço duas vezes. Do paciente: efeitos
colaterais, diarreia por *Clostridioides difficile*, lesão nos rins. E do hospital: as
bactérias que sobrevivem ao antibiótico são justamente as resistentes, e são elas que depois
passam de um paciente para outro. Boa parte das bactérias multirresistentes que a CCIH
persegue nasceu do uso excessivo de antibióticos.

Por isso a CCIH acompanha o uso de antimicrobianos — o que se chama **gestão de
antimicrobianos** (em inglês, *stewardship*). A pergunta para cada tratamento é simples: **o
antibiótico certo, na dose certa, pelo tempo certo?** Quando a resposta é não, a CCIH
recomenda trocar, ajustar, reduzir o espectro (**descalonar**) ou suspender.

A aba Antibióticos organiza esse trabalho: mostra quem está tomando o quê, alerta o que parece
errado e guarda cada avaliação com nome e data.

## Parte 2 — De onde vêm os dados e o que é um "curso"

Dois relatórios do Tasy alimentam a aba (veja o documento da aba Importar):

- **2362 — Análise de antibióticos**: as prescrições iniciadas, com o **fim previsto**.
- **2365 — Prescrições diárias de antimicrobianos**: o que o paciente recebe **hoje**, com
  dose. É ele que mostra quando um tratamento **parou** de verdade.

O hospital renova a prescrição a cada 1 a 3 dias, então um mesmo tratamento aparece como várias
linhas. O aplicativo junta as linhas seguidas do mesmo paciente com o mesmo antibiótico num
**curso de tratamento**. **A unidade de trabalho é o curso**, não a prescrição: você avalia uma
vez, e a avaliação vale para o curso inteiro.

Uma regra importante, decidida em outubro de 2026: o fim previsto do 2362 não basta. Um
antibiótico que simplesmente deixou de ser prescrito "continuaria correndo" até a data prevista
e se emendaria com um esquema novo dias depois. Por isso o aplicativo considera que o curso
terminou **na véspera do primeiro dia em que o paciente aparece no relatório diário sem aquele
antibiótico**. Se o relatório diário fica dias sem ser importado, a aba mostra no topo o aviso
**"Relatório diário de prescrições parado desde…"** — e os cursos podem estar emendados.

## Parte 3 — Como a aba é organizada

| Bloco | O que mostra |
|---|---|
| **Miniapp de avaliação de antimicrobianos** | o QR code do aplicativo de celular para avaliar à beira do leito |
| **Aviso do relatório diário** | aparece se o 2365 está parado há mais de 3 dias ou nunca foi importado |
| **Números** | cursos ativos hoje, pacientes em antibiótico, pendentes de avaliação, alertas e avaliações registradas |
| **Alertas de antimicrobianos** | os problemas encontrados, com ícone |
| **Fila de avaliação** | os cursos ativos que precisam de avaliação |
| **Indicadores de uso** | dias de terapia (DOT) em gráficos |
| **Página de avaliação remota (médicos)** | gera uma página protegida por senha para os médicos avaliarem de fora |

### Os alertas

- **🦠 Resistência**: o paciente tem cultura dos últimos 30 dias com germe **resistente** ao
  antibiótico que está em uso.
- **💊 Dose**: a dose diária calculada passa do **teto usual de adulto** ("conferir"). Setores
  pediátricos ficam fora deste alerta.
- **⏱ Duração**: curso com **10 dias ou mais** sem interrupção.

Clicar num alerta **abre a avaliação daquele curso na fila** (não a ficha). Se o curso não
estava na fila, ele é colocado no topo.

### A fila de avaliação

Ordenada **do curso mais recente para o mais antigo**. Colunas: paciente, antibiótico, dose
atual, início, dias (em vermelho a partir do 10º) e alertas. Três regras decidem quem entra:

- Só entram os antibióticos da lista **"Antibióticos avaliados rotineiramente"** (Configurações
  → Rotina da instituição). Os demais continuam nos indicadores, e o cartão diz quantos ficaram
  de fora.
- **A avaliação vale por 7 dias.** Se o curso continuar correndo, ele volta à fila uma semana
  depois.
- Curso **sem prontuário** (o atendimento ainda não apareceu no censo de internações) não entra,
  porque não há paciente para avaliar. O cartão avisa quantos são; importe o censo e eles
  aparecem.

As avaliações feitas na **visita à UTI** (pelo miniapp) também contam aqui.

## Parte 4 — Avaliar um curso

Clique na linha. O cartão abre embaixo, com:

1. Setor, data de início, número de dias e de renovações, e a dose diária calculada.
2. Os alertas daquele curso, se houver.
3. As **culturas positivas dos últimos 30 dias**, com a coluna **"Este ATB"** mostrando o
   resultado daquele germe para o antibiótico em uso. Clique numa cultura para abrir o
   antibiograma completo, com os R em destaque.
4. **🩺 Última evolução médica**, recolhida, com o aviso de sinais de infecção.
5. O botão **Ver ficha do paciente**. Se você for à ficha e voltar, a fila reabre **no mesmo
   curso**.
6. Quando a análise noturna estiver ligada, a sugestão da IA, que percorre o fluxograma do
   protocolo institucional e compara com a prescrição. Como na aba Culturas, é só uma
   sugestão.
7. O formulário:
   - **Avaliação**: Correto, Parcialmente correto ou Incorreto;
   - **Recomendação**: Manter, Ajustar dose, Descalonar, Modificar ou Suspender;
   - **Parecer** (texto livre, opcional).

Clique **Salvar avaliação**. O curso sai da fila. Se a mesma pessoa avaliar o mesmo curso no
mesmo dia também pela aba Pendências, a avaliação é atualizada, não duplicada.

A referência para julgar é o **protocolo de antibióticos validado pela CCIH** (o mesmo da aba
Decisão ATB). Esta tela não muda conduta clínica: ela registra a avaliação da equipe.

## Parte 5 — Indicadores de uso

O cartão **Indicadores de uso** mostra o **DOT** (*days of therapy*, dias de terapia): cada dia
de cada antibiótico em uso conta 1. Um paciente com dois antibióticos por 5 dias soma 10 DOT.
Há gráficos de DOT **por semana ou por mês** (seletor **Série**), **por antibiótico**, **por
setor** e **por classe** (quando o catálogo da farmácia está importado), além da **duração
média dos cursos encerrados**. O botão **Exportar (Excel)** gera a planilha dos cursos e dos
alertas.

A **DDD** (*dose diária definida*, a medida da Organização Mundial da Saúde que converte a
quantidade usada em "doses padrão") não aparece nesta aba: ela é calculada no slide de consumo
da aba **Reunião CCIH**, por 1.000 pacientes-dia, e depende da dose que só vem do relatório
diário de prescrições.

### A página de avaliação remota

No fim da aba, o cartão **Página de avaliação remota (médicos)** gera um arquivo com os
pacientes pendentes, **cifrado com uma senha** (mínimo de 6 caracteres), para os médicos
avaliarem fora do computador da CCIH. O botão **Gerar e publicar** grava o arquivo no Drive da
CCIH (ou na pasta de publicação escolhida), sempre com o mesmo nome, para o link não mudar. A
**senha vai por outro canal**, nunca junto com o link. O que os médicos respondem volta pela
aba Importar.

## Parte 6 — Exemplos

**Exemplo inventado.** O Painel mostra "⏱ 14 dias de ceftriaxona sem interrupção". Você clica
e a aba abre o curso: paciente da clínica médica, ceftriaxona desde o dia 1º, sem cultura
positiva nos últimos 30 dias. A última evolução fala em "pneumonia comunitária, afebril há 8
dias, recebendo alta amanhã". Avaliação **Parcialmente correto**, recomendação **Suspender**,
parecer "tempo de tratamento acima do usual para o quadro descrito".

**Outro exemplo inventado.** Alerta 🦠: "*Pseudomonas aeruginosa* resistente a cefepima
(secreção traqueal)". O curso de cefepima está no 3º dia. A coluna "Este ATB" mostra **R**.
Avaliação **Incorreto**, recomendação **Modificar**, parecer "germe resistente ao antibiótico
em uso; contato com o plantonista".

## Parte 7 — Erros comuns e como evitar

- **Avaliar com o relatório diário parado.** Se o aviso amarelo está no topo, os dias de uso
  podem estar inflados. Peça a importação do 2365 antes.
- **Esperar ver todos os antibióticos na fila.** Só entram os da rotina da instituição e os
  que têm prontuário. Os outros continuam nos indicadores.
- **Avaliar prescrição por prescrição.** A avaliação é do curso; uma basta por semana.
- **Confundir alerta com erro.** Dose acima do teto pode ser correta (paciente grande,
  infecção do sistema nervoso). Confira antes de recomendar.
- **Tratar a sugestão da IA como parecer.** Ela é um apoio; o parecer é da CCIH.

## Parte 8 — Em uma frase

*O aplicativo junta as prescrições em cursos, aponta resistência, dose alta e tempo longo, e
põe na fila os cursos que precisam de olhar; a equipe avalia cada curso pelo protocolo
validado da CCIH, e a avaliação vale por uma semana.*
