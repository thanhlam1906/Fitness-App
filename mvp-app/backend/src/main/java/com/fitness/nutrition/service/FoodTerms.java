package com.fitness.nutrition.service;

import com.fitness.nutrition.entity.Food;
import java.text.Normalizer;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * So tên món với một mục Không ăn hay Dị ứng (design-dinh-duong-v1 §7.3). So theo từ trọn vẹn, không theo chuỗi con:
 * bỏ dấu rồi so chuỗi con thì "Bò" chặn cả "Bơ" và "bỏ da", "Cá" chặn "Cam", "Cà phê".
 */
public final class FoodTerms {

	/**
	 * Miền Bắc nói "lợn", "lạc"; danh sách món ghi "heo", "đậu phộng". Chỉ đổi từ có dấu: bỏ dấu thì "lợn" trùng "lớn",
	 * "lạc" trùng "lắc" (bò lúc lắc).
	 */
	private static final Map<String, List<String>> SAME = Map.of("lợn", List.of("heo"), "lạc", List.of("đậu", "phộng"));

	/**
	 * "Bò" sau "sữa" là sữa, "gà" sau "trứng" là trứng: mục Không ăn "Bò", "Gà" không chặn món có sữa bò, trứng gà (soát
	 * 12-31). Mục "Sữa bò", "Trứng gà" khớp từ đầu cụm nên vẫn chặn, mà không chặn sữa đậu nành.
	 */
	private static final Set<String> NOT_MEAT = Set.of("sữa bò", "trứng gà", "sua bo", "trung ga");

	private FoodTerms() {
	}

	/** Mục gõ có dấu thì so có dấu; gõ không dấu thì bỏ dấu cả hai bên. Chặn khi các từ của mục nằm liền nhau trong tên. */
	public static boolean blocks(String term, String foodName) {
		String t = lower(term);
		boolean accented = !FoodService.fold(t).equals(t);
		List<String> termWords = words(accented ? t : FoodService.fold(t));
		if (termWords.isEmpty()) {
			return false;
		}
		if (accented) {
			return contains(words(lower(foodName)), termWords);
		}
		// Gõ không dấu: so tên đã đổi "lợn" sang "heo" rồi mới bỏ dấu (bỏ dấu trước thì "lợn" thành "lon", mục "heo" lọt
		// "Thịt lợn kho", soát 12-31), và cả tên bỏ dấu thẳng để mục "thit lon" vẫn chặn món đó.
		List<String> sameThenFold = words(lower(foodName)).stream().map(FoodService::fold).toList();
		return contains(sameThenFold, termWords) || contains(words(FoodService.fold(foodName)), termWords);
	}

	private static boolean contains(List<String> name, List<String> term) {
		for (int i = 0; i + term.size() <= name.size(); i++) {
			if (name.subList(i, i + term.size()).equals(term)
					&& (i == 0 || !NOT_MEAT.contains(name.get(i - 1) + " " + term.get(0)))) {
				return true;
			}
		}
		return false;
	}

	public static boolean blocksAny(Collection<String> terms, String foodName) {
		return terms.stream().anyMatch(t -> blocks(t, foodName));
	}

	/**
	 * Tên món hay một nguyên liệu của món dính mục. Kiểm 12-31: chỉ so tên thì "Thịt heo" lọt Bánh mì thịt, Bánh cuốn,
	 * Cơm tấm. So riêng từng nguyên liệu: ghép chung thì "gà, heo" thành cụm "gà heo".
	 */
	public static boolean blocks(String term, Food food) {
		return blocks(term, food.getNameVi())
				|| Arrays.stream(food.getIngredients().split(",")).anyMatch(i -> blocks(term, i));
	}

	public static boolean blocksAny(Collection<String> terms, Food food) {
		return terms.stream().anyMatch(t -> blocks(t, food));
	}

	/** NFC trước: chữ ghép dấu kiểu NFD thì dấu là ký tự riêng, tách từ theo chữ sẽ cắt đôi một từ. */
	private static String lower(String s) {
		return s == null ? "" : Normalizer.normalize(s, Normalizer.Form.NFC).toLowerCase(Locale.ROOT).strip()
				.replaceAll("\\s+", " ");
	}

	private static List<String> words(String s) {
		return Arrays.stream(s.split("[^\\p{L}\\p{N}]+")).filter(w -> !w.isEmpty())
				.flatMap(w -> SAME.getOrDefault(w, List.of(w)).stream()).toList();
	}
}
