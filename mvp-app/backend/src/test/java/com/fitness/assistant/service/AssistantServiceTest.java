package com.fitness.assistant.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.assistant.dto.ExerciseCardResponse;
import com.fitness.assistant.entity.AssistantMessage;
import com.fitness.assistant.service.retrieval.FtsRetriever;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Test thuần cho AssistantService.classify — không cần Postgres/Spring, để kiểm nhanh khi sửa
 * chỗ này. Nguồn: người dùng báo "chatbot bịa nguồn" — hỏi lịch tập (trả lời bằng tool
 * getSchedule) vẫn hiện "Nguồn: ..." của chunk tìm được song song, dù model không đọc nó.
 * Sau đó phát hiện thêm hai ca ngược nhau: câu "không có trong tài liệu" vẫn hiện nguồn, và câu
 * hỏi nửa tool nửa kiến thức thì mất hẳn nguồn dù có trích thật.
 *
 * Vòng review đầu (đếm từ rời, ngưỡng 3) bị chỉ ra là sai: tiếng Việt mỗi âm tiết một token, chunk
 * thật dài 200–3200 ký tự nên trùng ngẫu nhiên với từ phổ biến trong domain là chuyện thường — đo
 * trên corpus thật cho thấy câu trả lời thuần tool vẫn khớp 28–47/94 chunk. REAL_CHUNK dưới đây
 * chép nguyên một đoạn của content/corpus/bai-3.md để test bắt được đúng lỗi đó (chunk một câu
 * ngắn kiểu cũ không đủ dài để lộ ra).
 */
class AssistantServiceTest {

	// content/corpus/bai-3.md, mục "Cái nhìn tổng quan" — nguyên văn, không rút gọn.
	private static final String REAL_CONTENT = """
			Trong strength training, volume (tổng số reps), intensity (mức tạ/load) và effort \
			(sự cố gắng) đều liên quan tới nhau ảnh hưởng đến kích thích tập luyện. Mối tương \
			quan này giúp chúng ta hiểu được số reps một vận động viên có thể làm được ở một mức \
			intensity (% 1RM). Ví dụ: 5 reps ở 80% 1RM = RPE 7, 5 reps ở RPE 7 = 80% 1RM, 80% 1RM \
			to RPE 7 = 5 reps.""";
	private static final FtsRetriever.Chunk REAL_CHUNK = new FtsRetriever.Chunk(
			UUID.randomUUID(), "Bài 3: Theo dõi dữ liệu (data-driven) Volume và Intensity",
			"Cái nhìn tổng quan", REAL_CONTENT);

	private static FtsRetriever.Chunk chunk(String title, String content) {
		return new FtsRetriever.Chunk(UUID.randomUUID(), title, "heading", content);
	}

	@Test
	void toolAnswer_notCitingChunk_hasNoSourceTitles_evenThoughChunkWasFound() {
		// Đúng ca gốc: hỏi lịch tập, trả lời hoàn toàn bằng tool, chunk RPE tìm được không liên
		// quan gì tới câu trả lời — không được hiện "Nguồn", dù trùng vài âm tiết phổ biến
		// (buổi, tuần, tập...) với REAL_CHUNK.
		String answer = "Trong 4 tuần qua, bạn chưa bắt đầu buổi tập nào và không có khối lượng "
				+ "nâng nào được ghi nhận. RPE trung bình mỗi buổi không có dữ liệu.";

		AssistantService.Classification c =
				AssistantService.classify(answer, List.of("getProgressSummary"), List.of(REAL_CHUNK));

		assertThat(c.intent()).isEqualTo("B");
		assertThat(c.sourceTitles()).isEmpty();
	}

	@Test
	void knowledgeAnswer_sayingNoInfoInDocs_hasNoSourceTitles_evenThoughChunkWasFound() {
		// Model đã trả lời đúng "không có trong tài liệu" (§8) — cả cụm mẫu câu lẫn chủ đề đều
		// không phải chép lại từ REAL_CHUNK.
		String answer = "Không có thông tin trong tài liệu về số giờ ngủ cần thiết để phục hồi.";

		AssistantService.Classification c = AssistantService.classify(answer, List.of(), List.of(REAL_CHUNK));

		assertThat(c.intent()).isEqualTo("A");
		assertThat(c.sourceTitles()).isEmpty();
	}

	@Test
	void knowledgeAnswer_citingChunk_showsItsTitle() {
		// Chép lại đúng câu ví dụ của REAL_CHUNK — trích dẫn thật.
		String answer = "Theo tài liệu, ví dụ 5 reps ở 80% 1RM = RPE 7 minh hoạ cho mối quan hệ này.";

		AssistantService.Classification c = AssistantService.classify(answer, List.of(), List.of(REAL_CHUNK));

		assertThat(c.intent()).isEqualTo("A");
		assertThat(c.sourceTitles()).containsExactly("Bài 3: Theo dõi dữ liệu (data-driven) Volume và Intensity");
	}

