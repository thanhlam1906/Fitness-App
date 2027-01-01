package com.fitness.nutrition.service;

import com.fitness.nutrition.dto.MealAddRequest;
import com.fitness.nutrition.dto.MealDayResponse;
import com.fitness.nutrition.dto.MealEntryResponse;
import com.fitness.nutrition.dto.MealHistoryResponse;
import com.fitness.nutrition.dto.MealPatchRequest;
import com.fitness.nutrition.dto.MealTotalsResponse;
import com.fitness.nutrition.dto.NutritionTargetResponse;
import com.fitness.nutrition.entity.Food;
import com.fitness.nutrition.entity.MealEntry;
import com.fitness.nutrition.repository.MealEntryRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Thực đơn theo ngày (design-thuc-don-v1 §7). Mọi tổng do code cộng từ số đã chụp ở từng dòng. */
@Service
public class MealService {

	static final Set<String> MEALS = Set.of("BREAKFAST", "LUNCH", "DINNER", "SNACK");
	private static final BigDecimal MIN_SERVINGS = new BigDecimal("0.5");
	private static final BigDecimal MAX_SERVINGS = BigDecimal.TEN;
	/** Đủ cho mọi thực đơn thật; chặn chép qua lại hai ngày làm số dòng tăng vọt (review bảo mật 12-01). */
	static final int MAX_PER_DAY = 100;

	private final MealEntryRepository entries;
	private final FoodService foods;
	private final NutritionService nutrition;

	public MealService(MealEntryRepository entries, FoodService foods, NutritionService nutrition) {
		this.entries = entries;
		this.foods = foods;
		this.nutrition = nutrition;
	}

	public MealDayResponse day(UUID userId, LocalDate date) {
		List<MealEntry> list = entries.findByUserIdAndEatDateOrderByCreatedAt(userId, date);
		return new MealDayResponse(date, list.stream().map(MealEntryResponse::from).toList(), sum(list),
				sum(list.stream().filter(MealEntry::isEaten).toList()), nutrition.target(userId).orElse(null));
	}

	/** `days` ngày tính đến `today`, mỗi ngày tổng calo các món đã tích. */
	public MealHistoryResponse history(UUID userId, int days, LocalDate today) {
		if (days != 7 && days != 30) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Chỉ xem 7 hoặc 30 ngày");
		}
		LocalDate from = today.minusDays(days - 1L);
		Map<LocalDate, List<MealEntry>> eaten = entries.findByUserIdAndEatenTrueAndEatDateBetween(userId, from, today)
				.stream().collect(Collectors.groupingBy(MealEntry::getEatDate));
		return new MealHistoryResponse(nutrition.target(userId).map(NutritionTargetResponse::kcal).orElse(null),
				from.datesUntil(today.plusDays(1)).map(date -> new MealHistoryResponse.DayResponse(date,
						eaten.containsKey(date) ? sum(eaten.get(date)).kcal() : null)).toList());
	}

	/** Dự kiến cả ngày (mọi món) của một ngày: thẻ ảnh hưởng của trợ lý lấy làm số "trước". */
	public MealTotalsResponse planned(UUID userId, LocalDate date) {
		return sum(entries.findByUserIdAndEatDateOrderByCreatedAt(userId, date));
	}

	@Transactional
	public List<MealEntryResponse> add(UUID userId, LocalDate date, List<MealAddRequest.ItemRequest> items) {
		checkRoom(userId, date, items.size());
		return items.stream().map(item -> {
			checkMeal(item.meal());
			checkServings(item.servings());
			Food food = foods.findActive(item.foodId());
			return MealEntryResponse.from(entries.save(new MealEntry(userId, date, item.meal(), item.servings(),
					item.eaten(), food.getId(), food.getNameVi(), food.getPortionLabel(), food.getKcal(),
					food.getProteinG(), food.getCarbG(), food.getFatG())));
		}).toList();
	}

	@Transactional
	public MealEntryResponse patch(UUID userId, UUID id, MealPatchRequest r) {
		MealEntry entry = owned(userId, id);
		if (r.servings() != null) {
			checkServings(r.servings());
			entry.setServings(r.servings());
		}
		if (r.meal() != null) {
			checkMeal(r.meal());
			entry.setMeal(r.meal());
		}
		if (r.eaten() != null) {
			entry.setEaten(r.eaten());
		}
		return MealEntryResponse.from(entry);
	}

	@Transactional
	public void delete(UUID userId, UUID id) {
		entries.delete(owned(userId, id));
	}

	/**
	 * Chép mọi món của ngày `from` sang `to`, đều chưa đánh dấu; món sẵn có ở `to` giữ nguyên. Chép số đã chụp, không đọc
	 * lại danh sách món: ngày cũ có món admin đã xoá vẫn chép được, đúng như người tập thấy.
	 */
	@Transactional
	public List<MealEntryResponse> copy(UUID userId, LocalDate from, LocalDate to) {
		if (from.equals(to)) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Chọn một ngày khác để chép");
		}
		List<MealEntry> source = entries.findByUserIdAndEatDateOrderByCreatedAt(userId, from);
		checkRoom(userId, to, source.size());
		return source.stream()
				.map(e -> MealEntryResponse.from(entries.save(new MealEntry(userId, to, e.getMeal(), e.getServings(),
						false, e.getFoodId(), e.getFoodName(), e.getPortionLabel(), e.getKcal(), e.getProteinG(),
						e.getCarbG(), e.getFatG()))))
				.toList();
	}

	private void checkRoom(UUID userId, LocalDate date, int adding) {
		if (entries.countByUserIdAndEatDate(userId, date) + adding > MAX_PER_DAY) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Mỗi ngày tối đa " + MAX_PER_DAY + " món");
		}
	}

	static MealTotalsResponse sum(Collection<MealEntry> list) {
		NutrientSum s = new NutrientSum();
		list.forEach(e -> s.add(e.getServings(), e.getKcal(), e.getProteinG(), e.getCarbG(), e.getFatG()));
		return s.total();
	}

	/** Dòng của người khác thì 404, không nói là có tồn tại. */
	private MealEntry owned(UUID userId, UUID id) {
		return entries.findById(id).filter(e -> e.getUserId().equals(userId))
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy món trong thực đơn"));
	}

	static void checkMeal(String meal) {
		if (!MEALS.contains(meal)) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Bữa không hợp lệ");
		}
	}

	/** 0,5 tới 10, bước 0,5: DB cũng ép (V25), kiểm ở đây để trả 400 có câu thay cho lỗi ràng buộc. */
	static void checkServings(BigDecimal servings) {
		boolean stepOk = servings.multiply(BigDecimal.TWO).stripTrailingZeros().scale() <= 0;
		if (servings.compareTo(MIN_SERVINGS) < 0 || servings.compareTo(MAX_SERVINGS) > 0 || !stepOk) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Khẩu phần từ 0,5 đến 10, bước 0,5");
		}
	}
}
