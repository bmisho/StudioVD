import type { ParamDef, Port } from "@/core/schema/schematic"
import { num, pin, signal, sourced, type ModelDef } from "./define"

/** A board's pins: power terminals, digital outputs (PWM-capable) and analog inputs. */
function board(digital: string[], analog: string[], power: Port[]): Port[] {
  return [
    ...power,
    ...analog.map((a) => signal("in", a, a, "data", "1", "adc")),
    ...digital.map((d) => signal("out", d, d, "data", "1", "pwm")),
  ]
}

const range = (prefix: string, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${from + i}`)

/** The least voltage a power pin needs (PLAN 19.3): published, or 0 where no source is known. */
const least = (key: string, name: string, volts: number, source?: ParamDef["source"]) => {
  const def = num(key, `Minimum on ${name}, 0 = not set`, "V", volts, { min: 0, max: 100 })
  return source ? sourced(def, source) : def
}

const datasheet = (ref: string, note: string) => ({
  kind: "datasheet" as const,
  ref,
  note,
  confidence: "high" as const,
})

/** 16 MHz on the straight line from 10 MHz at 2.7 V to 20 MHz at 4.5 V: 3.78 V. */
const AVR_16MHZ = least("minV5", "5V", 3.78, {
  kind: "computed",
  ref: "https://www.mikrocontroller.net/attachment/83161/SpeedGrades.pdf",
  note: "ATmega328P at 16 MHz, between its 10 MHz at 2.7 V and 20 MHz at 4.5 V (the straight line is stated for the ATmega48/88/168)",
  confidence: "medium",
})

const program = {
  category: "controllers" as const,
  symbol: "mcu",
  programmable: true,
}

/**
 * Controller boards (PLAN 11.3) as black boxes: their pins are typed ports, their program is
 * the user's, in the sandboxed expression language (`D9 = A0 > 512 ? 1 : 0`).
 */
export const CONTROLLERS: ModelDef[] = [
  {
    id: "mcu.arduinoUno",
    major: 1,
    name: "Arduino Uno",
    summary: "ATmega328P board: 14 digital pins (D2-D13 here), 6 analog inputs",
    ports: board(range("D", 2, 13), range("A", 0, 5), [
      pin("vin", "VIN"),
      pin("v5", "5V"),
      pin("gnd", "GND"),
    ]),
    ...program,
    params: [
      least(
        "minVin",
        "VIN",
        7,
        datasheet(
          "https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf",
          "Arduino UNO R3 datasheet, recommended operating conditions: 7 to 12 V"
        )
      ),
      AVR_16MHZ,
    ],
  },
  {
    id: "mcu.arduinoNano",
    major: 1,
    name: "Arduino Nano",
    summary: "ATmega328P board: D2-D13, A0-A7",
    ports: board(range("D", 2, 13), range("A", 0, 7), [
      pin("vin", "VIN"),
      pin("v5", "5V"),
      pin("gnd", "GND"),
    ]),
    ...program,
    params: [least("minVin", "VIN", 0), AVR_16MHZ],
  },
  {
    id: "mcu.esp32",
    major: 1,
    name: "ESP32 DevKitC",
    summary: "ESP32 board, 3.3 V logic",
    ports: board(
      [
        "GPIO2",
        "GPIO4",
        "GPIO5",
        "GPIO13",
        "GPIO14",
        "GPIO16",
        "GPIO17",
        "GPIO18",
        "GPIO19",
        "GPIO21",
        "GPIO22",
        "GPIO23",
      ],
      ["GPIO32", "GPIO33", "GPIO34", "GPIO35", "GPIO36", "GPIO39"],
      [pin("vin", "5V"), pin("v3", "3V3"), pin("gnd", "GND")]
    ),
    ...program,
    params: [
      least("minVin", "5V", 0),
      least(
        "minV3",
        "3V3",
        3,
        datasheet(
          "https://www.espressif.com/sites/default/files/documentation/esp32-wroom-32_datasheet_en.pdf",
          "ESP32-WROOM-32 datasheet, table 13: VDD33 3.0 to 3.6 V"
        )
      ),
    ],
  },
  {
    id: "mcu.pico",
    major: 1,
    name: "Raspberry Pi Pico",
    summary: "RP2040 board, 3.3 V logic",
    ports: board(
      range("GP", 0, 15),
      ["GP26", "GP27", "GP28"],
      [pin("vsys", "VSYS"), pin("v3", "3V3"), pin("gnd", "GND")]
    ),
    ...program,
    params: [
      least(
        "minVsys",
        "VSYS",
        1.8,
        datasheet(
          "https://datasheets.raspberrypi.com/pico/pico-datasheet.pdf",
          "Raspberry Pi Pico datasheet, section 2.3: VSYS 1.8 to 5.5 V"
        )
      ),
      least("minV3", "3V3", 0),
    ],
  },
]
