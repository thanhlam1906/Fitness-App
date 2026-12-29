package com.fitness.nutrition.controller;

import com.fitness.common.CurrentUser;
import com.fitness.nutrition.dto.NutritionPrefsRequest;
import com.fitness.nutrition.dto.NutritionSettingsResponse;
import com.fitness.nutrition.dto.NutritionTargetRequest;
import com.fitness.nutrition.service.NutritionSettingsService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Mục Dinh dưỡng trong Hồ sơ (design-dinh-duong-v1 §7.1, §7.2). */
@RestController
@RequestMapping("/api/v1/nutrition/settings")
public class NutritionSettingsController {

	private final NutritionSettingsService service;
	private final CurrentUser currentUser;

	public NutritionSettingsController(NutritionSettingsService service, CurrentUser currentUser) {
		this.service = service;
		this.currentUser = currentUser;
	}

	@GetMapping
	public NutritionSettingsResponse get() {
		return service.get(currentUser.id());
	}

	@PatchMapping
	public NutritionSettingsResponse patch(@RequestBody NutritionPrefsRequest request) {
		return service.patch(currentUser.id(), request);
	}

	@PutMapping("/target")
	public NutritionSettingsResponse setTarget(@Valid @RequestBody NutritionTargetRequest request) {
		return service.setTarget(currentUser.id(), request);
	}

	@DeleteMapping("/target")
	public NutritionSettingsResponse clearTarget() {
		return service.clearTarget(currentUser.id());
	}
}
