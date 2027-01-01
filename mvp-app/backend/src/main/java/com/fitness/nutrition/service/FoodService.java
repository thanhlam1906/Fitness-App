package com.fitness.nutrition.service;

import com.fitness.nutrition.dto.FoodRequest;
import com.fitness.nutrition.dto.FoodResponse;
import com.fitness.nutrition.entity.Food;
import com.fitness.nutrition.repository.FoodRepository;
import java.text.Normalizer;
import java.util.Comparator;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Danh sách món (design-thuc-don-v1 §5). Khoảng vài trăm món nên khớp tên trong bộ nhớ, không cần chỉ mục tìm kiếm.
 */
@Service
public class FoodService {

	private final FoodRepository foods;

	public FoodService(FoodRepository foods) {
		this.foods = foods;
	}

	public List<FoodResponse> listActive() {
		return foods.findByActiveTrueOrderByNameVi().stream().map(FoodResponse::from).toList();
	}

	public List<FoodResponse> listAll() {
		return foods.findAllByOrderByNameVi().stream().map(FoodResponse::from).toList();
	}

	/** Trong các món này, món đang bật và là đồ ngọt: một truy vấn cho cả thẻ thực đơn. */
	public Set<UUID> activeSweets(Collection<UUID> ids) {
		return foods.findAllById(ids).stream().filter(f -> f.isActive() && "SWEET".equals(f.getKind()))
				.map(Food::getId).collect(Collectors.toSet());
	}

	@Transactional
	public FoodResponse create(FoodRequest r) {
		String name = r.nameVi().strip();
		Food existing = foods.findByNameVi(name).orElse(null);
		if (existing != null && existing.isActive()) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "Đã có món tên này");
		}
		if (existing != null) {
			// Tên là UNIQUE: món đã xoá mềm mà tạo lại cùng tên thì bật lại với số mới, không thì xoá nhầm là mất hẳn.
			existing.apply(name, r.portionLabel().strip(), r.kcal(), r.proteinG(), r.carbG(), r.fatG(), r.source().strip());
			existing.setKind(r.kind());
			existing.setIngredients(r.ingredients());
			existing.activate();
			return FoodResponse.from(existing);
		}
		Food food = new Food(name, r.portionLabel().strip(), r.kcal(), r.proteinG(), r.carbG(), r.fatG(),
				r.source().strip(), r.kind());
		food.setIngredients(r.ingredients());
		return FoodResponse.from(foods.save(food));
	}

	@Transactional
	public FoodResponse update(UUID id, FoodRequest r) {
		Food food = foods.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy món"));
		String name = r.nameVi().strip();
		if (!name.equals(food.getNameVi()) && foods.existsByNameVi(name)) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "Đã có món tên này");
		}
		food.apply(name, r.portionLabel().strip(), r.kcal(), r.proteinG(), r.carbG(), r.fatG(), r.source().strip());
		food.setKind(r.kind());
		food.setIngredients(r.ingredients());
		return FoodResponse.from(food);
	}

	@Transactional
	public FoodResponse deactivate(UUID id) {
		Food food = foods.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy món"));
		food.deactivate();
		return FoodResponse.from(food);
	}

	/** Món người tập được thêm vào thực đơn: món đã xoá thì chặn ở server, không tin client (như bài đã xoá, 11-03). */
	public Food findActive(UUID id) {
		return foods.findById(id).filter(Food::isActive)
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Món này không còn trong danh sách"));
	}

	public List<String> activeNames() {
		return foods.findByActiveTrueOrderByNameVi().stream().map(Food::getNameVi).toList();
	}

	/** Tên model trả về từ ảnh: phải là một món đang bật, so sau khi bỏ dấu để khỏi trượt vì model đổi hoa thường. */
	public Optional<Food> byExactName(String name) {
		String key = fold(name);
		return foods.findByActiveTrueOrderByNameVi().stream().filter(f -> fold(f.getNameVi()).equals(key)).findFirst();
	}

	public Optional<Food> matchName(String name) {
		return bestMatch(foods.findByActiveTrueOrderByNameVi(), name);
	}

	/**
	 * Khớp đúng tên trước; không có thì món có tên chứa chuỗi gõ (hoặc chuỗi gõ chứa tên món), lấy tên ngắn nhất.
	 * ponytail: "phở" ra món tên ngắn nhất ("Phở bò"), người tập bấm "Đổi" trên thẻ nếu muốn món khác; cần chọn giữa
	 * nhiều món thì làm thẻ chọn như EXERCISE_PICK.
	 */
	static Optional<Food> bestMatch(List<Food> candidates, String name) {
		String key = fold(name);
		if (key.isEmpty()) {
			return Optional.empty();
		}
		Optional<Food> exact = candidates.stream().filter(f -> fold(f.getNameVi()).equals(key)).findFirst();
		if (exact.isPresent()) {
			return exact;
		}
		return candidates.stream()
				.filter(f -> {
					String n = fold(f.getNameVi());
					return n.contains(key) || key.contains(n);
				})
				.min(Comparator.comparingInt((Food f) -> f.getNameVi().length()).thenComparing(f -> fold(f.getNameVi())));
	}

	/** Chữ thường, bỏ dấu, đ → d, gộp khoảng trắng: "Đậu  phụ" → "dau phu". */
	public static String fold(String s) {
		if (s == null) {
			return "";
		}
		String noMarks = Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
		return noMarks.replace('đ', 'd').replace('Đ', 'D').toLowerCase(Locale.ROOT).strip().replaceAll("\\s+", " ");
	}
}
