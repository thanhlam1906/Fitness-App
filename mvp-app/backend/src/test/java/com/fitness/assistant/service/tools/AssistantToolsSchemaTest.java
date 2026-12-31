package com.fitness.assistant.service.tools;

import static org.assertj.core.api.Assertions.assertThat;

import java.lang.reflect.Method;
import java.util.Arrays;
import org.junit.jupiter.api.Test;
import org.springframework.ai.util.json.schema.JsonSchemaGenerator;

class AssistantToolsSchemaTest {

	/**
	 * Eval 12-31 vòng 7, 17, 18, 20, 23: mọi lần mô hình gửi JSON hỏng đều hỏng ở trường bỏ món viết SAU danh sách bữa
	 * vừa đóng ("removeEntryIds([])", đổi tên "remove" vẫn hỏng ngay sau tên), có lượt lặp tới 19 phút. Lược đồ xếp trường
	 * theo chữ cái, tên "drop" đứng trước "meals" nên mô hình viết nó trước khi mở danh sách bữa.
	 */
	@Test
	void proposeMealPlan_truongBoMonTruocDanhSachBua() {
		Method propose = Arrays.stream(AssistantTools.class.getMethods())
				.filter(m -> m.getName().equals("proposeMealPlan")).findFirst().orElseThrow();

		String schema = JsonSchemaGenerator.generateForMethodInput(propose);

		assertThat(schema.indexOf("\"drop\"")).isPositive().isLessThan(schema.indexOf("\"meals\""));
	}
}
