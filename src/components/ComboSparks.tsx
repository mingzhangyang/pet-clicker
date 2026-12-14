import type {CSSProperties} from 'react';

/**
 * The extra flourish a rapid-click combo gets, meant to sit inside a
 * `.pet-feedback` bubble (its `position: absolute` children ride the
 * parent's own rise-and-fade transform for free -- see `.pet-combo-spark` in
 * `index.css`). A small, fixed set of offsets rather than randomized ones, so
 * the burst always reads as a deliberate little starburst instead of
 * scattering unpredictably.
 */
const SPARKS: Array<{shape: 'heart' | 'sparkle'; dx: number; dy: number; delay: number}> = [
  {shape: 'heart', dx: -50, dy: -24, delay: 0},
  {shape: 'sparkle', dx: 45, dy: -27, delay: 60},
  {shape: 'heart', dx: 6, dy: -36, delay: 120},
];

export default function ComboSparks() {
  return (
    <>
      {SPARKS.map((spark, index) => (
        <span
          key={index}
          className={`pet-combo-spark pet-combo-spark-${spark.shape}`}
          style={
            {
              '--spark-dx': `${spark.dx}px`,
              '--spark-dy': `${spark.dy}px`,
              '--spark-delay': `${spark.delay}ms`,
            } as CSSProperties
          }
        />
      ))}
    </>
  );
}
