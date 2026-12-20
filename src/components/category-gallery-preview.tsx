"use client";

import Image from "next/image";
import { useState, useEffect } from "react";
import type { ReactNode } from "react";

type CategoryImage = {
  src: string;
  alt: string;
};

type CategoryGallery = {
  name: string;
  images: CategoryImage[];
};

type CategoryGalleryPreviewProps = {
  categories: CategoryGallery[];
};

export function CategoryGalleryPreview({ categories }: CategoryGalleryPreviewProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const activeCategory = categories[activeIndex];
  const [isSmall, setIsSmall] = useState(false);

  useEffect(() => {
    function update() {
      setIsSmall(typeof window !== "undefined" ? window.innerWidth < 640 : false);
    }
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  return (
    <section className="py-24 px-4 sm:px-6 lg:px-8 bg-[var(--surface)]">
      <div className="mx-auto max-w-7xl">
        <div className="text-center mb-12">
          <p className="text-xs uppercase tracking-[0.3em] text-[var(--gold)] mb-3">Photography Categories</p>
          <h2 className="text-4xl sm:text-5xl font-bold text-[var(--content)]">Browse by category</h2>
          <p className="mt-4 text-[var(--content-muted)] text-lg max-w-2xl mx-auto">
            Explore sample photography for each collection. These previews are illustrative, not client galleries.
          </p>
        </div>

        <div className="flex flex-col lg:flex-row gap-10">
          <div className="space-y-4 lg:w-[38%]">
            <div className="rounded-3xl border border-[var(--panel-border)] bg-[var(--panel)] p-6">
              <p className="text-sm uppercase tracking-[0.3em] text-[var(--gold)] mb-4">Popular categories</p>
              <div className="flex gap-3 overflow-x-auto py-1 px-1 lg:flex-col lg:overflow-visible">
                <div className="-mx-6 px-6 lg:mx-0 lg:px-0">
                  <div className="flex gap-3 overflow-x-auto lg:block">
                    {categories.map((category, index) => {
                      const active = index === activeIndex;
                      return (
                        <button
                          key={category.name}
                          type="button"
                          onClick={() => setActiveIndex(index)}
                          className={`rounded-2xl px-4 py-3 transition flex-shrink-0 ${isSmall ? 'min-w-[140px]' : 'w-full text-left'} ${active ? 'bg-[var(--panel-strong)] border border-[var(--gold)]/20 text-[var(--content)]' : 'bg-[var(--panel)] text-[var(--content-soft)] hover:bg-[var(--panel-strong)]'}`}
                        >
                          <div className={`flex items-center justify-between gap-3 ${isSmall ? 'flex-col items-start gap-2' : ''}`}>
                            <span className="font-medium">{category.name}</span>
                            <span className="text-xs uppercase tracking-[0.25em] text-[var(--content-muted)]">{category.images.length} photos</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-3xl border border-[var(--panel-border)] bg-[var(--panel)] p-6">
              <p className="text-sm uppercase tracking-[0.3em] text-[var(--gold)] mb-4">Sample preview</p>
              <p className="text-[var(--content-soft)] text-base leading-relaxed">
                Each collection includes sample photography to show the style and moments we capture.
              </p>
            </div>
          </div>

          <div className="lg:flex-1">
            <div className="rounded-[2.5rem] overflow-hidden border border-[var(--panel-border)] bg-[var(--panel)] shadow-2xl shadow-black/20">
              <div className="p-2 bg-[var(--panel-strong)]">
                {activeCategory.images.length > 0 ? (
                  isSmall ? (
                    <div className="grid grid-cols-2 gap-2">
                      {activeCategory.images[0] && (
                        <div className="relative col-span-2 aspect-[4/3] overflow-hidden rounded-3xl bg-zinc-900">
                          <Image
                            src={activeCategory.images[0].src}
                            alt={activeCategory.images[0].alt}
                            fill
                            sizes="(max-width: 639px) 86vw, (max-width: 1023px) 44vw, 30vw"
                            className="h-full w-full object-contain"
                          />
                        </div>
                      )}
                      {activeCategory.images.slice(1, 4).map((image) => (
                        <div key={image.src} className="relative aspect-[4/3] overflow-hidden rounded-3xl bg-zinc-900">
                          <Image
                            src={image.src}
                            alt={image.alt}
                            fill
                            sizes="(max-width: 639px) 42vw, (max-width: 1023px) 44vw, 30vw"
                            className="h-full w-full object-contain"
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {activeCategory.images.slice(0, 4).map((image) => (
                        <div key={image.src} className="relative aspect-[4/3] overflow-hidden rounded-3xl bg-zinc-900">
                          <Image
                            src={image.src}
                            alt={image.alt}
                            fill
                            sizes="(max-width: 639px) 42vw, (max-width: 1023px) 44vw, 30vw"
                            className="h-full w-full object-contain"
                          />
                        </div>
                      ))}
                    </div>
                  )
                ) : (
                  <div className="flex h-72 items-center justify-center rounded-3xl bg-[var(--panel)] p-6 text-center text-[var(--content-muted)]">
                    No preview images were found for this category.
                  </div>
                )}
              </div>
              <div className="border-t border-[var(--panel-border)] bg-[var(--panel)] p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm uppercase tracking-[0.3em] text-[var(--gold)]">{activeCategory.name}</p>
                    <p className="mt-2 text-[var(--content)] text-xl font-semibold">{activeCategory.images.length} images available</p>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveIndex((prev) => (prev + 1) % categories.length)}
                      className="inline-flex h-11 items-center justify-center rounded-xl bg-[var(--gold)] px-5 text-sm font-semibold text-black hover:bg-yellow-400 transition"
                    >
                      Next category
                    </button>
                    <LinkButton href="#gallery">View full work</LinkButton>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function LinkButton({ href, children }: { href: string; children?: ReactNode }) {
  return (
    <a
      href={href}
      className="inline-flex h-11 items-center justify-center rounded-xl border border-[var(--panel-border)] bg-[var(--panel-strong)] px-5 text-sm font-semibold text-[var(--content)] hover:bg-[var(--panel)] transition"
    >
      {children ?? "Explore gallery"}
    </a>
  );
}
