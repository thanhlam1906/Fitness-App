package com.fitness.assistant.dto;

import jakarta.validation.constraints.NotNull;
import java.util.UUID;

public record PickRequest(@NotNull UUID exerciseId) {
}
