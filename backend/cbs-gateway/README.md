# Gateway seguro CBS — SEGEF/IOC

Retaguarda da aplicação web. As credenciais da Receita e a chave HMAC usada para vincular tíquetes a usuários permanecem no Worker; nunca são solicitadas nem enviadas pelo navegador.

## Funcionalidades

- OAuth 2.0 Client Credentials para Receita Integra.
- Abertura de consultas CBS v2: débitos, créditos, pagamentos e recolhimentos RAD.
- Consulta de situação e obtenção do JSON de retorno.
- JWT do Cloudflare Access, CORS por origem e allowlist de CNPJ-base.
- Referência de tíquete opaca, assinada por HMAC, vinculada ao subject do usuário autenticado, ao CNPJ-base e ao serviço. O tíquete original da Receita não é exposto ao browser.
- Download da URL pré-assinada somente no servidor, com allowlist explícita de hostname, bloqueio de redirects, verificação de expiração, timeout e limite de tamanho.

## Configuração do Worker

Variáveis:
- ACCESS_TEAM_DOMAIN
- ACCESS_AUD
- ALLOWED_CNPJ_BASES — allowlist global de bases de 8 dígitos separadas por vírgula.
- USER_CNPJ_BASES (secret JSON) — mapa obrigatório do claim sub do Cloudflare Access para as bases autorizadas daquele usuário. Exemplo ilustrativo: {"sub-do-usuario-1":["12345678"]}. Use os subjects reais emitidos pelo Access; não use e-mail como chave se o claim sub for diferente.
- APP_ORIGIN — origem exata do frontend.
- RFB_CBS_API_BASE e RFB_TOKEN_URL. O endereço do token deve ser configurado a partir do manual técnico atual do Receita Integra; a documentação pública das APIs CBS não informa essa URL, portanto o projeto não presume um endpoint.
- RFB_SIGNED_DOWNLOAD_HOSTS — lista separada por vírgula de hosts exatos autorizados para o arquivo pré-assinado. Não usar curingas.

Secrets:
- USER_CNPJ_BASES
- RFB_CLIENT_ID
- RFB_CLIENT_SECRET
- TICKET_SIGNING_SECRET — chave aleatória com pelo menos 32 bytes de entropia. A perda/rotação invalida as referências de tíquete ainda ativas.

A documentação da Receita usa storage.exemplo.gov.br como exemplo ilustrativo de URL assinada; isso **não** comprova que esse seja o host real de produção. Por segurança, RFB_SIGNED_DOWNLOAD_HOSTS permanece vazio no arquivo de configuração. Antes de habilitar downloads, confirme o hostname efetivo no ambiente oficial com a Receita e cadastre somente esse host. Com a variável vazia, o Worker recusa downloads em vez de aceitar qualquer HTTPS.

Configure os secrets sem incluí-los no Git:
```sh
npx wrangler secret put USER_CNPJ_BASES
npx wrangler secret put RFB_CLIENT_ID
npx wrangler secret put RFB_CLIENT_SECRET
npx wrangler secret put TICKET_SIGNING_SECRET
```

## Endpoints CBS conferidos na documentação pública

A base de produção documentada é https://api.receitafederal.gov.br/apuracao-cbs/v2. O gateway monta as rotas abaixo, com CNPJ-base de oito dígitos e corpo JSON contendo urlRetorno vazio:

- POST /debitos/{cnpj}
- POST /creditos/{cnpj}
- POST /pagamentos/{cnpj}
- POST /recolhimentos/{cnpj}
- GET /situacao/{tiqueteSolicitacao}
- GET /download/{tiqueteSolicitacao}

A abertura retorna HTTP 201 com tiqueteSolicitacao e, quando disponível, tEASegundos. A situação retorna PENDENTE, EM_PROCESSAMENTO, CONCLUIDA, ERRO ou EXPIRADA. O arquivo final é JSON UTF-8; o download da urlAssinada é GET direto, sem Bearer Token nem headers adicionais.

**Ponto ainda não confirmado:** a documentação pública CBS orienta obter o token pelo Receita Integra, mas remete ao manual técnico para credenciais e autenticação. Ela não publica a URL OAuth/token. Por isso RFB_TOKEN_URL não recebe um valor presumido no wrangler.toml; precisa ser preenchida com o endereço e os parâmetros exatamente como constarem no manual técnico vigente. O código valida que o endereço configurado seja HTTPS.

