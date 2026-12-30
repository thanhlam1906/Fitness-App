package com.fitness.assistant.service.tools;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class ToolCallLogTest {

	/** Soát cuối: thẻ 7 ngày ghi vài chục UUID làm căn cứ, gần như mọi số 1-3 chữ số qua được NumberGuard. */
	@Test
	void record_boUuid_khoiCanCuSo() {
		ToolCallLog log = new ToolCallLog();
		log.record("proposeMealPlan", "Phở bò 450 calo, foodId=123e4567-e89b-12d3-a456-426614174000");

		assertThat(log.contextText()).contains("450").doesNotContain("4567").doesNotContain("426614174000");
		log.clear();
	}
}
