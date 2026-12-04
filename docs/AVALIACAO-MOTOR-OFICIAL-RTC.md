# Avaliação técnica do motor oficial RTC — Regime Regular

**Data da avaliação:** 04/12/2026  
**Repositório oficial:** https://github.com/ReceitaFederal/calculadora-rtc-regime-regular  
**Versão identificada no pom.xml:** 1.7.3  
**Situação no SEGEF/IOC:** avaliado tecnicamente; ainda não incorporado, implantado ou homologado.

## 1. Conclusão executiva

O projeto da Receita Federal é a opção preferencial para implementar o cálculo técnico de CBS, IBS e Imposto Seletivo no módulo IBS/CBS da Calculadora de Retenções — SEGEF/IOC. Ele é uma API REST de cálculo e consulta de dados tributários, não uma biblioteca JavaScript para ser copiada para a página estática.

A arquitetura recomendada é executar o motor oficial como serviço Java separado, em ambiente controlado, e acessá-lo por um backend/gateway autenticado. O navegador não deve chamar diretamente uma instância pública sem autenticação. O gateway de apuração assistida CBS continua separado: ele consulta dados de apuração da CBS na Receita e não substitui o motor de cálculo RTC.

## 2. O que foi verificado no código oficial

A leitura do README, pom.xml, LICENSE, docs/exemplos.md e CHANGELOG.md do repositório oficial confirmou:

- API REST para cálculo de CBS, IBS e Imposto Seletivo no regime regular.
- Versão do artefato identificada no pom.xml: 1.7.3.
- Java 25 e Spring Boot 4.1.2.
- Banco SQLite e migrações Flyway; o perfil offline depende da geração prévia de calculadora/db/calculadora-pro.db.
- Interface OpenAPI/Swagger e documentação de exemplos.
- Licença MIT no arquivo LICENSE, com obrigação de preservar o aviso de copyright e a licença em cópias ou partes substanciais.

## 3. Endpoints relevantes para a calculadora

Todos os endpoints são publicados sob /api/calculadora.

| Finalidade | Endpoint |
|---|---|
| Cálculo geral (interrompe a operação no primeiro erro) | POST /regime-geral |
| Cálculo com observabilidade por item | POST /observabilidade/regime-geral |
| Base unificada NF-e/NFC-e | POST /base-calculo/base-calculo-unificada |
| Base unificada NFS-e | POST /base-calculo/base-calculo-unificada-nfse |
| Gerar grupo XML tributário | POST /xml/generate?tipo=nfe |
| Validar grupo/documento XML | POST /xml/validate?tipo=nfe&subtipo=grupo |
| CST e classificações tributárias | GET /dados-abertos/situacoes-tributarias/cbs-ibs e /dados-abertos/classificacoes-tributarias/... |
| Fundamentações legais | GET /dados-abertos/fundamentacoes-legais |
| NCM e NBS | GET /dados-abertos/ncm e /dados-abertos/nbs |
| Alíquotas de referência | GET /dados-abertos/aliquota-uniao, /aliquota-uf e /aliquota-municipio |

Para a primeira integração do SEGEF/IOC, o endpoint de observabilidade é o candidato preferencial, pois permite identificar inconsistências por item sem descartar todos os demais resultados. A resposta precisa ser interpretada item a item; HTTP 200 não significa que todos os itens foram calculados.

## 4. Cuidados indispensáveis com o resultado

O motor diferencia estados como CALCULADO, CALCULO_SIMULADO, INCONSISTENCIA_ENTRADA, NAO_IMPLEMENTADO e FALHA_TECNICA. A aplicação SEGEF/IOC deve exibir esses estados, alertas e memória de cálculo, sem transformar um resultado simulado ou inconsistente em valor fiscal definitivo.

O changelog e os exemplos registram regras de uso de aliquotasNominais: para operações a partir de 2027, o bloco é exigido no cenário documentado; quando as alíquotas são informadas para simulação, o retorno pode vir marcado como CALCULO_SIMULADO e acompanhado do header x-warning-dados-simulados. Não rotular esse resultado como cálculo oficial validado.

As alíquotas de referência disponíveis no banco oficial têm recorte de vigência; os exemplos do projeto informam que a consulta de alíquotas de referência cadastradas para 2026 retorna 404 para datas a partir de 2027. O sistema deve consultar a vigência e tratar a ausência de dados explicitamente, sem reaproveitar alíquota antiga nem presumir percentual.

A classificação tributária (CST/cClassTrib), o tipo de documento fiscal, NCM/NBS, município/UF, natureza e data do fato gerador são entradas relevantes. A calculadora não deve inferir esses dados de forma silenciosa.

## 5. Arquitetura de integração recomendada

1. Executar o projeto oficial em serviço separado, com versão/tag/commit fixado e cadeia de dependências registrada.
2. Gerar o banco SQLite pelo procedimento Flyway oficial e executar os testes do projeto antes da homologação.
3. Manter o serviço em rede restrita ou atrás de controle de acesso de serviço. Não publicar o Swagger ou endpoints de cálculo sem proteção.
4. Fazer a comunicação pelo backend SEGEF/IOC, com autenticação de serviço, validação de entrada, timeout, limite de payload, logs sem dados fiscais desnecessários e tratamento de erros.
5. Integrar inicialmente o endpoint de observabilidade para cálculo por item, depois os endpoints de base unificada e validação XML conforme casos de uso aprovados.
6. Guardar junto ao resultado a versão do motor, data/hora, data do fato gerador, dados de entrada relevantes, estado do item e avisos de simulação.
7. Comparar resultados com casos de teste oficiais e casos de aquisição pública revisados pela equipe fiscal antes de liberar a função.

