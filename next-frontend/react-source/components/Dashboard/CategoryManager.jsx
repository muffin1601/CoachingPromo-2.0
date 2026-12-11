import React, { useEffect, useState } from "react";
import { AdminPanel, SearchInput, SkeletonRows, Thumb, notify, errorMessage } from "@/components/ui/admin";
import { EmptyState, useConfirm } from "@/components/ui";
import { Plus, Edit, Trash2, ExternalLink, Layers } from "lucide-react";
import axios from "./adminHttp";
import Modal from "../../components/Dashboard/Modal";
import FormInput from "../../components/Dashboard/FormInput";
import AdminLayout from "../../components/Dashboard/AdminLayout";
import "../../styles/admin/HeroManager.css"; // reuse same styling

const CategoryManager = () => {
  const [categories, setCategories] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [form, setForm] = useState({
    name: "",
    slug: "",
    description: "",
    image: "",
    seo: {
      metaTitle: "",
      metaDescription: "",
      keywords: "",
    },
  });

  const [editId, setEditId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [confirm, confirmDialog] = useConfirm();
  const needle = query.trim().toLowerCase();
  const visible = needle ? categories.filter((cat) => `${cat.name} ${cat.slug}`.toLowerCase().includes(needle)) : categories;

  const fetchCategories = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await axios.get(`${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/categories/all`);
      setCategories(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  const openAddModal = () => {
    setForm({
      name: "",
      slug: "",
      description: "",
      image: "",
      seo: {
        metaTitle: "",
        metaDescription: "",
        keywords: "",
      },
    });
    setEditId(null);
    setIsModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.name || !form.slug) {
      notify.error("Name and slug are required");
      return;
    }

    try {
      if (editId) {
        await axios.put(
          `${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/categories/update/${editId}`,
          form
        );
        notify.success("Category updated");
      } else {
        await axios.post(
          `${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/categories/create`,
          form
        );
        notify.success("Category added");
      }

      fetchCategories();
      setIsModalOpen(false);

    } catch (err) {
      console.error("Error saving category:", err);
      notify.error("Failed to save category");
    }
  };

  const handleEdit = (cat) => {
    setForm({
      name: cat.name,
      slug: cat.slug,
      description: cat.description,
      image: cat.image,
      seo: {
        metaTitle: cat.seo?.metaTitle || "",
        metaDescription: cat.seo?.metaDescription || "",
        keywords: cat.seo?.keywords?.join(", ") || "",
      },
    });
    setEditId(cat._id);
    setIsModalOpen(true);
  };

  const handleDelete = async (cat) => {
    const ok = await confirm({ title: "Delete this category?", message: `“${cat.name}” and its menu entry will be removed. Subcategories and products that use it will lose their parent. This cannot be undone.`, confirmLabel: "Delete category" });
    if (!ok) return;

    try {
      await axios.delete(`${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/categories/delete/${cat._id}`);
      notify.success("Category deleted");
      fetchCategories();
    } catch (err) {
      console.error("Error deleting:", err);
      notify.error("Failed to delete");
    }
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      const fd = new FormData();
      fd.append("image", file);

      const uploadRes = await axios.post(
        `${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/categories/upload`,
        fd,
        { headers: { "Content-Type": "multipart/form-data" } }
      );

      setForm((prev) => ({
        ...prev,
        image: uploadRes.data.url,
      }));

      notify.success("Image uploaded");

    } catch (err) {
      console.error("Upload error:", err);
      notify.error("Upload failed");
    }
  };

  return (
    <AdminLayout>
      <AdminPanel
        title="Categories"
        description="Top-level groups shown in the main menu. Deleting a category can break its pages."
        actions={<button type="button" className="ui-btn ui-btn--primary" onClick={openAddModal}><Plus aria-hidden="true" /> Add category</button>}
      >
        <div className="ui-toolbar">
          <SearchInput value={query} onChange={setQuery} placeholder="Filter by name or slug" label="Filter categories" />
          <span className="ui-toolbar__spacer" />
          {!loading && <span className="ui-count">{visible.length} of {categories.length}</span>}
        </div>
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead><tr><th scope="col">Category</th><th scope="col">Description</th><th scope="col" className="is-actions"><span className="ds-sr-only">Actions</span></th></tr></thead>
            <tbody>
              {loading ? <SkeletonRows columns={3} rows={4} /> : loadError ? (
                <tr><td colSpan={3}><EmptyState compact icon={Layers} title="Categories could not be loaded" action={<button type="button" className="ui-btn ui-btn--secondary" onClick={fetchCategories}>Try again</button>}>{loadError}</EmptyState></td></tr>
              ) : visible.length === 0 ? (
                <tr><td colSpan={3}><EmptyState compact icon={Layers} title={query ? `No categories match “${query}”` : "No categories yet"} /></td></tr>
              ) : visible.map((cat) => (
                <tr key={cat._id}>
                  <td><div className="ui-table__main"><Thumb src={cat.image} /><div><span className="ui-table__title">{cat.name}</span><span className="ui-table__sub">/{cat.slug}</span></div></div></td>
                  <td><span className="ui-table__clamp">{cat.description || <span className="ui-table__sub">No description</span>}</span></td>
                  <td className="is-actions"><div>
                    <a className="ui-icon-btn" href={`/categories/${cat.slug}`} target="_blank" rel="noopener noreferrer" aria-label={`View ${cat.name} on the site`}><ExternalLink aria-hidden="true" /></a>
                    <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => handleEdit(cat)}><Edit aria-hidden="true" /> Edit</button>
                    <button type="button" className="ui-icon-btn ui-icon-btn--danger" onClick={() => handleDelete(cat)} aria-label={`Delete ${cat.name}`}><Trash2 aria-hidden="true" /></button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AdminPanel>
      {confirmDialog}

      {/* Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editId ? "Edit Category" : "Add New Category"}
      >
        <FormInput
          label="Category Name"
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

        {/* Upload */}
        <div className="hm-upload-group">
          <label className="hm-input-label">Upload Image</label>
          <input type="file" accept="image/*" onChange={handleImageUpload} />
        </div>

        {/* Manual URL */}
        <FormInput
          label="OR Paste Image URL"
          value={form.image}
          onChange={(e) => setForm({ ...form, image: e.target.value })}
        />

        {/* Preview */}
        {form.image && (
          <div className="hm-preview">
            <img src={form.image} alt="Preview" />
          </div>
        )}

        {/* SEO Section */}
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

export default CategoryManager;
