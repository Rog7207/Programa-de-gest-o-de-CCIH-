# Aba Configurações — as regras da casa e as ferramentas de manutenção

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Configurações**.
Leia antes o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

Cada CCIH trabalha de um jeito. Uma avalia todos os antibióticos; outra, só os de largo
espectro. Uma isola todo germe resistente; outra, só alguns. Uma conta a observação da
emergência como internação; outra, não. O aplicativo vem "de fábrica" fazendo o máximo, e a
aba **Configurações** é onde a CCIH diz **como é a rotina deste hospital** — e o resto do
aplicativo passa a respeitar.

É também onde ficam as **ferramentas de manutenção do banco**: guardar anos antigos, corrigir
de uma vez um erro que veio dos relatórios, configurar a análise noturna por IA.

Quase tudo aqui é decidido **uma vez** pela coordenação da CCIH. Quem está chegando usa só o
primeiro cartão, mas precisa saber o que existe para entender o comportamento do aplicativo.

## Parte 2 — Como a tela é organizada

A aba é uma sequência de **cartões**, um embaixo do outro:

| Cartão | Para que serve | Quem mexe |
|---|---|---|
| **Usuário** | seu nome, que assina tudo | você |
| **Equipe e funções** | quem é da CCIH e o que faz | coordenação |
| **Grupos de setores** | juntar setores ("UTIs") para os relatórios | coordenação |
| **Rotina da instituição** | as regras da casa (detalhadas abaixo) | coordenação |
| **Perfis de importação** | os layouts de relatório já memorizados | só consulta |
| **Auditoria de vocabulário**, **Vocabulários**, **Sinônimos** | manter as palavras do banco limpas | quem cuida do vocabulário |
| **Arquivo morto** e os **cartões de reparo** | manutenção do banco | coordenação, com todos fora do aplicativo |
| **🤖 Análise noturna por IA** | envio cifrado das pendências para análise | coordenação |
| **Planilha do Google** e **Miniapps no Drive** | ligação com os aplicativos de celular e tablet | coordenação |

## Parte 3 — Usuário, equipe e grupos

**Usuário.** Seu nome **assina** tudo que você importa, classifica, confirma ou corrige. Fica
guardado no navegador daquele computador; normalmente é escolhido na tela de entrada.

**Equipe e funções.** Cada profissional com as funções que exerce (entrada dos relatórios,
detecção e validação de IRAS, pós-alta, antibióticos, visita à UTI…) e, para cada uma, **"a cada
N dias"** — o prazo da fila. Os nomes viram os botões da tela de entrada (o mesmo nome escrito de
dois jeitos não conta mais como duas pessoas) e os prazos alimentam o cartão **Rotina da
equipe** do Painel.

**Grupos de setores.** Junta setores sob um nome ("UTIs", "Clínicas cirúrgicas") para os
relatórios saírem por grupo, além de por setor ou hospital inteiro.

## Parte 4 — Rotina da instituição

Este cartão reúne as regras que mudam números e filas.

- **Conciliação de IRAS com o Tasy.** Uma data de início. A partir dela, só a infecção
  **digitada** no Tasy (reconhecida pelo relatório 1186) conta nos relatórios; antes dela vale
  a confirmada. No HNSC a data é 01/07/2026. Não se mexe nela sem decisão da CCIH.
- **Observação da emergência.** O interruptor **"Vigiar a observação da emergência (contar nos
  denominadores)"** vem **desligado**. Desligado, o leito de observação da Emergência/Pronto
  Atendimento **não** é tratado como internação — igual ao Tasy e à Anvisa — e não soma
  pacientes-dia nem dias de antibiótico. Ligado, quem espera vaga por dias na observação passa a
  contar. A **Sala Vermelha** é diferente: paciente crítico, já com tubo e cateter, esperando CTI
  — ela **conta sempre**, como setor próprio, com o interruptor ligado ou não.
- **Quatro listas com "usar lista personalizada".** Desligado = tudo entra, como de fábrica.
  Ligado = só o que estiver marcado:
  - **Antibióticos avaliados rotineiramente** — quais entram na fila de avaliação;
  - **Multirresistentes isolados rotineiramente** — quais mecanismos geram alerta de MDR e
    pendência de isolamento;
  - **Germes que só viram surto com resistência** — germes muito comuns (padrão: *E. coli*) só
    geram suspeita de surto quando têm marcador de resistência;
  - **Cirurgias com vigilância pós-alta** — quais tipos já entram marcados na triagem do Pós-alta.

  Cada lista tem seu botão **Salvar rotina**.

## Parte 5 — Vocabulário: falar a mesma língua

Os relatórios chegam com grafias diferentes para a mesma coisa: "Linezolida" e "Linezolide",
"E. coli" e "Escherichia coli". Se o banco aceitar as duas, o mesmo germe conta duas vezes.

- **Auditoria de vocabulário.** O botão **🔍 Auditar agora** procura pares quase iguais nos
  vocabulários e nos dados. Para cada par: **Unificar** (corrige todos os registros e memoriza o
  sinônimo) ou **São coisas diferentes** (o par não volta). Nada muda sem o seu clique.
- **Desfazer.** Depois de uma unificação aparece **↩ Desfazer última unificação**, que restaura
  o banco de antes. Vale só para a última.
- **Vocabulários.** A lista de cada vocabulário (setores, germes, materiais, antibióticos…), com
  unificações sugeridas e a opção de unificar manualmente.
- **Sinônimos.** A lista do que já foi memorizado ("de → para"). As próximas importações já
  chegam corrigidas.

## Parte 6 — Arquivo morto e cartões de reparo

Todos estes cartões funcionam do mesmo jeito, e isso é uma proteção:

