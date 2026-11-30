-- Gửi video ở ô nhập (doc/design-nhan-bai-video-v1.md §5): video gửi khi chưa biết bài chỉ dùng để nhận nhóm động tác,
-- không chấm. exercise_id đã cho NULL từ V11. Không ràng buộc DETECT phải có thread_id: xoá cuộc trò chuyện đặt
-- thread_id về NULL (V23), ràng buộc đó sẽ chặn việc xoá.
ALTER TABLE video_review_requests
    ADD COLUMN kind text NOT NULL DEFAULT 'GRADE' CHECK (kind IN ('GRADE', 'DETECT'));
