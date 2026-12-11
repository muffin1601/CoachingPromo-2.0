import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import axios from "axios";

const formatDate = (dateStr) => {
  if (!dateStr) return "";
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

// Latest articles on the homepage. Real links (crawlable, keyboard and
// middle-click friendly) instead of script-driven buttons.
const BlogSection = () => {
  const [blogs, setBlogs] = useState(null);

  useEffect(() => {
    axios
      .get(`${process.env.NEXT_PUBLIC_API_PATH || "/api"}/blogs/home/fetch`)
      .then((res) => setBlogs(Array.isArray(res.data) ? res.data : []))
      .catch(() => setBlogs([]));
  }, []);

  if (blogs && blogs.length === 0) return null;

  return (
    <section className="ds-section ds-section--line ds-blog" aria-labelledby="home-blog-title">
      <div className="ds-container">
        <div className="ds-section-head">
          <div>
            <p className="ds-eyebrow">From the blog</p>
            <h2 id="home-blog-title" className="ds-title">Guides for institute merchandise</h2>
          </div>
          <Link href="/blogs" className="ds-link">View all articles <ArrowRight aria-hidden="true" /></Link>
        </div>

        <div className="ds-blog__grid">
          {(blogs || [0, 1]).map((b, i) => blogs ? (
            <article className="ds-card ds-card--hover ds-blog-card" key={b._id || i}>
              <div className="ds-blog-card__media">
                {b.media && <img src={`${process.env.NEXT_PUBLIC_IMAGE_API_URL || ""}/uploads/blogs/${b.media}`} alt="" width="640" height="400" loading="lazy" decoding="async" />}
              </div>
              <div className="ds-blog-card__body">
                <p className="ds-blog-card__meta">
                  <span className="ds-badge ds-badge--navy">{b.tag || "Promotional branding"}</span>
                  {formatDate(b.date) && <time dateTime={b.date}>{formatDate(b.date)}</time>}
                </p>
                <h3><Link href={`/blogs/${b.slug || b._id}`}>{b.title}</Link></h3>
                {b.author && <p className="ds-blog-card__author">By {b.author}</p>}
                <span className="ds-blog-card__more" aria-hidden="true">Read article <ArrowRight /></span>
              </div>
            </article>
          ) : (
            <div className="ds-card ds-blog-card" key={i} aria-hidden="true">
              <div className="ds-blog-card__media" />
              <div className="ds-blog-card__body"><span className="ui-skeleton" style={{ width: "40%" }} /><span className="ui-skeleton" style={{ height: 22 }} /><span className="ui-skeleton" style={{ width: "70%", height: 22 }} /></div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default BlogSection;
