/** Run `fn` once what is on screen now has been drawn, so a tap's own feedback
 *  is seen before the work it starts. A timer stands behind the frame, in case
 *  frames are not running. Returns a way to call it off. */
export function afterNextPaint(fn: () => void): () => void {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    fn();
  };
  requestAnimationFrame(() => setTimeout(run, 0));
  setTimeout(run, 100);
  return () => {
    done = true;
  };
}
