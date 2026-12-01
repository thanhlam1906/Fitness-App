# -*- coding: utf-8 -*-
"""Kiểm từng clip trước khi chấm — doc/design-cham-form-chat-v1.md §5.2.

Code đo và quyết clip dùng được hay không; câu nhắc cũng do code viết. LLM ở backend chỉ đọc kết quả của clip hợp
lệ, nên không bao giờ "nhận xét" một clip quay sai góc hay mất nửa người.
"""
from __future__ import annotations

from typing import Any

from ..viewpoints import LABEL_VI
from .pose import LM, Frame

# Chín khớp phải thấy để biết người đứng đủ trong khung: từ đầu (mũi) tới chân (cổ chân).
IN_FRAME_JOINTS = ("nose", "l_sho", "r_sho", "l_hip", "r_hip", "l_knee", "r_knee", "l_ankle", "r_ankle")
# ponytail: 0.8 đoán — cho phép vài frame bước ra khỏi khung hay MediaPipe mất dấu. Đo lại trên clip thật.
MIN_IN_FRAME_RATIO = 0.8
# ponytail: 0.7 đoán — dưới mức này nhận diện chưa đủ chắc để loại video. Đo lại trên clip thật.
WRONG_MOVEMENT_MIN_CONFIDENCE = 0.7
# Nhận bài từ video gửi khi chưa biết bài (design-nhan-bai-video-v1): người dùng 12-01 chọn 0,5. Video squat quay chính
# diện thật ra 0,53–0,61 vì lệch biên độ gối hai chân; đoán sai chỉ làm trợ lý hỏi lại bài, không chấm sai.
DETECT_MIN_CONFIDENCE = 0.5

UNREADABLE = "UNREADABLE"
OUT_OF_FRAME = "OUT_OF_FRAME"
VIEW_UNKNOWN = "VIEW_UNKNOWN"
VIEW_NOT_NEEDED = "VIEW_NOT_NEEDED"
WRONG_MOVEMENT = "WRONG_MOVEMENT"
FEW_REPS = "FEW_REPS"

MESSAGE_VI = {
    UNREADABLE: "Không mở được video này. Quay lại bằng camera điện thoại, định dạng MP4.",
    OUT_OF_FRAME: "Chưa thấy đủ người trong khung. Lùi xa để thấy từ đầu tới bàn chân.",
    VIEW_UNKNOWN: "Không xác định được góc quay. Đặt máy đứng yên, quay đúng một góc trong hướng dẫn.",
    VIEW_NOT_NEEDED: "Bài này không cần góc {angle}. Bài cần: {needed}.",
    WRONG_MOVEMENT: "Video có vẻ không phải bài {name}.",
    FEW_REPS: "Chưa đủ rep rõ. Làm 5 rep liên tục, đi hết biên độ.",
}

# Tên nhóm động tác trên DB (exercises.movement_family) → nhãn của recognize().
FAMILY_LABEL = {"SQUAT": "squat", "PUSHUP": "pushup", "LUNGE": "lunge"}
FAMILY_NAME_VI = {"SQUAT": "squat", "PUSHUP": "chống đẩy", "LUNGE": "lunge"}


def in_frame_ratio(frames: list[Frame], total_frames: int, min_visibility: float) -> float:
    """Tỉ lệ frame (trên tổng frame đã đọc) thấy đủ chín khớp nằm trong khung. Frame MediaPipe không thấy người tính
    là ngoài khung."""
    if total_frames <= 0:
        return 0.0
    idx = [LM[j] for j in IN_FRAME_JOINTS]
    ok = 0
    for f in frames:
        pts, vis = f.norm[idx, :2], f.vis[idx]
        if (vis >= min_visibility).all() and (pts >= 0.0).all() and (pts <= 1.0).all():
            ok += 1
    return ok / total_frames


def invalid(clip: int, view: str, reason: str, evidence: dict[str, Any], **fmt: str) -> dict[str, Any]:
    """Một mục features["views"] cho clip không dùng được: không có rep, grade_check bỏ qua."""
    return {"clip": clip, "view": view, "valid": False, "reason": reason,
            "message": MESSAGE_VI[reason].format(**fmt), "evidence": evidence,
            "reps_total": 0, "reps_used": 0, "reps": []}


def views_text(views) -> str:
    return ", ".join(LABEL_VI.get(v, v) for v in sorted(views))
