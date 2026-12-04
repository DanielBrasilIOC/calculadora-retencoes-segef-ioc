# Motor oficial Receita Federal — release 1.7.3, commit fixado.
# A imagem compila/testa o código oficial e gera a base SQLite pelo Flyway.
FROM eclipse-temurin:25-jdk AS build
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*
WORKDIR /src
ARG RTC_COMMIT=0d4b073da96db8d015e50736d1552bbc7623224e
RUN git clone https://github.com/ReceitaFederal/calculadora-rtc-regime-regular.git . \
 && git checkout --detach "${RTC_COMMIT}"
RUN mkdir -p ./calculadora/db \
 && ./mvnw flyway:migrate -Dflyway.configFiles=./flyway/flyway-pro.conf --batch-mode --errors \
 && ./mvnw clean test jacoco:report --batch-mode --errors \
 && ./mvnw package -DskipTests --batch-mode --errors

FROM eclipse-temurin:25-jre
WORKDIR /opt/rtc
COPY --from=build /src/target/api-regime-geral.jar ./api-regime-geral.jar
COPY --from=build /src/calculadora/db/calculadora-pro.db ./calculadora/db/calculadora-pro.db
COPY --from=build /src/LICENSE ./LICENSE-RECEITA-MIT
ENV SPRING_PROFILES_ACTIVE=offline
ENV SERVER_PORT=8081
EXPOSE 8081
USER 10001:10001
ENTRYPOINT ["java","-XX:MaxRAMPercentage=75.0","-Dspring.profiles.active=offline","-jar","/opt/rtc/api-regime-geral.jar"]
