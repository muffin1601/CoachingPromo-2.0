"use client";
import { useCallback, useEffect, useRef, useState, lazy, Suspense } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
const EnquiryModal = lazy(() => import('@/react-source/components/EnquiryModal'));

// Homepage hero slider, fed by Admin → Hero banners. Full-width slides with
// the title, subtitle and buttons over the left side of the image.
// - Autoplays every 6 s; pauses on hover/focus, when the tab is hidden, and
//   never autoplays for people who prefer reduced motion.
// - Arrows, dots, swipe and the arrow keys; a visible pause button (WCAG 2.2.2).
// - The first slide is server-rendered with its title as the page <h1>.
const INTERVAL = 6000;

function SlideActions({ slide, onQuote }) {
  const external = /^https?:\/\//i.test(slide.link || '');
  return <div className="ds-slider__actions">
    {slide.link
      ? external
        ? <a href={slide.link} className="ds-btn ds-btn--primary ds-btn--lg" target="_blank" rel="noopener noreferrer">{slide.buttonText || 'Learn more'} <ArrowRight aria-hidden="true" /></a>
        : <Link href={slide.link} className="ds-btn ds-btn--primary ds-btn--lg">{slide.buttonText || 'Explore'} <ArrowRight aria-hidden="true" /></Link>
      : <button type="button" className="ds-btn ds-btn--primary ds-btn--lg" onClick={onQuote}>{slide.buttonText || 'Get a bulk quote'} <ArrowRight aria-hidden="true" /></button>}
    <Link href="/catalogue" className="ds-btn ds-btn--outline ds-btn--lg">Browse products</Link>
  </div>;
}

export default function HeroSlider({ slides }) {
  const count = slides.length;
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true); // the visitor's choice (pause button)
  const [hovering, setHovering] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const touch = useRef(null);
  const root = useRef(null);

  const go = useCallback((next) => setIndex(((next % count) + count) % count), [count]);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  // Autoplay. The timer restarts after every slide change, so a manual
  // change always gets a full interval before the next one.
  const autoplay = count > 1 && playing && !hovering && !reducedMotion;
  useEffect(() => {
    if (!autoplay) return undefined;
    const timer = setTimeout(() => { if (!document.hidden) go(index + 1); }, INTERVAL);
    return () => clearTimeout(timer);
  }, [autoplay, index, go]);

  if (!count) return null;
  const onKeyDown = (event) => {
    if (event.key === 'ArrowLeft') { event.preventDefault(); go(index - 1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); go(index + 1); }
  };
  const onTouchStart = (event) => { touch.current = event.touches[0].clientX; };
  const onTouchEnd = (event) => {
    if (touch.current === null) return;
    const delta = event.changedTouches[0].clientX - touch.current;
    touch.current = null;
    if (Math.abs(delta) > 45) go(index + (delta < 0 ? 1 : -1));
  };

  return <>
    <section
      ref={root}
      className="ds-slider"
      aria-roledescription="carousel"
      aria-label="Featured CoachingPromo collections"
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      onFocus={() => setHovering(true)}
      onBlur={(event) => { if (!root.current?.contains(event.relatedTarget)) setHovering(false); }}
      onKeyDown={onKeyDown}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <div className="ds-slider__track" aria-live={autoplay ? 'off' : 'polite'}>
        {slides.map((slide, position) => {
          const active = position === index;
          const Heading = position === 0 ? 'h1' : 'h2';
          return <div
            key={slide.id ?? position}
            className={`ds-slider__slide${active ? ' is-active' : ''}`}
            role="group"
            aria-roledescription="slide"
            aria-label={`${position + 1} of ${count}`}
            aria-hidden={!active}
            inert={!active || undefined}
          >
            <div className="ds-slider__media">
              {slide.type === 'video'
                ? <video src={slide.src} autoPlay={active && !reducedMotion} muted loop playsInline preload={position === 0 ? 'auto' : 'none'} aria-hidden="true" />
                : <img src={slide.src} alt={slide.alt || ''} width="1600" height="720" loading={position === 0 ? 'eager' : 'lazy'} fetchPriority={position === 0 ? 'high' : undefined} decoding={position === 0 ? 'sync' : 'async'} />}
            </div>
            <div className="ds-container ds-slider__content">
              <div className="ds-slider__copy">
                <p className="ds-eyebrow">Promotional products · Bulk orders · Pan-India</p>
                {slide.title && <Heading className="ds-slider__title">{slide.title}</Heading>}
                {slide.subtitle && <p className="ds-slider__lead">{slide.subtitle}</p>}
                <SlideActions slide={slide} onQuote={() => setQuoteOpen(true)} />
              </div>
            </div>
          </div>;
        })}
      </div>

      {/* One control bar at the bottom: arrows never cover the slide text. */}
      {count > 1 && <div className="ds-slider__controls">
        <button type="button" className="ds-slider__arrow" onClick={() => go(index - 1)} aria-label="Previous slide"><ChevronLeft aria-hidden="true" /></button>
        <div className="ds-slider__dots">
          {slides.map((slide, position) => <button key={slide.id ?? position} type="button" className={`ds-slider__dot${position === index ? ' is-active' : ''}`} aria-label={`Show slide ${position + 1}`} aria-current={position === index ? 'true' : undefined} onClick={() => go(position)} />)}
        </div>
        <button type="button" className="ds-slider__arrow" onClick={() => go(index + 1)} aria-label="Next slide"><ChevronRight aria-hidden="true" /></button>
        {!reducedMotion && <button type="button" className="ds-slider__arrow ds-slider__toggle" onClick={() => setPlaying((value) => !value)} aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}>{playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}</button>}
      </div>}
    </section>
    <Suspense fallback={null}>{quoteOpen && <EnquiryModal isOpen onClose={() => setQuoteOpen(false)} image="/assets/enquiry.webp" />}</Suspense>
  </>;
}
