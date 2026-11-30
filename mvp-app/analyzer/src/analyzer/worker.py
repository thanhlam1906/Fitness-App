# -*- coding: utf-8 -*-
"""Một job chấm form — doc/design-cham-form-nguong-v1.md §6, doc/design-cham-form-chat-v1.md §5.2.

video → kiểm từng clip (đọc được, đủ người trong khung, góc quay, đúng nhóm động tác, đủ rep) → bộ số của các clip
hợp lệ → so với ngưỡng admin nhập (form_checks) → lưu. Tách khỏi __main__.py để test bằng Db giả: file này không
import psycopg.

Ném exception = lỗi tạm (mạng, DB): vòng poll requeue, tối đa 3 lần.
"""
from __future__ import annotations

import logging

from .pipeline import validity as v
from .pipeline.features import view_features
from .pipeline.geometry import frame_metrics
from .pipeline.pose import PoseError
from .pipeline.recognize import recognize
from .pipeline.reps import segment_generic
from .pipeline.viewpoint import classify
from .scoring import MIN_REPS, grade_check, pick_primary
from .viewpoints import LABEL_VI, UNKNOWN

log = logging.getLogger("analyzer")

ALL_CLIPS_INVALID = "ALL_CLIPS_INVALID"


def process(job, db, storage, reader, cfg) -> None:
    if job.kind == "DETECT":
        _detect(job, db, storage, reader, cfg)
        return
    features = job.features
    checks = db.load_form_checks(job.exercise_id) if job.exercise_id else []
    if features is None:
        if not checks:
            # Không có khớp đang bật thì không có gì để kiểm góc hay chấm: xoá clip, báo lỗi cấu hình.
            delete_clips(db, storage, job.id)
            db.mark_failed(job.id, "Bài này chưa có tiêu chí chấm.")
            return
        needed = {c.valid_viewpoints[0] for c in checks}
        views = _views(db.load_clips(job.id), storage, reader, cfg, needed, job.movement_family)
        parent = db.load_parent_features(job.id) if job.parent_request_id else None
        features = {"views": _merge(parent, views)}
        db.save_features(job.id, features)
    # Có bộ số rồi thì clip hết việc: xoá ngay (N2), ở mọi nhánh kể cả khi mọi clip lỗi.
    delete_clips(db, storage, job.id)
    # Kiểm sau cả hai nhánh: job chạy lại từ bộ số đã lưu (analyzer chết sau save_features) vẫn phải REJECTED.
    # Bộ số cũ trước khi có kiểm từng clip không có khoá "valid": coi là hợp lệ như lúc chấm.
    if not any(view.get("valid", True) for view in features["views"]):
        db.mark_rejected(job.id, ALL_CLIPS_INVALID, features["views"][0]["message"])
        return

    if not checks:
        db.mark_failed(job.id, "Bài này chưa có tiêu chí chấm.")
        return
    valid = {"views": [view for view in features["views"] if view.get("valid", True)]}
    rows = [grade_check(c, valid) for c in checks]
    pick_primary(rows, {c.id: c for c in checks})
    db.save_results(job.id, rows)
    db.mark_done(job.id)
    log.info("Chấm xong %s: %s", job.id, ", ".join(f"{r['name_vi']}={r['verdict']}" for r in rows))


def _detect(job, db, storage, reader, cfg) -> None:
    """Video gửi khi chưa biết bài: chỉ nhận nhóm động tác, không chấm (design-nhan-bai-video-v1 §5). Backend dựng câu
    hỏi lại bài từ nhóm này. Mọi video tính được cùng một nhóm mới lấy, còn lại null để hỏi tên bài. Video không tính
    được (mờ, thiếu người) bỏ ra: một video hỏng không che hai video rõ."""
    if job.features is None:
        families = {f for c in db.load_clips(job.id) if (f := _family(storage.path_of(c.storage_key), reader, cfg))}
        db.save_features(job.id, {"detected": {"family": families.pop() if len(families) == 1 else None}})
    delete_clips(db, storage, job.id)
    db.mark_done(job.id)


