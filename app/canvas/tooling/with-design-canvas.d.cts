import type { NextConfig } from "next"

type Context = { defaultConfig: NextConfig }
type ConfigFn = (
  phase: string,
  ctx: Context
) => NextConfig | Promise<NextConfig>

/** See with-design-canvas.cjs. */
export declare function withDesignCanvas(
  config?: NextConfig | ConfigFn,
  options?: { include?: RegExp; components?: string[] }
): ConfigFn
