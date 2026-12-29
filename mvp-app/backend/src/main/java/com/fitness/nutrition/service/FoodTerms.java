package com.fitness.nutrition.service;

import java.text.Normalizer;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/**
 * So tên món với một mục Không ăn hay Dị ứng (design-dinh-duong-v1 §7.3). So theo từ trọn vẹn, không theo chuỗi con:
 * bỏ dấu rồi so chuỗi con thì "Bò" chặn cả "Bơ" và "bỏ da", "Cá" chặn "Cam", "Cà phê".
 */
public final class FoodTerms {

	private FoodTerms() {
	}

	/** Mục gõ có dấu thì so có dấu; gõ không dấu thì bỏ dấu cả hai bên. Chặn khi các từ của mục nằm liền nhau trong tên. */
	public static boolean blocks(String term, String foodName) {
		String t = lower(term);
		boolean accented = !FoodService.fold(t).equals(t);
		List<String> termWords = words(accented ? t : FoodService.fold(t));
		List<String> nameWords = words(accented ? lower(foodName) : FoodService.fold(foodName));
		return !termWords.isEmpty() && Collections.indexOfSubList(nameWords, termWords) >= 0;
	}

	public static boolean blocksAny(Collection<String> terms, String foodName) {
		return terms.stream().anyMatch(t -> blocks(t, foodName));
	}

	/** NFC trước: chữ ghép dấu kiểu NFD thì dấu là ký tự riêng, tách từ theo chữ sẽ cắt đôi một từ. */
	private static String lower(String s) {
		return s == null ? "" : Normalizer.normalize(s, Normalizer.Form.NFC).toLowerCase(Locale.ROOT).strip()
				.replaceAll("\\s+", " ");
	}

	private static List<String> words(String s) {
		return Arrays.stream(s.split("[^\\p{L}\\p{N}]+")).filter(w -> !w.isEmpty()).toList();
	}
}
