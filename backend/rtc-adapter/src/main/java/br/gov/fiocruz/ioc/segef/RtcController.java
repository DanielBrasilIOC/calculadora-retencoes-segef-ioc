package br.gov.fiocruz.ioc.segef;

import com.fasterxml.jackson.databind.JsonNode;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

@RestController
@RequestMapping("/internal/rtc")
public class RtcController {
    private final RestClient client;
    private final byte[] expectedToken;

    public RtcController(
            @Value("${RTC_SERVICE_TOKEN:}") String serviceToken,
            @Value("${RTC_SERVICE_TOKEN_FILE:}") String serviceTokenFile,
            @Value("${RTC_ENGINE_URL:http://rtc-engine:8081}") String engineUrl) {
        String resolvedToken = resolveToken(serviceToken, serviceTokenFile);
        if (resolvedToken.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalStateException("RTC_SERVICE_TOKEN must contain at least 32 bytes");
        }
        this.expectedToken = resolvedToken.getBytes(StandardCharsets.UTF_8);
        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build();
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(Duration.ofSeconds(30));
        this.client = RestClient.builder()
                .baseUrl(engineUrl.replaceAll("/+$", "") + "/api/calculadora")
                .requestFactory(requestFactory)
                .build();
    }

    @PostMapping(value = "/calculate", consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<?> calculate(
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
            @RequestBody JsonNode input) {
        if (!authorized(authorization)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(new ErrorResponse("UNAUTHORIZED", "Autenticação de serviço inválida."));
        }
        if (input == null || !input.isObject() || input.size() == 0) {
            return ResponseEntity.badRequest()
                    .body(new ErrorResponse("INVALID_INPUT", "Envie um objeto JSON de operação RTC."));
        }
        try {
            JsonNode result = client.post()
                    .uri("/observabilidade/regime-geral")
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(input)
                    .retrieve()
                    .body(JsonNode.class);
            if (result == null || !result.isObject()) {
                return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                        .body(new ErrorResponse("ENGINE_INVALID_RESPONSE", "O motor RTC retornou resposta inválida."));
            }
            return ResponseEntity.ok(result);
        } catch (RestClientException ex) {
            // Não registrar payload fiscal, URL interna ou mensagem técnica do motor.
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .body(new ErrorResponse("ENGINE_UNAVAILABLE", "Não foi possível obter resposta do motor RTC."));
        }
    }

    private static String resolveToken(String token, String tokenFile) {
        if (tokenFile != null && !tokenFile.isBlank()) {
            try {
                return Files.readString(Path.of(tokenFile), StandardCharsets.UTF_8).stripTrailing();
            } catch (Exception ex) {
                throw new IllegalStateException("RTC service token file is unavailable");
            }
        }
        return token == null ? "" : token;
    }

    private boolean authorized(String authorization) {
        if (authorization == null || !authorization.startsWith("Bearer ")) return false;
        byte[] supplied = authorization.substring(7).getBytes(StandardCharsets.UTF_8);
        return MessageDigest.isEqual(expectedToken, supplied);
    }

    public record ErrorResponse(String error, String message) {}
}
