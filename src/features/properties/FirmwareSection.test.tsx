import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { NodeId } from "@/core/schema"
import servoKnob from "@/core/sim/firmware/samples/servoKnob.hex?raw"
import { simulate } from "@/core/sim/engine/simulate"
import { toastNotifier } from "@/lib/notify"
import { pickFirmware } from "@/lib/tauri/firmware"
import { err, ok } from "@/lib/tauri/result"
import { useDocumentStore } from "@/store/document/documentStore"
import { useSimulationStore } from "@/store/session/simulationStore"
import { resetStores } from "@/test/resetStores"
import { FirmwareSection } from "./FirmwareSection"

vi.mock("@/lib/tauri/firmware", () => ({ pickFirmware: vi.fn() }))

const schematic = () => useDocumentStore.getState().doc.schematic
const defOf = (node: NodeId) => {
  const def = schematic().blockDefs[schematic().nodes[node]?.blockDefId ?? ("" as never)]
  if (!def) throw new Error("no board")
  return def
}

function Host({ node }: { node: NodeId }) {
  useDocumentStore((s) => s.doc)
  return <FirmwareSection node={node} def={defOf(node)} />
}

function setup(model = "mcu.arduinoUno@1") {
  const node = useDocumentStore.getState().addBlock(model, { x: 0, y: 0 })
  if (!node) throw new Error("no block")
  render(<Host node={node} />)
  return node
}

describe("FirmwareSection", () => {
  beforeEach(resetStores)

  it("loads a program, puts pins in the circuit, shows its serial port, and removes it", async () => {
    vi.mocked(pickFirmware).mockResolvedValue(ok({ name: "servoKnob.hex", text: servoKnob }))
    const node = setup()
    fireEvent.click(screen.getByRole("button", { name: "Load .hex…" }))
    expect(await screen.findByText(/servoKnob\.hex/)).toHaveTextContent(/\(\d+ bytes\)/)
    fireEvent.click(screen.getByRole("button", { name: "D2" }))
    fireEvent.click(screen.getByRole("button", { name: "A0" }))
    const circuit = () =>
      defOf(node)
        .ports.filter((p) => /^[AD]\d/.test(p.key) && p.domain === "electrical")
        .map((p) => p.key)
    expect(circuit().sort()).toEqual(["A0", "D2"])
    const result = simulate(useDocumentStore.getState().doc)
    // "21 °C" as the board sends it: UTF-8, a character a byte.
    result.state[node] = { serial: "21 \u00c2\u00b0C\r\n" }
    act(() => useSimulationStore.getState().setResult(result))
    expect(screen.getByLabelText("Serial monitor", { selector: "pre" })).toHaveTextContent("21 °C")
    fireEvent.click(screen.getByRole("button", { name: "Remove" }))
    expect(defOf(node).firmware).toBeUndefined()
    expect(circuit()).toEqual([])
  })

  it("says why a file cannot be loaded, and changes nothing", async () => {
    const error = vi.spyOn(toastNotifier, "error").mockImplementation(() => undefined)
    const node = setup()
    const load = () => fireEvent.click(screen.getByRole("button", { name: "Load .hex…" }))
    vi.mocked(pickFirmware).mockResolvedValueOnce(ok({ name: "x.ino", text: "void setup() {}" }))
    load()
    await waitFor(() => expect(error.mock.lastCall?.[1]).toMatch(/not an Intel HEX file/))
    vi.mocked(pickFirmware).mockResolvedValueOnce(err({ kind: "io", message: "disk gone" }))
    load()
    await waitFor(() => expect(error).toHaveBeenLastCalledWith(expect.anything(), "disk gone"))
    expect(defOf(node).firmware).toBeUndefined()
  })

  it("is not there for a board it cannot run", () => {
    setup("mcu.pico@1")
    expect(screen.queryByText("Compiled program")).toBeNull()
  })
})