def _family(path, reader, cfg) -> str | None:
    """Nhóm động tác của một video (SQUAT | PUSHUP | LUNGE), None khi không đọc được, thiếu người hay không đủ tin."""
    try:
        frames, total = reader.read(path, cfg.max_frames)
    except PoseError:
        return None
    if v.in_frame_ratio(frames, total, cfg.min_visibility) < v.MIN_IN_FRAME_RATIO:
        return None
    rec = recognize(frames, [frame_metrics(f) for f in frames])
    if rec.confidence < v.WRONG_MOVEMENT_MIN_CONFIDENCE:
        return None
    return next((family for family, label in v.FAMILY_LABEL.items() if label == rec.label), None)


def delete_clips(db, storage, request_id: str) -> None:
    """N2: xoá mọi clip chưa xoá của request, ở mọi nhánh kết thúc. Gọi lại nhiều lần vô hại."""
    for clip in db.load_clips(request_id):
        try:
            storage.delete(clip.storage_key)
        except OSError:
            # Không đánh dấu: ClipCleanupJob chỉ dọn dòng chưa đánh dấu, đánh dấu ở đây là file nằm mãi.
            log.exception("Không xoá được clip %s — ClipCleanupJob sẽ dọn sau", clip.storage_key)
            continue
        db.mark_clip_deleted(clip.id)


def _merge(parent: dict | None, views: list[dict]) -> list[dict]:
    """Gửi thêm video: clip mới đánh số trước (đúng thứ tự người tập vừa gửi, câu nhắc "Video N chưa chấm được" trỏ
    đúng video), rồi tới clip hợp lệ của lần trước (bộ số đã lưu, clip đã xoá). Lần trước đã lưu bản gộp, nên gửi
    thêm lần ba chỉ cần lần ngay trước."""
    kept = [view for view in (parent or {}).get("views", []) if view.get("valid")]
    merged = views + kept
    return [{**view, "clip": n} for n, view in enumerate(merged, start=1)]


def _views(clips, storage, reader, cfg, needed: set[str], family: str | None) -> list[dict]:
    return [_view(n, storage.path_of(clip.storage_key), reader, cfg, needed, family)
            for n, clip in enumerate(clips, start=1)]


def _view(n: int, path, reader, cfg, needed: set[str], family: str | None) -> dict:
    """Một clip → một mục features["views"]. Dừng ở lỗi đầu tiên theo thứ tự spec §5.2."""
    try:
        frames, total = reader.read(path, cfg.max_frames)
    except PoseError as e:
        if e.reject_reason == "UNREADABLE":
            return v.invalid(n, UNKNOWN, v.UNREADABLE, {})
        # Đọc được nhưng không frame nào thấy người: với người tập đó là "chưa thấy đủ người trong khung".
        return v.invalid(n, UNKNOWN, v.OUT_OF_FRAME, {"in_frame_ratio": 0.0})

    ratio = round(v.in_frame_ratio(frames, total, cfg.min_visibility), 2)
    if ratio < v.MIN_IN_FRAME_RATIO:
        return v.invalid(n, UNKNOWN, v.OUT_OF_FRAME, {"in_frame_ratio": ratio})

    view = classify(frames, cfg.min_visibility)
    if view == UNKNOWN:
        return v.invalid(n, UNKNOWN, v.VIEW_UNKNOWN, {})
    if view not in needed:
        return v.invalid(n, view, v.VIEW_NOT_NEEDED, {"view": view},
                         angle=LABEL_VI.get(view, view), needed=v.views_text(needed))

    metrics = [frame_metrics(f) for f in frames]
    if family in v.FAMILY_LABEL:
        rec = recognize(frames, metrics)
        # Chỉ được loại, không được đổi bài: "unknown" hay độ tin thấp thì cho qua.
        if (rec.label not in ("unknown", v.FAMILY_LABEL[family])
                and rec.confidence >= v.WRONG_MOVEMENT_MIN_CONFIDENCE):
            return v.invalid(n, view, v.WRONG_MOVEMENT,
                             {"recognized": rec.label, "confidence": round(rec.confidence, 2)},
                             name=v.FAMILY_NAME_VI[family])

    seg = segment_generic(frames, metrics, cfg.min_visibility)
    features = view_features(n, view, frames, metrics, seg) if seg.reps else {"reps_used": 0}
    if features["reps_used"] < MIN_REPS:
        return v.invalid(n, view, v.FEW_REPS, {"reps": features["reps_used"]})
    return {**features, "valid": True}