	@Test
	void toolAnswer_alsoCitingChunk_stillShowsItsTitle() {
		// Câu hỏi nửa tool nửa kiến thức: có gọi tool NHƯNG câu trả lời cũng chép lại thật từ chunk.
		String answer = "Tuần này bạn có 3 buổi. Ngoài ra, ví dụ 5 reps ở 80% 1RM = RPE 7 minh hoạ "
				+ "mối quan hệ giữa intensity và RPE.";

		AssistantService.Classification c =
				AssistantService.classify(answer, List.of("getSchedule"), List.of(REAL_CHUNK));

		assertThat(c.intent()).isEqualTo("B");
		assertThat(c.sourceTitles()).containsExactly("Bài 3: Theo dõi dữ liệu (data-driven) Volume và Intensity");
	}

	@Test
	void distinctTitles_keptOnce_inFirstSeenOrder() {
		String answer = "Theo tài liệu, ví dụ 5 reps ở 80% 1RM = RPE 7 minh hoạ cho mối quan hệ này.";
		FtsRetriever.Chunk sameDocDifferentHeading = new FtsRetriever.Chunk(
				UUID.randomUUID(), REAL_CHUNK.documentTitle(), "heading khác", REAL_CONTENT);

		AssistantService.Classification c = AssistantService.classify(
				answer, List.of(), List.of(REAL_CHUNK, sameDocDifferentHeading, chunk("Bài khác", "nội dung khác")));

		assertThat(c.sourceTitles()).containsExactly(REAL_CHUNK.documentTitle());
	}

	@Test
	void shortAnswer_underShingleLength_isNeverCited() {
		AssistantService.Classification c = AssistantService.classify("RPE 7.", List.of(), List.of(REAL_CHUNK));

		assertThat(c.sourceTitles()).isEmpty();
	}

	@Test
	void citedChunks_areReturnedById_uncitedAreNot() {
		FtsRetriever.Chunk other = chunk("Tài liệu khác",
				"Ngủ đủ giấc giúp cơ phục hồi sau buổi tập nặng và giữ sức cho tuần sau.");
		String answer = "Theo tài liệu, mối tương quan này giúp chúng ta hiểu được số reps một vận động viên "
				+ "có thể làm được ở một mức intensity.";

		AssistantService.Classification c =
				AssistantService.classify(answer, List.of(), List.of(REAL_CHUNK, other));

		assertThat(c.citedChunkIds()).containsExactly(REAL_CHUNK.id());
	}

	@Test
	void noToolNoChunk_isUnknown_withoutSourceTitles() {
		AssistantService.Classification c = AssistantService.classify("Không rõ.", List.of(), List.of());

		assertThat(c.intent()).isEqualTo("UNKNOWN");
		assertThat(c.sourceTitles()).isEmpty();
	}

	@Test
	void dateAnchors_weekStartsMonday_monthsRollOverYear() {
		// Thứ 6 2/10/2026 — ca lỗi thật: model tự tính "tuần sau" ra 9/10–15/10.
		String friday = AssistantService.dateAnchors(LocalDate.of(2026, 10, 2));
		assertThat(friday).contains("hôm nay Thứ 6, 2/10/2026 = 2026-10-02")
				.contains("tuần này 2026-09-28 → 2026-10-04")
				.contains("tuần sau 2026-10-05 → 2026-10-11")
				.contains("tuần trước 2026-09-21 → 2026-09-27")
				.contains("tháng này 2026-10-01 → 2026-10-31");

		String sunday = AssistantService.dateAnchors(LocalDate.of(2026, 12, 6));
		assertThat(sunday).contains("Chủ nhật, 6/12/2026")
				.contains("tuần này 2026-11-30 → 2026-12-06")
				.contains("tháng sau 2027-01-01 → 2027-01-31");
	}

	// ── answerWithCards: lưới an toàn khi model chép các bước ra câu trả lời có thẻ ──

	private static final String STEP = "Khuỷu tay chếch về sau khoảng 45 độ so với thân người.";

	private static ExerciseCardResponse card(String nameEn) {
		return new ExerciseCardResponse("slug-" + nameEn, nameEn, List.of(), List.of(), List.of(STEP, "Hạ"), List.of(), null);
	}

	@Test
	void answerWithCards_cauNganKhongChepBuoc_giuNguyen() {
		String answer = "Đây là cách tập Push-up, bạn xem thẻ bên dưới nhé.";

		assertThat(AssistantService.answerWithCards(answer, List.of(card("Push-up")))).isEqualTo(answer);
	}

	@Test
	void answerWithCards_khongCoThe_giuNguyen_kheCaCauDaiVaMarkdown() {
		String answer = "**" + "x".repeat(AssistantService.MAX_CARD_ANSWER_CHARS + 1);

		assertThat(AssistantService.answerWithCards(answer, List.of())).isEqualTo(answer);
	}

