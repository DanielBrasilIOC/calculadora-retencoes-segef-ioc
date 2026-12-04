FROM eclipse-temurin:25-jdk AS build
WORKDIR /src
COPY pom.xml .
COPY src ./src
RUN apt-get update && apt-get install -y --no-install-recommends maven && rm -rf /var/lib/apt/lists/* \
 && mvn -B -DskipTests package

FROM eclipse-temurin:25-jre
WORKDIR /opt/rtc-adapter
COPY --from=build /src/target/rtc-auth-adapter-0.1.0.jar ./app.jar
ENV SERVER_PORT=8080
EXPOSE 8080
USER 10001:10001
ENTRYPOINT ["java","-XX:MaxRAMPercentage=75.0","-jar","/opt/rtc-adapter/app.jar"]
