"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

const slides = [
  {
    src: "/brand/header-slides/wedding.jpg",
    alt: "Wedding photography by Muzuka Gilbert",
    label: "Wedding",
  },
  {
    src: "/brand/header-slides/corporate-event.jpg",
    alt: "Corporate event coverage by Muzuka Gilbert",
    label: "Corporate events",
  },
  {
    src: "/brand/header-slides/portrait.jpg",
    alt: "Luxury portrait session by Muzuka Gilbert",
    label: "Portrait sessions",
  },
  {
    src: "/brand/header-slides/videography.jpg",
    alt: "Cinematic videography by Muzuka Gilbert",
    label: "Videography & reels",
  },
];

export function HeroSlider({ intervalMs = 6500 }: { intervalMs?: number }) {
  const [active, setActive] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % slides.length);
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [intervalMs]);

  return (
    <div
      className="absolute inset-0 overflow-hidden"
      role="group"
      aria-roledescription="carousel"
      aria-label="Featured Muzuka Gilbert photography and videography"
    >
      {slides.map((slide, index) => (
        <div
          key={slide.src}
          className={`absolute inset-0 transition-opacity duration-1000 ease-in-out ${index === active ? "opacity-100" : "opacity-0"}`}
          aria-hidden={index !== active}
        >
          <Image
            src={slide.src}
            alt=""
            fill
            sizes="100vw"
            aria-hidden="true"
            className="scale-110 object-cover object-center opacity-35 blur-2xl"
          />
          <Image
            src={slide.src}
            alt={slide.alt}
            fill
            priority={index === 0}
            sizes="100vw"
            className="object-contain object-center"
          />
        </div>
      ))}

      <div className="absolute bottom-8 left-1/2 z-10 hidden -translate-x-1/2 items-center gap-2 md:flex">
        {slides.map((slide, index) => (
          <button
            key={slide.src}
            type="button"
            onClick={() => setActive(index)}
            aria-label={`Show ${slide.label} slide`}
            aria-current={index === active}
            className={`h-1.5 rounded-full transition-all duration-300 ${
              index === active
                ? "w-8 bg-[var(--gold)]"
                : "w-1.5 bg-white/40 hover:bg-white/70"
            }`}
          />
        ))}
      </div>
    </div>
  );
}
