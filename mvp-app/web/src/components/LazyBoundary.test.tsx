import { lazy } from "react"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { LazyBoundary } from "./LazyBoundary"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it("gói mã tải được thì hiện màn", async () => {
  const Page = lazy(() => Promise.resolve({ default: () => <p>Nội dung</p> }))
  render(
    <LazyBoundary>
      <Page />
    </LazyBoundary>,
  )
  expect(await screen.findByText("Nội dung")).toBeInTheDocument()
})

it("gói mã không tải được thì báo kèm nút tải lại, không trắng cả app", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  const Page = lazy(() => Promise.reject<{ default: () => null }>(new TypeError("Failed to fetch dynamically imported module")))
  render(
    <LazyBoundary>
      <Page />
    </LazyBoundary>,
  )
  expect(await screen.findByRole("alert")).toHaveTextContent("Không mở được màn này")
  expect(screen.getByRole("button", { name: "Tải lại trang" })).toBeInTheDocument()
})
