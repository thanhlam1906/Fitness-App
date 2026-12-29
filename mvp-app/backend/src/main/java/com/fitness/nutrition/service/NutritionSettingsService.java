package com.fitness.nutrition.service;

import com.fitness.nutrition.dto.NutritionPrefsRequest;
import com.fitness.nutrition.dto.NutritionSettingsResponse;
import com.fitness.nutrition.dto.NutritionTargetRequest;
import com.fitness.nutrition.entity.NutritionSettings;
import com.fitness.nutrition.repository.NutritionSettingsRepository;
import com.fitness.profile.entity.Profile;
import com.fitness.profile.repository.ProfileRepository;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Mục Dinh dưỡng trong Hồ sơ (design-dinh-duong-v1 §7.1, §7.2): mức ăn tự đặt, các bữa đã bật, Không ăn, Dị ứng.
 * addTerm, removeTerm cho trợ lý ghi Không ăn, Dị ứng khi người dùng nói về chính mình.
 */
@Service
public class NutritionSettingsService {

	static final int MAX_ITEMS = 20;
	static final int MAX_ITEM_CHARS = 40;
	private static final int MAX_KCAL = 6000;

	private final NutritionSettingsRepository settings;
	private final ProfileRepository profiles;
	private final NutritionService nutrition;

	public NutritionSettingsService(NutritionSettingsRepository settings, ProfileRepository profiles,
			NutritionService nutrition) {
		this.settings = settings;
		this.profiles = profiles;
		this.nutrition = nutrition;
	}

	public NutritionSettingsResponse get(UUID userId) {
		return response(userId, settings.findById(userId).orElseGet(() -> new NutritionSettings(userId)));
	}

	@Transactional
	public NutritionSettingsResponse setTarget(UUID userId, NutritionTargetRequest r) {
		int floor = NutritionTarget.floor(gender(userId));
		if (r.kcal() < floor) {
			throw bad("Tối thiểu " + vi(floor) + " calo");
		}
		if (r.kcal() > MAX_KCAL) {
			throw bad("Tối đa " + vi(MAX_KCAL) + " calo");
		}
		if (NutritionTarget.carbOf(r.kcal(), r.proteinG(), r.fatG()) < 0) {
			throw bad("Đạm và béo đã vượt số calo");
		}
		NutritionSettings s = load(userId);
		s.setTarget(r.kcal(), r.proteinG(), r.fatG());
		return response(userId, settings.save(s));
	}

	@Transactional
	public NutritionSettingsResponse clearTarget(UUID userId) {
		NutritionSettings s = load(userId);
		s.setTarget(null, null, null);
		return response(userId, settings.save(s));
	}

	@Transactional
	public NutritionSettingsResponse patch(UUID userId, NutritionPrefsRequest r) {
		NutritionSettings s = load(userId);
		if (r.meals() != null) {
			if (r.meals().isEmpty()) {
				throw bad("Chọn ít nhất một bữa");
			}
			if (!MealService.MEALS.containsAll(r.meals())) {
				throw bad("Bữa không hợp lệ");
			}
			// Giữ thứ tự sáng, trưa, tối, phụ dù người gửi xếp thế nào.
			s.setMeals(Arrays.stream(NutritionSettings.ALL_MEALS).filter(r.meals()::contains).toArray(String[]::new));
		}
		if (r.avoid() != null) {
			s.setAvoid(clean(r.avoid()));
		}
		if (r.allergies() != null) {
			s.setAllergies(clean(r.allergies()));
		}
		return response(userId, settings.save(s));
	}

	@Transactional
	public NutritionSettingsResponse addTerm(UUID userId, String term, boolean allergy) {
		NutritionSettings s = load(userId);
		List<String> list = new ArrayList<>(List.of(allergy ? s.getAllergies() : s.getAvoid()));
		list.add(term);
		String[] cleaned = clean(list);
		if (allergy) {
			s.setAllergies(cleaned);
		} else {
			s.setAvoid(cleaned);
		}
		return response(userId, settings.save(s));
	}

	@Transactional
	public NutritionSettingsResponse removeTerm(UUID userId, String term, boolean allergy) {
		NutritionSettings s = load(userId);
		String key = term == null ? "" : term.strip().toLowerCase(Locale.ROOT);
		String[] kept = Arrays.stream(allergy ? s.getAllergies() : s.getAvoid())
				.filter(x -> !x.toLowerCase(Locale.ROOT).equals(key)).toArray(String[]::new);
		if (allergy) {
			s.setAllergies(kept);
		} else {
			s.setAvoid(kept);
		}
		return response(userId, settings.save(s));
	}

	/**
	 * Bỏ khoảng trắng hai đầu, bỏ trùng không phân biệt hoa thường (giữ cách viết của lần đầu). Quá số mục thì dừng ngay
	 * trong vòng lặp: mỗi mục so với các mục đã gom, để hết vòng mới đếm thì danh sách cả trăm nghìn mục giữ luồng hàng phút.
	 */
	static String[] clean(List<String> items) {
		List<String> out = new ArrayList<>();
		for (String raw : items) {
			String item = raw == null ? "" : raw.strip();
			if (item.isEmpty() || item.length() > MAX_ITEM_CHARS) {
				throw bad("Mỗi mục từ 1 đến " + MAX_ITEM_CHARS + " ký tự");
			}
			if (out.stream().noneMatch(x -> x.equalsIgnoreCase(item))) {
				out.add(item);
				if (out.size() > MAX_ITEMS) {
					throw bad("Tối đa " + MAX_ITEMS + " mục");
				}
			}
		}
		return out.toArray(String[]::new);
	}

	private NutritionSettings load(UUID userId) {
		return settings.findById(userId).orElseGet(() -> new NutritionSettings(userId));
	}

	private String gender(UUID userId) {
		return profiles.findById(userId).map(Profile::getGender).orElse(null);
	}

	private NutritionSettingsResponse response(UUID userId, NutritionSettings s) {
		return new NutritionSettingsResponse(List.of(s.getMeals()), List.of(s.getAvoid()), List.of(s.getAllergies()),
				NutritionTarget.floor(gender(userId)), nutrition.target(userId).orElse(null));
	}

	/** "1.500": số kiểu Việt như chữ trên màn hình. */
	private static String vi(int n) {
		return String.format(Locale.ROOT, "%,d", n).replace(',', '.');
	}

	private static ResponseStatusException bad(String message) {
		return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
	}
}
