# Servidor de teste — banco estruturado (fase 2)

**Teste isolado.** Vive só no ramo `teste/servidor-banco` e na pasta `servidor/`. Não altera o
aplicativo (`index.html`, `js/`), não entra no `main` nem no pacote da CCIH, e **nunca grava na
pasta de dados**: o importador copia os Excel para `servidor/dados/copia-<carimbo>/` e monta o
SQLite a partir da cópia. `servidor/dados/` e `servidor/.venv/` ficam fora do git (dados de
pacientes).

## Como rodar

```bash
cd servidor
~/.local/python312/bin/python3 -m venv .venv && .venv/bin/pip install -r requirements.txt   # 1ª vez
node exportar_esquemas.js                                   # esquemas do app → esquemas.json
.venv/bin/python importar.py --pasta "/caminho/Dados CCIH HNSC"   # cópia + SQLite (~10 s)
.venv/bin/uvicorn app:app --host 127.0.0.1 --port 8090       # servidor (só nesta máquina)
.venv/bin/python medir.py                                    # Excel × servidor
```

## O que existe

| Arquivo | Papel |
|---|---|
| `exportar_esquemas.js` | lê `js/esquemas.js` do app — o servidor usa as MESMAS tabelas e colunas |
| `importar.py` | copia os `.xlsx` (e `arquivo/`) e monta `dados/ccih.sqlite`: uma tabela por banco + aba, colunas texto, índices em Prontuario, Atendimento, ID_* e Data*; arquivo morto com `_arquivo` |
| `app.py` | API (FastAPI): ler banco inteiro (mesmo formato do `lerBanco`), consulta filtrada por paciente/atendimento/período, ficha completa do paciente, alteração de UMA linha |
| `medir.py` | compara os tempos com a leitura do Excel como o app faz hoje |

## Primeira medição (02/12/2026, cópia do banco local)

| Operação | Excel (hoje) | Servidor |
|---|---|---|
| Ler pacientes inteiro | 5,3 s | 0,54 s |
| Ler culturas inteiro | 2,8 s | 0,34 s |
| Ler antibióticos inteiro | 3,2 s | 0,31 s |
| Ler denominadores inteiro | 4,2 s | 0,42 s |
| Ficha de 1 paciente (tudo, com arquivo morto) | 13,7 s | 4 ms |
| Culturas de um mês | 2,8 s | 19 ms |
| Alterar 1 linha | regrava o arquivo (segundos, com trava) | 3 ms, transação |

Importação completa (17 bancos, 55 tabelas, 196 MB): 9 s.

## Próximos passos (a decidir)

1. Uma cópia de teste do aplicativo com a camada de dados (`lerBanco`/`gravarBanco`/`comTrava`)
   apontando para este servidor — o original continua com os Excel.
2. Gravação por linha nas telas que mais travam (avaliação de cultura, pós-alta, antibióticos).
3. Rodar num computador da CCIH; acesso pela rede interna (hoje só 127.0.0.1), com usuário.
4. Exportação de volta para Excel (backup legível e plano B).
