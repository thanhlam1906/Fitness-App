# -*- coding: utf-8 -*-
"""Kiểm một job chấm form bằng Db, kho clip và trình đọc video giả — doc/design-cham-form-nguong-v1.md §10,
doc/design-cham-form-chat-v1.md §5.2.

Cần numpy + mediapipe (pipeline import), KHÔNG cần psycopg, DB hay mạng: worker.py cố ý không
import db.py.

    mvp-app/analyzer/.venv/Scripts/python.exe mvp-app/analyzer/tests/test_worker.py
"""
from __future__ import annotations

import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from synth import as_filmed, clip, pushup_frame, squat_frame  # noqa: E402
from analyzer.pipeline.pose import PoseError  # noqa: E402
from analyzer.pipeline.viewpoint import classify  # noqa: E402
from analyzer.worker import process  # noqa: E402

CFG = SimpleNamespace(min_visibility=0.5, max_frames=900)


def check(id, view, metric, to, priority, name):
    return SimpleNamespace(id=id, code=f"{view}-{metric}-PEAK", name_vi=name, metric=metric,
                           moment="PEAK", valid_viewpoints=[view],
                           thresholds={"from": None, "to": to, "warn": 5},
                           cue_fail_vi=f"Sửa: {name}.", priority=priority)


DEPTH = check("depth", "SAGITTAL", "knee", 100, 1, "Ngồi đủ sâu")
VALGUS = check("valgus", "FRONTAL", "valgus", 10, 2, "Gối không chụm")


class FakeDb:
    def __init__(self, clips, checks=(DEPTH, VALGUS), parent_features=None):
        self.clips, self.checks, self.deleted = clips, list(checks), set()
        self.features = self.rows = self.status = self.reject_message = None
        self.parent_features = parent_features

    def load_clips(self, request_id):
        return [c for c in self.clips if c.id not in self.deleted]

    def mark_clip_deleted(self, clip_id):
        self.deleted.add(clip_id)

    def save_features(self, request_id, features):
        self.features = features

    def load_form_checks(self, exercise_id):
        return self.checks

    def load_parent_features(self, request_id):
        return self.parent_features

    def save_results(self, request_id, rows):
        self.rows = rows

    def mark_done(self, request_id):
        self.status = ("DONE",)

    def mark_failed(self, request_id, error):
        self.status = ("FAILED", error)

    def mark_rejected(self, request_id, reason, message):
        self.status = ("REJECTED", reason)
        self.reject_message = message


class FakeStorage:
    def __init__(self, root: Path):
        self.root = root

    def path_of(self, key):
        return self.root / key

    def delete(self, key):
        (self.root / key).unlink(missing_ok=True)


class FakeReader:
    """Đọc "video" theo tên file: trả frame tổng hợp, `broken.mp4` giả lỗi codec như PoseReader."""

    def __init__(self, frames_by_name: dict):
        self.frames_by_name = frames_by_name

    def read(self, path, max_frames):
        if path.name == "broken.mp4":
            raise PoseError("Không mở được file video.", "UNREADABLE")
        frames = self.frames_by_name[path.name]
        return frames, len(frames)


def setup(root: Path, frames_by_name: dict, checks=(DEPTH, VALGUS), parent_features=None):
    """Tạo file rỗng làm clip trên đĩa (để kiểm xoá), frame thật đi qua FakeReader."""
    clips = []
    for n, name in enumerate(frames_by_name, start=1):
        (root / name).write_bytes(b"")
        clips.append(SimpleNamespace(id=f"c{n}", storage_key=name, viewpoint=None))
    return FakeDb(clips, checks, parent_features), FakeStorage(root), FakeReader(frames_by_name)


def job(**overrides):
    return SimpleNamespace(**{"id": "r1", "exercise_id": "ex-squat", "attempts": 1, "features": None,
                              "movement_family": None, "parent_request_id": None, "kind": "GRADE", **overrides})


def side():
    return clip(squat_frame, view="side")


def front_valgus():
    return clip(squat_frame, view="frontal", valgus=0.12)


def cut_feet(frames):
    for f in frames:
        f.norm[27, 1] = f.norm[28, 1] = 1.2   # cổ chân dưới mép khung
    return frames


