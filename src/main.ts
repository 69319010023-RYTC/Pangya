import * as THREE from 'three';
import { buildCourse, CourseObjects } from './course/courseBuilder';
import { createGolfer, GolferRig } from './course/characterBuilder';
import { getHeightAt, getSurfaceAt, METERS_PER_YARD, PIN_POS, TEE_POS, YARDS_PER_METER } from './course/heightmap';
import { CLUBS, pickRecommendedClubIndex } from './gameplay/clubs';
import { BallPhysicsState, createInitialBallState, launchBall, stepBallPhysics } from './physics/ballPhysics';
import { PangyaHud } from './ui/hud';
import { Minimap } from './ui/minimap';
import { sfx } from './audio/sfx';
import { GamePhase, ShotResult, SpinInput, WindState } from './types';

class PangyaGame {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private course: CourseObjects;
  private hud: PangyaHud;
  private minimap: Minimap;

  private ballMesh: THREE.Mesh;
  private golfer: GolferRig;
  private trailLine: THREE.Line;
  private trailPoints: THREE.Vector3[] = [];
  private trailMat: THREE.LineBasicMaterial;

  private ballState: BallPhysicsState;
  private lastSafePos = new THREE.Vector3();
  private shotStartPos = new THREE.Vector3();

  private phase: GamePhase = 'aiming';
  private strokeCount = 1;
  private pangyaHits = 0;
  private maxDriveYards = 0;

  private clubIndex = 0;
  private aimAngleRad = 0;
  private spin: SpinInput = { x: 0, y: 0 };
  private wind: WindState = { speedMps: 3.2, angleRad: 0.65 };
  private zoomToGreen = false;

  private keys = new Set<string>();
  private camPos = new THREE.Vector3(0, 12, 170);
  private camLook = new THREE.Vector3(0, 2, 140);
  private clock = new THREE.Clock();

  constructor() {
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.2, 1000);

    this.course = buildCourse(this.scene);

    this.golfer = createGolfer();
    this.scene.add(this.golfer.root);

