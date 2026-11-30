-- Chấm form trong trợ lý (doc/design-cham-form-chat-v1.md §5.5). Cuộc trò chuyện lưu trên máy chủ thay cho bản
-- localStorage; lần chấm gắn cuộc trò chuyện; bài có nhóm động tác để analyzer loại video sai bài; góp ý "cái này
-- sai" giữ lại khi người tập xoá cuộc trò chuyện.

CREATE TABLE assistant_threads (
    id         uuid PRIMARY KEY,
    user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title      text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON assistant_threads (user_id, updated_at DESC);

-- điền thread cũ
INSERT INTO assistant_threads (id, user_id, title, created_at, updated_at)
SELECT t.thread_id, t.user_id,
       left(coalesce((SELECT q.content FROM assistant_messages q
                       WHERE q.thread_id = t.thread_id AND q.role = 'USER'
                       ORDER BY q.created_at LIMIT 1), 'Cuộc trò chuyện'), 60),
       t.first_at, t.last_at
FROM (SELECT thread_id, min(user_id::text)::uuid AS user_id, min(created_at) AS first_at, max(created_at) AS last_at
        FROM assistant_messages GROUP BY thread_id) t
ON CONFLICT (id) DO NOTHING;
-- điền thread cũ

ALTER TABLE assistant_messages
    ADD COLUMN cards jsonb,
    ADD COLUMN review_request_id uuid REFERENCES video_review_requests(id) ON DELETE SET NULL,
    ADD CONSTRAINT assistant_messages_thread_fk FOREIGN KEY (thread_id) REFERENCES assistant_threads(id) ON DELETE CASCADE;
-- Khoá idempotent của API tạo nhận xét: mỗi lần chấm chỉ một tin nhận xét, kể cả khi hai tab gọi cùng lúc.
CREATE UNIQUE INDEX assistant_messages_review_comment_uq
    ON assistant_messages (review_request_id) WHERE review_request_id IS NOT NULL AND role = 'ASSISTANT';

ALTER TABLE video_review_requests
    ADD COLUMN thread_id uuid REFERENCES assistant_threads(id) ON DELETE SET NULL,
    ADD COLUMN parent_request_id uuid REFERENCES video_review_requests(id);
CREATE INDEX ON video_review_requests (thread_id) WHERE thread_id IS NOT NULL;

-- Seed nhóm động tác ở R__seed_movement_family.sql: DB mới chạy V23 trước khi R__seed_content tạo bài.
ALTER TABLE exercises
    ADD COLUMN movement_family text CHECK (movement_family IN ('SQUAT', 'PUSHUP', 'LUNGE'));

-- Góp ý giữ lại khi tin bị xoá: chép câu hỏi, câu trả lời và đoạn tài liệu để Kho kiến thức và Tổng quan còn đếm,
-- còn hiện câu bị báo sai.
ALTER TABLE cue_feedback
    ADD COLUMN answer_snapshot text,
    ADD COLUMN question_snapshot text,
    ADD COLUMN chunk_ids_snapshot uuid[];
UPDATE cue_feedback f
   SET answer_snapshot = m.content,
       chunk_ids_snapshot = m.chunk_ids,
       question_snapshot = (SELECT q.content FROM assistant_messages q
                             WHERE q.thread_id = m.thread_id AND q.role = 'USER' AND q.created_at <= m.created_at
                             ORDER BY q.created_at DESC LIMIT 1)
  FROM assistant_messages m
 WHERE m.id = f.assistant_message_id;
ALTER TABLE cue_feedback DROP CONSTRAINT cue_feedback_assistant_message_id_fkey;
ALTER TABLE cue_feedback
    ADD CONSTRAINT cue_feedback_assistant_message_id_fkey
        FOREIGN KEY (assistant_message_id) REFERENCES assistant_messages(id) ON DELETE SET NULL;
ALTER TABLE cue_feedback DROP CONSTRAINT cue_feedback_check;
ALTER TABLE cue_feedback
    ADD CONSTRAINT cue_feedback_check
        CHECK (num_nonnulls(review_result_id, load_decision_id, assistant_message_id) = 1
            OR (num_nonnulls(review_result_id, load_decision_id, assistant_message_id) = 0
                AND answer_snapshot IS NOT NULL));
