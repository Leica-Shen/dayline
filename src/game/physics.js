import { clamp, damp, lerp, smoothstep } from '../core/math.js';
import {
  lineDistanceToCurve,
  pathCurvature,
  pathGrade
} from '../world/path.js';
import { TRAIN_START_Z } from '../core/config.js';

const G = 9.81;
const RHO_AIR = 1.225;

/**
 * Longitudinal train dynamics.
 *
 * This is deliberately not a rigid-body toy: the notable forces are all
 * here. Traction is power-limited; aerodynamic drag grows with v²; grade
 * weight follows the actual rail profile; rolling resistance and rotary
 * inertia remain after the throttle is released. The result is a long,
 * heavy object that gathers speed slowly and keeps it after you let go.
 */
export class TrainPhysics {
  constructor(trainConfig) {
    this.config = trainConfig;
    this.z = TRAIN_START_Z;
    this.speed = 0;
    this.odo = 0;
    this.throttle = 0;
    this.brake = 0;
    this.emergency = 0;
    this.acceleration = 0;
    this.tractionForce = 0;
    this.dragForce = 0;
    this.rollingForce = 0;
    this.gradeForce = 0;
    this.curveForce = 0;
    this.brakeForce = 0;
    this.powerDraw = 0;
    this.limit = this.config.maxSpeed / 3.6;
    this.routeLimit = Infinity;
    this.routeLimitKmh = Infinity;
    this.unlimited = false;
    this.mass = this.config.mass;
    this.effectiveMass = this.mass * 1.055;
    this.lastLimitWarning = 0;
    this.maxDeceleration = 0;
    this.currentGrade = 0;
    this.currentCurve = 0;
    this.regenerative = 0;
  }

  setUnlimited(on) {
    this.unlimited = on;
    this.limit = on ? Infinity : this.config.maxSpeed / 3.6;
    if (on && this.speed > this.limit) this.speed = this.limit;
  }

  setRouteLimit(kmh) {
    this.routeLimitKmh = Number.isFinite(kmh) && kmh > 0 ? kmh : Infinity;
    this.routeLimit = Number.isFinite(this.routeLimitKmh) ? this.routeLimitKmh / 3.6 : Infinity;
  }

  get effectiveLimit() {
    return Math.min(this.limit, this.routeLimit);
  }

  get speedKmh() {
    return this.speed * 3.6;
  }

  get limitKmh() {
    if (this.unlimited) return Infinity;
    return Number.isFinite(this.routeLimitKmh) ? Math.min(this.config.maxSpeed, this.routeLimitKmh) : this.config.maxSpeed;
  }

  get atLimit() {
    return !this.unlimited && this.speed > this.effectiveLimit - 0.8;
  }

  update(dt, input) {
    const targetThrottle = input.forward && !input.emergency ? 1 : 0;
    const targetBrake = input.emergency ? 1 : input.back ? 1 : 0;
    const attack = targetThrottle > this.throttle ? 2.7 : 5.2;
    const brakeAttack = targetBrake > this.brake ? 5.8 : 7.2;
    this.throttle = damp(this.throttle, targetThrottle, attack, dt);
    this.brake = damp(this.brake, targetBrake, brakeAttack, dt);
    if (this.throttle < 0.002) this.throttle = 0;
    if (this.brake < 0.002) this.brake = 0;

    const v = Math.max(0, this.speed);
    const grade = pathGrade(this.z);
    const gradeAngle = Math.atan(grade);
    this.currentGrade = grade;
    this.currentCurve = pathCurvature(this.z);

    // Tuned for play: the same force balance as a real trainset, with a
    // slightly more generous traction envelope so a short session can still
    // reach the long, empty part of the line.
    const power = this.config.power * (this.unlimited ? 6.4 : 3.0);
    const maxTraction = this.unlimited ? this.config.mass * 5.0 : this.config.mass * 3.2;
    const dragArea = this.config.dragArea * (this.unlimited ? 0.52 : 1);
    const rawCap = Math.min(maxTraction, power / Math.max(7, v));
    // A soft regulator near the design speed, like a real overspeed
    // protection curve. Removing the limit removes this whole term.
    let limiter = 1;
    if (!this.unlimited) {
      limiter = 1 - smoothstep(this.effectiveLimit - 7, this.effectiveLimit + 0.5, v);
      if (v >= this.effectiveLimit) limiter = 0;
    }
    this.tractionForce = this.throttle * rawCap * limiter;

    this.dragForce = 0.5 * RHO_AIR * dragArea * v * v;
    this.rollingForce = this.mass * G * (0.00072 + 0.000018 * v);
    this.gradeForce = this.mass * G * Math.sin(gradeAngle);
    this.curveForce = this.effectiveMass * v * v * this.currentCurve * 0.012;
    const maxBrake = this.mass * (this.emergency ? 3.1 : 2.15);
    this.brakeForce = this.brake * maxBrake;
    this.regenerative = this.brakeForce * 0.62;

    const net = this.tractionForce - this.brakeForce - this.dragForce - this.rollingForce - this.gradeForce - this.curveForce;
    this.acceleration = net / this.effectiveMass;
    this.maxDeceleration = Math.max(this.maxDeceleration, -this.acceleration);
    this.powerDraw = this.tractionForce * v;

    let next = v + this.acceleration * dt;
    if (next < 0) next = 0;
    if (!this.unlimited) {
      // The speed governor is sharp but not a jolt.
      if (this.speed <= this.effectiveLimit + 0.6 && next > this.effectiveLimit) {
        next = Math.min(next, this.effectiveLimit);
        this.acceleration = 0;
      }
    }
    this.speed = next;
    if (this.speed < 0.03 && this.throttle === 0 && this.brake === 0) {
      this.speed = 0;
    }
    // The path is parameterised by world z. Convert longitudinal metres
    // to z-metres so the dial reads the true speed along the rails.
    const dzPerMetre = 1 / lineDistanceToCurve(this.z);
    const dz = this.speed * dt * dzPerMetre;
    this.z += dz;
    this.odo += this.speed * dt;
  }

  /** Estimate the remaining distance to a target z coordinate. */
  static estimateArrivalSeconds(physics, targetZ) {
    const distance = Math.max(0, targetZ - physics.z);
    const v = Math.max(8, physics.speed);
    return distance / v;
  }
}
