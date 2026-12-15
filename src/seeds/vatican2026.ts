import { Db, ObjectId } from "mongodb";
import type { Coin, Country, Year } from "../../types";
import type { IssueDoc } from "../db";

const entries = [
  {
    key: "vatican-2026-leo-xiv",
    coinId: new ObjectId("202600000000000000000001"),
    issueId: new ObjectId("202600000000000000000101"),
    code: "VAT2026LEO",
    name: "Magisterium of Pope Leo XIV",
    match: /magisterium|leo\s*xiv/i,
  },
  {
    key: "vatican-2026-st-peters",
    coinId: new ObjectId("202600000000000000000002"),
    issueId: new ObjectId("202600000000000000000102"),
    code: "VAT2026PETER",
    name: "400th Anniversary of the Consecration of St. Peter's Basilica",
    match: /basilic|bazilik|peter|petr/i,
  },
];

export async function seedVatican2026(database: Db) {
  const countries = database.collection<Omit<Country, "_id" | "index">>("Countries");
  const years = database.collection<Omit<Year, "_id" | "index">>("Years");
  const coins = database.collection<Omit<Coin, "_id"> & { catalogueKey?: string }>("Coins");
  const issues = database.collection<IssueDoc & { vatican2026Initialized?: boolean }>("Issues");
  const images = new Map<string, string>();

  const country = await countries.findOne({ TLA: "VAT" }) ??
    await countries.findOneAndUpdate(
      { _id: new ObjectId("000000000000000000000336") },
      { $setOnInsert: { name: "Vatican", TLA: "VAT", coinIds: [] } },
      { upsert: true, returnDocument: "after" }
    );
  const year = await years.findOne({ name: "2026" }) ??
    await years.findOneAndUpdate(
      { _id: new ObjectId("000000000000000000002026") },
      { $setOnInsert: { name: "2026", coinIds: [] } },
      { upsert: true, returnDocument: "after" }
    );
  if (!country || !year) throw new Error("Could not prepare Vatican 2026 catalogue.");

  for (const entry of entries) {
    const src = `images/coins/${entry.key}.jpg`;
    const coin = await coins.findOne({
      countryId: country._id,
      yearId: year._id,
      $or: [{ catalogueKey: entry.key }, { name: entry.match }],
    }) ?? await coins.findOneAndUpdate(
      { _id: entry.coinId },
      { $setOnInsert: {
        code: entry.code, name: entry.name, src,
        countryId: country._id, yearId: year._id, issueIds: [],
        catalogueKey: entry.key,
      } },
      { upsert: true, returnDocument: "after" }
    );
    if (!coin) throw new Error(`Could not prepare ${entry.name}.`);

    const existing = await issues.findOne({
      _id: { $in: coin.issueIds },
      $or: [{ vatican2026Initialized: true }, { name: /^coincard$/i }],
    });
    const issueId = existing?._id ?? entry.issueId;
    await issues.updateOne(
      { _id: issueId },
      { $setOnInsert: { name: "Coincard", price: 100, amount: 0, pending: 0 } },
      { upsert: true }
    );
    // Apply the requested initial values once, including to a pre-existing Coincard.
    await issues.updateOne(
      { _id: issueId, vatican2026Initialized: { $ne: true } },
      { $set: { name: "Coincard", price: 100, amount: 0, vatican2026Initialized: true } }
    );
    await coins.updateOne(
      { _id: coin._id },
      { $set: { catalogueKey: entry.key }, $addToSet: { issueIds: issueId } }
    );
    await countries.updateOne({ _id: country._id }, { $addToSet: { coinIds: coin._id } });
    await years.updateOne({ _id: year._id }, { $addToSet: { coinIds: coin._id } });
    images.set(coin._id.toString(), src);
  }
  return images;
}
