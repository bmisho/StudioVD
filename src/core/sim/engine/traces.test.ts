import { describe, expect, it } from "vitest"
import { clockText } from "../format"
import type { SimResult } from "./results"
import type { TimeRun } from "./timeRun"
import { plotRanges, tracesOf, type Trace } from "./traces"

const sample = (signals: SimResult["signals"]): SimResult => ({
  converged: true,
  ports: {},
  signals,
  power: {},
  wires: {},
  supplied: 0,
  dissipated: 0,
  diagnostics: [],
  state: {},
})

describe("time run traces (Phase 17)", () => {
  it("keeps the numeric outputs that change, in id order", () => {
    const run: TimeRun = {
      times: [0, 1, 2],
      completed: true,
      samples: [
        sample({ "b/level": 0.2, "a/level": 0, "c/set": 5, "d/on": false }),
        sample({ "b/level": 0.15, "a/level": 0.01, "c/set": 5, "d/on": true }),
        sample({ "b/level": 0.1, "a/level": 0.02, "c/set": 5, "d/on": true }),
      ],
    }
    expect(tracesOf(run).map((t) => t.id)).toEqual(["a/level", "b/level", "d/on"])
    expect(tracesOf(run, (port) => port === "level").map((t) => t.values)).toEqual([
      [0, 0.01, 0.02],
      [0.2, 0.15, 0.1],
    ])
  })

  it("writes run times as a clock", () => {
    expect(clockText(0)).toBe("0:00")
    expect(clockText(45)).toBe("0:45")
    expect(clockText(750)).toBe("12:30")
    expect(clockText(3725)).toBe("1:02:05")
  })
})

describe("plotRanges", () => {
  const trace = (id: string, values: number[]): Trace => ({ id, node: id, port: "p", values })

  it("gives each unit one range with zero in it, so an on/off output leaves levels readable", () => {
    const traces = [
      trace("tray", [0, 0.13]),
      trace("timer", [1, 0]),
      trace("reservoir", [0.15, 0.09]),
      trace("below", [-2, -1]),
    ]
    expect(plotRanges(traces, ["m", "", "m", "Pa"])).toEqual([
      [0, 0.15],
      [0, 1],
      [0, 0.15],
      [-2, 0],
    ])
  })

  it("never gives an empty range", () => {
    expect(plotRanges([trace("a", [0, 0])], ["m"])).toEqual([[0, 1]])
  })
})
