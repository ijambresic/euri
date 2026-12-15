import express from "express";
import { ObjectId } from "mongodb";
import { data } from "../../app";
import { asyncHandler } from "../../asyncHandler";
import { collections } from "../../db";
import { getSalesTimePeriods } from "../../salesTimePeriods";

export const router = express.Router();

router.post("/", asyncHandler(async (req, res) => {
  const { id, issueId, quantity } = req.body ?? {};
  if (
    typeof id !== "string" || !/^[a-f0-9]{24}$/.test(id) ||
    typeof issueId !== "string" || !ObjectId.isValid(issueId) ||
    !Number.isSafeInteger(quantity) || quantity <= 0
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
    // Stock and its return event are written together. Retrying the same ID is safe.
    let updated = await issues.findOneAndUpdate(
      {
        _id: new ObjectId(issueId),
        "returns.id": { $ne: id },
        amount: { $lte: Number.MAX_SAFE_INTEGER - quantity },
      },
      {
        $inc: { amount: quantity },
        $push: { returns: { id, quantity, date, timePeriods: getSalesTimePeriods(date) } },
      },
      { returnDocument: "after" }
    );
    if (!updated) {
      updated = await issues.findOne({ _id: new ObjectId(issueId) });
      if (!updated) {
        return res.status(404).json({ error: true, message: "Issue nije pronađen." });
      }
      const previous = updated.returns?.find((entry) => entry.id === id);
      if (!previous || previous.quantity !== quantity) {
        return res.status(409).json({
          error: true,
          message: "Povrat nije moguće spremiti. Provjeri količinu i stanje zalihe.",
        });
      }
    }

    cached.amount = String(updated.amount);
    return res.json({ error: false, amount: updated.amount });
  } catch (error) {
    console.error("Could not record return.", error);
    return res.status(500).json({
      error: true,
      message: "Povrat nije potvrđen. Ponovi slanje za dovršetak.",
    });
  }
}));
