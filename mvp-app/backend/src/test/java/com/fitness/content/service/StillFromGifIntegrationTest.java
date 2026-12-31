package com.fitness.content.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fitness.support.PostgresIntegrationTest;
import db.migration.V30__still_from_gif_first_frame;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import javax.imageio.ImageIO;
import javax.sql.DataSource;
import org.flywaydb.core.api.migration.Context;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Migration V30: ảnh tĩnh bài seed có GIF đổi sang khung đầu của GIF, cùng kiểu hình vẽ nền trắng với ảnh động và
 * kho bài (người dùng chốt 12-31). Bài không có GIF giữ ảnh chụp.
 */
class StillFromGifIntegrationTest extends PostgresIntegrationTest {

	@Autowired
	private JdbcTemplate jdbc;

	@Autowired
	private DataSource dataSource;

	static byte[] seed(String file) throws IOException {
		try (InputStream in = new ClassPathResource("exercise-images/" + file).getInputStream()) {
			return in.readAllBytes();
		}
	}

	private byte[] still(String slug) {
		return jdbc.queryForObject("SELECT bytes FROM exercise_images WHERE slug = ? AND kind = 'STILL'", byte[].class,
				slug);
	}

	/** Chênh lệch trung bình mỗi kênh màu (0..255); JPEG nén nên không so từng byte. */
	private static double meanDiff(BufferedImage a, BufferedImage b) {
		long sum = 0;
		for (int y = 0; y < a.getHeight(); y++) {
			for (int x = 0; x < a.getWidth(); x++) {
				int p = a.getRGB(x, y);
				int q = b.getRGB(x, y);
				for (int shift = 0; shift <= 16; shift += 8) {
					sum += Math.abs((p >> shift & 0xFF) - (q >> shift & 0xFF));
				}
			}
		}
		return sum / (3.0 * a.getWidth() * a.getHeight());
	}

	private static BufferedImage onWhite(BufferedImage src) {
		BufferedImage out = new BufferedImage(src.getWidth(), src.getHeight(), BufferedImage.TYPE_INT_RGB);
		Graphics2D g = out.createGraphics();
		g.drawImage(src, 0, 0, Color.WHITE, null);
		g.dispose();
		return out;
	}

	@Test
	void baiCoGif_anhTinhLaKhungDauCuaGif() throws IOException {
		byte[] bytes = still("barbell-back-squat");

		assertThat(bytes).isNotEqualTo(seed("barbell-back-squat.jpg"));
		assertThat(ExerciseImageService.detectType(bytes)).isEqualTo("image/jpeg");
		assertThat(jdbc.queryForObject(
				"SELECT content_type FROM exercise_images WHERE slug = 'barbell-back-squat' AND kind = 'STILL'",
				String.class)).isEqualTo("image/jpeg");
		BufferedImage img = ImageIO.read(new ByteArrayInputStream(bytes));
		BufferedImage firstFrame = onWhite(ImageIO.read(new ByteArrayInputStream(seed("barbell-back-squat.gif"))));
		assertThat(img.getWidth()).isEqualTo(firstFrame.getWidth());
		assertThat(img.getHeight()).isEqualTo(firstFrame.getHeight());
		assertThat(meanDiff(img, firstFrame)).isLessThan(4);
	}

	@Test
	void baiKhongCoGif_giuAnhChup() throws IOException {
		assertThat(still("bodyweight-squat")).isEqualTo(seed("bodyweight-squat.jpg"));
	}

