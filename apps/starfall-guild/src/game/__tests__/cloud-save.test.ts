import { afterEach, describe, expect, it } from "vitest";
import { createNewSave } from "../economy";
import {
  cloudSaveChecksum,
  cloudSaveVersion,
  isCompatibleSave,
  isSyncKey,
  verifyCloudChecksum,
} from "../cloud-save";
import { backupSave, isSaveState } from "../save";

const localStorageDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "localStorage",
);

function installLocalStorage(value: unknown) {
  Object.defineProperty(globalThis, "localStorage", {
    value,
    configurable: true,
  });
}

afterEach(() => {
  if (localStorageDescriptor) {
    Object.defineProperty(globalThis, "localStorage", localStorageDescriptor);
  } else {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

describe("cloud save compatibility", () => {
  it("accepts the current save shape and rejects other versions", () => {
    const save = createNewSave();
    expect(isSaveState(save)).toBe(true);
    expect(isCompatibleSave(save)).toBe(true);
    expect(cloudSaveVersion(save)).toBe(2);
    expect(isCompatibleSave({ ...save, version: 3 })).toBe(false);
    expect(isCompatibleSave({ version: 2 })).toBe(false);
    expect(cloudSaveVersion(null)).toBeNull();
  });

  it("computes and verifies a sha-256 checksum", async () => {
    const save = createNewSave();
    const checksum = await cloudSaveChecksum(save);
    expect(checksum).toMatch(/^[a-f0-9]{64}$/);
    expect(await verifyCloudChecksum(save, checksum)).toBe(true);
    expect(await verifyCloudChecksum(save, "0".repeat(64))).toBe(false);
    expect(await verifyCloudChecksum(save, null)).toBe(false);
  });

  it("accepts only 43-character base64url sync keys", () => {
    expect(isSyncKey("a".repeat(43))).toBe(true);
    expect(isSyncKey("a".repeat(42))).toBe(false);
    expect(isSyncKey("a".repeat(44))).toBe(false);
    expect(isSyncKey("a".repeat(42) + "!")).toBe(false);
  });
});

describe("local backup fail-closed", () => {
  it("returns false when localStorage rejects the backup", () => {
    installLocalStorage({
      getItem: () => null,
      setItem: () => {
        throw new Error("quota exceeded");
      },
      removeItem: () => undefined,
    });
    expect(backupSave(createNewSave(), "cloud")).toBe(false);
  });

  it("returns true only after reading the backup back", () => {
    const data = new Map<string, string>();
    installLocalStorage({
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, String(value));
      },
      removeItem: (key: string) => {
        data.delete(key);
      },
    });
    const save = createNewSave();
    expect(backupSave(save, "cloud")).toBe(true);
    expect(backupSave(save, "cloud")).toBe(true);
  });
});
