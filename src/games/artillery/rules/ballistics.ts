import type { ArtilleryPoint, ArtilleryTank } from "./types";
import {
  ARTILLERY_MAX_X,
  ARTILLERY_MAX_Y,
  ARTILLERY_TERRAIN_POINTS,
} from "./types";

export const ARTILLERY_GRAVITY = 0.18;
export const ARTILLERY_SPEED_FACTOR = 0.09;
export const ARTILLERY_TANK_RADIUS = 2.5;
export const ARTILLERY_PROJECTILE_MAX_STEPS = 239;

function terrainHeight(terrain: readonly number[], x: number): number {
  const index = Math.max(
    0,
    Math.min(ARTILLERY_TERRAIN_POINTS - 1, Math.round(x)),
  );
  return terrain[index]!;
}

function tankCenter(tank: Pick<ArtilleryTank, "x" | "y">): ArtilleryPoint {
  return { x: tank.x, y: tank.y - 3 };
}

function distance(left: ArtilleryPoint, right: ArtilleryPoint): number {
  return Math.hypot(left.x - right.x, left.y - right.y);
}

/**
 * 判断坦克脚下是否是局部低点（弹坑）。阈值 3 与弹坑深度 5–12 匹配，
 * 只影响爆炸伤害结算，不改变地形高度或弹道。
 */
export function isArtilleryInCrater(
  terrain: readonly number[],
  x: number,
): boolean {
  const center = terrainHeight(terrain, x);
  let neighborSum = 0;
  let count = 0;
  for (let offset = -4; offset <= 4; offset += 1) {
    if (offset === 0) continue;
    neighborSum += terrainHeight(terrain, x + offset);
    count += 1;
  }
  return center - neighborSum / count >= 3;
}

/**
 * 确定性弹道模拟：服务端结算与客户端落点预览共用同一套逻辑。
 * 只读地形与坦克位置，不修改任何状态。
 */
export function simulateArtilleryShot(
  terrain: readonly number[],
  tanks: readonly Pick<ArtilleryTank, "seat" | "x" | "y" | "hp">[],
  shooter: Pick<ArtilleryTank, "x" | "y">,
  angle: number,
  power: number,
): { path: ArtilleryPoint[]; explosion: ArtilleryPoint } {
  const radians = (angle * Math.PI) / 180;
  const speed = power * ARTILLERY_SPEED_FACTOR;
  let x = shooter.x;
  let y = shooter.y - 4;
  const velocityX = Math.cos(radians) * speed;
  let velocityY = -Math.sin(radians) * speed;
  const path: ArtilleryPoint[] = [{ x, y }];
  let explosion: ArtilleryPoint | null = null;

  for (let step = 0; step < ARTILLERY_PROJECTILE_MAX_STEPS; step += 1) {
    x += velocityX;
    y += velocityY;
    velocityY += ARTILLERY_GRAVITY;
    path.push({ x, y });

    // 允许炮弹飞出地图左右边界和顶部：高抛弹会落回来。
    // 只有落到底部或飞得过远才判出界爆炸。
    if (
      y > ARTILLERY_MAX_Y ||
      x < -ARTILLERY_MAX_X ||
      x > ARTILLERY_MAX_X * 2
    ) {
      explosion = { x, y };
      break;
    }

    const ground = terrainHeight(terrain, x);
    if (y >= ground) {
      explosion = { x, y: ground };
      break;
    }

    if (step > 2) {
      const hit = tanks.find(
        (candidate) =>
          candidate.hp > 0 &&
          distance({ x, y }, tankCenter(candidate)) <
            ARTILLERY_TANK_RADIUS,
      );
      if (hit) {
        explosion = { x, y };
        break;
      }
    }
  }

  return {
    path,
    explosion: explosion ?? path[path.length - 1]!,
  };
}
