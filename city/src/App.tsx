import { useEffect, useRef, useState } from 'react'
import { createWorld } from './world'
import { createTransit } from './transit'
import { Ui, NoWebGL } from './ui'
import type { Transit, World } from './contract'

/** Joins the three parts: the city, the metro in it and the panels above it. */
export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [parts, setParts] = useState<{ world: World; transit: Transit } | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let world: World
    try { world = createWorld(canvas) } catch { setFailed(true); return }
    setParts({ world, transit: createTransit(world) })
    return () => { world.dispose(); setParts(null) }
  }, [])

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[#dfe7ec]">
      <canvas id="scene-canvas" ref={canvasRef} className="block h-full w-full" />
      {failed ? <NoWebGL /> : parts && <Ui world={parts.world} transit={parts.transit} />}
    </div>
  )
}
