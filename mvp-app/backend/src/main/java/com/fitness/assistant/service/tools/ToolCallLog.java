package com.fitness.assistant.service.tools;

import com.fitness.assistant.dto.CardResponse;
import com.fitness.assistant.dto.ExerciseCardResponse;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/**
 * Thu lại tên tool + kết quả JSON trong đúng một luồng xử lý — dùng cho 2 việc:
 * (1) NumberGuard soát số của câu trả lời B/C, không chỉ soát chunk RAG —
 * số do tool trả luôn đúng (đọc thẳng DB), nhưng LLM có thể thêm số KHÁC khi
 * diễn giải lại, đó là thứ NumberGuard phải bắt; (2) cột tools_called của
 * assistant_messages (§6, phục vụ eval §11).
 *
 * ThreadLocal, không @RequestScope: Tomcat xử lý một request trên một luồng,
 * nên ThreadLocal đủ cô lập giữa các câu hỏi đồng thời — và không cần proxy
 * scope, gọi trực tiếp được từ test mà không cần dựng request giả.
 * AssistantService PHẢI gọi {@link #clear()} ở finally — Tomcat tái dùng
 * luồng giữa các request, không dọn thì log của câu hỏi trước lẫn sang sau.
 *
 * Thẻ bài (design-thu-vien-bai-v1 §7): code thu các bài mà tool tra bài đã trả, model không tự viết thẻ.
 */
@Component
public class ToolCallLog {

	private final ThreadLocal<List<String>> toolNames = ThreadLocal.withInitial(ArrayList::new);
	private final ThreadLocal<List<String>> resultsAsText = ThreadLocal.withInitial(ArrayList::new);
	private final ThreadLocal<List<ExerciseCardResponse>> exerciseCards = ThreadLocal.withInitial(ArrayList::new);
	// Thẻ chấm form (chọn bài / bắt đầu) do tool findGradableExercise ghi; thẻ sau đè thẻ trước.
	private final ThreadLocal<CardResponse> card = new ThreadLocal<>();
	// Cuộc trò chuyện đang hỏi: getFormCheckResult chỉ đọc lần chấm của đúng cuộc này (LLM không chọn được id khác).
	private final ThreadLocal<UUID> threadId = new ThreadLocal<>();
	// Câu người dùng vừa gõ: proposeMealPlan xét món nào người dùng gọi tên bằng câu này, không tin cờ của model.
	private final ThreadLocal<String> question = new ThreadLocal<>();
	// Lúc có câu hỏi (System.nanoTime): proposeMealPlan thôi gửi lại khi lượt sắp chạm mốc 100 giây của proxy.
	private final ThreadLocal<Long> startedAt = new ThreadLocal<>();
	// Mã ngắn thay id trong bối cảnh thực đơn, proposeMealPlan đổi ngược. Kiểm 12-29: chép id 36 ký tự cho mỗi món
	// làm cả tuần chờ 45 s và quá giờ đọc 20 s.
	// mealPlanContext đã trả bối cảnh có mức ăn: lượt này phải ra thẻ thực đơn.
	private final ThreadLocal<Boolean> planContext = new ThreadLocal<>();
	private final ThreadLocal<Map<UUID, String>> codeOf = ThreadLocal.withInitial(HashMap::new);
	private final ThreadLocal<Map<String, UUID>> idOf = ThreadLocal.withInitial(HashMap::new);
	// Lần proposeMealPlan gần nhất của lượt sai chỗ chọn món: lần gửi sau ghép vào đây (AssistantTools.merge).
	private final ThreadLocal<List<AssistantTools.PlanDay>> failedDraft = new ThreadLocal<>();
	/** Bản gửi lỗi gần nhất, mọi loại lỗi; failedDraft chỉ giữ bản lỗi được ghép. */
	private final ThreadLocal<List<AssistantTools.PlanDay>> lastFailed = new ThreadLocal<>();
	/** Câu lỗi của lần lên thực đơn gần nhất trong lượt; null khi lần đó thành công hay đã dừng. */
	private final ThreadLocal<String> planError = new ThreadLocal<>();
	/** Các ngày của thẻ phải lên lại vì có món dính mục vừa ghi; thẻ mới phải đủ các ngày đó. */
	private final ThreadLocal<List<java.time.LocalDate>> redoDays = new ThreadLocal<>();
	/** Thẻ phải lên lại đó, làm bản nháp sẵn cho proposeMealPlan (AssistantTools.redoDraft). */
	private final ThreadLocal<com.fitness.nutrition.dto.MealPlanResponse> redoCard = new ThreadLocal<>();

	/** Nhiều bài hơn thế thì thẻ thành bức tường chữ trong khung chat. */
	public static final int MAX_EXERCISE_CARDS = 3;

	// Id món, id dòng trong kết quả không phải số để nói: để lại thì NumberGuard coi mọi dãy số trong UUID là căn cứ
	// (thẻ 7 ngày có vài chục UUID).
	private static final Pattern UUID_TEXT =
			Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");

