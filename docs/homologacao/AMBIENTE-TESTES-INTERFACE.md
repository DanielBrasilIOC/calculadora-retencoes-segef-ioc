# Ambiente de testes da interface — Calculadora SEGEF/IOC

## Objetivo

Disponibilizar uma cópia temporária da interface da calculadora para teste individual, sem publicar no Dashboard Financeiro, sem mesclar o PR #1 e sem disponibilizar um site público.

## Como o pacote é produzido

O workflow `.github/workflows/preview-interface-homologacao.yml` valida a página e as bibliotecas locais e gera o artefato `calculadora-segef-ioc-homologacao-interface`.

- Execução automática quando arquivos da interface são alterados no PR #1.
- Também admite execução manual pelo GitHub Actions.
- O artefato fica disponível por 14 dias.
- O download exige acesso autenticado ao repositório GitHub.
- O workflow não faz deploy, não publica Pages, não cria recursos pagos e não inicia serviços externos.

## Como executar localmente

1. Baixe o artefato na execução do workflow.
2. Extraia o ZIP inteiro para uma pasta local.
3. Abra o PowerShell nessa pasta.
4. Execute `py -m http.server 8000` (ou `python -m http.server 8000`).
5. Acesse `http://localhost:8000`.
6. Encerre com Ctrl+C.

O servidor HTTP local é necessário para que os módulos JavaScript, PDF.js e OCR carreguem corretamente. Não abra o HTML diretamente por `file://`.

## Limites desta etapa

Este pacote é uma prévia protegida pelo controle de acesso do GitHub, não um endereço público permanente. GitHub Pages é hospedagem pública para este repositório e não oferece, por si só, controle de acesso individual. Por isso, não será habilitado sem uma decisão explícita de tornar a interface acessível publicamente.

A interface não recebe configuração de endpoint produtivo. Os módulos CBS e RTC dependem de gateway, autenticação, CORS e infraestrutura de homologação próprios. O pacote não contém credenciais e não habilita chamadas à Receita Federal.

## Cuidados de teste

- Começar com dados fictícios ou anonimizados.
- Não inserir tokens, senhas ou segredos na interface.
- Não usar resultados para apropriação, retenção, liquidação ou pagamento.
- Conferir os campos extraídos de XML/PDF manualmente.
- A homologação fiscal depende de validação posterior dos cenários e das regras aplicáveis.
