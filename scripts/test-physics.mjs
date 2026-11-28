import assert from 'node:assert/strict';
import { TrainPhysics } from '../src/game/physics.js';
import { TRAINS } from '../src/core/config.js';

const forward = { forward: true, back: false, emergency: false };
const coast = { forward: false, back: false, emergency: false };

// A normal service accelerates, then holds its design speed.
const normal = new TrainPhysics(TRAINS[0]);
normal.z = 1000;
for (let i = 0; i < 120 * 60; i++) normal.update(1 / 60, forward);
assert.ok(normal.speedKmh > 300, 'train should accelerate to high speed');
assert.ok(normal.speedKmh <= normal.config.maxSpeed + 0.2, 'the speed governor should hold the design limit');

// Inertia: the train should keep moving after the throttle is released.
// Start on the uphill stretch near z=900 so the net resistance is unambiguous.
const fast = new TrainPhysics(TRAINS[1]);
fast.z = 900;
fast.speed = 25;
fast.throttle = 0;
fast.brake = 0;
const beforeCoast = fast.speedKmh;
for (let i = 0; i < 4 * 60; i++) fast.update(1 / 60, coast);
assert.ok(fast.speedKmh < beforeCoast, 'on this uphill stretch, drag, grade and rolling resistance reduce speed');
assert.ok(fast.speedKmh > beforeCoast * 0.8, 'the train should still carry most of its momentum after a short coast');

// Braking is stronger than free coasting from an identical state.
const brake = new TrainPhysics(TRAINS[2]);
brake.z = 900;
brake.speed = 30;
brake.throttle = 0;
brake.brake = 0;
const coastPeer = new TrainPhysics(TRAINS[2]);
coastPeer.z = 900;
coastPeer.speed = 30;
coastPeer.throttle = 0;
coastPeer.brake = 0;
for (let i = 0; i < 4 * 60; i++) {
  brake.update(1 / 60, { forward: false, back: true, emergency: false });
  coastPeer.update(1 / 60, coast);
}
assert.ok(brake.speed < coastPeer.speed - 1, 'service braking should remove speed faster than rolling resistance alone');

// Gift-code mode removes the governor and the train can pass its nominal limit.
const unlimited = new TrainPhysics(TRAINS[1]);
unlimited.z = 1000;
unlimited.setUnlimited(true);
for (let i = 0; i < 100 * 60; i++) unlimited.update(1 / 60, forward);
assert.equal(unlimited.limit, Infinity);
assert.ok(unlimited.speedKmh > unlimited.config.maxSpeed + 80, 'unbounded train should exceed the design speed');

// Power, drag and grade are exposed to the HUD.
assert.ok(normal.tractionForce >= 0);
assert.ok(normal.dragForce >= 0);
assert.ok(Number.isFinite(normal.acceleration));

console.log(`DAYLINE physics smoke test passed:
  normal top speed  ${normal.speedKmh.toFixed(1)} km/h
  coast retained    ${(fast.speedKmh / beforeCoast * 100).toFixed(1)}%
  brake after 8 s   ${brake.speedKmh.toFixed(1)} km/h
  unbounded speed   ${unlimited.speedKmh.toFixed(1)} km/h`);
