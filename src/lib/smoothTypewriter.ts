/**
 * Smooth typewriter pacer for streamed or cached AI replies.
 * Uses a 60fps interval with adaptive step sizing so replies type out at a
 * crisp, moderate, easy-to-read pace (~150-650 chars/sec) without stalling.
 */
export interface SmoothTypewriterController {
  pushTarget: (fullText: string) => void;
  finish: (finalText?: string) => Promise<void>;
  cancel: () => void;
}

export function createSmoothTypewriter(
  onUpdate: (visibleText: string) => void,
  tickMs = 16,
): SmoothTypewriterController {
  let targetText = '';
  let displayedCount = 0;
  let timerId: number | null = null;
  let streamEnded = false;
  let finishResolver: (() => void) | null = null;
  let cancelled = false;

  const stopTimer = () => {
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
  };

  const checkDone = () => {
    if (streamEnded && displayedCount >= targetText.length) {
      stopTimer();
      if (finishResolver) {
        const res = finishResolver;
        finishResolver = null;
        res();
      }
    }
  };

  const tick = () => {
    if (cancelled) {
      stopTimer();
      return;
    }
    if (displayedCount < targetText.length) {
      const remaining = targetText.length - displayedCount;
      const step =
        remaining > 700
          ? 14
          : remaining > 320
            ? 8
            : remaining > 120
              ? 5
              : remaining > 30
                ? 3
                : 2;
      displayedCount = Math.min(targetText.length, displayedCount + step);
      onUpdate(targetText.slice(0, displayedCount));
    }
    checkDone();
  };

  const ensureTimer = () => {
    if (timerId === null && !cancelled) {
      timerId = window.setInterval(tick, tickMs);
    }
  };

  return {
    pushTarget(fullText: string) {
      if (cancelled) return;
      targetText = fullText;
      ensureTimer();
    },
    finish(finalText?: string) {
      if (cancelled) return Promise.resolve();
      if (typeof finalText === 'string') {
        targetText = finalText;
      }
      streamEnded = true;
      if (displayedCount >= targetText.length) {
        stopTimer();
        onUpdate(targetText);
        return Promise.resolve();
      }
      ensureTimer();
      return new Promise<void>((resolve) => {
        finishResolver = resolve;
      });
    },
    cancel() {
      cancelled = true;
      stopTimer();
      if (finishResolver) {
        const res = finishResolver;
        finishResolver = null;
        res();
      }
    },
  };
}
