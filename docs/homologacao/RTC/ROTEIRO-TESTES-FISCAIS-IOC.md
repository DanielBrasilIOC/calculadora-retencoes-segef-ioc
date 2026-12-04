# Roteiro de testes fiscais — RTC / IBS e CBS — validação financeira do IOC

**Projeto:** Calculadora de Retenções — SEGEF/IOC  
**Finalidade:** roteiro para validação controlada pela equipe financeira/fiscal do IOC  
**Versão do roteiro:** 1.0 — 04/12/2026  
**Pré-condição:** homologação técnica automatizada #16 concluída no escopo descrito em [RELATORIO-HOMOLOGACAO-RTC-016.md](RELATORIO-HOMOLOGACAO-RTC-016.md)

> **Importante:** este roteiro não define incidência, retenção, alíquota ou tratamento contábil. A equipe responsável deve confirmar a legislação vigente, os atos regulamentares, orientações institucionais e a responsabilidade tributária aplicável a cada operação. Não utilizar resultados deste roteiro para efetuar retenção, liquidação ou pagamento sem aprovação formal.

## 1. Objetivo e limites

Verificar se a Calculadora SEGEF/IOC:
- recebe e apresenta corretamente os dados fiscais de entrada;
- seleciona o regime e o caminho de cálculo apropriados;
- encaminha ao motor oficial apenas operações compatíveis;
- apresenta resultados, status, avisos e memória de cálculo de forma rastreável;
- não confunde tributo destacado, valor calculado, débito/crédito da apuração assistida e valor efetivamente dedutível do pagamento ao fornecedor;
- bloqueia ou sinaliza situações não suportadas, incompletas ou simuladas.

O escopo inicial é a avaliação do módulo RTC/IBS-CBS. As retenções federais e municipais já existentes na calculadora devem continuar sendo verificadas separadamente, sem presumir que o motor RTC as substitui.

## 2. Governança e preparação

Antes de iniciar:
1. Designar responsável pela execução e responsável pela revisão fiscal.
2. Obter autorização para uso dos documentos e dados; preferir documentos fictícios ou dados anonimizados na primeira rodada.
3. Confirmar ambiente isolado de homologação e impedir que os testes gerem ordens, retenções, liquidações ou pagamentos reais.
4. Registrar versão/commit da aplicação, versão do motor, data/hora, ambiente e versão das tabelas tributárias.
5. Disponibilizar legislação e orientações oficiais vigentes na data de cada fato gerador.
6. Definir uma memória de cálculo de referência revisada por profissional competente para cada cenário esperado.
7. Não colocar XML, PDF, CNPJ, CPF, certificado, token ou outros dados fiscais sensíveis em repositório público, logs ou issues.

**Identificação da rodada**

| Campo | Preenchimento |
|---|---|
| Processo/SEI de referência (se autorizado) | |
| Unidade responsável | |
| Executor(es) | |
| Revisor fiscal | |
| Data da execução | |
| Ambiente e URL | |
| Versão/commit da aplicação | |
| Versão/commit do motor RTC | |
| Versão/data das tabelas | |
| Massa de teste (fictícia/anonimizada/autorizada) | |

## 3. Procedimento padrão por caso

Para cada caso:
1. Registrar o identificador do teste e a origem da massa.
2. Conferir o documento original e os campos extraídos antes de calcular.
3. Registrar regime tributário, data do fato gerador, natureza da operação, município/UF, documento, item, NCM/NBS, CST e cClassTrib, quando aplicáveis.
4. Registrar a memória de cálculo de referência e sua fonte normativa, com vigência.
5. Executar o cenário na aplicação e guardar a entrada e a resposta em local institucional autorizado.
6. Comparar campo a campo, inclusive status, avisos, base, alíquotas, valores, arredondamentos e resultado por item.
7. Classificar como **Aprovado**, **Reprovado**, **Bloqueado corretamente** ou **Pendente de análise**.
8. Registrar divergência, evidência, responsável e ação corretiva. Não ajustar manualmente o resultado para fazê-lo coincidir com a referência.

## 4. Matriz de cenários

