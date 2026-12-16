# Guia de anotação — critérios de infecção em trechos de evolução

Cada trecho é uma frase (ou poucas frases) de evolução, já anonimizada: `[NOME]`, `[DATA]`, `[NUM]`,
`[REG]`, `[TEL]` substituem o que identificava alguém; `[D-3]` é uma data 3 dias antes da evolução,
`[D+0]` o próprio dia.

Para cada pergunta de `perguntas.json`, responda **sim** ou **nao**.

## O que é "sim"

O trecho **afirma** o achado como **presente no momento da evolução** (ou nas últimas 24 h).

## O que é "nao"

- o achado é **negado**: "afebril", "nega disúria", "sem secreção", "FO limpa e seca";
- é **passado**: "teve febre há uma semana", "febre em [D-6]", "ex-TQT", "retirada SVD";
- é **hipotético, condicional ou plano**: "se febre, colher culturas", "avaliar necessidade de CVC";
- é **risco, orientação ou rótulo de formulário**: "risco de infecção", "orientado sobre sinais de…";
- o trecho **não fala** do assunto (a grande maioria dos casos);
- há dúvida real que o trecho não resolve — na dúvida, **nao**, e marque `duvida: true`.

## Valores numéricos valem como afirmação

Muitos trechos trazem só o número, sem a palavra. O número decide:

| Pergunta | É "sim" quando o trecho traz | É "nao" |
|---|---|---|
| febre | Tax/T/temp de 38,0 °C ou mais | 37,9 ou menos; "subfebril"; "afebril" |
| hipotensao | PA sistólica abaixo de 90, ou PAM abaixo de 65, ou droga vasoativa em uso (noradrenalina, vasopressina, "c/ DVA") | "sem DVA", PA 100x60, "hipotensão postural?" como hipótese |
| taquicardia | FC acima de 100 bpm (adulto) ou "taquicárdico" | FC 100 ou menos; "normocárdico" |
| dispneia | FR acima de 22 ou "taquipneico", além de dispneia/tosse/tiragem | FR 22 ou menos em trecho sem queixa; FR programada do ventilador |
| troca_gasosa | saturação abaixo de 92% ou aumento de O₂/FiO₂/PEEP descrito | saturação 92% ou mais sem menção de piora |
| leuco | leucócitos acima de 12.000 ou abaixo de 4.000 (aceite "12,3" ou "12.3 mil" como 12.300) | entre 4.000 e 12.000; "sem leucocitose" |

Os limites são de adulto. Se o trecho mostra que é criança ou recém-nascido e o valor é limítrofe,
responda pelo limite de adulto e marque `duvida: true`.

Vários valores no mesmo trecho (curva do dia): vale o mais recente ou, se não der para saber, o pior.

## Trechos sobre outra pessoa

"Pai faleceu de pneumonia", "filha com febre em casa", história familiar: tudo **nao**. Só conta
o que é do paciente.

## Regras por pergunta que costumam gerar erro

- **secrecao_resp**: secreção clara/hialina em pequena quantidade é nao; purulenta, espessa amarelada/esverdeada, ou "aumento da secreção/aspirações" é sim.
- **troca_gasosa**: precisa de PIORA (dessaturou, aumentou O₂/FiO₂/PEEP); "em AA, sat 96%" e "mantém CN 2 L" são nao.
- **vm / svd / cvc**: sim só se o dispositivo está em uso agora; "retirado", "sacou", "previsto" são nao.
- **ferida_purulenta** × **secrecao_resp**: purulenta de ferida/dreno não é respiratória, e vice-versa.
- **dx_infeccao**: diagnóstico ou suspeita de infecção ativa escrita pelo profissional; antecedente ("ITU de repetição"), profilaxia e "sem sinais de infecção" são nao.
- **atb_novo**: iniciar, trocar ou escalonar agora; "em uso de", "D5 de" e "mantém" são nao.
- **outra_causa**: só quando uma causa não infecciosa é NOMEADA para os sinais.

## Formato da resposta (uma linha por trecho)

`{"id": "F…", "sim": ["febre", "taquicardia"], "duvida": false}`

`sim` lista só as perguntas com resposta sim (lista vazia quando nenhuma); todas as outras são nao.
