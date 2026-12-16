import React, { useEffect, useState } from "react";
import { AdminPanel, SkeletonRows, Thumb, notify, errorMessage } from "@/components/ui/admin";
import { EmptyState, useConfirm } from "@/components/ui";
import { Plus, Image as ImageIcon, Trash2, Edit } from "lucide-react";
import axios from "./adminHttp";
import Modal from "../../components/Dashboard/Modal";
import FormInput from "../../components/Dashboard/FormInput";
import AdminLayout from "../../components/Dashboard/AdminLayout";
import "../../styles/admin/HeroManager.css";

// Optional fields: alt text, button text/link and whether the slide is shown.
const EMPTY_SLIDE = { title: "", subtitle: "", type: "image", src: "", alt: "", buttonText: "", link: "", isActive: true };

const HeroManager = () => {
  const [slides, setSlides] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_SLIDE);
  const [editId, setEditId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [confirm, confirmDialog] = useConfirm();

  const fetchSlides = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await axios.get(
        `${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/slides/get-all`
      );
      setSlides(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSlides();
  }, []);

  const openAddModal = () => {
    setForm({ ...EMPTY_SLIDE });
    setEditId(null);
    setIsModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.src || form.src.trim() === "") {
      notify.error("Please upload an image/video or paste a valid URL.");
      return;
    }

    try {
      if (editId) {
        await axios.put(
          `${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/slides/update/${editId}`,
          form
        );
        notify.success("Slide updated");
      } else {
        await axios.post(
          `${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/slides/post-all`,
          form
        );
        notify.success("Slide added");
      }

      fetchSlides();
      setIsModalOpen(false);

    } catch (err) {
      console.error("Error saving slide:", err);
      notify.error(`Failed to save slide: ${errorMessage(err)}`);
    }
  };


  const handleEdit = (slide) => {
    setForm({ ...EMPTY_SLIDE, ...slide, isActive: slide.isActive !== false });
    setEditId(slide.id);
    setIsModalOpen(true);
  };

  const handleDelete = async (slide) => {
    const ok = await confirm({ title: "Delete this slide?", message: `“${slide.title || "Untitled slide"}” will be removed from the homepage banner. This cannot be undone.`, confirmLabel: "Delete slide" });
    if (!ok) return;

    try {
      await axios.delete(
        `${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/slides/delete/${slide.id}`
      );

      notify.success("Slide deleted");
      fetchSlides();

    } catch (err) {
      console.error("Error deleting slide:", err);
      notify.error("Failed to delete slide");
    }
  };


  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);

    try {
      const uploadRes = await axios.post(
        `${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/slides/upload`,
        formData,
        { headers: { "Content-Type": "multipart/form-data" } }
      );

      setForm((prev) => ({
        ...prev,
        src: uploadRes.data.url
      }));

      notify.success("File uploaded");

    } catch (err) {
      console.error("Upload error:", err);
      notify.error("Upload failed");
    }
  };

  return (
    <AdminLayout>
      <AdminPanel
        title="Homepage hero slides"
        description="Images or videos that rotate in the homepage slider, in this order. Best size: 1600 × 720 px with the products on the right; the title and buttons sit on the left."
        actions={<button type="button" className="ui-btn ui-btn--primary" onClick={openAddModal}><Plus aria-hidden="true" /> Add slide</button>}
      >
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead><tr><th scope="col">Slide</th><th scope="col">Type</th><th scope="col">Button</th><th scope="col" className="is-actions"><span className="ds-sr-only">Actions</span></th></tr></thead>
            <tbody>
              {loading ? <SkeletonRows columns={4} rows={3} /> : loadError ? (
                <tr><td colSpan={4}><EmptyState compact icon={ImageIcon} title="Slides could not be loaded" action={<button type="button" className="ui-btn ui-btn--secondary" onClick={fetchSlides}>Try again</button>}>{loadError}</EmptyState></td></tr>
              ) : slides.length === 0 ? (
                <tr><td colSpan={4}><EmptyState compact icon={ImageIcon} title="No slides yet" action={<button type="button" className="ui-btn ui-btn--primary" onClick={openAddModal}><Plus aria-hidden="true" /> Add slide</button>}>The homepage shows its default banner until you add one.</EmptyState></td></tr>
              ) : slides.map((slide) => (
                <tr key={slide.id || slide._id}>
                  <td><div className="ui-table__main"><Thumb src={slide.type === "video" ? "" : slide.src} /><span className="ui-table__title ui-table__clamp">{slide.title || "Untitled slide"}</span></div></td>
                  <td><span className="ui-status ui-status--info">{slide.type === "video" ? "Video" : "Image"}</span>{slide.isActive === false && <span className="ui-status" style={{ marginLeft: 6 }}>Hidden</span>}</td>
                  <td><span className="ui-table__clamp">{slide.link ? `${slide.buttonText || "Explore"} → ${slide.link}` : <span className="ui-table__sub">{slide.buttonText || "Get a bulk quote"} (opens quote form)</span>}</span></td>
                  <td className="is-actions"><div>
                    <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => handleEdit(slide)}><Edit aria-hidden="true" /> Edit</button>
                    <button type="button" className="ui-icon-btn ui-icon-btn--danger" onClick={() => handleDelete(slide)} aria-label={`Delete slide ${slide.title || ""}`}><Trash2 aria-hidden="true" /></button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AdminPanel>
      {confirmDialog}

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editId ? "Edit Slide" : "Add New Slide"}
      >
        {/* Title */}
        <FormInput
          label="Title"
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
        />

        {/* Subtitle */}
        <FormInput
          label="Subtitle"
          value={form.subtitle}
          onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
        />

        {/* Type Selector */}
        <div className="hm-form-group">
          <label className="hm-input-label">Type</label>
          <select
            className="hm-select"
            value={form.type}
            onChange={(e) => setForm({ ...form, type: e.target.value })}
          >
            <option value="image">Image</option>
            <option value="video">Video</option>
          </select>
        </div>

        {/*  Upload Input */}
        <div className="hm-upload-group">
          <label className="hm-input-label">Upload Image/Video</label>
          <input
            type="file"
            accept="image/*,video/*"
            className="hm-file-input"
            onChange={handleFileUpload}
          />
        </div>

        {/*  Manual URL Input */}
        <FormInput
          label="OR Paste Image/Video URL"
          value={form.src}
          onChange={(e) => setForm({ ...form, src: e.target.value })}
        />

        {/*  Preview */}
        {form.src && (
          <div className="hm-preview">
            {form.type === "image" ? (
              <img src={form.src} alt="Preview" />
            ) : (
              <video controls>
                <source src={form.src} />
              </video>
            )}
          </div>
        )}

        {/* Alt text and buttons (optional) */}
        <FormInput label="Image description for screen readers (optional)" value={form.alt || ""} onChange={(e) => setForm({ ...form, alt: e.target.value })} />
        <FormInput label="Button text (optional, e.g. Shop T-shirts)" value={form.buttonText || ""} onChange={(e) => setForm({ ...form, buttonText: e.target.value })} />
        <FormInput label="Button link (optional: /page-on-this-site or https://…). Empty = opens the quote form." value={form.link || ""} onChange={(e) => setForm({ ...form, link: e.target.value })} />
        <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "10px 0" }}>
          <input type="checkbox" checked={form.isActive !== false} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Show this slide on the homepage
        </label>

        {/*  Save Button */}
        <button className="hm-save-btn" onClick={handleSave}>
          {editId ? "Update" : "Save"}
        </button>
      </Modal>

    </AdminLayout>
  );
};

export default HeroManager;
