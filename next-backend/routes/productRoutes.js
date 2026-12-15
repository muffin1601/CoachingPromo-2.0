const express = require("express");
const router = express.Router();
const { protect, admin } = require("../middleware/authMiddleware");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

const Product = require("../models/product");
const OfferProduct = require("../models/offerProduct");
const { INSTITUTE_TYPES } = require("../network/models/Institute");
const { offerPct } = require("../utils/institutePricing");

// Catalogue display fields (admin). Lists accept an array or one item per line.
const catalogueList = (value, max) => (Array.isArray(value) ? value : String(value || "").split("\n"))
  .map((item) => String(item || "").trim().slice(0, 200)).filter(Boolean).slice(0, max);
function normaliseCatalogue(input = {}) {
  const sortOrder = Number(input.sortOrder);
  return {
    features: catalogueList(input.features, 20),
    included: catalogueList(input.included, 20),
    suitableFor: catalogueList(input.suitableFor, INSTITUTE_TYPES.length).filter((type) => INSTITUTE_TYPES.includes(type)),
    showPrice: input.showPrice === true,
    priceNote: String(input.priceNote || "").trim().slice(0, 120),
    quantityMode: input.quantityMode === "selection" ? "selection" : "quantity",
    sortOrder: Number.isFinite(sortOrder) ? Math.max(-100000, Math.min(100000, Math.round(sortOrder))) : 0,
  };
}

// Public catalogue card fields. Prices are included only where an admin has
// chosen to show them; everything else is "Contact for pricing".
const catalogueView = (product) => {
  const catalogue = product.catalogue || {};
  const image = (product.images || []).find((item) => item?.type !== "video") || product.images?.[0];
  return {
    _id: product._id,
    name: product.name,
    slug: product.slug,
    description: { short: product.description?.short || "", long: product.description?.long || "" },
    image: image ? { url: image.url, altText: image.altText || "" } : null,
    images: (product.images || []).filter((item) => item?.type !== "video").slice(0, 6).map((item) => ({ url: item.url, altText: item.altText || "" })),
    category: product.category ? { _id: product.category._id, name: product.category.name, slug: product.category.slug } : null,
    subcategory: product.subcategory ? { _id: product.subcategory._id, name: product.subcategory.name, slug: product.subcategory.slug } : null,
    attributes: { color: product.attributes?.color || [], size: product.attributes?.size || [], material: product.attributes?.material || "" },
    specifications: (product.specifications || []).filter((spec) => spec?.key && spec?.value).slice(0, 12).map(({ key, value }) => ({ key, value })),
    tags: product.tags || [],
    isFeatured: !!product.isFeatured,
    features: catalogue.features || [],
    included: catalogue.included || [],
    suitableFor: catalogue.suitableFor || [],
    quantityMode: catalogue.quantityMode || "quantity",
    sortOrder: catalogue.sortOrder || 0,
    pricing: catalogue.showPrice
      ? { show: true, price: product.price, salePrice: product.salePrice || null, note: catalogue.priceNote || "" }
      : { show: false, note: catalogue.priceNote || "" },
  };
};


// Auto-create folder
const UPLOAD_DIR = "uploads/products";
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Multer storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => cb(null, Date.now() + path.extname(file.originalname)),
});
const upload = multer({ storage });

// ---- Uploads ----
router.post("/upload", protect, admin, upload.single("image"), (req, res) => {
  if (!req.file) return res.status(400).json({ message: "No file uploaded" });
  const url = `/uploads/products/${req.file.filename}`;
  res.json({ url });
});

router.post("/upload-multi", protect, admin, upload.array("images", 10), (req, res) => {
  if (!req.files || !req.files.length) return res.status(400).json({ message: "No files uploaded" });
  const urls = req.files.map(f => `/uploads/products/${f.filename}`);
  res.json({ urls });
});

