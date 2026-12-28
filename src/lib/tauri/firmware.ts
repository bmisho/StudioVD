import { call } from "./invoke"
import type { Result } from "./result"

/** A compiled program the user chose (src-tauri/src/commands/firmware.rs): its text, unchecked. */
export interface FirmwareFile {
  name: string
  text: string
}

/** Load program: the dialog runs in Rust; `null` when cancelled. */
export const pickFirmware = (): Promise<Result<FirmwareFile | null>> =>
  call<FirmwareFile | null>("pick_firmware")
