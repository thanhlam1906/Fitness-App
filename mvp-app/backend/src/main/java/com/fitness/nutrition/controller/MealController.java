package com.fitness.nutrition.controller;

import com.fitness.common.CurrentUser;
import com.fitness.nutrition.dto.MealAddRequest;
import com.fitness.nutrition.dto.MealCopyRequest;
import com.fitness.nutrition.dto.MealDayResponse;
import com.fitness.nutrition.dto.MealEntryResponse;
import com.fitness.nutrition.dto.MealHistoryResponse;
import com.fitness.nutrition.dto.MealPatchRequest;
import com.fitness.nutrition.service.MealService;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Tab Thực đơn (design-thuc-don-v1 §7.3). */
@RestController
@RequestMapping("/api/v1/meals")
public class MealController {

	private final MealService mealService;
	private final CurrentUser currentUser;

	public MealController(MealService mealService, CurrentUser currentUser) {
		this.mealService = mealService;
		this.currentUser = currentUser;
	}

	@GetMapping
	public MealDayResponse day(@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
		return mealService.day(currentUser.id(), date);
	}

	@GetMapping("/history")
	public MealHistoryResponse history(@RequestParam int days) {
		return mealService.history(currentUser.id(), days, LocalDate.now());
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	public List<MealEntryResponse> add(@Valid @RequestBody MealAddRequest request) {
		return mealService.add(currentUser.id(), request.date(), request.items());
	}

	@PatchMapping("/{id}")
	public MealEntryResponse patch(@PathVariable UUID id, @RequestBody MealPatchRequest request) {
		return mealService.patch(currentUser.id(), id, request);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void delete(@PathVariable UUID id) {
		mealService.delete(currentUser.id(), id);
	}

	@PostMapping("/copy")
	@ResponseStatus(HttpStatus.CREATED)
	public List<MealEntryResponse> copy(@Valid @RequestBody MealCopyRequest request) {
		return mealService.copy(currentUser.id(), request.from(), request.to());
	}
}
