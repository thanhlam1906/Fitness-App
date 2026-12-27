package com.fitness.assistant.service.retrieval;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Bậc 1 (concept-chatbot-v1.md §5.1): full-text thuần, không embedding. Trả về
 * chunk cho câu hỏi nhóm A, hoặc rỗng nếu không có gì đủ liên quan — rỗng thì
 * AssistantService phải trả lời "không có trong tài liệu", không suy diễn (§8).
 *
 * plainto_tsquery AND toàn bộ từ trượt câu hỏi tự nhiên ("RPE là gì" không khớp
 * gì vì "là"/"gì" không có trong corpus). Chuyển sang OR thì lấy rác: câu hỏi
 * ngoài corpus vẫn ra kết quả nếu nó có một từ chung ("giảm" trong "giảm mỡ" ăn
 * theo "giảm tải"). Sửa: bỏ hư từ trước khi query, và loại kết quả chỉ khớp
 * dưới một nửa số từ nội dung (ts_rank thấp không tự nói lên điều đó — số từ
 * khớp mới nói).
 */
@Service
public class FtsRetriever {

	// ponytail: danh sách cứng, không phải bộ stopword đầy đủ tiếng Việt — đủ
	// cho câu hỏi kiểu "X là gì", "có nên Y không". Mở rộng khi eval (§11) chỉ
	// ra từ nào còn lọt.
	//
	// eval-v1 (44 câu, xem eval/report-v1.md): "RPE dùng để làm gì trong theo dõi
	// tập luyện?" tìm ra 0 chunk dù corpus nói rất nhiều về RPE — "tập"/"luyện"
	// xuất hiện trong gần MỌI chunk (corpus nào chẳng nói về tập luyện), nên chúng
	// pha loãng ngưỡng khớp 50% chứ không lọc được gì. Thêm nhóm "phổ biến trong
	// domain, không phân biệt được chunk nào" — khác STOPWORDS ngữ pháp ở trên,
	// nhưng cùng tác dụng khi tính minMatches.
	private static final Set<String> STOPWORDS = Set.of(
			"là", "gì", "có", "không", "nên", "thì", "và", "hay", "hoặc", "hoặc là",
			"của", "cho", "được", "bị", "ạ", "vậy", "à", "sao", "như", "thế", "nào",
			"mình", "tôi", "bạn", "mấy", "một", "các", "những", "để", "khi", "với",
			"dùng", "làm", "trong", "theo", "dõi", "luyện", "tập", "việc", "giúp",
			"cách", "ra", "đi", "lại", "đây", "đó", "này", "kia", "đang", "sẽ", "đã",
			"rất", "cả", "hơn", "từ", "đến");

	private static final Pattern WORD = Pattern.compile("\\p{L}+");

	private final JdbcTemplate jdbc;

	public FtsRetriever(JdbcTemplate jdbc) {
		this.jdbc = jdbc;
	}

	public record Chunk(UUID id, String documentTitle, String headingPath, String content) {
	}

	public List<Chunk> search(String question, int limit) {
		// NFC trước khi tách từ: câu gõ bằng bảng mã Unicode tổ hợp (NFD) có dấu là ký tự riêng, \p{L}+ cắt
		// "cường" thành "cu", "o", "ng", và hư từ không còn bằng bản dựng sẵn trong STOPWORDS.
		String nfc = java.text.Normalizer.normalize(question, java.text.Normalizer.Form.NFC);
		List<String> words = WORD.matcher(nfc.toLowerCase()).results()
				.map(m -> m.group())
				.filter(w -> !STOPWORDS.contains(w))
				// Bỏ dấu để so được với nội dung đã bỏ dấu ở countMatches: từ còn dấu ("cường") không
				// bao giờ khớp "cuong". Lọc hư từ phải chạy TRƯỚC bước này vì STOPWORDS viết có dấu:
				// bỏ dấu trước thì "là" thành "la" và lọt qua.
				.map(FtsRetriever::immutableFold)
				.toList();
		if (words.isEmpty()) {
			return List.of();
		}
		String tsquery = String.join(" | ", words);
		int minMatches = Math.max(1, (words.size() + 1) / 2); // > 50%, làm tròn lên

		// Lấy dư (limit*3) vì lọc "khớp >= 50% số từ" chạy ở Java sau đó — ts_rank
		// không tự nói lên tỉ lệ khớp, phải đếm bằng tay.
		return jdbc.query("""
				SELECT c.id, d.title, c.heading_path, c.content
				FROM doc_chunks c
				JOIN documents d ON d.id = c.document_id
				WHERE c.ts @@ to_tsquery('simple', immutable_unaccent(?))
				ORDER BY ts_rank(c.ts, to_tsquery('simple', immutable_unaccent(?))) DESC
				LIMIT ?
				""",
				(rs, i) -> new Chunk(
						UUID.fromString(rs.getString("id")), rs.getString("title"),
						rs.getString("heading_path"), rs.getString("content")),
				tsquery, tsquery, limit * 3L)
				.stream()
				.filter(c -> countMatches(c.content(), words) >= minMatches)
				.limit(limit)
				.toList();
	}

	// So nguyên từ, không so chuỗi con: bỏ dấu xong "ăn" thành "an", mà "an" nằm trong "tuan", "sang",
	// nên so chuỗi con thì đoạn chỉ chung một từ với câu hỏi vẫn vượt ngưỡng khớp.
	private long countMatches(String content, List<String> words) {
		Set<String> tokens = WORD.matcher(immutableFold(content)).results()
				.map(m -> m.group())
				.collect(Collectors.toSet());
		return words.stream().filter(tokens::contains).count();
	}

	// Java không có unaccent — chuẩn hoá bằng NFD + bỏ dấu, khớp cách Postgres unaccent làm.
	private static String immutableFold(String s) {
		String n = java.text.Normalizer.normalize(s.toLowerCase(), java.text.Normalizer.Form.NFD);
		return n.replaceAll("\\p{M}", "").replace("đ", "d");
	}
}
