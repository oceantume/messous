import { db } from "../db";

async function main() {
	const accounts = await db.account.findMany({ orderBy: { path: "asc" } });

	console.log("path".padEnd(30), "type".padEnd(10), "currency");
	console.log("-".repeat(50));
	for (const account of accounts) {
		console.log(
			account.path.padEnd(30),
			account.type.padEnd(10),
			account.currency,
		);
	}

	const transactions = await db.transaction.findMany({
		orderBy: { date: "asc" },
		include: { postings: { include: { account: true } } },
	});

	console.log();
	console.log("Transactions");
	console.log("-".repeat(50));
	for (const transaction of transactions) {
		console.log(
			`${transaction.date.toISOString().slice(0, 10)} ${transaction.description}`,
		);
		for (const posting of transaction.postings) {
			console.log(
				"  ",
				posting.account.path.padEnd(30),
				String(posting.amount).padStart(10),
				posting.currency,
			);
		}
	}
}

main().finally(() => db.$disconnect());
