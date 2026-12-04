# Serviço do motor oficial RTC — Regime Regular

A imagem compila a release oficial `1.7.3` do repositório ReceitaFederal e fixa o commit `0d4b073da96db8d015e50736d1552bbc7623224e`. O aviso MIT original é preservado na imagem.

## Construção
Na raiz do repositório:
```sh
docker build -t segef-rtc-engine:1.7.3 -f backend/rtc-engine/Dockerfile .
```

O build:
1. clona o repositório oficial na versão fixada;
2. gera a base SQLite pelo procedimento Flyway documentado pela Receita;
3. executa a suíte oficial `clean test jacoco:report`;
4. empacota e executa o JAR no Java 25, perfil `offline`.

A imagem escuta na porta 8081. O banco SQLite é incorporado à imagem, em modo de leitura pelo perfil offline. Atualizações do motor devem alterar explicitamente o commit fixado e repetir build, testes e homologação.

## Segurança de implantação
O motor não implementa autenticação de usuário do SEGEF/IOC. Portanto, deve ficar exclusivamente em rede privada, acessível apenas pelo adaptador autenticado. Não publicar a porta 8081, Swagger ou endpoints internos diretamente na internet. O adaptador é responsável pela autenticação de serviço e o Worker pela identidade do usuário e autorização de CNPJ-base.
