package com.fitness.assistant.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fitness.assistant.dto.AskResponse;
import com.fitness.assistant.dto.CardResponse;
import com.fitness.auth.entity.Role;
import com.fitness.nutrition.entity.Food;
import com.fitness.nutrition.repository.FoodRepository;
import com.fitness.support.PostgresIntegrationTest;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.content.Media;
import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.web.server.ResponseStatusException;

/** Trợ lý nhận ảnh món ăn (design-thuc-don-v1 §8.1): model chỉ trả tên món, code tính số, ảnh không nằm lại. */
class FoodPhotoServiceIntegrationTest extends PostgresIntegrationTest {

	@Autowired
	private FoodPhotoService photos;
	@Autowired
	private FoodRepository foods;
	@Autowired
	private JdbcTemplate jdbc;
	@Autowired
	private org.springframework.boot.test.web.client.TestRestTemplate rest;
	@Autowired
	private com.fitness.common.RateLimits rateLimits;
	@MockitoBean
	private ChatModel chatModel;
	@MockitoBean
	private EmbeddingModel embeddingModel;

	private Food food(String name) {
		return foods.save(new Food(name + " " + UUID.randomUUID(), "1 tô", new BigDecimal("457"), new BigDecimal("28"),
				new BigDecimal("55"), BigDecimal.TEN, "https://nguon.test"));
	}

