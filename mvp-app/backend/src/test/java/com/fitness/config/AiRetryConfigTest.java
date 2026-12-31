package com.fitness.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.core.JsonParseException;
import com.fasterxml.jackson.core.JsonParser;
import java.io.IOException;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.ai.retry.TransientAiException;
import org.springframework.ai.tool.definition.ToolDefinition;
import org.springframework.ai.tool.execution.ToolExecutionException;
import org.springframework.ai.tool.execution.ToolExecutionExceptionProcessor;
import org.springframework.ai.retry.autoconfigure.SpringAiRetryProperties;
import org.springframework.retry.support.RetryTemplate;
import org.springframework.web.client.ResourceAccessException;

class AiRetryConfigTest {

	private final RetryTemplate retry = new AiRetryConfig().retryTemplate(props());

	private static SpringAiRetryProperties props() {
		SpringAiRetryProperties p = new SpringAiRetryProperties();
		p.setMaxAttempts(2);
		p.getBackoff().setInitialInterval(Duration.ofMillis(1));
		p.getBackoff().setMaxInterval(Duration.ofMillis(2));
		return p;
	}

	/** Production 12-31: OpenAI viết thực đơn quá 20 giây, gửi lại cũng quá, 43 giây sau người dùng mới thấy lỗi. */
	@Test
	void quaGioCho_khongGuiLai() {
		AtomicInteger calls = new AtomicInteger();

		assertThatThrownBy(() -> retry.execute(c -> {
			calls.incrementAndGet();
			throw new ResourceAccessException("I/O error: Request cancelled");
		})).isInstanceOf(ResourceAccessException.class);

		assertThat(calls).hasValue(1);
	}

	@Test
	void loiTamCuaOpenAi_guiLaiMotLan() {
		AtomicInteger calls = new AtomicInteger();

		assertThatThrownBy(() -> retry.execute(c -> {
			calls.incrementAndGet();
			throw new TransientAiException("503 Service Unavailable");
		})).isInstanceOf(TransientAiException.class);

		assertThat(calls).hasValue(2);
	}

	private final com.fitness.assistant.service.tools.ToolCallLog log = new com.fitness.assistant.service.tools.ToolCallLog();
	private final ToolExecutionExceptionProcessor tools = new AiRetryConfig().toolExecutionExceptionProcessor(log);

	private static ToolExecutionException toolError(Throwable cause) {
		return new ToolExecutionException(ToolDefinition.builder().name("proposeMealPlan").description("x")
				.inputSchema("{}").build(), cause);
	}

	/** Eval 12-31 vòng 7: mô hình gửi đối số sai dạng JSON, Spring AI ném thẳng ra thành 500 thay vì báo mô hình sửa. */
	@Test
	void doiSoSaiDangJson_baoLaiChoMoHinh() {
		String reply = tools.process(toolError(new JsonParseException((JsonParser) null,
				"Cannot construct instance of PlanDay from String value ('removeEntryIds([])')")));

		assertThat(reply).contains("removeEntryIds([])").contains("JSON");
	}

	/**
	 * Eval 12-31 vòng 17: mô hình gửi JSON hỏng liên tục, lượt kéo 19 phút. Lần gửi hỏng không vào proposeMealPlan nên
	 * không tính vào số lần thử: giờ tính, đủ số lần thì bảo dừng, vẫn gửi thì cắt lượt.
	 */
	@Test
	void doiSoSaiNhieuLan_baoDungRoiCatLuot() {
		ToolExecutionException bad = toolError(new JsonParseException((JsonParser) null, "removeEntryIds=[]}]}"));
		for (int i = 1; i < 8; i++) {
			assertThat(tools.process(bad)).contains("JSON");
		}

		assertThat(tools.process(bad)).startsWith("Dừng");
		assertThat(log.toolNames()).hasSize(8).containsOnly("proposeMealPlan");
		for (int i = 9; i < 12; i++) {
			tools.process(bad);
		}
		assertThatThrownBy(() -> tools.process(bad))
				.isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
		log.clear();
	}

	/** Soát 12-31: gửi JSON hỏng một lần rồi viết thực đơn thành chữ thì vẫn được nhắc lên thẻ, không mất thẻ. */
	@Test
	void doiSoSaiMotLan_giuDeNhac() {
		log.markPlanContext();

		tools.process(toolError(new JsonParseException((JsonParser) null, "drop([])")));

		assertThat(log.planErrorWithoutCard()).contains("JSON");
		log.clear();
	}

	/** Soát 12-31: đã có thẻ mà mô hình còn gửi JSON hỏng thì không bảo nói "chưa làm được", không cắt lượt mất thẻ. */
	@Test
	void daCoThe_doiSoSai_khongDungKhongCat() {
		log.recordCard(new com.fitness.assistant.dto.CardResponse(com.fitness.assistant.dto.CardResponse.MEAL_PLAN, null,
				null, null, null, null, null, null));
		ToolExecutionException bad = toolError(new JsonParseException((JsonParser) null, "drop([])"));

		for (int i = 0; i < 12; i++) {
			assertThat(tools.process(bad)).contains("Đã có thẻ");
		}
		log.clear();
	}

	@Test
	void loiKhac_giuNhuSpringAi() {
		assertThat(tools.process(toolError(new IllegalArgumentException("Mã món M99 không có")))).contains("M99");
		assertThatThrownBy(() -> tools.process(toolError(new IOException("hỏng đĩa"))))
				.isInstanceOf(ToolExecutionException.class);
	}
}