	@Test
	void answerWithCards_quaDai_thayBangCauMauMotThe() {
		String answer = "a".repeat(AssistantService.MAX_CARD_ANSWER_CHARS + 1);

		assertThat(AssistantService.answerWithCards(answer, List.of(card("Push-up"))))
				.isEqualTo("Đây là cách tập Push-up. Xem ảnh động và các bước bên dưới.");
		assertThat(AssistantService.answerWithCards("a".repeat(AssistantService.MAX_CARD_ANSWER_CHARS),
				List.of(card("Push-up")))).hasSize(AssistantService.MAX_CARD_ANSWER_CHARS); // đúng ngưỡng thì giữ
	}

	@Test
	void answerWithCards_chepNguyenMotBuoc_thayBangCauMau() {
		String answer = "Bài này tập thế này: " + STEP + " Chúc bạn tập tốt.";

		assertThat(AssistantService.answerWithCards(answer, List.of(card("Push-up"))))
				.isEqualTo("Đây là cách tập Push-up. Xem ảnh động và các bước bên dưới.");
	}

	@Test
	void answerWithCards_buocNganDuoiMuoiLamKyTu_khongTinhLaChep() {
		// Bước "Hạ" chỉ 2 ký tự: câu nào cũng chứa nó, không được vì thế mà bị thay.
		String answer = "Hạ người từ từ rồi đẩy lên, xem thẻ bên dưới.";

		assertThat(AssistantService.answerWithCards(answer, List.of(card("Push-up")))).isEqualTo(answer);
	}

	@Test
	void answerWithCards_coMarkdown_thayBangCauMau() {
		assertThat(AssistantService.answerWithCards("Đây là **Push-up**.", List.of(card("Push-up"))))
				.isEqualTo("Đây là cách tập Push-up. Xem ảnh động và các bước bên dưới.");
	}

	@Test
	void answerWithCards_xuongDongThanhDanhSach_thayBangCauMau() {
		// 11-03 thử thật: "Có 3 bài gần tên ...:\n\n1. ...\n2. ..." — ngắn, không "**", vẫn là danh sách.
		String answer = "Có 3 bài gần tên \"cable crossover\":\n\n1. A\n2. B\n3. C";

		assertThat(AssistantService.answerWithCards(answer, List.of(card("A"), card("B"), card("C"))))
				.isEqualTo("Có 3 bài gần với tên bạn hỏi. Bấm vào một bài để xem cách tập.");
	}

	@Test
	void answerWithCards_nhieuThe_cauMauNoiSoBai() {
		List<ExerciseCardResponse> cards = List.of(card("A"), card("B"), card("C"));

		assertThat(AssistantService.answerWithCards("**x**", cards))
				.isEqualTo("Có 3 bài gần với tên bạn hỏi. Bấm vào một bài để xem cách tập.");
	}

	// ── withoutCardCount: chỉ cụm "<số thẻ> bài" thôi căn cứ, không phải mọi số trùng số thẻ ──

	@Test
	void withoutCardCount_boCumSoTheBai_giuSoKhac() {
		List<ExerciseCardResponse> cards = List.of(card("A"), card("B"), card("C"));

		assertThat(AssistantService.withoutCardCount("Có 3 bài gần tên bạn hỏi.", cards))
				.isEqualTo("Có bài gần tên bạn hỏi.");
		assertThat(AssistantService.withoutCardCount("Nên tập 3 hiệp.", cards)).isEqualTo("Nên tập 3 hiệp.");
		// Số dính vào "3" là số khác, giữ nguyên để guard soi.
		assertThat(AssistantService.withoutCardCount("Có 13 bài, 2.3 bài, 4 bài.", cards))
				.isEqualTo("Có 13 bài, 2.3 bài, 4 bài.");
	}

	@Test
	void withoutCardCount_khongCoThe_giuNguyen() {
		assertThat(AssistantService.withoutCardCount("Có 0 bài.", List.of())).isEqualTo("Có 0 bài.");
	}

	/** Tin gửi ảnh không kèm chữ (design-thuc-don-v1 §8.1): model phải biết lượt đó là gửi ảnh món ăn, không phải video. */
	@Test
	void lichSu_tinAnhTrong_ghiLaGuiAnh() {
		AssistantMessage photo = new AssistantMessage(UUID.randomUUID(), UUID.randomUUID(), "USER", "");
		photo.setCards("{\"kind\":\"PHOTO\"}");
		AssistantMessage video = new AssistantMessage(UUID.randomUUID(), UUID.randomUUID(), "USER", "");
		video.setCards("{\"kind\":\"VIDEOS\",\"count\":1}");

		assertThat(AssistantService.toPromptMessages(List.of(photo, video)))
				.extracting(m -> m.getText()).containsExactly("(Gửi ảnh món ăn)", "(Gửi video chấm form)");
	}
}