def run(frames_by_name, checks=(DEPTH, VALGUS), parent_features=None, **job_kw):
    with tempfile.TemporaryDirectory() as d:
        root = Path(d)
        db, storage, reader = setup(root, frames_by_name, checks, parent_features)
        process(job(**job_kw), db, storage, reader, CFG)
        db.left_on_disk = sorted(p.name for p in root.iterdir())
        return db


def view_of(db, n):
    return db.features["views"][n - 1]


def verdicts(db):
    return {r["form_check_id"]: r["verdict"] for r in db.rows}


# ── Góc quay tính theo khung thật (lỗi 10-29) ──

def test_classify_portrait_frame_sagittal():
    # Người quay gần ngang: trên pixel vai/thân = 0.2 (≤ 0.28 → Ngang). Khung dọc 9:16 làm tỉ lệ chuẩn hoá phình
    # thành ~0.36 (Chéo) nếu không đổi về pixel.
    frames = as_filmed(clip(squat_frame, view="side"), 9 / 16)
    for f in frames:
        f.norm[11, 0], f.norm[12, 0] = 0.5 - 0.03 / (9 / 16), 0.5 + 0.03 / (9 / 16)
    assert classify(frames, 0.5) == "SAGITTAL"


def test_classify_landscape_frame_frontal():
    # Chính diện: trên pixel vai/thân = 0.67. Khung ngang 16:9 làm tỉ lệ chuẩn hoá co còn ~0.375 (Chéo).
    frames = as_filmed(clip(squat_frame, view="frontal"), 16 / 9)
    assert classify(frames, 0.5) == "FRONTAL"


# ── Kiểm từng clip ──

def test_two_views_graded_and_clips_deleted():
    db = run({"sagittal.mp4": side(), "frontal.mp4": front_valgus()})
    assert db.status == ("DONE",)
    by = {r["form_check_id"]: r for r in db.rows}
    assert by["depth"]["verdict"] == "PASS" and by["valgus"]["verdict"] == "FAIL"
    assert by["valgus"]["is_primary"] and not by["depth"]["is_primary"]
    assert view_of(db, 1)["valid"] and view_of(db, 2)["valid"]
    assert db.deleted == {"c1", "c2"} and db.left_on_disk == []


def test_missing_view_not_applicable():
    db = run({"sagittal.mp4": side()})
    assert verdicts(db) == {"depth": "PASS", "valgus": "NOT_APPLICABLE"}


def test_undeclared_view_is_classified():
    db = run({"a.mp4": side()})
    assert view_of(db, 1)["view"] == "SAGITTAL"


def test_out_of_frame_clip_invalid():
    db = run({"cut.mp4": cut_feet(side()), "ok.mp4": front_valgus()})
    v = view_of(db, 1)
    assert not v["valid"] and v["reason"] == "OUT_OF_FRAME"
    assert v["evidence"]["in_frame_ratio"] < 0.8
    assert "đầu tới bàn chân" in v["message"]


def test_view_unknown_invalid():
    frames = side()
    for f in frames:
        f.norm[[23, 24], 1] = f.norm[11, 1] + 0.01   # thân trên ảnh ngắn tới mức không tính được tỉ lệ vai/thân
    db = run({"blur.mp4": frames, "ok.mp4": front_valgus()})
    assert view_of(db, 1)["reason"] == "VIEW_UNKNOWN"


def test_view_not_needed():
    db = run({"front.mp4": front_valgus()}, checks=(DEPTH,))
    v = view_of(db, 1)
    assert v["reason"] == "VIEW_NOT_NEEDED" and "ngang" in v["message"]
    assert db.status == ("REJECTED", "ALL_CLIPS_INVALID")


def test_few_reps_invalid():
    db = run({"one.mp4": clip(squat_frame, view="side", reps=1), "ok.mp4": front_valgus()})
    v = view_of(db, 1)
    assert v["reason"] == "FEW_REPS" and v["evidence"]["reps"] == 1


def test_one_valid_one_invalid_done():
    db = run({"sagittal.mp4": side(), "cut.mp4": cut_feet(front_valgus())})
    assert db.status == ("DONE",)
    assert verdicts(db) == {"depth": "PASS", "valgus": "NOT_APPLICABLE"}
    assert db.deleted == {"c1", "c2"} and db.left_on_disk == []


