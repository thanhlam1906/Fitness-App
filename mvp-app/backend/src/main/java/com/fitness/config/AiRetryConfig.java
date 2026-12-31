package com.fitness.config;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fitness.assistant.service.AssistantService;
import com.fitness.assistant.service.tools.AssistantTools;
import com.fitness.assistant.service.tools.ToolCallLog;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.retry.TransientAiException;
import org.springframework.ai.retry.autoconfigure.SpringAiRetryProperties;
import org.springframework.ai.tool.execution.DefaultToolExecutionExceptionProcessor;
import org.springframework.ai.tool.execution.ToolExecutionExceptionProcessor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.retry.RetryCallback;
import org.springframework.retry.RetryContext;
import org.springframework.retry.RetryListener;
import org.springframework.retry.support.RetryTemplate;
import org.springframework.web.server.ResponseStatusException;

/**
 * Thay RetryTemplate của Spring AI (bean đó lùi khi đã có bean cùng kiểu). Bản gốc gửi lại cả khi quá giờ chờ đọc
 * (ResourceAccessException): production 12-31, OpenAI viết thực đơn quá 20 giây, gửi lại cũng quá, 43 giây sau người
 * dùng mới thấy "Trợ lý đang gián đoạn". Chậm thì gửi lại cũng chậm, nên chỉ gửi lại lỗi tạm OpenAI báo (5xx, 429).
 */
@Configuration
public class AiRetryConfig {

	private static final Logger log = LoggerFactory.getLogger(AiRetryConfig.class);

	@Bean
	public RetryTemplate retryTemplate(SpringAiRetryProperties properties) {
		return RetryTemplate.builder().maxAttempts(properties.getMaxAttempts()).retryOn(TransientAiException.class)
				.exponentialBackoff(properties.getBackoff().getInitialInterval(), properties.getBackoff().getMultiplier(),
						properties.getBackoff().getMaxInterval())
				.withListener(new RetryListener() {
					@Override
					public <T, E extends Throwable> void onError(RetryContext context, RetryCallback<T, E> callback,
							Throwable throwable) {
						log.warn("OpenAI lỗi lần {}: {}", context.getRetryCount(), throwable.toString());
					}
				})
				.build();
	}

	/**
	 * Thay bộ xử lý lỗi công cụ của Spring AI (cũng lùi khi đã có bean). Bản gốc trả lỗi về cho mô hình sửa, trừ lỗi
	 * checked thì ném thẳng ra: mô hình gửi đối số sai dạng JSON (eval 12-31 vòng 7, `"removeEntryIds([])"` trong danh
	 * sách ngày) thành 500 cho người dùng. Lỗi JSON thì báo mô hình gửi lại; lỗi khác giữ như bản gốc.
	 * Eval 12-31 vòng 17: mô hình gửi JSON hỏng liên tục, lượt kéo 19 phút. Lần gửi hỏng không vào công cụ nên không
	 * tính vào số lần thử, giờ của lượt: ghi vào lượt, đủ số lần thử hay hết giờ thì bảo dừng, vẫn gửi thì cắt lượt.
	 */
	@Bean
	public ToolExecutionExceptionProcessor toolExecutionExceptionProcessor(ToolCallLog toolCallLog) {
		ToolExecutionExceptionProcessor fallback = new DefaultToolExecutionExceptionProcessor(false);
		return ex -> {
			if (!(ex.getCause() instanceof JsonProcessingException)) {
				return fallback.process(ex);
			}
			String name = ex.getToolDefinition().name();
			toolCallLog.record(name, "đối số sai dạng JSON");
			// Lượt đã có thẻ thì giữ thẻ: bảo dừng là mô hình nói "chưa làm được" bên cạnh thẻ, cắt lượt là mất thẻ (soát 12-31).
			if (toolCallLog.card() != null) {
				return CARD_DONE;
			}
			long tries = toolCallLog.toolNames().stream().filter(name::equals).count();
			if (tries >= AssistantTools.MAX_PLAN_TRIES + JSON_EXTRA_TRIES) {
				log.warn("Mô hình gửi đối số {} sai dạng JSON {} lần, cắt lượt", name, tries);
				throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, AssistantService.UNAVAILABLE_MESSAGE);
			}
			if (tries >= AssistantTools.MAX_PLAN_TRIES || toolCallLog.turnMillis() > AssistantTools.PLAN_TIME_LIMIT_MS) {
				return TOOL_STOP;
			}
			String reply = "Đối số gửi sai dạng JSON: " + ex.getCause().getMessage() + ". Gửi lại đúng schema của công cụ.";
			// Như lỗi sửa được của proposeMealPlan: mô hình bỏ cuộc, viết thực đơn thành chữ thì còn được nhắc (soát 12-31).
			if ("proposeMealPlan".equals(name)) {
				toolCallLog.setPlanError(reply);
			}
			return reply;
		};
	}

	/** Số lần gửi hỏng thêm sau câu dừng trước khi cắt lượt: mô hình thường nghe câu dừng ngay. */
	static final int JSON_EXTRA_TRIES = 4;
	static final String TOOL_STOP = "Dừng: đã thử nhiều lần chưa được. KHÔNG gọi công cụ nữa. Nói người dùng chưa làm "
			+ "được lần này, mời nói cụ thể hơn. KHÔNG nói số nào.";
	static final String CARD_DONE = "Đã có thẻ ở lần gọi trước trong lượt này, KHÔNG gọi công cụ nữa. Trả lời người dùng "
			+ "theo kết quả lần đó.";
}
