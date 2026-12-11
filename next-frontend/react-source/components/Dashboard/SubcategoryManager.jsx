import React, { useEffect, useState } from "react";
import { AdminPanel, Pagination, SearchInput, SkeletonRows, Thumb, notify, errorMessage } from "@/components/ui/admin";
import { EmptyState, useConfirm } from "@/components/ui";
import { Plus, Edit, Trash2, ExternalLink, Layers } from "lucide-react";
import axios from "./adminHttp";
import Modal from "../../components/Dashboard/Modal";
import FormInput from "../../components/Dashboard/FormInput";
import AdminLayout from "../../components/Dashboard/AdminLayout";
import "../../styles/admin/HeroManager.css";

const SubcategoryManager = () => {
  const [subcategories, setSubcategories] = useState([]);
  const [categories, setCategories] = useState([]);

  const [isModalOpen, setIsModalOpen] = useState(false);

  const [form, setForm] = useState({
    name: "",
    slug: "",
    description: "",
    image: "",
    category: "",
    seo: {
      metaTitle: "",
      metaDescription: "",
      keywords: "",
    },
  });

  const [editId, setEditId] = useState(null);

  //  Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 12;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [confirm, confirmDialog] = useConfirm();
  const needle = query.trim().toLowerCase();
  const filtered = subcategories.filter((sub) =>
    (!categoryFilter || sub.category?._id === categoryFilter) &&
    (!needle || `${sub.name} ${sub.slug}`.toLowerCase().includes(needle)));

  //  Pagination calculations
  const indexOfLast = currentPage * itemsPerPage;
  const indexOfFirst = indexOfLast - itemsPerPage;
  const currentSubs = filtered.slice(indexOfFirst, indexOfLast);
  const totalPages = Math.ceil(filtered.length / itemsPerPage);

  const goToPage = (page) => {
    if (page < 1 || page > totalPages) return;
    setCurrentPage(page);
  };

  //  Fetch subcategories
  const fetchSubcategories = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await axios.get(`${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/subcategories/all`);
      setSubcategories(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  //  Fetch categories (for dropdown)
  const fetchCategories = async () => {
    try {
      const res = await axios.get(`${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/categories/all`);
      setCategories(res.data);
    } catch (err) {
      console.error("Error fetching categories:", err);
    }
  };

  useEffect(() => {
    fetchSubcategories();
    fetchCategories();
  }, []);

  //  Open modal for adding
  const openAddModal = () => {
    setForm({
      name: "",
      slug: "",
      description: "",
      image: "",
      category: "",
      seo: { metaTitle: "", metaDescription: "", keywords: "" },
    });

    setEditId(null);
    setIsModalOpen(true);
  };

  //  Save Subcategory
  const handleSave = async () => {
    if (!form.name || !form.slug || !form.category) {
      notify.error("Name, slug and category are required");
      return;
    }

    try {
      if (editId) {
        await axios.put(`${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/subcategories/update/${editId}`, form);
        notify.success("Subcategory updated");
      } else {
        await axios.post(`${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/subcategories/create`, form);
        notify.success("Subcategory added");
      }

      fetchSubcategories();
      setIsModalOpen(false);

    } catch (err) {
      console.error("Error saving subcategory:", err);
      notify.error("Failed to save");
    }
  };

  // Edit Subcategory
  const handleEdit = (sub) => {
    setForm({
      name: sub.name,
      slug: sub.slug,
      description: sub.description,
      image: sub.image,
      category: sub.category?._id || "",
      seo: {
        metaTitle: sub.seo?.metaTitle || "",
        metaDescription: sub.seo?.metaDescription || "",
        keywords: sub.seo?.keywords?.join(", ") || "",
      },
    });

    setEditId(sub._id);
    setIsModalOpen(true);
  };

  //  Delete Subcategory
  const handleDelete = async (sub) => {
    const ok = await confirm({ title: "Delete this subcategory?", message: `“${sub.name}” and its listing page will be removed. Products in it will no longer appear there. This cannot be undone.`, confirmLabel: "Delete subcategory" });
    if (!ok) return;

    try {
      await axios.delete(`${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/subcategories/delete/${sub._id}`);
      notify.success("Subcategory deleted");
      fetchSubcategories();
    } catch (err) {
      console.error("Error:", err);
      notify.error("Failed to delete");
    }
  };

  //  Handle Image Upload
  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      const fd = new FormData();
      fd.append("image", file);

      const res = await axios.post(
        `${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/subcategories/upload`,
        fd,
        { headers: { "Content-Type": "multipart/form-data" } }
      );

      setForm((prev) => ({ ...prev, image: res.data.url }));
      notify.success("Image uploaded");

    } catch (err) {
      console.error("Upload error:", err);
      notify.error("Upload failed");
    }
  };

  return (
    <AdminLayout>
      <AdminPanel
        title="Subcategories"
        description="Product lines inside each category. Each one has its own listing page."
        actions={<button type="button" className="ui-btn ui-btn--primary" onClick={openAddModal}><Plus aria-hidden="true" /> Add subcategory</button>}
      >
        <div className="ui-toolbar">
          <SearchInput value={query} onChange={(value) => { setQuery(value); setCurrentPage(1); }} placeholder="Filter by name or slug" label="Filter subcategories" />
          <label><span className="ds-sr-only">Category</span>
            <select className="ui-select" value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setCurrentPage(1); }}>
              <option value="">All categories</option>
              {categories.map((cat) => <option key={cat._id} value={cat._id}>{cat.name}</option>)}
            </select>
          </label>
          <span className="ui-toolbar__spacer" />
          {!loading && <span className="ui-count">{filtered.length} of {subcategories.length}</span>}
        </div>
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead><tr><th scope="col">Subcategory</th><th scope="col">Category</th><th scope="col">Description</th><th scope="col" className="is-actions"><span className="ds-sr-only">Actions</span></th></tr></thead>
            <tbody>
              {loading ? <SkeletonRows columns={4} /> : loadError ? (
                <tr><td colSpan={4}><EmptyState compact icon={Layers} title="Subcategories could not be loaded" action={<button type="button" className="ui-btn ui-btn--secondary" onClick={fetchSubcategories}>Try again</button>}>{loadError}</EmptyState></td></tr>
              ) : currentSubs.length === 0 ? (
                <tr><td colSpan={4}><EmptyState compact icon={Layers} title={query || categoryFilter ? "No subcategories match these filters" : "No subcategories yet"} action={query || categoryFilter ? <button type="button" className="ui-btn ui-btn--secondary" onClick={() => { setQuery(""); setCategoryFilter(""); }}>Clear filters</button> : null} /></td></tr>
              ) : currentSubs.map((sub) => (
                <tr key={sub._id}>
                  <td><div className="ui-table__main"><Thumb src={sub.image} /><div><span className="ui-table__title">{sub.name}</span><span className="ui-table__sub">/{sub.slug}</span></div></div></td>
                  <td>{sub.category?.name || <span className="ui-status ui-status--warning">No category</span>}</td>
                  <td><span className="ui-table__clamp">{sub.description || <span className="ui-table__sub">No description</span>}</span></td>
                  <td className="is-actions"><div>
                    {sub.category?.slug && <a className="ui-icon-btn" href={`/${sub.category.slug}/${sub.slug}`} target="_blank" rel="noopener noreferrer" aria-label={`View ${sub.name} on the site`}><ExternalLink aria-hidden="true" /></a>}
                    <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => handleEdit(sub)}><Edit aria-hidden="true" /> Edit</button>
                    <button type="button" className="ui-icon-btn ui-icon-btn--danger" onClick={() => handleDelete(sub)} aria-label={`Delete ${sub.name}`}><Trash2 aria-hidden="true" /></button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={currentPage} totalPages={totalPages} onPage={goToPage} summary={totalPages > 1 ? `Showing ${indexOfFirst + 1}–${Math.min(indexOfLast, filtered.length)} of ${filtered.length}` : undefined} />
      </AdminPanel>
      {confirmDialog}

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editId ? "Edit Subcategory" : "Add New Subcategory"}
      >
        <FormInput
          label="Name"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />

        <FormInput
          label="Slug"
          value={form.slug}
          onChange={(e) => setForm({ ...form, slug: e.target.value })}
        />

        <FormInput
          label="Description"
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />

        <div className="hm-form-group">
          <label className="hm-input-label">Select Category</label>
          <select
            className="hm-select"
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
          >
            <option value="">-- Select Category --</option>
            {categories.map((cat) => (
              <option key={cat._id} value={cat._id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        {/*  Upload image */}
        <div className="hm-upload-group">
          <label className="hm-input-label">Upload Image</label>
          <input type="file" accept="image/*" onChange={handleImageUpload} />
        </div>

        <FormInput
          label="OR Paste Image URL"
          value={form.image}
          onChange={(e) => setForm({ ...form, image: e.target.value })}
        />

        {form.image && (
          <div className="hm-preview">
            <img src={form.image} alt="Preview" />
          </div>
        )}

        {/*  SEO Fields */}
        {/* <h4 style={{ marginTop: "20px" }}>SEO Fields</h4> */}

        <FormInput
          label="Meta Title"
          value={form.seo.metaTitle}
          onChange={(e) =>
            setForm({ ...form, seo: { ...form.seo, metaTitle: e.target.value } })
          }
        />

        <FormInput
          label="Meta Description"
          value={form.seo.metaDescription}
          onChange={(e) =>
            setForm({
              ...form,
              seo: { ...form.seo, metaDescription: e.target.value },
            })
          }
        />

        <FormInput
          label="Keywords (comma separated)"
          value={form.seo.keywords}
          onChange={(e) =>
            setForm({ ...form, seo: { ...form.seo, keywords: e.target.value } })
          }
        />

        <button className="hm-save-btn" onClick={handleSave}>
          {editId ? "Update" : "Save"}
        </button>
      </Modal>
    </AdminLayout>
  );
};

export default SubcategoryManager;
