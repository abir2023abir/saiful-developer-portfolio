"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import HeroNav from "./HeroNav";
import type { NavLink } from "./Nav";
import OrbitRing from "./OrbitRing";
import type { Content } from "@/lib/types";

const EASE = [0.22, 1, 0.36, 1] as const;

function BracketLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  const external = href.startsWith("http");
  return (
    <Link
      href={href}
      {...(external && { target: "_blank", rel: "noopener noreferrer" })}
      className="group pointer-events-auto inline-flex items-center gap-1.5 whitespace-nowrap py-3 text-xs font-bold uppercase tracking-[0.04em] text-white sm:text-[0.8rem]"
    >
      <span
        aria-hidden
        className="transition-transform duration-300 group-hover:-translate-x-1"
      >
        [
      </span>
      {children}
      <span
        aria-hidden
        className="transition-transform duration-300 group-hover:translate-x-1"
      >
        ]
      </span>
    </Link>
  );
}

/** The strip of tape crossing the corner behind the portrait. */
function Tape({ items, paused }: { items: string[]; paused: boolean }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute -left-10 bottom-[11%] z-[4] w-[110vw] origin-left rotate-[8deg] overflow-hidden border-y border-black/30 bg-[#dcd6d1] py-2 text-[#160807] shadow-[0_14px_40px_rgba(0,0,0,0.45)] sm:bottom-[13%]"
    >
      <div
        className="tape flex w-max"
        style={{ animationPlayState: paused ? "paused" : "running" }}
      >
        {[0, 1].map((copy) => (
          <div key={copy} className="flex shrink-0">
            {items.map((item) => (
              <span
                key={item}
                className="flex items-center whitespace-nowrap text-xs font-semibold uppercase tracking-[0.02em] sm:text-sm"
              >
                {item}
                <span className="mx-7 flex gap-1.5">
                  <span className="h-1.5 w-1.5 bg-current" />
                  <span className="h-1.5 w-1.5 bg-current" />
                </span>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Hero({
  content,
  links,
  ready,
}: {
  content: Content;
  links: NavLink[];
  ready: boolean;
}) {
  const { site, projects, services } = content;
  const [paused, setPaused] = useState(false);
  const show = ready ? { opacity: 1, y: 0 } : {};

  // Two even lines, "Full Stack" over "Web Developer", never split mid-phrase.
  const words = site.role.trim().split(/\s+/);
  const half = Math.floor(words.length / 2);
  const headline = [words.slice(0, half), words.slice(half)]
    .map((line) => line.join(" "))
    .filter(Boolean);

  const section = useRef<HTMLElement>(null);
  const portrait = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: section,
    offset: ["start start", "end start"],
  });
  const headlineY = useTransform(scrollYProgress, [0, 1], [0, -90]);

  // The ring has room for the first dozen, so featured work goes in first.
  const ringItems = useMemo(
    () =>
      [...projects]
        .sort((a, b) => Number(b.featured ?? false) - Number(a.featured ?? false))
        .flatMap(({ slug, title, image }) =>
          image ? [{ slug, title, image }] : [],
        ),
    [projects],
  );

  return (
    <section
      ref={section}
      id="top"
      className="hero-ground relative isolate h-[100svh] min-h-[640px] overflow-hidden"
    >
      <HeroNav links={links} name={site.name} ready={ready} />

      <Tape
        items={[site.role, ...services.map((s) => s.title)]}
        paused={paused}
      />

      <OrbitRing
        items={ringItems}
        portrait={portrait}
        ready={ready}
        paused={paused}
      />

      {/* Stands between the two halves of the ring. */}
      <div
        ref={portrait}
        className="pointer-events-none absolute inset-x-0 bottom-[11svh] z-10 mx-auto aspect-[1674/1872] h-[min(43svh,96vw,calc(89svh-335px))] sm:h-[min(52svh,80vw)] lg:bottom-[13svh] lg:left-auto lg:right-[11vw] lg:mx-0 lg:h-[min(70svh,46vw)]"
      >
        <motion.div
          className="relative h-full"
          initial={{ opacity: 0, y: 60 }}
          animate={show}
          transition={{ duration: 1.2, delay: 0.15, ease: EASE }}
        >
          <Image
            src="/images/hero-cutout.webp"
            alt={`${site.name}, ${site.role}`}
            fill
            preload
            quality={90}
            sizes="(max-width: 640px) 90vw, (max-width: 1024px) 60vh, 65vh"
            className="portrait-fade object-contain"
          />
        </motion.div>
      </div>

      <motion.div
        style={{ y: headlineY }}
        className="pointer-events-none absolute inset-x-6 top-[6.2rem] z-30 text-white sm:inset-x-10 sm:top-[8.5rem] lg:top-[27svh]"
      >
        <motion.h1
          className="font-hero hero-headline"
          initial={{ opacity: 0, y: 70 }}
          animate={show}
          transition={{ duration: 1.1, delay: 0.3, ease: EASE }}
        >
          <span className="sr-only">{site.name}, </span>
          {headline.map((line, i) => (
            <span key={i} className="block">
              {line}
              {i < headline.length - 1 ? " " : "."}
            </span>
          ))}
        </motion.h1>

        <motion.div
          initial={{ opacity: 0, y: 28 }}
          animate={show}
          transition={{ duration: 0.9, delay: 0.5, ease: EASE }}
          className="mt-4 lg:mt-[5svh]"
        >
          <p className="max-w-[21rem] text-[0.72rem] font-semibold uppercase leading-[1.45] tracking-[0.01em] sm:text-[0.82rem]">
            {site.tagline.join(" ")}
          </p>
          <div className="mt-1 flex flex-wrap gap-x-6 lg:mt-[3svh] lg:max-w-[20rem] lg:gap-x-5 xl:max-w-none">
            <BracketLink href="/work">Explore projects</BracketLink>
            <BracketLink href="/contact">Start a project</BracketLink>
            <BracketLink href={site.upwork}>Hire me on Upwork</BracketLink>
          </div>
        </motion.div>
      </motion.div>

      {/* Anything that keeps moving needs a way to stop it. */}
      <motion.button
        type="button"
        onClick={() => setPaused((v) => !v)}
        initial={{ opacity: 0 }}
        animate={ready ? { opacity: 1 } : {}}
        transition={{ duration: 0.8, delay: 1.2 }}
        className="absolute bottom-1 left-6 z-30 py-2 sm:bottom-4 text-[0.68rem] font-semibold uppercase tracking-[0.04em] text-white/80 hover:text-white sm:left-10"
      >
        [ {paused ? "Play" : "Pause"} motion ]
      </motion.button>
    </section>
  );
}