| ID | Cenário | Verificação principal | Resultado esperado para aprovação |
|---|---|---|---|
| RTC-001 | Exemplo oficial de compras governamentais | Reproduzir o exemplo utilizado no workflow #16 | Resposta interpretada por item e comparada com referência oficial; não basta HTTP 200 |
| RTC-002 | NF-e com um item | Leitura de XML, identificação do item e envio dos campos | Campos extraídos coincidem com XML e cálculo com referência aprovada |
| RTC-003 | NF-e com vários itens | Isolamento de resultados e inconsistências por item | Nenhum item é omitido ou confundido; status individual visível |
| RTC-004 | NFS-e de serviço | Identificação de serviço, município, NBS/classificação aplicável e dados do documento | Campos conferidos e tratamento compatível com o escopo do motor e regra vigente |
| RTC-005 | Documento com desconto ou dedução | Separação entre valor bruto, desconto, dedução e base tributável | Base e componentes exibidos separadamente, com fundamento confirmado |
| RTC-006 | CST e cClassTrib válidos | Consulta/validação da classificação vigente | Classificação reconhecida e vigência registrada |
| RTC-007 | CST/cClassTrib inválidos ou inexistentes | Validação de entrada | Erro claro; não produzir cálculo definitivo |
| RTC-008 | Classificação com vigência futura ou encerrada | Data do fato gerador versus vigência | Bloquear ou sinalizar incompatibilidade; não reutilizar classificação fora da vigência |
| RTC-009 | NCM/NBS ausente ou incompatível | Validação de classificação do item/serviço | Solicitar correção ou revisão; não inferir silenciosamente |
| RTC-010 | Município/UF ausente ou divergente | Consistência geográfica | Exibir inconsistência e impedir conclusão automática |
| RTC-011 | Fato gerador em 2026 | Regra e vigência aplicáveis à data | Não aplicar automaticamente regra futura |
| RTC-012 | Fato gerador em 2027 | Regras e parâmetros vigentes na data | Exigir parâmetros obrigatórios quando aplicável e identificar simulação |
| RTC-013 | Alíquotas nominais fornecidas para simulação | Estado e aviso do motor | Resultado marcado como `CALCULO_SIMULADO`; nunca como definitivo |
| RTC-014 | Dados obrigatórios ausentes | Validação de payload | `INCONSISTENCIA_ENTRADA` ou bloqueio equivalente, com campo identificado |
| RTC-015 | Operação não suportada pelo motor | Limite funcional | `NAO_IMPLEMENTADO` ou bloqueio explícito; não substituir por cálculo manual silencioso |
| RTC-016 | Falha/indisponibilidade do motor | Timeout, erro HTTP ou resposta inválida | `FALHA_TECNICA`; nenhuma resposta parcial é apresentada como aprovada |
| RTC-017 | Regime do Simples Nacional | Seleção do motor correto | Não encaminhar automaticamente ao motor do regime regular; exigir tratamento específico |
| RTC-018 | Documento retificador/cancelado | Situação e vínculo entre documentos | Alertar e impedir duplicidade ou uso de documento sem validade operacional |
| RTC-019 | Comparação entre destaque e cálculo | Valor impresso no documento versus valor calculado | Apresentar como informações distintas e explicar divergências |
| RTC-020 | Apuração assistida CBS | Débitos, créditos, pagamentos e recolhimentos | Exibir origem, protocolo, período e data; não converter automaticamente em retenção do fornecedor |
| RTC-021 | Reprocessamento da mesma solicitação | Idempotência e prevenção de duplicidade | Não duplicar operação, registro ou resultado |
| RTC-022 | Resposta com aviso/header de simulação | Propagação dos avisos | Aviso permanece visível na interface e no registro exportado |
| RTC-023 | Auditoria e rastreabilidade | Versão, entrada, fonte e responsável | Histórico suficiente para reproduzir e revisar a análise |
| RTC-024 | Segurança de dados | Logs, rede, segredo e acesso | Nenhum segredo ou dado fiscal sensível exposto; acesso restrito e autorizado |

## 5. Conferências fiscais e financeiras obrigatórias

A equipe revisora deve verificar separadamente:

### 5.1 Documento fiscal
- autenticidade/situação do documento conforme fonte oficial disponível;
- emitente, destinatário/tomador, CNPJ e identificação da nota;
- data de emissão, competência e data do fato gerador;
- descrição, quantidade, unidade, NCM/NBS e classificação tributária;
- valor bruto, descontos, deduções, frete e demais componentes;
- tributos destacados e retenções informadas pelo emissor.

### 5.2 Regime e enquadramento
- regime tributário do fornecedor na data relevante;
- natureza da operação e enquadramento da aquisição;
- local de incidência e município/UF;
- CST/cClassTrib e vigência;
- adequação do motor escolhido ao regime e ao tipo de operação.

