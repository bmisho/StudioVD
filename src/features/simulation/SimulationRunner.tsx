import { useEffect } from "react"
import { startSimulation } from "./simulationService"
import { watchTimeRun } from "./timeRunService"

/** Runs the solver for the open document while the app is up, and plays time runs back. */
export function SimulationRunner() {
  useEffect(() => startSimulation(), [])
  useEffect(() => watchTimeRun(), [])
  return null
}
