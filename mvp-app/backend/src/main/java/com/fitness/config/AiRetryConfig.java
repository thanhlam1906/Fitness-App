package com.fitness.config;

import com.fasterxml.jackson.core.JsonProcessingException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.retry.TransientAiException;
import org.springframework.ai.retry.autoconfigure.SpringAiRetryProperties;
import org.springframework.ai.tool.execution.DefaultToolExecutionExceptionProcessor;
import org.springframework.ai.tool.execution.ToolExecutionExceptionProcessor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.retry.RetryCallback;
import org.springframework.retry.RetryContext;
import org.springframework.retry.RetryListener;
import org.springframework.retry.support.RetryTemplate;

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
	 */
	@Bean
	public ToolExecutionExceptionProcessor toolExecutionExceptionProcessor() {
		ToolExecutionExceptionProcessor fallback = new DefaultToolExecutionExceptionProcessor(false);
		return ex -> ex.getCause() instanceof JsonProcessingException
				? "Đối số gửi sai dạng JSON: " + ex.getCause().getMessage() + ". Gửi lại đúng schema của công cụ."
				: fallback.process(ex);
	}
}
