import { useMemo } from 'react';
import type { MinimapCar } from '../game/types';

interface MinimapProps {
  points: { x: number; z: number }[];
  cars: MinimapCar[];
}

export function Minimap({ points, cars }: MinimapProps) {
  const layout = useMemo(() => {
    if (points.length === 0) return null;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const pad = 34;
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const size = 148;
    const scale = (size - pad * 2) / Math.max(spanX, spanZ);
    const offX = (size - spanX * scale) * 0.5;
    const offZ = (size - spanZ * scale) * 0.5;

    const project = (x: number, z: number) => ({
      px: (x - minX) * scale + offX,
      py: (z - minZ) * scale + offZ,
    });

    const d = points
      .map((p, idx) => {
        const { px, py } = project(p.x, p.z);
        return `${idx === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`;
      })
      .join(' ') + ' Z';

    const start = project(points[0].x, points[0].z);
    return { size, d, project, start };
  }, [points]);

  if (!layout) return null;

  return (
    <div className="gp-panel w-[178px] md:w-[196px] p-1.5 flex items-center justify-center" aria-label="Circuit Minimap">
      <svg viewBox={`0 0 ${layout.size} ${layout.size}`} className="w-[140px] h-[140px] md:w-[152px] md:h-[152px] block">
        <path
          d={layout.d}
          fill="none"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="9"
          strokeLinejoin="round"
        />
        <path
          d={layout.d}
          fill="none"
          stroke="#151A21"
          strokeWidth="5.5"
          strokeLinejoin="round"
        />
        {/* Start/finish tick */}
        <circle cx={layout.start.px} cy={layout.start.py} r="3.2" fill="#FFFFFF" />

        {/* Opponent dots */}
        {cars
          .filter((c) => !c.isPlayer)
          .map((car) => {
            const { px, py } = layout.project(car.x, car.z);
            return (
              <circle
                key={car.id}
                cx={px}
                cy={py}
                r="4.2"
                fill={car.color}
                stroke="#0E1116"
                strokeWidth="1.2"
              />
            );
          })}

        {/* Player directional chevron */}
        {cars
          .filter((c) => c.isPlayer)
          .map((car) => {
            const { px, py } = layout.project(car.x, car.z);
            const deg = (Math.atan2(Math.sin(car.heading), -Math.cos(car.heading)) * 180) / Math.PI;
            return (
              <g key={car.id} transform={`translate(${px.toFixed(1)}, ${py.toFixed(1)}) rotate(${deg.toFixed(1)})`}>
                <polygon points="0,-6.5 5,5 0,2.8 -5,5" fill="#00E5FF" stroke="#0E1116" strokeWidth="1.2" />
              </g>
            );
          })}
      </svg>
    </div>
  );
}
