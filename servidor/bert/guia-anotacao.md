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

## Regras por pergunta que costumam gerar erro

- **febre**: vale temperatura ≥ 38 °C escrita no trecho ("Tax 38,4") mesmo sem a palavra febre; "subfebril" e 37,x são nao.
- **secrecao_resp**: secreção clara/hialina em pequena quantidade é nao; purulenta, espessa amarelada/esverdeada, ou "aumento da secreção/aspirações" é sim.
- **troca_gasosa**: precisa de PIORA (dessaturou, aumentou O₂/FiO₂/PEEP); "em AA, sat 96%" e "mantém CN 2 L" são nao.
- **vm / svd / cvc**: sim só se o dispositivo está em uso agora; "retirado", "sacou", "previsto" são nao.
- **ferida_purulenta** × **secrecao_resp**: purulenta de ferida/dreno não é respiratória, e vice-versa.
- **dx_infeccao**: diagnóstico ou suspeita de infecção ativa escrita pelo profissional; antecedente ("ITU de repetição"), profilaxia e "sem sinais de infecção" são nao.
- **atb_novo**: iniciar, trocar ou escalonar agora; "em uso de", "D5 de" e "mantém" são nao.
- **outra_causa**: só quando uma causa não infecciosa é NOMEADA para os sinais.

## Formato da resposta (uma linha por trecho)

`{"id": "F…", "respostas": {"febre": "nao", "calafrio": "nao", …todas as perguntas…}, "duvida": false}`
