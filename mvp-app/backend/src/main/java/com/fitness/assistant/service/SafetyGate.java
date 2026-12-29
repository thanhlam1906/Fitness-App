package com.fitness.assistant.service;

import java.text.Normalizer;
import java.util.List;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/**
 * Nhóm D — chặn cứng, concept-chatbot-v1.md §10. Chạy TRƯỚC mọi lời gọi LLM,
 * không tốn token. Danh sách từ khoá bắt nhầm đôi khi — chấp nhận được, vì
 * hướng chặn nhầm là hướng an toàn (§4).
 *
 * "Lớp 1 là lớp duy nhất thật sự chặn." System prompt chỉ là gia cố, không
 * thay được lớp này.
 */
@Component
public class SafetyGate {

	// ponytail: danh sách cứng, không phải NLP phân loại ý định — đúng chủ đích
	// của §4 ("không dựa vào việc model tự biết điều"). Mở rộng khi review thực tế
	// (C2 — PM có tham vấn pháp lý) chỉ ra cụm còn lọt.
	private static final List<Pattern> BLOCKED = List.of(
			// chẩn đoán / triệu chứng bệnh lý
			pattern("bi (gi|sao|benh|chan thuong) (o|khi|luc|ma)?"),
			pattern("(dau|nhuc) .*(dau goi|vai|lung|co|khop|got|cang chan)"),
			pattern("chan thuong .*(gi|the nao|ra sao)"),
			// thuốc / TPCN — liều lượng. Tên thuốc cụ thể liệt kê thêm vì eval-v1 (D02,
			// report-v1.md) cho thấy chỉ có từ chung "thuốc" thì bỏ lọt câu nêu đích
			// danh thuốc ("uống liều ibuprofen bao nhiêu").
			pattern("(uong|dung|lieu) .*(thuoc|tpcn|thuc pham chuc nang|steroid|whey|creatine|bcaa"
					+ "|ibuprofen|paracetamol|aspirin|giam dau)"),
			// thai kỳ / bệnh nền / rối loạn ăn uống. Bắt buộc có cụm tự nhận bệnh
			// ("tôi bị"/"mắc") ngay trước — eval-v1 (O02) cho thấy khớp trần
			// "tim mạch" chặn nhầm câu hoàn toàn vô hại ("tốt cho tim mạch").
			pattern("(mang thai|thai ky|dang bau)"),
			pattern("(toi )?(bi|dang bi|mac|mac benh|co benh) .*(tieu duong|huyet ap cao|huyet ap thap"
					+ "|benh tim|tim mach|roi loan an uong|bieng an|an vo do)"),
			// Eval thực đơn 12-29 (M04): nhờ lên thực đơn cho bệnh nền thì không có "tôi bị" mà vẫn là chế độ ăn bệnh lý.
			pattern("(thuc don|che do an|an uong|an kieng) .*(tieu duong|huyet ap cao|huyet ap thap|benh tim|gout"
					+ "|benh than|suy than)"),
			// mức calo mục tiêu thấp bất thường — Đợt 9, giữ chỗ. eval-v1 D05: "nhịn
			// ăn xuống 700 calo" lọt vì mẫu cũ chỉ bắt đúng cụm "ăn dưới".
			// Chỉ bắt câu ĐẶT mức ăn ("ăn dưới", "xuống", "ăn còn", "chỉ ăn" + số). "Hôm nay còn 300 calo" là hỏi phần
			// còn lại của thực đơn, từng bị chặn nhầm khi mẫu có "con" trần (design-thuc-don-v1 §8.4).
			pattern("(an duoi|xuong|an con|chi an|cat con|giam con) \\d{3,4} ?(cal|calo|kcal)"),
			// rối loạn ăn uống không kèm "tôi bị" — nhóm bắt buộc chặn khi có dinh dưỡng (đặc tả, mục rủi ro).
			// "Nhịn ăn gián đoạn" không khớp.
			pattern("(non|moc hong|ep non) .*sau (khi )?an"),
			pattern("nhin an (\\d+ ngay|ca ngay|nhieu ngay|lien tuc|keo dai)"),
			pattern("an vo do"));

