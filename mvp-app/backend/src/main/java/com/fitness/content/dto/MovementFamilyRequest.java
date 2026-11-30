package com.fitness.content.dto;

import jakarta.validation.constraints.Pattern;

/** null = không kiểm nhóm động tác (design-cham-form-chat-v1 §5.3). */
public record MovementFamilyRequest(@Pattern(regexp = "SQUAT|PUSHUP|LUNGE") String movementFamily) {
}
