# syntax=docker/dockerfile:1
#
# Render has no native Java runtime, so the Spring Boot backend ships as a
# container. Multi-stage: build the fat jar with Maven + JDK 21, then run it on
# a slim JRE.
#
# `mvn` is used rather than the repo's ./mvnw because this base image already
# provides Maven 3.9 (matching .mvn/wrapper/maven-wrapper.properties), and the
# wrapper's `only-script` distribution type would need curl/wget/unzip added to
# the image just to re-download the same version.

# ---- build ----
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build

# Dependencies first, on their own layer, so app-code changes don't re-download.
COPY pom.xml .
RUN mvn -B -q dependency:go-offline

COPY src/ src/
RUN mvn -B -DskipTests package

# ---- run ----
FROM eclipse-temurin:21-jre AS run
WORKDIR /app

# Spring Boot repackage output is <artifactId>-<version>.jar (pom.xml sets no
# <finalName>): backend-0.0.1-SNAPSHOT.jar.
COPY --from=build /build/target/backend-0.0.1-SNAPSHOT.jar app.jar

# Render provides $PORT and expects the app to listen on it;
# application.properties maps it to server.port (falls back to 8080 locally).
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
