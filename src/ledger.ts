import { db } from "./db";

export type PostingInput = {
	accountId: string;
	amount: number; // integer minor units, positive/negative
	currency: string;
};

export type CreateTransactionInput = {
	date: Date;
	description: string;
	postings: PostingInput[];
};

// Zero-sum validation is per currency, independently: no FX gain/loss
// computation is done here, so a transaction can't move money between
// currencies (e.g. a USD leg and a CAD leg won't balance each other out).
// For real FX transfers, record two separate same-currency-balanced
// transactions instead.
export async function createTransaction(input: CreateTransactionInput) {
	if (input.postings.length < 2) {
		throw new Error("A transaction must have at least 2 postings");
	}

	const sumsByCurrency = new Map<string, number>();
	for (const posting of input.postings) {
		sumsByCurrency.set(
			posting.currency,
			(sumsByCurrency.get(posting.currency) ?? 0) + posting.amount,
		);
	}
	for (const [currency, sum] of sumsByCurrency) {
		if (sum !== 0) {
			throw new Error(
				`Postings in currency ${currency} do not balance (sum: ${sum})`,
			);
		}
	}

	const accountIds = [...new Set(input.postings.map((p) => p.accountId))];
	const accounts = await db.account.findMany({
		where: { id: { in: accountIds } },
		select: { id: true },
	});
	if (accounts.length !== accountIds.length) {
		const foundIds = new Set(accounts.map((a) => a.id));
		const missing = accountIds.filter((id) => !foundIds.has(id));
		throw new Error(`Unknown account id(s): ${missing.join(", ")}`);
	}

	return db.transaction.create({
		data: {
			date: input.date,
			description: input.description,
			postings: {
				create: input.postings.map((posting) => ({
					accountId: posting.accountId,
					amount: posting.amount,
					currency: posting.currency,
				})),
			},
		},
		include: { postings: true },
	});
}
