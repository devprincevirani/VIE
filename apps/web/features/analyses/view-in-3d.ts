/** In pixels. The middle of the scene is 0, and z points away from the photo. */
export interface Point {
  x: number;
  y: number;
  z: number;
}

/** How a person looks at the scene. The same values as in the CSS of the stage. */
export interface View {
  /** In degrees. */
  turn: { x: number; y: number };
  /** In pixels from the screen. */
  eye: number;
  scale: number;
  shift: number;
}

const waves = (degrees: number) => {
  const angle = (degrees * Math.PI) / 180;
  return { sin: Math.sin(angle), cos: Math.cos(angle) };
};

/** Where a point of the scene is on the screen, from the middle of the stage, and how large. */
export function toScreen({ x, y, z }: Point, { turn, eye, scale, shift }: View) {
  const [up, side] = [waves(turn.x), waves(turn.y)];
  const depth = z * side.cos - x * side.sin;
  const size = eye / (eye - y * up.sin - depth * up.cos);
  return {
    x: (shift + scale * (x * side.cos + z * side.sin)) * size,
    y: scale * (y * up.cos - depth * up.sin) * size,
    size,
  };
}

/** The other way: which point at this height a person sees at a place on the screen. */
export function toScene(screen: { x: number; y: number }, z: number, view: View): Point {
  const { turn, eye, scale, shift } = view;
  const [up, side] = [waves(-turn.x), waves(-turn.y)];
  const turnBack = (point: Point): Point => {
    const y = point.y * up.cos - point.z * up.sin;
    const depth = point.y * up.sin + point.z * up.cos;
    return {
      x: point.x * side.cos + depth * side.sin,
      y,
      z: depth * side.cos - point.x * side.sin,
    };
  };
  const from = turnBack({ x: -shift / scale, y: 0, z: eye });
  const through = turnBack({ x: (screen.x - shift) / scale, y: screen.y / scale, z: 0 });
  const along = (z - from.z) / (through.z - from.z);
  return {
    x: from.x + along * (through.x - from.x),
    y: from.y + along * (through.y - from.y),
    z,
  };
}

/** The largest scale, up to the one in the view, at which every point stays on the stage. */
export function fitScale(
  points: Point[],
  stage: { width: number; height: number },
  margin: number,
  view: View,
): number {
  const [right, down] = [stage.width / 2 - margin, stage.height / 2 - margin];
  return points.reduce((scale, point) => {
    const { x, y, size } = toScreen(point, { ...view, scale: 1, shift: 0 });
    const shift = Math.sign(x) * view.shift * size;
    return Math.min(scale, (right - shift) / Math.abs(x), down / Math.abs(y));
  }, view.scale);
}
