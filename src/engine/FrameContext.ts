export interface FrameContext {
  readonly frameIndex: number;
  readonly timeSeconds: number;
  readonly fps: number;
  readonly sceneStartFrame: number;
  readonly sceneEndFrame: number;
  /** Signed during transitions, where an adjacent scene may be evaluated outside its interval. */
  readonly localFrame: number;
  readonly localTimeSeconds: number;
  readonly sceneProgress: number;
  /** Elapsed fraction of the half-open interval, distinct from animation progress. */
  readonly elapsedProgress: number;
}
