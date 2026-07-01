import { afterEach, expect, test } from "vitest";
import { db } from "./db";
import { createTransaction } from "./ledger";

const TEST_PATH_PREFIX = "Test:Ledger:";

afterEach(async () => {
	await db.transaction.deleteMany();
	await db.account.deleteMany({
		where: { path: { startsWith: TEST_PATH_PREFIX } },
	});
});

async function createAccount(
	name: string,
	type: "ASSET" | "EXPENSE" | "INCOME",
) {
	return db.account.create({
		data: { path: `${TEST_PATH_PREFIX}${name}`, type, currency: "CAD" },
	});
}

test("creates a balanced two-posting transaction", async () => {
	const checking = await createAccount("Checking", "ASSET");
	const groceries = await createAccount("Groceries", "EXPENSE");

	const transaction = await createTransaction({
		date: new Date("2026-01-01"),
		description: "Grocery run",
		postings: [
			{ accountId: checking.id, amount: -1000, currency: "CAD" },
			{ accountId: groceries.id, amount: 1000, currency: "CAD" },
		],
	});

	expect(transaction.postings).toHaveLength(2);
	const sum = transaction.postings.reduce((acc, p) => acc + p.amount, 0);
	expect(sum).toBe(0);
});

test("creates a balanced multi-line transaction", async () => {
	const checking = await createAccount("Checking", "ASSET");
	const groceries = await createAccount("Groceries", "EXPENSE");
	const household = await createAccount("Household", "EXPENSE");

	const transaction = await createTransaction({
		date: new Date("2026-01-02"),
		description: "Split purchase",
		postings: [
			{ accountId: checking.id, amount: -1500, currency: "CAD" },
			{ accountId: groceries.id, amount: 1000, currency: "CAD" },
			{ accountId: household.id, amount: 500, currency: "CAD" },
		],
	});

	expect(transaction.postings).toHaveLength(3);
	const sum = transaction.postings.reduce((acc, p) => acc + p.amount, 0);
	expect(sum).toBe(0);
});

test("rejects a transaction with fewer than 2 postings", async () => {
	const checking = await createAccount("Checking", "ASSET");

	await expect(
		createTransaction({
			date: new Date("2026-01-03"),
			description: "Invalid",
			postings: [{ accountId: checking.id, amount: 0, currency: "CAD" }],
		}),
	).rejects.toThrow();
});

test("rejects an unbalanced transaction and persists nothing", async () => {
	const checking = await createAccount("Checking", "ASSET");
	const groceries = await createAccount("Groceries", "EXPENSE");

	await expect(
		createTransaction({
			date: new Date("2026-01-04"),
			description: "Unbalanced",
			postings: [
				{ accountId: checking.id, amount: -1000, currency: "CAD" },
				{ accountId: groceries.id, amount: 900, currency: "CAD" },
			],
		}),
	).rejects.toThrow();

	expect(await db.transaction.count()).toBe(0);
	expect(await db.posting.count()).toBe(0);
});

test("rejects a transaction referencing a nonexistent account id", async () => {
	const checking = await createAccount("Checking", "ASSET");

	await expect(
		createTransaction({
			date: new Date("2026-01-05"),
			description: "Missing account",
			postings: [
				{ accountId: checking.id, amount: -1000, currency: "CAD" },
				{ accountId: "nonexistent-id", amount: 1000, currency: "CAD" },
			],
		}),
	).rejects.toThrow();

	expect(await db.transaction.count()).toBe(0);
	expect(await db.posting.count()).toBe(0);
});

test("accepts a transaction with two independently-balancing currency groups", async () => {
	const checkingCad = await createAccount("CheckingCad", "ASSET");
	const groceriesCad = await createAccount("GroceriesCad", "EXPENSE");
	const checkingUsd = await createAccount("CheckingUsd", "ASSET");
	const groceriesUsd = await createAccount("GroceriesUsd", "EXPENSE");

	const transaction = await createTransaction({
		date: new Date("2026-01-06"),
		description: "Multi-currency",
		postings: [
			{ accountId: checkingCad.id, amount: -1000, currency: "CAD" },
			{ accountId: groceriesCad.id, amount: 1000, currency: "CAD" },
			{ accountId: checkingUsd.id, amount: -500, currency: "USD" },
			{ accountId: groceriesUsd.id, amount: 500, currency: "USD" },
		],
	});

	expect(transaction.postings).toHaveLength(4);
});

test("rejects a transaction where one currency group balances but another doesn't", async () => {
	const checkingCad = await createAccount("CheckingCad", "ASSET");
	const groceriesCad = await createAccount("GroceriesCad", "EXPENSE");
	const checkingUsd = await createAccount("CheckingUsd", "ASSET");
	const groceriesUsd = await createAccount("GroceriesUsd", "EXPENSE");

	await expect(
		createTransaction({
			date: new Date("2026-01-07"),
			description: "Broken multi-currency",
			postings: [
				{ accountId: checkingCad.id, amount: -1000, currency: "CAD" },
				{ accountId: groceriesCad.id, amount: 1000, currency: "CAD" },
				{ accountId: checkingUsd.id, amount: -500, currency: "USD" },
				{ accountId: groceriesUsd.id, amount: 400, currency: "USD" },
			],
		}),
	).rejects.toThrow();

	expect(await db.transaction.count()).toBe(0);
	expect(await db.posting.count()).toBe(0);
});
