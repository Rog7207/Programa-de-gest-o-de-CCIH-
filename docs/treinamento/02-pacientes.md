# Aba Pacientes — encontrar a pessoa e juntar a história dela

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Pacientes** e a
**ficha do paciente**. Leia antes o documento geral ("o que são IRAS"). Exemplos são
inventados.*

---

## Parte 1 — Por que este processo importa

Toda decisão da CCIH é sobre uma pessoa: esta cultura é infecção ou colonização? Este
antibiótico faz sentido? Esta pneumonia começou no hospital? Para responder, é preciso ver a
história inteira do paciente — quando internou, por onde passou, que dispositivos usou, que
culturas teve, que antibióticos recebeu.

O problema é que essa história chega **em pedaços**. O laboratório manda a cultura, o Tasy
manda a internação, a farmácia manda a prescrição, o centro cirúrgico manda a cirurgia — e
nem sempre com o mesmo número. Se o aplicativo não souber que os pedaços são da mesma pessoa,
acontece o pior dos dois mundos: uma cultura parece "sem internação" (e vira comunitária por
engano) ou um paciente vira dois (e um surto falso aparece).

A aba Pacientes existe para duas coisas: **achar** a pessoa (e abrir a ficha dela) e
**juntar** os registros que são a mesma pessoa.

## Parte 2 — Os números de uma pessoa

Lembre do documento geral: o **prontuário** é o número da pessoa no hospital e não muda; o
**atendimento** é o número de cada internação. Além desses, existem os **registros
provisórios**, criados quando um dado chega antes de o aplicativo conhecer o prontuário:

- **Data de nascimento + iniciais** (por exemplo, "15031950-MJS"): o laboratório às vezes
  identifica o exame assim. O aplicativo guarda a cultura sob esse registro provisório até
  descobrir de quem é.
- **"AT-" + número**: registro feito com o número do atendimento no lugar do prontuário.

Desde dezembro de 2026, a regra da CCIH é que **a internação só nasce do censo** (relatórios
50023 e 391 do Tasy). Outros relatórios não criam internação nem cadastro por conta própria;
um atendimento que ainda não apareceu no censo fica "sem internação" até o censo chegar.

## Parte 3 — Como a aba é organizada

| Bloco | O que mostra | O que você faz |
|---|---|---|
| **Buscar pacientes** | busca por nome ou prontuário, setor, período (De/Até) e oito critérios combináveis | encontra a pessoa e clica para abrir a ficha |
| **Números** | total de pacientes, quantos têm registro provisório e quantas unificações estão sugeridas | lê |
| **Unificações sugeridas — mesmo nome** | pares "registro duplicado → prontuário verdadeiro", com a evidência | desmarca o que não for a mesma pessoa e clica **Unificar** |
| **Unificação manual** | escolha de um registro provisório e campo para o prontuário verdadeiro | unifica à mão, ou marca **Não é paciente internado** |
| **Registros provisórios descartados** | os que foram marcados como "não é internado" | pode **↩ Reverter** |

### A busca

Os critérios são: **Internado**, **Infecção hospitalar (IRAS)**, **Cultura positiva**,
**Antibiótico em uso hoje**, **Antibiótico no período**, **Protocolo de sepse**, **Cirurgia**
e **Isolamento**. Eles se somam (é um "E"): marcar "Internado" + setor "CTI" lista quem está no
CTI agora; marcar "Cultura positiva" + um período lista quem teve cultura positiva naquelas
datas. A busca acha também pacientes de anos antigos que já foram para o arquivo morto (só
para consulta). Aparecem até 200 resultados; clique na linha para abrir a ficha.

### As unificações sugeridas

O aplicativo sugere juntar dois registros quando tem um motivo, que aparece na coluna
**Evidência**:

- *registro provisório com o mesmo nome* — o provisório do laboratório tem o mesmo nome de
  um único paciente com prontuário;
- *número é atendimento de internação* — alguém usou o número do atendimento como se fosse
  prontuário, e o censo mostra de quem é;
- *"2 de 3 culturas dentro de internação do homônimo"* — duas pessoas com o mesmo nome, e as
  culturas de uma caem exatamente nas datas de internação da outra.

Todas as linhas vêm **marcadas**. O seu trabalho é **desmarcar** o que não for a mesma pessoa
e clicar **Unificar N selecionados**. Ao unificar, o número errado é trocado pelo prontuário
verdadeiro em todos os arquivos do banco, e os cadastros duplicados viram um só. Pode levar
alguns segundos.

