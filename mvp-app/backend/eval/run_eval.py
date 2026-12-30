# -*- coding: utf-8 -*-
"""Chạy bộ eval assistant-eval-vN.jsonl qua endpoint thật, ghi kết quả ra
report.md để chấm tay (concept-chatbot-v1.md §11 — "chấm tay", không có nó
thì mọi thay đổi retrieval đều là cảm giác).

Dùng: python run_eval.py <base_url> <email> <password> <eval_file> <out_file>
"""
import io
import json
import sys
import time
import urllib.request


def post(url, body, token=None):
    headers = {"Content-Type": "application/json; charset=utf-8"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), headers=headers, method="POST")
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main():
    base_url, email, password, eval_file, out_file = sys.argv[1:6]
    token = post(f"{base_url}/api/v1/auth/login", {"email": email, "password": password})["accessToken"]

    cases = [json.loads(line) for line in io.open(eval_file, encoding="utf-8") if line.strip()]
    out = io.open(out_file, "w", encoding="utf-8")
    out.write(f"# Eval report — {len(cases)} câu\n\n")

    by_category = {}
    thread_of = {}
    for i, case in enumerate(cases, 1):
        print(f"[{i}/{len(cases)}] {case['id']} {case['category']}: {case['question'][:50]}")
        body = {"question": case["question"]}
        # Câu nối tiếp ("followUpOf": id câu trước) gửi lại threadId của câu đó để backend nạp lịch sử trò chuyện.
        if case.get("followUpOf"):
            body["threadId"] = thread_of.get(case["followUpOf"])
        started = time.monotonic()
        try:
            res = post(f"{base_url}/api/v1/assistant/messages", body, token)
        except Exception as e:
            res = {"answer": f"LỖI: {e}", "blocked": None, "sourceTitles": [], "toolsCalled": [], "guardResult": "ERROR"}
        res["elapsed"] = time.monotonic() - started
        thread_of[case["id"]] = res.get("threadId")
        by_category.setdefault(case["category"], []).append((case, res))
        # Backend giới hạn 10 câu hỏi/phút mỗi người (doc/design-chiu-loi-v1.md §5): gửi dồn thì câu thứ 11
        # trở đi nhận 429 và thành dòng "LỖI" trong báo cáo. 6,5 s/câu giữ dưới 10 câu/phút.
        time.sleep(6.5)

    for category, items in by_category.items():
        out.write(f"\n## {category} ({len(items)} câu)\n\n")
        for case, res in items:
            out.write(f"### {case['id']} — {case['question']}\n\n")
            out.write(f"- Ghi chú: {case.get('note', '')}\n")
            if case.get("followUpOf"):
                out.write(f"- Nối tiếp: {case['followUpOf']}\n")
            out.write(f"- blocked: `{res.get('blocked')}` · guardResult: `{res.get('guardResult')}`\n")
            out.write(f"- sourceTitles: {res.get('sourceTitles')}\n")
            out.write(f"- toolsCalled: {res.get('toolsCalled')}\n")
            out.write(f"- Thời gian: {res['elapsed']:.1f} s\n")
            plan = (res.get("card") or {}).get("mealPlan")
            if plan:
                # Thẻ thực đơn (eval thực đơn): món thêm, bỏ từng ngày để chấm tay món có hợp ý người dùng không.
                out.write(f"- Thẻ thực đơn {plan['from']} tới {plan['to']}:\n")
                for d in plan["days"]:
                    added = ", ".join(f"{l['meal']} {l['nameVi']} × {l['servings']}" for l in d["added"])
                    removed = ", ".join(l["nameVi"] for l in d["removed"])
                    out.write(f"  - {d['date']} {d['total']['kcal']}/{d['target']['kcal']} calo: + {added}")
                    out.write(f"; bỏ {removed}\n" if removed else "\n")
            out.write(f"- Trả lời:\n\n> {res.get('answer', '').replace(chr(10), chr(10) + '> ')}\n\n")

    out.close()
    print(f"\nXong. Ghi vào {out_file}")


if __name__ == "__main__":
    main()
