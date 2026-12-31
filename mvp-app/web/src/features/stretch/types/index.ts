/** StretchResponse của backend (doc/design-gian-co-ngay-nghi-v1.md). */
export type Stretch = {
  slug: string
  name: string
  holdSeconds: number
  perSide: boolean
  steps: string[]
  imageVersion: string | null
  done: boolean
}

export type StretchDay = { items: Stretch[] }
