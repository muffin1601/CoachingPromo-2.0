import { toast } from "react-toastify";
import React, { useState, lazy, Suspense } from "react";
import axios from "../components/Dashboard/adminHttp";
import PageMeta from "../components/PageMeta";
import { ArrowRight } from "lucide-react";
import "../styles/BlogForm.css";

/*  Lazy-load heavy components */
const PageBanner = lazy(() => import("../components/PageBanner"));

const BlogFormCTA = () => {
  const [form, setForm] = useState({
    title: "",
    author: "",
    content: "",
  });

  const [media, setMedia] = useState(null);

  const handleChange = (e) =>
    setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();

    const data = new FormData();
    Object.keys(form).forEach((key) => data.append(key, form[key]));
    if (media) data.append("media", media);

    try {
      await axios.post(
        `${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/blogs/post-blogs`,
        data
      );

      toast.success("Blog posted");

      setForm({ title: "", content: "", author: "" });
      setMedia(null);
    } catch (err) {
      console.error("❌ Error posting blog:", err);
      toast.error("Failed to post blog. Please try again.");
    }
  };

  return (
    <>
      <PageMeta
        title="Create Blog | CoachingPromo"
        description="Write and publish a new blog on CoachingPromo."
        robots="noindex, follow"
        canonical={`${(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000")}/blogs/new`}
      />

      {/*  Lazy Loaded Banner → removes 150–200 KB from initial JS */}
      <Suspense fallback={null}>
        <PageBanner
          title="New Blog Post"
          background="/apparel.webp"
          breadcrumb={[{ label: "New Blog" }]}
        />
      </Suspense>

      {/* MAIN SECTION */}
      <section className="blogcta-section">
        <div className="blogcta-wrapper">

          {/* LEFT — IMAGE (lazy-loaded) */}
          <div className="blogcta-left">
            <img
              src="/assets/blog/b2.webp"
              alt="Post a Blog"
              className="blogcta-img"
              loading="lazy"
              fetchpriority="low"
              decoding="async"
              width={500}
              height={400}
            />
          </div>

          {/* RIGHT — FORM */}
          <div className="blogcta-right">
            <h2 className="blogcta-title">Write a Blog</h2>
            <p className="blogcta-subtitle">
              Publish your ideas and reach thousands
            </p>

            <form className="blogcta-form" onSubmit={handleSubmit}>
              <div className="blogform-grid">
                <input
                  type="text"
                  name="title"
                  placeholder="Blog Title*"
                  value={form.title}
                  onChange={handleChange}
                  required
                />

                <input
                  type="text"
                  name="author"
                  placeholder="Author Name*"
                  value={form.author}
                  onChange={handleChange}
                  required
                />
              </div>

              <textarea
                name="content"
                placeholder="Write your content..."
                rows="6"
                value={form.content}
                onChange={handleChange}
                required
              />

              <div className="blogcta-file-wrapper">
                <label htmlFor="blogcta-file" className="blogcta-file-label">
                  Upload Image / Video
                </label>

                <input
                  id="blogcta-file"
                  type="file"
                  accept="image/*,video/*"
                  onChange={(e) => setMedia(e.target.files[0])}
                />

                {media && <p className="blogcta-file-name">{media.name}</p>}
              </div>

              <button type="submit" className="blogcta-btn" aria-label="Post blog">
                Post Blog <ArrowRight />
              </button>
            </form>
          </div>
        </div>
      </section>
    </>
  );
};

export default BlogFormCTA;
