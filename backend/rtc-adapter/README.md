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
