package com.fitness.assistant.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fitness.review.dto.ReviewResponse.CheckResultResponse;
import com.fitness.review.dto.ReviewResponse.ClipResultResponse;
import com.fitness.review.dto.ReviewResponse;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;

/**
 * Kết quả chấm form → những điều LLM được phép nói (design-cham-form-chat-v1 §5.4). Chỉ mục có video hợp lệ; mục ở
 * góc chưa gửi hay video bị loại không bao giờ tới tay LLM. Câu nhắc video lỗi và câu hỏi góc thiếu do code viết.
 */
@Component
public class FormCheckFacts {

	static final Map<String, String> VIEW_VI = Map.of("SAGITTAL", "ngang", "FRONTAL", "chính diện", "DIAGONAL", "chéo");
	private static final Map<String, String> VERDICT_VI = Map.of(
			"PASS", "đạt", "WARN", "sát ngưỡng", "FAIL", "chưa đạt", "LOW_CONFIDENCE", "chưa đủ rõ");

	/** Một mục LLM được nói tới. Số đều lấy từ measured do analyzer ghi, NumberGuard lấy toString làm căn cứ. */
	public record CheckFact(String name, String verdict, String verdictVi, Integer worstRep, Integer worstValue,
			String range, String cue) {
	}

	private final ObjectMapper json;

	public FormCheckFacts(ObjectMapper json) {
		this.json = json;
	}

	public List<CheckFact> facts(ReviewResponse review) {
		List<CheckFact> out = new ArrayList<>();
		for (CheckResultResponse c : review.checks()) {
			if (!VERDICT_VI.containsKey(c.verdict())) {
				continue;   // NOT_APPLICABLE: góc chưa có video hợp lệ
			}
			JsonNode m = measured(c.measured());
			JsonNode worst = m.path("worst");
			out.add(new CheckFact(name(c), c.verdict(), VERDICT_VI.get(c.verdict()),
					worst.has("rep") ? worst.path("rep").asInt() : null,
					worst.has("value") ? (int) Math.round(worst.path("value").asDouble()) : null,
					range(m), c.cueTextVi()));
		}
		return out;
	}

	/** Tên các mục không chấm được vì thiếu góc: LLM không được nhắc tới. */
	public List<String> notApplicableNames(ReviewResponse review) {
		return review.checks().stream().filter(c -> "NOT_APPLICABLE".equals(c.verdict())).map(FormCheckFacts::name)
				.toList();
	}

	public List<ClipResultResponse> invalidClips(ReviewResponse review) {
		return review.clips() == null ? List.of() : review.clips().stream().filter(c -> !c.valid()).toList();
	}

	/** Góc bài cần mà chưa có video hợp lệ nào. */
	public List<String> missingViews(ReviewResponse review) {
		Set<String> have = new LinkedHashSet<>();
		if (review.clips() != null) {
			review.clips().stream().filter(ClipResultResponse::valid).forEach(c -> have.add(c.view()));
		}
		return review.neededViews() == null ? List.of()
				: review.neededViews().stream().filter(v -> !have.contains(v)).toList();
	}

	public boolean hasValidClip(ReviewResponse review) {
		return "DONE".equals(review.status()) && !facts(review).isEmpty();
	}

	/** Câu nhắc từng video lỗi, đúng chữ analyzer viết. */
	public String invalidClipText(ReviewResponse review) {
		List<String> lines = invalidClips(review).stream()
				.map(c -> "Video " + c.index() + " chưa chấm được: " + c.message()).toList();
		return lines.isEmpty() ? "" : String.join("\n", lines) + "\nBạn quay lại video đó cho đúng hướng dẫn nhé.";
	}

	/** Câu cuối khi còn thiếu góc (design-cham-form-chat-v1 §5.4 phần 4). */
	public String missingViewText(ReviewResponse review) {
		List<String> missing = missingViews(review);
		if (missing.isEmpty()) {
			return "";
		}
		String views = String.join(", ", missing.stream().map(v -> VIEW_VI.getOrDefault(v, v)).toList());
		List<String> names = notApplicableNames(review);
		return "Bài này cần thêm góc " + views + (names.isEmpty() ? "" : " để chấm " + String.join(", ", names))
				+ ". Bạn gửi thêm video góc đó được không?";
	}

	private JsonNode measured(String raw) {
		try {
			return raw == null ? json.createObjectNode() : json.readTree(raw);
		} catch (Exception e) {
			return json.createObjectNode();
		}
	}

	private static String name(CheckResultResponse c) {
		return c.name() != null ? c.name() : c.code();
	}

	private static String range(JsonNode m) {
		boolean hasFrom = m.hasNonNull("from");
		boolean hasTo = m.hasNonNull("to");
		if (hasFrom && hasTo) {
			return "từ " + m.path("from").asInt() + "° đến " + m.path("to").asInt() + "°";
		}
		if (hasTo) {
			return "không quá " + m.path("to").asInt() + "°";
		}
		return hasFrom ? "từ " + m.path("from").asInt() + "° trở lên" : null;
	}
}
