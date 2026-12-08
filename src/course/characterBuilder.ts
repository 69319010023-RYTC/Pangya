import * as THREE from 'three';

export interface GolferRig {
  root: THREE.Group;
  armsPivot: THREE.Group;
  swingTimer: number;
  isSwinging: boolean;
}

export function createGolfer(): GolferRig {
  const root = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xfde6d8, roughness: 0.6 });
  const pinkHairMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.48 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 });
  const pinkTrimMat = new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.55 });
  const lightPinkMat = new THREE.MeshStandardMaterial({ color: 0xfbcfe8, roughness: 0.6 });

  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.048, 0.66, 10), skinMat);
    leg.position.set(side * 0.105, 0.35, 0);
    leg.castShadow = true;
    root.add(leg);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.21), pinkTrimMat);
    sole.position.set(side * 0.105, 0.02, 0.03);
    sole.castShadow = true;
    root.add(sole);

    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.045, 0.11), whiteMat);
    strap.position.set(side * 0.105, 0.055, 0.03);
    root.add(strap);
  }

  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.38, 16), whiteMat);
  skirt.position.set(0, 0.74, 0);
  skirt.castShadow = true;
  root.add(skirt);

  const skirtTrim = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.025, 8, 24), pinkTrimMat);
  skirtTrim.rotation.x = Math.PI / 2;
  skirtTrim.position.set(0, 0.57, 0);
  root.add(skirtTrim);

  const waist = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.025, 8, 18), lightPinkMat);
  waist.rotation.x = Math.PI / 2;
  waist.position.set(0, 0.91, 0);
  root.add(waist);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.15, 0.36, 12), whiteMat);
  torso.position.set(0, 1.08, 0);
  torso.castShadow = true;
  root.add(torso);

  const choker = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.02, 8, 14), pinkTrimMat);
  choker.rotation.x = Math.PI / 2;
  choker.position.set(0, 1.28, 0);
  root.add(choker);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.205, 18, 16), skinMat);
  head.position.set(0, 1.49, 0);
  head.castShadow = true;
  root.add(head);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), eyeMat);
    eye.scale.set(0.85, 1.25, 0.5);
    eye.position.set(side * 0.072, 1.48, 0.185);
    root.add(eye);
  }

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
    pinkHairMat
  );
  hairCap.position.set(0, 1.51, -0.02);
  hairCap.rotation.x = -0.18;
  root.add(hairCap);

  const backHair = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.62, 12), pinkHairMat);
  backHair.position.set(0, 1.28, -0.14);
  backHair.rotation.x = 0.16;
  backHair.castShadow = true;
  root.add(backHair);

  for (const side of [-1, 1]) {
    const sideTail = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.52, 10), pinkHairMat);
    sideTail.position.set(side * 0.22, 1.36, -0.04);
    sideTail.rotation.z = side * 0.32;
    sideTail.castShadow = true;
    root.add(sideTail);

    const bowA = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.04), whiteMat);
    bowA.position.set(side * 0.2, 1.58, 0.0);
    bowA.rotation.z = side * 0.4;
    root.add(bowA);

    const bowTail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.16, 0.03), whiteMat);
    bowTail.position.set(side * 0.23, 1.48, 0.01);
    bowTail.rotation.z = side * 0.2;
    root.add(bowTail);
  }

  const armsPivot = new THREE.Group();
  armsPivot.position.set(0, 1.22, 0.05);
  root.add(armsPivot);

  for (const side of [-1, 1]) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), whiteMat);
    puff.position.set(side * 0.16, -0.02, 0.04);
    armsPivot.add(puff);

    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.034, 0.36, 8), skinMat);
    arm.position.set(side * 0.14, -0.2, 0.15);
    arm.rotation.x = -0.65;
    arm.rotation.z = -side * 0.28;
    armsPivot.add(arm);
  }

  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.012, 1.05, 8),
    new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.4 })
  );
  shaft.position.set(0, -0.58, 0.38);
  shaft.rotation.x = -0.35;
  armsPivot.add(shaft);

  const clubHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.35, metalness: 0.2 })
  );
  clubHead.scale.set(1.2, 0.7, 1.4);
  clubHead.position.set(0, -1.04, 0.57);
  armsPivot.add(clubHead);

  return {
    root,
    armsPivot,
    swingTimer: 0,
    isSwinging: false
  };
}
