import React, { useEffect, useMemo, useState } from "react";
import { Plus, Edit, Trash2, Image as ImageIcon, Search, Layers } from "lucide-react";
import axios from "./adminHttp";
import AdminLayout from "../../components/Dashboard/AdminLayout";
import Modal from "../../components/Dashboard/Modal";
import FormInput from "../../components/Dashboard/FormInput";
import "../../styles/admin/HeroManager.css";
import { useConfirm, EmptyState } from "@/components/ui";
import { AdminPanel, Pagination, SearchInput, SkeletonRows, Thumb, notify, errorMessage } from "@/components/ui/admin";
import { CatalogueCard, ProductDetail } from "../Enquiry/CatalogueBrowser";
import { INSTITUTE_TYPE_LABELS } from "../../utils/enquiryApi";

const emptyCatalogue = { features: "", included: "", suitableFor: [], showPrice: false, priceNote: "", quantityMode: "quantity", sortOrder: 0 };
const lines = (value) => String(value || "").split("\n").map((line) => line.trim()).filter(Boolean);

// The product as institutes will see it in /catalogue, built from the unsaved form.
function previewProduct(form, categories, subs) {
  const category = categories.find((item) => item._id === form.category);
  const subcategory = subs.find((item) => item._id === form.subcategory);
  const images = (form.images || []).filter((item) => item.type !== "video").map((item) => ({ url: item.url, altText: item.altText }));
  return {
    _id: "preview", name: form.name || "Product name", slug: form.slug,
    description: form.description, image: images[0] || null, images,
    category: category ? { name: category.name, slug: category.slug } : null,
    subcategory: subcategory ? { name: subcategory.name, slug: subcategory.slug } : null,
    attributes: form.attributes, specifications: (form.specifications || []).filter((spec) => spec.key && spec.value),
    isFeatured: form.isFeatured, features: lines(form.catalogue.features), included: lines(form.catalogue.included),
    suitableFor: form.catalogue.suitableFor, quantityMode: form.catalogue.quantityMode,
    pricing: form.catalogue.showPrice ? { show: true, price: Number(form.price) || 0, salePrice: form.salePrice ? Number(form.salePrice) : null, note: form.catalogue.priceNote } : { show: false, note: form.catalogue.priceNote },
  };
}

const emptyForm = {
  name: "",
  slug: "",
  description: { short: "", long: "" },
  price: "",
  salePrice: "",
  images: [],       // [{url, altText}]
  subImages: [],    // [{url, altText}]
  stock: 0,
  sku: "",
  attributes: { color: [], size: [], material: "" },
  additionalInfo: [], // [{label, value}]
  specifications: [], // [{key, value}]
  tags: "",           // comma string in UI
  isFeatured: false,
  isActive: true,
  seo: { metaTitle: "", metaDescription: "", keywords: "" }, // comma in UI
  category: "",
  subcategory: "",
  gstRate: 0,
  hsnCode: "",
  discount: 0,
  isOfferProduct: false,
  catalogue: emptyCatalogue,
};



