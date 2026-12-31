package db.migration;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.Arrays;
import javax.imageio.ImageIO;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;

/**
 * Ảnh tĩnh bài seed (V17) là ảnh chụp phòng tập, lệch kiểu hình vẽ nền trắng của ảnh động và kho bài V20 khi đứng
 * cạnh nhau trên màn Lịch. Bài có ảnh động thì lấy khung đầu làm ảnh tĩnh, JPEG cùng cỡ GIF như ảnh kho (người dùng
 * chốt 12-31). Chỉ thay khi ảnh tĩnh còn y file V17 nạp: admin đã thay thì giữ. Bài không có ảnh động giữ ảnh chụp.
 */
public class V30__still_from_gif_first_frame extends BaseJavaMigration {

	@Override
	public void migrate(Context context) throws Exception {
		Connection conn = context.getConnection();
		Resource[] photos = new PathMatchingResourcePatternResolver(getClass().getClassLoader())
				.getResources("classpath:exercise-images/*.jpg");
		try (PreparedStatement select = conn.prepareStatement("""
				SELECT s.bytes, a.bytes FROM exercise_images s
				JOIN exercise_images a ON a.slug = s.slug AND a.kind = 'ANIMATED' AND a.url IS NULL
				WHERE s.slug = ? AND s.kind = 'STILL' AND s.url IS NULL
				""");
				PreparedStatement saveStill = conn.prepareStatement("""
						UPDATE exercise_images SET content_type = 'image/jpeg', bytes = ?, updated_at = now()
						WHERE slug = ? AND kind = 'STILL'
						""");
				// Đổi mốc sửa bài để `?v=` trên địa chỉ ảnh đổi theo: máy người tập giữ ảnh có `?v=` hẳn một năm.
				PreparedStatement touch = conn.prepareStatement("UPDATE exercises SET updated_at = now() WHERE slug = ?")) {
			for (Resource photo : photos) {
				String name = photo.getFilename();
				String slug = name.substring(0, name.lastIndexOf('.'));
				select.setString(1, slug);
				try (ResultSet rs = select.executeQuery(); InputStream in = photo.getInputStream()) {
					if (!rs.next() || !Arrays.equals(rs.getBytes(1), in.readAllBytes())) {
						continue;
					}
					byte[] jpeg = firstFrameJpeg(rs.getBytes(2));
					if (jpeg == null) {
						continue;
					}
					saveStill.setBytes(1, jpeg);
					saveStill.setString(2, slug);
					saveStill.executeUpdate();
					touch.setString(1, slug);
					touch.executeUpdate();
				}
			}
		}
	}

	/**
	 * Khung đầu thành JPEG; null nếu không đọc được. Ảnh động admin thay có thể là WebP (JDK không đọc) hay GIF hỏng
	 * (lúc tải lên chỉ soi byte đầu): bỏ qua bài đó, giữ ảnh chụp, không để một ảnh chặn máy chủ khởi động.
	 */
	private static byte[] firstFrameJpeg(byte[] gif) throws IOException {
		BufferedImage frame;
		try {
			frame = ImageIO.read(new ByteArrayInputStream(gif)); // ImageIO.read lấy khung đầu
		} catch (IOException | RuntimeException e) {
			return null;
		}
		if (frame == null) {
			return null;
		}
		BufferedImage rgb = new BufferedImage(frame.getWidth(), frame.getHeight(), BufferedImage.TYPE_INT_RGB);
		Graphics2D g = rgb.createGraphics();
		g.drawImage(frame, 0, 0, Color.WHITE, null); // JPEG không có kênh trong suốt: lót trắng như nền GIF
		g.dispose();
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		ImageIO.write(rgb, "jpg", out);
		return out.toByteArray();
	}
}
