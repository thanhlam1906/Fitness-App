package com.fitness.profile.dto;

/**
 * % mỡ cơ thể ước tính từ số đo vòng (design-dinh-duong-v1 §7.1b). `pct` chỉ có khi `status` là OK. Các trạng thái
 * khác để màn Hồ sơ hiện đúng lý do: MISSING thiếu số đo, NEED_GENDER giới tính không phải Nam hay Nữ, OUT_OF_RANGE
 * số đo ra kết quả vô lý (đo nhầm).
 */
public record BodyFatResponse(Integer pct, String status) {
}
