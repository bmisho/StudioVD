import type { Port } from "@/core/schema"
import { blockLayout, labelAt } from "@/core/schematic/layout"

/** The block as the schematic will draw it, from the same layout. */
export function ChipPreview({ name, ports }: { name: string; ports: Port[] }) {
  const { width, height, ports: spots } = blockLayout({ ports })
  const pad = 20
  return (
    <svg
      role="img"
      aria-label={`${name} with ${ports.length} pins`}
      viewBox={`${-pad} ${-pad} ${width + 2 * pad} ${height + 2 * pad}`}
      className="max-h-56 w-full"
    >
      <rect
        width={width}
        height={height}
        rx={6}
        className="fill-background stroke-input"
        strokeWidth={1}
      />
      <text x={8} y={20} className="fill-foreground text-xs font-medium">
        {name}
      </text>
      {spots.map((s) => {
        const at = labelAt(s, width)
        return (
          <g key={s.port.key}>
            <circle
              cx={s.x}
              cy={s.y}
              r={4}
              className={
                s.port.domain === "electrical" ? "fill-domain-electrical" : "fill-domain-data"
              }
            />
            <text
              x={at.x}
              y={at.y}
              textAnchor={at.anchor}
              className="fill-muted-foreground text-xs"
            >
              {s.port.name}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
