import { EXAMPLES, type ExampleId } from "@/features/examples/openExample"
import { startAnchorTarget } from "@/store/session/anchorTargetStore"
import { useMassViewStore } from "@/store/session/massViewStore"
import type { Command, CommandDeps } from "./types"

export function viewCommands({
  session,
  preferences,
  viewport,
  openDialog,
  focusMenuBar,
  backend,
}: CommandDeps): Command[] {
  const s = () => session.getState()
  return [
    {
      id: "view.fitAll",
      label: "Fit All",
      shortcuts: ["F", "Home"],
      run: () => viewport.fitAll(),
      isEnabled: () => viewport.isReady(),
    },
    {
      id: "view.toggleProjection",
      label: "Orthographic Projection",
      run: () => s().toggleProjection(),
      isChecked: () => s().projection === "orthographic",
    },
    {
      id: "view.selectionAnchors",
      label: "Show Anchors of Selected Parts",
      // Off by default: selecting a part or component does not draw its anchors (they read as
      // being placed). Place Anchor and Mate show every part's anchors either way.
      run: () => {
        const p = preferences.getState()
        p.setShowSelectionAnchors(!p.showSelectionAnchors)
      },
      isChecked: () => preferences.getState().showSelectionAnchors,
    },
    {
      id: "view.centreOfGravity",
      label: "Show Centre of Gravity",
      // Of the selection's parts, or of every part shown (PLAN 18.2); hidden in test mode.
      run: () => useMassViewStore.getState().toggleCog(),
      isChecked: () => useMassViewStore.getState().showCog,
    },
    {
      id: "view.billOfMaterials",
      label: "Bill of Materials…",
      run: () => openDialog("bom"),
    },
    {
      id: "view.toggleSplit",
      label: "Stack 3D and Schematic Vertically",
      run: () => s().toggleSplitOrientation(),
      isChecked: () => s().splitOrientation === "vertical",
    },
    {
      id: "view.maximizeViewport",
      label: "Maximize 3D View",
      run: () => s().toggleMaximize("viewport"),
      isChecked: () => s().maximizedPane === "viewport",
    },
    {
      id: "view.maximizeSchematic",
      label: "Maximize Schematic",
      run: () => s().toggleMaximize("schematic"),
      isChecked: () => s().maximizedPane === "schematic",
    },
    {
      id: "view.toggleLeftPanel",
      label: "Scene & Library Panel",
      run: () => s().toggleLeftPanel(),
      isChecked: () => s().leftPanelOpen,
    },
    {
      id: "view.toggleRightPanel",
      label: "Properties Panel",
      run: () => s().toggleRightPanel(),
      isChecked: () => s().rightPanelOpen,
    },
    {
      id: "view.focusMenuBar",
      label: "Focus Menu Bar",
      shortcuts: ["F10"],
      allowInTextInput: true,
      run: focusMenuBar,
    },
    { id: "tool.select", label: "Select", run: () => s().setTool("select") },
    {
      id: "tool.anchor",
      label: "Place Anchor",
      run: () => s().setTool("anchor"),
      // Anchors are placed on the design pose, not on parts moving in test mode.
      isEnabled: () => !s().testMode,
      disabledReason: "leave test mode first",
    },
    {
      id: "tool.cable",
      label: "Cable",
      // Click where it starts (a lug, a pad, any surface), zip ties on the way, where it ends.
      run: () => startAnchorTarget({ kind: "cable", route: [] }),
      isEnabled: () => !s().testMode,
      disabledReason: "leave test mode first",
    },
    {
      id: "tool.mate",
      label: "Mate",
      run: () => s().setTool("mate"),
      // Mates snap parts at their design pose, not while test mode moves them.
      isEnabled: () => !s().testMode,
      disabledReason: "leave test mode first",
    },
    ...(Object.keys(EXAMPLES) as ExampleId[]).map((id) => ({
      id: `help.example.${id}` as const,
      label: EXAMPLES[id].name,
      run: () => void backend.openExample(id),
    })),
    {
      id: "help.shortcuts",
      label: "Keyboard Shortcuts",
      shortcuts: ["F1"],
      run: () => openDialog("shortcuts"),
    },
    { id: "help.credits", label: "Project Credits…", run: () => openDialog("credits") },
    { id: "help.about", label: "About StudioVD", run: () => openDialog("about") },
  ]
}
