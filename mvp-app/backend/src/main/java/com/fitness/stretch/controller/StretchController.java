package com.fitness.stretch.controller;

import com.fitness.common.CurrentUser;
import com.fitness.stretch.dto.StretchDayResponse;
import com.fitness.stretch.dto.StretchDoneRequest;
import com.fitness.stretch.service.StretchService;
import jakarta.validation.Valid;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Giãn cơ ngày nghỉ (doc/design-gian-co-ngay-nghi-v1.md). */
@RestController
@RequestMapping("/api/v1/stretches")
public class StretchController {

	private final StretchService stretchService;
	private final CurrentUser currentUser;

	public StretchController(StretchService stretchService, CurrentUser currentUser) {
		this.stretchService = stretchService;
		this.currentUser = currentUser;
	}

	@GetMapping
	public StretchDayResponse day(@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
		return stretchService.day(currentUser.id(), date);
	}

	@PostMapping("/done")
	public ResponseEntity<Void> markDone(@Valid @RequestBody StretchDoneRequest request) {
		stretchService.markDone(currentUser.id(), request);
		return ResponseEntity.noContent().build();
	}
}
