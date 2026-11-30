package com.fitness.assistant;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.auth.entity.Role;
import com.fitness.support.PostgresIntegrationTest;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/** V23 (design-cham-form-chat-v1 §5.5, §8): thread lưu trên máy chủ, xoá thread giữ lần chấm và góp ý. */
class MigrationV23IntegrationTest extends PostgresIntegrationTest {

	private static final String MARK = "-- điền thread cũ";

	@Autowired
	private JdbcTemplate jdbc;

	/**
	 * Flyway chạy V23 trên DB rỗng nên không có tin cũ để điền. Chạy lại đúng khối điền của file V23 trên tin cũ không
	 * có thread (bỏ FK tạm để giả lập trạng thái trước V23).
	 */
	@Test
	void v23_dienThreadTuTinCu_tieuDeLaCauHoiDau() throws Exception {
		UUID user = newAuthedUser(Role.USER).userId();
		UUID thread = UUID.randomUUID();
		String sql = Files.readString(Path.of("src/main/resources/db/migration/V23__cham_form_chat.sql"));
		String fill = sql.substring(sql.indexOf(MARK) + MARK.length(), sql.lastIndexOf(MARK));

		jdbc.execute("ALTER TABLE assistant_messages DROP CONSTRAINT assistant_messages_thread_fk");
		try {
			jdbc.update("INSERT INTO assistant_messages (user_id, thread_id, role, content, created_at) "
					+ "VALUES (?, ?, 'USER', ?, now() - interval '2 minutes')", user, thread,
					"Vì sao tải squat tuần này tăng lên so với tuần trước, mình thấy nặng hơn nhiều");
			jdbc.update("INSERT INTO assistant_messages (user_id, thread_id, role, content) VALUES (?, ?, 'ASSISTANT', 'đáp')",
					user, thread);
			jdbc.execute("DELETE FROM assistant_threads WHERE user_id = '" + user + "'");
			jdbc.execute(fill);
		} finally {
			jdbc.execute("DELETE FROM assistant_messages WHERE thread_id NOT IN (SELECT id FROM assistant_threads)");
			jdbc.execute("ALTER TABLE assistant_messages ADD CONSTRAINT assistant_messages_thread_fk "
					+ "FOREIGN KEY (thread_id) REFERENCES assistant_threads(id) ON DELETE CASCADE");
		}

		String title = jdbc.queryForObject("SELECT title FROM assistant_threads WHERE id = ?", String.class, thread);
		assertThat(title).hasSize(60).startsWith("Vì sao tải squat tuần này tăng lên");
		assertThat(jdbc.queryForObject("SELECT user_id FROM assistant_threads WHERE id = ?", UUID.class, thread))
				.isEqualTo(user);
	}

	@Test
	void xoaThread_xoaTin_giuLanCham_threadIdVeNull() {
		UUID user = newAuthedUser(Role.USER).userId();
		UUID thread = thread(user);
		jdbc.update("INSERT INTO assistant_messages (user_id, thread_id, role, content) VALUES (?, ?, 'USER', 'hỏi')",
				user, thread);
		UUID request = jdbc.queryForObject("INSERT INTO video_review_requests (user_id, thread_id) VALUES (?, ?) RETURNING id",
				UUID.class, user, thread);

		jdbc.update("DELETE FROM assistant_threads WHERE id = ?", thread);

		assertThat(jdbc.queryForObject("SELECT count(*) FROM assistant_messages WHERE thread_id = ?", Long.class, thread))
				.isZero();
		assertThat(jdbc.queryForObject("SELECT thread_id FROM video_review_requests WHERE id = ?", UUID.class, request))
				.isNull();
	}

	@Test
	void xoaTin_giuGopY_conSnapshot() {
		UUID user = newAuthedUser(Role.USER).userId();
		UUID thread = thread(user);
		UUID answer = jdbc.queryForObject("INSERT INTO assistant_messages (user_id, thread_id, role, content) "
				+ "VALUES (?, ?, 'ASSISTANT', 'đáp') RETURNING id", UUID.class, user, thread);
		UUID feedback = jdbc.queryForObject("INSERT INTO cue_feedback (user_id, assistant_message_id, is_wrong, "
				+ "answer_snapshot) VALUES (?, ?, true, 'đáp') RETURNING id", UUID.class, user, answer);

		jdbc.update("DELETE FROM assistant_threads WHERE id = ?", thread);

		assertThat(jdbc.queryForObject("SELECT answer_snapshot FROM cue_feedback WHERE id = ?", String.class, feedback))
				.isEqualTo("đáp");
		assertThat(jdbc.queryForObject("SELECT assistant_message_id FROM cue_feedback WHERE id = ?", UUID.class, feedback))
				.isNull();
	}

	private UUID thread(UUID user) {
		UUID id = UUID.randomUUID();
		jdbc.update("INSERT INTO assistant_threads (id, user_id, title) VALUES (?, ?, 't')", id, user);
		return id;
	}
}