### 5.3 Resultado do motor
- status de cada item;
- base de cálculo, alíquotas e valores;
- avisos de simulação, dados ausentes ou funcionalidades não implementadas;
- arredondamentos e memória de cálculo;
- versão do motor e das tabelas;
- correspondência com a referência revisada.

### 5.4 Pagamento e contabilização
- não confundir tributo destacado com retenção legalmente devida pelo tomador;
- não confundir débito/crédito da apuração assistida com dedução automática do pagamento ao fornecedor;
- não alterar valor líquido a pagar sem fundamento legal e validação da responsabilidade do IOC;
- manter a análise RTC separada das retenções federais/municipais já tratadas pelos procedimentos institucionais;
- qualquer reflexo em apropriação, liquidação, retenção ou pagamento deve seguir o fluxo e a autorização institucional aplicáveis.

## 6. Critérios de aprovação

Um caso somente pode ser considerado **Aprovado** quando:
- todos os dados de entrada relevantes foram conferidos contra o documento;
- regime, classificação, data e vigência foram confirmados;
- existe memória de cálculo de referência com fonte e revisão identificadas;
- valores e status coincidem com a referência dentro de tolerância formalmente definida pela equipe;
- avisos e limitações aparecem corretamente;
- não há exposição indevida de dados nem falha de rastreabilidade.

**Bloqueado corretamente** é resultado aceitável quando o sistema impede cálculo indevido por falta de dados, regime não suportado, classificação inválida ou falha técnica. Não classificar bloqueio correto como cálculo aprovado.

Qualquer divergência de valor, classificação, vigência ou status deve ser **Reprovada** ou **Pendente de análise**, nunca aceita por aproximação sem justificativa documentada.

A equipe deve definir previamente a tolerância de arredondamento por tributo e regra aplicável. Não presumir uma tolerância universal.

## 7. Ficha de execução por caso

Copiar e preencher uma ficha para cada ID da matriz.

| Campo | Registro |
|---|---|
| ID do teste | |
| Documento/cenário | |
| Identificador anonimizado | |
| Data do fato gerador | |
| Regime tributário | |
| CST/cClassTrib | |
| NCM/NBS | |
| Município/UF | |
| Fonte normativa e vigência | |
| Valor/base de referência | |
| Resultado do sistema | |
| Status retornado | |
| Avisos apresentados | |
| Divergência identificada | |
| Evidência/local institucional | |
| Classificação (aprovado/reprovado/bloqueado/pendente) | |
| Executor/data | |
| Revisor/data | |
| Providência e responsável | |

## 8. Registro consolidado da rodada

| ID | Situação | Divergência/observação | Responsável | Evidência |
|---|---|---|---|---|
| RTC-001 | Não executado | | | |
| RTC-002 | Não executado | | | |
| RTC-003 | Não executado | | | |
| RTC-004 | Não executado | | | |
| RTC-005 | Não executado | | | |
| RTC-006 a RTC-024 | Não executado | Registrar individualmente na ficha de execução | | |

## 9. Termo de conclusão da validação

**Resultado geral:** ☐ Aprovado ☐ Aprovado com ressalvas ☐ Reprovado ☐ Inconclusivo

**Restrições/ressalvas:**

____________________________________________________________________

**Pendências e plano de correção:**

____________________________________________________________________

**Responsável técnico pela execução:** __________________________________

**Responsável pela revisão fiscal/financeira:** ___________________________

**Gestor/autoridade que valida a etapa:** _________________________________

**Data:** ____/____/________

> A assinatura deste registro atesta somente a conclusão da rodada descrita e dentro do escopo aprovado. A autorização para produção deve ser tratada em decisão própria, após análise de TI/segurança, governança e autoridade competente.

## 10. Referências técnicas

- [Relatório técnico da homologação #16](RELATORIO-HOMOLOGACAO-RTC-016.md)
- [Workflow #16 — GitHub Actions](https://github.com/DanielBrasilIOC/calculadora-retencoes-segef-ioc/actions/runs/47366192087)
- [Motor oficial RTC — regime regular](https://github.com/ReceitaFederal/calculadora-rtc-regime-regular)
- [Avaliação técnica do motor oficial no projeto](../AVALIACAO-MOTOR-OFICIAL-RTC.md)
- [Integração das soluções oficiais da Receita Federal — SEGEF/IOC](../INTEGRACAO-RECEITA-FEDERAL-SEGEF-IOC.md)
- [Documentação das APIs de apuração CBS](https://docs.receitafederal.gov.br/apuracao-cbs/)