	@Test
	void chayLai_chiThayAnhConBanGoc_vaDoiMocSuaBai() throws Exception {
		Timestamp old = Timestamp.from(Instant.parse("2020-01-01T00:00:00Z"));
		byte[] adminPhoto = seed("goblet-squat.jpg");
		try (Connection conn = dataSource.getConnection()) {
			conn.setAutoCommit(false);
			try {
				// barbell-back-squat quay về ảnh chụp V17; deadlift là ảnh admin tự tải lên.
				setStill(conn, "barbell-back-squat", seed("barbell-back-squat.jpg"));
				setStill(conn, "deadlift", adminPhoto);
				try (PreparedStatement ps = conn.prepareStatement(
						"UPDATE exercises SET updated_at = ? WHERE slug IN ('barbell-back-squat', 'deadlift')")) {
					ps.setTimestamp(1, old);
					ps.executeUpdate();
				}
				migrate(conn);

				assertThat(stillOf(conn, "barbell-back-squat")).isNotEqualTo(seed("barbell-back-squat.jpg"));
				assertThat(updatedAt(conn, "barbell-back-squat")).isAfter(old);
				assertThat(stillOf(conn, "deadlift")).isEqualTo(adminPhoto);
				assertThat(updatedAt(conn, "deadlift")).isEqualTo(old);
			} finally {
				conn.rollback();
			}
		}
	}

	@Test
	void anhDongKhongDocDuoc_giuAnhChup_khongChanKhoiDong() throws Exception {
		try (Connection conn = dataSource.getConnection()) {
			conn.setAutoCommit(false);
			try {
				setStill(conn, "barbell-back-squat", seed("barbell-back-squat.jpg"));
				setStill(conn, "deadlift", seed("deadlift.jpg"));
				setStill(conn, "bent-over-row", seed("bent-over-row.jpg"));
				// Admin thay ảnh động: file GIF hỏng (detectType chỉ soi byte đầu nên vẫn nhận) và WebP (JDK không đọc được).
				setAnimated(conn, "deadlift", "image/gif", "GIF89a hỏng".getBytes(StandardCharsets.UTF_8));
				setAnimated(conn, "bent-over-row", "image/webp", "RIFF\0\0\0\0WEBPVP8 ".getBytes(StandardCharsets.UTF_8));

				migrate(conn);

				assertThat(stillOf(conn, "deadlift")).isEqualTo(seed("deadlift.jpg"));
				assertThat(stillOf(conn, "bent-over-row")).isEqualTo(seed("bent-over-row.jpg"));
				assertThat(stillOf(conn, "barbell-back-squat")).isNotEqualTo(seed("barbell-back-squat.jpg"));
			} finally {
				conn.rollback();
			}
		}
	}

	private static void migrate(Connection conn) throws Exception {
		Context context = mock(Context.class);
		when(context.getConnection()).thenReturn(conn);
		new V30__still_from_gif_first_frame().migrate(context);
	}

	private static void setAnimated(Connection conn, String slug, String type, byte[] bytes) throws Exception {
		try (PreparedStatement ps = conn.prepareStatement(
				"UPDATE exercise_images SET bytes = ?, content_type = ? WHERE slug = ? AND kind = 'ANIMATED'")) {
			ps.setBytes(1, bytes);
			ps.setString(2, type);
			ps.setString(3, slug);
			ps.executeUpdate();
		}
	}

	private static void setStill(Connection conn, String slug, byte[] bytes) throws Exception {
		try (PreparedStatement ps = conn.prepareStatement(
				"UPDATE exercise_images SET bytes = ?, content_type = 'image/jpeg' WHERE slug = ? AND kind = 'STILL'")) {
			ps.setBytes(1, bytes);
			ps.setString(2, slug);
			ps.executeUpdate();
		}
	}

	private static byte[] stillOf(Connection conn, String slug) throws Exception {
		try (PreparedStatement ps = conn.prepareStatement(
				"SELECT bytes FROM exercise_images WHERE slug = ? AND kind = 'STILL'")) {
			ps.setString(1, slug);
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				return rs.getBytes(1);
			}
		}
	}

	private static Timestamp updatedAt(Connection conn, String slug) throws Exception {
		try (PreparedStatement ps = conn.prepareStatement("SELECT updated_at FROM exercises WHERE slug = ?")) {
			ps.setString(1, slug);
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				return rs.getTimestamp(1);
			}
		}
	}
}
