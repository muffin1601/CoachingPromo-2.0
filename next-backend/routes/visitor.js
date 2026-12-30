const express = require("express");
const router = express.Router();
const Visitor = require("../models/Visitor");
const rateLimit = require("../network/services/rateLimit");
const { clientIp } = require("../network/services/util");

router.get("/count", rateLimit({ key: "visitor-count", windowMs: 60 * 1000, max: 60 }), async (req, res) => {
  try {
    const today = new Date().toISOString().split("T")[0];
    const userIp = clientIp(req);
    const device = req.headers["user-agent"] || "Unknown";
    const { vid } = req.query;
    const visitorId = typeof vid === "string" && vid ? vid : null;
    const sameVisitor = visitorId && visitorId !== "null" && visitorId !== "undefined"
      ? { visitorId }
      : { ip: userIp, device };

    // Each step is one database operation, so people arriving at the same moment
    // cannot overwrite each other's count.
    try {
      await Visitor.updateOne({ date: today }, { $setOnInsert: { count: 0, visitors: [] } }, { upsert: true });
    } catch (error) {
      if (error.code !== 11000) throw error; // someone else has just started the day
    }
    await Visitor.updateOne(
      { date: today, visitors: { $not: { $elemMatch: sameVisitor } } },
      { $inc: { count: 1 }, $push: { visitors: { visitorId, ip: userIp, device, timestamp: new Date() } } }
    );

    // Return total visitors across all days using efficient aggregation
    const result = await Visitor.aggregate([
      { $group: { _id: null, total: { $sum: "$count" } } }
    ]);
    const totalCount = result.length > 0 ? result[0].total : 0;

    res.json({
      totalVisitors: totalCount,
    });
  } catch (error) {
    console.error("Visitor Count Error:", error.message);
    res.status(500).json({ error: "Failed to fetch visitor count" });
  }
});

module.exports = router;
