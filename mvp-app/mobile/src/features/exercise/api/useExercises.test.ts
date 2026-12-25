import { sortByName } from "./useExercises"

jest.mock("~/api/client", () => ({ api: { get: jest.fn() } }))

it("sắp theo tên, không phân biệt chữ hoa chữ thường (máy chủ bản cũ chưa sắp sẵn)", () => {
  const names = ["squat", "Bench Press", "ab Wheel", "Squat Jump"].map((nameEn) => ({ nameEn }))
  expect(sortByName(names).map((e) => e.nameEn)).toEqual(["ab Wheel", "Bench Press", "squat", "Squat Jump"])
})
