# Adaptador autenticado do motor RTC — SEGEF/IOC

Este serviço é a única porta de entrada da aplicação para o motor oficial. Exige Bearer token de serviço com pelo menos 32 bytes e encaminha somente o endpoint fixo de observabilidade do regime regular. Não aceita URL de destino enviada pelo cliente.

## Contrato
- `POST /internal/rtc/calculate` — recebe o JSON de operação do motor e encaminha para `POST /api/calculadora/observabilidade/regime-geral`.
- `GET /actuator/health` — health check sem detalhes internos.
- A resposta de cálculo é devolvida sem reclassificar os estados dos itens.
- Respostas do motor indisponível são sanitizadas; payloads fiscais não são registrados.

## Configuração
- `RTC_SERVICE_TOKEN`: segredo aleatório, mínimo 32 bytes; obrigatório.
- `RTC_ENGINE_URL`: URL interna do motor; padrão `http://rtc-engine:8081`.
- O adaptador e o motor devem compartilhar rede privada. Não publicar a porta 8081 do motor na internet.
- O Worker Cloudflare deve alcançar o adaptador por túnel privado/Cloudflare Tunnel protegido, encaminhando `Authorization: Bearer <RTC_SERVICE_TOKEN>`. O token deve existir somente como secret do Worker e variável secreta do adaptador.

## Segurança e limites
O token é comparado em tempo constante. O serviço não permite selecionar host, caminho, método ou endpoint do motor via requisição. O controle de usuário/CNPJ ocorre antes, no Worker Cloudflare Access; o adaptador autentica a chamada entre serviços. Configure limite de corpo de 1 MiB e timeout/restrição de rede também no proxy de borda.

## Testes
`mvn test` valida rejeição sem token, JSON vazio e indisponibilidade do motor sem exposição de detalhes técnicos.


## Ambiente controlado com Docker Compose

O arquivo `compose.yaml` sobe motor, adaptador e conector Cloudflare Tunnel. O motor e o adaptador ficam somente na rede Docker interna; nenhuma porta é publicada no host. O conector Tunnel tem uma segunda rede com saída para estabelecer o túnel.

Preparação no host de homologação:

```sh
mkdir -p secrets
openssl rand -hex 32 > secrets/rtc_service_token
export CLOUDFLARE_TUNNEL_TOKEN='token-do-tunel-de-homologacao'
docker compose -f compose.yaml build
docker compose -f compose.yaml up -d
```

No painel Cloudflare Zero Trust, configure o hostname público do túnel para encaminhar a `http://rtc-adapter:8080`. Aplique política Access ao hostname e restrinja o acesso ao público institucional previsto. No Worker, configure `RTC_ADAPTER_URL` com esse hostname HTTPS e cadastre o mesmo conteúdo de `secrets/rtc_service_token` como secret `RTC_SERVICE_TOKEN` usando `npx wrangler secret put RTC_SERVICE_TOKEN`.

Não versionar `secrets/rtc_service_token`, o token do Tunnel, arquivos `.env` ou credenciais. A imagem do conector Tunnel usa tag mutável no exemplo de homologação; antes da produção, fixar versão/digest aprovado, definir rotação de segredo, backups, observabilidade e plano de rollback. Não usar o túnel de homologação como produção.


## Homologação gratuita no GitHub Actions

O workflow `.github/workflows/homologacao-rtc-github.yml` executa a homologação técnica em runner temporário hospedado pelo GitHub, sem servidor próprio, Cloudflare Tunnel ou credenciais reais. Ele:

1. executa os testes do Worker e valida o bundle com `wrangler deploy --dry-run` (não publica);
2. gera um token efêmero para o adaptador;
3. constrói a imagem do motor oficial (incluindo testes upstream) e a imagem do adaptador;
4. inicia motor e adaptador na rede Docker do runner, expondo o adaptador somente em `127.0.0.1` durante o job;
5. confirma health check e rejeição de chamada sem token;
6. envia ao motor, pelo adaptador autenticado, o cenário oficial de compras governamentais da União;
7. publica os arquivos de evidência como artefato do workflow por 14 dias e encerra os containers.

O workflow é acionado por atualização da branch de integração ou manualmente pela aba Actions. A execução consome a cota gratuita de GitHub Actions disponível no plano; não cria infraestrutura persistente. Verifique a cota do repositório antes de execuções repetidas.

**Limite conhecido:** o Worker é testado e empacotado, mas a comunicação autenticada Worker → adaptador ainda não é exercitada ponta a ponta neste workflow, pois depende de um emissor/JWKS Cloudflare Access de homologação. O cenário real do motor é exercitado diretamente pelo adaptador. Nenhum resultado automatizado substitui a homologação fiscal da equipe do IOC.
