import express from "express";
import { ObjectId } from "mongodb";
import { data } from "../../app";
import { asyncHandler } from "../../asyncHandler";
import { collections } from "../../db";
import { getSalesTimePeriods } from "../../salesTimePeriods";

export const router = express.Router();

router.post("/", asyncHandler(async (req, res) => {
  const { id, issueId, quantity, unitPriceCents: expectedPriceCents } = req.body ?? {};
  if (
    typeof id !== "string" || !/^[a-f0-9]{24}$/.test(id) ||
    typeof issueId !== "string" || !ObjectId.isValid(issueId) ||
    !Number.isSafeInteger(quantity) || quantity <= 0 ||
    (expectedPriceCents !== undefined && (!Number.isSafeInteger(expectedPriceCents) || expectedPriceCents < 0))
  ) {
    return res.status(400).json({ error: true, message: "Neispravni podaci povrata." });
  }
  const cached = data.issueMap.get(issueId);
  if (!cached || !data.coinMap.has(cached.coinId)) {
    return res.status(404).json({ error: true, message: "Issue nije pronađen." });
  }

  try {
    const date = new Date();
    const issues = collections.issues();
    const current = await issues.findOne({ _id: new ObjectId(issueId) });
    if (!current) {
      return res.status(404).json({ error: true, message: "Issue nije pronađen." });
    }
    const previous = current.returns?.find((entry) => entry.id === id);
    const unitPriceCents = Math.round(Number(current.price) * 100);
    const totalCents = unitPriceCents * quantity;
    if (!previous && (!Number.isSafeInteger(unitPriceCents) || unitPriceCents < 0 || !Number.isSafeInteger(totalCents))) {
      return res.status(400).json({ error: true, message: "Neispravna cijena ili vrijednost povrata." });
    }

    let updated = current;
    if (!previous && (expectedPriceCents === undefined || expectedPriceCents === unitPriceCents)) {
      // Price, returned stock and its value are committed together for this issue.
      const saved = await issues.findOneAndUpdate(
        {
          _id: current._id,
          price: current.price,
          "returns.id": { $ne: id },
          amount: { $lte: Number.MAX_SAFE_INTEGER - quantity },
        },
        {
          $inc: { amount: quantity },
          $push: { returns: { id, quantity, date, timePeriods: getSalesTimePeriods(date), unitPriceCents, totalCents } },
        },
        { returnDocument: "after" }
      ) ?? await issues.findOne({ _id: current._id });
      if (!saved) {
        return res.status(404).json({ error: true, message: "Issue nije pronađen." });
      }
      updated = saved;
    }
    const recorded = updated.returns?.find((entry) => entry.id === id);
    if (!recorded || recorded.quantity !== quantity) {
      if (!recorded && (
        updated.price !== current.price ||
        (expectedPriceCents !== undefined && expectedPriceCents !== Math.round(Number(updated.price) * 100))
      )) {
        cached.price = String(updated.price);
        return res.status(409).json({
          error: true, code: "PRICE_CHANGED",
          message: "Cijena issuea se promijenila. Provjeri ažuriranu vrijednost i ponovno potvrdi povrat.",
        });
      }
      return res.status(409).json({
        error: true,
        message: "Povrat nije moguće spremiti. Provjeri količinu i stanje zalihe.",
      });
    }

    cached.amount = String(updated.amount);
    cached.price = String(updated.price);
    return res.json({
      error: false, amount: updated.amount,
      unitPriceCents: recorded.unitPriceCents, totalCents: recorded.totalCents,
    });
  } catch (error) {
    console.error("Could not record return.", error);
    return res.status(500).json({
      error: true,
      message: "Povrat nije potvrđen. Ponovi slanje za dovršetak.",
    });
  }
}));