def test_all_invalid_rejected_features_saved():
    db = run({"cut.mp4": cut_feet(side()), "one.mp4": clip(squat_frame, view="side", reps=1)})
    assert db.status == ("REJECTED", "ALL_CLIPS_INVALID")
    assert [v["valid"] for v in db.features["views"]] == [False, False]
    assert db.reject_message == view_of(db, 1)["message"]
    assert db.deleted == {"c1", "c2"} and db.left_on_disk == []


def test_unreadable_clip_does_not_sink_other():
    db = run({"broken.mp4": [], "ok.mp4": side()})
    assert db.status == ("DONE",)
    assert view_of(db, 1)["reason"] == "UNREADABLE" and view_of(db, 2)["valid"]


def test_standing_still_rejected():
    db = run({"still.mp4": [squat_frame(i, 0.0, view="side") for i in range(60)]})
    assert db.status == ("REJECTED", "ALL_CLIPS_INVALID")
    assert view_of(db, 1)["reason"] == "FEW_REPS"


# ── Đúng nhóm động tác, gửi thêm video (Task 3) ──

def test_pushup_sent_for_squat_wrong_movement():
    db = run({"pushup.mp4": clip(pushup_frame), "ok.mp4": side()}, movement_family="SQUAT",
             checks=(DEPTH, check("line", "SAGITTAL", "line", 200, 3, "Thân thẳng")))
    v = view_of(db, 1)
    assert v["reason"] == "WRONG_MOVEMENT" and v["evidence"]["recognized"] == "pushup"


def test_unknown_movement_not_rejected():
    # Cử động nhỏ (gối gập ít): bộ nhận diện ra "unknown" → không được loại vì sai bài.
    small = clip(lambda i, d, **kw: squat_frame(i, d * 0.15, **kw), view="side")
    db = run({"small.mp4": small}, movement_family="SQUAT")
    assert view_of(db, 1).get("reason") != "WRONG_MOVEMENT"


def test_no_family_never_checks():
    db = run({"pushup.mp4": clip(pushup_frame)},
             checks=(check("line", "SAGITTAL", "line", 200, 1, "Thân thẳng"),))
    assert view_of(db, 1).get("reason") != "WRONG_MOVEMENT"


def test_followup_merges_parent_valid_views():
    parent = run({"sagittal.mp4": side(), "cut.mp4": cut_feet(front_valgus())}).features
    db = run({"frontal.mp4": front_valgus()}, parent_features=parent, parent_request_id="r0")
    assert db.status == ("DONE",)
    # Video vừa gửi đánh số trước: câu nhắc "Video 1 chưa chấm được" trỏ đúng video người tập vừa gửi.
    assert [(v["clip"], v["view"], v["valid"]) for v in db.features["views"]] == [
        (1, "FRONTAL", True), (2, "SAGITTAL", True)]
    assert verdicts(db) == {"depth": "PASS", "valgus": "FAIL"}


def test_followup_bad_clip_numbered_as_sent():
    # code-reviewer 11-30 #6: lần trước có 2 video hợp lệ, gửi thêm 1 video lỗi thì phải là "Video 1", không phải 3.
    parent = run({"sagittal.mp4": side(), "frontal.mp4": front_valgus()}).features
    db = run({"cut.mp4": cut_feet(front_valgus())}, parent_features=parent, parent_request_id="r0")
    bad = [v for v in db.features["views"] if not v["valid"]]
    assert [v["clip"] for v in bad] == [1]


def test_followup_parent_of_other_user_ignored():
    # db.load_parent_features trả None khi lần trước không cùng người hoặc cùng bài.
    db = run({"frontal.mp4": front_valgus()}, parent_features=None, parent_request_id="r0")
    assert [v["view"] for v in db.features["views"]] == ["FRONTAL"]


# ── Như trước ──

def test_no_active_checks_fails_after_deleting_clips():
    db = run({"sagittal.mp4": side()}, checks=())
    assert db.status == ("FAILED", "Bài này chưa có tiêu chí chấm.")
    assert db.deleted == {"c1"} and db.left_on_disk == []


def test_clip_that_cannot_be_deleted_stays_unmarked():
    # Đánh dấu đã xoá trong khi file còn nằm đó thì ClipCleanupJob (chỉ dọn dòng chưa đánh dấu)
    # không bao giờ dọn lại: file nằm mãi.
    with tempfile.TemporaryDirectory() as d:
        root = Path(d)
        db, storage, reader = setup(root, {"a.mp4": side(), "b.mp4": side()})
        real_delete = storage.delete

        def delete_fails_on_a(key):
            if key == "a.mp4":
                raise PermissionError("giả lỗi ổ đĩa")
            real_delete(key)

        storage.delete = delete_fails_on_a
        process(job(), db, storage, reader, CFG)
        assert db.deleted == {"c2"} and (root / "a.mp4").exists()


