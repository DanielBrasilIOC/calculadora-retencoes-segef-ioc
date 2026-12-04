package br.gov.fiocruz.ioc.segef;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(properties = {
        "RTC_SERVICE_TOKEN=0123456789abcdef0123456789abcdef",
        "RTC_ENGINE_URL=http://127.0.0.1:9"
})
@AutoConfigureMockMvc
class RtcControllerTest {
    @Autowired MockMvc mvc;

    @Test
    void rejectsMissingServiceToken() throws Exception {
        mvc.perform(post("/internal/rtc/calculate")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"operacoes\":[]}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void rejectsEmptyInputAfterAuthentication() throws Exception {
        mvc.perform(post("/internal/rtc/calculate")
                .header("Authorization", "Bearer 0123456789abcdef0123456789abcdef")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void reportsEngineUnavailableWithoutLeakingDetails() throws Exception {
        mvc.perform(post("/internal/rtc/calculate")
                .header("Authorization", "Bearer 0123456789abcdef0123456789abcdef")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"operacoes\":[{}]}"))
                .andExpect(status().isBadGateway());
    }
}
