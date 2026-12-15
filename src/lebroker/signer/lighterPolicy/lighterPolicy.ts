import type { HexNumberProps } from "./types"

/** A number a Lighter message writes in hex, or none when it isn't one read exactly. */
function hexNumber({ hex }: HexNumberProps): number | undefined {
  const value = Number.parseInt(hex ?? "", 16)
  return Number.isSafeInteger(value) ? value : undefined
}

export { hexNumber }
