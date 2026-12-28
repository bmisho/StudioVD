import { createTestRig } from "@/core/scene/testRig"
import { prepareTestRigAssets } from "@/core/scene/testRigAssets"
import { hasDrivenJoint } from "@/core/sim/live"
import { applyTestPose } from "@/features/physics/applyPose"
import type { Command, CommandDeps } from "./types"

/** Test mode (PLAN 3.10): physics runs from the design pose; leaving it restores that pose. */
export function testCommands(deps: CommandDeps): Command[] {
  const { document, session, viewport, backend } = deps
  const s = () => session.getState()
  return [
    {
      id: "test.toggle",
      label: "Test Mode",
      run: () => s().toggleTestMode(),
      isChecked: () => s().testMode,
    },
    {
      // The circuit then turns the joints its "in 3D" blocks stand for, with gravity (Phase 24).
      id: "test.power",
      label: "Power On",
      run: () => s().togglePower(),
      isEnabled: () => s().powered || hasDrivenJoint(document.getState().doc),
      isChecked: () => s().powered,
      disabledReason: "Tie a “Hinge in 3D” or “Slide in 3D” block to a mate first",
    },
    {
      id: "test.reset",
      label: "Reset to Design Pose",
      run: () => s().restartTestMode(),
      isEnabled: () => s().testMode,
    },
    {
      // Leaving test mode puts every part back (the default); this keeps where they are.
      id: "test.applyPose",
      label: "Apply Pose",
      run: () => void applyTestPose(document, session),
      isEnabled: () => s().testMode,
      disabledReason: "Only in test mode",
    },
    {
      // Phase 3 demo: two blocks on a hinge (PLAN 3.8), as real, undoable document entities
      // with real geometry, so the rig saves and reopens like an import.
      id: "dev.insertTestRig",
      label: "Insert Physics Test Rig",
      run: async () => {
        const [base, leaf] = await prepareTestRigAssets()
        for (const { asset, glb } of [base, leaf]) {
          const written = await backend.writeAsset(asset.id, glb)
          // A plain browser has no workspace: the parts then draw as their boxes.
          if (!written.ok && written.error.kind !== "unavailable") {
            deps.reportError(written.error, "Insert test rig")
            return
          }
        }
        document.getState().insertEntities(createTestRig([base.asset, leaf.asset]))
        viewport.fitAllAfterChange()
      },
    },
  ]
}
