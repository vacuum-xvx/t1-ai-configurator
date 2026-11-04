# Этап сборки
FROM eclipse-temurin:25-jdk AS build

WORKDIR /app
COPY . .

RUN --mount=type=cache,target=/root/.gradle ./gradlew bootJar --no-daemon -x test

# Этап запуска
FROM eclipse-temurin:25-jre-alpine

WORKDIR /app
COPY --from=build /app/build/libs/backend-0.0.1-SNAPSHOT.jar app.jar
ENV SERVER_PORT=8080 MANAGEMENT_SERVER_PORT=8081
USER 10001:10001

EXPOSE 8080 8081
HEALTHCHECK CMD wget -qO- http://localhost:8081/actuator/health || exit 1
ENTRYPOINT ["java", "-jar", "app.jar"]