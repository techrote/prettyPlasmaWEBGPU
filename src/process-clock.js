// plasma-process-clock:start
// Monotonic, bounded fixed-step process time. Presentation and GPU work own
// separate clocks; a suspended tab never invents elapsed process time.
const PlasmaClock = (() => {
  'use strict';
  function create({stepSeconds = 1 / 120, maxSteps = 30} = {}) {
    if (!Number.isFinite(stepSeconds) || stepSeconds < 1 / 1000 || stepSeconds > 1 ||
        !Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 120)
      throw new Error('Invalid process clock budget');
    let last = null, pending = 0, paused = false, ticks = 0, boundarySteps = 0, boundarySeconds = 0;
    let discarded = 0, suspended = 0, invalid = 0, resets = 0, overloads = 0;
    const epsilon = stepSeconds * 1e-8, budget = stepSeconds * maxSteps;
    const valid = time => Number.isFinite(time) && time >= 0 && (last === null || time >= last);
    function elapsed(time) {
      if (!valid(time)) { invalid++; return null; }
      const seconds = last === null ? 0 : (time - last) / 1000;
      last = time;
      return seconds;
    }
    function advance(time, update) {
      if (typeof update !== 'function') throw new Error('Process update callback required');
      const seconds = elapsed(time);
      if (seconds === null) return 0;
      if (paused) { suspended += seconds; return 0; }
      if (seconds > budget) { discarded += seconds - budget; overloads++; }
      pending += Math.min(seconds, budget);
      const count = Math.min(maxSteps, Math.floor((pending + epsilon) / stepSeconds));
      let completed = 0;
      for (; completed < count; completed++) {
        update(stepSeconds);
        pending -= stepSeconds;
        ticks++;
      }
      if (Math.abs(pending) < epsilon) pending = 0;
      return completed;
    }
    function settle(time, update) {
      const beforeInvalid=invalid;
      const completed=advance(time,update);
      if(invalid!==beforeInvalid||paused||pending<=0)return completed;
      // Commit the old inputs up to an actual control event, rather than
      // spending time before that event under the newly selected inputs.
      const fraction=pending;
      update(fraction);
      pending=0;
      boundarySeconds+=fraction;
      boundarySteps++;
      return completed+1;
    }
    function setPaused(value, time) {
      if (typeof value !== 'boolean') throw new Error('Invalid process pause state');
      if (value === paused) return;
      const seconds = elapsed(time);
      if (seconds === null) return;
      if (paused) suspended += seconds;
      else discarded += seconds + pending;
      pending = 0;
      paused = value;
    }
    function reset(time = null) {
      // Imports and wafer resets cannot spend the preceding state's fraction.
      if (time !== null && !valid(time)) { invalid++; return; }
      if (time !== null && last !== null) {
        if (paused) suspended += (time - last) / 1000;
        else discarded += (time - last) / 1000;
      }
      discarded += pending;
      pending = 0;
      last = time;
      resets++;
    }
    function snapshot() {
      return {schema: 'prettyplasma.process-clock/1', stepSeconds, maxStepsPerCallback: maxSteps,
        maxBoundarySteps:1, paused, steps: ticks+boundarySteps, fixedSteps:ticks, boundarySteps,
        simulatedSeconds: ticks * stepSeconds+boundarySeconds, pendingSeconds: pending,
        discardedSeconds: discarded, suspendedSeconds: suspended, overloads, resets, invalidTimestamps: invalid};
    }
    return Object.freeze({advance, settle, setPaused, reset, snapshot});
  }
  return Object.freeze({create});
})();
// plasma-process-clock:end