Referências: https://docs.receitafederal.gov.br/apuracao-cbs/debito.html, https://docs.receitafederal.gov.br/apuracao-cbs/credito.html, https://docs.receitafederal.gov.br/apuracao-cbs/pagamentos.html, https://docs.receitafederal.gov.br/apuracao-cbs/recolhimentos.html, https://docs.receitafederal.gov.br/apuracao-cbs/situacao-solicitacao.html, https://docs.receitafederal.gov.br/apuracao-cbs/download.html e https://docs.receitafederal.gov.br/apuracao-cbs/guiaapiassincrona.html.

## Segurança implementada

- JWT do Cloudflare Access validado por issuer e audience; o identificador obrigatório é o claim sub.
- CORS por origem exata.
- CNPJ-base permitido pela allowlist global e pela atribuição individual USER_CNPJ_BASES vinculada ao subject do JWT.
- Tíquete devolvido ao browser é uma referência assinada, com validade de 48 horas, e vinculada ao usuário/CNPJ-base/serviço. Tíquetes antigos em formato bruto não são aceitos.
- Corpo JSON de abertura limitado a 4 KiB.
- Download apenas via HTTPS, hostname exato na allowlist, porta 443, sem userinfo/hash e sem seguir redirecionamentos.
- GET da URL pré-assinada sem Bearer Token nem cabeçalhos adicionais, conforme a documentação oficial.
- Timeout de rede, limite de 10 MiB, validação de Content-Type/JSON e respostas de erro sanitizadas.
- Respostas com no-store; não retornar URL assinada, token nem mensagens internas da Receita.

## Testes e validação

```sh
npm install
npm test
npx wrangler deploy --dry-run
```

Os testes automatizados cobrem CORS, abertura, vínculo de tíquete ao usuário, consulta, host da URL assinada, expiração, redirects, tamanho do arquivo e validação de entrada. O dry-run verifica a montagem do Worker; nenhum desses testes substitui homologação com credenciais e endpoints oficiais.

## Limites operacionais

- A Receita limita a abertura a quatro chamadas por API e credencial por dia. A interface deve impedir cliques repetidos e a unidade deve manter histórico/conciliação das respostas incrementais.
- A apuração assistida CBS não calcula automaticamente retenções da nota nem autoriza dedução automática do pagamento ao fornecedor.
- O gateway não persiste o JSON fiscal nem reconstrói histórico incremental.
- Não inserir Client ID, Client Secret, tokens, URL assinada, CNPJ completo ou dados fiscais em issues, logs ou commits.

## Implantação

A implantação depende da conta Cloudflare, hostname, Access policy e secrets do ambiente. Não há credenciais no repositório. Antes de uso real, confirmar ambiente, endpoints e host de download oficiais, realizar homologação de baixo impacto e definir política de retenção/auditoria dos dados retornados.


## Integração com o motor oficial RTC (Java 25)

O módulo IBS/CBS do frontend usa a rota `POST /api/rtc/calculate`. O Worker valida a sessão Cloudflare Access e CORS, limita o JSON a 1 MiB, exige e autoriza o CNPJ-base para o subject autenticado e encaminha a operação para o adaptador Java por HTTPS. O segredo servidor-servidor nunca é enviado ao navegador.

Configurar no Worker:
- `RTC_ADAPTER_URL`: origem HTTPS do túnel privado que encaminha ao adaptador (sem caminho, query ou fragmento).
- `RTC_SERVICE_TOKEN`: secret aleatório de pelo menos 32 bytes.

Configurar no adaptador:
- `RTC_SERVICE_TOKEN`: o mesmo segredo, somente como variável secreta.
- `RTC_ENGINE_URL`: endereço interno do motor, padrão `http://rtc-engine:8081`.

Configure o secret no Worker com `npx wrangler secret put RTC_SERVICE_TOKEN`. O motor deve permanecer em rede privada, sem publicar a porta 8081 nem o Swagger. O adaptador só aceita `POST /internal/rtc/calculate`, valida o Bearer token e encaminha exclusivamente para `/api/calculadora/observabilidade/regime-geral`.

A aplicação web envia um envelope `{ cnpjBase, operation }`. O Worker autoriza o CNPJ-base para o subject autenticado e encaminha somente `operation` ao adaptador. O objeto `operation` segue o contrato oficial (`id`, `versao`, `dhFatoGerador`, município IBGE, UF e itens com CST, cClassTrib e NCM/NBS). A tela não calcula IBS/CBS por multiplicação local. Ela apresenta os estados, erros e memória retornados pelo motor.

**Atenção para 2027:** a documentação oficial exige `aliquotasNominais`; cálculos com essas alíquotas informadas são classificados como `CALCULO_SIMULADO` e sinalizados pelo motor. A interface mantém esse rótulo e não declara o resultado como definitivo. O motor regular também não substitui o motor específico do Simples Nacional.