A página GitHub Pages não deve conter credenciais ou apontar diretamente para um serviço sem autenticação. A implantação do motor Java não pode ser feita no Cloudflare Worker: são runtimes diferentes. O Worker pode atuar como gateway, desde que tenha conectividade segura e autenticação de serviço para alcançar o serviço Java.

## 6. Separação entre os componentes da Reforma Tributária

- **Motor RTC — Regime Regular:** cálculo CBS/IBS/IS, tabelas, base de cálculo e validação/geração de grupos XML.
- **Calculadora RTC — Simples Nacional:** componente oficial distinto; deve ser escolhido quando o fornecedor/operação estiver no regime aplicável. Não enviar automaticamente todos os fornecedores ao motor do regime regular.
- **Gerador DANFSe:** ferramenta auxiliar de representação PDF a partir do XML NFS-e; não substitui cálculo ou validação fiscal.
- **API Apuração Assistida CBS:** consultas assíncronas de débitos, créditos, pagamentos e recolhimentos CBS; não é motor de cálculo da nota nem define, isoladamente, retenção ou dedução do pagamento ao fornecedor.

## 7. Situação da incorporação

A avaliação documental foi seguida pela preparação do serviço isolado e do adaptador autenticado, descritos na seção 9. O repositório SEGEF/IOC contém Dockerfile que fixa a release/commit oficial, gera a base SQLite e executa a suíte upstream durante o build; contém também adaptador Java 25 e rota autenticada no Worker. O frontend foi alterado para remover a multiplicação aritmética local e enviar operações estruturadas ao gateway.

Ainda não houve build Docker/Maven confirmado, execução bem-sucedida da suíte, deploy do motor/adaptador, chamada real ou homologação com documentos fiscais do IOC. O GitHub Actions está configurado para executar essas validações, mas o resultado do commit atual permanece pendente. Não declarar o módulo como homologado ou disponível em produção até que os testes automatizados, a integração real e a validação fiscal estejam concluídos.

## 8. Fontes consultadas

- README oficial: https://github.com/ReceitaFederal/calculadora-rtc-regime-regular
- pom.xml: https://github.com/ReceitaFederal/calculadora-rtc-regime-regular/blob/main/pom.xml
- Exemplos de API: https://github.com/ReceitaFederal/calculadora-rtc-regime-regular/blob/main/docs/exemplos.md
- Changelog: https://github.com/ReceitaFederal/calculadora-rtc-regime-regular/blob/main/CHANGELOG.md
- Licença: https://github.com/ReceitaFederal/calculadora-rtc-regime-regular/blob/main/LICENSE


## 9. Serviço Java 25 e adaptador autenticado — primeira implementação

Foi criada a estrutura de execução isolada em `backend/rtc-engine` e o adaptador Spring Boot em `backend/rtc-adapter`.

- O Dockerfile do motor compila o código oficial da Receita na release 1.7.3, fixando o commit `0d4b073da96db8d015e50736d1552bbc7623224e`; gera a base SQLite com Flyway e executa os testes oficiais durante o build.
- O motor é executado em Java 25, perfil offline, porta interna 8081 e usuário sem privilégios. A porta não deve ser publicada.
- O adaptador Java 25 exige token Bearer de serviço com pelo menos 32 bytes, compara o token em tempo constante e encaminha exclusivamente para `/api/calculadora/observabilidade/regime-geral`. Não aceita URL/caminho de destino do cliente.
- O Worker recebeu a rota autenticada `POST /api/rtc/calculate`. Ela exige Cloudflare Access, CORS permitido, limite de corpo, valida CNPJ-base se enviado, chama o adaptador por HTTPS e envia o segredo somente servidor-servidor.
- O adaptador mantém os estados e a resposta do motor; não converte `CALCULO_SIMULADO`, `INCONSISTENCIA_ENTRADA`, `NAO_IMPLEMENTADO` ou `FALHA_TECNICA` em cálculo definitivo.

### Build e execução local

```sh
docker build -t segef-rtc-engine:1.7.3 -f backend/rtc-engine/Dockerfile .
cd backend/rtc-adapter
mvn test
mvn package
```

O motor e o adaptador devem ser colocados na mesma rede privada. O endereço `RTC_ENGINE_URL` é interno ao adaptador. No Worker, configurar `RTC_ADAPTER_URL` para um túnel HTTPS protegido e `RTC_SERVICE_TOKEN` como secret; no adaptador, configurar o mesmo token como variável secreta. Não expor a porta 8081.

### Estado desta entrega

Os arquivos e a rota foram adicionados ao branch, mas ainda não foi executado build Docker, compilação Maven, teste de integração contra o motor, nem deploy de serviço/túnel. O módulo frontend ainda precisa trocar o cálculo aritmético local pelo endpoint `/api/rtc/calculate`, interpretar os estados item a item e exibir a memória de cálculo. Portanto, esta entrega prepara a infraestrutura e o contrato; não declara a calculadora já migrada nem homologada.
