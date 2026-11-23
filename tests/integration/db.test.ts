import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/platform/db/client";

const label = `p0-json-${crypto.randomUUID()}`;

afterAll(async () => {
  await prisma.systemCheck.deleteMany({ where: { label } });
  await prisma.$disconnect();
});

describe("SQLite + Prisma 7 Json field", () => {
  it("round-trips a nested JSON payload", async () => {
    const payload = {
      text: "密令",
      number: 42,
      nested: {
        flag: true,
        list: [1, 2, 3],
      },
    };

    const created = await prisma.systemCheck.create({
      data: { label, payload },
    });

    const found = await prisma.systemCheck.findUniqueOrThrow({
      where: { id: created.id },
    });

    expect(found.label).toBe(label);
    expect(found.payload).toEqual(payload);
    expect(found.createdAt).toBeInstanceOf(Date);
  });

  it("updates a Json field without corrupting the payload", async () => {
    const created = await prisma.systemCheck.create({
      data: { label, payload: { version: 1 } },
    });

    const updated = await prisma.systemCheck.update({
      where: { id: created.id },
      data: { payload: { version: 2, items: ["a", "b"] } },
    });

    expect(updated.payload).toEqual({ version: 2, items: ["a", "b"] });
  });
});
