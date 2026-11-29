import {
  BRANCHES,
  branchAt,
  branchOffset,
  branchStart,
  branchEnd,
  branchLaneIndex,
  nextBranchAhead
} from '../src/world/branch.js';
import { TrainPhysics } from '../src/game/physics.js';
import { TRAINS } from '../src/core/config.js';

let failures = 0;
function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

console.log('DAYLINE branch routing smoke test');
check('three modelled passing loops', BRANCHES.length === 3, String(BRANCHES.length));
check('branch ids are unique', new Set(BRANCHES.map((b) => b.id)).size === BRANCHES.length);
for (const b of BRANCHES) {
  const start = branchStart(b);
  const end = branchEnd(b);
  const base = b.side * 4.55;
  const peak = b.side * 30;
  check(`${b.id}: starts on its running line`, Math.abs(branchOffset(b, start) - base) < 1e-6, `${branchOffset(b, start)} vs ${base}`);
  check(`${b.id}: rejoins its running line`, Math.abs(branchOffset(b, end) - base) < 1e-6, `${branchOffset(b, end)} vs ${base}`);
  check(`${b.id}: reaches the loop apex`, Math.abs(branchOffset(b, b.centerZ) - peak) < 0.05, `${branchOffset(b, b.centerZ)} vs ${peak}`);
  check(`${b.id}: lane mapping is A/C only`, [0, 2].includes(branchLaneIndex(b)), String(branchLaneIndex(b)));
  check(`${b.id}: branchAt resolves inside the zone`, branchAt(b.centerZ)?.id === b.id);
  check(`${b.id}: branchAt is empty outside the zone`, branchAt(end + 500)?.id !== b.id);
}
check('right-hand loop uses C', branchLaneIndex(BRANCHES.find((b) => b.side > 0)) === 2);
check('left-hand siding uses A', branchLaneIndex(BRANCHES.find((b) => b.side < 0)) === 0);
const next = nextBranchAhead(0, 9000);
check('nextBranchAhead finds the first loop', next?.branch?.id === 'shirakawa-loop');
check('nextBranchAhead reports a usable distance', next && next.distance > 0);
const physics = new TrainPhysics(TRAINS[0]);
physics.setRouteLimit(160);
check('branch speed limit reaches the physics governor', Math.abs(physics.effectiveLimit - 160 / 3.6) < 1e-6, String(physics.effectiveLimit));
physics.setRouteLimit(Infinity);
check('branch speed limit can be released', physics.effectiveLimit === physics.limit, String(physics.effectiveLimit));

if (failures) {
  console.error(`\n${failures} branch assertion(s) failed.`);
  process.exit(1);
}
console.log('DAYLINE branch routing smoke test passed.');
