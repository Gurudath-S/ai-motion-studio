type Easing = (t: number) => number;

function endpoints(curve: Easing): Easing {
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return curve(t);
  };
}

function powerInOut(power: number): Easing {
  return (t) =>
    t < 0.5 ? (2 * t) ** power / 2 : 1 - (2 * (1 - t)) ** power / 2;
}

export const easing = Object.freeze({
  linear: endpoints((t) => t),
  quadIn: endpoints((t) => t ** 2),
  quadOut: endpoints((t) => 1 - (1 - t) ** 2),
  quadInOut: endpoints(powerInOut(2)),
  cubicIn: endpoints((t) => t ** 3),
  cubicOut: endpoints((t) => 1 - (1 - t) ** 3),
  cubicInOut: endpoints(powerInOut(3)),
  quartInOut: endpoints(powerInOut(4)),
  quintInOut: endpoints(powerInOut(5)),
  sineInOut: endpoints((t) => (1 - Math.cos(t * Math.PI)) / 2),
  expoIn: endpoints((t) => 2 ** (10 * (t - 1))),
  expoOut: endpoints((t) => 1 - 2 ** (-10 * t)),
  expoInOut: endpoints((t) =>
    t < 0.5 ? 2 ** (20 * t - 10) / 2 : 1 - 2 ** (10 - 20 * t) / 2,
  ),
  backOut: endpoints(
    (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
  ),
  spring: endpoints((t) => 1 - Math.exp(-7 * t) * Math.cos(13 * t) * (1 - t)),
});

export type EasingName = keyof typeof easing;
