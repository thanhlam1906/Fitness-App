package com.fitness.stretch.dto;

import java.time.Instant;
import java.util.List;

/**
 * Một bài giãn của ngày. holdSeconds và perSide do code đặt (StretchService), app đếm giờ theo đó.
 * imageVersion để trình duyệt giữ ảnh như các bài khác.
 */
public record StretchResponse(String slug, String name, int holdSeconds, boolean perSide, List<String> steps,
		Instant imageVersion, boolean done) {
}
