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

	/**
	 * proposeMealPlan thôi gửi lại khi lượt đã quá giờ (soát hiệu năng 12-31). Tomcat dùng lại luồng, nên dọn lượt xong
	 * mà còn giờ cũ thì lượt sau trên cùng luồng bị dừng ngay.
	 */
	@Test
	void turnMillis_tinhTuLucCoCauHoi_veKhongSauKhiDon() throws InterruptedException {
		ToolCallLog log = new ToolCallLog();
		assertThat(log.turnMillis()).isZero();

		log.setQuestion("lên thực đơn cả tuần");
		Thread.sleep(30);
		assertThat(log.turnMillis()).isGreaterThanOrEqualTo(30);

		log.clear();
		assertThat(log.turnMillis()).isZero();
	}
}