// ---- List products from the OfferProduct collection ----
router.get("/discounted", async (req, res) => {
  try {
    const offerEntries = await OfferProduct.find()
      .populate({
        path: "product",
        populate: [
          { path: "category", select: "name slug" },
          { path: "subcategory", select: "name slug" }
        ]
      })
      .sort({ createdAt: -1 });

    const products = offerEntries
      .filter(entry => entry.product) // Filter out null products if deleted
      .map(entry => entry.product);

    res.json({ success: true, count: products.length, products });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});



// ---- Institute catalogue: every active product, ordered for display ----
// GET /api/products/catalogue
router.get("/catalogue", async (req, res) => {
  try {
    const products = await Product.find({ isActive: true })
      .select("name slug description images category subcategory attributes specifications tags isFeatured price salePrice catalogue")
      .populate("category", "name slug")
      .populate("subcategory", "name slug");
    // toJSON applies the legacy media URL rewrite in the Product model.
    const items = products
      .map((product) => catalogueView(product.toJSON()))
      .sort((a, b) => a.sortOrder - b.sortOrder || Number(b.isFeatured) - Number(a.isFeatured) || a.name.localeCompare(b.name));
    // Short cache: the discount percentage is an admin setting.
    res.set("Cache-Control", "public, max-age=30");
    // Advertised to everyone; applied only to approved institutes' enquiries.
    res.json({ items, total: items.length, instituteTypes: INSTITUTE_TYPES, instituteDiscountPct: await offerPct() });
  } catch (err) {
    res.status(500).json({ message: "Could not load the catalogue" });
  }
});

// ---- List with pagination & search ----
router.get("/all", async (req, res) => {
  try {
    const page = parseInt(req.query.page || "1", 10);
    const limit = parseInt(req.query.limit || "10", 10);
    const search = (req.query.search || "").trim();

    const q = {};
    if (search) {
      q.$or = [
        { name: new RegExp(search, "i") },
        { slug: new RegExp(search, "i") },
        { sku: new RegExp(search, "i") },
        { tags: new RegExp(search, "i") },
      ];
    }

    const total = await Product.countDocuments(q);
    const items = await Product.find(q)
      .populate("category", "name slug")
      .populate("subcategory", "name slug")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    res.json({
      items,
      page,
      totalPages: Math.ceil(total / limit),
      total,
    });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});



// ---- Create ----
router.post("/create", protect, admin, async (req, res) => {
  try {
    const b = req.body;

    // Normalize arrays from string inputs if needed
    const coerceArray = (val) =>
      Array.isArray(val) ? val : (val ? String(val).split(",").map(s => s.trim()).filter(Boolean) : []);

    const product = new Product({
      name: b.name,
      slug: b.slug,
      description: {
        short: b.description?.short || "",
        long: b.description?.long || "",
      },
      price: b.price,
      salePrice: b.salePrice || null,

      images: (b.images || []).map((it) => ({ url: it.url, altText: it.altText || "", type: it.type || "image" })),
      subImages: (b.subImages || []).map((it) => ({ url: it.url, altText: it.altText || "", type: it.type || "image" })),

      stock: b.stock || 0,
      sku: b.sku || null,

      attributes: {
        color: coerceArray(b.attributes?.color),
        size: coerceArray(b.attributes?.size),
        material: b.attributes?.material || "",
      },

      additionalInfo: (b.additionalInfo || []).map((i) => ({ label: i.label, value: i.value })),
      specifications: (b.specifications || []).map((s) => ({ key: s.key, value: s.value })),

      tags: coerceArray(b.tags),

      isFeatured: !!b.isFeatured,
      isActive: b.isActive !== undefined ? !!b.isActive : true,

      ratings: { average: 0, count: 0 },

      seo: {
        metaTitle: b.seo?.metaTitle || "",
        metaDescription: b.seo?.metaDescription || "",
        keywords: coerceArray(b.seo?.keywords),
      },

      category: b.category || null,
      subcategory: b.subcategory || null,

      gstRate: b.gstRate || 0,
      hsnCode: b.hsnCode || "",
      discount: b.discount || 0,
      isOfferProduct: !!b.isOfferProduct,
      ...(b.catalogue ? { catalogue: normaliseCatalogue(b.catalogue) } : {}),
    });



    const saved = await product.save();

    // Sync with OfferProduct collection
    if (!!b.isOfferProduct) {
      await OfferProduct.findOneAndUpdate(
        { product: saved._id },
        { product: saved._id },
        { upsert: true }
      );
    }

    res.status(201).json({ success: true, product: saved });
  } catch (err) {
    res.status(400).json({ message: "Error creating product", error: err.message });
  }
});

// ---- Update ----
router.put("/update/:id", protect, admin, async (req, res) => {
  try {
    const b = req.body;

    const coerceArray = (val) =>
      Array.isArray(val) ? val : (val ? String(val).split(",").map(s => s.trim()).filter(Boolean) : []);

    const updates = {
      name: b.name,
      slug: b.slug,
      description: {
        short: b.description?.short || "",
        long: b.description?.long || "",
      },
      price: b.price,
      salePrice: b.salePrice || null,

      images: (b.images || []).map((it) => ({ url: it.url, altText: it.altText || "", type: it.type || "image" })),
      subImages: (b.subImages || []).map((it) => ({ url: it.url, altText: it.altText || "", type: it.type || "image" })),

      stock: b.stock || 0,
      sku: b.sku || null,

      attributes: {
        color: coerceArray(b.attributes?.color),
        size: coerceArray(b.attributes?.size),
        material: b.attributes?.material || "",
      },

      additionalInfo: (b.additionalInfo || []).map((i) => ({ label: i.label, value: i.value })),
      specifications: (b.specifications || []).map((s) => ({ key: s.key, value: s.value })),

      tags: coerceArray(b.tags),

      isFeatured: !!b.isFeatured,
      isActive: b.isActive !== undefined ? !!b.isActive : true,

      seo: {
        metaTitle: b.seo?.metaTitle || "",
        metaDescription: b.seo?.metaDescription || "",
        keywords: coerceArray(b.seo?.keywords),
      },

      category: b.category || null,
      subcategory: b.subcategory || null,

      gstRate: b.gstRate || 0,
      hsnCode: b.hsnCode || "",
      discount: b.discount || 0,
      isOfferProduct: !!b.isOfferProduct,
    };
    // Older admin clients do not send catalogue fields: leave them unchanged.
    if (b.catalogue) updates.catalogue = normaliseCatalogue(b.catalogue);



    console.log(`Updating product ${req.params.id}. isOfferProduct in body:`, b.isOfferProduct);
    const updated = await Product.findByIdAndUpdate(req.params.id, updates, { new: true });
    if (!updated) return res.status(404).json({ message: "Product not found" });

    console.log(`Product updated. isOfferProduct in doc:`, updated.isOfferProduct);

    // Sync with OfferProduct collection
    if (updated.isOfferProduct) {
      console.log(`Adding ${updated._id} to OfferProduct collection...`);
      await OfferProduct.findOneAndUpdate(
        { product: updated._id },
        { product: updated._id },
        { upsert: true }
      );
    } else {
      console.log(`Removing ${updated._id} from OfferProduct collection...`);
      await OfferProduct.findOneAndDelete({ product: updated._id });
    }

    res.json({ success: true, product: updated });

  } catch (err) {
    res.status(400).json({ message: "Error updating product", error: err.message });
  }
});

// ---- Delete ----
router.delete("/delete/:id", protect, admin, async (req, res) => {
  try {
    const del = await Product.findByIdAndDelete(req.params.id);
    if (!del) return res.status(404).json({ message: "Product not found" });
    res.json({ success: true, message: "Product deleted" });
  } catch (err) {
    res.status(500).json({ message: "Error deleting product", error: err.message });
  }
});

router.get("/:slug", async (req, res) => {
  try {
    const { slug } = req.params;

    //  Find product by slug + populate category + subcategory
    const product = await Product.findOne({ slug })
      .populate("category", "name slug")
      .populate("subcategory", "name slug");

    if (!product) {
      return res.status(404).json({ message: "Product not found" });
    }

    res.json({
      success: true,
      product,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
