import type { PinSpec } from "@/core/schema/chip"
import { OptionSelect } from "../editor/OptionSelect"
import { NumberCell } from "./NumberCell"

/** The "no power pin" choice: not a pin key (keys start with a letter). */
const FIXED_VALUE = "-"
const PULLS = ["none", "up", "down"] as const
const PULL_NAMES = { none: "No pull", up: "Pull-up", down: "Pull-down" } as const
const DRIVES = ["pushPull", "openDrain"] as const
const DRIVE_NAMES = { pushPull: "Push-pull", openDrain: "Open-drain" } as const
const R = { min: 1e-3, max: 1e12 }
const V = { min: -1000, max: 1000 }
const I = { min: 0, max: 1e4 }

/** A pin's settings, by its kind (PLAN 17.8). `supplies` are the chip's power pins. */
export function PinSettings({
  pin,
  supplies,
  onChange,
}: {
  pin: PinSpec
  supplies: readonly string[]
  onChange: (pin: PinSpec) => void
}) {
  const fedFrom = (none: string, supply: string | undefined, set: (s?: string) => void) =>
    supplies.length > 0 && (
      <span className="w-28">
        <OptionSelect
          label="Fed from"
          value={supply ?? FIXED_VALUE}
          options={[...supplies, FIXED_VALUE]}
          text={(s) => (s === FIXED_VALUE ? none : `From ${s}`)}
          onChange={(s) => (s === FIXED_VALUE ? set() : set(s))}
        />
      </span>
    )
  switch (pin.kind) {
    case "ground":
      return <span className="text-xs text-muted-foreground">0 V for the other pins</span>
    case "power":
      return (
        <>
          <NumberCell
            label="Min"
            unit="V"
            value={pin.vMin}
            {...V}
            onChange={(vMin) => onChange({ ...pin, vMin })}
          />
          <NumberCell
            label="Max"
            unit="V"
            value={pin.vMax}
            {...V}
            onChange={(vMax) => onChange({ ...pin, vMax })}
          />
          <NumberCell
            label="Own current"
            unit="A"
            value={pin.iq}
            {...I}
            onChange={(iq) => onChange({ ...pin, iq })}
          />
        </>
      )
    case "digitalIn":
      return (
        <>
          <NumberCell
            label="Low to"
            unit="V"
            value={pin.vil}
            {...V}
            onChange={(vil) => onChange({ ...pin, vil })}
          />
          <NumberCell
            label="High from"
            unit="V"
            value={pin.vih}
            {...V}
            onChange={(vih) => onChange({ ...pin, vih })}
          />
          <span className="w-24">
            <OptionSelect
              label="Pull resistor"
              value={pin.pull}
              options={supplies.length > 0 ? PULLS : (["none", "down"] as const)}
              text={(p) => PULL_NAMES[p]}
              onChange={(pull) => {
                const supply = pin.supply ?? supplies[0]
                onChange({
                  ...pin,
                  pull,
                  // A pull is tens of kΩ; an input on its own is far higher.
                  r: pull === "none" ? 1e6 : pin.pull === "none" ? 5e4 : pin.r,
                  ...(supply === undefined ? {} : { supply }),
                })
              }}
            />
          </span>
          <NumberCell
            label="R"
            unit="Ω"
            value={pin.r}
            {...R}
            onChange={(r) => onChange({ ...pin, r })}
          />
        </>
      )
    case "digitalOut": {
      const { supply, ...rest } = pin
      return (
        <>
          <span className="w-28">
            <OptionSelect
              label="Drive"
              value={pin.drive}
              options={DRIVES}
              text={(d) => DRIVE_NAMES[d]}
              onChange={(drive) => onChange({ ...pin, drive })}
            />
          </span>
          {pin.drive === "pushPull" &&
            fedFrom("Fixed level", supply, (s) => onChange(s ? { ...rest, supply: s } : rest))}
          {pin.drive === "pushPull" && supply === undefined && (
            <NumberCell
              label="High"
              unit="V"
              value={pin.vHigh}
              {...V}
              onChange={(vHigh) => onChange({ ...pin, vHigh })}
            />
          )}
          <NumberCell
            label="R"
            unit="Ω"
            value={pin.rOut}
            {...R}
            onChange={(rOut) => onChange({ ...pin, rOut })}
          />
          <NumberCell
            label="Max"
            unit="A"
            value={pin.iMax}
            {...I}
            onChange={(iMax) => onChange({ ...pin, iMax })}
          />
        </>
      )
    }
    case "analogIn":
      return (
        <NumberCell
          label="Input R"
          unit="Ω"
          value={pin.r}
          {...R}
          onChange={(r) => onChange({ ...pin, r })}
        />
      )
    case "analogOut": {
      const { supply, ...rest } = pin
      return (
        <>
          {fedFrom("No supply limit", supply, (s) => onChange(s ? { ...rest, supply: s } : rest))}
          <NumberCell
            label="R"
            unit="Ω"
            value={pin.rOut}
            {...R}
            onChange={(rOut) => onChange({ ...pin, rOut })}
          />
          <NumberCell
            label="Max"
            unit="A"
            value={pin.iMax}
            {...I}
            onChange={(iMax) => onChange({ ...pin, iMax })}
          />
        </>
      )
    }
    case "currentSink":
      return (
        <NumberCell
          label="Needs at least"
          unit="V"
          value={pin.compliance}
          min={0.001}
          max={1000}
          onChange={(compliance) => onChange({ ...pin, compliance })}
        />
      )
  }
}