O botão **não é internado** (ou **Não é paciente internado**, na unificação manual) serve
para o registro provisório de alguém que nunca esteve internado — por exemplo, um exame de
ambulatório. As culturas e cirurgias dele saem dos dados válidos, mas **nada é apagado** e dá
para reverter.

## Parte 4 — A ficha do paciente

A ficha abre ao clicar no nome do paciente em quase qualquer tela (busca, culturas,
antibióticos, pendências, alertas do Painel). Ela junta os vários números da mesma pessoa e
mostra:

1. **Cabeçalho**: o prontuário, os outros números da mesma pessoa, os atendimentos com a data
   de cada internação, sexo, nascimento, telefone; o aviso **⚑ Óbito registrado**, quando houver;
   e "Internado desde…", com setor e leito, se ainda estiver internado.
2. **Cartões com totais**: internações, dias internado, culturas positivas, multirresistentes,
   cirurgias, dispositivos, protocolos de sepse e casos de IRAS.
3. **Últimas evoluções (foto do Tasy)**: as três evoluções mais recentes, com o aviso
   "⚠ sugere infecção" quando o texto fala em febre, secreção purulenta e semelhantes.
4. **➕ Notificar suspeita de IRAS**: um formulário recolhido para abrir uma suspeita direto da
   ficha (data, topografia, setor, dispositivo, germe e observações). A suspeita entra na fila
   da aba Infecções e só vira oficial com a segunda assinatura.
5. **Linha do tempo**: todos os eventos em ordem de data (internações, culturas, antibióticos,
   cirurgias, avaliações, sepse, IRAS, isolamentos), com o filtro **Mostrar** por tipo.
6. **Detalhamento**: tabelas recolhíveis com cada tipo de registro.

### Corrigir um registro errado

Cada evento da linha do tempo tem o botão **✎ editar**. É o único lugar para corrigir um
erro (uma cultura classificada errada, um caso de IRAS com a topografia errada, uma cirurgia
com a categoria errada). Duas regras:

- **Nada é apagado.** O que estava errado vira "descartado" pelo campo de situação.
- **Toda correção fica registrada** no próprio registro: quem, quando, cada campo "de → para"
  e o motivo que você escrever.

Quando uma cultura deixa de ser IRAS, o aplicativo oferece descartar o caso ligado a ela;
quando um caso de IRAS é descartado, oferece reclassificar as culturas ligadas.

O botão **Exportar ficha (Excel)** gera uma planilha com a ficha completa. Ela contém a
identificação do paciente: é para uso interno da CCIH e não deve sair do hospital.

## Parte 5 — Exemplos

**Exemplo inventado.** A aba mostra "Unificações sugeridas (3)". Uma das linhas: paciente
"Fulana de Tal", registro duplicado "02041961-FT", prontuário verdadeiro "900123",
evidência "registro provisório com o mesmo nome". As datas batem com a internação. Você deixa
marcada. Outra linha mostra "Beltrano de Tal", mas a evidência fala só em nome igual e
você sabe que há dois pacientes homônimos: desmarca. Clica **Unificar 2 selecionados**.

**Outro exemplo inventado.** Uma enfermeira da UTI pergunta quantos pacientes do CTI estão em
antibiótico hoje e têm cultura positiva. Você marca **Internado**, **Antibiótico em uso
hoje** e **Cultura positiva**, escolhe o setor CTI e lê a lista. Clica num nome e confere na
linha do tempo de quando é a cultura.

## Parte 6 — Erros comuns e como evitar

- **Unificar no automático.** As sugestões vêm marcadas para poupar cliques, não para
  dispensar a conferência. Nome igual não prova que é a mesma pessoa; leia a evidência.
- **Descartar um provisório de paciente internado.** "Não é internado" tira as culturas dos
  dados válidos. Use só quando tiver certeza — e, se errar, use **↩ Reverter**.
- **Corrigir dados fora da ficha.** Abrir as planilhas do banco no Excel e editar à mão apaga
  o rastro e pode corromper os arquivos. Corrija pelo **✎ editar**.
- **Achar que "sem internação" é erro do aplicativo.** Muitas vezes o censo daquele dia ainda
  não foi importado; outras vezes o paciente estava em observação na emergência, que não conta
  como internação.

## Parte 7 — Em uma frase

*A aba Pacientes acha a pessoa e junta os vários números dela num só; a ficha conta a história
inteira em ordem de data, e é nela que se corrige qualquer registro, sem apagar nada e sempre
com rastro.*
