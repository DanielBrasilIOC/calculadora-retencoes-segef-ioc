# Relatório técnico — Homologação RTC #16

**Projeto:** Calculadora de Retenções — SEGEF/IOC  
**Execução:** GitHub Actions #16 — 04/12/2026  
**Workflow:** `Homologação RTC sem custos`  
**Resultado:** concluído com sucesso no escopo automatizado definido  
**Branch:** `feature/receita-cbs-secure-backend`  
**PR relacionado:** [#1 — Integração do gateway seguro CBS](https://github.com/DanielBrasilIOC/calculadora-retencoes-segef-ioc/pull/1)

## 1. Objetivo

Registrar de forma permanente o resultado da execução #16, que verificou o build e os testes do Worker, a construção do motor oficial RTC e do adaptador, a comunicação interna entre os serviços, o bloqueio de chamada sem autenticação e a submissão de um cenário oficial de compras governamentais pelo adaptador.

Este relatório descreve exclusivamente as verificações efetivamente executadas pelo workflow. Não equivale a homologação fiscal, autorização institucional, integração de produção ou aprovação para uso em pagamentos.

## 2. Identificação e evidências da execução

- [Execução #16 no GitHub Actions](https://github.com/DanielBrasilIOC/calculadora-retencoes-segef-ioc/actions/runs/47366192087)
- [Artefato temporário de evidências](https://github.com/DanielBrasilIOC/calculadora-retencoes-segef-ioc/actions/runs/47366192087/artifacts/15857846574)
- Nome do artefato: `relatorio-homologacao-rtc`
- ID do artefato: `15857846574`
- Retenção configurada: 14 dias; expiração informada: 18/12/2026 às 15:37:35 UTC.
- O relatório e o roteiro deste diretório são documentos versionados no Git; não dependem da retenção do artefato.

## 3. Resultado por etapa

| Verificação | Resultado registrado | Interpretação |
|---|---|---|
| Checkout do repositório | Sucesso | Código obtido pelo runner |
| Testes do Worker | Sucesso | Suíte automatizada concluída |
| Bundle Wrangler em modo dry-run | Sucesso | Empacotamento validado; nenhum deploy realizado |
| Build do motor oficial RTC | Sucesso | Imagem construída; testes upstream executados no build |
| Build e inicialização do adaptador | Sucesso | Serviço iniciado no ambiente efêmero |
| Health check do adaptador | `UP` | Liveness e readiness responderam |
| Requisição sem token | HTTP 401 | A chamada não autenticada foi recusada |
| Cenário oficial de compras governamentais pelo adaptador | HTTP 200 e JSON não vazio | Resposta recebida pelo adaptador e validada estruturalmente |
| Anexação das evidências | Sucesso | Artefato enviado ao GitHub Actions |
| Encerramento do ambiente | Executado | Containers e volumes temporários encerrados |

### 3.1 Cenário automatizado utilizado

O workflow submeteu ao adaptador um payload de exemplo do motor oficial, com:

- data de fato gerador em 01/01/2027;
- município de Porto Alegre/RS;
- grupo de compra governamental;
- um item com NCM, CST e cClassTrib de exemplo;
- base de cálculo de R$ 200,00;
- bloco de alíquotas nominais explicitamente informado.

O teste verificou o recebimento de HTTP 200 e que a resposta era um objeto JSON não vazio. **O teste não comparou valores tributários com memória de cálculo aprovada pela equipe fiscal**, nem comprovou a correção fiscal do resultado para uma operação real do IOC.

## 4. Arquitetura exercitada

Durante a execução, motor RTC e adaptador foram iniciados em rede Docker privada. O adaptador foi acessado por um cliente de teste também conectado à rede interna. O segredo usado foi gerado aleatoriamente para aquela execução e removido no encerramento.

O Cloudflare Tunnel ficou desativado no workflow. O Worker foi testado por sua suíte e pelo bundle dry-run, mas não houve chamada autenticada ponta a ponta do navegador/Worker, passando por Cloudflare Access/JWKS, até o adaptador e o motor.

## 5. O que a execução comprova

1. O workflow conseguiu testar e empacotar o Worker sem publicar uma nova versão.
2. O build do motor oficial e os testes upstream executados durante esse build terminaram com sucesso.
3. O adaptador iniciou e respondeu ao health check.
4. O adaptador recusou uma chamada sem token (HTTP 401).
5. O adaptador recebeu uma solicitação baseada no cenário de exemplo oficial e devolveu resposta HTTP 200 com JSON não vazio.
6. As evidências foram armazenadas como artefato do GitHub Actions.

## 6. O que não foi comprovado

- Integração ponta a ponta Worker → Cloudflare Access/JWKS → adaptador → motor.
- Uso de credenciais reais da Receita Federal ou conexão com APIs autenticadas da CBS.
- Integração com SIAFI, SIASG, SEI, e-CAC ou sistemas institucionais.
- Validação fiscal, contábil ou jurídica por servidor responsável do IOC.
- Comparação dos valores calculados com memória de cálculo validada.
- Tratamento de todos os regimes tributários, documentos, CST/cClassTrib, NCM/NBS, municípios e cenários de vigência.
- Desempenho, disponibilidade, continuidade, monitoramento e segurança em ambiente institucional.
- Deploy, publicação ou liberação para uso operacional.

## 7. Riscos e controles pendentes

| Tema | Controle necessário antes de uso institucional |
|---|---|
| Identidade e acesso | Testar Access/JWKS com identidade de homologação autorizada |
| Segredo entre serviços | Validar armazenamento, rotação, revogação e acesso restrito |
| Dados fiscais | Utilizar massa autorizada, minimizada e protegida |
| Resultado por item | Interpretar status e avisos; HTTP 200 não significa cálculo fiscal aprovado |
| Simulação | Identificar claramente `CALCULO_SIMULADO`; impedir uso como valor definitivo |
| Regime tributário | Não encaminhar automaticamente optantes do Simples ao motor do regime regular |
| Vigência normativa | Conferir regra, tabela e vigência aplicáveis à data do fato gerador |
| Auditoria | Registrar versão do motor, entradas relevantes, resultado, alertas e responsável pela validação |
| Continuidade | Definir suporte, atualização do motor, backup e monitoramento institucional |

## 8. Situação do projeto após a execução #16

- **Homologação técnica automatizada do escopo do workflow:** concluída com sucesso.
- **Validação fiscal pela equipe financeira do IOC:** pendente.
- **Teste de integração ponta a ponta com identidade Cloudflare Access:** pendente.
- **Autorização institucional e análise de segurança:** pendentes.
- **Produção:** não realizada.
- **PR #1:** permanece aberto e em Draft; não mesclado.

A aprovação da execução #16 não deve ser usada isoladamente como autorização para cálculo fiscal definitivo, retenção, liquidação ou pagamento.

## 9. Próximas ações recomendadas

1. Designar responsáveis financeiro/fiscal, TI/segurança e gestor do sistema para a validação.
2. Selecionar documentos e cenários representativos, com autorização e proteção dos dados.
3. Executar o roteiro `ROTEIRO-TESTES-FISCAIS-IOC.md` em ambiente controlado.
4. Registrar cada entrada, resultado, divergência, evidência e decisão.
5. Corrigir e repetir os testes reprovados.
6. Somente após aprovação formal, planejar a integração ponta a ponta e a decisão institucional sobre eventual implantação.

## 10. Referências

- [Workflow #16](https://github.com/DanielBrasilIOC/calculadora-retencoes-segef-ioc/actions/runs/47366192087)
- [Artefato temporário #16](https://github.com/DanielBrasilIOC/calculadora-retencoes-segef-ioc/actions/runs/47366192087/artifacts/15857846574)
- [PR #1](https://github.com/DanielBrasilIOC/calculadora-retencoes-segef-ioc/pull/1)
- [Motor oficial RTC — regime regular](https://github.com/ReceitaFederal/calculadora-rtc-regime-regular)
- [Avaliação técnica do motor oficial no projeto](../AVALIACAO-MOTOR-OFICIAL-RTC.md)
- [Especificação de integração Receita Federal — SEGEF/IOC](../INTEGRACAO-RECEITA-FEDERAL-SEGEF-IOC.md)