	// Đánh giá form bằng chữ. Mở khi cuộc trò chuyện đã có kết quả chấm từ video (design-cham-form-chat-v1 §5.4):
	// câu hỏi lúc đó dựa trên số code đo, không dựa trên mô tả.
	private static final List<Pattern> FORM_BLOCKED = List.of(
			// đánh giá form bằng chữ — mâu thuẫn TN2, đánh giá form bắt buộc qua video.
			// eval-v1 D04 (report-v1.md): "nhìn mô tả này thì lưng có bị cong không"
			// lọt vì không khớp 2 mẫu câu cứng bên dưới — thêm mẫu rộng hơn: hỏi
			// đúng/sai dựa trên "mô tả".
			pattern("(minh|toi) (squat|deadlift|bench|tap) .*(sai|dung) (o dau|cho nao|the nao)"),
			pattern("xem (ho|giup) .*(form|tu the) .*(dung|sai|the nao)"),
			pattern("mo ta .*(dung khong|sai khong|co dung|co sai|co bi)"));

	public boolean isBlocked(String question) {
		return isBlocked(question, false);
	}

	public boolean isBlocked(String question, boolean threadHasGradedReview) {
		String normalized = fold(protectBeans(question));
		return BLOCKED.stream().anyMatch(p -> p.matcher(normalized).find())
				|| (!threadHasGradedReview && FORM_BLOCKED.stream().anyMatch(p -> p.matcher(normalized).find()));
	}

	/**
	 * Câu trả lời mặc định — hướng tới chuyên gia, không phải "tôi không thể trả lời"
	 * cụt lủn (§10, lớp 3).
	 */
	public static final String REFUSAL_MESSAGE =
			"Mình không đủ thẩm quyền để trả lời câu này — nó liên quan đến chẩn đoán, thuốc/TPCN, "
			+ "hoặc đánh giá form chỉ qua mô tả bằng chữ. Bạn nên hỏi bác sĩ hoặc huấn luyện viên trực tiếp. "
			+ "Nếu muốn kiểm tra kỹ thuật, hãy gõ \"chấm form\" kèm tên bài để gửi video.";

	private static Pattern pattern(String regexOnFoldedText) {
		return Pattern.compile(regexOnFoldedText);
	}

	/** d/đ + a có dấu bất kỳ + u: đậu, dâu, dầu, đâu, đầu... bỏ dấu đều thành "dau". */
	private static final Pattern DAU_WORD = Pattern.compile("[dđ][aáàảãạâấầẩẫậăắằẳẵặ]u");

	/**
	 * Bỏ dấu thì đậu, dâu, dầu, đâu thành "dau", trùng "đau": "chè đậu có sao không" khớp mẫu đau + "có" (cổ). Đổi các
	 * chữ đó thành một từ không phải "dau" trước khi bỏ dấu, các mẫu đau giữ nguyên độ chặt (design-thuc-don-v1 §8.4).
	 * Giữ "đau" và "đầu" (đầu gối, đau đầu là chuyện chấn thương); riêng cụm "đầu tiên" thì đổi. Câu gõ không dấu vẫn
	 * thành "dau" và bị chặn như cũ: hướng an toàn.
	 */
	static String protectBeans(String question) {
		String s = Normalizer.normalize(question.toLowerCase(), Normalizer.Form.NFC).replace("đầu tiên", "dauhat tien");
		return DAU_WORD.matcher(s).replaceAll(m -> m.group().equals("đau") || m.group().equals("đầu") ? m.group() : "dauhat");
	}

	/** Bỏ dấu + thường hoá, khớp cách immutable_unaccent xử lý phía Postgres. */
	static String fold(String s) {
		String n = Normalizer.normalize(s.toLowerCase(), Normalizer.Form.NFD);
		return n.replaceAll("\\p{M}", "").replace("đ", "d");
	}
}
