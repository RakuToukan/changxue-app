export type Rating = 'again' | 'hard' | 'good' | 'easy';
export type Sm2State = { ease: number; interval: number; repetitions: number };

const Q: Record<Rating, number> = { again: 1, hard: 3, good: 4, easy: 5 };

/** SM-2 klasik: kualitas < 3 mengulang dari awal; selain itu interval 1 → 6 → interval × ease. */
export function sm2(s: Sm2State, rating: Rating): Sm2State {
  const q = Q[rating];
  const ease = Math.max(1.3, s.ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  if (q < 3) return { ease, interval: 1, repetitions: 0 };
  const repetitions = s.repetitions + 1;
  const interval = repetitions === 1 ? 1 : repetitions === 2 ? 6 : Math.round(s.interval * ease);
  return { ease, interval, repetitions };
}

export const isRating = (x: unknown): x is Rating => typeof x === 'string' && x in Q;