	public void record(String toolName, Object result) {
		toolNames.get().add(toolName);
		resultsAsText.get().add(UUID_TEXT.matcher(String.valueOf(result)).replaceAll(""));
	}

	public void recordExerciseCards(List<ExerciseCardResponse> cards) {
		exerciseCards.get().addAll(cards);
	}

	/** Bỏ trùng theo slug (model có thể tra cùng bài hai lần), giữ thứ tự tool trả, tối đa {@link #MAX_EXERCISE_CARDS}. */
	public List<ExerciseCardResponse> exerciseCards() {
		Map<String, ExerciseCardResponse> bySlug = new LinkedHashMap<>();
		exerciseCards.get().forEach(card -> bySlug.putIfAbsent(card.slug(), card));
		return bySlug.values().stream().limit(MAX_EXERCISE_CARDS).toList();
	}

	public void recordCard(CardResponse c) {
		card.set(c);
	}

	public CardResponse card() {
		return card.get();
	}

	public void setThreadId(UUID id) {
		threadId.set(id);
	}

	public UUID threadId() {
		return threadId.get();
	}

	public void setQuestion(String q) {
		question.set(q);
		startedAt.set(System.nanoTime());
	}

	/** Số mili giây từ lúc có câu hỏi của lượt này; chưa có câu hỏi thì 0. */
	public long turnMillis() {
		Long start = startedAt.get();
		return start == null ? 0 : (System.nanoTime() - start) / 1_000_000;
	}

	public String question() {
		return question.get();
	}

	public void markPlanContext() {
		planContext.set(true);
	}

	/** Đã lấy bối cảnh thực đơn mà chưa gọi proposeMealPlan lần nào. */
	public boolean planWithoutCard() {
		return Boolean.TRUE.equals(planContext.get()) && !toolNames.get().contains("proposeMealPlan");
	}

	/** Câu lỗi khi lượt lấy bối cảnh thực đơn, lần lên gần nhất bị trả lỗi và chưa có thẻ; không thì null. */
	public String planErrorWithoutCard() {
		return Boolean.TRUE.equals(planContext.get()) && card.get() == null ? planError.get() : null;
	}

	/** Thẻ có món dính mục vừa ghi đã bị bỏ (hay thẻ chờ phải lên lại) mà lượt chưa có thẻ mới. */
	public boolean redoWithoutCard() {
		List<java.time.LocalDate> days = redoDays.get();
		return days != null && !days.isEmpty() && card.get() == null;
	}

	public void setPlanError(String error) {
		planError.set(error);
	}

	/** Mã của id trong lượt này ("M12"); cùng id luôn cùng mã. */
	public String code(String prefix, UUID id) {
		return codeOf.get().computeIfAbsent(id, k -> {
			String c = prefix + (idOf.get().size() + 1);
			idOf.get().put(c, k);
			return c;
		});
	}

	/** Đổi các id đã có mã trong câu (câu lỗi của nutrition) về mã. */
	public String coded(String text) {
		String out = text;
		for (Map.Entry<UUID, String> e : codeOf.get().entrySet()) {
			out = out.replace(e.getKey().toString(), e.getValue());
		}
		return out;
	}

	/** null khi mã không do lượt này phát. */
	public UUID idOf(String code) {
		return idOf.get().get(code);
	}

	public List<AssistantTools.PlanDay> failedDraft() {
		return failedDraft.get();
	}

	public void setFailedDraft(List<AssistantTools.PlanDay> days) {
		failedDraft.set(days);
	}

	public List<AssistantTools.PlanDay> lastFailed() {
		return lastFailed.get();
	}

	public void setLastFailed(List<AssistantTools.PlanDay> days) {
		lastFailed.set(days);
	}

	public List<java.time.LocalDate> redoDays() {
		return redoDays.get();
	}

	public void setRedoDays(List<java.time.LocalDate> days) {
		redoDays.set(days);
	}

	/** null khi không còn phải lên lại thẻ (redoDays đã bỏ: thẻ đã lên, hay người dùng xin ngày khác). */
	public com.fitness.nutrition.dto.MealPlanResponse redoCard() {
		return redoDays.get() == null ? null : redoCard.get();
	}

	public void setRedoCard(com.fitness.nutrition.dto.MealPlanResponse card) {
		redoCard.set(card);
	}

	public List<String> toolNames() {
		return List.copyOf(toolNames.get());
	}

	public String contextText() {
		return String.join("\n", resultsAsText.get());
	}

	public void clear() {
		toolNames.remove();
		resultsAsText.remove();
		exerciseCards.remove();
		card.remove();
		threadId.remove();
		question.remove();
		startedAt.remove();
		planContext.remove();
		codeOf.remove();
		idOf.remove();
		failedDraft.remove();
		lastFailed.remove();
		redoDays.remove();
		redoCard.remove();
		planError.remove();
	}
}
