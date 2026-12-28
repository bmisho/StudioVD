import type { PartId } from "@/core/schema"
import { useDocumentStore } from "@/store/document/documentStore"
import { useTimeRunStore } from "@/store/session/timeRunStore"
import { generated, type Placed } from "./componentKit"
import { block, box, wire } from "./exampleKit"
import { PUMP_OFF, PUMP_ON, pumpTimer } from "./pumpTimer"

// Two stacked 600 × 400 Euroboxes (PLAN 17.7): the reservoir below (220 high), the flood tray
// above (170 high) standing 22 mm down in its opening (the 600 × 400 stacking foot), so the
// tray's floor is 198 mm above the reservoir's. All heights below are mm in the world.
const STACK_Y = 220 - 22
const FLOOR = 5 // both boxes' inside floor above their bottom (the generator's floor)
const TRAY_FLOOR = STACK_Y + FLOOR
// The fill tube ends above the highest water, as the tank model has it: an outlet under water
// would siphon the tray back into the reservoir whenever the pump stops.
const OUTLET = TRAY_FLOOR + 150
const PUMP = { size: [80, 60, 70] as const, x: -200 }
const PUMP_TOP = FLOOR + PUMP.size[1]
const STANDPIPE = { x: 150, height: 120, below: 40, inner: 28, outer: 32 }

/** The water's density and g, only to state the example pump's shut-off head as a pressure. */
const RHO_G = 998.2 * 9.80665

const firstPart = (p: Placed): PartId => {
  const id = Object.values(p.parts)[0]
  if (!id) throw new Error("A box has no part.")
  return id
}

/**
 * Help › Examples › Flood and drain (PLAN 17.7): a two-Eurobox ebb-and-flow bed. A 12 V pump
 * on the reservoir floor fills the upper tray (150 mm of expanded clay pebbles) through a
 * tube; two 3 mm bleed holes drain it back all the time and a 28 mm standpipe caps it at
 * 120 mm. A timer switches the pump through a transistor, 15 minutes on and 45 off. Start the
 * one-hour Time run to watch the tray flood, hold and drain; the tray's Properties size the
 * bleed holes and the standpipe.
 */
export async function floodAndDrain(): Promise<void> {
  const reservoirBox = await generated(
    "container.eurobox",
    { size: "600x400", heightMm: 220 },
    [0, 0, 0]
  )
  const trayBox = await generated("container.eurobox", { size: "600x400", heightMm: 170 }, [
    0,
    STACK_Y,
    0,
  ])
  await box("Pump", [...PUMP.size], [PUMP.x, FLOOR + PUMP.size[1] / 2, 0], true)
  await generated(
    "stock.tube",
    { outerMm: 16, innerMm: 12, lengthMm: OUTLET - PUMP_TOP, material: "acrylic" },
    [PUMP.x, PUMP_TOP, 0]
  )
  await generated(
    "stock.tube",
    {
      outerMm: STANDPIPE.outer,
      innerMm: STANDPIPE.inner,
      lengthMm: STANDPIPE.below + STANDPIPE.height,
      material: "acrylic",
    },
    [STANDPIPE.x, TRAY_FLOOR - STANDPIPE.below, 0]
  )

  // A 600 × 400 Eurobox is 570 × 370 inside (its 15 mm rim each side), the tank default.
  const area = 0.2109
  const supply = block("electrical.supply@1", 0, 0, { voltage: 12, currentLimit: 3 })
  const gnd = block("electrical.ground@1", 0, 192)
  const timer = pumpTimer(224, -96)
  const pumpSwitch = block("driver.mosfet@1", 224, 96)
  // An example pump: 1000 L/h at no lift, 1.5 m at no flow (enter your pump's own curve).
  const pump = block("electromech.pump@1", 448, 96, {
    maxFlow: 1000 / 3600, // kg/s: 1000 L/h of water
    maxPressure: 1.5 * RHO_G,
    ratedVoltage: 12,
  })
  const reservoir = block("fluid.tank@1", 224, 384, { area, height: 0.215, level: 0.15 })
  const tube = block("fluid.tube@1", 672, 96, {
    length: 0.4,
    diameter: 0.012,
    rise: (OUTLET - FLOOR) / 1000, // pump inlet on the reservoir floor to the tube's outlet
  })
  const tray = block("fluid.tank@1", 896, 96, {
    area,
    height: 0.165,
    level: 0,
    mediaHeight: 0.15,
    porosity: 0.45,
  })
  const holes = block("fluid.orifice@1", 896, 384, { holes: 2, diameter: 0.003 })
  const standpipe = block("fluid.standpipe@1", 672, 384, {
    diameter: STANDPIPE.inner / 1000,
    height: STANDPIPE.height / 1000,
  })
  wire(supply, "pos", pump, "pos")
  wire(supply, "pos", timer, "VCC")
  wire(timer, "GND", gnd, "gnd")
  wire(timer, "OUT", pumpSwitch, "gate")
  wire(pump, "neg", pumpSwitch, "drain")
  wire(pumpSwitch, "source", gnd, "gnd")
  wire(supply, "neg", gnd, "gnd")
  wire(reservoir, "bottom", pump, "inlet")
  wire(pump, "outlet", tube, "a")
  wire(tube, "b", tray, "in")
  wire(tray, "bottom", holes, "a")
  wire(holes, "b", reservoir, "in")
  wire(tray, "bottom", standpipe, "a")
  wire(standpipe, "b", reservoir, "in")
  const store = useDocumentStore.getState()
  store.renameNode(reservoir, "Reservoir")
  store.renameNode(tray, "Flood tray")
  store.renameNode(holes, "Bleed holes")
  store.renameNode(pumpSwitch, "Pump switch")
  store.linkNode(reservoir, firstPart(reservoirBox))
  store.linkNode(tray, firstPart(trayBox))
  // One whole cycle: the tray floods, holds, and drains before the pump starts again.
  useTimeRunStore.getState().setSettings({ duration: PUMP_ON + PUMP_OFF, dt: 1 })
}
