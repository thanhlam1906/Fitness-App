package com.fitness.assistant.controller;

import com.fitness.assistant.dto.AskResponse;
import com.fitness.assistant.service.FoodPhotoService;
import com.fitness.common.CurrentUser;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** Gửi ảnh món ăn ở ô nhập trợ lý (design-thuc-don-v1 §8.1). Không endpoint nào trả lại ảnh. */
@RestController
@RequestMapping("/api/v1/assistant/photos")
public class FoodPhotoController {

	private final FoodPhotoService photos;
	private final CurrentUser currentUser;

	public FoodPhotoController(FoodPhotoService photos, CurrentUser currentUser) {
		this.photos = photos;
		this.currentUser = currentUser;
	}

	@PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	public AskResponse send(@RequestPart("image") MultipartFile image, @RequestParam UUID threadId,
			@RequestParam(required = false) String note) {
		try {
			return photos.ask(currentUser.id(), threadId, note, image.getBytes());
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}
}
