// models/Plan.js
const mongoose = require("mongoose");

const PlanSchema = new mongoose.Schema({
  userId:         { type: String, required: true },
  nutritionistId: { type: String, required: true },
  title:          { type: String, required: true },
  description:    { type: String, default: "" },
  price:          { type: String, default: "" },
  status:         { type: String, default: "active" },

  // ── Seasonal plan extras (فقط تزاد كي يكون seasonal) ──
  season:         { type: String, default: "" },          // ramadan / summer / winter
  planName:       { type: String, default: "" },          // "Full Ramadan Plan" ...
  duration:       { type: Number, default: 0 },           // عدد الأيام
  cancelledAt:    { type: Date,   default: null },
  daysData:       { type: mongoose.Schema.Types.Mixed, default: null }, // النظام الغذائي كامل

}, { timestamps: true });

module.exports = mongoose.model("Plan", PlanSchema);
