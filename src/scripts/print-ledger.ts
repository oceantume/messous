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
}

main().finally(() => db.$disconnect());
