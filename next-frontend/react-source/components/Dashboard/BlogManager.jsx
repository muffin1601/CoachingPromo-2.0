import React, { useEffect, useState } from "react";
import { AdminPanel, SearchInput, SkeletonRows, Thumb, notify, errorMessage } from "@/components/ui/admin";
import { EmptyState, useConfirm } from "@/components/ui";

const formatDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
};
import { Plus, Edit, Trash2, FileText, ExternalLink } from "lucide-react";
import axios from "./adminHttp";
import AdminLayout from "../../components/Dashboard/AdminLayout";
import Modal from "../../components/Dashboard/Modal";
import FormInput from "../../components/Dashboard/FormInput";
import "../../styles/admin/HeroManager.css"; // Reuse existing styles

const emptyForm = {
  title: "",
  author: "",
  content: "",
};

const BlogManager = () => {
  const [blogs, setBlogs] = useState([]);
  const [search, setSearch] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [media, setMedia] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [confirm, confirmDialog] = useConfirm();

  const fetchBlogs = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await axios.get(`${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/blogs`);
      setBlogs(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBlogs();
  }, []);

  const openAdd = () => {
    setForm(emptyForm);
    setEditId(null);
    setMedia(null);
    setIsModalOpen(true);
  };

  const handleEdit = (blog) => {
    setEditId(blog._id);
    setForm({
      title: blog.title,
      author: blog.author,
      content: blog.content,
    });
    setMedia(null);
    setIsModalOpen(true);
  };

  const handleDelete = async (blog) => {
    const ok = await confirm({ title: "Delete this article?", message: `“${blog.title}” will be unpublished and its URL will stop working. This cannot be undone.`, confirmLabel: "Delete article" });
    if (!ok) return;
    try {
      await axios.delete(`${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/blogs/${blog._id}`);
      notify.success("Blog deleted");
      fetchBlogs();
    } catch {
      notify.error("Delete failed");
    }
  };

  const handleSave = async () => {
    if (!form.title || !form.author || !form.content) {
      notify.error("Please fill in all required fields.");
      return;
    }

    const data = new FormData();
    Object.keys(form).forEach((key) => data.append(key, form[key]));
    if (media) data.append("media", media);

    try {
      if (editId) {
        await axios.put(`${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/blogs/${editId}`, data);
        notify.success("Blog updated");
      } else {
        await axios.post(`${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/blogs/post-blogs`, data);
        notify.success("Blog created");
      }
      setIsModalOpen(false);
      fetchBlogs();
    } catch {
      notify.error("Save failed");
    }
  };

  const filteredBlogs = blogs.filter((b) =>
    (b.title?.toLowerCase() || "").includes(search.toLowerCase()) ||
    (b.author?.toLowerCase() || "").includes(search.toLowerCase())
  );

  return (
    <AdminLayout>
      <AdminPanel
        title="Blog articles"
        description="Articles published under /blogs."
        actions={<button type="button" className="ui-btn ui-btn--primary" onClick={openAdd}><Plus aria-hidden="true" /> New article</button>}
      >
        <div className="ui-toolbar">
          <SearchInput value={search} onChange={setSearch} placeholder="Search by title or author" label="Search articles" />
          <span className="ui-toolbar__spacer" />
          {!loading && <span className="ui-count">{filteredBlogs.length} of {blogs.length}</span>}
        </div>
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead><tr><th scope="col">Article</th><th scope="col">Author</th><th scope="col">Published</th><th scope="col" className="is-actions"><span className="ds-sr-only">Actions</span></th></tr></thead>
            <tbody>
              {loading ? <SkeletonRows columns={4} /> : loadError ? (
                <tr><td colSpan={4}><EmptyState compact icon={FileText} title="Articles could not be loaded" action={<button type="button" className="ui-btn ui-btn--secondary" onClick={fetchBlogs}>Try again</button>}>{loadError}</EmptyState></td></tr>
              ) : filteredBlogs.length === 0 ? (
                <tr><td colSpan={4}><EmptyState compact icon={FileText} title={search ? `No articles match “${search}”` : "No articles yet"} /></td></tr>
              ) : filteredBlogs.map((blog) => (
                <tr key={blog._id}>
                  <td><div className="ui-table__main"><Thumb src={blog.media ? `${process.env.NEXT_PUBLIC_IMAGE_API_URL || ""}/uploads/blogs/${blog.media}` : ""} /><span className="ui-table__title ui-table__clamp">{blog.title}</span></div></td>
                  <td>{blog.author || "—"}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{formatDate(blog.date || blog.createdAt)}</td>
                  <td className="is-actions"><div>
                    <a className="ui-icon-btn" href={`/blogs/${blog.slug || blog._id}`} target="_blank" rel="noopener noreferrer" aria-label={`View “${blog.title}” on the site`}><ExternalLink aria-hidden="true" /></a>
                    <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => handleEdit(blog)}><Edit aria-hidden="true" /> Edit</button>
                    <button type="button" className="ui-icon-btn ui-icon-btn--danger" onClick={() => handleDelete(blog)} aria-label={`Delete “${blog.title}”`}><Trash2 aria-hidden="true" /></button>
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
        title={editId ? "Edit Blog" : "Add Blog"}
      >
        <FormInput label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}/>
        <FormInput label="Author" value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })}/>
        
        <div className="hm-form-group">
          <label className="hm-input-label">Content</label>
          <textarea
            rows={8}
            className="hm-select"
            value={form.content}
            onChange={(e) => setForm({ ...form, content: e.target.value })}
          />
        </div>

        <div className="hm-upload-group" style={{ marginTop: 16 }}>
          <label className="hm-input-label">Media (Image/Video)</label>
          <input type="file" accept="image/*,video/*" onChange={(e) => setMedia(e.target.files[0])}/>
          {editId && !media && <p style={{ fontSize: 12, color: "#666" }}>Leave empty to keep existing media.</p>}
        </div>

        <button className="hm-save-btn" style={{ marginTop: 20 }} onClick={handleSave}>
          {editId ? "Update Blog" : "Publish Blog"}
        </button>
      </Modal>
    </AdminLayout>
  );
};

export default BlogManager;
