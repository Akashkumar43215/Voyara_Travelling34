import React from "react";

// size (px), left (%), seconds to float up, start delay (s), sideways drift (px): fixed numbers so every render is the same
const BUBBLES = [
  [46, 6, 19, 0, 30], [22, 14, 14, 3, -20], [70, 23, 26, 6, 40], [30, 32, 17, 1, -30], [54, 41, 23, 9, 25],
  [18, 49, 13, 4, -15], [62, 57, 25, 2, -40], [28, 66, 16, 7, 20], [80, 74, 29, 5, -35], [36, 82, 18, 10, 30],
  [20, 90, 15, 8, -25], [50, 96, 22, 12, 20],
];

/** Soft bubbles that drift up behind the page. Decoration only: not read out, not clickable, still for reduced motion. */
const FloatingBubbles = () => (
  <div className="floating-bubbles" aria-hidden="true">
    {BUBBLES.map(([size, left, seconds, delay, drift], i) => (
      <span key={i} style={{ "--size": `${size}px`, "--left": `${left}%`, "--time": `${seconds}s`, "--delay": `-${delay}s`, "--drift": `${drift}px` }} />
    ))}
  </div>
);

export default FloatingBubbles;
