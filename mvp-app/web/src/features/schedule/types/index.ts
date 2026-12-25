import type { LoadDecision } from "@/components/LoadDeltaBadge"

export type ScheduledExerciseView = {
  id: string
  exerciseId: string
  exerciseSlug: string
  exerciseName: string
  description: string | null
  /** Mã nhóm cơ (QUADS, GLUTES…); phần tử đầu là cơ chính. */
  muscleGroups: string[]
  /** Hướng dẫn ngắn ở khung chi tiết bài: 3 bước, 2 lỗi hay gặp. */
  stepsVi: string[]
  mistakesVi: string[]
  analyzable: boolean
  imageVersion?: string
  orderIndex: number
  targetSets: number
  targetReps: number
  targetRepsMax: number
  targetLoadKg: number | null
  restSeconds: number | null
  substitutedFromName: string | null
  loadDecision: LoadDecision | null
}

export type ScheduledWorkoutView = {
  id: string
  scheduledOn: string // ISO date, vd "2026-09-07"
  weekIndex: number
  label: string | null
  status: "PLANNED" | "DONE" | "SKIPPED" | "MISSED"
  /** Có buổi tập đang dở cho ngày này: màn Chương trình không sửa, không dời buổi đó. */
  inProgress: boolean
  exercises: ScheduledExerciseView[]
}

export type ScheduleResponse = {
  programId: string
  startDate: string
  restDays: number[] // 1=T2 … 7=CN
  workouts: ScheduledWorkoutView[]
}
