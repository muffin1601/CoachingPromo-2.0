const mongoose = require("mongoose");

// Homepage hero slides (Admin → Hero banners), shown in `id` order.
// buttonText/link/alt/isActive were added later and are optional: slides
// without them show the default buttons and stay visible.
const slideSchema = new mongoose.Schema({
  id: { type: Number, required: true, unique: true },
  type: { type: String, enum: ["video", "image"] },
  title: { type: String },
  subtitle: { type: String },
  src: { type: String, required: true }, // Path to video or image
  alt: { type: String, maxlength: 160, default: "" },
  buttonText: { type: String, maxlength: 40, default: "" },
  link: { type: String, maxlength: 300, default: "" }, // site path (/...) or https URL
  isActive: { type: Boolean, default: true },
});

// Older slides were saved with absolute URLs on the old host. The same files
// are served by this API under /uploads/slides, so rewrite API output only
// (stored values are left unchanged).
const legacySlideMedia = /^https?:\/\/(?:www\.)?coachingpromo\.in(\/uploads\/slides\/[^?#\s]+)$/i;
slideSchema.set("toJSON", {
  transform(_document, result) {
    const match = typeof result.src === "string" && result.src.match(legacySlideMedia);
    if (match) result.src = match[1];
    return result;
  },
});

module.exports = mongoose.models.Slide || mongoose.model("Slide", slideSchema);
