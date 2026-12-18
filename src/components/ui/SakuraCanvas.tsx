"use client";

import { SakuraRain } from "sakura-rain/react";

export function SakuraCanvas() {
  return (
    <SakuraRain
      count={18}
      speed={0.65}
      wind={0.2}
      size={[9, 17]}
      opacity={[0.35, 0.7]}
      colors={["#ebd9cb", "#d2bcae", "#c0a493"]}
      zIndex={10}
      interactive={true}
      respectReducedMotion={true}
    />
  );
}
