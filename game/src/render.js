// Sky Courier 49 — all drawing: pseudo-3D chase view over terrain, the mail
// plane in frame, rings/runway ahead, and a dense lit instrument panel.
// Everything is Canvas 2D, drawn in code; no images.

import { VIEW, SECTORS, TOTAL_RINGS, RINGS_PER_SECTOR, VIEW_DIST, PROJ_K, PROJ_KX, FOCAL_Z, FLIGHT } from './config.js';
import { hash2, clamp, lerp } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';
export const SCREEN_LANDED = 'landed';
export const SCREEN_PAUSED = 'paused';

const CX = VIEW.width / 2;
const HORIZON_Y = VIEW.height * 0.44;

function project(world, x, y, z) {
  const d = z + FOCAL_Z;
  return {
    x: CX + (x - world.plane.x) * PROJ_KX / d,
    y: HORIZON_Y + (world.plane.y - y) * PROJ_K / d,
    s: PROJ_K / d,
  };
}

function groundY(world, z) {
  return HORIZON_Y + world.plane.y * PROJ_K / (z + FOCAL_Z);
}

function groundX(world, x, z) {
  return CX + (x - world.plane.x) * PROJ_KX / (z + FOCAL_Z);
}

function hexToRgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixColor(a, b, t) {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const m = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
  return `rgb(${m[0]},${m[1]},${m[2]})`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSky(ctx, world) {
  const sector = SECTORS[world.sector];
  const g = ctx.createLinearGradient(0, 0, 0, HORIZON_Y + 40);
  g.addColorStop(0, sector.skyTop);
  g.addColorStop(0.55, sector.skyMid);
  g.addColorStop(1, sector.skyBot);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.width, HORIZON_Y + 40);

  // Stars at night.
  if (sector.night) {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 70; i += 1) {
      const sx = hash2(i, 3, world.seed) * VIEW.width;
      const sy = hash2(i, 5, world.seed) * HORIZON_Y * 0.7;
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(world.time * 0.7 + i));
      ctx.globalAlpha = tw * 0.9;
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  // Sun / moon.
  const sunX = sector.sunX * VIEW.width;
  const sunY = sector.sunY * HORIZON_Y;
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 120);
  glow.addColorStop(0, sector.sunColor);
  glow.addColorStop(0.25, sector.sunColor + 'cc');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 130, sunY - 130, 260, 260);
  ctx.fillStyle = sector.sunColor;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sector.night ? 26 : 34, 0, Math.PI * 2);
  ctx.fill();
  if (sector.night) {
    ctx.fillStyle = 'rgba(180,190,220,0.5)';
    ctx.beginPath();
    ctx.arc(sunX - 10, sunY - 6, 22, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mountain silhouettes, two parallax layers: smooth rolling ridges.
  for (const layer of [0, 1]) {
    const far = layer === 0;
    const base = HORIZON_Y + 2;
    const amp = far ? 80 : 150;
    const shift = -world.plane.x * (far ? 26 : 60) - world.dist * (far ? 0.004 : 0.01);
    const stepX = 110;
    const peaks = [];
    for (let x = -stepX; x <= VIEW.width + stepX * 2; x += stepX) {
      const peak = hash2(Math.floor((x + shift) / stepX), far ? 11 : 23, world.seed);
      peaks.push({ x: x - (shift % stepX), h: 20 + peak * amp });
    }
    ctx.fillStyle = far ? sector.mountainFar : sector.mountain;
    ctx.beginPath();
    ctx.moveTo(peaks[0].x - stepX, base);
    ctx.lineTo(peaks[0].x, base - peaks[0].h);
    for (let i = 1; i < peaks.length; i += 1) {
      const prev = peaks[i - 1];
      const cur = peaks[i];
      const midX = (prev.x + cur.x) / 2;
      const midY = base - (prev.h + cur.h) / 2;
      ctx.quadraticCurveTo(prev.x, base - prev.h, midX, midY);
      ctx.quadraticCurveTo(cur.x, base - cur.h, cur.x, base - cur.h);
    }
    ctx.lineTo(peaks[peaks.length - 1].x + stepX, base);
    ctx.closePath();
    ctx.fill();
    // Snow caps on the near layer in the snow sector.
    if (!far && world.sector === 4) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (const pk of peaks) {
        ctx.beginPath();
        ctx.moveTo(pk.x - 16, base - pk.h + 30);
        ctx.lineTo(pk.x, base - pk.h);
        ctx.lineTo(pk.x + 16, base - pk.h + 30);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
}

function groundHalfWidth(world, z) {
  // How wide the ground must be at distance z to cover the whole screen,
  // allowing for the plane's lateral offset.
  return (CX + 80) * (z + FOCAL_Z) / PROJ_KX + Math.abs(world.plane.x) + 0.5;
}

function drawGround(ctx, world) {
  const sector = SECTORS[world.sector];
  const p = world.plane;
  // Perspective strips, far to near.
  let z = 8;
  const strips = [];
  while (z < VIEW_DIST) {
    const dz = Math.max(10, z * 0.07);
    strips.push([z, z + dz]);
    z += dz;
  }
  let nearestY = VIEW.height;
  let nearestColor = sector.groundA;
  for (let i = strips.length - 1; i >= 0; i -= 1) {
    const [z0, z1] = strips[i];
    const yTop = groundY(world, z1);
    const yBot = groundY(world, z0);
    if (yBot <= HORIZON_Y + 1) continue;
    const hw0 = groundHalfWidth(world, z0);
    const hw1 = groundHalfWidth(world, z1);
    const xL = groundX(world, -hw0, z0);
    const xR = groundX(world, hw0, z0);
    const absDist = world.dist + z0;
    const tile = world.tileAt(absDist);
    // Alternate strips stay close to the base colour so the ground reads as
    // one field, not hard bands.
    let color = sector.groundA;
    if (tile.slice % 2 === 0) color = mixColor(sector.groundA, sector.groundB, 0.35);
    if (tile.h < 0.12) color = sector.groundC;
    if (i === 0 || yBot > nearestY) { nearestY = yBot; nearestColor = color; }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(groundX(world, -hw1, z1), yTop);
    ctx.lineTo(groundX(world, hw1, z1), yTop);
    ctx.lineTo(xR, yBot);
    ctx.lineTo(xL, yBot);
    ctx.closePath();
    ctx.fill();

    // River band.
    if (tile.h >= 0.12 && tile.h < 0.3) {
      const rx = (tile.h2 - 0.5) * 3.4;
      ctx.fillStyle = world.sector === 2 ? '#c9a86a' : '#3f8fbf';
      ctx.beginPath();
      ctx.moveTo(groundX(world, rx - 0.28, z1), yTop);
      ctx.lineTo(groundX(world, rx + 0.28, z1), yTop);
      ctx.lineTo(groundX(world, rx + 0.28, z0), yBot);
      ctx.lineTo(groundX(world, rx - 0.28, z0), yBot);
      ctx.closePath();
      ctx.fill();
    }
    // Road band.
    if (tile.h >= 0.3 && tile.h < 0.42) {
      ctx.fillStyle = '#3a3a40';
      ctx.beginPath();
      ctx.moveTo(groundX(world, 0.55, z1), yTop);
      ctx.lineTo(groundX(world, 0.85, z1), yTop);
      ctx.lineTo(groundX(world, 0.85, z0), yBot);
      ctx.lineTo(groundX(world, 0.55, z0), yBot);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f2e06a';
      ctx.fillRect(groundX(world, 0.69, z0) - 1, yTop, 2, yBot - yTop);
    }
    // City blocks (city dusk / night freight).
    if ((world.sector === 3 || world.sector === 6) && tile.h2 < 0.4) {
      for (let b = 0; b < 3; b += 1) {
        const bx = -2.6 + b * 1.9 + tile.h * 0.8;
        const bw = 0.55;
        const bh = 0.1 + tile.h2 * 0.22;
        const top = project(world, bx, bh, z0);
        const botL = groundX(world, bx - bw / 2, z0);
        const botR = groundX(world, bx + bw / 2, z0);
        ctx.fillStyle = '#23232e';
        ctx.beginPath();
        ctx.moveTo(botL, yBot);
        ctx.lineTo(botR, yBot);
        ctx.lineTo(top.x + (botR - botL) / 2, top.y);
        ctx.lineTo(top.x - (botR - botL) / 2, top.y);
        ctx.closePath();
        ctx.fill();
        if (world.sector === 6) {
          ctx.fillStyle = '#ffd94a';
          for (let w = 0; w < 3; w += 1) {
            ctx.fillRect(lerp(botL, botR, 0.25 + w * 0.25) - 1, lerp(yBot, top.y, 0.5), 2, 2);
          }
        }
      }
    }
    // Runway strip at the start of the flight (absolute distance 0..900).
    if (absDist < 900 && absDist + (z1 - z0) > 0) {
      ctx.fillStyle = '#2e2e34';
      ctx.beginPath();
      ctx.moveTo(groundX(world, -0.17, z1), yTop);
      ctx.lineTo(groundX(world, 0.17, z1), yTop);
      ctx.lineTo(groundX(world, 0.17, z0), yBot);
      ctx.lineTo(groundX(world, -0.17, z0), yBot);
      ctx.closePath();
      ctx.fill();
      if (tile.slice % 2 === 0) {
        ctx.fillStyle = '#f5f5f5';
        ctx.fillRect(groundX(world, 0, z0) - 1.5, yTop, 3, yBot - yTop);
      }
      ctx.fillStyle = '#7dd8ff';
      ctx.fillRect(groundX(world, -0.17, z0) - 2, yTop, 2, yBot - yTop);
      ctx.fillRect(groundX(world, 0.17, z0), yTop, 2, yBot - yTop);
    }
  }

  // Fill below the nearest strip so the ground reaches the bottom edge.
  if (nearestY < VIEW.height) {
    ctx.fillStyle = nearestColor;
    ctx.fillRect(0, nearestY, VIEW.width, VIEW.height - nearestY);
  }

  // Sector gate arches at ring 7/14/21/28/35/42.
  for (let g = 1; g < 7; g += 1) {
    const gateDist = g * RINGS_PER_SECTOR * 350;
    const gz = gateDist - world.dist;
    if (gz < 40 || gz > 1100) continue;
    const left = project(world, -1.15, 0, gz);
    const right = project(world, 1.15, 0, gz);
    const topL = project(world, -1.15, 0.62, gz);
    const topR = project(world, 1.15, 0.62, gz);
    const s = left.s;
    ctx.strokeStyle = '#ffcf3f';
    ctx.lineWidth = Math.max(2, s * 0.02);
    ctx.beginPath();
    ctx.moveTo(left.x, left.y);
    ctx.lineTo(topL.x, topL.y);
    ctx.lineTo(topR.x, topR.y);
    ctx.lineTo(right.x, right.y);
    ctx.stroke();
    // Checkered banner across the top beam.
    const beamH = Math.max(3, s * 0.03);
    for (let i = 0; i < 8; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#111111' : '#ffffff';
      const bx = topL.x + ((topR.x - topL.x) / 8) * i;
      ctx.fillRect(bx, topL.y - beamH, (topR.x - topL.x) / 8 + 1, beamH);
    }
    ctx.fillStyle = '#ffcf3f';
    ctx.font = `bold ${Math.max(10, s * 0.09)}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(`SECTOR ${g + 1}`, CX, topL.y - beamH - 8);
  }
}

function drawClouds(ctx, world) {
  const sector = SECTORS[world.sector];
  for (const c of world.clouds) {
    if (c.z < 0 || c.z > VIEW_DIST) continue;
    const pt = project(world, c.x, c.y, c.z);
    if (pt.y < 70) continue; // keep clouds out of the HUD bar
    const r = Math.max(6, pt.s * 0.09 * c.s);
    ctx.fillStyle = sector.cloud;
    ctx.globalAlpha = clamp(0.35 + (1 - c.z / VIEW_DIST) * 0.55, 0, 0.95);
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, r * 1.8, r * 0.62, 0, 0, Math.PI * 2);
    ctx.ellipse(pt.x - r * 0.9, pt.y + r * 0.14, r * 1.1, r * 0.5, 0, 0, Math.PI * 2);
    ctx.ellipse(pt.x + r * 0.9, pt.y + r * 0.12, r * 1.15, r * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawRing(ctx, world, e) {
  const pt = project(world, e.x, e.y, e.z);
  const r = Math.max(3, e.r * pt.s);
  const gold = e.delivery;
  ctx.save();
  ctx.shadowColor = gold ? '#37e08a' : '#ffd94a';
  ctx.shadowBlur = 18;
  ctx.strokeStyle = gold ? '#37e08a' : '#ffd94a';
  ctx.lineWidth = Math.max(2, r * 0.16);
  ctx.beginPath();
  ctx.ellipse(pt.x, pt.y, r, r * 0.94, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = gold ? '#0d5c34' : '#b8860b';
  ctx.lineWidth = Math.max(1, r * 0.05);
  ctx.beginPath();
  ctx.ellipse(pt.x, pt.y, r * 0.82, r * 0.78, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Chevrons on the ring.
  ctx.fillStyle = gold ? '#d8ffe9' : '#fff3c4';
  ctx.font = `bold ${Math.max(9, r * 0.34)}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(gold ? 'DELIVER' : '◈', pt.x, pt.y - r * 1.28);
  ctx.restore();
}

function drawEntities(ctx, world) {
  const p = world.plane;
  const sorted = [...world.entities].sort((a, b) => b.z - a.z);
  for (const e of sorted) {
    if (e.z < -20 || e.z > VIEW_DIST) continue;
    const pt = project(world, e.x, e.y, e.z);
    if (pt.x < -80 || pt.x > VIEW.width + 80) continue;
    if (e.kind === 'ring') {
      drawRing(ctx, world, e);
      continue;
    }
    const s = pt.s;
    if (e.kind === 'coin') {
      const spin = Math.abs(Math.cos(world.time * 3 + e.z * 0.01));
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.scale(Math.max(0.25, spin), 1);
      ctx.fillStyle = '#ffd94a';
      ctx.strokeStyle = '#b8860b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(4, s * 0.07), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#b8860b';
      ctx.font = `bold ${Math.max(8, s * 0.08)}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★', 0, 1);
      ctx.restore();
    } else if (e.kind === 'canister') {
      const w = Math.max(8, s * 0.11);
      const h = w * 1.25;
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.fillStyle = '#e23b2e';
      roundRect(ctx, -w / 2, -h / 2, w, h, w * 0.2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.max(8, w * 0.5)}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('F', 0, 1);
      ctx.restore();
    } else if (e.kind === 'parcel') {
      const w = Math.max(9, s * 0.12);
      ctx.save();
      ctx.translate(pt.x, pt.y - w * 0.3);
      ctx.rotate(Math.sin(world.time * 2 + e.z) * 0.12);
      ctx.fillStyle = '#b07a3a';
      ctx.fillRect(-w / 2, -w / 2, w, w);
      ctx.strokeStyle = '#7a4d1c';
      ctx.lineWidth = 2;
      ctx.strokeRect(-w / 2, -w / 2, w, w);
      ctx.strokeStyle = '#e8c88a';
      ctx.beginPath();
      ctx.moveTo(-w / 2, 0);
      ctx.lineTo(w / 2, 0);
      ctx.moveTo(0, -w / 2);
      ctx.lineTo(0, w / 2);
      ctx.stroke();
      ctx.restore();
    } else if (e.kind === 'balloon') {
      const r = Math.max(8, s * 0.13);
      const bob = Math.sin(world.time * 1.4 + e.bob) * r * 0.12;
      ctx.save();
      ctx.translate(pt.x, pt.y + bob);
      ctx.fillStyle = '#e84a6f';
      ctx.beginPath();
      ctx.ellipse(0, 0, r, r * 1.15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f7b731';
      ctx.beginPath();
      ctx.ellipse(-r * 0.45, -r * 0.2, r * 0.3, r * 0.7, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5a3a22';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, r * 0.9);
      ctx.lineTo(0, r * 1.5);
      ctx.moveTo(r * 0.5, r * 0.9);
      ctx.lineTo(0, r * 1.5);
      ctx.stroke();
      ctx.fillStyle = '#8a5a2a';
      ctx.fillRect(-r * 0.28, r * 1.45, r * 0.56, r * 0.4);
      ctx.restore();
    } else if (e.kind === 'bird') {
      const r = Math.max(5, s * 0.06);
      const flap = Math.sin(world.time * 9 + e.z) * r * 0.5;
      ctx.strokeStyle = '#22222a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pt.x - r, pt.y - flap);
      ctx.quadraticCurveTo(pt.x - r * 0.4, pt.y + r * 0.3, pt.x, pt.y);
      ctx.quadraticCurveTo(pt.x + r * 0.4, pt.y + r * 0.3, pt.x + r, pt.y - flap);
      ctx.stroke();
    } else if (e.kind === 'storm') {
      const r = Math.max(20, s * 0.34);
      ctx.fillStyle = 'rgba(40,44,66,0.85)';
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, r * 1.6, r * 0.7, 0, 0, Math.PI * 2);
      ctx.ellipse(pt.x - r * 0.8, pt.y + r * 0.2, r, r * 0.55, 0, 0, Math.PI * 2);
      ctx.ellipse(pt.x + r * 0.8, pt.y + r * 0.2, r * 1.05, r * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      if (Math.floor(world.time * 2 + e.z) % 5 === 0) {
        ctx.strokeStyle = '#ffe95e';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y + r * 0.5);
        ctx.lineTo(pt.x - 4, pt.y + r * 1.1);
        ctx.lineTo(pt.x + 3, pt.y + r * 1.1);
        ctx.lineTo(pt.x - 2, pt.y + r * 1.7);
        ctx.stroke();
      }
    }
  }

  // Guide line from the plane to the next ring.
  const next = world.nextRing();
  if (next && next.z > 0 && next.z < 1400) {
    const pt = project(world, next.x, next.y, next.z);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.setLineDash([6, 8]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(CX, VIEW.height * 0.58);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ctx.restore();
  }

  // Particles (screen space).
  for (const pt of world.particles) {
    const a = 1 - pt.life / pt.ttl;
    ctx.globalAlpha = a;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x * VIEW.width, pt.y * VIEW.height, pt.size * a + 1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPlane(ctx, world, scale = 1) {
  const p = world.plane;
  // Shadow on the ground below the plane.
  const shadow = project(world, p.x, 0, 60);
  const shScale = clamp(1 - p.y * 0.85, 0.15, 1);
  ctx.fillStyle = `rgba(0,0,0,${0.3 * shScale})`;
  ctx.beginPath();
  ctx.ellipse(shadow.x, shadow.y + 6, 46 * shScale, 9 * shScale, 0, 0, Math.PI * 2);
  ctx.fill();

  const px = CX;
  const py = VIEW.height * 0.60 + Math.sin(world.time * 2.2) * 2;
  const bank = p.bank;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(bank * 0.45);
  ctx.scale(scale, scale);
  const S = 1 + p.throttle * 0.06;

  // Contrails when banking hard.
  if (Math.abs(bank) > 0.45) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-78 * S, 8);
    ctx.lineTo(-118 * S, 26);
    ctx.moveTo(78 * S, 8);
    ctx.lineTo(118 * S, 26);
    ctx.stroke();
  }
  // Wings (tapered, slight dihedral).
  ctx.fillStyle = '#f2ede2';
  ctx.beginPath();
  ctx.moveTo(-14, -6);
  ctx.lineTo(-88 * S, 14);
  ctx.lineTo(-82 * S, 22);
  ctx.lineTo(-10, 12);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(14, -6);
  ctx.lineTo(88 * S, 14);
  ctx.lineTo(82 * S, 22);
  ctx.lineTo(10, 12);
  ctx.closePath();
  ctx.fill();
  // Red cheatline on the wings.
  ctx.fillStyle = '#d23b2e';
  ctx.fillRect(-88 * S, 12, 74 * S, 4);
  ctx.fillRect(14, 12, 74 * S, 4);
  // Fuselage: tail (near camera, wide) tapering to the nose (far, narrow).
  const bodyGrad = ctx.createLinearGradient(0, 44, 0, -58);
  bodyGrad.addColorStop(0, '#e8ddc4');
  bodyGrad.addColorStop(1, '#f7f1e2');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-21, 44);
  ctx.quadraticCurveTo(-24, 0, -11, -52);
  ctx.quadraticCurveTo(0, -60, 11, -52);
  ctx.quadraticCurveTo(24, 0, 21, 44);
  ctx.quadraticCurveTo(0, 52, -21, 44);
  ctx.fill();
  // Nose windscreen glint.
  ctx.fillStyle = '#7ec8e8';
  ctx.beginPath();
  ctx.ellipse(0, -44, 8, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Prop blur disc ahead of the nose.
  ctx.strokeStyle = 'rgba(200,210,220,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, -56, 16, 5, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Tail fin + stabilizers (nearest the camera).
  ctx.fillStyle = '#d23b2e';
  ctx.beginPath();
  ctx.moveTo(-4, 40);
  ctx.lineTo(0, 66);
  ctx.lineTo(4, 40);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f2ede2';
  ctx.beginPath();
  ctx.moveTo(-30, 36);
  ctx.lineTo(30, 36);
  ctx.lineTo(22, 44);
  ctx.lineTo(-22, 44);
  ctx.closePath();
  ctx.fill();
  // Tail number 49.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('49', 0, 34);
  // Nav lights: red left, green right, white strobe on the tail.
  ctx.fillStyle = '#ff2a2a';
  ctx.beginPath();
  ctx.arc(-88 * S, 16, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2aff5a';
  ctx.beginPath();
  ctx.arc(88 * S, 16, 4, 0, Math.PI * 2);
  ctx.fill();
  if (Math.floor(world.time * 2) % 2 === 0) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 64, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Engine glow at high throttle.
  if (p.throttle > 0.7) {
    ctx.fillStyle = `rgba(255,${Math.floor(140 + p.throttle * 80)},40,0.75)`;
    ctx.beginPath();
    ctx.ellipse(0, 48, 7, 4 + p.throttle * 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Damage smoke.
  if (world.hull < 45) {
    ctx.fillStyle = 'rgba(60,60,60,0.5)';
    const sx = Math.sin(world.time * 7) * 6;
    ctx.beginPath();
    ctx.arc(-14 + sx, 52, 9, 0, Math.PI * 2);
    ctx.arc(-8 + sx, 60, 12, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function bar(ctx, x, y, w, h, frac, color, bg = 'rgba(0,0,0,0.55)') {
  ctx.fillStyle = bg;
  roundRect(ctx, x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = color;
  const fw = Math.max(0, Math.min(1, frac)) * (w - 4);
  if (fw > 0) {
    roundRect(ctx, x + 2, y + 2, fw, h - 4, 3);
    ctx.fill();
  }
}

function drawHUD(ctx, world, best) {
  const p = world.plane;
  const sector = SECTORS[world.sector];
  // Top bar.
  ctx.fillStyle = 'rgba(8,12,24,0.62)';
  ctx.fillRect(0, 0, VIEW.width, 64);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.fillText(`SCORE ${String(Math.floor(world.score)).padStart(6, '0')}`, 18, 30);
  ctx.font = '15px Arial, sans-serif';
  ctx.fillStyle = '#9fb4d8';
  ctx.fillText(`BEST ${best}`, 18, 52);
  if (world.combo > 1) {
    ctx.fillStyle = '#ffb020';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.fillText(`COMBO ×${world.combo}`, 250, 30);
  }
  // Sector progress, centre.
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px Arial, sans-serif';
  ctx.fillText(`SECTOR ${world.sector + 1}/7 — ${sector.name}`, CX, 26);
  const barX = CX - 190;
  bar(ctx, barX, 36, 380, 12, world.ringsPassed / TOTAL_RINGS, '#37b6ff');
  ctx.fillStyle = '#ffd94a';
  for (let i = 1; i < 7; i += 1) {
    ctx.fillRect(barX + (380 / 7) * i - 1, 36, 2, 12);
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '13px Arial, sans-serif';
  ctx.fillText(`RINGS ${world.ringsPassed}/${TOTAL_RINGS}  ·  CARGO ${world.cargo}/3  ·  DELIVERED ${world.delivered}`, CX, 60);
  // Right: time, lives, wind.
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px Arial, sans-serif';
  const mm = String(Math.floor(world.time / 60)).padStart(2, '0');
  const ss = String(Math.floor(world.time % 60)).padStart(2, '0');
  ctx.fillText(`${mm}:${ss}`, VIEW.width - 18, 30);
  ctx.font = '14px Arial, sans-serif';
  ctx.fillStyle = '#9fb4d8';
  const windArrow = world.wind > 0.05 ? '→' : world.wind < -0.05 ? '←' : '·';
  ctx.fillText(`WIND ${windArrow} ${Math.abs(world.wind * 40).toFixed(0)} kt`, VIEW.width - 18, 52);
  ctx.fillStyle = '#ff5a4a';
  ctx.font = 'bold 15px Arial, sans-serif';
  let livesText = '';
  for (let i = 0; i < world.lives; i += 1) livesText += '✈ ';
  ctx.fillText(livesText, VIEW.width - 130, 30);

  // Bottom instrument panel.
  const py = VIEW.height - 108;
  ctx.fillStyle = 'rgba(8,12,24,0.72)';
  roundRect(ctx, 12, py, VIEW.width - 24, 96, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,180,255,0.35)';
  ctx.lineWidth = 1;
  roundRect(ctx, 12, py, VIEW.width - 24, 96, 10);
  ctx.stroke();

  const col = (x, label, value, unit) => {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7dd8ff';
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillText(value, x, py + 40);
    ctx.fillStyle = '#9fb4d8';
    ctx.font = '12px Arial, sans-serif';
    ctx.fillText(`${label} ${unit}`, x, py + 60);
  };
  col(90, 'AIRSPEED', `${Math.round(p.speed * 1.94)}`, 'kt');
  col(230, 'ALTITUDE', `${Math.round(p.altM * 3.28)}`, 'ft');
  const vsi = Math.max(-6000, Math.min(6000, Math.round(p.vspeedSmooth * 196)));
  col(370, 'VERT SPEED', `${vsi >= 0 ? '+' : ''}${vsi}`, 'fpm');
  // Heading compass tape.
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7dd8ff';
  ctx.font = 'bold 26px Arial, sans-serif';
  const hdg = Math.round(p.heading);
  ctx.fillText(`${String(hdg).padStart(3, '0')}°`, 500, py + 40);
  ctx.fillStyle = '#9fb4d8';
  ctx.font = '12px Arial, sans-serif';
  ctx.fillText('HEADING', 500, py + 60);
  const dirs = [[0, 'N'], [45, 'NE'], [90, 'E'], [135, 'SE'], [180, 'S'], [225, 'SW'], [270, 'W'], [315, 'NW']];
  ctx.save();
  ctx.beginPath();
  ctx.rect(440, py + 66, 120, 18);
  ctx.clip();
  for (const [deg, label] of dirs) {
    let off = ((deg - p.heading + 540) % 360) - 180;
    const x = 500 + off * 0.9;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px Arial, sans-serif';
    ctx.fillText(label, x, py + 80);
  }
  ctx.restore();
  // Throttle.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9fb4d8';
  ctx.font = '12px Arial, sans-serif';
  ctx.fillText('THR', 590, py + 26);
  bar(ctx, 590, py + 32, 120, 12, p.throttle, '#ffb020');
  ctx.fillText('FUEL', 590, py + 62);
  const fuelColor = world.fuel < 25 ? (Math.floor(world.time * 4) % 2 ? '#ff2a2a' : '#ffb020') : '#37e08a';
  bar(ctx, 590, py + 68, 120, 12, world.fuel / 100, fuelColor);
  if (world.fuel < 25) {
    ctx.fillStyle = '#ff2a2a';
    ctx.font = 'bold 12px Arial, sans-serif';
    ctx.fillText('LOW FUEL', 716, py + 78);
  }
  // Hull.
  ctx.fillText('HULL', 740, py + 26);
  const hullColor = world.hull < 30 ? '#ff2a2a' : world.hull < 60 ? '#ffb020' : '#37e08a';
  bar(ctx, 740, py + 32, 120, 12, world.hull / 100, hullColor);
  ctx.fillText('CARGO', 740, py + 62);
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = i < world.cargo ? '#ffb020' : 'rgba(255,255,255,0.18)';
    ctx.fillRect(740 + i * 26, py + 68, 20, 14);
    ctx.fillStyle = i < world.cargo ? '#3a2400' : 'rgba(255,255,255,0.4)';
    ctx.font = 'bold 10px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('▣', 750 + i * 26, py + 79);
  }
  // Coins + near-miss tally.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd94a';
  ctx.font = 'bold 15px Arial, sans-serif';
  ctx.fillText(`★ ${world.coins}   ✈ ${world.nearMisses} close`, 900, py + 40);
  ctx.fillStyle = '#9fb4d8';
  ctx.font = '12px Arial, sans-serif';
  ctx.fillText('↑↓ pitch · ←→ bank · Shift/Ctrl throttle', 900, py + 62);
  ctx.fillText('P pause · R restart · M mute', 900, py + 80);

  // Speed lines at high speed.
  if (p.speed > 140) {
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 8; i += 1) {
      const y = hash2(i, Math.floor(world.time * 8), 5) * VIEW.height;
      const len = 40 + (p.speed - 140) * 1.4;
      const x = i % 2 === 0 ? 20 : VIEW.width - 20 - len;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len * (i % 2 === 0 ? 1 : -1), y);
      ctx.stroke();
    }
  }

  // Messages.
  world.messages.forEach((m, i) => {
    const a = m.t < 0.2 ? m.t / 0.2 : m.t > m.ttl - 0.4 ? (m.ttl - m.t) / 0.4 : 1;
    ctx.globalAlpha = clamp(a, 0, 1);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 8;
    ctx.fillText(m.text, CX, 150 + i * 46);
    if (m.sub) {
      ctx.font = '16px Arial, sans-serif';
      ctx.fillStyle = '#cfe4ff';
      ctx.fillText(m.sub, CX, 174 + i * 46);
    }
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  });

  // Storm overlay.
  if (world.inStorm) {
    ctx.fillStyle = 'rgba(20,30,60,0.25)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.strokeStyle = 'rgba(180,200,255,0.5)';
    for (let i = 0; i < 24; i += 1) {
      const rx = hash2(i, Math.floor(world.time * 6), 9) * VIEW.width;
      const ry = (hash2(i, 2, 9) * VIEW.height + world.time * 500) % VIEW.height;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 6, ry + 22);
      ctx.stroke();
    }
  }

  // Low-hull vignette.
  if (world.hull < 30 && !world.over) {
    const pulse = 0.12 + 0.08 * Math.sin(world.time * 6);
    ctx.strokeStyle = `rgba(255,42,42,${pulse + 0.25})`;
    ctx.lineWidth = 14;
    ctx.strokeRect(0, 0, VIEW.width, VIEW.height);
  }
  // Invulnerability blink.
  if (world.invulnerable > 0 && Math.floor(world.time * 6) % 2 === 0) {
    ctx.fillStyle = 'rgba(125,216,255,0.12)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  }
}

function drawTitle(ctx, world, best) {
  ctx.fillStyle = 'rgba(6,10,22,0.45)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd94a';
  ctx.font = 'bold 58px Arial, sans-serif';
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 16;
  ctx.fillText('SKY COURIER 49', CX, 150);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.fillText('49 rings · 7 skies · one mail plane', CX, 192);
  ctx.font = '17px Arial, sans-serif';
  ctx.fillStyle = '#cfe4ff';
  ctx.fillText('Fly the rings, pick up parcels, deliver them on the green ring.', CX, 226);
  ctx.fillText('Mind your fuel — canisters refuel, sectors refuel +20.', CX, 252);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px Arial, sans-serif';
  ctx.fillText('↑ ↓ climb / descend      ← → bank      Shift / Ctrl throttle', CX, 296);
  ctx.fillText('Mouse steers too · P pause · R restart · M mute', CX, 326);
  ctx.fillStyle = '#ffd94a';
  ctx.font = 'bold 26px Arial, sans-serif';
  const blink = Math.floor(world.time * 1.6) % 2 === 0;
  if (blink) ctx.fillText('— PRESS ENTER OR CLICK TO FLY —', CX, 640);
  if (best > 0) {
    ctx.fillStyle = '#9fb4d8';
    ctx.font = '16px Arial, sans-serif';
    ctx.fillText(`BEST SCORE ${best}`, CX, 676);
  }
}

function drawStats(ctx, world, best, title, titleColor) {
  ctx.fillStyle = 'rgba(6,10,22,0.72)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = titleColor;
  ctx.font = 'bold 52px Arial, sans-serif';
  ctx.fillText(title, CX, 190);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px Arial, sans-serif';
  ctx.fillText(`FINAL SCORE  ${Math.floor(world.score)}`, CX, 250);
  if (world.score >= best && world.score > 0) {
    ctx.fillStyle = '#ffd94a';
    ctx.font = 'bold 18px Arial, sans-serif';
    ctx.fillText('★ NEW BEST ★', CX, 282);
  }
  const rows = [
    [`Rings flown`, `${world.ringsPassed} / ${TOTAL_RINGS}`],
    [`Best combo`, `×${world.bestCombo}`],
    [`Coins`, `${world.coins}`],
    [`Parcels delivered`, `${world.delivered}`],
    [`Close calls`, `${world.nearMisses}`],
    [`Flight time`, `${String(Math.floor(world.time / 60)).padStart(2, '0')}:${String(Math.floor(world.time % 60)).padStart(2, '0')}`],
  ];
  ctx.font = '19px Arial, sans-serif';
  rows.forEach(([label, value], i) => {
    const y = 330 + i * 34;
    ctx.fillStyle = '#9fb4d8';
    ctx.textAlign = 'right';
    ctx.fillText(label, CX - 20, y);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.fillText(value, CX + 20, y);
  });
  ctx.fillStyle = '#ffd94a';
  ctx.font = 'bold 22px Arial, sans-serif';
  ctx.textAlign = 'center';
  const blink = Math.floor(world.time * 1.6) % 2 === 0;
  if (blink) ctx.fillText('— PRESS R TO FLY AGAIN —', CX, 580);
}

/** Draw the whole frame for `screen`. */
export function render(ctx, world, screen, best) {
  ctx.save();
  if (world.shake > 0) {
    const m = world.shake * 7;
    ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
  }
  drawSky(ctx, world);
  drawGround(ctx, world);
  drawClouds(ctx, world);
  drawEntities(ctx, world);
  if (screen !== SCREEN_TITLE) drawPlane(ctx, world);
  if (screen === SCREEN_TITLE) {
    // Parked on the runway for the title shot.
    drawPlaneAt(ctx, world);
    drawTitle(ctx, world, best);
  } else if (screen === SCREEN_PLAY) {
    drawHUD(ctx, world, best);
  } else if (screen === SCREEN_PAUSED) {
    drawHUD(ctx, world, best);
    ctx.fillStyle = 'rgba(6,10,22,0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', CX, 330);
    ctx.font = '18px Arial, sans-serif';
    ctx.fillText('P to resume · R to restart', CX, 372);
  } else if (screen === SCREEN_OVER) {
    drawHUD(ctx, world, best);
    drawStats(ctx, world, best, 'PLANE DOWN', '#ff5a4a');
  } else if (screen === SCREEN_LANDED) {
    drawHUD(ctx, world, best);
    drawStats(ctx, world, best, 'ALL 49 RINGS — MAIL DELIVERED!', '#37e08a');
  }
  ctx.restore();
}

// The title screen parks the plane on the runway: same sprite, bigger.
function drawPlaneAt(ctx, world) {
  const savedPlane = world.plane;
  world.plane = { ...savedPlane, bank: 0, throttle: 0.25, y: 0.02, x: 0 };
  drawPlane(ctx, world, 1.45);
  world.plane = savedPlane;
}