1. **Simular** — o aplicativo lê o banco e diz o que **faria** ("Faria: …"), com exemplos.
   Nada é gravado.
2. **Aplicar agora (com backup)** — pede que você confirme que **mais ninguém está com o
   aplicativo aberto**, faz uma cópia de segurança na pasta `backups/` e só então grava.

Os cartões:

- **Arquivo morto (anos antigos).** Leva culturas, internações e cadastros de antes do ano
  passado para a pasta `arquivo/`. Continuam aparecendo na ficha, no perfil, no relatório
  microbiológico e na busca, mas não podem ser editados. Nunca saem: cultura pendente ou
  ligada a IRAS, surto ou isolamento; internação sem alta; cadastro em uso. **Uma vez por ano, em
  março**, depois do relatório anual.
- **🧹 Internações: altas e datas pelas passagens.** Quando falta a alta, o aplicativo a deduz
  pelas passagens entre setores (saída da última unidade há 2 dias ou mais; ausência do censo).
  Isso já roda a cada importação; o cartão aplica no banco inteiro. A alta que veio do Tasy com
  desfecho não é adiada, e óbito não muda.
- **🪪 Prontuário × código de pessoa (2536).** A coluna "Prontuário" do 2536 é, na verdade,
  outro número do Tasy. O reparo religa cada registro ao prontuário verdadeiro pelo censo e funde
  internações duplicadas; o que ainda não tem censo fica pendente para uma próxima rodada.
- **🏥 Pacientes de outro estabelecimento.** Alguns relatórios trazem também os outros hospitais
  do mesmo Tasy. O cartão retira esses registros; as importações novas já os deixam de fora.

## Parte 7 — Análise noturna por IA

A ideia: deixar um computador com inteligência artificial **fazer de madrugada o trabalho
pesado de leitura** — passar pelos fluxogramas da Anvisa e do protocolo as suspeitas de IRAS,
os cursos de antibiótico da fila e as culturas positivas pendentes — para que de manhã a equipe
encontre uma **sugestão** pronta. **A IA não decide nada.** A sugestão aparece nos cartões
das abas Infecções, Antibióticos e Culturas, e quem decide continua sendo a equipe.

Como isso é feito **sem identificar ninguém**, em termos simples:

- **Sai sem identificação.** Cada caso vai com um **código sem significado**. Não vai nome,
  prontuário, atendimento, CPF, telefone, assinaturas nem datas: os fatos viram "dia 3", "dia 5"
  da internação, e a idade vira só uma faixa (adulto, criança, idoso, gestante). Das evoluções,
  esses dados são apagados antes do envio.
- **Conferência antes de sair.** Se o aplicativo encontrar algo que pareça identificação no
  pacote, ele **recusa o envio**.
- **Vai trancado.** O pacote é **cifrado** — embaralhado com uma chave que fica só na pasta de
  dados da CCIH e no computador que faz a análise. No caminho (uma pasta do Drive da CCIH), só
  existe o pacote trancado; a chave nunca vai junto.
- **A "lista de quem é quem" não sai.** Só o aplicativo, dentro do hospital, sabe qual código é
  qual paciente; é ele que liga a resposta (também cifrada) de volta ao caso.
- **Nada fica lá fora.** O computador da análise abre o pacote na memória, responde e não guarda.

No cartão, a coordenação configura a ligação, define a **senha do lote** (uma frase que vira a
chave; a mesma frase é colocada no computador da análise) e usa **📤 Enviar pendências para
análise** ao fim do dia. As respostas são **buscadas sozinhas** — 20 segundos depois de abrir o
aplicativo e a cada 30 minutos —, e uma faixa no alto da tela avisa quando chegou algo.

O cartão tem ainda **📦 Enviar banco para o consultório**, que é outra coisa: manda o banco
inteiro, cifrado, para o servidor de teste. Não faz parte da rotina — só a coordenação usa.

Mesmo cifrado e sem nomes, é dado clínico saindo do hospital: só se usa com o de acordo da
direção e da TI.

## Parte 8 — Exemplos inventados

**Exemplo 1 — vocabulário.** A auditoria mostra "Piperacilina+tazobactam (3 usos) →
Piperacilina-tazobactam (812 usos)". Mesma droga: **Unificar**. Logo abaixo, "Cefalexina →
Cefalotina": drogas diferentes, **São coisas diferentes**.

**Exemplo 2 — observação da emergência.** A CCIH quer saber quantas infecções acontecem em
pacientes que ficam dias na observação esperando leito. A coordenação liga o interruptor. A
partir daí, esses leitos entram nos pacientes-dia e no consumo de antibióticos, e os
indicadores mudam — por isso não se liga e desliga à toa.

## Parte 9 — Erros comuns e como evitar

- **Usar o nome de outra pessoa.** Tudo que você fizer sai assinado por ela.
- **Unificar no impulso.** Cefalexina e cefalotina, *Enterobacter* e *Enterococcus* parecem
  iguais e não são. Na dúvida, pergunte.
- **Aplicar um reparo com colegas no aplicativo.** Peça que todos fechem antes. Sempre
  **Simular** primeiro e ler o "Faria".
- **Mexer na rotina sem decisão da CCIH.** Interruptores e listas mudam filas e taxas.
- **Achar que a IA confirmou.** Sugestão da análise noturna é só sugestão; a dupla
  assinatura continua.
- **Espalhar a chave ou a senha do lote.** Nunca no Drive, em e-mail ou em mensagem.

## Parte 10 — Em uma frase

*Configurações é onde a CCIH diz ao aplicativo como é a rotina deste hospital, mantém o
vocabulário e o banco em ordem — sempre simulando antes e com cópia de segurança — e liga a
análise noturna, que sai do hospital sem identificação e trancada.*
