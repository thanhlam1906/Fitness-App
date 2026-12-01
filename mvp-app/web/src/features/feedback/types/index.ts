/**
 * Góp ý "cái này sai" gắn với đúng một thứ máy sinh ra: kết quả chấm form, quyết định tải, câu trả lời trợ lý hoặc mức
 * nên ăn (server tự chụp mức hiện tại, design-thuc-don-v1 §6).
 */
export type FeedbackSource =
  | { reviewResultId: string }
  | { loadDecisionId: string }
  | { assistantMessageId: string }
  | { nutritionTarget: true }
