package com.fitness.stretch.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

/** Ngày lấy theo máy người dùng (ô hôm nay của màn Lịch), không theo giờ máy chủ: hai bên lệch múi giờ. */
public record StretchDoneRequest(@NotNull LocalDate date, @NotBlank @Size(max = 100) String slug) {
}
