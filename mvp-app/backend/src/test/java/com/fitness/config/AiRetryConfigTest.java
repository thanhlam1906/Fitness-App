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

	private final ToolExecutionExceptionProcessor tools = new AiRetryConfig().toolExecutionExceptionProcessor();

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

	@Test
	void loiKhac_giuNhuSpringAi() {
		assertThat(tools.process(toolError(new IllegalArgumentException("Mã món M99 không có")))).contains("M99");
		assertThatThrownBy(() -> tools.process(toolError(new IOException("hỏng đĩa"))))
				.isInstanceOf(ToolExecutionException.class);
	}
}