    this.ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 16, 16),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.1 })
    );
    this.ballMesh.castShadow = true;
    this.scene.add(this.ballMesh);

    this.trailMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 });
    this.trailLine = new THREE.Line(new THREE.BufferGeometry(), this.trailMat);
    this.scene.add(this.trailLine);

    this.ballState = createInitialBallState(TEE_POS.x, TEE_POS.z);
    this.lastSafePos.copy(this.ballState.pos);

    this.minimap = new Minimap('minimap-canvas');
    this.hud = new PangyaHud({
      onClubChange: (delta) => this.changeClub(delta),
      onSpecialChange: () => {},
      onSpinChange: (spin) => {
        this.spin = spin;
      },
      onToggleZoom: () => {
        if (this.phase === 'aiming' && !this.hud.isSwinging()) {
          this.zoomToGreen = !this.zoomToGreen;
        }
      },
      onPlayAgain: () => this.resetHole(),
      onShotReady: (shot) => this.executeShot(shot)
    });

    this.bindInputs();
    this.resetHole();
    this.animate();
  }

  private bindInputs(): void {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);

      if (e.code === 'Space') {
        e.preventDefault();
        if (this.phase === 'aiming') {
          this.zoomToGreen = false;
          this.hud.handleSwingInput();
        }
      } else if (e.code === 'KeyQ' && this.phase === 'aiming' && !this.hud.isSwinging()) {
        this.changeClub(-1);
      } else if (e.code === 'KeyE' && this.phase === 'aiming' && !this.hud.isSwinging()) {
        this.changeClub(1);
      } else if (e.code === 'Tab') {
        e.preventDefault();
        if (this.phase === 'aiming' && !this.hud.isSwinging()) {
          this.zoomToGreen = !this.zoomToGreen;
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    const canvas = this.renderer.domElement;
    let isRightDragging = false;
    let lastMouseX = 0;

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 2) {
        isRightDragging = true;
        lastMouseX = e.clientX;
      } else if (e.button === 0 && this.phase === 'aiming') {
        const sp = this.hud.getSwingPhase();
        if (sp === 'idle' || sp === 'accuracy') {
          this.zoomToGreen = false;
          this.hud.handleSwingInput();
        }
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (isRightDragging && this.phase === 'aiming' && !this.hud.isSwinging()) {
        const dx = e.clientX - lastMouseX;
        lastMouseX = e.clientX;
        this.aimAngleRad += dx * 0.0045;
        this.syncHud();
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (e.button === 2) {
        isRightDragging = false;
      } else if (e.button === 0 && this.phase === 'aiming') {
        if (this.hud.getSwingPhase() === 'power') {
          this.hud.handleSwingInput();
        }
      }
    });
  }

  private resetHole(): void {
    this.hud.hideHoleModal();
    this.ballState = createInitialBallState(TEE_POS.x, TEE_POS.z);
    this.lastSafePos.copy(this.ballState.pos);
    this.strokeCount = 1;
    this.pangyaHits = 0;
    this.maxDriveYards = 0;
    this.phase = 'aiming';
    this.zoomToGreen = false;
    this.trailPoints = [];
    this.trailLine.geometry.setFromPoints([]);

    this.wind = {
      speedMps: 1.5 + Math.random() * 5.0,
      angleRad: Math.random() * Math.PI * 2
    };

    this.prepareNextShot();
  }

  private prepareNextShot(): void {
    const dx = PIN_POS.x - this.ballState.pos.x;
    const dz = PIN_POS.z - this.ballState.pos.z;
    this.aimAngleRad = Math.atan2(dx, -dz);

    const distYards = Math.hypot(dx, dz) * YARDS_PER_METER;
    const surface = getSurfaceAt(this.ballState.pos.x, this.ballState.pos.z);

    this.clubIndex = pickRecommendedClubIndex(distYards, surface);
    this.course.puttingGrid.visible = surface === 'green';
    this.course.aimLine.visible = true;
    this.course.landingMarker.visible = true;

    this.hud.resetSwingBar();
    this.syncHud();
  }

  private changeClub(delta: number): void {
    if (this.phase !== 'aiming' || this.hud.isSwinging()) return;
    this.clubIndex = (this.clubIndex + delta + CLUBS.length) % CLUBS.length;
    this.syncHud();
  }

  private executeShot(shot: ShotResult): void {
    const club = CLUBS[this.clubIndex];
    const surface = getSurfaceAt(this.ballState.pos.x, this.ballState.pos.z);

    this.lastSafePos.copy(this.ballState.pos);
    this.shotStartPos.copy(this.ballState.pos);

    if (shot.isPangya) {
      this.pangyaHits += 1;
    }

    if (shot.special !== 'normal') {
      this.trailMat.color.setHex(0xf472b6);
    } else if (shot.isPangya) {
      this.trailMat.color.setHex(0xfde047);
    } else {
      this.trailMat.color.setHex(0x38bdf8);
    }

    this.trailPoints = [this.ballState.pos.clone()];
    this.trailLine.geometry.setFromPoints(this.trailPoints);

    this.course.aimLine.visible = false;
    this.course.landingMarker.visible = false;
    this.course.puttingGrid.visible = false;

    this.golfer.isSwinging = true;
    this.golfer.swingTimer = 0;

    sfx.playSwing(shot.isPangya);
    launchBall(this.ballState, club, this.aimAngleRad, shot, this.spin, surface);
    this.phase = this.ballState.inFlight ? 'flight' : 'rolling';
  }

  private syncHud(): void {
    const dx = PIN_POS.x - this.ballState.pos.x;
    const dz = PIN_POS.z - this.ballState.pos.z;
    const distYards = Math.hypot(dx, dz) * YARDS_PER_METER;
    const surface = getSurfaceAt(this.ballState.pos.x, this.ballState.pos.z);
    const club = CLUBS[this.clubIndex];

    this.hud.updateGameInfo(this.strokeCount, distYards, surface, club, this.wind, this.aimAngleRad);
    this.minimap.render(this.ballState.pos.x, this.ballState.pos.z, this.aimAngleRad, club.maxYards);
    this.updateAimVisuals();
  }

  private updateAimVisuals(): void {
    const club = CLUBS[this.clubIndex];
    const dirX = Math.sin(this.aimAngleRad);
    const dirZ = -Math.cos(this.aimAngleRad);
    const powerRatio = this.hud.getCurrentPowerRatio();
    const targetMeters = club.maxYards * powerRatio * METERS_PER_YARD;

    const pts: THREE.Vector3[] = [];
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const d = (i / steps) * targetMeters;
      const wx = this.ballState.pos.x + dirX * d;
      const wz = this.ballState.pos.z + dirZ * d;
      pts.push(new THREE.Vector3(wx, getHeightAt(wx, wz) + 0.18, wz));
    }
    this.course.aimLine.geometry.setFromPoints(pts);
    this.course.aimLine.computeLineDistances();

    const lx = this.ballState.pos.x + dirX * targetMeters;
    const lz = this.ballState.pos.z + dirZ * targetMeters;
    this.course.landingMarker.position.set(lx, getHeightAt(lx, lz) + 0.2, lz);

    const perpX = -dirZ;
    const perpZ = dirX;
    const gx = this.ballState.pos.x - perpX * 0.72;
    const gz = this.ballState.pos.z - perpZ * 0.72;
    this.golfer.root.position.set(gx, getHeightAt(gx, gz), gz);
    this.golfer.root.rotation.y = Math.atan2(perpX, perpZ);
  }

  private updateAimInput(dt: number): void {
    if (this.phase !== 'aiming' || this.hud.isSwinging()) return;

    const turnSpeed = 0.85;
    let changed = false;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) {
      this.aimAngleRad -= turnSpeed * dt;
      changed = true;
    }
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) {
      this.aimAngleRad += turnSpeed * dt;
      changed = true;
    }
    if (changed) {
      this.syncHud();
    }
  }

  private updateCamera(dt: number, elapsed: number): void {
    this.course.flagCloth.rotation.y = Math.sin(elapsed * 3.5) * 0.18;

    if (this.phase === 'aiming') {
      this.golfer.root.visible = true;

      if (this.hud.isSwinging()) {
        this.golfer.armsPivot.rotation.z = 0.65;
      } else {
        this.golfer.armsPivot.rotation.z = Math.sin(elapsed * 2.0) * 0.04;
      }
    } else if (this.golfer.isSwinging) {
      this.golfer.swingTimer += dt;
      const t = Math.min(1, this.golfer.swingTimer / 0.35);
      this.golfer.armsPivot.rotation.z = 0.65 - t * 2.0;
      if (t >= 1) {
        this.golfer.isSwinging = false;
      }
    } else {
      this.golfer.root.visible = false;
    }

    const snowPos = this.course.snowParticles.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < snowPos.count; i++) {
      let y = snowPos.getY(i) - dt * 2.8;
      if (y < 0) y = 45;
      snowPos.setY(i, y);
    }
    snowPos.needsUpdate = true;

    const targetPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();
    const ballPos = this.ballState.pos;

    if (this.phase === 'aiming') {
      const dirX = Math.sin(this.aimAngleRad);
      const dirZ = -Math.cos(this.aimAngleRad);
      const surface = getSurfaceAt(ballPos.x, ballPos.z);

      if (this.zoomToGreen) {
        const club = CLUBS[this.clubIndex];
        const targetMeters = club.maxYards * METERS_PER_YARD;
        const lx = ballPos.x + dirX * targetMeters;
        const lz = ballPos.z + dirZ * targetMeters;
        const ly = getHeightAt(lx, lz);
        targetPos.set(lx - dirX * 22, ly + 22, lz - dirZ * 22);
        targetLook.set(lx, ly + 0.5, lz);
      } else if (surface === 'green') {
        targetPos.set(ballPos.x - dirX * 5.2, ballPos.y + 2.4, ballPos.z - dirZ * 5.2);
        targetLook.set(ballPos.x + dirX * 6, ballPos.y + 0.1, ballPos.z + dirZ * 6);
      } else {
        targetPos.set(ballPos.x - dirX * 9.5, ballPos.y + 4.4, ballPos.z - dirZ * 9.5);
        targetLook.set(ballPos.x + dirX * 26, ballPos.y + 1.5, ballPos.z + dirZ * 26);
      }
    } else {
      const speed = Math.hypot(this.ballState.vel.x, this.ballState.vel.z);
      const vx = speed > 0.3 ? this.ballState.vel.x / speed : Math.sin(this.aimAngleRad);
      const vz = speed > 0.3 ? this.ballState.vel.z / speed : -Math.cos(this.aimAngleRad);

      targetPos.set(ballPos.x - vx * 10, Math.max(ballPos.y + 4.5, getHeightAt(ballPos.x, ballPos.z) + 3.5), ballPos.z - vz * 10);
      targetLook.set(ballPos.x + vx * 6, ballPos.y + 0.3, ballPos.z + vz * 6);
    }

    const lerpFactor = 1 - Math.exp(-6.5 * dt);
    this.camPos.lerp(targetPos, lerpFactor);
    this.camLook.lerp(targetLook, lerpFactor);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private animate = (): void => {
    requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    if (this.phase === 'aiming') {
      this.updateAimInput(dt);
      this.hud.updateSwingBar(dt);
      if (this.hud.isSwinging()) {
        this.updateAimVisuals();
      }
    } else if (this.phase === 'flight' || this.phase === 'rolling') {
      stepBallPhysics(this.ballState, dt, this.wind, this.course.treeColliders, (surf) => {
        sfx.playBounce(surf);
      });

      this.trailPoints.push(this.ballState.pos.clone());
      if (this.trailPoints.length > 180) {
        this.trailPoints.shift();
      }
      this.trailLine.geometry.setFromPoints(this.trailPoints);

      if (this.ballState.holed) {
        this.phase = 'holed';
        sfx.playHoleIn();
        this.hud.showBanner('NICE IN!');
        const shotDistYards = this.shotStartPos.distanceTo(this.ballState.pos) * YARDS_PER_METER;
        this.maxDriveYards = Math.max(this.maxDriveYards, shotDistYards);
        window.setTimeout(() => {
          this.hud.showHoleModal(this.strokeCount, this.pangyaHits, this.maxDriveYards);
        }, 900);
      } else if (this.ballState.hitHazard) {
        this.phase = 'penalty';
        sfx.playWaterSplash();
        this.hud.showBanner('WATER HAZARD +1');
        window.setTimeout(() => {
          this.strokeCount += 2;
          this.ballState = createInitialBallState(this.lastSafePos.x, this.lastSafePos.z);
          this.phase = 'aiming';
          this.prepareNextShot();
        }, 1200);
      } else if (!this.ballState.inFlight && !this.ballState.rolling) {
        const shotDistYards = this.shotStartPos.distanceTo(this.ballState.pos) * YARDS_PER_METER;
        this.maxDriveYards = Math.max(this.maxDriveYards, shotDistYards);
        this.strokeCount += 1;
        this.phase = 'aiming';
        this.prepareNextShot();
      } else {
        this.phase = this.ballState.inFlight ? 'flight' : 'rolling';
      }
    }

    this.ballMesh.position.copy(this.ballState.pos);
    this.updateCamera(dt, elapsed);
    this.renderer.render(this.scene, this.camera);
  };
}

new PangyaGame();