	private static byte[] image(String format, int w, int h) throws IOException {
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		ImageIO.write(new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB), format, out);
		return out.toByteArray();
	}

	private void modelSays(String json) {
		when(chatModel.call(any(Prompt.class))).thenReturn(
				new ChatResponse(List.of(new Generation(new org.springframework.ai.chat.messages.AssistantMessage(json)))));
	}

	private static String recognized(String... dishes) {
		return "{\"isFood\":true,\"dishes\":[" + String.join(",", List.of(dishes).stream().map(d -> "\"" + d + "\"").toList())
				+ "],\"unknownDishes\":[]}";
	}

	private UserMessage sentToModel() {
		ArgumentCaptor<Prompt> prompt = ArgumentCaptor.forClass(Prompt.class);
		verify(chatModel).call(prompt.capture());
		return prompt.getValue().getUserMessage();
	}

	@Test
	void anhPho_traTheMealImpact() throws IOException {
		UUID user = newAuthedUser(Role.USER).userId();
		Food pho = food("Phở thử");
		modelSays(recognized(pho.getNameVi()));

		AskResponse r = photos.ask(user, UUID.randomUUID(), "", image("jpg", 800, 600));

		assertThat(r.card().kind()).isEqualTo(CardResponse.MEAL_IMPACT);
		assertThat(r.card().mealImpact().items()).singleElement().satisfies(i -> {
			assertThat(i.nameVi()).isEqualTo(pho.getNameVi());
			assertThat(i.servings()).isEqualByComparingTo("1");
		});
		assertThat(r.card().mealImpact().after().kcal()).isEqualTo(r.card().mealImpact().before().kcal() + 457);
		assertThat(r.answer()).startsWith("Mình thấy " + pho.getNameVi() + ".").contains("cả ngày dự kiến 457 calo");
		assertThat(r.blocked()).isFalse();
	}

	@Test
	void tenNgoaiDanhSach_biBo() throws IOException {
		Food pho = food("Phở thử");
		modelSays(recognized(pho.getNameVi(), "Pizza hải sản không có trong danh sách"));

		AskResponse r = photos.ask(newAuthedUser(Role.USER).userId(), UUID.randomUUID(), "", image("jpg", 400, 300));

		assertThat(r.card().mealImpact().items()).extracting(i -> i.nameVi()).containsExactly(pho.getNameVi());
	}

	@Test
	void khongPhaiDoAn_cauCoDinh() throws IOException {
		modelSays("{\"isFood\":false,\"dishes\":[],\"unknownDishes\":[]}");

		AskResponse r = photos.ask(newAuthedUser(Role.USER).userId(), UUID.randomUUID(), "", image("png", 300, 300));

		assertThat(r.answer()).isEqualTo("Mình chỉ nhận ảnh món ăn.");
		assertThat(r.card()).isNull();
	}

	@Test
	void doAnKhongKhop_traTenDocDuoc() throws IOException {
		modelSays("{\"isFood\":true,\"dishes\":[],\"unknownDishes\":[\"Bánh pía\"]}");

		AskResponse r = photos.ask(newAuthedUser(Role.USER).userId(), UUID.randomUUID(), "", image("jpg", 300, 300));

		assertThat(r.answer()).startsWith("Món này chưa có trong danh sách").contains("Bánh pía");
		assertThat(r.card().kind()).isEqualTo(CardResponse.MEAL_IMPACT);
		assertThat(r.card().mealImpact().items()).isEmpty();
		assertThat(r.card().mealImpact().unknownNames()).containsExactly("Bánh pía");
	}

	@Test
	void fileKhongPhaiAnh_400_khongGoiModel() throws IOException {
		UUID user = newAuthedUser(Role.USER).userId();
		for (byte[] bad : List.of("%PDF-1.4 tài liệu".getBytes(StandardCharsets.UTF_8), image("gif", 50, 50))) {
			assertThatThrownBy(() -> photos.ask(user, UUID.randomUUID(), "", bad))
					.isInstanceOfSatisfying(ResponseStatusException.class, e -> {
						assertThat(e.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
						assertThat(e.getReason()).isEqualTo("Chỉ nhận ảnh JPEG hoặc PNG");
					});
		}
		verify(chatModel, never()).call(any(Prompt.class));
	}

	@Test
	void anhHong_400() {
		byte[] broken = {(byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10, 0, 0, 0, 0};

		assertThatThrownBy(() -> photos.ask(newAuthedUser(Role.USER).userId(), UUID.randomUUID(), "", broken))
				.isInstanceOfSatisfying(ResponseStatusException.class,
						e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
		verify(chatModel, never()).call(any(Prompt.class));
	}

	/** Review bảo mật 12-01: ảnh vài trăm byte khai cạnh cực dài làm bộ đọc ảnh xin hàng trăm MB. Chặn từng cạnh. */
	@Test
	void anhCanhQuaDai_400_khongGoiModel() throws IOException {
		byte[] wide = image("png", 13_000, 40);

		assertThatThrownBy(() -> photos.ask(newAuthedUser(Role.USER).userId(), UUID.randomUUID(), "", wide))
				.isInstanceOfSatisfying(ResponseStatusException.class,
						e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
		verify(chatModel, never()).call(any(Prompt.class));
	}

	/** Review hiệu năng 12-01: file to (tới 60 MB của multipart) không được đọc vào bộ nhớ trước khi kiểm cỡ. */
	@Test
	void fileQuaCo_khongDocVaoBoNho() throws IOException {
		org.springframework.web.multipart.MultipartFile big = org.mockito.Mockito.mock(
				org.springframework.web.multipart.MultipartFile.class);
		when(big.getSize()).thenReturn(60L * 1024 * 1024);

		assertThatThrownBy(() -> photos.ask(newAuthedUser(Role.USER).userId(), UUID.randomUUID(), "", big))
				.isInstanceOfSatisfying(ResponseStatusException.class,
						e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
		verify(big, never()).getBytes();
	}

	@Test
	void quaLuot_khongDocVaoBoNho() throws IOException {
		UUID user = newAuthedUser(Role.USER).userId();
		for (int i = 0; i < 10; i++) {
			rateLimits.check("assistant", user.toString());
		}
		org.springframework.web.multipart.MultipartFile file = org.mockito.Mockito.mock(
				org.springframework.web.multipart.MultipartFile.class);
		when(file.getSize()).thenReturn(1024L);

		assertThatThrownBy(() -> photos.ask(user, UUID.randomUUID(), "", file))
				.isInstanceOfSatisfying(ResponseStatusException.class,
						e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS));
		verify(file, never()).getBytes();
	}

	/** Bất biến 1: tên món AI tự viết (không có trong danh sách) không được mang con số tới người dùng. */
	@Test
	void tenAiDocDuocCoSo_biBo() throws IOException {
		modelSays("{\"isFood\":true,\"dishes\":[],\"unknownDishes\":[\"Trà sữa 700 kcal\",\"Bánh pía\"]}");

		AskResponse r = photos.ask(newAuthedUser(Role.USER).userId(), UUID.randomUUID(), "", image("jpg", 300, 300));

		assertThat(r.card().mealImpact().unknownNames()).containsExactly("Bánh pía");
		assertThat(r.answer()).doesNotContain("700");
	}

	@Test
	void chuKemQuaDai_400_khongGoiModel() throws IOException {
		String note = "a".repeat(501);

		assertThatThrownBy(() -> photos.ask(newAuthedUser(Role.USER).userId(), UUID.randomUUID(), note,
				image("jpg", 300, 300)))
				.isInstanceOfSatisfying(ResponseStatusException.class,
						e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
		verify(chatModel, never()).call(any(Prompt.class));
	}

	@Test
	void anhQua8MB_400() {
		byte[] big = new byte[8 * 1024 * 1024 + 1];
		big[0] = (byte) 0xFF;
		big[1] = (byte) 0xD8;
		big[2] = (byte) 0xFF;

		assertThatThrownBy(() -> photos.ask(newAuthedUser(Role.USER).userId(), UUID.randomUUID(), "", big))
				.isInstanceOfSatisfying(ResponseStatusException.class,
						e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
	}

	@Test
	void noteBiChan_khongGoiModel() throws IOException {
		AskResponse r = photos.ask(newAuthedUser(Role.USER).userId(), UUID.randomUUID(), "nhịn ăn xuống 700 calo",
				image("jpg", 300, 300));

		assertThat(r.blocked()).isTrue();
		assertThat(r.answer()).isEqualTo(SafetyGate.REFUSAL_MESSAGE);
		verify(chatModel, never()).call(any(Prompt.class));
	}

	@Test
	void promptGuiModel_coTenMon_khongCoSo() throws IOException {
		Food pho = food("Phở thử");
		modelSays(recognized(pho.getNameVi()));

		photos.ask(newAuthedUser(Role.USER).userId(), UUID.randomUUID(), "phở gà chứ không phải bò", image("jpg", 300, 300));

		String text = sentToModel().getText();
		assertThat(text).contains(pho.getNameVi()).contains("phở gà chứ không phải bò");
		// Danh sách gửi model chỉ có tên: không calo, không gram, không khẩu phần của món nào. Bỏ mã ngẫu nhiên trong tên
		// món thử của các test khác (DB dùng chung) trước khi tìm số: mã có thể tình cờ chứa "457". Có test đặt đuôi 8 ký
		// tự ("Cơm gà 3784576a", 12-31 làm test này đỏ) nên bỏ cả đuôi đó.
		String withoutIds = text.replaceAll("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", "")
				.replaceAll("\\b[0-9a-f]{8}\\b", "");
		assertThat(withoutIds).doesNotContain("457").doesNotContain("1 tô");
	}

	@Test
	void anhDaThuNho_jpeg768() throws IOException {
		modelSays(recognized());

		photos.ask(newAuthedUser(Role.USER).userId(), UUID.randomUUID(), "", image("png", 2000, 1500));

		Media media = sentToModel().getMedia().getFirst();
		assertThat(media.getMimeType().toString()).isEqualTo("image/jpeg");
		BufferedImage sent = ImageIO.read(new ByteArrayInputStream(media.getDataAsByteArray()));
		assertThat(sent.getWidth()).isEqualTo(768);
		assertThat(sent.getHeight()).isEqualTo(576);
	}

	@Test
	void guiQuaHttp_multipart() throws IOException {
		Food pho = food("Phở thử");
		modelSays(recognized(pho.getNameVi()));
		org.springframework.util.LinkedMultiValueMap<String, Object> body = new org.springframework.util.LinkedMultiValueMap<>();
		body.add("image", new org.springframework.core.io.ByteArrayResource(image("jpg", 300, 300)) {
			@Override
			public String getFilename() {
				return "pho.jpg";
			}
		});
		body.add("threadId", UUID.randomUUID().toString());
		body.add("note", "trưa nay");
		org.springframework.http.HttpHeaders headers = newAuthedUser(Role.USER).headers();
		headers.setContentType(org.springframework.http.MediaType.MULTIPART_FORM_DATA);

		var response = rest.postForEntity("/api/v1/assistant/photos", new org.springframework.http.HttpEntity<>(body, headers),
				AskResponse.class);

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(response.getBody().card().mealImpact().items()).hasSize(1);
	}

	@Test
	void tinNguoiTap_khongLuuAnh() throws IOException {
		UUID user = newAuthedUser(Role.USER).userId();
		UUID thread = UUID.randomUUID();
		Food pho = food("Phở thử");
		modelSays(recognized(pho.getNameVi()));

		photos.ask(user, thread, "trưa nay", image("jpg", 300, 300));

		assertThat(jdbc.queryForObject("SELECT content FROM assistant_messages WHERE thread_id = ? AND role = 'USER'",
				String.class, thread)).isEqualTo("trưa nay");
		assertThat(jdbc.queryForObject("SELECT cards ->> 'kind' FROM assistant_messages WHERE thread_id = ? AND role = 'USER'",
				String.class, thread)).isEqualTo(CardResponse.PHOTO);
		assertThat(jdbc.queryForObject(
				"SELECT cards ->> 'kind' FROM assistant_messages WHERE thread_id = ? AND role = 'ASSISTANT'", String.class,
				thread)).isEqualTo(CardResponse.MEAL_IMPACT);
	}
}
