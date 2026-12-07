# Aba Pendências — tudo que está aberto, paciente por paciente

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Pendências**. Leia
antes o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

As decisões da CCIH chegam em filas separadas: culturas a revisar (aba Culturas), cursos de
antibiótico a avaliar (aba Antibióticos), suspeitas de infecção a confirmar (aba Infecções) e
isolamentos a decidir (aba Isolamentos). Cada fila funciona bem sozinha, mas o paciente não é
dividido em filas. A mesma pessoa pode ter uma hemocultura positiva, um meropenem correndo há 9
dias e uma bactéria multirresistente sem precaução — e quem trabalha fila por fila abre a
mesma ficha três vezes, lê as mesmas evoluções três vezes e pode decidir uma coisa na cultura
e outra no antibiótico sem perceber a contradição.

A aba Pendências inverte a lógica: em vez de "todas as culturas, depois todos os
antibióticos", ela mostra **"este paciente, com tudo que está aberto para ele"**. Com o
contexto montado uma vez só, a decisão é mais rápida e mais coerente. É a **porta de entrada
única** do trabalho; a aba Infecções é a porta de saída.

## Parte 2 — Uma tela em teste

A aba está em **fase de teste** (aparece assim no aviso amarelo do topo). A CCIH decidiu
introduzi-la sem retirar as abas antigas, em etapas:

- **Culturas e antibióticos já podem ser decididos aqui.** O formulário é o mesmo das abas
  Culturas e Antibióticos e grava exatamente o mesmo registro — tanto faz decidir aqui ou lá.
- **Suspeita de IRAS e isolamento ainda são decididos nas abas de origem.** O bloco mostra a
  pendência e tem um botão que leva até a aba certa.
- **As abas antigas continuam funcionando.** Ninguém é obrigado a mudar de tela.

Uma regra protege contra registros em dobro: **"uma pendência, um registro"**. A classificação
de uma cultura é um campo da própria cultura, então classificá-la duas vezes só atualiza. E se
a mesma pessoa avaliar o mesmo curso de antibiótico no mesmo dia pelos dois caminhos, a segunda
avaliação substitui a primeira em vez de duplicar.

## Parte 3 — Como a tela é organizada

**No topo**, cinco números: pacientes com pendência, culturas a revisar, cursos de ATB a
avaliar, suspeitas de IRAS a confirmar e isolamentos a decidir.

**Logo abaixo, os filtros**: **Setor** (todos, "só UTI/CTI" ou um setor), **Mostrar** (todas
as pendências, ou só quem tem cultura, antibiótico, suspeita de IRAS ou isolamento) e
**Buscar** (nome ou prontuário).

**Depois, a tela se divide em duas colunas:**

| Coluna | O que mostra |
|---|---|
| **Esquerda — a lista** | um paciente por linha, do mais prioritário para o menos: nome, 🛏 se está em UTI, 🦠 se tem multirresistente, prontuário, setor, leito, dia de internação (D5, D12…), "já teve alta" quando for o caso, as pendências resumidas e há quantos dias espera a mais antiga |
| **Direita — o paciente escolhido** | o contexto comum e um bloco para cada pendência |

### Como a lista é ordenada

O aplicativo dá pontos a cada paciente: estar em **UTI** pesa mais, ter **bactéria
multirresistente** pesa logo depois, ter **suspeita de IRAS** soma, cada pendência a mais soma
um pouco e cada dia de espera da pendência mais antiga também (até um limite). Quem ainda está
**internado vem antes** de quem já teve alta — o paciente internado é quem ainda pode se
beneficiar da decisão.

### O lado direito

No alto: nome, prontuário(s), setor, leito, data de internação com o dia (D), e se há
precaução de isolamento ativa. O botão **Ver ficha do paciente** abre a ficha completa.

**Contexto** (o que vale para todas as decisões):

- tabela dos **antibióticos em curso**, com dose, início, dia de uso (em vermelho a partir do
  10º dia) e se aquele curso está na fila de avaliação;
- **culturas positivas dos últimos 30 dias**; clique numa linha para abrir o antibiograma, com
  os resultados R (resistente) em vermelho, I (intermediário) em amarelo e S (sensível) em
  verde;
- **🩺 Última evolução médica**, recolhida, com o aviso de sinais sugestivos de infecção
  quando o texto fala nisso.

