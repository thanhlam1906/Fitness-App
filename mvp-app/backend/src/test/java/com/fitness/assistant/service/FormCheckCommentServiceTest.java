package com.fitness.assistant.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

/** Lưới chặn nhận xét của code (design-cham-form-chat-v1 §5.4), test thuần không cần Spring hay model. */
class FormCheckCommentServiceTest {

	private static final FormCheckFacts.CheckFact DEPTH = new FormCheckFacts.CheckFact(
			"Ngồi đủ sâu", "FAIL", "chưa đạt", 3, 118, "không quá 100°", "Hạ hông tới khi đùi song song sàn.");
	private static final FormCheckFacts.CheckFact TORSO = new FormCheckFacts.CheckFact(
			"Thân không đổ về trước", "PASS", "đạt", 2, 40, "không quá 50°", null);
	private static final List<FormCheckFacts.CheckFact> VALID = List.of(DEPTH, TORSO);
	private static final List<String> MISSING = List.of("Gối không chụm");
	private static final String GROUNDING = DEPTH + "\n" + TORSO;

	private static String guard(String answer) {
		return FormCheckCommentService.guard(answer, VALID, MISSING, GROUNDING, new NumberGuard());
	}

	@Test
	void nhanXetDung_giuNguyen() {
		String ok = "Bạn chưa ngồi đủ sâu ở rep 3. Hạ hông tới khi đùi song song sàn, thân giữ tốt.";
		assertThat(guard(ok)).isEqualTo(ok);
	}

	@Test
	void nhanXet_soBia_biThay() {
		assertThat(guard("Bạn nên hạ thêm 15 độ nữa.")).isEqualTo(FormCheckCommentService.COMMENT_FALLBACK);
	}

	@Test
	void nhanXet_nhacMucGocThieu_biThay() {
		assertThat(guard("Gối không chụm, rất tốt.")).isEqualTo(FormCheckCommentService.COMMENT_FALLBACK);
	}

	@Test
	void nhanXet_nhacMucGocThieu_khongDau_biThay() {
		assertThat(guard("goi khong chum la diem manh cua ban.")).isEqualTo(FormCheckCommentService.COMMENT_FALLBACK);
	}

	@Test
	void nhanXet_noiNguocVerdict_biThay() {
		assertThat(guard("Ngồi đủ sâu đạt, bạn làm tốt.")).isEqualTo(FormCheckCommentService.COMMENT_FALLBACK);
		assertThat(guard("Thân không đổ về trước chưa đạt.")).isEqualTo(FormCheckCommentService.COMMENT_FALLBACK);
	}

	@Test
	void nhanXet_tenMucTrongNgoac_noiNguoc_biThay() {
		// Chạy thật 11-30: LLM viết `Mục "Gối không chụm" chưa đạt` cho mục Đạt, dấu ngoặc làm lưới chặn bỏ lọt.
		assertThat(guard("Mục \"Thân không đổ về trước\" chưa đạt là điểm cần sửa."))
				.isEqualTo(FormCheckCommentService.COMMENT_FALLBACK);
		assertThat(guard("Mục “Ngồi đủ sâu” đã đạt.")).isEqualTo(FormCheckCommentService.COMMENT_FALLBACK);
	}

	@Test
	void moiMucDeuDat_maNoiChuaDat_biThay() {
		String answer = "Bạn còn một chỗ chưa đạt, chú ý giữ gối thẳng hướng mũi chân.";
		assertThat(FormCheckCommentService.guard(answer, List.of(TORSO), MISSING, GROUNDING, new NumberGuard()))
				.isEqualTo(FormCheckCommentService.COMMENT_FALLBACK);
	}

	@Test
	void nhanXet_markdownHoacDai_biThay() {
		assertThat(guard("**Ngồi sâu hơn**")).isEqualTo(FormCheckCommentService.COMMENT_FALLBACK);
		assertThat(guard("Hạ hông thấp hơn. ".repeat(40))).isEqualTo(FormCheckCommentService.COMMENT_FALLBACK);
	}
}
