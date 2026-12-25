import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, expect, it, vi } from "vitest"
import { CopyDaySheet } from "./CopyDaySheet"

const api = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
})
afterEach(cleanup)

it("ngày trống thì nút không ghi số 0, ngày có món thì ghi số món sẽ thêm", async () => {
  api.get.mockImplementation((path: string) =>
    Promise.resolve({ entries: path.includes("2026-12-24") ? [] : [{ id: "e1" }, { id: "e2" }], planned: { kcal: 900 } }),
  )
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CopyDaySheet open to="2026-12-25" copying={false} onClose={() => {}} onCopy={() => {}} />
    </QueryClientProvider>,
  )

  await screen.findByText("Ngày này chưa có món nào.")
  expect(screen.getByRole("button", { name: "Thêm vào ngày này" })).toHaveProperty("disabled", true)

  fireEvent.click(screen.getByRole("button", { name: /23/ }))
  expect(await screen.findByRole("button", { name: "Thêm 2 món vào ngày này" })).toHaveProperty("disabled", false)
})