const ProductManager = () => {
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [limit] = useState(12);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [confirm, confirmDialog] = useConfirm();
  const [search, setSearch] = useState("");

  const [categories, setCategories] = useState([]);
  const [subs, setSubs] = useState([]); // all subcategories (from /subcategories/all)

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [preview, setPreview] = useState(false);
  const setCatalogue = (key, value) => setForm((current) => ({ ...current, catalogue: { ...current.catalogue, [key]: value } }));

  // Dependent subs filter by category
  const filteredSubs = useMemo(
    () => subs.filter(s => s.category?._id === form.category),
    [subs, form.category]
  );

  // Fetch list
  const fetchProducts = async (p = 1, q = "") => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await axios.get(`${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/products/all`, {
        params: { page: p, limit, search: q }
      });
      setItems(res.data.items || []);
      setPage(res.data.page || 1);
      setTotalPages(res.data.totalPages || 1);
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const fetchCategories = async () => {
    const res = await axios.get(`${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/categories/all`);
    setCategories(res.data);
  };

  const fetchSubs = async () => {
    const res = await axios.get(`${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/subcategories/all`);
    setSubs(res.data);
  };

  useEffect(() => {
    fetchProducts(1, "");
    fetchCategories();
    fetchSubs();
  }, []);

  // Search submit
  const handleSearch = (e) => {
    e.preventDefault();
    fetchProducts(1, search);
  };

  // Open Add
  const openAdd = () => {
    setForm({ ...emptyForm });
    setEditId(null);
    setIsModalOpen(true);
  };

  // Save
  const handleSave = async () => {
    // Quick validation
    if (!form.name || !form.slug || !form.price || !form.category) {
      notify.error("Name, slug, price, and category are required.");
      return;
    }

    // Convert UI comma strings to arrays for tags & SEO keywords
    const payload = {
      ...form,
      price: Number(form.price),
      salePrice: form.salePrice ? Number(form.salePrice) : null,
      tags: form.tags,
      seo: {
        ...form.seo,
        keywords: form.seo.keywords,
      },
      catalogue: {
        ...form.catalogue,
        features: lines(form.catalogue.features),
        included: lines(form.catalogue.included),
        sortOrder: Number(form.catalogue.sortOrder) || 0,
      },
    };

    try {
      if (editId) {
        await axios.put(`${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/products/update/${editId}`, payload);
        notify.success("Product updated");
      } else {
        await axios.post(`${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/products/create`, payload);
        notify.success("Product created");
      }
      setIsModalOpen(false);
      fetchProducts(page, search);
    } catch (err) {
      console.error(err);
      notify.error(`Save failed: ${errorMessage(err)}`);
    }
  };

  const handleEdit = (p) => {
    setEditId(p._id);
    setForm({
      name: p.name,
      slug: p.slug,
      description: { short: p.description?.short || "", long: p.description?.long || "" },
      price: p.price ?? "",
      salePrice: p.salePrice ?? "",
      images: p.images || [],
      subImages: p.subImages || [],
      stock: p.stock ?? 0,
      sku: p.sku || "",
      attributes: {
        color: p.attributes?.color || [],
        size: p.attributes?.size || [],
        material: p.attributes?.material || "",
      },
      additionalInfo: p.additionalInfo || [],
      specifications: p.specifications || [],
      tags: (p.tags || []).join(", "),
      isFeatured: !!p.isFeatured,
      isActive: !!p.isActive,
      seo: {
        metaTitle: p.seo?.metaTitle || "",
        metaDescription: p.seo?.metaDescription || "",
        keywords: (p.seo?.keywords || []).join(", "),
      },
      category: p.category?._id || "",
      subcategory: p.subcategory?._id || "",
      gstRate: p.gstRate || 0,
      hsnCode: p.hsnCode || "",
      discount: p.discount || 0,
      isOfferProduct: !!p.isOfferProduct,
      catalogue: {
        features: (p.catalogue?.features || []).join("\n"),
        included: (p.catalogue?.included || []).join("\n"),
        suitableFor: p.catalogue?.suitableFor || [],
        showPrice: !!p.catalogue?.showPrice,
        priceNote: p.catalogue?.priceNote || "",
        quantityMode: p.catalogue?.quantityMode || "quantity",
        sortOrder: p.catalogue?.sortOrder ?? 0,
      },
    });


    setIsModalOpen(true);
  };

  const handleDelete = async (product) => {
    const ok = await confirm({ title: "Delete this product?", message: `“${product.name}” will be removed from the catalogue and its page will stop working. This cannot be undone.`, confirmLabel: "Delete product" });
    if (!ok) return;
    try {
      await axios.delete(`${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/products/delete/${product._id}`);
      notify.success("Product deleted");
      fetchProducts(items.length === 1 && page > 1 ? page - 1 : page, search);
    } catch (err) {
      notify.error(`Delete failed: ${errorMessage(err)}`);
    }
  };

  // ---- Upload helpers ----
  const uploadSingle = async (file) => {
    const fd = new FormData();
    fd.append("image", file);
    const res = await axios.post(`${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/products/upload`, fd, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return res.data.url;
  };

  const handleUploadPrimary = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    try {
      const urls = [];
      for (const f of files) {
        const url = await uploadSingle(f);
        const type = f.type.startsWith("video") ? "video" : "image";
        urls.push({ url, altText: "", type });
      }
      setForm((prev) => ({ ...prev, images: [...prev.images, ...urls] }));
      notify.success("Primary images uploaded");
    } catch (err) {
      console.error(err);
      notify.error("Upload failed");
    }
  };

  const handleUploadSecondary = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    try {
      const urls = [];
      for (const f of files) {
        const url = await uploadSingle(f);
        const type = f.type.startsWith("video") ? "video" : "image";
        urls.push({ url, altText: "", type });
      }
      setForm((prev) => ({ ...prev, subImages: [...prev.subImages, ...urls] }));
      notify.success("Sub images uploaded");
    } catch (err) {
      console.error(err);
      notify.error("Upload failed");
    }
  };

  // ---- Dynamic arrays handlers ----
  const addKV = (field) =>
    setForm((p) => ({ ...p, [field]: [...p[field], { label: "", value: "" }] }));

  const updateKV = (field, idx, key, value) => {
    setForm((p) => {
      const next = [...p[field]];
      next[idx] = { ...next[idx], [key]: value };
      return { ...p, [field]: next };
    });
  };

  const removeKV = (field, idx) =>
    setForm((p) => ({ ...p, [field]: p[field].filter((_, i) => i !== idx) }));

  const addSpec = () =>
    setForm((p) => ({ ...p, specifications: [...p.specifications, { key: "", value: "" }] }));
  const updateSpec = (idx, key, value) => {
    setForm((p) => {
      const next = [...p.specifications];
      next[idx] = { ...next[idx], [key]: value };
      return { ...p, specifications: next };
    });
  };
  const removeSpec = (idx) =>
    setForm((p) => ({ ...p, specifications: p.specifications.filter((_, i) => i !== idx) }));

  const removeImage = (field, idx) =>
    setForm((p) => ({ ...p, [field]: p[field].filter((_, i) => i !== idx) }));

  const updateImageAlt = (field, idx, value) =>
    setForm((p) => {
      const next = [...p[field]];
      next[idx] = { ...next[idx], altText: value };
      return { ...p, [field]: next };
    });

  const setArrayFromComma = (field, value) => {
    const arr = value.split(",").map(s => s.trim()).filter(Boolean);
    setForm((p) => ({ ...p, attributes: { ...p.attributes, [field]: arr } }));
  };

  // ---- Pagination UI helpers ----
  const goTo = (p) => {
    if (p < 1 || p > totalPages) return;
    fetchProducts(p, search);
  };

  return (
    <AdminLayout>
      <AdminPanel
        title="All products"
        description="Search, edit and publish catalogue products."
        actions={<button type="button" className="ui-btn ui-btn--primary" onClick={openAdd}><Plus aria-hidden="true" /> Add product</button>}
      >
        <form className="ui-toolbar" role="search" onSubmit={handleSearch}>
          <SearchInput value={search} onChange={setSearch} placeholder="Search by name, slug, SKU or tag" label="Search products" />
          <button type="submit" className="ui-btn ui-btn--secondary"><Search aria-hidden="true" /> Search</button>
          <span className="ui-toolbar__spacer" />
          {!loading && <span className="ui-count">Page {page} of {totalPages || 1}</span>}
        </form>
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead><tr><th scope="col">Product</th><th scope="col">Category</th><th scope="col" className="is-num">Price</th><th scope="col">Status</th><th scope="col" className="is-actions"><span className="ds-sr-only">Actions</span></th></tr></thead>
            <tbody>
              {loading ? <SkeletonRows columns={5} /> : loadError ? (
                <tr><td colSpan={5}><EmptyState compact icon={Layers} title="Products could not be loaded" action={<button type="button" className="ui-btn ui-btn--secondary" onClick={() => fetchProducts(page, search)}>Try again</button>}>{loadError}</EmptyState></td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={5}><EmptyState compact icon={Search} title={search ? `No products match “${search}”` : "No products yet"} action={search ? <button type="button" className="ui-btn ui-btn--secondary" onClick={() => { setSearch(""); fetchProducts(1, ""); }}>Clear search</button> : <button type="button" className="ui-btn ui-btn--primary" onClick={openAdd}><Plus aria-hidden="true" /> Add product</button>} /></td></tr>
              ) : items.map((p) => (
                <tr key={p._id}>
                  <td>
                    <div className="ui-table__main">
                      <Thumb src={p.images?.[0]?.url} />
                      <div><span className="ui-table__title">{p.name}</span><span className="ui-table__sub">SKU {p.sku || "not set"}</span></div>
                    </div>
                  </td>
                  <td><span className="ui-table__title" style={{ fontWeight: 500 }}>{p.category?.name || "—"}</span>{p.subcategory?.name && <span className="ui-table__sub">{p.subcategory.name}</span>}</td>
                  <td className="is-num"><span className="adm-price">{p.salePrice ? <>₹{p.salePrice}<s>₹{p.price}</s></> : `₹${p.price}`}</span><span className="ui-table__sub">{p.catalogue?.showPrice ? "Shown to institutes" : "Contact for pricing"}</span></td>
                  <td>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      <span className={`ui-status ${p.isActive === false ? "" : "ui-status--success"}`}>{p.isActive === false ? "Hidden" : "Active"}</span>
                      {p.isFeatured && <span className="ui-status ui-status--info">Featured</span>}
                      {p.isOfferProduct && <span className="ui-status ui-status--warning">Offer</span>}
                      {p.catalogue?.quantityMode === "selection" && <span className="ui-status">Select only</span>}
                    </div>
                    {Number(p.catalogue?.sortOrder) !== 0 && p.catalogue?.sortOrder !== undefined && <span className="ui-table__sub">Display order {p.catalogue.sortOrder}</span>}
                  </td>
                  <td className="is-actions"><div>
                    <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => handleEdit(p)}><Edit aria-hidden="true" /> Edit</button>
                    <button type="button" className="ui-icon-btn ui-icon-btn--danger" onClick={() => handleDelete(p)} aria-label={`Delete ${p.name}`}><Trash2 aria-hidden="true" /></button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={page} totalPages={totalPages} onPage={goTo} />
      </AdminPanel>
      {confirmDialog}

      {/* Editor Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editId ? "Edit Product" : "Add Product"}
      >
        {/* BASIC INFO */}
        <h4>Basic Info</h4>
        <FormInput label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}/>
        <FormInput label="Slug" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })}/>
        <FormInput label="Short Description" value={form.description.short} onChange={(e) => setForm({ ...form, description: { ...form.description, short: e.target.value }})}/>
        <div className="hm-form-group">
          <label className="hm-input-label">Long Description</label>
          <textarea
            rows={4}
            className="hm-select"
            value={form.description.long}
            onChange={(e) => setForm({ ...form, description: { ...form.description, long: e.target.value }})}
          />
        </div>

        {/* PRICING */}
        <h4 style={{ marginTop: 16 }}>Pricing</h4>
        <FormInput label="Price" type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })}/>
        <FormInput label="Sale Price (optional)" type="number" value={form.salePrice} onChange={(e) => setForm({ ...form, salePrice: e.target.value })}/>
        <FormInput label="GST Rate (%)" type="number" value={form.gstRate} onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })}/>
        <FormInput label="HSN Code" value={form.hsnCode} onChange={(e) => setForm({ ...form, hsnCode: e.target.value })}/>
        <FormInput label="Discount (%)" type="number" value={form.discount} onChange={(e) => setForm({ ...form, discount: Number(e.target.value) })}/>


        {/* CATEGORY/SUB */}
        <h4 style={{ marginTop: 16 }}>Categorization</h4>
        <div className="hm-form-group">
          <label className="hm-input-label">Category</label>
          <select className="hm-select" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value, subcategory: "" })}>
            <option value="">-- Select Category --</option>
            {categories.map(c => <option value={c._id} key={c._id}>{c.name}</option>)}
          </select>
        </div>
        <div className="hm-form-group">
          <label className="hm-input-label">Subcategory</label>
          <select className="hm-select" value={form.subcategory} onChange={(e) => setForm({ ...form, subcategory: e.target.value })}>
            <option value="">-- Select Subcategory --</option>
            {filteredSubs.map(s => <option value={s._id} key={s._id}>{s.name}</option>)}
          </select>
        </div>

        {/* MEDIA */}
        <h4 style={{ marginTop: 16 }}>Media</h4>
        <div className="hm-upload-group">
          <label className="hm-input-label">Upload Primary Images</label>
          <input type="file" accept="image/*" multiple onChange={handleUploadPrimary}/>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
          {form.images.map((img, i) => (
            <div key={i} style={{ border: "1px solid #e4e4e4", padding: 8 }}>
              {img.type === "video" ? (
                <video src={img.url} muted style={{ width: "100%", height: 100, objectFit: "cover" }} />
              ) : (
                <img src={img.url} alt="" style={{ width: "100%", height: 100, objectFit: "cover" }}/>
              )}
              <FormInput label="Alt text" value={img.altText} onChange={(e) => updateImageAlt("images", i, e.target.value)}/>
              <button className="hm-delete-btn" onClick={() => removeImage("images", i)}>Remove</button>
            </div>
          ))}
        </div>

        <div className="hm-upload-group" style={{ marginTop: 10 }}>
          <label className="hm-input-label">Upload Sub Images/Videos (5-10s)</label>
          <input type="file" accept="image/*,video/*" multiple onChange={handleUploadSecondary}/>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
          {form.subImages.map((img, i) => (
            <div key={i} style={{ border: "1px solid #e4e4e4", padding: 8 }}>
              {img.type === "video" ? (
                <video src={img.url} muted style={{ width: "100%", height: 100, objectFit: "cover" }} />
              ) : (
                <img src={img.url} alt="" style={{ width: "100%", height: 100, objectFit: "cover" }}/>
              )}
              <FormInput label="Alt text" value={img.altText} onChange={(e) => updateImageAlt("subImages", i, e.target.value)}/>
              <button className="hm-delete-btn" onClick={() => removeImage("subImages", i)}>Remove</button>
            </div>
          ))}
        </div>

        {/* ATTRIBUTES */}
        <h4 style={{ marginTop: 16 }}>Attributes</h4>
        <FormInput label="Colors (comma separated)" value={form.attributes.color.join(", ")} onChange={(e) => setArrayFromComma("color", e.target.value)}/>
        <FormInput label="Sizes (comma separated)" value={form.attributes.size.join(", ")} onChange={(e) => setArrayFromComma("size", e.target.value)}/>
        <FormInput label="Material" value={form.attributes.material} onChange={(e) => setForm({ ...form, attributes: { ...form.attributes, material: e.target.value }})}/>

        {/* INVENTORY */}
        <h4 style={{ marginTop: 16 }}>Inventory</h4>
        <FormInput label="SKU" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })}/>
        <FormInput label="Stock" type="number" value={form.stock} onChange={(e) => setForm({ ...form, stock: Number(e.target.value) })}/>
        
        <div style={{ display: "flex", gap: 12, marginTop: 8 }}>
          <label><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })}/> Active</label>
          <label><input type="checkbox" checked={form.isFeatured} onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })}/> Featured</label>
        </div>

        {/* INSTITUTE CATALOGUE */}
        <h4 style={{ marginTop: 16 }}>Institute catalogue display</h4>
        <p className="enq-admin-hint">How this item appears in the catalogue at /catalogue. Leave lists empty if you have nothing to add: the product's description and specifications are shown instead.</p>
        <div className="hm-form-group">
          <label className="hm-input-label" htmlFor="pm-features">Benefits &amp; features (one per line)</label>
          <textarea id="pm-features" rows={3} className="hm-select" value={form.catalogue.features} onChange={(e) => setCatalogue("features", e.target.value)} placeholder={"Logo printing or embroidery\nBulk sizes S–XXL"} />
        </div>
        <div className="hm-form-group">
          <label className="hm-input-label" htmlFor="pm-included">What's included (one per line)</label>
          <textarea id="pm-included" rows={3} className="hm-select" value={form.catalogue.included} onChange={(e) => setCatalogue("included", e.target.value)} />
        </div>
        <fieldset className="enq-admin-types">
          <legend className="hm-input-label">Suitable for</legend>
          {Object.entries(INSTITUTE_TYPE_LABELS).map(([value, label]) => <label key={value}><input type="checkbox" checked={form.catalogue.suitableFor.includes(value)} onChange={(e) => setCatalogue("suitableFor", e.target.checked ? [...form.catalogue.suitableFor, value] : form.catalogue.suitableFor.filter((item) => item !== value))} /> {label}</label>)}
        </fieldset>
        <div className="hm-form-group">
          <label className="hm-input-label" htmlFor="pm-qmode">Selection type</label>
          <select id="pm-qmode" className="hm-select" value={form.catalogue.quantityMode} onChange={(e) => setCatalogue("quantityMode", e.target.value)}>
            <option value="quantity">Quantity (institutes choose how many units)</option>
            <option value="selection">Select only (a service: selected or not)</option>
          </select>
        </div>
        <label style={{ display: "flex", gap: 8, alignItems: "center", margin: "8px 0" }}><input type="checkbox" checked={form.catalogue.showPrice} onChange={(e) => setCatalogue("showPrice", e.target.checked)} /> Show the price to institutes as an indicative price (otherwise "Contact for pricing")</label>
        <FormInput label="Price note (optional, e.g. 'per piece, min. 50')" value={form.catalogue.priceNote} onChange={(e) => setCatalogue("priceNote", e.target.value)} />
        <FormInput label="Display order (lower numbers appear first)" type="number" value={form.catalogue.sortOrder} onChange={(e) => setCatalogue("sortOrder", e.target.value)} />
        <div className="enq-admin-preview">
          <div><p className="hm-input-label">Card preview</p><CatalogueCard product={previewProduct(form, categories, subs)} inCart={false} onDetails={() => setPreview(true)} onAdd={() => notify.success("Preview only: nothing was added")} /></div>
          <button type="button" className="hm-add-btn" onClick={() => setPreview(true)}>Preview detail view</button>
        </div>

        {/* PROMOTION */}
        <h4 style={{ marginTop: 16 }}>Promotion</h4>
        <div style={{ padding: '10px', background: '#fff4e6', border: '1px solid #ffd8a8', borderRadius: '6px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontWeight: 'bold', color: '#d17504' }}>
            <input 
              type="checkbox" 
              checked={form.isOfferProduct} 
              onChange={(e) => setForm({ ...form, isOfferProduct: e.target.checked })}
              style={{ width: '18px', height: '18px' }}
            /> 
            Mark as Special Offer Product
          </label>
          <p style={{ margin: '5px 0 0 28px', fontSize: '12px', color: '#666' }}>
            This will display the product on the Special Offers page.
          </p>
        </div>


        {/* SEO */}

        <h4 style={{ marginTop: 16 }}>SEO</h4>
        <FormInput label="Meta Title" value={form.seo.metaTitle} onChange={(e) => setForm({ ...form, seo: { ...form.seo, metaTitle: e.target.value }})}/>
        <FormInput label="Meta Description" value={form.seo.metaDescription} onChange={(e) => setForm({ ...form, seo: { ...form.seo, metaDescription: e.target.value }})}/>
        <FormInput label="Keywords (comma separated)" value={form.seo.keywords} onChange={(e) => setForm({ ...form, seo: { ...form.seo, keywords: e.target.value }})}/>

        {/* ADDITIONAL INFO */}
        <h4 style={{ marginTop: 16 }}>Additional Info</h4>
        <button className="hm-add-btn" onClick={() => addKV("additionalInfo")}><Plus size={14}/> Add Row</button>
        {form.additionalInfo.map((row, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 8, marginTop: 8 }}>
            <FormInput label="Title" value={row.label} onChange={(e) => updateKV("additionalInfo", i, "label", e.target.value)}/>
            <FormInput label="Value" value={row.value} onChange={(e) => updateKV("additionalInfo", i, "value", e.target.value)}/>
            <button className="hm-delete-btn-2" onClick={() => removeKV("additionalInfo", i)}>Remove</button>
          </div>
        ))}

        {/* SPECIFICATIONS */}
        <h4 style={{ marginTop: 16 }}>Specifications</h4>
        <button className="hm-add-btn" onClick={addSpec}><Plus size={14}/> Add Spec</button>
        {form.specifications.map((row, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 8, marginTop: 8 }}>
            <FormInput label="Title" value={row.key} onChange={(e) => updateSpec(i, "key", e.target.value)}/>
            <FormInput label="Value" value={row.value} onChange={(e) => updateSpec(i, "value", e.target.value)}/>
            <button className="hm-delete-btn-2" onClick={() => removeSpec(i)}>Remove</button>
          </div>
        ))}

        {/* TAGS */}
        <h4 style={{ marginTop: 16 }}>Tags</h4>
        <FormInput label="Tags (comma separated)" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })}/>

        <button className="hm-save-btn" style={{ marginTop: 16 }} onClick={handleSave}>
          {editId ? "Update" : "Save"}
        </button>
      </Modal>
      {preview && <ProductDetail product={previewProduct(form, categories, subs)} inCart={false} onClose={() => setPreview(false)} onAdd={() => notify.success("Preview only: nothing was added")} />}
    </AdminLayout>
  );
};

export default ProductManager;
