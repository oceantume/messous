import { afterEach, expect, test } from "vitest";
import { db } from "./db";

afterEach(async () => {
	await db.account.deleteMany({ where: { path: "Assets:NBC:Checking" } });
});

test("creates and reads back an Account", async () => {
	const created = await db.account.create({
		data: {
			path: "Assets:NBC:Checking",
			type: "ASSET",
			currency: "CAD",
		},
	});

	const found = await db.account.findUniqueOrThrow({
		where: { id: created.id },
	});

	expect(found.path).toBe("Assets:NBC:Checking");
	expect(found.type).toBe("ASSET");
	expect(found.currency).toBe("CAD");
});