def test_request_without_exercise_fails():
    db = run({"sagittal.mp4": side()}, exercise_id=None)
    assert db.status == ("FAILED", "Bài này chưa có tiêu chí chấm.")


def test_regrade_all_invalid_stays_rejected():
    # code-reviewer 11-30 #4: analyzer chết sau save_features, job chạy lại từ bộ số đã lưu: vẫn REJECTED, không DONE.
    first = run({"cut.mp4": cut_feet(side())})
    again = FakeDb([])
    process(job(features=first.features), again, None, FakeReader({}), CFG)
    assert again.status == ("REJECTED", "ALL_CLIPS_INVALID")


def test_regrade_from_stored_features_needs_no_clips():
    first = run({"sagittal.mp4": side()})
    again = FakeDb([])
    process(job(features=first.features), again, None, FakeReader({}), CFG)
    assert again.status == ("DONE",) and again.features is None   # không tính lại, không ghi đè


# ── Nhận bài từ video gửi khi chưa biết bài (design-nhan-bai-video-v1 §5) ──

def detect(frames_by_name):
    return run(frames_by_name, kind="DETECT", exercise_id=None)


def test_detect_squat_family_clips_deleted_no_grading():
    db = detect({"a.mp4": side(), "b.mp4": front_valgus()})
    assert db.features == {"detected": {"family": "SQUAT"}}
    assert db.status == ("DONE",) and db.rows is None
    assert db.deleted == {"c1", "c2"} and db.left_on_disk == []


def test_detect_pushup_family():
    assert detect({"p.mp4": clip(pushup_frame)}).features == {"detected": {"family": "PUSHUP"}}


def test_detect_out_of_frame_or_unreadable_unknown():
    db = detect({"cut.mp4": cut_feet(side()), "broken.mp4": []})
    assert db.features == {"detected": {"family": None}} and db.status == ("DONE",)
    assert db.left_on_disk == []


def test_detect_one_bad_clip_does_not_hide_family():
    # code-reviewer 11-30 #2: spec "mọi video tính được cùng một nhóm" — video cắt chân bỏ ra, hai video squat vẫn tính.
    db = detect({"a.mp4": side(), "b.mp4": front_valgus(), "cut.mp4": cut_feet(side())})
    assert db.features == {"detected": {"family": "SQUAT"}}


def test_detect_accepts_confidence_from_half():
    # Người dùng 12-01 hạ ngưỡng nhận bài xuống 0,5: video squat quay chính diện thật ra độ tin 0,53–0,61 vì lệch biên
    # độ gối hai chân. Đoán sai chỉ làm trợ lý hỏi lại bài. Kiểm video sai bài lúc chấm vẫn giữ 0,7.
    import analyzer.worker as w
    from analyzer.pipeline.recognize import Recognition
    real = w.recognize
    try:
        w.recognize = lambda frames, metrics: Recognition("squat", 0.55, {})
        assert detect({"a.mp4": side()}).features == {"detected": {"family": "SQUAT"}}
        w.recognize = lambda frames, metrics: Recognition("squat", 0.45, {})
        assert detect({"a.mp4": side()}).features == {"detected": {"family": None}}
    finally:
        w.recognize = real


def test_detect_different_families_unknown():
    # Một video squat, một video chống đẩy: không đoán bài nào, hỏi tên bài.
    assert detect({"s.mp4": side(), "p.mp4": clip(pushup_frame)}).features == {"detected": {"family": None}}


def test_detect_rerun_from_stored_result_needs_no_clips():
    db = FakeDb([])
    process(job(kind="DETECT", exercise_id=None, features={"detected": {"family": "LUNGE"}}), db, None,
            FakeReader({}), CFG)
    assert db.status == ("DONE",) and db.features is None


if __name__ == "__main__":
    failed = 0
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            try:
                fn()
                print("OK  ", name)
            except Exception as e:  # in hết rồi mới báo, để thấy cả danh sách đỏ
                failed += 1
                print("FAIL", name, type(e).__name__, e)
    sys.exit(1 if failed else 0)
