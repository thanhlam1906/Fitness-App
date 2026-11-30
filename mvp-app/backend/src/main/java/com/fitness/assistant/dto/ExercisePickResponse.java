package com.fitness.assistant.dto;

import java.util.UUID;

/** Một bài trong thẻ "bạn chọn bài muốn chấm": bấm vào thì mở thẻ chấm form, không qua LLM. */
public record ExercisePickResponse(UUID id, String nameEn) {
}
