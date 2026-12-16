const express = require('express');
const Slide = require('../models/banner');
const router = express.Router();
const { protect, admin } = require("../middleware/authMiddleware");

const multer = require("multer");
const fs = require("fs/promises");
const path = require("path");
let sharp;
try {
  sharp = require("sharp");
} catch (e) {
  console.warn("⚠️ sharp module not found. Image resizing/webp conversion will be skipped.");
}

const upload = multer({ storage: multer.memoryStorage() });

// Optional slide fields. A button link must be a site path or an http(s) URL
// (never javascript: or similar).
const clean = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
function slideExtras(body = {}) {
  const extras = {};
  if (body.alt !== undefined) extras.alt = clean(body.alt, 160);
  if (body.buttonText !== undefined) extras.buttonText = clean(body.buttonText, 40);
  if (body.link !== undefined) {
    const link = clean(body.link, 300);
    if (link && !/^\/(?!\/)/.test(link) && !/^https?:\/\//i.test(link)) {
      const error = new Error("Button link must start with / (a page on this site) or https://");
      error.status = 400;
      throw error;
    }
    extras.link = link;
  }
  if (body.isActive !== undefined) extras.isActive = body.isActive !== false && body.isActive !== "false";
  return extras;
}

// Public homepage slider: active slides only, in order.
router.get("/active", async (req, res) => {
  try {
    const slides = await Slide.find({ isActive: { $ne: false } }).sort({ id: 1 });
    res.set("Cache-Control", "public, max-age=60");
    res.json(slides.map((slide) => {
      const { id, type, title, subtitle, src, alt, buttonText, link } = slide.toJSON();
      return { id, type: type || "image", title: title || "", subtitle: subtitle || "", src, alt: alt || "", buttonText: buttonText || "", link: link || "" };
    }));
  } catch (err) {
    res.status(500).json({ message: "Could not load slides" });
  }
});

//  Upload route
router.post("/upload", protect, admin, upload.single("file"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: "No file uploaded" });
  }

  try {
    const uploadDir = path.join(process.cwd(), "uploads", "slides");
    await fs.mkdir(uploadDir, { recursive: true });

    const isImage = req.file.mimetype?.startsWith("image/");
    const baseName = `${Date.now()}`;
    let fileName = `${baseName}${path.extname(req.file.originalname)}`;
    let outputBuffer = req.file.buffer;

    if (isImage && sharp) {
      fileName = `${baseName}.webp`;
      try {
        outputBuffer = await sharp(req.file.buffer)
          .resize({
            width: 1600,
            height: 900,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 74, effort: 6 })
          .toBuffer();
      } catch (err) {
        console.error("Sharp processing failed:", err);
        // Fallback to original buffer and name
        fileName = `${baseName}${path.extname(req.file.originalname)}`;
      }
    }

    await fs.writeFile(path.join(uploadDir, fileName), outputBuffer);

    res.json({ url: `/uploads/slides/${fileName}` });
  } catch (error) {
    res.status(500).json({ message: "Upload processing failed" });
  }
});

router.get("/banners", async (req, res) => {
  try {
    const banners = await Slide.find();
    res.json(banners);
  } catch (err) {
    res.status(500).json({ message: "Server error fetching banners" });
  }
});

//  Get all slides
router.get("/get-all", async (req, res) => {
  try {
    const slides = await Slide.find().sort({ id: 1 });
    res.json(slides);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

//  Add new slide
router.post("/post-all", protect, admin, async (req, res) => {
  try {
    const lastSlide = await Slide.findOne().sort({ id: -1 });
    const nextId = lastSlide ? lastSlide.id + 1 : 1;

    const slide = new Slide({
      id: nextId,
      type: req.body.type,
      title: req.body.title,
      subtitle: req.body.subtitle,
      src: req.body.src,
      ...slideExtras(req.body),
    });

    const newSlide = await slide.save();
    res.status(201).json(newSlide);
  } catch (err) {
    res.status(err.status || 400).json({ message: err.message });
  }
});

//  Update a slide
router.put("/update/:id", protect, admin, async (req, res) => {
  try {
    const slide = await Slide.findOne({ id: req.params.id });
    if (!slide) return res.status(404).json({ message: "Slide not found" });

    slide.title = req.body.title || slide.title;
    slide.subtitle = req.body.subtitle || slide.subtitle;
    slide.type = req.body.type || slide.type;
    slide.src = req.body.src || slide.src;
    // Optional fields can be cleared, so they are set whenever they are sent.
    Object.assign(slide, slideExtras(req.body));

    const updatedSlide = await slide.save();
    res.json(updatedSlide);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

//  Delete a slide
router.delete("/delete/:id", protect, admin, async (req, res) => {
  try {
    const slide = await Slide.findOneAndDelete({ id: req.params.id });
    if (!slide) return res.status(404).json({ message: "Slide not found" });

    res.json({ message: "Slide deleted successfully" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
module.exports = router;