**Pendências** (um bloco por item):

- **🧫 Cultura a revisar** — data, setor, quantas amostras repetidas, antibiograma, a
  **sugestão da análise noturna** quando houver (ver o documento da aba Culturas) e o
  formulário de classificação. Link "abrir na aba Culturas →".
- **💊 Antibiótico a avaliar** — início, dose, setor, o aviso "🦠 germe recente resistente a
  este antibiótico" quando for o caso, e o formulário de avaliação. Link "abrir na aba
  Antibióticos →".
- **⚠ Suspeita de IRAS a confirmar** — setor, dispositivo, germe e observações, com o botão
  **Confirmar na aba Infecções →**.
- **🚪 Isolamento a decidir** — data da coleta e a precaução sugerida, com o botão **Decidir na
  aba Isolamentos →**.

## Parte 4 — Passo a passo

1. Abra a aba. O primeiro paciente da lista já aparece aberto à direita.
2. Leia o **contexto** de cima para baixo: o que ele está tomando, o que cresceu nas
   culturas, o que o médico escreveu por último.
3. Em cada bloco de **cultura**, escolha a classificação (Presente na admissão, IRAS,
   Colonização, Contaminação…). Se for IRAS, aparecem topografia e dispositivo, e o campo de
   observação passa a ser o recado para quem vai confirmar.
4. Em cada bloco de **antibiótico**, escolha a **Avaliação** (Correto, Parcialmente correto,
   Incorreto) e a **Recomendação** (Manter, Ajustar dose, Descalonar, Modificar, Suspender), com
   parecer se quiser.
5. Todos os formulários começam em **"— sem decisão —"**. O que você deixar assim **não é
   gravado** e continua na fila. Isso permite decidir só o que está claro hoje.
6. Clique **Salvar e próximo paciente** (grava e abre o seguinte da lista) ou **Salvar e ficar
   neste paciente** (grava e continua ali).
7. Para suspeita de IRAS e isolamento, use o botão do bloco e decida na aba de origem.

## Parte 5 — Exemplo

**Exemplo inventado.** Primeiro da lista: paciente do CTI, 🛏 🦠, D14, com três pendências (cultura, antibiótico e isolamento).
O contexto mostra meropenem no 11º dia de uso; nas culturas, uma *Klebsiella pneumoniae*
KPC em hemocultura de dois dias atrás, resistente a meropenem. A última evolução
fala em "febre persistente, CVC em subclávia há 12 dias".

- Bloco da hemocultura: você classifica como **IRAS**, topografia "IPCS com confirmação
  laboratorial", dispositivo **CVC**, e escreve "febre desde D10, CVC há 12 dias" no campo de
  observação.
- Bloco do meropenem: **Parcialmente correto**, recomendação **Modificar**, parecer "germe
  resistente ao antibiótico em uso; discutir o esquema com a equipe assistente".
- Bloco de isolamento: clica **Decidir na aba Isolamentos →** depois de salvar.

Clica **Salvar e próximo paciente**. A hemocultura sai da fila e vira uma suspeita de IRAS
aguardando a segunda assinatura na aba Infecções.

## Parte 6 — Erros comuns e como evitar

- **Salvar sem marcar nada.** O aplicativo avisa "Nenhuma decisão marcada". Escolha a
  classificação ou a avaliação em pelo menos um bloco.
- **Achar que o bloco em branco foi resolvido.** "— sem decisão —" significa que a pendência
  continua aberta; ela volta amanhã.
- **Confirmar a IRAS aqui mesmo.** Classificar a cultura como IRAS só **abre** a suspeita. A
  confirmação é a segunda assinatura, feita por outra pessoa, na aba Infecções.
- **Esquecer o isolamento.** O bloco de isolamento não grava nada nesta tela: siga o botão.
- **Decidir pelo nome errado.** A lista agrupa pela identidade da pessoa (dois prontuários da
  mesma pessoa viram um paciente só). Se aparecerem dois números estranhos, confira na ficha
  e, se necessário, peça a unificação na aba Pacientes.

## Parte 7 — Em uma frase

*A aba Pendências junta tudo que está aberto para cada paciente, do mais urgente para o menos,
monta o contexto uma vez só e deixa decidir culturas e antibióticos ali mesmo — gravando o
mesmo registro das abas de origem, sem duplicar.*
